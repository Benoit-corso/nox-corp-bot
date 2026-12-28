import { assert, assertEquals, assertRejects } from "@std/assert";
import { createDefaultOAuthRegistry } from "../src/oauth/registry.ts";
import { XOAuthProvider } from "../src/oauth/providers/x.ts";
import { XTokenManager } from "../src/oauth/providers/x_token_manager.ts";
import { InMemoryStore } from "../src/db/memory_store.ts";
import { InMemoryCoordBus } from "../src/redis/bus.ts";
import { StandaloneSocialEmbedService } from "../src/social_embed/service.ts";

Deno.test("oauth/x - builds valid OAuth 2.0 PKCE S256 authorization URL", async () => {
  const provider = new XOAuthProvider({
    clientId: "x_client_123",
    clientSecret: "x_secret_456",
    redirectUri: "https://auth.example.com/oauth/x/callback",
  });

  const urlStr = await provider.buildAuthorizationUrl({
    state: "state_abc",
    codeChallenge: "challenge_xyz",
  });

  const url = new URL(urlStr);
  assertEquals(url.origin, "https://x.com");
  assertEquals(url.pathname, "/i/oauth2/authorize");
  assertEquals(url.searchParams.get("response_type"), "code");
  assertEquals(url.searchParams.get("client_id"), "x_client_123");
  assertEquals(url.searchParams.get("redirect_uri"), "https://auth.example.com/oauth/x/callback");
  assertEquals(url.searchParams.get("state"), "state_abc");
  assertEquals(url.searchParams.get("code_challenge"), "challenge_xyz");
  assertEquals(url.searchParams.get("code_challenge_method"), "S256");
  assert(url.searchParams.get("scope")?.includes("users.read"));
});

Deno.test("oauth/x - exchanges authorization code and parses X v2 user profile", async () => {
  let callCount = 0;
  const mockFetch: typeof fetch = (input, init) => {
    callCount++;
    const url = String(input);
    if (url.includes("/2/oauth2/token")) {
      assertEquals(init?.method, "POST");
      const authHeader = new Headers(init?.headers).get("authorization") ?? "";
      assert(authHeader.startsWith("Basic "));
      return Promise.resolve(
        new Response(JSON.stringify({ access_token: "ephemeral_x_token", token_type: "bearer" }), {
          status: 200,
        }),
      );
    }
    if (url.includes("/2/users/me")) {
      const authHeader = new Headers(init?.headers).get("authorization");
      assertEquals(authHeader, "Bearer ephemeral_x_token");
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: {
              id: "9988776655",
              username: "nox_verified",
              created_at: "2020-05-01T12:00:00.000Z",
            },
          }),
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(new Response("Not found", { status: 404 }));
  };

  const provider = new XOAuthProvider({
    clientId: "x_client_123",
    clientSecret: "x_secret_456",
    redirectUri: "https://auth.example.com/oauth/x/callback",
    fetchFn: mockFetch,
  });

  const profile = await provider.exchangeCodeForProfile({
    code: "auth_code_999",
    codeVerifier: "verifier_secret_999",
  });

  assertEquals(callCount, 2);
  assertEquals(profile.provider, "x");
  assertEquals(profile.externalUserId, "9988776655");
  assertEquals(profile.username, "nox_verified");
  assertEquals(profile.createdAtIso, "2020-05-01T12:00:00.000Z");
});

Deno.test("oauth/x - throws descriptive error when token exchange fails", async () => {
  const failingFetch: typeof fetch = () =>
    Promise.resolve(new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }));

  const provider = new XOAuthProvider({
    clientId: "x_client_123",
    clientSecret: "x_secret_456",
    redirectUri: "https://auth.example.com/oauth/x/callback",
    fetchFn: failingFetch,
  });

  await assertRejects(
    () => provider.exchangeCodeForProfile({ code: "bad", codeVerifier: "verifier" }),
    Error,
    "OAuth token exchange failed",
  );
});

Deno.test("oauth/sybil - enforces 1 X account = 1 Discord account per guild", async () => {
  const store = new InMemoryStore();
  const registry = createDefaultOAuthRegistry({
    x: {
      clientId: "id",
      clientSecret: "sec",
      redirectUri: "http://localhost:8000/oauth/x/callback",
    },
  });
  assert(registry.get("x") !== undefined);

  const first = await store.recordOAuthIdentity({
    guildId: "guild_1",
    discordUserId: "discord_alice",
    provider: "x",
    accountHash: "hash_x_account_1",
  });
  assertEquals(first.ok, true);

  // Re-verifying the SAME Discord user with the SAME X account is idempotent
  const sameUser = await store.recordOAuthIdentity({
    guildId: "guild_1",
    discordUserId: "discord_alice",
    provider: "x",
    accountHash: "hash_x_account_1",
  });
  assertEquals(sameUser.ok, true);

  // Another Discord user trying to use the same X account in the same guild -> Sybil rejected!
  const sybilAttempt = await store.recordOAuthIdentity({
    guildId: "guild_1",
    discordUserId: "discord_bob_alt",
    provider: "x",
    accountHash: "hash_x_account_1",
  });
  assertEquals(sybilAttempt.ok, false);
  if (!sybilAttempt.ok) {
    assertEquals(sybilAttempt.existingDiscordUserId, "discord_alice");
  }
});

Deno.test("oauth/x - XTokenManager rotates refresh_token and retries on 401 in StandaloneSocialEmbedService", async () => {
  const bus = new InMemoryCoordBus();
  let refreshCalls = 0;
  let tweetCalls = 0;

  const mockFetch: typeof fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === "https://api.x.com/2/oauth2/token") {
      refreshCalls++;
      return Promise.resolve(
        new Response(
          JSON.stringify({
            access_token: `access_tok_${refreshCalls}`,
            refresh_token: `refresh_tok_${refreshCalls}`,
            expires_in: 7200,
          }),
          { status: 200 },
        ),
      );
    }
    if (url.startsWith("https://api.x.com/2/tweets/")) {
      tweetCalls++;
      const auth = new Headers(init?.headers).get("Authorization");
      if (tweetCalls === 1 && auth === "Bearer access_tok_1") {
        return Promise.resolve(new Response("Unauthorized", { status: 401 }));
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: {
              id: "2137185438213493084",
              text: "Refreshed tweet!",
              author_id: "u1",
            },
            includes: {
              users: [{ id: "u1", name: "M", username: "usrmeys" }],
            },
          }),
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(new Response(null, { status: 404 }));
  };

  const manager = new XTokenManager({
    clientId: "x_cid",
    clientSecret: "x_csec",
    initialRefreshToken: "refresh_tok_0",
    bus,
    fetchFn: mockFetch,
  });

  const service = new StandaloneSocialEmbedService({
    bus,
    portalBaseUrl: "https://discord.nox-corp.net",
    xTokenManager: manager,
    fetchFn: mockFetch,
  });

  const resolved = await service.resolveFromContent(
    "https://x.com/usrmeys/status/2137185438213493084",
  );
  assertEquals(resolved?.post.text, "Refreshed tweet!");
  assertEquals(refreshCalls, 2); // initial refresh + 401 forced refresh
  assertEquals(tweetCalls, 2);

  const persisted = await bus.getXApiTokenState();
  assertEquals(persisted?.accessToken, "access_tok_2");
  assertEquals(persisted?.refreshToken, "refresh_tok_2");
});
