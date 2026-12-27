import {
  computePkceChallengeS256,
  computeSybilAccountHash,
  generateOpaqueToken,
  generatePkceVerifier,
  type Logger,
  MultiRegionStore,
  type OAuthProvider,
  type OAuthProviderRegistry,
  type RuntimeCoordBus,
  type SentinelStore,
  verifyHmacSha256Hex,
} from "@sentinel/shared";
import { renderHtmlPage } from "./ui/layout.tsx";

export interface PortalDependencies {
  store: SentinelStore;
  bus: RuntimeCoordBus;
  registry: OAuthProviderRegistry;
  oauthSybilPepper: string;
  newsWebhookSecret: string;
  logger: Logger;
}

/**
 * Construit le gestionnaire HTTP Fetch standard (`Request -> Promise<Response>`) du Portail OAuth & Webhooks.
 */
export function createPortalHandler(deps: PortalDependencies): (req: Request) => Promise<Response> {
  const { store, bus, registry, oauthSybilPepper, newsWebhookSecret, logger } = deps;

  return async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const { pathname } = url;

    try {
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
