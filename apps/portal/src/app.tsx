import {
  type AntiSpamAction,
  computePkceChallengeS256,
  computeSybilAccountHash,
  type DashboardSession,
  escapeHtml,
  generateOpaqueToken,
  generatePkceVerifier,
  type GuildLocale,
  type LinkFixRuleId,
  type Logger,
  MultiRegionStore,
  normalizeGender,
  normalizeNationality,
  type OAuthProvider,
  type OAuthProviderRegistry,
  parseBirthDateToIso,
  type RuntimeCoordBus,
  sanitizeAutomationRules,
  sanitizeDynamicVoiceTriggers,
  type SentinelStore,
  verifyDiscordEd25519Signature,
  verifyHmacSha256Hex,
} from "@sentinel/shared";
import { canManageGuild, type PortalDiscordApi } from "./discord_api.ts";
import {
  renderDashboardGuildListPage,
  renderGuildSettingsPage,
  renderLandingPage,
} from "./ui/dashboard.tsx";
import { renderHtmlPage } from "./ui/layout.tsx";
import {
  renderDataDeletionPage,
  renderLinkedRolesPage,
  renderPrivacyPolicyPage,
  renderTermsOfServicePage,
} from "./ui/legal.tsx";
import { renderPollsPage } from "./ui/polls.tsx";
import { renderVerifyHubPage } from "./ui/verify.tsx";

export interface PortalDependencies {
  store: SentinelStore;
  bus: RuntimeCoordBus;
  registry: OAuthProviderRegistry;
  oauthSybilPepper: string;
  newsWebhookSecret: string;
  logger: Logger;
  portalBaseUrl?: string;
  discordClientId?: string;
  discordClientSecret?: string;
  discordPublicKey?: string;
  discordInviteUrl?: string;
  discordApi?: PortalDiscordApi;
  botOwnerDiscordId?: string;
  metaClientSecret?: string;
  threadsClientSecret?: string;
  corsAllowedOrigins?: string[];
}

