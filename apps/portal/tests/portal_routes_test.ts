import { assert, assertEquals } from "@std/assert";
import {
  InMemoryCoordBus,
  InMemoryStore,
  Logger,
  OAuthProviderRegistry,
  signHmacSha256Hex,
  XOAuthProvider,
} from "@sentinel/shared";
import { createPortalHandler } from "../src/app.tsx";

function buildTestPortal() {
  const store = new InMemoryStore();
  const bus = new InMemoryCoordBus();
  const pepper = "0123456789abcdef0123456789abcdef0123456789abcdef";
  const webhookSecret = "webhook_secret_0123456789abcdef0123456789";

  let nextExternalUserId = "x_user_4242";
  const mockFetch: typeof fetch = (input) => {
    const url = String(input);
    if (url.includes("/2/oauth2/token")) {
      return Promise.resolve(
        new Response(JSON.stringify({ access_token: "tok_123" }), { status: 200 }),
      );
    }
    if (url.includes("/2/users/me")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: { id: nextExternalUserId, username: "nox_x" },
          }),
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(new Response("Not found", { status: 404 }));
  };

  const registry = new OAuthProviderRegistry().register(
    new XOAuthProvider({
      clientId: "x_cid",
      clientSecret: "x_csec",
      redirectUri: "https://auth.example.com/oauth/x/callback",
      fetchFn: mockFetch,
    }),
  );

  const handler = createPortalHandler({
    store,
    bus,
    registry,
    oauthSybilPepper: pepper,
    newsWebhookSecret: webhookSecret,
    logger: new Logger("test:portal", "error"),
  });

  return {
    store,
    bus,
    handler,
    webhookSecret,
    setNextExternalUserId(id: string) {
      nextExternalUserId = id;
    },
  };
}

Deno.test("portal - GET /health reports ok when store and bus are healthy", async () => {
  const { handler } = buildTestPortal();
  const res = await handler(new Request("https://auth.example.com/health"));
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.status, "ok");
  assertEquals(body.postgres, true);
  assertEquals(body.redis, true);
});

Deno.test("portal - complete OAuth 2.0 X PKCE flow unlocks user and emits oauth.verified event", async () => {
  const { bus, handler } = buildTestPortal();
  const events: unknown[] = [];
  await bus.subscribeEvents((ev) => {
    events.push(ev);
  });

  await bus.saveVerificationSession("verif_tok_1", {
    guildId: "guild_100",
    discordUserId: "discord_user_1",
    allowedProviders: ["x"],
  });

  // 1. Landing page /verify
  const verifyPage = await handler(
    new Request("https://auth.example.com/verify?token=verif_tok_1"),
  );
  assertEquals(verifyPage.status, 200);
  const verifyHtml = await verifyPage.text();
  assert(verifyHtml.includes("/oauth/x/start?token=verif_tok_1"));

  // 2. Start OAuth redirect -> X
  const startRes = await handler(
    new Request("https://auth.example.com/oauth/x/start?token=verif_tok_1"),
  );
  assertEquals(startRes.status, 302);
  const location = startRes.headers.get("location")!;
  assert(location.startsWith("https://x.com/i/oauth2/authorize?"));
  const state = new URL(location).searchParams.get("state")!;
  assert(state.length > 20);

  // 3. Callback from X -> exchanges code, records identity, publishes Redis event
  const callbackRes = await handler(
    new Request(`https://auth.example.com/oauth/x/callback?code=valid_code&state=${state}`),
  );
  assertEquals(callbackRes.status, 200);
  const callbackHtml = await callbackRes.text();
  assert(callbackHtml.includes("Vérification réussie"));
  assertEquals(events.length, 1);
});

Deno.test("portal - blocks multi-account (Sybil) when same X account is reused by another Discord user", async () => {
  const { bus, handler } = buildTestPortal();
  const events: Array<{ type: string }> = [];
  await bus.subscribeEvents((ev) => {
    events.push(ev);
  });

  // First user verifies with x_user_4242
  await bus.saveVerificationSession("tok_alice", {
    guildId: "guild_100",
    discordUserId: "discord_alice",
    allowedProviders: ["x"],
  });
  const start1 = await handler(
    new Request("https://auth.example.com/oauth/x/start?token=tok_alice"),
  );
  const state1 = new URL(start1.headers.get("location")!).searchParams.get("state")!;
  await handler(new Request(`https://auth.example.com/oauth/x/callback?code=c1&state=${state1}`));

  // Second Discord user tries to verify with the SAME X account (x_user_4242)
  await bus.saveVerificationSession("tok_bob_alt", {
    guildId: "guild_100",
    discordUserId: "discord_bob_alt",
    allowedProviders: ["x"],
  });
  const start2 = await handler(
    new Request("https://auth.example.com/oauth/x/start?token=tok_bob_alt"),
  );
  const state2 = new URL(start2.headers.get("location")!).searchParams.get("state")!;
  const cb2 = await handler(
    new Request(`https://auth.example.com/oauth/x/callback?code=c2&state=${state2}`),
  );

  assertEquals(cb2.status, 409);
  const html2 = await cb2.text();
  assert(html2.includes("déjà associé"));
  assertEquals(events[events.length - 1].type, "oauth.sybil_detected");
});

Deno.test("portal - POST /api/webhooks/news/:sourceKey validates HMAC and publishes news event", async () => {
  const { store, bus, handler, webhookSecret } = buildTestPortal();
  const events: unknown[] = [];
  await bus.subscribeEvents((ev) => {
    events.push(ev);
  });

  await store.createNewsFeed({
    guildId: "guild_100",
    channelId: "chan_news_1",
    name: "Release Pipeline",
    sourceType: "webhook",
    webhookSourceKey: "src_releases",
    rolePingId: "role_news",
  });

  const payload = JSON.stringify({
    title: "Mise en production v1.0",
    body: "Le serveur est désormais protégé par Sentinel.",
    url: "https://example.com/changelog",
  });
  const validSig = await signHmacSha256Hex(webhookSecret, payload);

  // Rejects invalid signature
  const unauthorized = await handler(
    new Request("https://auth.example.com/api/webhooks/news/src_releases", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Hub-Signature-256": "sha256=deadbeef",
      },
      body: payload,
    }),
  );
  assertEquals(unauthorized.status, 401);

  // Accepts valid signature
  const okRes = await handler(
    new Request("https://auth.example.com/api/webhooks/news/src_releases", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Hub-Signature-256": `sha256=${validSig}`,
      },
      body: payload,
    }),
  );
  assertEquals(okRes.status, 202);
  assertEquals(events.length, 1);
});
