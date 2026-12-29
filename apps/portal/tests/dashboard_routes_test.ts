import { assert, assertEquals } from "@std/assert";
import {
  bytesToHex,
  InMemoryCoordBus,
  InMemoryStore,
  Logger,
  OAuthProviderRegistry,
} from "@sentinel/shared";
import { createPortalHandler } from "../src/app.tsx";
import type { PortalDiscordApi } from "../src/discord_api.ts";

function setupDashboardPortal(options?: { discordPublicKey?: string }) {
  const store = new InMemoryStore();
  const bus = new InMemoryCoordBus();

  const mockDiscordApi: PortalDiscordApi = {
    exchangeOAuthCode: () => Promise.resolve("discord_user_access_tok"),
    fetchCurrentUser: () =>
      Promise.resolve({
        id: "user_admin_1",
        username: "Nox",
        globalName: "Nox",
      }),
    fetchUserGuilds: () =>
      Promise.resolve([
        { id: "111111", name: "Nox Corporation", permissions: "8", owner: true }, // Admin + bot present
        { id: "222222", name: "Autre Serveur", permissions: "32", owner: false }, // Manage Guild + bot absent
        { id: "333333", name: "Serveur Membre", permissions: "0", owner: false }, // Not manageable -> filtered out
      ]),
    checkBotInGuild: (guildId) => Promise.resolve(guildId === "111111"),
    fetchGuildChannels: () =>
      Promise.resolve([
        { id: "cat_mod", name: "Modération", type: 4 },
        { id: "ch_log", name: "mod-logs", type: 0, parentId: "cat_mod" },
        { id: "vc_lobby", name: "Créer un salon", type: 2, parentId: "cat_voice" },
        { id: "cat_voice", name: "Vocaux", type: 4 },
      ]),
    fetchGuildRoles: () =>
      Promise.resolve([
        { id: "role_staff", name: "Staff", managed: false, color: 0x2fb89a, position: 2 },
        {
          id: "role_quarantine",
          name: "Quarantaine",
          managed: false,
          color: 0xdc3535,
          position: 1,
        },
      ]),
    fetchGuildOverview: () =>
      Promise.resolve({
        approximateMemberCount: 42,
        approximatePresenceCount: 15,
      }),
    fetchGuildMembers: () =>
      Promise.resolve([
        {
          id: "u1",
          username: "nox_one",
          displayName: "Nox",
          bot: false,
          roleIds: ["role_staff"],
        },
        {
          id: "u2",
          username: "alice",
          displayName: "Alice",
          bot: false,
          roleIds: [],
        },
        {
          id: "b1",
          username: "sentinel",
          displayName: "Sentinel",
          bot: true,
          roleIds: ["role_staff"],
        },
      ]),
    updateUserRoleConnection: () => Promise.resolve(true),
  };

  const handler = createPortalHandler({
    store,
    bus,
    registry: new OAuthProviderRegistry(),
    oauthSybilPepper: "0123456789abcdef0123456789abcdef0123456789abcdef",
    newsWebhookSecret: "webhook_secret_0123456789abcdef0123456789",
    logger: new Logger("test:dashboard", "error"),
    portalBaseUrl: "https://discord.nox-corp.net",
    discordClientId: "1586747260895756491",
    discordClientSecret: "secret_123",
    discordPublicKey: options?.discordPublicKey,
    discordInviteUrl:
      "https://discord.com/oauth2/authorize?client_id=1586747260895756491&permissions=564413195217926&integration_type=0&scope=bot+applications.commands",
    discordApi: mockDiscordApi,
  });

  return { store, bus, handler };
}

Deno.test("dashboard - GET / renders public landing page with 1-click bot invite and dashboard login", async () => {
  const { handler } = setupDashboardPortal();
  const res = await handler(new Request("https://discord.nox-corp.net/"));
  assertEquals(res.status, 200);
  const html = await res.text();
  assert(html.includes("Inviter le bot sur mon serveur"));
  assert(html.includes("1586747260895756491"));
  assert(html.includes("/auth/discord/login"));
});

Deno.test("dashboard - Discord OAuth2 flow, guild list filtering, CSRF check, and real-time config update", async () => {
  const { store, handler } = setupDashboardPortal();

  // 1. Start Discord OAuth2 login
  const loginRes = await handler(new Request("https://discord.nox-corp.net/auth/discord/login"));
  assertEquals(loginRes.status, 302);
  const authLocation = new URL(loginRes.headers.get("location")!);
  assertEquals(authLocation.origin, "https://discord.com");
  const state = authLocation.searchParams.get("state")!;

  // 2. Callback sets HttpOnly Secure session cookie and redirects to /dashboard
  const cbRes = await handler(
    new Request(`https://discord.nox-corp.net/auth/discord/callback?code=code_ok&state=${state}`),
  );
  assertEquals(cbRes.status, 302);
  assertEquals(cbRes.headers.get("location"), "/dashboard");
  const setCookie = cbRes.headers.get("set-cookie") ?? "";
  assert(setCookie.includes("sentinel_sid="));
  assert(setCookie.includes("HttpOnly"));
  assert(setCookie.includes("Secure"));
  const cookieHeader = setCookie.split(";")[0];

  // 3. GET /dashboard lists manageable guilds (bot present -> Configurer, absent -> Inviter en 1 clic)
  const dashRes = await handler(
    new Request("https://discord.nox-corp.net/dashboard", {
      headers: { Cookie: cookieHeader },
    }),
  );
  assertEquals(dashRes.status, 200);
  const dashHtml = await dashRes.text();
  assert(dashHtml.includes("Nox Corporation"));
  assert(dashHtml.includes("/dashboard/111111"));
  assert(dashHtml.includes("Autre Serveur"));
  assert(dashHtml.includes("guild_id=222222"));
  assertEquals(dashHtml.includes("Serveur Membre"), false); // non-manageable excluded

  // 4. Unauthorized guild 333333 returns 403
  const forbiddenRes = await handler(
    new Request("https://discord.nox-corp.net/dashboard/333333", {
      headers: { Cookie: cookieHeader },
    }),
  );
  assertEquals(forbiddenRes.status, 403);

  // 5. GET /dashboard/111111 renders settings form with CSRF token
  const settingsPage = await handler(
    new Request("https://discord.nox-corp.net/dashboard/111111", {
      headers: { Cookie: cookieHeader },
    }),
  );
  assertEquals(settingsPage.status, 200);
  const settingsHtml = await settingsPage.text();
  const csrfMatch = settingsHtml.match(/name="csrf_token"[^>]*value="([^"]+)"/);
  assert(csrfMatch !== null);
  const csrfToken = csrfMatch[1];

  // 6. POST without valid CSRF is rejected with 403
  const badCsrf = await handler(
    new Request("https://discord.nox-corp.net/dashboard/111111/settings", {
      method: "POST",
      headers: {
        Cookie: cookieHeader,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ csrf_token: "wrong", locale: "en" }).toString(),
    }),
  );
  assertEquals(badCsrf.status, 403);

  // 7. Valid POST saves all settings into store
  const form = new URLSearchParams({
    csrf_token: csrfToken,
    locale: "en",
    staff_role_id: "role_staff",
    mod_log_channel_id: "ch_log",
    min_account_age_days: "14",
    raid_threshold_count: "12",
    require_avatar: "1",
    raid_mode_active: "1",
    anti_spam_enabled: "1",
    anti_spam_max_messages: "5",
    anti_spam_action: "timeout_5m",
    dynamic_voice_lobby_channel_id: "vc_lobby",
    dynamic_voice_category_id: "cat_voice",
    link_fixer_enabled: "1",
    max_open_tickets_per_user: "50",
  });
  form.append("disabled_link_rules", "reddit");
  form.append("disabled_link_rules", "bluesky");

  const saveRes = await handler(
    new Request("https://discord.nox-corp.net/dashboard/111111/settings", {
      method: "POST",
      headers: {
        Cookie: cookieHeader,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    }),
  );
  assertEquals(saveRes.status, 303);
  assertEquals(saveRes.headers.get("location"), "/dashboard/111111?saved=1");

  const savedCfg = await store.getGuildConfig("111111");
  assertEquals(savedCfg.locale, "en");
  assertEquals(savedCfg.raidModeActive, true);
  assertEquals(savedCfg.antiSpamEnabled, true);
  assertEquals(savedCfg.antiSpamAction, "timeout_5m");
  assertEquals(savedCfg.dynamicVoiceLobbyChannelId, "vc_lobby");
  assertEquals(savedCfg.maxOpenTicketsPerUser, 50);
  assertEquals(savedCfg.disabledLinkRules, ["reddit", "bluesky"]);
});