const SESSION_COOKIE_NAME = "sentinel_sid";

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.get("cookie") ?? "";
  const result: Record<string, string> = {};
  for (const pair of header.split(";")) {
    const idx = pair.indexOf("=");
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function clampInt(raw: string | null, min: number, max: number, fallback: number): number {
  if (raw === null || raw.trim() === "") return fallback;
  const n = Number.parseInt(raw, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function buildSessionCookieHeader(
  sessionId: string,
  maxAgeSeconds: number,
  isHttps: boolean,
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionId)}`,
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (isHttps) parts.push("Secure");
  return parts.join("; ");
}

/**
 * Construit le gestionnaire HTTP Fetch standard (`Request -> Promise<Response>`) du Portail OAuth & Webhooks.
 */
export function createPortalHandler(deps: PortalDependencies): (req: Request) => Promise<Response> {
  const {
    store,
    bus,
    registry,
    oauthSybilPepper,
    newsWebhookSecret,
    logger,
    discordClientId,
    discordPublicKey,
    discordInviteUrl,
    discordApi,
    botOwnerDiscordId,
  } = deps;

  const isDevOwner = (session?: DashboardSession): boolean =>
    Boolean(session && (!botOwnerDiscordId || session.userId === botOwnerDiscordId));

  const resolveBaseUrl = (reqUrl: URL): string =>
    (deps.portalBaseUrl ?? reqUrl.origin).replace(/\/+$/, "");

  const resolveInviteUrl = (baseUrl: string): string => {
    if (discordInviteUrl) return discordInviteUrl;
    if (!discordClientId) return "";
    const redirectBack = encodeURIComponent(`${baseUrl}/dashboard`);
    return `https://discord.com/oauth2/authorize?client_id=${discordClientId}&permissions=564413213043734&integration_type=0&scope=bot+applications.commands&response_type=code&redirect_uri=${redirectBack}`;
  };

  const getActiveSession = async (req: Request): Promise<DashboardSession | undefined> => {
    const sid = parseCookies(req)[SESSION_COOKIE_NAME];
    if (!sid) return undefined;
    return await bus.getDashboardSession(sid);
  };

  // Cache L1 TTL (20s) pour alléger les appels Discord REST sur la dashboard
  interface CachedGuildMeta {
    expiresAtMs: number;
    channels: Awaited<ReturnType<PortalDiscordApi["fetchGuildChannels"]>>;
    roles: Awaited<ReturnType<PortalDiscordApi["fetchGuildRoles"]>>;
    overview: Awaited<ReturnType<NonNullable<PortalDiscordApi["fetchGuildOverview"]>>>;
    members: Awaited<ReturnType<NonNullable<PortalDiscordApi["fetchGuildMembers"]>>>;
  }
  const guildMetaCache = new Map<string, CachedGuildMeta>();
  const inFlightGuildMeta = new Map<string, Promise<Omit<CachedGuildMeta, "expiresAtMs">>>();
  const GUILD_META_TTL_MS = 20_000;
  const GUILD_META_MAX_ENTRIES = 200;

  const getCachedGuildMeta = async (
    guildId: string,
  ): Promise<Omit<CachedGuildMeta, "expiresAtMs">> => {
    const now = Date.now();
    const hit = guildMetaCache.get(guildId);
    if (hit && hit.expiresAtMs > now) {
      return {
        channels: hit.channels,
        roles: hit.roles,
        overview: hit.overview,
        members: hit.members,
      };
    }

    const existingFlight = inFlightGuildMeta.get(guildId);
    if (existingFlight) {
      return await existingFlight;
    }

    const flight = (async () => {
      const [channels, roles, overview, members] = await Promise.all([
        discordApi ? discordApi.fetchGuildChannels(guildId) : Promise.resolve([]),
        discordApi ? discordApi.fetchGuildRoles(guildId) : Promise.resolve([]),
        discordApi?.fetchGuildOverview
          ? discordApi.fetchGuildOverview(guildId)
          : Promise.resolve(undefined),
        discordApi?.fetchGuildMembers
          ? discordApi.fetchGuildMembers(guildId, 250)
          : Promise.resolve([]),
      ]);
      const ts = Date.now();
      if (guildMetaCache.size >= GUILD_META_MAX_ENTRIES) {
        for (const [k, v] of guildMetaCache.entries()) {
          if (v.expiresAtMs <= ts) guildMetaCache.delete(k);
        }
        if (guildMetaCache.size >= GUILD_META_MAX_ENTRIES) {
          const oldest = guildMetaCache.keys().next().value;
          if (oldest !== undefined) guildMetaCache.delete(oldest);
        }
      }
      guildMetaCache.set(guildId, {
        expiresAtMs: ts + GUILD_META_TTL_MS,
        channels,
        roles,
        overview,
        members,
      });
      return { channels, roles, overview, members };
    })();

    inFlightGuildMeta.set(guildId, flight);
    try {
      return await flight;
    } finally {
      inFlightGuildMeta.delete(guildId);
    }
  };

  // Hub SSE temps réel (1 seul abonnement Redis Pub/Sub partagé par tous les clients navigateur)
  const sseClientsByGuild = new Map<string, Set<(sseFrame: string) => void>>();
  const ssePollClients = new Set<(sseFrame: string) => void>();
  const MAX_SSE_CLIENTS_PER_GUILD = 25;
  let sseSubscribePromise: Promise<void> | undefined;
  const ensureSseSubscription = async (): Promise<void> => {
    if (!sseSubscribePromise) {
      sseSubscribePromise = bus.subscribeEvents((event) => {
        if (
          event.type === "poll.deploy" || event.type === "poll.updated" ||
          event.type === "poll.closed"
        ) {
          if (ssePollClients.size > 0) {
            const pollFrame = `event: poll_sync\ndata: ${
              JSON.stringify({ pollId: event.pollId, type: event.type })
            }\n\n`;
            for (const push of ssePollClients) {
              try {
                push(pollFrame);
              } catch {
                // Client déjà fermé
              }
            }
          }
          return;
        }

        let guildId: string | undefined;
        let scope: string | undefined;
        if (event.type === "dashboard.sync") {
          guildId = event.guildId;
          scope = event.scope;
          if (scope === "overview" || scope === "config") {
            guildMetaCache.delete(guildId);
          }
        } else if (event.type === "ticket.action") {
          guildId = event.guildId;
          scope = "tickets";
        }
        if (!guildId || !scope) return;
        const clients = sseClientsByGuild.get(guildId);
        if (!clients || clients.size === 0) return;
        const frame = `event: sync\ndata: ${JSON.stringify({ scope })}\n\n`;
        for (const push of clients) {
          try {
            push(frame);
          } catch {
            // Client déjà fermé
          }
        }
      }).catch((err) => {
        sseSubscribePromise = undefined;
        throw err;
      });
    }
    await sseSubscribePromise;
  };

  const createSseStreamResponse = async (
    req: Request,
    register: (push: (frame: string) => void) => () => void,
  ): Promise<Response> => {
    await ensureSseSubscription();
    const encoder = new TextEncoder();
    let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
    let unregister: (() => void) | undefined;

    const cleanup = () => {
      if (heartbeatTimer !== undefined) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = undefined;
      }
      if (unregister) {
        unregister();
        unregister = undefined;
      }
    };

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const pushClient = (frame: string) => {
          controller.enqueue(encoder.encode(frame));
        };
        unregister = register(pushClient);
        controller.enqueue(encoder.encode(`retry: 3000\nevent: connected\ndata: {"ok":true}\n\n`));

        heartbeatTimer = setInterval(() => {
          try {
            controller.enqueue(encoder.encode(`: ping\n\n`));
          } catch {
            cleanup();
          }
        }, 25_000);

        req.signal.addEventListener("abort", () => {
          cleanup();
          try {
            controller.close();
          } catch {
            // Déjà fermé
          }
        });
      },
      cancel() {
        cleanup();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  };

  const jsonWithEtag = (req: Request, data: unknown): Response => {
    const body = JSON.stringify(data);
    let hash = 2166136261;
    for (let i = 0; i < body.length; i++) {
      hash ^= body.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const etag = `W/"${body.length}-${(hash >>> 0).toString(36)}"`;
    if (req.headers.get("if-none-match") === etag) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: etag,
          "Cache-Control": "no-cache",
        },
      });
    }
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        ETag: etag,
        "Cache-Control": "no-cache",
      },
    });
  };

  const resolveAllowedOrigins = (baseUrl: string): Set<string> => {
    const origins = new Set<string>();
    try {
      origins.add(new URL(baseUrl).origin);
    } catch {
      // Ignore malformed baseUrl
    }
    for (const raw of deps.corsAllowedOrigins ?? []) {
      try {
        origins.add(new URL(raw).origin);
      } catch {
        if (raw) origins.add(raw);
      }
    }
    return origins;
  };

  const applySecurityAndCorsHeaders = (
    req: Request,
    res: Response,
    allowedOrigins: Set<string>,
  ): Response => {
    const headers = new Headers(res.headers);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("X-Frame-Options", "DENY");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    headers.set("Vary", "Origin");

    const origin = req.headers.get("origin");
    if (origin && allowedOrigins.has(origin)) {
      headers.set("Access-Control-Allow-Origin", origin);
      headers.set("Access-Control-Allow-Credentials", "true");
    }

    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  };

  const handleRequest = async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const { pathname } = url;
    const baseUrl = resolveBaseUrl(url);
    const isHttps = baseUrl.startsWith("https://");

    try {
      // 0a. Assets statiques Nox Corp 2027 (CSS, polices SIL OFL, SVG)
      if (req.method === "GET" && pathname.startsWith("/static/")) {
        const rel = pathname.slice("/static/".length);
        if (!rel || rel.includes("..") || rel.includes("\\")) {
          return new Response("Forbidden", { status: 403 });
        }
        const fileUrl = new URL(`../static/${rel}`, import.meta.url);
        try {
          const bytes = await Deno.readFile(fileUrl);
          const contentType = rel.endsWith(".css")
            ? "text/css; charset=utf-8"
            : rel.endsWith(".js")
            ? "application/javascript; charset=utf-8"
            : rel.endsWith(".map")
            ? "application/json; charset=utf-8"
            : rel.endsWith(".svg")
            ? "image/svg+xml"
            : rel.endsWith(".png")
            ? "image/png"
            : rel.endsWith(".ttf")
            ? "font/ttf"
            : "application/octet-stream";
          return new Response(bytes, {
            status: 200,
            headers: {
              "Content-Type": contentType,
              "Cache-Control": rel.endsWith(".css") || rel.endsWith(".js")
                ? "public, max-age=3600, must-revalidate"
                : "public, max-age=86400",
            },
          });
        } catch {
          return new Response("Not Found", { status: 404 });
        }
      }

      // 0a-bis. Manifeste PWA (Sentinel Console)
      if (req.method === "GET" && pathname === "/manifest.webmanifest") {
        return new Response(
          JSON.stringify({
            name: "Sentinel — Nox Corp",
            short_name: "Sentinel",
            description: "Console de gestion modulaire et portail Discord Sentinel",
            start_url: "/dashboard",
            display: "standalone",
            background_color: "#0B0B0C",
            theme_color: "#0B0B0C",
            icons: [
              {
                src: "/static/brand/favicon.svg",
                sizes: "any",
                type: "image/svg+xml",
              },
            ],
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/manifest+json; charset=utf-8",
              "Cache-Control": "public, max-age=3600",
            },
          },
        );
      }

      // 0. Landing Page publique (discord.nox-corp.net)
      if (req.method === "GET" && pathname === "/") {
        const [session, activePolls] = await Promise.all([
          getActiveSession(req),
          store.listPolls({ publicOnly: true, status: "active" }),
        ]);
        return renderLandingPage({
          inviteUrl: resolveInviteUrl(baseUrl),
          session,
          activePolls,
        });
      }

      // 0l. Pages légales & Discord Developer Portal (/privacy-policy.html, /terms-of-service.html, /linked-roles)
      if (req.method === "GET" && pathname === "/privacy-policy.html") {
        const session = await getActiveSession(req);
        return renderPrivacyPolicyPage({ session, portalBaseUrl: baseUrl });
      }

      if (req.method === "GET" && pathname === "/privacy") {
        return new Response(null, {
          status: 301,
          headers: { Location: "/privacy-policy.html" },
        });
      }

      if (req.method === "GET" && pathname === "/terms-of-service.html") {
        const session = await getActiveSession(req);
        return renderTermsOfServicePage({ session, portalBaseUrl: baseUrl });
      }

      if (req.method === "GET" && pathname === "/terms") {
        return new Response(null, {
          status: 301,
          headers: { Location: "/terms-of-service.html" },
        });
      }

      if (req.method === "GET" && pathname === "/data-deletion.html") {
        const session = await getActiveSession(req);
        return renderDataDeletionPage({
          session,
          portalBaseUrl: baseUrl,
          confirmationCode: url.searchParams.get("code") ?? undefined,
        });
      }

      if (req.method === "GET" && pathname === "/data-deletion") {
        return new Response(null, {
          status: 301,
          headers: { Location: "/data-deletion.html" },
        });
      }

      // 0l-bis. Callback officiel Meta User Data Deletion (signed_request HMAC-SHA256)
      if (req.method === "POST" && pathname === "/api/meta/data-deletion") {
        const contentType = req.headers.get("content-type") ?? "";
        let signedRequest = "";
        if (contentType.includes("application/x-www-form-urlencoded")) {
          const formText = await req.text();
          signedRequest = new URLSearchParams(formText).get("signed_request") ?? "";
        } else {
          const rawText = await req.text();
          try {
            const parsed = JSON.parse(rawText || "{}") as { signed_request?: string };
            signedRequest = typeof parsed.signed_request === "string" ? parsed.signed_request : "";
          } catch {
            signedRequest = new URLSearchParams(rawText).get("signed_request") ?? "";
          }
        }

        const metaSecrets = [deps.metaClientSecret, deps.threadsClientSecret].filter(
          (s): s is string => Boolean(s),
        );
        if (metaSecrets.length > 0 && signedRequest) {
          const dotIdx = signedRequest.indexOf(".");
          if (dotIdx <= 0) {
            return Response.json({ error: "Invalid signed_request format" }, { status: 400 });
          }
          const encodedSig = signedRequest.slice(0, dotIdx);
          const payloadB64 = signedRequest.slice(dotIdx + 1);
          const padB64 = (s: string) =>
            s.replace(/-/g, "+").replace(/_/g, "/").padEnd(
              s.length + ((4 - (s.length % 4)) % 4),
              "=",
            );
          let sigBytes: Uint8Array;
          try {
            const binStr = atob(padB64(encodedSig));
            sigBytes = Uint8Array.from(binStr, (c) => c.charCodeAt(0));
          } catch {
            return Response.json({ error: "Invalid signed_request encoding" }, { status: 400 });
          }
          let valid = false;
          for (const secret of metaSecrets) {
            const key = await crypto.subtle.importKey(
              "raw",
              new TextEncoder().encode(secret),
              { name: "HMAC", hash: "SHA-256" },
              false,
              ["verify"],
            );
            const ok = await crypto.subtle.verify(
              "HMAC",
              key,
              new Uint8Array(sigBytes).buffer as ArrayBuffer,
              new TextEncoder().encode(payloadB64).buffer as ArrayBuffer,
            );
            if (ok) {
              valid = true;
              break;
            }
          }
          if (!valid) {
            return Response.json({ error: "Invalid signed_request signature" }, { status: 401 });
          }
        }

        const confirmationCode = `del_${generateOpaqueToken(12)}`;
        return Response.json({
          url: `${baseUrl}/data-deletion.html?code=${encodeURIComponent(confirmationCode)}`,
          confirmation_code: confirmationCode,
        });
      }

      if (req.method === "GET" && pathname === "/data-deletion.html") {
        const session = await getActiveSession(req);
        return renderDataDeletionPage({
          session,
          portalBaseUrl: baseUrl,
          confirmationCode: url.searchParams.get("code") ?? undefined,
        });
      }

      if (req.method === "GET" && pathname === "/data-deletion") {
        return new Response(null, {
          status: 301,
          headers: { Location: "/data-deletion.html" },
        });
      }

      // 0l-bis. Callback officiel Meta User Data Deletion (signed_request HMAC-SHA256)
      if (req.method === "POST" && pathname === "/api/meta/data-deletion") {
        const contentType = req.headers.get("content-type") ?? "";
        let signedRequest = "";
        if (contentType.includes("application/x-www-form-urlencoded")) {
          const formText = await req.text();
          signedRequest = new URLSearchParams(formText).get("signed_request") ?? "";
        } else {
          const rawText = await req.text();
          try {
            const parsed = JSON.parse(rawText || "{}") as { signed_request?: string };
            signedRequest = typeof parsed.signed_request === "string" ? parsed.signed_request : "";
          } catch {
            signedRequest = new URLSearchParams(rawText).get("signed_request") ?? "";
          }
        }

        const metaSecrets = [deps.metaClientSecret, deps.threadsClientSecret].filter(
          (s): s is string => Boolean(s),
        );
        if (metaSecrets.length > 0 && signedRequest) {
          const dotIdx = signedRequest.indexOf(".");
          if (dotIdx <= 0) {
            return Response.json({ error: "Invalid signed_request format" }, { status: 400 });
          }
          const encodedSig = signedRequest.slice(0, dotIdx);
          const payloadB64 = signedRequest.slice(dotIdx + 1);
          const padB64 = (s: string) =>
            s.replace(/-/g, "+").replace(/_/g, "/").padEnd(
              s.length + ((4 - (s.length % 4)) % 4),
              "=",
            );
          let sigBytes: Uint8Array;
          try {
            const binStr = atob(padB64(encodedSig));
            sigBytes = Uint8Array.from(binStr, (c) => c.charCodeAt(0));
          } catch {
            return Response.json({ error: "Invalid signed_request encoding" }, { status: 400 });
          }
          let valid = false;
          for (const secret of metaSecrets) {
            const key = await crypto.subtle.importKey(
              "raw",
              new TextEncoder().encode(secret),
              { name: "HMAC", hash: "SHA-256" },
              false,
              ["verify"],
            );
            const ok = await crypto.subtle.verify(
              "HMAC",
              key,
              new Uint8Array(sigBytes).buffer as ArrayBuffer,
              new TextEncoder().encode(payloadB64).buffer as ArrayBuffer,
            );
            if (ok) {
              valid = true;
              break;
            }
          }
          if (!valid) {
            return Response.json({ error: "Invalid signed_request signature" }, { status: 401 });
          }
        }

        const confirmationCode = `del_${generateOpaqueToken(12)}`;
        return Response.json({
          url: `${baseUrl}/data-deletion.html?code=${encodeURIComponent(confirmationCode)}`,
          confirmation_code: confirmationCode,
        });
      }

      if (req.method === "GET" && pathname === "/linked-roles") {
        const session = await getActiveSession(req);
        return renderLinkedRolesPage({
          session,
          portalBaseUrl: baseUrl,
          oauthConfigured: Boolean(discordClientId && discordApi),
        });
      }

      if (req.method === "GET" && pathname === "/linked-roles/start") {
        if (!discordClientId || !discordApi) {
          return renderLinkedRolesPage({
            portalBaseUrl: baseUrl,
            oauthConfigured: false,
            errorMessage: "L'application Discord OAuth2 n'est pas configurée.",
          });
        }
        const state = generateOpaqueToken(24);
        await bus.saveDashboardOAuthState(state, "/linked-roles/complete");
        const authUrl = new URL("https://discord.com/oauth2/authorize");
        authUrl.searchParams.set("client_id", discordClientId);
        authUrl.searchParams.set("response_type", "code");
        authUrl.searchParams.set("redirect_uri", `${baseUrl}/auth/discord/callback`);
        authUrl.searchParams.set("scope", "identify role_connections.write");
        authUrl.searchParams.set("state", state);
        return new Response(null, {
          status: 302,
          headers: { Location: authUrl.toString(), "Cache-Control": "no-store" },
        });
      }

      if (req.method === "GET" && pathname === "/linked-roles/callback") {
        const session = await getActiveSession(req);
        if (!discordClientId || !discordApi) {
          return renderLinkedRolesPage({
            session,
            portalBaseUrl: baseUrl,
            oauthConfigured: false,
            errorMessage: "OAuth Discord non configuré.",
          });
        }
        const code = url.searchParams.get("code") ?? "";
        const state = url.searchParams.get("state") ?? "";
        if (!code || !state) {
          return renderLinkedRolesPage({
            session,
            portalBaseUrl: baseUrl,
            oauthConfigured: true,
            errorMessage: "Autorisation annulée ou paramètres manquants.",
          });
        }
        const validState = await bus.consumeDashboardOAuthState(state);
        if (!validState) {
          return renderLinkedRolesPage({
            session,
            portalBaseUrl: baseUrl,
            oauthConfigured: true,
            errorMessage: "Session de vérification expirée. Veuillez réessayer.",
          });
        }
        try {
          const userToken = await discordApi.exchangeOAuthCode({
            code,
            redirectUri: `${baseUrl}/linked-roles/callback`,
          });
          const user = await discordApi.fetchCurrentUser(userToken);
          if (discordApi.updateUserRoleConnection) {
            await discordApi.updateUserRoleConnection({
              userAccessToken: userToken,
              applicationId: discordClientId,
              platformName: "Sentinel Verification",
              platformUsername: user.username,
              metadata: { verified: 1 },
            });
          }
          return renderLinkedRolesPage({
            session,
            portalBaseUrl: baseUrl,
            oauthConfigured: true,
            linkedUsername: user.username,
          });
        } catch (err) {
          logger.warn("Linked roles verification error", {
            error: err instanceof Error ? err.message : String(err),
          });
          return renderLinkedRolesPage({
            session,
            portalBaseUrl: baseUrl,
            oauthConfigured: true,
            errorMessage: "Impossible de finaliser la liaison de rôle avec Discord.",
          });
        }
      }

      // 0m. Endpoints signés Ed25519 pour Discord Developer Portal (Interactions & Webhooks)
      if (req.method === "POST" && pathname === "/api/discord/interactions") {
        if (!discordPublicKey) {
          return new Response("Discord public key not configured", { status: 503 });
        }
        const sig = req.headers.get("x-signature-ed25519") ?? "";
        const ts = req.headers.get("x-signature-timestamp") ?? "";
        const tsNum = Number(ts);
        if (!ts || !Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) {
          return new Response("Invalid or expired request timestamp", { status: 401 });
        }
        const rawBody = await req.text();
        const valid = await verifyDiscordEd25519Signature(discordPublicKey, sig, ts, rawBody);
        if (!valid) {
          return new Response("Invalid request signature", { status: 401 });
        }
        let payload: { type?: number };
        try {
          payload = JSON.parse(rawBody || "{}") as { type?: number };
        } catch {
          return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
        }
        if (payload.type === 1) {
          return Response.json({ type: 1 });
        }
        return Response.json({
          type: 4,
          data: {
            content: "Sentinel est connecté via Gateway.",
            flags: 64,
          },
        });
      }

      if (req.method === "POST" && pathname === "/api/discord/webhooks") {
        if (!discordPublicKey) {
          return new Response("Discord public key not configured", { status: 503 });
        }
        const sig = req.headers.get("x-signature-ed25519") ?? "";
        const ts = req.headers.get("x-signature-timestamp") ?? "";
        const tsNum = Number(ts);
        if (!ts || !Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) {
          return new Response("Invalid or expired request timestamp", { status: 401 });
        }
        const rawBody = await req.text();
        const valid = await verifyDiscordEd25519Signature(discordPublicKey, sig, ts, rawBody);
        if (!valid) {
          return new Response("Invalid request signature", { status: 401 });
        }
        let payload: { type?: number; event?: { type?: string } };
        try {
          payload = JSON.parse(rawBody || "{}") as {
            type?: number;
            event?: { type?: string };
          };
        } catch {
          return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
        }
        if (payload.type === 1 && payload.event?.type) {
          logger.info("Discord Webhook Event received", { eventType: payload.event.type });
        }
        return new Response(null, { status: 204 });
      }

      // 0p. Onglet public des Sondages Distribués (/polls & /polls/:slug)
      if (req.method === "GET" && pathname === "/polls") {
        const session = await getActiveSession(req);
        const owner = isDevOwner(session);
        const [allPublic, pending] = await Promise.all([
          store.listPolls({ publicOnly: true, scope: "distributed" }),
          owner
            ? store.listPolls({ status: "pending_approval", scope: "distributed" })
            : Promise.resolve([]),
        ]);
        const polls = allPublic.filter((p) => p.status === "active" || p.status === "closed");
        return renderPollsPage({
          polls,
          pendingPolls: pending,
          session,
          isOwner: owner,
        });
      }

      const pollDatasetMatch = pathname.match(/^\/api\/polls\/([A-Za-z0-9_-]+)\/dataset$/);
      if (req.method === "GET" && pollDatasetMatch) {
        const found = await store.getPollBySlug(pollDatasetMatch[1]);
        if (!found || found.scope === "local" || !found.isPublic) {
          return Response.json({ error: "Not found" }, { status: 404 });
        }
        const [{ counts, totalVotes }, demographics, deployments] = await Promise.all([
          store.getPollVoteCounts(found.id),
          store.getPollDemographicStats(found.id),
          store.listPollDeployments(found.id),
        ]);
        return Response.json({
          id: found.id,
          slug: found.slug,
          title: found.title,
          status: found.status,
          targetLocale: found.targetLocale,
          publishAtIso: found.publishAtIso,
          endsAtIso: found.endsAtIso,
          totalVotes,
          guildCount: deployments.length,
          options: found.options.map((label, idx) => ({
            index: idx,
            label,
            votes: counts[idx] ?? 0,
          })),
          demographics,
        });
      }

      const pollSlugMatch = pathname.match(/^\/polls\/([a-z0-9-]+)$/i);
      if (req.method === "GET" && pollSlugMatch) {
        const session = await getActiveSession(req);
        const found = await store.getPollBySlug(pollSlugMatch[1]);
        if (!found || found.scope === "local" || !found.isPublic) {
          return renderHtmlPage(
            {
              title: "Sondage introuvable",
              statusTone: "danger",
              children: <p>Ce sondage n'existe pas ou a été supprimé.</p>,
            },
            404,
          );
        }
        const [{ counts, totalVotes }, demographics, deployments] = await Promise.all([
          store.getPollVoteCounts(found.id),
          store.getPollDemographicStats(found.id),
          store.listPollDeployments(found.id),
        ]);
        return renderPollsPage({
          polls: [],
          pendingPolls: [],
          session,
          isOwner: isDevOwner(session),
          singlePoll: {
            ...found,
            counts,
            totalVotes,
            guildCount: deployments.length,
            demographics,
          },
        });
      }

      if (req.method === "POST" && pathname === "/api/polls") {
        const session = await getActiveSession(req);
        if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
        const body = (await req.json().catch(() => null)) as {
          title?: string;
          description?: string;
          options?: string[];
          isPublic?: boolean;
          csrfToken?: string;
        } | null;
        if (!body || body.csrfToken !== session.csrfToken) {
          return Response.json({ error: "Invalid CSRF token" }, { status: 403 });
        }
        const title = (body.title ?? "").trim().slice(0, 140);
        const options = Array.isArray(body.options)
          ? body.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 5)
          : [];
        if (!title || options.length < 2) {
          return Response.json({ error: "Titre et au moins 2 options requis." }, { status: 400 });
        }
        const owner = isDevOwner(session);
        const id = generateOpaqueToken(10);
        const slugBase = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
          .slice(0, 36);
        const slug = `${slugBase || "sondage"}-${id.slice(0, 6)}`;
        const poll = await store.createPoll({
          id,
          slug,
          title,
          description: (body.description ?? "").trim().slice(0, 500),
          options,
          createdByUserId: session.userId,
          createdByUsername: session.username,
          isPublic: body.isPublic !== false,
          status: owner ? "active" : "pending_approval",
        });
        if (owner) {
          await bus.publishEvent({ type: "poll.deploy", pollId: poll.id });
        }
        return Response.json({ ok: true, poll }, { status: 201 });
      }

      const pollApproveMatch = pathname.match(/^\/api\/polls\/([A-Za-z0-9_-]+)\/approve$/);
      if (req.method === "POST" && pollApproveMatch) {
        const session = await getActiveSession(req);
        if (!session || !isDevOwner(session)) {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }
        const body = (await req.json().catch(() => null)) as { csrfToken?: string } | null;
        if (!body || body.csrfToken !== session.csrfToken) {
          return Response.json({ error: "Invalid CSRF token" }, { status: 403 });
        }
        const existing = await store.getPollById(pollApproveMatch[1]);
        if (!existing) return Response.json({ error: "Not found" }, { status: 404 });

        const hasFuturePublish = Boolean(
          existing.publishAtIso && Date.parse(existing.publishAtIso) > Date.now(),
        );
        if (hasFuturePublish) {
          const updated = await store.updatePollStatus(existing.id, "voting_distribution");
          if (!updated) return Response.json({ error: "Not found" }, { status: 404 });
          await bus.publishEvent({ type: "poll.notify_distribution", pollId: updated.id });
          return Response.json({ ok: true, poll: updated });
        }

        const endsAtIso = new Date(Date.now() + existing.durationSeconds * 1000).toISOString();
        const updated = await store.updatePollStatus(existing.id, "active", { endsAtIso });
        if (!updated) return Response.json({ error: "Not found" }, { status: 404 });
        await bus.publishEvent({ type: "poll.deploy", pollId: updated.id });
        return Response.json({ ok: true, poll: updated });
      }

      const pollCloseMatch = pathname.match(/^\/api\/polls\/([A-Za-z0-9_-]+)\/close$/);
      if (req.method === "POST" && pollCloseMatch) {
        const session = await getActiveSession(req);
        if (!session || !isDevOwner(session)) {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }
        const body = (await req.json().catch(() => null)) as { csrfToken?: string } | null;
        if (!body || body.csrfToken !== session.csrfToken) {
          return Response.json({ error: "Invalid CSRF token" }, { status: 403 });
        }
        const updated = await store.updatePollStatus(pollCloseMatch[1], "closed");
        if (!updated) return Response.json({ error: "Not found" }, { status: 404 });
        await bus.publishEvent({ type: "poll.closed", pollId: updated.id });
        return Response.json({ ok: true, poll: updated });
      }

      const pollVoteMatch = pathname.match(/^\/api\/polls\/([A-Za-z0-9_-]+)\/vote$/);
      if (req.method === "POST" && pollVoteMatch) {
        const session = await getActiveSession(req);
        if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
        const body = (await req.json().catch(() => null)) as {
          optionIndex?: number;
          csrfToken?: string;
          gender?: string;
          birthDate?: string;
          nationality?: string;
        } | null;
        if (!body || body.csrfToken !== session.csrfToken) {
          return Response.json({ error: "Invalid CSRF token" }, { status: 403 });
        }
        const poll = await store.getPollById(pollVoteMatch[1]);
        if (!poll || poll.status !== "active") {
          return Response.json({ error: "Poll closed or not found" }, { status: 404 });
        }
        const idx = Number(body.optionIndex);
        if (!Number.isInteger(idx) || idx < 0 || idx >= poll.options.length) {
          return Response.json({ error: "Invalid option" }, { status: 400 });
        }

        const voterHash = await computeSybilAccountHash(
          oauthSybilPepper,
          "poll_voter",
          session.userId,
        );
        let profile = await store.getVoterDemographicProfile(voterHash);
        if (!profile) {
          const gender = normalizeGender(String(body.gender ?? ""));
          const birthDateIso = parseBirthDateToIso(String(body.birthDate ?? ""));
          const nationality = normalizeNationality(String(body.nationality ?? ""));
          if (!gender || !birthDateIso || !nationality) {
            return Response.json(
              {
                error: "Profil démographique anonyme requis pour voter.",
                needsProfile: true,
              },
              { status: 428 },
            );
          }
          profile = await store.upsertVoterDemographicProfile({
            voterHash,
            gender,
            birthDateIso,
            nationality,
          });
        }

        const counts = await store.castPollVote({
          pollId: poll.id,
          discordUserId: session.userId,
          optionIndex: idx,
          voterGender: profile.gender,
          voterAgeBucket: profile.ageBucket,
          voterNationality: profile.nationality,
        });
        await bus.publishEvent({ type: "poll.updated", pollId: poll.id });
        return Response.json({ ok: true, ...counts });
      }

      // 0b. Connexion Discord OAuth2 pour la Dashboard
      if (req.method === "GET" && pathname === "/auth/discord/login") {
        if (!discordClientId || !discordApi) {
          return renderHtmlPage(
            {
              title: "Dashboard Discord non configurée",
              statusTone: "danger",
              children: (
                <p>Les identifiants Discord OAuth2 ne sont pas renseignés sur ce portail.</p>
              ),
            },
            503,
          );
        }

        const state = generateOpaqueToken(24);
        const nextPath = url.searchParams.get("next") ?? "/dashboard";
        await bus.saveDashboardOAuthState(
          state,
          nextPath.startsWith("/") ? nextPath : "/dashboard",
        );

        const authUrl = new URL("https://discord.com/oauth2/authorize");
        authUrl.searchParams.set("client_id", discordClientId);
        authUrl.searchParams.set("redirect_uri", `${baseUrl}/auth/discord/callback`);
        authUrl.searchParams.set("response_type", "code");
        authUrl.searchParams.set("scope", "identify guilds");
        authUrl.searchParams.set("state", state);

        return new Response(null, {
          status: 302,
          headers: { Location: authUrl.toString(), "Cache-Control": "no-store" },
        });
      }

      if (req.method === "GET" && pathname === "/auth/discord/callback") {
        if (!discordApi) {
          return new Response("Discord OAuth not configured", { status: 503 });
        }
        const code = url.searchParams.get("code") ?? "";
        const state = url.searchParams.get("state") ?? "";
        const guildIdFromInvite = url.searchParams.get("guild_id");

        // Retour direct après invitation du bot sur un serveur (sans state OAuth utilisateur)
        if (guildIdFromInvite && !state) {
          return new Response(null, {
            status: 302,
            headers: { Location: `/dashboard/${encodeURIComponent(guildIdFromInvite)}` },
          });
        }

        if (!code || !state) {
          return renderHtmlPage(
            {
              title: "Connexion Discord annulée",
              statusTone: "danger",
              children: <p>Autorisation Discord incomplète ou annulée.</p>,
            },
            400,
          );
        }

        const redirectTo = await bus.consumeDashboardOAuthState(state);
        if (!redirectTo) {
          return renderHtmlPage(
            {
              title: "Session expirée",
              statusTone: "danger",
              children: <p>Votre session de connexion a expiré. Veuillez réessayer.</p>,
            },
            410,
          );
        }

        const userToken = await discordApi.exchangeOAuthCode({
          code,
          redirectUri: `${baseUrl}/auth/discord/callback`,
        });

        // Flux Linked Roles Discord (réutilise /auth/discord/callback déjà enregistré)
        if (redirectTo === "/linked-roles/complete") {
          const session = await getActiveSession(req);
          const user = await discordApi.fetchCurrentUser(userToken);
          if (discordApi.updateUserRoleConnection && discordClientId) {
            await discordApi.updateUserRoleConnection({
              userAccessToken: userToken,
              applicationId: discordClientId,
              platformName: "Sentinel Verification",
              platformUsername: user.username,
              metadata: { verified: 1 },
            });
          }
          return renderLinkedRolesPage({
            session,
            portalBaseUrl: baseUrl,
            oauthConfigured: true,
            linkedUsername: user.username,
          });
        }

        const [user, rawGuilds] = await Promise.all([
          discordApi.fetchCurrentUser(userToken),
          discordApi.fetchUserGuilds(userToken),
        ]);

        const manageableGuilds = rawGuilds.filter(canManageGuild);
        const sessionId = generateOpaqueToken(32);
        const csrfToken = generateOpaqueToken(24);

        await bus.saveDashboardSession(sessionId, {
          userId: user.id,
          username: user.username,
          avatar: user.avatar,
          csrfToken,
          guilds: manageableGuilds,
        });

        return new Response(null, {
          status: 302,
          headers: {
            Location: redirectTo,
            "Set-Cookie": buildSessionCookieHeader(sessionId, 86400, isHttps),
            "Cache-Control": "no-store",
          },
        });
      }

      if (req.method === "POST" && pathname === "/auth/logout") {
        const sid = parseCookies(req)[SESSION_COOKIE_NAME];
        if (sid) await bus.deleteDashboardSession(sid);
        return new Response(null, {
          status: 302,
          headers: {
            Location: "/",
            "Set-Cookie": buildSessionCookieHeader("", 0, isHttps),
          },
        });
      }

      // 0c. Dashboard : Liste des serveurs
      if (req.method === "GET" && pathname === "/dashboard") {
        const session = await getActiveSession(req);
        if (!session) {
          return new Response(null, {
            status: 302,
            headers: { Location: "/auth/discord/login" },
          });
        }

        const guildsWithPresence = await Promise.all(
          session.guilds.map(async (g) => ({
            ...g,
            botPresent: discordApi ? await discordApi.checkBotInGuild(g.id) : false,
          })),
        );

        return renderDashboardGuildListPage({
          session,
          guilds: guildsWithPresence,
          inviteBaseUrl: resolveInviteUrl(baseUrl),
        });
      }

      // 0d. Dashboard : Page de configuration d'un serveur
      const dashGuildMatch = pathname.match(/^\/dashboard\/([0-9]+)$/);
      if (req.method === "GET" && dashGuildMatch) {
        const guildId = dashGuildMatch[1];
        const session = await getActiveSession(req);
        if (!session) {
          return new Response(null, {
            status: 302,
            headers: { Location: `/auth/discord/login?next=${encodeURIComponent(pathname)}` },
          });
        }

        const targetGuild = session.guilds.find((g) => g.id === guildId);
        if (!targetGuild) {
          return renderHtmlPage(
            {
              title: "Accès refusé",
              statusTone: "danger",
              children: <p>Vous n'avez pas les permissions d'administration sur ce serveur.</p>,
            },
            403,
          );
        }

        const [
          config,
          meta,
          presences,
          voiceStates,
          rawTickets,
          openTicketsCount,
          moderationCases,
          roleHierarchyRaw,
        ] = await Promise.all([
          store.getGuildConfig(guildId),
          getCachedGuildMeta(guildId),
          bus.getGuildPresences(guildId),
          bus.getGuildVoiceStates(guildId),
          store.listGuildTickets(guildId, 100),
          store.countOpenTicketsByGuild(guildId),
          store.listModerationCases(guildId, { limit: 100 }).catch((err) => {
            logger.warn("Failed to load moderation cases for dashboard", {
              guildId,
              error: err instanceof Error ? err.message : String(err),
            });
            return [];
          }),
          discordApi?.fetchGuildRoleHierarchy && deps.discordClientId
            ? discordApi.fetchGuildRoleHierarchy(guildId, deps.discordClientId)
            : Promise.resolve(undefined),
        ]);

        const { channels, roles, overview, members: rawMembers } = meta;

        const members = rawMembers.map((m) => ({
          ...m,
          status: presences[m.id] ?? m.status ?? "offline",
        }));

        const memberNameMap = new Map(members.map((m) => [m.id, m.displayName]));
        const channelNameMap = new Map(channels.map((c) => [c.id, c.name]));
        const tickets = rawTickets.map((t) => ({
          ...t,
          authorName: t.authorName ?? memberNameMap.get(t.authorId),
          threadName: t.threadName ?? channelNameMap.get(t.threadId),
          claimedByName: t.claimedByName ??
            (t.claimedBy ? memberNameMap.get(t.claimedBy) : undefined),
          closedByName: t.closedByName ??
            (t.closedBy ? memberNameMap.get(t.closedBy) : undefined),
        }));

        let roleHierarchyStatus:
          | {
            checked: boolean;
            isValid: boolean;
            botHighestPosition: number;
            staffRolePosition?: number;
            staffRoleName?: string;
          }
          | undefined;
        if (roleHierarchyRaw) {
          const staffRole = config.staffRoleId
            ? roleHierarchyRaw.roles.find((r) => r.id === config.staffRoleId)
            : undefined;
          roleHierarchyStatus = {
            checked: true,
            isValid: staffRole
              ? roleHierarchyRaw.botHighestPosition > (staffRole.position ?? 0)
              : true,
            botHighestPosition: roleHierarchyRaw.botHighestPosition,
            staffRolePosition: staffRole?.position,
            staffRoleName: staffRole?.name,
          };
        }

        return renderGuildSettingsPage({
          session,
          guild: targetGuild,
          config,
          channels,
          roles,
          overview,
          members,
          voiceStates,
          tickets,
          openTicketsCount,
          moderationCases,
          roleHierarchyStatus,
          saved: url.searchParams.get("saved") === "1",
        });
      }

      // 0e. Dashboard : Enregistrement des paramètres d'un serveur
      const dashSaveMatch = pathname.match(/^\/dashboard\/([0-9]+)\/settings$/);
      if (req.method === "POST" && dashSaveMatch) {
        const guildId = dashSaveMatch[1];
        const session = await getActiveSession(req);
        if (!session) {
          return new Response("Unauthorized", { status: 401 });
        }

        const targetGuild = session.guilds.find((g) => g.id === guildId);
        if (!targetGuild) {
          return new Response("Forbidden", { status: 403 });
        }

        const form = new URLSearchParams(await req.text());
        const csrfToken = form.get("csrf_token") ?? "";
        if (!csrfToken || csrfToken !== session.csrfToken) {
          return new Response("Invalid CSRF token", { status: 403 });
        }

        const rawLocale = form.get("locale") ?? "fr";
        const locale: GuildLocale = rawLocale === "en" || rawLocale === "es" || rawLocale === "de"
          ? rawLocale
          : "fr";

        const rawSpamAction = form.get("anti_spam_action") ?? "delete_warn";
        const antiSpamAction: AntiSpamAction =
          rawSpamAction === "timeout_5m" || rawSpamAction === "quarantine"
            ? rawSpamAction
            : "delete_warn";

        const disabledLinkRules = form
          .getAll("disabled_link_rules")
          .filter((r): r is LinkFixRuleId =>
            ["x", "instagram", "threads", "facebook", "tiktok", "reddit", "bluesky"].includes(r)
          );

        const optStr = (key: string): string | undefined => {
          const val = form.get(key)?.trim();
          return val ? val : undefined;
        };

        const currentCfg = await store.getGuildConfig(guildId);

        await store.upsertGuildConfig(guildId, {
          locale,
          staffRoleId: optStr("staff_role_id"),
          modLogChannelId: optStr("mod_log_channel_id"),
          minAccountAgeDays: clampInt(form.get("min_account_age_days"), 0, 365, 7),
          raidThresholdCount: clampInt(form.get("raid_threshold_count"), 2, 100, 10),
          raidWindowSeconds: currentCfg.raidWindowSeconds,
          quarantineRoleId: optStr("quarantine_role_id"),
          verifiedRoleId: optStr("verified_role_id"),
          verificationChannelId: currentCfg.verificationChannelId,
          requireAvatar: form.get("require_avatar") === "1",
          raidModeActive: form.get("raid_mode_active") === "1",
          antiSpamEnabled: form.get("anti_spam_enabled") === "1",
          antiSpamMaxMessages: clampInt(form.get("anti_spam_max_messages"), 2, 50, 6),
          antiSpamWindowSeconds: currentCfg.antiSpamWindowSeconds,
          antiSpamAction,
          dynamicVoiceEnabled: form.get("dynamic_voice_enabled") === "1",
          dynamicVoiceLobbyChannelId: optStr("dynamic_voice_lobby_channel_id"),
          dynamicVoiceCategoryId: optStr("dynamic_voice_category_id"),
          dynamicVoiceNameTemplate: currentCfg.dynamicVoiceNameTemplate,
          dynamicVoiceTriggers: currentCfg.dynamicVoiceTriggers,
          linkFixerEnabled: form.get("link_fixer_enabled") === "1",
          disabledLinkRules,
          ticketLogChannelId: optStr("ticket_log_channel_id"),
          maxOpenTicketsPerUser: clampInt(form.get("max_open_tickets_per_user"), 1, 50, 2),
        });

        logger.info("Updated guild config via Dashboard", {
          guildId,
          userId: session.userId,
        });

        return new Response(null, {
          status: 303,
          headers: { Location: `/dashboard/${guildId}?saved=1` },
        });
      }

      // 0e-bis. Dashboard SPA : Enregistrement JSON asynchrone (pour Toast éphémère sans rechargement)
      const dashApiSaveMatch = pathname.match(/^\/api\/dashboard\/guilds\/([0-9]+)\/config$/);
      if (req.method === "POST" && dashApiSaveMatch) {
        const guildId = dashApiSaveMatch[1];
        const session = await getActiveSession(req);
        if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
        const targetGuild = session.guilds.find((g) => g.id === guildId);
        if (!targetGuild) return Response.json({ error: "Forbidden" }, { status: 403 });

        const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
        if (!body || body.csrfToken !== session.csrfToken) {
          return Response.json({ error: "Invalid CSRF token" }, { status: 403 });
        }

        const rawLocale = String(body.locale ?? "fr");
        const locale: GuildLocale = rawLocale === "en" || rawLocale === "es" || rawLocale === "de"
          ? rawLocale
          : "fr";
        const disabledLinkRules = Array.isArray(body.disabledLinkRules)
          ? body.disabledLinkRules.filter((r): r is LinkFixRuleId =>
            typeof r === "string" &&
            ["x", "instagram", "threads", "facebook", "tiktok", "reddit", "bluesky"].includes(r)
          )
          : [];
        const validOauthIds = new Set([
          "x",
          "twitch",
          "youtube",
          "reddit",
          "steam",
          "meta",
          "threads",
          "instagram",
        ]);
        const requiredOauthProviders = Array.isArray(body.requiredOauthProviders)
          ? body.requiredOauthProviders.filter((p): p is OAuthProvider["id"] =>
            typeof p === "string" && validOauthIds.has(p)
          )
          : undefined;
        const optJsonStr = (val: unknown): string | undefined => {
          const s = typeof val === "string" ? val.trim() : "";
          return s ? s : undefined;
        };

        const currentCfg = await store.getGuildConfig(guildId);
        const dynamicVoiceTriggers = Array.isArray(body.dynamicVoiceTriggers)
          ? sanitizeDynamicVoiceTriggers(body.dynamicVoiceTriggers)
          : undefined;
        const updated = await store.upsertGuildConfig(guildId, {
          locale,
          staffRoleId: optJsonStr(body.staffRoleId),
          modLogChannelId: optJsonStr(body.modLogChannelId),
          verificationChannelId: optJsonStr(body.verificationChannelId),
          minAccountAgeDays: clampInt(String(body.minAccountAgeDays ?? ""), 0, 365, 7),
          raidThresholdCount: clampInt(String(body.raidThresholdCount ?? ""), 2, 100, 10),
          quarantineRoleId: optJsonStr(body.quarantineRoleId),
          verifiedRoleId: optJsonStr(body.verifiedRoleId),
          requireAvatar: Boolean(body.requireAvatar),
          raidModeActive: Boolean(body.raidModeActive),
          welcomeMessageTemplate: optJsonStr(body.welcomeMessageTemplate) ??
            currentCfg.welcomeMessageTemplate,
          welcomeMessageFormat: body.welcomeMessageFormat === "embed"
            ? "embed"
            : body.welcomeMessageFormat === "plain"
            ? "plain"
            : currentCfg.welcomeMessageFormat,
          ...(requiredOauthProviders !== undefined ? { requiredOauthProviders } : {}),
          antiSpamEnabled: Boolean(body.antiSpamEnabled),
          automationRules: sanitizeAutomationRules(body.automationRules),
          ticketLogChannelId: optJsonStr(body.ticketLogChannelId),
          maxOpenTicketsPerUser: clampInt(String(body.maxOpenTicketsPerUser ?? ""), 1, 50, 2),
          ticketsLocked: Boolean(body.ticketsLocked),
          ticketWelcomeTemplate: optJsonStr(body.ticketWelcomeTemplate) ??
            currentCfg.ticketWelcomeTemplate,
          ticketWelcomeFormat: body.ticketWelcomeFormat === "embed"
            ? "embed"
            : body.ticketWelcomeFormat === "plain"
            ? "plain"
            : currentCfg.ticketWelcomeFormat,
          linkFixerEnabled: Boolean(body.linkFixerEnabled),
          disabledLinkRules,
          dynamicVoiceEnabled: body.dynamicVoiceEnabled !== undefined
            ? Boolean(body.dynamicVoiceEnabled)
            : currentCfg.dynamicVoiceEnabled,
          dynamicVoiceControlPanelEnabled: body.dynamicVoiceControlPanelEnabled !== undefined
            ? Boolean(body.dynamicVoiceControlPanelEnabled)
            : currentCfg.dynamicVoiceControlPanelEnabled,
          dynamicVoiceLobbyChannelId: optJsonStr(body.dynamicVoiceLobbyChannelId),
          dynamicVoiceCategoryId: optJsonStr(body.dynamicVoiceCategoryId),
          dynamicVoiceNameTemplate: optJsonStr(body.dynamicVoiceNameTemplate) ??
            currentCfg.dynamicVoiceNameTemplate,
          ...(dynamicVoiceTriggers !== undefined ? { dynamicVoiceTriggers } : {}),
          distributedPollsEnabled: Boolean(body.distributedPollsEnabled),
          distributedPollsChannelId: optJsonStr(body.distributedPollsChannelId),
        });

        await bus.publishEvent({
          type: "dashboard.sync",
          guildId,
          scope: "config",
        }).catch(() => {});

        return Response.json({ ok: true, config: updated });
      }

      // 0e-ter. API Dashboard : Réinitialiser le compteur de tickets (uniquement si aucun ticket ouvert)
      const ticketResetMatch = pathname.match(
        /^\/api\/dashboard\/guilds\/([0-9]+)\/tickets\/reset$/,
      );
      if (req.method === "POST" && ticketResetMatch) {
        const guildId = ticketResetMatch[1];
        const session = await getActiveSession(req);
        if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
        if (!session.guilds.some((g) => g.id === guildId)) {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }
        const body = (await req.json().catch(() => null)) as { csrfToken?: string } | null;
        if (!body || body.csrfToken !== session.csrfToken) {
          return Response.json({ error: "Invalid CSRF token" }, { status: 403 });
        }
        const res = await store.resetGuildTicketCounter(guildId);
        if (!res.ok) {
          return Response.json(
            {
              error: `Impossible de réinitialiser : ${res.openCount} ticket(s) encore ouvert(s).`,
              openCount: res.openCount,
            },
            { status: 409 },
          );
        }
        let deletedThreads = 0;
        if (discordApi?.deleteChannel && res.deletedThreadIds.length > 0) {
          for (const tid of res.deletedThreadIds) {
            const deleted = await discordApi.deleteChannel(tid);
            if (deleted) deletedThreads++;
          }
        }
        await bus.publishEvent({
          type: "dashboard.sync",
          guildId,
          scope: "tickets",
        }).catch(() => {});
        return Response.json({
          ok: true,
          nextTicketNumber: 1,
          purgedTickets: res.deletedThreadIds.length,
          deletedThreads,
        });
      }

      // 0e-quater. API Dashboard : Gérer un ticket (claim / close / reopen)
      const ticketActionMatch = pathname.match(
        /^\/api\/dashboard\/guilds\/([0-9]+)\/tickets\/([0-9A-Za-z_-]+)\/(claim|close|reopen)$/,
      );
      if (req.method === "POST" && ticketActionMatch) {
        const [, guildId, threadId, action] = ticketActionMatch;
        const session = await getActiveSession(req);
        if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
        if (!session.guilds.some((g) => g.id === guildId)) {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }
        const body = (await req.json().catch(() => null)) as {
          csrfToken?: string;
          reason?: string;
        } | null;
        if (!body || body.csrfToken !== session.csrfToken) {
          return Response.json({ error: "Invalid CSRF token" }, { status: 403 });
        }
        const existing = await store.getTicketByThreadId(threadId);
        if (!existing || existing.guildId !== guildId) {
          return Response.json({ error: "Ticket introuvable" }, { status: 404 });
        }
        const updated = action === "claim"
          ? await store.claimTicket(threadId, session.userId, session.username)
          : action === "close"
          ? await store.closeTicket(
            threadId,
            session.userId,
            body.reason?.trim() || undefined,
            session.username,
          )
          : await store.reopenTicket(threadId);
        if (!updated) {
          return Response.json({ error: "Action impossible sur ce ticket" }, { status: 409 });
        }
        await bus.publishEvent({
          type: "ticket.action",
          guildId,
          threadId,
          action: action as "claim" | "close" | "reopen",
          actorUserId: session.userId,
          reason: body.reason?.trim() || undefined,
        });
        const openCount = await store.countOpenTicketsByGuild(guildId);
        return Response.json({ ok: true, ticket: updated, openCount });
      }

      // 0e-quater-bis. API Dashboard : Vérification hiérarchie des rôles pour la modal d'installation
      const setupCheckMatch = pathname.match(
        /^\/api\/dashboard\/guilds\/([0-9]+)\/setup-check$/,
      );
      if (req.method === "GET" && setupCheckMatch) {
        const guildId = setupCheckMatch[1];
        const session = await getActiveSession(req);
        if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
        if (!session.guilds.some((g) => g.id === guildId)) {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }
        const cfg = await store.getGuildConfig(guildId);
        const requestedStaffRoleId = url.searchParams.get("staffRoleId")?.trim() ||
          cfg.staffRoleId;
        if (discordApi?.fetchGuildRoleHierarchy && deps.discordClientId) {
          const hierarchy = await discordApi.fetchGuildRoleHierarchy(
            guildId,
            deps.discordClientId,
          );
          if (hierarchy) {
            const staffRole = requestedStaffRoleId
              ? hierarchy.roles.find((r) => r.id === requestedStaffRoleId)
              : undefined;
            const isValid = !staffRole ||
              hierarchy.botHighestPosition > (staffRole.position ?? 0);
            return Response.json({
              checked: true,
              isValid,
              botHighestPosition: hierarchy.botHighestPosition,
              staffRolePosition: staffRole?.position,
              staffRoleName: staffRole?.name,
            });
          }
        }
        return Response.json({
          checked: false,
          isValid: true,
          botHighestPosition: 0,
        });
      }

      // 0e-quinquies. API Dashboard : Assistant Première Installation (Hiérarchie + Permissions Salons)
      const setupServerMatch = pathname.match(
        /^\/api\/dashboard\/guilds\/([0-9]+)\/setup-server$/,
      );
      if (req.method === "POST" && setupServerMatch) {
        const guildId = setupServerMatch[1];
        const session = await getActiveSession(req);
        if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
        if (!session.guilds.some((g) => g.id === guildId)) {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }
        const body = (await req.json().catch(() => null)) as {
          csrfToken?: string;
          staffRoleId?: string;
          verifiedRoleId?: string;
          quarantineRoleId?: string;
          modLogChannelId?: string;
          verificationChannelId?: string;
          ticketLogChannelId?: string;
        } | null;
        if (!body || body.csrfToken !== session.csrfToken) {
          return Response.json({ error: "Invalid CSRF token" }, { status: 403 });
        }

        const setupPatch: Record<string, string> = {};
        if (typeof body.staffRoleId === "string" && body.staffRoleId.trim()) {
          setupPatch.staffRoleId = body.staffRoleId.trim();
        }
        if (typeof body.verifiedRoleId === "string" && body.verifiedRoleId.trim()) {
          setupPatch.verifiedRoleId = body.verifiedRoleId.trim();
        }
        if (typeof body.quarantineRoleId === "string" && body.quarantineRoleId.trim()) {
          setupPatch.quarantineRoleId = body.quarantineRoleId.trim();
        }
        if (typeof body.modLogChannelId === "string" && body.modLogChannelId.trim()) {
          setupPatch.modLogChannelId = body.modLogChannelId.trim();
        }
        if (typeof body.verificationChannelId === "string" && body.verificationChannelId.trim()) {
          setupPatch.verificationChannelId = body.verificationChannelId.trim();
        }
        if (typeof body.ticketLogChannelId === "string" && body.ticketLogChannelId.trim()) {
          setupPatch.ticketLogChannelId = body.ticketLogChannelId.trim();
        }

        const cfg = Object.keys(setupPatch).length > 0
          ? await store.upsertGuildConfig(guildId, setupPatch)
          : await store.getGuildConfig(guildId);
        if (discordApi?.fetchGuildRoleHierarchy && deps.discordClientId) {
          const hierarchy = await discordApi.fetchGuildRoleHierarchy(
            guildId,
            deps.discordClientId,
          );
          if (hierarchy && cfg.staffRoleId) {
            const staffRole = hierarchy.roles.find((r) => r.id === cfg.staffRoleId);
            if (staffRole && hierarchy.botHighestPosition <= (staffRole.position ?? 0)) {
              return Response.json(
                {
                  error:
                    `Le rôle du bot doit être strictement au-dessus du rôle de modération (« ${staffRole.name} ») dans Discord avant de lancer l'installation.`,
                },
                { status: 409 },
              );
            }
          }

          if (hierarchy && discordApi.reorderGuildRoles) {
            const roleUpdates: Array<{ id: string; position: number }> = [];
            const maxAllowed = Math.max(1, hierarchy.botHighestPosition - 1);
            if (cfg.staffRoleId) {
              roleUpdates.push({ id: cfg.staffRoleId, position: maxAllowed });
            }
            if (cfg.verifiedRoleId && maxAllowed >= 2) {
              roleUpdates.push({ id: cfg.verifiedRoleId, position: maxAllowed - 1 });
            }
            if (cfg.quarantineRoleId && maxAllowed >= 3) {
              roleUpdates.push({ id: cfg.quarantineRoleId, position: maxAllowed - 2 });
            }
            if (roleUpdates.length > 0) {
              await discordApi.reorderGuildRoles(guildId, roleUpdates);
            }
          }
        }

        const applied: string[] = [];
        if (discordApi?.putChannelPermissionOverwrite) {
          const VIEW_CHANNEL = "1024";
          const READ_ONLY_ALLOW = "66560"; // VIEW_CHANNEL (1024) + READ_MESSAGE_HISTORY (65536)
          // SEND_MESSAGES (2048) | ADD_REACTIONS (64) | CREATE_PUBLIC_THREADS (34359738368) | CREATE_PRIVATE_THREADS (68719476736)
          const VERIFY_DENY = (2048n | 64n | 34359738368n | 68719476736n).toString();
          const STAFF_ALLOW = (1024n | 2048n | 65536n).toString();

          for (const modChannelId of [cfg.modLogChannelId, cfg.ticketLogChannelId]) {
            if (!modChannelId) continue;
            await discordApi.putChannelPermissionOverwrite(modChannelId, guildId, {
              type: 0,
              allow: "0",
              deny: VIEW_CHANNEL,
            });
            if (cfg.staffRoleId) {
              await discordApi.putChannelPermissionOverwrite(modChannelId, cfg.staffRoleId, {
                type: 0,
                allow: STAFF_ALLOW,
                deny: "0",
              });
            }
            applied.push(`Modération <#${modChannelId}>`);
          }

          if (cfg.verificationChannelId) {
            await discordApi.putChannelPermissionOverwrite(cfg.verificationChannelId, guildId, {
              type: 0,
              allow: READ_ONLY_ALLOW,
              deny: VERIFY_DENY,
            });
            if (cfg.staffRoleId) {
              await discordApi.putChannelPermissionOverwrite(
                cfg.verificationChannelId,
                cfg.staffRoleId,
                {
                  type: 0,
                  allow: STAFF_ALLOW,
                  deny: "0",
                },
              );
            }
            applied.push(`Vérification <#${cfg.verificationChannelId}>`);
          }
        }

        await store.upsertGuildConfig(guildId, { initialSetupCompleted: true });
        guildMetaCache.delete(guildId);
        await bus.publishEvent({
          type: "dashboard.sync",
          guildId,
          scope: "config",
        }).catch(() => {});
        return Response.json({
          ok: true,
          applied,
          message: applied.length > 0
            ? `Configuration appliquée (${applied.join(", ")}).`
            : "Installation initiale validée.",
        });
      }

      // 0e-sexies. API Dashboard : Envoi d'Embed personnalisé
      const embedSendMatch = pathname.match(
        /^\/api\/dashboard\/guilds\/([0-9]+)\/embeds\/send$/,
      );
      if (req.method === "POST" && embedSendMatch) {
        const guildId = embedSendMatch[1];
        const session = await getActiveSession(req);
        if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
        if (!session.guilds.some((g) => g.id === guildId)) {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }
        const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
        if (!body || body.csrfToken !== session.csrfToken) {
          return Response.json({ error: "Invalid CSRF token" }, { status: 403 });
        }
        const channelId = typeof body.channelId === "string" ? body.channelId.trim() : "";
        if (!channelId) {
          return Response.json({ error: "Salon de destination requis." }, { status: 400 });
        }

        const embedInput = (body.embed ?? {}) as Record<string, unknown>;
        const title = typeof embedInput.title === "string"
          ? embedInput.title.trim().slice(0, 256)
          : "";
        const description = typeof embedInput.description === "string"
          ? embedInput.description.trim().slice(0, 4096)
          : "";
        if (!title && !description) {
          return Response.json(
            { error: "Renseignez au moins un titre ou une description." },
            { status: 400 },
          );
        }

        const colorHex = typeof embedInput.color === "string"
          ? embedInput.color.replace(/^#/, "")
          : "EAB308";
        const colorNum = Number.parseInt(colorHex, 16);
        const embedPayload: Record<string, unknown> = {
          ...(title ? { title } : {}),
          ...(description ? { description } : {}),
          ...(typeof embedInput.url === "string" && embedInput.url.trim()
            ? { url: embedInput.url.trim() }
            : {}),
          color: Number.isFinite(colorNum) ? colorNum : 0xeab308,
        };
        if (typeof embedInput.authorName === "string" && embedInput.authorName.trim()) {
          embedPayload.author = {
            name: embedInput.authorName.trim().slice(0, 256),
            ...(typeof embedInput.authorIconUrl === "string" && embedInput.authorIconUrl.trim()
              ? { icon_url: embedInput.authorIconUrl.trim() }
              : {}),
          };
        }
        if (typeof embedInput.imageUrl === "string" && embedInput.imageUrl.trim()) {
          embedPayload.image = { url: embedInput.imageUrl.trim() };
        }
        if (typeof embedInput.thumbnailUrl === "string" && embedInput.thumbnailUrl.trim()) {
          embedPayload.thumbnail = { url: embedInput.thumbnailUrl.trim() };
        }
        if (typeof embedInput.footerText === "string" && embedInput.footerText.trim()) {
          embedPayload.footer = {
            text: embedInput.footerText.trim().slice(0, 2048),
            ...(typeof embedInput.footerIconUrl === "string" && embedInput.footerIconUrl.trim()
              ? { icon_url: embedInput.footerIconUrl.trim() }
              : {}),
          };
        }
        if (embedInput.timestamp) {
          embedPayload.timestamp = new Date().toISOString();
        }
        if (Array.isArray(embedInput.fields)) {
          const validFields = embedInput.fields
            .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === "object"))
            .map((f) => ({
              name: String(f.name ?? "").trim().slice(0, 256),
              value: String(f.value ?? "").trim().slice(0, 1024),
              inline: Boolean(f.inline),
            }))
            .filter((f) => f.name && f.value)
            .slice(0, 25);
          if (validFields.length > 0) {
            embedPayload.fields = validFields;
          }
        }

        const components: Array<Record<string, unknown>> = [];
        if (Array.isArray(body.buttons)) {
          const linkBtns = body.buttons
            .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === "object"))
            .map((b) => ({
              type: 2,
              style: 5,
              label: String(b.label ?? "").trim().slice(0, 80),
              url: String(b.url ?? "").trim(),
            }))
            .filter((b) => b.label && /^https?:\/\//i.test(b.url))
            .slice(0, 5);
          if (linkBtns.length > 0) {
            components.push({ type: 1, components: linkBtns });
          }
        }

        const sent = discordApi?.sendChannelMessage
          ? await discordApi.sendChannelMessage(channelId, {
            content: typeof body.content === "string" && body.content.trim()
              ? body.content.trim().slice(0, 2000)
              : undefined,
            embeds: [embedPayload],
            ...(components.length > 0 ? { components } : {}),
            allowed_mentions: { parse: [] },
          })
          : undefined;
        if (!sent) {
          return Response.json(
            { error: "Impossible d'envoyer l'embed dans ce salon (vérifiez les permissions)." },
            { status: 502 },
          );
        }
        return Response.json({ ok: true, messageId: sent.id, channelId });
      }

      // 0e-septies. API Dashboard : Historique & Révocation de Modération
      const modListMatch = pathname.match(/^\/api\/dashboard\/guilds\/([0-9]+)\/moderation$/);
      if (req.method === "GET" && modListMatch) {
        const guildId = modListMatch[1];
        const session = await getActiveSession(req);
        if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
        if (!session.guilds.some((g) => g.id === guildId)) {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }
        const cases = await store.listModerationCases(guildId, { limit: 150 });
        return Response.json({ ok: true, cases });
      }

      const modRevokeMatch = pathname.match(
        /^\/api\/dashboard\/guilds\/([0-9]+)\/moderation\/([0-9]+)\/revoke$/,
      );
      if (req.method === "POST" && modRevokeMatch) {
        const [, guildId, caseIdStr] = modRevokeMatch;
        const session = await getActiveSession(req);
        if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
        if (!session.guilds.some((g) => g.id === guildId)) {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }
        const body = (await req.json().catch(() => null)) as { csrfToken?: string } | null;
        if (!body || body.csrfToken !== session.csrfToken) {
          return Response.json({ error: "Invalid CSRF token" }, { status: 403 });
        }
        const ok = await store.revokeModerationCase(guildId, Number(caseIdStr));
        if (!ok) {
          return Response.json({ error: "Cas introuvable" }, { status: 404 });
        }
        await bus.publishEvent({
          type: "dashboard.sync",
          guildId,
          scope: "moderation",
        }).catch(() => {});
        return Response.json({ ok: true });
      }

      // 0b-bis. Sondages Publics : Flux SSE + Endpoint Live ETag
      if (req.method === "GET" && pathname === "/api/polls/events") {
        return await createSseStreamResponse(req, (push) => {
          ssePollClients.add(push);
          return () => {
            ssePollClients.delete(push);
          };
        });
      }

      if (req.method === "GET" && pathname === "/api/polls/live") {
        const polls = await store.listPolls({ publicOnly: true, scope: "distributed" });
        return jsonWithEtag(req, { polls });
      }

      // 0e-octies. API Dashboard : Flux SSE temps réel (Server-Sent Events)
      const sseMatch = pathname.match(/^\/api\/dashboard\/guilds\/([0-9]+)\/events$/);
      if (req.method === "GET" && sseMatch) {
        const guildId = sseMatch[1];
        const session = await getActiveSession(req);
        if (!session) return new Response("Unauthorized", { status: 401 });
        if (!session.guilds.some((g) => g.id === guildId)) {
          return new Response("Forbidden", { status: 403 });
        }

        const existingClients = sseClientsByGuild.get(guildId);
        if (existingClients && existingClients.size >= MAX_SSE_CLIENTS_PER_GUILD) {
          return new Response("Too many active SSE streams for this guild", { status: 429 });
        }

        return await createSseStreamResponse(req, (push) => {
          let set = sseClientsByGuild.get(guildId);
          if (!set) {
            set = new Set();
            sseClientsByGuild.set(guildId, set);
          }
          set.add(push);
          return () => {
            const current = sseClientsByGuild.get(guildId);
            if (current) {
              current.delete(push);
              if (current.size === 0) sseClientsByGuild.delete(guildId);
            }
          };
        });
      }

      // 0e-nonies. API Dashboard : Endpoints d'Islands légers avec ETag / 304 Not Modified
      const islandMatch = pathname.match(
        /^\/api\/dashboard\/guilds\/([0-9]+)\/islands\/(overview|tickets|moderation|config)$/,
      );
      if (req.method === "GET" && islandMatch) {
        const [, guildId, scope] = islandMatch;
        const session = await getActiveSession(req);
        if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
        if (!session.guilds.some((g) => g.id === guildId)) {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }

        if (scope === "config") {
          const config = await store.getGuildConfig(guildId);
          return jsonWithEtag(req, { config });
        }

        if (scope === "overview") {
          const [meta, presences, voiceStates] = await Promise.all([
            getCachedGuildMeta(guildId),
            bus.getGuildPresences(guildId),
            bus.getGuildVoiceStates(guildId),
          ]);
          const members = meta.members.map((m) => ({
            id: m.id,
            displayName: m.displayName,
            avatarUrl: m.avatarUrl,
            status: presences[m.id] ?? m.status ?? "offline",
          }));
          const memberById = new Map(members.map((m) => [m.id, m]));
          const voiceMembersByChannel: Record<
            string,
            Array<{ id: string; displayName: string; avatarUrl?: string }>
          > = {};
          for (const [uid, vcId] of Object.entries(voiceStates)) {
            if (!vcId) continue;
            const m = memberById.get(uid);
            const list = voiceMembersByChannel[vcId] ?? [];
            list.push({
              id: uid,
              displayName: m?.displayName ?? uid,
              avatarUrl: m?.avatarUrl,
            });
            voiceMembersByChannel[vcId] = list;
          }
          const trackedOnline = members.filter((m) => m.status !== "offline").length;
          const totalMembers = meta.overview?.approximateMemberCount ?? members.length;
          const onlineCount = Math.max(
            trackedOnline,
            meta.overview?.approximatePresenceCount ?? 0,
          );
          const offlineCount = Math.max(0, totalMembers - onlineCount);
          return jsonWithEtag(req, {
            totalMembers,
            onlineCount,
            offlineCount,
            presences: Object.fromEntries(members.map((m) => [m.id, m.status])),
            voiceMembersByChannel,
            channels: meta.channels.map((c) => ({
              id: c.id,
              name: c.name,
              type: c.type,
              parentId: c.parentId ?? null,
              position: c.position ?? 0,
            })),
            roles: meta.roles.map((r) => ({
              id: r.id,
              name: r.name,
              color: r.color ?? 0,
              position: r.position ?? 0,
            })),
            members: meta.members.map((m) => ({
              id: m.id,
              username: m.username,
              displayName: m.displayName ?? null,
              avatarUrl: m.avatarUrl ?? null,
              bot: m.bot,
              roleIds: m.roleIds,
              status: presences[m.id] ?? m.status ?? "offline",
            })),
          });
        }

        if (scope === "tickets") {
          const [cfg, meta, rawTickets, openCount] = await Promise.all([
            store.getGuildConfig(guildId),
            getCachedGuildMeta(guildId),
            store.listGuildTickets(guildId, 100),
            store.countOpenTicketsByGuild(guildId),
          ]);
          const memberNameMap = new Map(meta.members.map((m) => [m.id, m.displayName]));
          const channelNameMap = new Map(meta.channels.map((c) => [c.id, c.name]));
          const tickets = rawTickets.map((t) => ({
            ...t,
            authorName: t.authorName ?? memberNameMap.get(t.authorId),
            threadName: t.threadName ?? channelNameMap.get(t.threadId),
            claimedByName: t.claimedByName ??
              (t.claimedBy ? memberNameMap.get(t.claimedBy) : undefined),
            closedByName: t.closedByName ??
              (t.closedBy ? memberNameMap.get(t.closedBy) : undefined),
          }));
          return jsonWithEtag(req, {
            openCount,
            nextTicketNumber: cfg.nextTicketNumber,
            tickets,
          });
        }

        const [meta, rawCases] = await Promise.all([
          getCachedGuildMeta(guildId),
          store.listModerationCases(guildId, { limit: 100 }).catch(() => []),
        ]);
        const memberNameMap = new Map(meta.members.map((m) => [m.id, m.displayName]));
        const cases = rawCases.map((c) => ({
          ...c,
          targetUsername: memberNameMap.get(c.targetUserId) ?? c.targetUsername,
          moderatorUsername: memberNameMap.get(c.moderatorId) ?? c.moderatorUsername,
        }));
        return jsonWithEtag(req, { cases });
      }
      // 0f. Carte vidéo OpenGraph auto-hébergée pour vidéos > 10 Mo (GET /m/:cardId)
      const mediaCardMatch = pathname.match(/^\/m\/([A-Za-z0-9_-]+)$/);
      if (req.method === "GET" && mediaCardMatch) {
        const card = await bus.getSocialMediaCard(mediaCardMatch[1]);
        if (!card) {
          return new Response("Media card expired or not found", { status: 404 });
        }
        const title = escapeHtml(card.authorName);
        const desc = escapeHtml(card.text || "Voir la publication originale");
        const videoUrl = escapeHtml(card.videoUrl);
        const canonical = escapeHtml(card.canonicalUrl);
        const thumbMeta = card.thumbnailUrl
          ? `<meta property="og:image" content="${escapeHtml(card.thumbnailUrl)}" />`
          : "";

        const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <meta name="theme-color" content="#5865F2" />
  <meta property="og:site_name" content="${escapeHtml(card.platform.toUpperCase())}" />
  <meta property="og:type" content="video.other" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${desc}" />
  <meta property="og:url" content="${canonical}" />
  <meta property="og:video" content="${videoUrl}" />
  <meta property="og:video:secure_url" content="${videoUrl}" />
  <meta property="og:video:type" content="video/mp4" />
  ${thumbMeta}
  <meta name="twitter:card" content="player" />
  <meta name="twitter:player:stream" content="${videoUrl}" />
  <meta http-equiv="refresh" content="0;url=${canonical}" />
</head>
<body>
  <p><a href="${canonical}">Voir la publication originale</a></p>
</body>
</html>`;
        return new Response(html, {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "public, max-age=300",
          },
        });
      }

      // 1. Endpoint Healthcheck (Docker Compose / Reverse Proxy + Télémétrie Multi-Région)
      if (req.method === "GET" && pathname === "/health") {
        const [pgOk, redisOk] = await Promise.all([store.ping(), bus.ping()]);
        const healthy = pgOk && redisOk;
        const topology = store instanceof MultiRegionStore
          ? store.getTopologySnapshot()
          : undefined;
        return Response.json(
          {
            status: healthy ? "ok" : "degraded",
            postgres: pgOk,
            redis: redisOk,
            ...(topology ? { topology } : {}),
          },
          { status: healthy ? 200 : 503 },
        );
      }

      // 2. Page d'accueil de vérification OAuth (/verify?token=...)
      if (req.method === "GET" && pathname === "/verify") {
        const token = url.searchParams.get("token") ?? "";
        if (!token) {
          return renderHtmlPage(
            {
              title: "Lien de vérification manquant",
              statusTone: "danger",
              children: (
                <p>
                  Veuillez cliquer sur le bouton <strong>Vérifier mon compte</strong>{" "}
                  directement depuis le salon de vérification Discord pour obtenir un lien personnel
                  valide.
                </p>
              ),
            },
            400,
          );
        }

        const session = await bus.getVerificationSession(token);
        if (!session) {
          return renderHtmlPage(
            {
              title: "Lien expiré ou déjà utilisé",
              statusTone: "danger",
              children: (
                <p>
                  Ce lien de vérification a expiré (validité 10 minutes) ou a déjà été utilisé.
                  Retournez sur Discord et cliquez à nouveau sur{" "}
                  <strong>Vérifier mon compte</strong>.
                </p>
              ),
            },
            410,
          );
        }

        const voterHash = await computeSybilAccountHash(
          oauthSybilPepper,
          "poll_voter",
          session.discordUserId,
        );
        const [guildCfg, linkedProviderIds, demographicProfile] = await Promise.all([
          store.getGuildConfig(session.guildId),
          store.listLinkedOAuthProviders(session.guildId, session.discordUserId),
          store.getVoterDemographicProfile(voterHash),
        ]);
        const requiredProviderIds = session.allowedProviders.length > 0
          ? session.allowedProviders
          : guildCfg.requiredOauthProviders;
        const demoStatus = url.searchParams.get("demo");
        const banner = demoStatus === "saved"
          ? {
            tone: "success" as const,
            title: "Profil démographique enregistré",
            message:
              "Vos informations anonymes ont bien été sauvegardées. Vous pouvez désormais participer à tous les sondages.",
          }
          : undefined;

        return renderVerifyHubPage({
          token,
          providers: registry.list(),
          requiredProviderIds,
          linkedProviderIds,
          demographicProfile,
          banner,
        });
      }

      // 2-bis. Enregistrement du profil démographique anonyme depuis /verify
      if (req.method === "POST" && pathname === "/verify/demographics") {
        let token = "";
        let rawGender = "";
        let rawBirthDate = "";
        let rawNationality = "";
        const ct = req.headers.get("content-type") ?? "";
        if (ct.includes("application/json")) {
          const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
          token = typeof body?.token === "string" ? body.token.trim() : "";
          rawGender = typeof body?.gender === "string" ? body.gender : "";
          rawBirthDate = typeof body?.birthDate === "string"
            ? body.birthDate
            : typeof body?.birth_date === "string"
            ? body.birth_date
            : "";
          rawNationality = typeof body?.nationality === "string" ? body.nationality : "";
        } else {
          const form = await req.formData().catch(() => null);
          token = String(form?.get("token") ?? "").trim();
          rawGender = String(form?.get("gender") ?? "");
          rawBirthDate = String(form?.get("birth_date") ?? "");
          rawNationality = String(form?.get("nationality") ?? "");
        }

        const session = token ? await bus.getVerificationSession(token) : undefined;
        if (!session) {
          return renderHtmlPage(
            {
              title: "Session invalide ou expirée",
              statusTone: "danger",
              children: (
                <p>
                  Votre session de vérification a expiré. Relancez la vérification depuis Discord.
                </p>
              ),
            },
            410,
          );
        }

        const gender = normalizeGender(rawGender);
        const birthDateIso = parseBirthDateToIso(rawBirthDate);
        const nationality = normalizeNationality(rawNationality);
        const voterHash = await computeSybilAccountHash(
          oauthSybilPepper,
          "poll_voter",
          session.discordUserId,
        );

        if (!gender || !birthDateIso || !nationality) {
          const [guildCfg, linkedProviderIds, demographicProfile] = await Promise.all([
            store.getGuildConfig(session.guildId),
            store.listLinkedOAuthProviders(session.guildId, session.discordUserId),
            store.getVoterDemographicProfile(voterHash),
          ]);
          return renderVerifyHubPage({
            token,
            providers: registry.list(),
            requiredProviderIds: session.allowedProviders.length > 0
              ? session.allowedProviders
              : guildCfg.requiredOauthProviders,
            linkedProviderIds,
            demographicProfile,
            banner: {
              tone: "danger",
              title: "Informations démographiques invalides",
              message:
                "Veuillez sélectionner un genre valide, une date de naissance complète et un code nationalité (ex: FR, BE, CH).",
            },
            status: 400,
          });
        }

        await store.upsertVoterDemographicProfile({
          voterHash,
          gender,
          birthDateIso,
          nationality,
        });

        return new Response(null, {
          status: 303,
          headers: {
            Location: `/verify?token=${encodeURIComponent(token)}&demo=saved`,
            "Cache-Control": "no-store",
          },
        });
      }

      // 3. Démarrage du flux OAuth2 PKCE (/oauth/:provider/start?token=...)
      const startMatch = pathname.match(/^\/oauth\/([a-z0-9_-]+)\/start$/);
      if (req.method === "GET" && startMatch) {
        const providerId = startMatch[1];
        const token = url.searchParams.get("token") ?? "";
        const provider = registry.get(providerId);
        if (!provider) {
          return renderHtmlPage(
            {
              title: "Fournisseur non supporté",
              statusTone: "danger",
              children: <p>Le fournisseur OAuth demandé n'est pas actif sur ce portail.</p>,
            },
            404,
          );
        }

        const session = token ? await bus.getVerificationSession(token) : undefined;
        if (!session) {
          return renderHtmlPage(
            {
              title: "Session invalide ou expirée",
              statusTone: "danger",
              children: (
                <p>
                  Votre session de vérification a expiré. Relancez la vérification depuis Discord.
                </p>
              ),
            },
            410,
          );
        }

        const state = generateOpaqueToken(32);
        const codeVerifier = generatePkceVerifier();
        const codeChallenge = await computePkceChallengeS256(codeVerifier);

        await bus.saveOAuthPkceState(state, {
          guildId: session.guildId,
          discordUserId: session.discordUserId,
          provider: provider.id,
          codeVerifier,
          verifyToken: token,
        });

        const authorizeUrl = await provider.buildAuthorizationUrl({
          state,
          codeChallenge,
        });

        return new Response(null, {
          status: 302,
          headers: {
            Location: authorizeUrl,
            "Cache-Control": "no-store",
          },
        });
      }

      // 4. Callback OAuth2 (/oauth/:provider/callback?code=...&state=...)
      const callbackMatch = pathname.match(/^\/oauth\/([a-z0-9_-]+)\/callback$/);
      if (req.method === "GET" && callbackMatch) {
        const providerId = callbackMatch[1];
        const provider = registry.get(providerId);
        if (!provider) {
          return new Response("Unknown provider", { status: 404 });
        }

        const oauthError = url.searchParams.get("error");
        if (oauthError) {
          return renderHtmlPage(
            {
              title: "Autorisation annulée",
              statusTone: "danger",
              children: (
                <p>
                  L'autorisation auprès de {provider.displayName}{" "}
                  a été refusée ou annulée. Vous pouvez recommencer depuis Discord.
                </p>
              ),
            },
            400,
          );
        }

        const code = url.searchParams.get("code") ?? "";
        const state = url.searchParams.get("state") ?? "";
        if (!code || !state) {
          return renderHtmlPage(
            {
              title: "Paramètres OAuth incomplets",
              statusTone: "danger",
              children: <p>Code ou jeton d'état manquant dans la réponse du fournisseur.</p>,
            },
            400,
          );
        }

        const pkceSession = await bus.consumeOAuthPkceState(state);
        if (!pkceSession || pkceSession.provider !== provider.id) {
          return renderHtmlPage(
            {
              title: "État OAuth invalide ou expiré",
              statusTone: "danger",
              children: (
                <p>
                  La session OAuth a expiré ou a déjà été consommée. Relancez la vérification depuis
                  Discord.
                </p>
              ),
            },
            410,
          );
        }

        const profile = await provider.exchangeCodeForProfile({
          code,
          codeVerifier: pkceSession.codeVerifier,
        });

        const accountHash = await computeSybilAccountHash(
          oauthSybilPepper,
          provider.id,
          profile.externalUserId,
        );

        const sybilCheck = await store.recordOAuthIdentity({
          guildId: pkceSession.guildId,
          discordUserId: pkceSession.discordUserId,
          provider: provider.id,
          accountHash,
        });

        if (!sybilCheck.ok) {
          logger.warn("Sybil multi-account blocked", {
            guildId: pkceSession.guildId,
            discordUserId: pkceSession.discordUserId,
            provider: provider.id,
          });
          await bus.publishEvent({
            type: "oauth.sybil_detected",
            guildId: pkceSession.guildId,
            discordUserId: pkceSession.discordUserId,
            existingDiscordUserId: sybilCheck.existingDiscordUserId,
            provider: provider.id,
          });

          return renderHtmlPage(
            {
              title: "Compte social déjà associé",
              badgeText: "Protection Anti-Multicompte",
              statusTone: "danger",
              children: (
                <p>
                  Ce compte <strong>{provider.displayName}</strong>{" "}
                  est déjà associé à un autre membre sur ce serveur Discord. Si vous pensez qu'il
                  s'agit d'une erreur, ouvrez un ticket auprès de l'équipe de modération.
                </p>
              ),
            },
            409,
          );
        }

        await bus.publishEvent({
          type: "oauth.verified",
          guildId: pkceSession.guildId,
          discordUserId: pkceSession.discordUserId,
          provider: provider.id,
          externalUsername: profile.username,
        });

        logger.info("Member OAuth verification succeeded", {
          guildId: pkceSession.guildId,
          discordUserId: pkceSession.discordUserId,
          provider: provider.id,
        });

        const voterHash = await computeSybilAccountHash(
          oauthSybilPepper,
          "poll_voter",
          pkceSession.discordUserId,
        );
        const [guildCfg, linkedProviderIds, demographicProfile] = await Promise.all([
          store.getGuildConfig(pkceSession.guildId),
          store.listLinkedOAuthProviders(pkceSession.guildId, pkceSession.discordUserId),
          store.getVoterDemographicProfile(voterHash),
        ]);
        let activeVerifyToken = pkceSession.verifyToken ?? "";
        const existingVerify = activeVerifyToken
          ? await bus.getVerificationSession(activeVerifyToken)
          : undefined;
        if (!existingVerify) {
          activeVerifyToken = generateOpaqueToken(24);
          await bus.saveVerificationSession(activeVerifyToken, {
            guildId: pkceSession.guildId,
            discordUserId: pkceSession.discordUserId,
            allowedProviders: guildCfg.requiredOauthProviders,
          });
        }

        return renderVerifyHubPage({
          token: activeVerifyToken,
          providers: registry.list(),
          requiredProviderIds: guildCfg.requiredOauthProviders,
          linkedProviderIds,
          demographicProfile,
          banner: {
            tone: "success",
            title: "Vérification réussie !",
            message: !demographicProfile
              ? `Votre compte ${provider.displayName} est désormais lié. N'oubliez pas de renseigner votre profil démographique ci-dessous pour participer aux sondages.`
              : `Votre compte ${provider.displayName} est désormais lié et votre profil est complet.`,
          },
        });
      }

      // 5. Webhook entrant de publication de News (POST /api/webhooks/news/:sourceKey)
      const webhookMatch = pathname.match(/^\/api\/webhooks\/news\/([A-Za-z0-9_-]+)$/);
      if (req.method === "POST" && webhookMatch) {
        const sourceKey = webhookMatch[1];
        const sigHeader = req.headers.get("x-hub-signature-256") ??
          req.headers.get("x-sentinel-signature") ?? "";
        const rawBody = await req.text();
        if (new TextEncoder().encode(rawBody).length > 262_144) {
          return Response.json({ error: "Payload too large" }, { status: 413 });
        }

        const validSig = sigHeader
          ? await verifyHmacSha256Hex(newsWebhookSecret, rawBody, sigHeader)
          : false;
        if (!validSig) {
          return Response.json({ error: "Invalid HMAC signature" }, { status: 401 });
        }

        const feed = await store.getNewsFeedByWebhookKey(sourceKey);
        if (!feed) {
          return Response.json({ error: "Unknown news webhook source" }, { status: 404 });
        }

        let parsed: { title?: string; body?: string; url?: string; imageUrl?: string };
        try {
          parsed = JSON.parse(rawBody);
        } catch {
          return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
        }

        if (!parsed.title || !parsed.body) {
          return Response.json({ error: "Fields 'title' and 'body' are required" }, {
            status: 400,
          });
        }

        await bus.publishEvent({
          type: "news.webhook_received",
          guildId: feed.guildId,
          channelId: feed.channelId,
          rolePingId: feed.rolePingId,
          sourceName: feed.name,
          title: parsed.title,
          body: parsed.body,
          url: parsed.url,
          imageUrl: parsed.imageUrl,
        });

        return Response.json({ status: "accepted" }, { status: 202 });
      }

      return renderHtmlPage(
        {
          title: "Portail Sentinel",
          children: (
            <p>
              Ce portail traite uniquement les liens de vérification générés par le bot Discord du
              serveur.
            </p>
          ),
        },
        404,
      );
    } catch (err) {
      logger.error("Unhandled portal request error", {
        path: pathname,
        error: err instanceof Error ? err.message : String(err),
      });
      const isDashboardRoute = pathname.startsWith("/dashboard");
      return renderHtmlPage(
        {
          title: isDashboardRoute
            ? "Erreur de la console serveur"
            : "Erreur lors de la vérification",
          badgeText: isDashboardRoute ? "Console Serveur" : "Sentinel Gatekeeper",
          statusTone: "danger",
          children: (
            <p>
              {isDashboardRoute
                ? "Une erreur technique est survenue lors du chargement des données du serveur. Veuillez réessayer dans quelques instants."
                : "Une erreur technique est survenue lors de la communication avec le fournisseur d'identité. Veuillez réessayer dans quelques instants."}
            </p>
          ),
        },
        500,
      );
    }
  };

  return async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const baseUrl = resolveBaseUrl(url);
    const allowedOrigins = resolveAllowedOrigins(baseUrl);

    if (req.method === "OPTIONS") {
      const origin = req.headers.get("origin");
      if (origin && !allowedOrigins.has(origin)) {
        return new Response("CORS origin denied", { status: 403 });
      }
      const preflightHeaders = new Headers({
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, X-CSRF-Token",
        "Access-Control-Max-Age": "600",
        "Vary": "Origin",
      });
      if (origin) {
        preflightHeaders.set("Access-Control-Allow-Origin", origin);
        preflightHeaders.set("Access-Control-Allow-Credentials", "true");
      }
      return new Response(null, { status: 204, headers: preflightHeaders });
    }

    const res = await handleRequest(req);
    return applySecurityAndCorsHeaders(req, res, allowedOrigins);
  };
}
