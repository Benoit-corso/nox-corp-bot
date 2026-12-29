import {
  createDefaultOAuthRegistry,
  createProductionMultiRegionStore,
  loadConfig,
  Logger,
  RedisCoordBus,
} from "@sentinel/shared";
import { createPortalHandler } from "./app.tsx";
import { HttpPortalDiscordApi } from "./discord_api.ts";

if (import.meta.main) {
  const config = loadConfig();
  const logger = new Logger("portal", config.logLevel);

  const bus = new RedisCoordBus(config.redisUrl);
  const store = await createProductionMultiRegionStore({
    config,
    bus,
    logger,
  });

  const registry = createDefaultOAuthRegistry({
    x: config.xClientId && config.xClientSecret
      ? {
        clientId: config.xClientId,
        clientSecret: config.xClientSecret,
        redirectUri: `${config.portalBaseUrl}/oauth/x/callback`,
      }
      : undefined,
    meta: config.metaClientId && config.metaClientSecret
      ? {
        clientId: config.metaClientId,
        clientSecret: config.metaClientSecret,
        redirectUri: `${config.portalBaseUrl}/oauth/meta/callback`,
        mode: "facebook",
      }
      : undefined,
    threads: config.threadsClientId && config.threadsClientSecret
      ? {
        clientId: config.threadsClientId,
        clientSecret: config.threadsClientSecret,
        redirectUri: `${config.portalBaseUrl}/oauth/threads/callback`,
        mode: "threads",
      }
      : undefined,
    instagram: config.metaClientId && config.metaClientSecret && config.instagramLoginConfigId
      ? {
        clientId: config.metaClientId,
        clientSecret: config.metaClientSecret,
        redirectUri: `${config.portalBaseUrl}/oauth/instagram/callback`,
        mode: "instagram",
        configId: config.instagramLoginConfigId,
      }
      : undefined,
  });

  const discordApi = config.discordClientId && config.discordClientSecret
    ? new HttpPortalDiscordApi({
      clientId: config.discordClientId,
      clientSecret: config.discordClientSecret,
      botToken: config.discordBotToken || undefined,
    })
    : undefined;

  const handler = createPortalHandler({
    store,
    bus,
    registry,
    oauthSybilPepper: config.oauthSybilPepper,
    newsWebhookSecret: config.newsWebhookSecret,
    logger,
    portalBaseUrl: config.portalBaseUrl,
    discordClientId: config.discordClientId || undefined,
    discordClientSecret: config.discordClientSecret || undefined,
    discordPublicKey: config.discordPublicKey,
    discordInviteUrl: config.discordInviteUrl || undefined,
    discordApi,
    botOwnerDiscordId: config.botOwnerDiscordId,
    metaClientSecret: config.metaClientSecret,
    threadsClientSecret: config.threadsClientSecret,
    corsAllowedOrigins: config.corsAllowedOrigins,
  });

  const server = Deno.serve(
    {
      hostname: config.portalHost,
      port: config.portalPort,
      onListen: ({ hostname, port }) => {
        logger.info("Sentinel OAuth & Dashboard Portal listening", {
          hostname,
          port,
          activeProviders: registry.list().map((p) => p.id),
          dashboardEnabled: Boolean(discordApi),
          topology: store.getTopologySnapshot(),
        });
      },
    },
    handler,
  );

  const shutdown = async () => {
    logger.info("Shutting down portal...");
    await server.shutdown();
    await store.close();
    await bus.close();
    Deno.exit(0);
  };

  Deno.addSignalListener("SIGINT", shutdown);
  Deno.addSignalListener("SIGTERM", shutdown);
}