Deno.test("dashboard - GET /m/:cardId serves self-hosted OpenGraph video card and redirects to canonical post", async () => {
  const { bus, handler } = setupDashboardPortal();

  await bus.saveSocialMediaCard("vid123", {
    id: "vid123",
    platform: "x",
    canonicalUrl: "https://x.com/usrmeys/status/2137185438213493084",
    authorName: "M (@usrmeys)",
    text: "Video trop lourde pour upload direct",
    videoUrl: "https://video.twimg.com/ext_tw_video/1/vid.mp4",
    thumbnailUrl: "https://pbs.twimg.com/thumb.jpg",
  });

  const res = await handler(new Request("https://discord.nox-corp.net/m/vid123"));
  assertEquals(res.status, 200);
  const html = await res.text();
  assert(
    html.includes('property="og:video" content="https://video.twimg.com/ext_tw_video/1/vid.mp4"'),
  );
  assert(html.includes('content="0;url=https://x.com/usrmeys/status/2137185438213493084"'));
});

Deno.test("dashboard - Nox Corp 2027 static assets, JSON SPA config save, human-readable selects & distributed polls", async () => {
  const { store, bus, handler } = setupDashboardPortal();

  const cssRes = await handler(new Request("https://discord.nox-corp.net/static/nox-portal.css"));
  assertEquals(cssRes.status, 200);
  const cssText = await cssRes.text();
  assert(cssText.includes("--nox-bg-void: #0B0B0C"));
  assert(cssText.includes("resize: vertical"));

  const svgRes = await handler(
    new Request("https://discord.nox-corp.net/static/brand/nox-logo-mark.svg"),
  );
  assertEquals(svgRes.status, 200);

  await bus.saveDashboardSession("sid_dev", {
    userId: "user_1",
    username: "NoxDev",
    csrfToken: "csrf_dev",
    guilds: [{ id: "111111", name: "Nox Corporation", permissions: "8", owner: true }],
  });

  // Guild settings page renders textual channel/role labels and never raw "ID actuel :"
  const dashRes = await handler(
    new Request("https://discord.nox-corp.net/dashboard/111111", {
      headers: { cookie: "sentinel_sid=sid_dev" },
    }),
  );
  assertEquals(dashRes.status, 200);
  const dashHtml = await dashRes.text();
  assert(!dashHtml.includes("ID actuel :"));
  assert(dashHtml.includes("#mod-logs"));
  assert(dashHtml.includes("@Staff"));
  assert(dashHtml.includes('<optgroup label="Modération">'));
  assert(dashHtml.includes("nox-tab-viewport"));
  assert(dashHtml.includes("nox-section-disabled"));
  assert(dashHtml.includes("autoResizeTextarea"));
  assert(!dashHtml.includes('data-tab="social"'));

  // JSON SPA config save
  const apiSave = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/111111/config", {
      method: "POST",
      headers: {
        cookie: "sentinel_sid=sid_dev",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        csrfToken: "csrf_dev",
        locale: "fr",
        antiSpamEnabled: true,
        automationRules: [
          {
            id: "r1",
            name: "Rafale",
            enabled: true,
            trigger: { type: "spam_messages", threshold: 4, windowSeconds: 5 },
            action: {
              type: "timeout",
              value: 180,
              messageTemplate: "Stop {{user}} ({{duration}})",
            },
          },
        ],
        distributedPollsEnabled: true,
        distributedPollsChannelId: "ch_log",
        dynamicVoiceEnabled: false,
        dynamicVoiceTriggers: [
          {
            lobbyChannelId: "vc_lobby_1",
            categoryId: "cat_1",
            nameTemplate: "Salon 1 - {{username}}",
            controlPanelEnabled: true,
          },
          {
            lobbyChannelId: "vc_lobby_2",
            categoryId: "cat_2",
            nameTemplate: "Salon 2 - {{username}}",
            controlPanelEnabled: false,
          },
          {
            lobbyChannelId: "vc_lobby_1",
            categoryId: "cat_dup",
            nameTemplate: "Duplicate",
            controlPanelEnabled: true,
          },
        ],
      }),
    }),
  );
  assertEquals(apiSave.status, 200);
  const updatedCfg = await store.getGuildConfig("111111");
  assertEquals(updatedCfg.distributedPollsEnabled, true);
  assertEquals(updatedCfg.distributedPollsChannelId, "ch_log");
  assertEquals(updatedCfg.dynamicVoiceEnabled, false);
  assertEquals(updatedCfg.dynamicVoiceTriggers.length, 2);
  assertEquals(updatedCfg.dynamicVoiceTriggers[0].lobbyChannelId, "vc_lobby_1");
  assertEquals(updatedCfg.dynamicVoiceTriggers[1].categoryId, "cat_2");
  assertEquals(updatedCfg.dynamicVoiceLobbyChannelId, "vc_lobby_1");
  assertEquals(updatedCfg.dynamicVoiceCategoryId, "cat_1");
  assertEquals(updatedCfg.automationRules[0].action.value, 180);

  // Dashboard renders multi-trigger UI controls
  const dashMultiRes = await handler(
    new Request("https://discord.nox-corp.net/dashboard/111111", {
      headers: { cookie: "sentinel_sid=sid_dev" },
    }),
  );
  assertEquals(dashMultiRes.status, 200);
  const dashMultiHtml = await dashMultiRes.text();
  assert(dashMultiHtml.includes("nox-voice-triggers-list"));
  assert(dashMultiHtml.includes("nox-voice-trigger-add"));
  assert(dashMultiHtml.includes("Déclencheur #1"));
  assert(dashMultiHtml.includes("Déclencheur #2"));

  // Create distributed poll -> public tab /polls -> 428 if profile missing -> 200 with demographic profile -> dataset export
  const createPollRes = await handler(
    new Request("https://discord.nox-corp.net/api/polls", {
      method: "POST",
      headers: {
        cookie: "sentinel_sid=sid_dev",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        csrfToken: "csrf_dev",
        title: "Choix du thème ?",
        options: ["Obsidienne", "Ambre"],
        isPublic: true,
      }),
    }),
  );
  assertEquals(createPollRes.status, 201);
  const createdJson = await createPollRes.json();

  // Local polls must not appear on /polls or /api/polls/live
  await store.createPoll({
    id: "poll_local_hidden",
    slug: "poll-local-hidden",
    title: "Sondage Interne Caché",
    description: "",
    options: ["A", "B"],
    createdByUserId: "u_local",
    createdByUsername: "LocalAdmin",
    isPublic: true,
    scope: "local",
    sourceGuildId: "111111",
    status: "active",
  });

  // Voting without a demographic profile returns 428 { needsProfile: true }
  const voteNeedProfileRes = await handler(
    new Request(`https://discord.nox-corp.net/api/polls/${createdJson.poll.id}/vote`, {
      method: "POST",
      headers: {
        cookie: "sentinel_sid=sid_dev",
        "content-type": "application/json",
      },
      body: JSON.stringify({ csrfToken: "csrf_dev", optionIndex: 0 }),
    }),
  );
  assertEquals(voteNeedProfileRes.status, 428);
  const needProfileJson = await voteNeedProfileRes.json();
  assertEquals(needProfileJson.needsProfile, true);

  // Voting with demographic profile saves profile + records vote
  const voteRes = await handler(
    new Request(`https://discord.nox-corp.net/api/polls/${createdJson.poll.id}/vote`, {
      method: "POST",
      headers: {
        cookie: "sentinel_sid=sid_dev",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        csrfToken: "csrf_dev",
        optionIndex: 0,
        gender: "H",
        birthDate: "14/05/1998",
        nationality: "FR",
      }),
    }),
  );
  assertEquals(voteRes.status, 200);
  const voteJson = await voteRes.json();
  assertEquals(voteJson.totalVotes, 1);
  assertEquals(voteJson.counts[0], 1);

  const pollsPage = await handler(new Request("https://discord.nox-corp.net/polls"));
  assertEquals(pollsPage.status, 200);
  const pollsHtml = await pollsPage.text();
  assert(pollsHtml.includes("Choix du thème ?"));
  assert(!pollsHtml.includes("Sondage Interne Caché"));

  // Dataset JSON endpoint returns anonymized demographic aggregates
  const datasetRes = await handler(
    new Request(`https://discord.nox-corp.net/api/polls/${createdJson.poll.slug}/dataset`),
  );
  assertEquals(datasetRes.status, 200);
  const datasetJson = await datasetRes.json();
  assertEquals(datasetJson.totalVotes, 1);
  assertEquals(datasetJson.demographics.byGender.male, 1);
  assertEquals(datasetJson.demographics.byNationality.FR, 1);

  // Approving a community poll with future publishAt transitions to voting_distribution
  const scheduledPoll = await store.createPoll({
    id: "poll_sched_1",
    slug: "poll-sched-1",
    title: "Sondage Planifié",
    description: "",
    options: ["Oui", "Non"],
    createdByUserId: "u_ext",
    createdByUsername: "ExtUser",
    isPublic: true,
    scope: "distributed",
    targetLocale: "fr",
    publishAtIso: new Date(Date.now() + 3_600_000).toISOString(),
    status: "pending_approval",
  });
  const approveSchedRes = await handler(
    new Request(`https://discord.nox-corp.net/api/polls/${scheduledPoll.id}/approve`, {
      method: "POST",
      headers: {
        cookie: "sentinel_sid=sid_dev",
        "content-type": "application/json",
      },
      body: JSON.stringify({ csrfToken: "csrf_dev" }),
    }),
  );
  assertEquals(approveSchedRes.status, 200);
  const approveSchedJson = await approveSchedRes.json();
  assertEquals(approveSchedJson.poll.status, "voting_distribution");
});

