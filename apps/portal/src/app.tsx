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
  type OAuthProvider,
  type OAuthProviderRegistry,
  type RuntimeCoordBus,
  type SentinelStore,
  verifyHmacSha256Hex,
} from "@sentinel/shared";
import { canManageGuild, type PortalDiscordApi } from "./discord_api.ts";
import {
  renderDashboardGuildListPage,
  renderGuildSettingsPage,
  renderLandingPage,
} from "./ui/dashboard.tsx";
import { renderHtmlPage } from "./ui/layout.tsx";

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
  discordInviteUrl?: string;
  discordApi?: PortalDiscordApi;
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
    discordInviteUrl,
    discordApi,
  } = deps;

  const resolveBaseUrl = (reqUrl: URL): string =>
    (deps.portalBaseUrl ?? reqUrl.origin).replace(/\/+$/, "");

  const resolveInviteUrl = (baseUrl: string): string => {
    if (discordInviteUrl) return discordInviteUrl;
    if (!discordClientId) return "";
    const redirectBack = encodeURIComponent(`${baseUrl}/dashboard`);
    return `https://discord.com/oauth2/authorize?client_id=${discordClientId}&permissions=564413195217926&integration_type=0&scope=bot+applications.commands&response_type=code&redirect_uri=${redirectBack}`;
  };

  const getActiveSession = async (req: Request): Promise<DashboardSession | undefined> => {
    const sid = parseCookies(req)[SESSION_COOKIE_NAME];
    if (!sid) return undefined;
    return await bus.getDashboardSession(sid);
  };

  return async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const { pathname } = url;
    const baseUrl = resolveBaseUrl(url);
    const isHttps = baseUrl.startsWith("https://");

    try {
      // 0. Landing Page publique (discord.nox-corp.net)
      if (req.method === "GET" && pathname === "/") {
        const session = await getActiveSession(req);
        return renderLandingPage({
          inviteUrl: resolveInviteUrl(baseUrl),
          session,
        });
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

        const [config, channels, roles] = await Promise.all([
          store.getGuildConfig(guildId),
          discordApi ? discordApi.fetchGuildChannels(guildId) : Promise.resolve([]),
          discordApi ? discordApi.fetchGuildRoles(guildId) : Promise.resolve([]),
        ]);

        return renderGuildSettingsPage({
          session,
          guild: targetGuild,
          config,
          channels,
          roles,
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
            ["x", "instagram", "threads", "tiktok", "reddit", "bluesky"].includes(r)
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
          dynamicVoiceLobbyChannelId: optStr("dynamic_voice_lobby_channel_id"),
          dynamicVoiceCategoryId: optStr("dynamic_voice_category_id"),
          dynamicVoiceNameTemplate: currentCfg.dynamicVoiceNameTemplate,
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

        const availableProviders: OAuthProvider[] = session.allowedProviders
          .map((id) => registry.get(id))
          .filter((p): p is OAuthProvider => Boolean(p));

        return renderHtmlPage({
          title: "Vérification de votre compte",
          children: (
            <div class="space-y-4">
              <p>
                Pour débloquer l'accès au serveur Discord et confirmer que votre compte est unique,
                connectez l'un des fournisseurs suivants :
              </p>
              <div class="space-y-3 pt-2">
                {availableProviders.length === 0
                  ? (
                    <p class="text-amber-400">
                      Aucun fournisseur OAuth n'est actuellement configuré sur ce serveur. Contactez
                      un administrateur.
                    </p>
                  )
                  : availableProviders.map((provider) => (
                    <a
                      key={provider.id}
                      href={`/oauth/${provider.id}/start?token=${encodeURIComponent(token)}`}
                      class="flex items-center justify-center w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition shadow-lg shadow-indigo-600/20"
                    >
                      Continuer avec {provider.displayName}
                    </a>
                  ))}
              </div>
            </div>
          ),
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
        if (!session || !session.allowedProviders.includes(provider.id)) {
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

        await bus.deleteVerificationSession(token);

        const state = generateOpaqueToken(32);
        const codeVerifier = generatePkceVerifier();
        const codeChallenge = await computePkceChallengeS256(codeVerifier);

        await bus.saveOAuthPkceState(state, {
          guildId: session.guildId,
          discordUserId: session.discordUserId,
          provider: provider.id,
          codeVerifier,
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

        return renderHtmlPage({
          title: "Vérification réussie !",
          badgeText: "Accès Débloqué",
          statusTone: "success",
          children: (
            <p>
              Votre identité <strong>{provider.displayName}</strong>{" "}
              a bien été confirmée. Vos accès sur le serveur Discord viennent d'être activés — vous
              pouvez fermer cet onglet !
            </p>
          ),
        });
      }

      // 5. Webhook entrant de publication de News (POST /api/webhooks/news/:sourceKey)
      const webhookMatch = pathname.match(/^\/api\/webhooks\/news\/([A-Za-z0-9_-]+)$/);
      if (req.method === "POST" && webhookMatch) {
        const sourceKey = webhookMatch[1];
        const sigHeader = req.headers.get("x-hub-signature-256") ??
          req.headers.get("x-sentinel-signature") ?? "";
        const rawBody = await req.text();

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
      return renderHtmlPage(
        {
          title: "Erreur lors de la vérification",
          statusTone: "danger",
          children: (
            <p>
              Une erreur technique est survenue lors de la communication avec le fournisseur
              d'identité. Veuillez réessayer dans quelques instants.
            </p>
          ),
        },
        500,
      );
    }
  };
}