Deno.test("dashboard - legal pages (/privacy, /terms, /linked-roles), landing links, and guild overview", async () => {
  const { bus, handler } = setupDashboardPortal();

  // Landing page includes full feature modules and legal links
  const homeRes = await handler(new Request("https://discord.nox-corp.net/"));
  assertEquals(homeRes.status, 200);
  const homeHtml = await homeRes.text();
  assert(homeHtml.includes("/privacy-policy.html"));
  assert(homeHtml.includes("/terms-of-service.html"));
  assert(homeHtml.includes("/linked-roles"));
  assert(homeHtml.includes("Salons Vocaux Dynamiques"));
  assert(homeHtml.includes("Gatekeeper &amp; Anti-Raid"));
  const footerStart = homeHtml.indexOf('<footer class="nox-footer">');
  assert(footerStart !== -1);
  const footerHtml = homeHtml.slice(footerStart);
  assert(!footerHtml.includes("Console Serveurs"));
  assert(!footerHtml.includes('href="/polls"'));
  assert(!footerHtml.includes("Suite Discord Self-Hosted"));

  // /privacy-policy.html (+ /privacy 301 redirect)
  const privRedir = await handler(new Request("https://discord.nox-corp.net/privacy"));
  assertEquals(privRedir.status, 301);
  assertEquals(privRedir.headers.get("location"), "/privacy-policy.html");

  const privRes = await handler(new Request("https://discord.nox-corp.net/privacy-policy.html"));
  assertEquals(privRes.status, 200);
  const privHtml = await privRes.text();
  assert(privHtml.includes("Nox Connect"));
  assert(privHtml.includes("discord@nox-corp.net"));
  assert(privHtml.includes("RGPD Art. 6(1)"));
  assert(privHtml.includes("HMAC-SHA256"));

  // /terms-of-service.html (+ /terms 301 redirect)
  const termsRedir = await handler(new Request("https://discord.nox-corp.net/terms"));
  assertEquals(termsRedir.status, 301);
  assertEquals(termsRedir.headers.get("location"), "/terms-of-service.html");

  const termsRes = await handler(new Request("https://discord.nox-corp.net/terms-of-service.html"));
  assertEquals(termsRes.status, 200);
  const termsHtml = await termsRes.text();
  assert(termsHtml.includes("Conditions d'Utilisation"));
  assert(termsHtml.includes("discord@nox-corp.net"));
  assert(termsHtml.includes("/privacy-policy.html"));

  // /linked-roles
  const lrRes = await handler(new Request("https://discord.nox-corp.net/linked-roles"));
  assertEquals(lrRes.status, 200);
  const lrHtml = await lrRes.text();
  assert(lrHtml.includes("Vérification des Rôles Liés"));
  assert(lrHtml.includes("/linked-roles/start"));

  // Guild overview tab shows categories, channels, members, status, roles & online/offline counts
  await bus.setGuildPresences("111111", { u1: "online", b1: "dnd" });
  await bus.saveDashboardSession("sid_overview", {
    userId: "user_admin_1",
    username: "Nox",
    csrfToken: "csrf_overview",
    guilds: [{ id: "111111", name: "Nox Corporation", permissions: "8", owner: true }],
  });

  const dashRes = await handler(
    new Request("https://discord.nox-corp.net/dashboard/111111", {
      headers: { cookie: "sentinel_sid=sid_overview" },
    }),
  );
  assertEquals(dashRes.status, 200);
  const dashHtml = await dashRes.text();
  assert(dashHtml.includes('data-tab="overview"'));
  assert(dashHtml.includes(">Canaux<"));
  assert(dashHtml.includes(">Membres<"));
  assert(!dashHtml.includes("Sync Redis Temps Réel"));
  assert(dashHtml.includes("@nox_one"));
  assert(dashHtml.includes("@alice"));
  assert(dashHtml.includes("is-online"));
  assert(dashHtml.includes("is-dnd"));
  assert(dashHtml.includes("is-offline"));
  assert(dashHtml.includes("Membres totaux"));
  assert(dashHtml.includes(">42<"));
  assert(dashHtml.includes(">15<"));
  assert(dashHtml.includes(">27<"));
});

Deno.test("dashboard - Discord Interactions & Webhooks endpoints enforce Ed25519 signatures and handle PING", async () => {
  const kp = (await crypto.subtle.generateKey(
    { name: "Ed25519" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const pubHex = bytesToHex(new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)));
  const { handler } = setupDashboardPortal({ discordPublicKey: pubHex });

  async function signReq(ts: string, body: string): Promise<string> {
    const sig = new Uint8Array(
      await crypto.subtle.sign(
        "Ed25519",
        kp.privateKey,
        new TextEncoder().encode(`${ts}${body}`).buffer as ArrayBuffer,
      ),
    );
    return bytesToHex(sig);
  }

  const nowTs = String(Math.floor(Date.now() / 1000));
  const nowTs2 = String(Math.floor(Date.now() / 1000) + 1);

  // 1. Interactions invalid signature -> 401
  const badInter = await handler(
    new Request("https://discord.nox-corp.net/api/discord/interactions", {
      method: "POST",
      headers: {
        "x-signature-ed25519": "00".repeat(64),
        "x-signature-timestamp": nowTs,
      },
      body: JSON.stringify({ type: 1 }),
    }),
  );
  assertEquals(badInter.status, 401);

  // 2. Interactions valid PING -> 200 { type: 1 }
  const pingBody = JSON.stringify({ type: 1 });
  const pingSig = await signReq(nowTs, pingBody);
  const okInter = await handler(
    new Request("https://discord.nox-corp.net/api/discord/interactions", {
      method: "POST",
      headers: {
        "x-signature-ed25519": pingSig,
        "x-signature-timestamp": nowTs,
        "content-type": "application/json",
      },
      body: pingBody,
    }),
  );
  assertEquals(okInter.status, 200);
  assertEquals(await okInter.json(), { type: 1 });

  // 3. Webhooks invalid signature -> 401
  const badWh = await handler(
    new Request("https://discord.nox-corp.net/api/discord/webhooks", {
      method: "POST",
      headers: {
        "x-signature-ed25519": "00".repeat(64),
        "x-signature-timestamp": nowTs2,
      },
      body: JSON.stringify({ type: 0 }),
    }),
  );
  assertEquals(badWh.status, 401);

  // 4. Webhooks valid PING -> 204
  const whBody = JSON.stringify({ version: 1, type: 0 });
  const whSig = await signReq(nowTs2, whBody);
  const okWh = await handler(
    new Request("https://discord.nox-corp.net/api/discord/webhooks", {
      method: "POST",
      headers: {
        "x-signature-ed25519": whSig,
        "x-signature-timestamp": nowTs2,
        "content-type": "application/json",
      },
      body: whBody,
    }),
  );
  assertEquals(okWh.status, 204);
});

Deno.test("dashboard - PWA manifest, Linked Roles via /auth/discord/callback, and Supabase-style SPA workspace", async () => {
  const { bus, handler } = setupDashboardPortal();

  // 1. PWA manifest
  const manifestRes = await handler(
    new Request("https://discord.nox-corp.net/manifest.webmanifest"),
  );
  assertEquals(manifestRes.status, 200);
  assert(manifestRes.headers.get("content-type")?.includes("application/manifest+json"));
  const manifestJson = await manifestRes.json();
  assertEquals(manifestJson.display, "standalone");

  // 2. Linked Roles uses /auth/discord/callback as redirect_uri (avoids Discord redirect_uri mismatch)
  const startRes = await handler(new Request("https://discord.nox-corp.net/linked-roles/start"));
  assertEquals(startRes.status, 302);
  const location = new URL(startRes.headers.get("location")!);
  assertEquals(
    location.searchParams.get("redirect_uri"),
    "https://discord.nox-corp.net/auth/discord/callback",
  );
  assertEquals(location.searchParams.get("scope"), "identify role_connections.write");
  const lrState = location.searchParams.get("state")!;
  assert(lrState.length > 10);

  const cbRes = await handler(
    new Request(
      `https://discord.nox-corp.net/auth/discord/callback?code=lr_code&state=${
        encodeURIComponent(lrState)
      }`,
    ),
  );
  assertEquals(cbRes.status, 200);
  const cbHtml = await cbRes.text();
  assert(cbHtml.includes("SYNCHRONISATION RÉUSSIE"));
  assert(cbHtml.includes("Nox"));

  // 3. Dashboard SPA/PWA workspace layout + versioned CSS
  await bus.saveDashboardSession("sid_spa", {
    userId: "user_admin_1",
    username: "Nox",
    csrfToken: "csrf_spa",
    guilds: [{ id: "111111", name: "Nox Corporation", permissions: "8", owner: true }],
  });
  const dashRes = await handler(
    new Request("https://discord.nox-corp.net/dashboard/111111", {
      headers: { cookie: "sentinel_sid=sid_spa" },
    }),
  );
  assertEquals(dashRes.status, 200);
  const dashHtml = await dashRes.text();
  assert(dashHtml.includes("/static/nox-portal.css?v="));
  assert(dashHtml.includes("nox-app-body"));
  assert(dashHtml.includes("nox-workspace"));
  assert(dashHtml.includes("nox-sidebar"));
  assert(dashHtml.includes("nox-tab-viewport"));
  assert(dashHtml.includes("nox-voice-toggle"));
});

Deno.test("dashboard - ticket management API (claim, close, reopen, lock, and counter reset)", async () => {
  const { store, bus, handler } = setupDashboardPortal();

  await bus.saveDashboardSession("sid_tickets", {
    userId: "user_admin_1",
    username: "Nox",
    csrfToken: "csrf_tickets",
    guilds: [{ id: "111111", name: "Nox Corporation", permissions: "8", owner: true }],
  });

  const ticket = await store.createTicket({
    guildId: "111111",
    threadId: "th_9001",
    parentChannelId: "ch_log",
    authorId: "u1",
    category: "support",
    subject: "Aide vocaux",
  });
  assertEquals(ticket.ticketNumber, 1);

  // 1. Reset counter while ticket is open -> 409 Conflict
  const badReset = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/111111/tickets/reset", {
      method: "POST",
      headers: { cookie: "sentinel_sid=sid_tickets", "content-type": "application/json" },
      body: JSON.stringify({ csrfToken: "csrf_tickets" }),
    }),
  );
  assertEquals(badReset.status, 409);

  // 2. Claim ticket from dashboard
  const claimRes = await handler(
    new Request(
      "https://discord.nox-corp.net/api/dashboard/guilds/111111/tickets/th_9001/claim",
      {
        method: "POST",
        headers: { cookie: "sentinel_sid=sid_tickets", "content-type": "application/json" },
        body: JSON.stringify({ csrfToken: "csrf_tickets" }),
      },
    ),
  );
  assertEquals(claimRes.status, 200);
  const claimJson = await claimRes.json();
  assertEquals(claimJson.ticket.status, "claimed");

  // 3. Close ticket from dashboard
  const closeRes = await handler(
    new Request(
      "https://discord.nox-corp.net/api/dashboard/guilds/111111/tickets/th_9001/close",
      {
        method: "POST",
        headers: { cookie: "sentinel_sid=sid_tickets", "content-type": "application/json" },
        body: JSON.stringify({ csrfToken: "csrf_tickets", reason: "Résolu" }),
      },
    ),
  );
  assertEquals(closeRes.status, 200);
  const closeJson = await closeRes.json();
  assertEquals(closeJson.ticket.status, "closed");
  assertEquals(closeJson.openCount, 0);

  // 4. Reopen ticket from dashboard, then re-close it
  const reopenRes = await handler(
    new Request(
      "https://discord.nox-corp.net/api/dashboard/guilds/111111/tickets/th_9001/reopen",
      {
        method: "POST",
        headers: { cookie: "sentinel_sid=sid_tickets", "content-type": "application/json" },
        body: JSON.stringify({ csrfToken: "csrf_tickets" }),
      },
    ),
  );
  assertEquals(reopenRes.status, 200);
  const reopenJson = await reopenRes.json();
  assertEquals(reopenJson.ticket.status, "open");

  const recloseRes = await handler(
    new Request(
      "https://discord.nox-corp.net/api/dashboard/guilds/111111/tickets/th_9001/close",
      {
        method: "POST",
        headers: { cookie: "sentinel_sid=sid_tickets", "content-type": "application/json" },
        body: JSON.stringify({ csrfToken: "csrf_tickets", reason: "Clôture finale" }),
      },
    ),
  );
  assertEquals(recloseRes.status, 200);

  // 5. Reset counter now that 0 tickets are open -> 200 OK & purges closed tickets
  const okReset = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/111111/tickets/reset", {
      method: "POST",
      headers: { cookie: "sentinel_sid=sid_tickets", "content-type": "application/json" },
      body: JSON.stringify({ csrfToken: "csrf_tickets" }),
    }),
  );
  assertEquals(okReset.status, 200);
  const resetJson = await okReset.json();
  assertEquals(resetJson.purgedTickets, 1);
  const cfgAfterReset = await store.getGuildConfig("111111");
  assertEquals(cfgAfterReset.nextTicketNumber, 1);
  const remainingTickets = await store.listGuildTickets("111111");
  assertEquals(remainingTickets.length, 0);
});

Deno.test("dashboard - setup-server, embeds/send, and moderation history API", async () => {
  const store = new InMemoryStore();
  const bus = new InMemoryCoordBus();
  await store.upsertGuildConfig("111111", {
    staffRoleId: "role_staff",
    modLogChannelId: "chan_mod",
    ticketLogChannelId: "chan_tlog",
    verificationChannelId: "chan_verify",
  });
  await store.createModerationCase({
    guildId: "111111",
    targetUserId: "u_bad",
    targetUsername: "BadUser",
    moderatorId: "mod_1",
    moderatorUsername: "ModOne",
    action: "warn",
    reason: "Spam répété",
  });

  const overwritesApplied: Array<{ channelId: string; overwriteId: string }> = [];
  let botPosition = 2; // <= staffRole position (5) initially

  const handler = createPortalHandler({
    store,
    bus,
    registry: new OAuthProviderRegistry(),
    oauthSybilPepper: "test-pepper",
    newsWebhookSecret: "test-secret",
    logger: new Logger("test:portal:setup", "error"),
    discordClientId: "bot_123",
    discordClientSecret: "secret",
    discordApi: {
      exchangeOAuthCode: () => Promise.resolve("tok"),
      fetchCurrentUser: () => Promise.resolve({ id: "u1", username: "Admin" }),
      fetchUserGuilds: () => Promise.resolve([]),
      checkBotInGuild: () => Promise.resolve(true),
      fetchGuildChannels: () =>
        Promise.resolve([
          { id: "chan_mod", name: "logs-mod", type: 0 },
          { id: "chan_verify", name: "verification", type: 0 },
        ]),
      fetchGuildRoles: () =>
        Promise.resolve([{ id: "role_staff", name: "Modération", managed: false, position: 5 }]),
      fetchGuildRoleHierarchy: () =>
        Promise.resolve({
          botHighestPosition: botPosition,
          roles: [{ id: "role_staff", name: "Modération", managed: false, position: 5 }],
        }),
      putChannelPermissionOverwrite: (channelId: string, overwriteId: string) => {
        overwritesApplied.push({ channelId, overwriteId });
        return Promise.resolve(true);
      },
      reorderGuildRoles: () => Promise.resolve(true),
      sendChannelMessage: (_ch: string, _payload: Record<string, unknown>) =>
        Promise.resolve({ id: "msg_embed_1" }),
    },
  });

  await bus.saveDashboardSession("sid_setup", {
    userId: "u1",
    username: "Admin",
    csrfToken: "csrf_setup",
    guilds: [{ id: "111111", name: "Nox Server", permissions: "8", owner: true }],
  });

  // 1. Setup blocked when bot role <= staff role
  const blockedRes = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/111111/setup-server", {
      method: "POST",
      headers: { cookie: "sentinel_sid=sid_setup", "content-type": "application/json" },
      body: JSON.stringify({ csrfToken: "csrf_setup" }),
    }),
  );
  assertEquals(blockedRes.status, 409);

  // 2. Raise bot role above staff -> setup succeeds and sets channel overwrites
  botPosition = 10;
  const okSetup = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/111111/setup-server", {
      method: "POST",
      headers: { cookie: "sentinel_sid=sid_setup", "content-type": "application/json" },
      body: JSON.stringify({ csrfToken: "csrf_setup" }),
    }),
  );
  assertEquals(okSetup.status, 200);
  const cfgAfterSetup = await store.getGuildConfig("111111");
  assertEquals(cfgAfterSetup.initialSetupCompleted, true);
  assert(overwritesApplied.some((o) => o.channelId === "chan_mod" && o.overwriteId === "111111"));
  assert(
    overwritesApplied.some((o) => o.channelId === "chan_verify" && o.overwriteId === "111111"),
  );

  // 3. Send custom embed
  const embRes = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/111111/embeds/send", {
      method: "POST",
      headers: { cookie: "sentinel_sid=sid_setup", "content-type": "application/json" },
      body: JSON.stringify({
        csrfToken: "csrf_setup",
        channelId: "chan_mod",
        embed: { title: "Annonce", description: "Bienvenue", color: "#EAB308" },
      }),
    }),
  );
  assertEquals(embRes.status, 200);
  const embJson = await embRes.json();
  assertEquals(embJson.messageId, "msg_embed_1");

  // 4. Moderation history & revoke
  const modListRes = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/111111/moderation", {
      headers: { cookie: "sentinel_sid=sid_setup" },
    }),
  );
  assertEquals(modListRes.status, 200);
  const modListJson = await modListRes.json();
  assertEquals(modListJson.cases.length, 1);

  const revokeRes = await handler(
    new Request(
      `https://discord.nox-corp.net/api/dashboard/guilds/111111/moderation/${
        modListJson.cases[0].id
      }/revoke`,
      {
        method: "POST",
        headers: { cookie: "sentinel_sid=sid_setup", "content-type": "application/json" },
        body: JSON.stringify({ csrfToken: "csrf_setup" }),
      },
    ),
  );
  assertEquals(revokeRes.status, 200);
  assertEquals(await store.countActiveWarnings("111111", "u_bad"), 0);

  // 5. Dashboard HTML contains updated tabs and Material Design Trigger->Action classes
  const dashHtmlRes = await handler(
    new Request("https://discord.nox-corp.net/dashboard/111111", {
      headers: { cookie: "sentinel_sid=sid_setup" },
    }),
  );
  assertEquals(dashHtmlRes.status, 200);
  const html = await dashHtmlRes.text();
  assert(
    html.includes('data-label="Gestion d&#39;événements"') ||
      html.includes('data-label="Gestion d\'événements"'),
  );
  assert(
    html.includes("Gestionnaire d&#39;événements") || html.includes("Gestionnaire d'événements"),
  );
  assert(html.includes("Material+Symbols+Outlined"));
  assert(html.includes('data-label="Gatekeeper"'));
  assert(html.includes('data-label="Embeds"'));
  assert(html.includes('data-label="Modération"'));
  assert(html.includes("Activer la réécriture des liens sociaux"));
  assert(html.includes("md-chain-group"));
  assert(html.includes("nox-live-pill"));
  for (const oldEmoji of ["🧭", "⚙️", "⚡", "🔐", "🎫", "✨", "⚖️", "📁", "📎", "📤"]) {
    assertEquals(html.includes(oldEmoji), false);
  }
});

Deno.test("dashboard - island hydration endpoints (ETag 304) and SSE live sync stream", async () => {
  const store = new InMemoryStore();
  const bus = new InMemoryCoordBus();
  await store.createTicket({
    guildId: "111111",
    threadId: "th_live_1",
    parentChannelId: "ch_t",
    authorId: "u1",
    authorName: "Alice",
    threadName: "ticket-support-alice",
    category: "support",
    subject: "Test Live",
    attachmentCount: 2,
  });
  await store.createModerationCase({
    guildId: "111111",
    targetUserId: "u2",
    targetUsername: "Bob",
    moderatorId: "u1",
    moderatorUsername: "Admin",
    action: "warn",
    reason: "Test SSE",
  });
  await bus.updateGuildMemberPresence("111111", "u1", "online");
  await bus.updateGuildVoiceState("111111", "u1", "vc_1");

  let discordMemberCalls = 0;
  const handler = createPortalHandler({
    store,
    bus,
    registry: new OAuthProviderRegistry(),
    oauthSybilPepper: "test-pepper",
    newsWebhookSecret: "test-secret",
    logger: new Logger("test:portal:live", "error"),
    discordClientId: "bot_123",
    discordClientSecret: "secret",
    discordApi: {
      exchangeOAuthCode: () => Promise.resolve("tok"),
      fetchCurrentUser: () => Promise.resolve({ id: "u1", username: "Admin" }),
      fetchUserGuilds: () => Promise.resolve([]),
      checkBotInGuild: () => Promise.resolve(true),
      fetchGuildChannels: () =>
        Promise.resolve([
          { id: "ch_t", name: "tickets", type: 0 },
          { id: "vc_1", name: "Vocal Général", type: 2 },
        ]),
      fetchGuildRoles: () => Promise.resolve([]),
      fetchGuildMembers: () => {
        discordMemberCalls++;
        return Promise.resolve([
          { id: "u1", username: "alice", displayName: "Alice", bot: false, roleIds: [] },
          { id: "bot_1", username: "sentinel", displayName: "Sentinel", bot: true, roleIds: [] },
        ]);
      },
    },
  });

  await bus.saveDashboardSession("sid_live", {
    userId: "u1",
    username: "Admin",
    csrfToken: "csrf_live",
    guilds: [{ id: "111111", name: "Nox Server", permissions: "8", owner: true }],
  });

  // 1. Islands overview + cache TTL + ETag 304
  const ovRes = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/111111/islands/overview", {
      headers: { cookie: "sentinel_sid=sid_live" },
    }),
  );
  assertEquals(ovRes.status, 200);
  const ovEtag = ovRes.headers.get("ETag");
  assert(ovEtag);
  const ovJson = await ovRes.json();
  assertEquals(ovJson.onlineCount, 1);
  assertEquals(ovJson.voiceMembersByChannel.vc_1.length, 1);
  assertEquals(ovJson.voiceMembersByChannel.vc_1[0].displayName, "Alice");
  assert(Array.isArray(ovJson.channels) && ovJson.channels.length >= 1);
  assert(Array.isArray(ovJson.roles));
  assert(Array.isArray(ovJson.members) && ovJson.members.length >= 1);

  // Overview SSR renders voice member under vc_1 and Bot pill using nox-role-pill
  const ssrRes = await handler(
    new Request("https://discord.nox-corp.net/dashboard/111111", {
      headers: { cookie: "sentinel_sid=sid_live" },
    }),
  );
  assertEquals(ssrRes.status, 200);
  const ssrHtml = await ssrRes.text();
  assert(ssrHtml.includes('data-voice-channel-id="vc_1"'));
  assert(ssrHtml.includes("Alice"));
  assert(ssrHtml.includes('class="nox-role-pill"') && ssrHtml.includes(">Bot<"));
  assert(ssrHtml.includes('id="__NOX_BOOTSTRAP__"'));
  assert(ssrHtml.includes("/static/islands/dashboard.js"));

  const bundleRes = await handler(
    new Request("https://discord.nox-corp.net/static/islands/dashboard.js"),
  );
  assertEquals(bundleRes.status, 200);
  assertEquals(bundleRes.headers.get("Content-Type"), "application/javascript; charset=utf-8");

  const ov304 = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/111111/islands/overview", {
      headers: { cookie: "sentinel_sid=sid_live", "if-none-match": ovEtag! },
    }),
  );
  assertEquals(ov304.status, 304);
  // Served from L1 TTL cache without hitting Discord REST again
  assertEquals(discordMemberCalls, 1);

  // 2. Islands tickets & moderation
  const tkRes = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/111111/islands/tickets", {
      headers: { cookie: "sentinel_sid=sid_live" },
    }),
  );
  assertEquals(tkRes.status, 200);
  const tkJson = await tkRes.json();
  assertEquals(tkJson.tickets.length, 1);
  assertEquals(tkJson.tickets[0].attachmentCount, 2);

  const modRes = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/111111/islands/moderation", {
      headers: { cookie: "sentinel_sid=sid_live" },
    }),
  );
  assertEquals(modRes.status, 200);
  const modJson = await modRes.json();
  assertEquals(modJson.cases.length, 1);

  // 3. SSE live stream receives dashboard.sync event and cleans up cleanly on abort
  const ac = new AbortController();
  const sseRes = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/111111/events", {
      headers: { cookie: "sentinel_sid=sid_live" },
      signal: ac.signal,
    }),
  );
  assertEquals(sseRes.status, 200);
  assertEquals(sseRes.headers.get("Content-Type"), "text/event-stream; charset=utf-8");

  const reader = sseRes.body!.getReader();
  const decoder = new TextDecoder();
  const firstChunk = await reader.read();
  assert(decoder.decode(firstChunk.value).includes("event: connected"));

  await bus.publishEvent({ type: "dashboard.sync", guildId: "111111", scope: "tickets" });
  const syncChunk = await reader.read();
  const syncText = decoder.decode(syncChunk.value);
  assert(syncText.includes("event: sync"));
  assert(syncText.includes('"scope":"tickets"'));

  await reader.cancel();
  ac.abort();

  // 4. Island config + ETag 304
  const cfgRes = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/111111/islands/config", {
      headers: { cookie: "sentinel_sid=sid_live" },
    }),
  );
  assertEquals(cfgRes.status, 200);
  const cfgEtag = cfgRes.headers.get("ETag");
  assert(cfgEtag);
  const cfg304 = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/111111/islands/config", {
      headers: { cookie: "sentinel_sid=sid_live", "if-none-match": cfgEtag! },
    }),
  );
  assertEquals(cfg304.status, 304);

  // 5. Public Polls live ETag + SSE stream
  await store.createPoll({
    id: "poll_live_1",
    slug: "poll-live-1",
    title: "Sondage SSE",
    description: "",
    options: ["Oui", "Non"],
    createdByUserId: "u1",
    createdByUsername: "Admin",
    isPublic: true,
    status: "active",
  });

  const pollsLiveRes = await handler(new Request("https://discord.nox-corp.net/api/polls/live"));
  assertEquals(pollsLiveRes.status, 200);
  const pollsEtag = pollsLiveRes.headers.get("ETag");
  assert(pollsEtag);
  const polls304 = await handler(
    new Request("https://discord.nox-corp.net/api/polls/live", {
      headers: { "if-none-match": pollsEtag! },
    }),
  );
  assertEquals(polls304.status, 304);

  const pollAc = new AbortController();
  const pollSseRes = await handler(
    new Request("https://discord.nox-corp.net/api/polls/events", { signal: pollAc.signal }),
  );
  assertEquals(pollSseRes.status, 200);
  const pReader = pollSseRes.body!.getReader();
  const pFirst = await pReader.read();
  assert(decoder.decode(pFirst.value).includes("event: connected"));

  await bus.publishEvent({ type: "poll.updated", pollId: "poll_live_1" });
  const pSync = await pReader.read();
  const pSyncText = decoder.decode(pSync.value);
  assert(pSyncText.includes("event: poll_sync"));
  assert(pSyncText.includes('"pollId":"poll_live_1"'));

  await pReader.cancel();
  pollAc.abort();
});

Deno.test("portal/security - CORS, security headers, webhook replay/size limits, setup wizard & help drawer", async () => {
  const store = new InMemoryStore();
  const bus = new InMemoryCoordBus();
  await bus.saveDashboardSession("sid_sec", {
    userId: "u_sec",
    username: "SecAdmin",
    csrfToken: "csrf_sec",
    guilds: [{ id: "222222", name: "Sec Guild", permissions: "8", owner: true }],
  });
  await store.upsertGuildConfig("222222", { initialSetupCompleted: false });

  const handler = createPortalHandler({
    store,
    bus,
    registry: new OAuthProviderRegistry(),
    oauthSybilPepper: "test-pepper-at-least-32-characters-long-1234",
    newsWebhookSecret: "test-news-secret",
    logger: new Logger("test", "error"),
    portalBaseUrl: "https://discord.nox-corp.net",
    discordPublicKey: "0".repeat(64),
    discordClientId: "app_1",
    corsAllowedOrigins: ["https://admin.nox-corp.net"],
    discordApi: {
      exchangeOAuthCode: () => Promise.reject(new Error("unused")),
      fetchCurrentUser: () => Promise.reject(new Error("unused")),
      fetchUserGuilds: () => Promise.reject(new Error("unused")),
      checkBotInGuild: () => Promise.resolve(true),
      fetchGuildChannels: () => Promise.resolve([{ id: "ch_1", name: "logs", type: 0 }]),
      fetchGuildRoles: () =>
        Promise.resolve([{ id: "r_staff", name: "Staff", position: 2, managed: false }]),
      fetchGuildRoleHierarchy: () =>
        Promise.resolve({
          botHighestPosition: 5,
          roles: [{ id: "r_staff", name: "Staff", position: 2, managed: false }],
        }),
    },
  });

  // 1. CORS OPTIONS preflight (allowed vs denied)
  const optOk = await handler(
    new Request("https://discord.nox-corp.net/api/polls/live", {
      method: "OPTIONS",
      headers: { Origin: "https://admin.nox-corp.net" },
    }),
  );
  assertEquals(optOk.status, 204);
  assertEquals(optOk.headers.get("Access-Control-Allow-Origin"), "https://admin.nox-corp.net");

  const optDenied = await handler(
    new Request("https://discord.nox-corp.net/api/polls/live", {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example" },
    }),
  );
  assertEquals(optDenied.status, 403);

  // 2. Security headers + Discord stale timestamp rejection
  const staleTs = String(Math.floor(Date.now() / 1000) - 600);
  const replayRes = await handler(
    new Request("https://discord.nox-corp.net/api/discord/interactions", {
      method: "POST",
      headers: {
        "x-signature-ed25519": "0".repeat(128),
        "x-signature-timestamp": staleTs,
      },
      body: "{}",
    }),
  );
  assertEquals(replayRes.status, 401);
  assertEquals(replayRes.headers.get("X-Content-Type-Options"), "nosniff");
  assertEquals(replayRes.headers.get("X-Frame-Options"), "DENY");

  // 3. News webhook rejects oversized payloads (> 256 KiB)
  const bigRes = await handler(
    new Request("https://discord.nox-corp.net/api/webhooks/news/src1", {
      method: "POST",
      headers: { "x-hub-signature-256": "sha256=deadbeef" },
      body: "a".repeat(270_000),
    }),
  );
  assertEquals(bigRes.status, 413);

  // 4. Dashboard renders mandatory setup modal & help drawer
  const dashRes = await handler(
    new Request("https://discord.nox-corp.net/dashboard/222222", {
      headers: { cookie: "sentinel_sid=sid_sec" },
    }),
  );
  assertEquals(dashRes.status, 200);
  const html = await dashRes.text();
  assert(html.includes('id="nox-setup-modal-backdrop"'));
  assert(html.includes('data-mandatory="1"'));
  assert(html.includes('id="nox-help-drawer"'));
  assert(html.includes('id="nox-help-toggle-btn"'));

  // 5. Setup check & setup-server completion
  const checkRes = await handler(
    new Request(
      "https://discord.nox-corp.net/api/dashboard/guilds/222222/setup-check?staffRoleId=r_staff",
      { headers: { cookie: "sentinel_sid=sid_sec" } },
    ),
  );
  assertEquals(checkRes.status, 200);
  const checkJson = await checkRes.json();
  assertEquals(checkJson.checked, true);
  assertEquals(checkJson.isValid, true);

  const setupRes = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/222222/setup-server", {
      method: "POST",
      headers: {
        cookie: "sentinel_sid=sid_sec",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        csrfToken: "csrf_sec",
        staffRoleId: "r_staff",
        modLogChannelId: "ch_1",
      }),
    }),
  );
  assertEquals(setupRes.status, 200);
  const updatedCfg = await store.getGuildConfig("222222");
  assertEquals(updatedCfg.initialSetupCompleted, true);
  assertEquals(updatedCfg.staffRoleId, "r_staff");
  assertEquals(updatedCfg.modLogChannelId, "ch_1");

  // 6. Dashboard renders all 6 OAuth2 checkboxes, message formats, and voice control panel option
  assert(html.includes('name="required_oauth_providers"'));
  for (const pid of ["x", "twitch", "youtube", "reddit", "steam", "meta", "threads", "instagram"]) {
    assert(html.includes(`value="${pid}"`));
  }
  assert(html.includes('name="welcome_message_format"'));
  assert(html.includes('name="ticket_welcome_format"'));
  assert(html.includes('name="voice_trigger_panel"'));

  // 7. Saving config allows empty requiredOauthProviders: [] + embed formats + voice panel toggle
  const saveEmptyOauthRes = await handler(
    new Request("https://discord.nox-corp.net/api/dashboard/guilds/222222/config", {
      method: "POST",
      headers: {
        cookie: "sentinel_sid=sid_sec",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        csrfToken: "csrf_sec",
        raidModeActive: true,
        requiredOauthProviders: [],
        welcomeMessageFormat: "embed",
        ticketWelcomeFormat: "embed",
        dynamicVoiceControlPanelEnabled: false,
        automationRules: [],
      }),
    }),
  );
  assertEquals(saveEmptyOauthRes.status, 200);
  const savedCfg = await store.getGuildConfig("222222");
  assertEquals(savedCfg.raidModeActive, true);
  assertEquals(savedCfg.requiredOauthProviders, []);
  assertEquals(savedCfg.welcomeMessageFormat, "embed");
  assertEquals(savedCfg.ticketWelcomeFormat, "embed");
  assertEquals(savedCfg.dynamicVoiceControlPanelEnabled, false);

  // 8. Meta User Data Deletion page, callback & 1024x1024 PNG app icon
  const delPageRes = await handler(
    new Request("https://discord.nox-corp.net/data-deletion.html?code=del_test123"),
  );
  assertEquals(delPageRes.status, 200);
  const delHtml = await delPageRes.text();
  assert(delHtml.includes("del_test123"));

  const delRedir = await handler(
    new Request("https://discord.nox-corp.net/data-deletion"),
  );
  assertEquals(delRedir.status, 301);
  assertEquals(delRedir.headers.get("Location"), "/data-deletion.html");

  const metaDelRes = await handler(
    new Request("https://discord.nox-corp.net/api/meta/data-deletion", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "signed_request=",
    }),
  );
  assertEquals(metaDelRes.status, 200);
  const metaDelJson = await metaDelRes.json();
  assert(typeof metaDelJson.confirmation_code === "string");
  assert(metaDelJson.url.includes("/data-deletion.html?code="));

  const iconRes = await handler(
    new Request("https://discord.nox-corp.net/static/brand/app-icon-1024.png"),
  );
  assertEquals(iconRes.status, 200);
  assertEquals(iconRes.headers.get("Content-Type"), "image/png");
});
