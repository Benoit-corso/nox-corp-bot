import {
  createProductionMultiRegionStore,
  createTextTranslator,
  loadConfig,
  Logger,
  RedisCoordBus,
  StandaloneSocialEmbedService,
  XTokenManager,
} from "@sentinel/shared";
import { createSentinelDiscordenoBot, DiscordenoAdapter } from "./discord/discordeno_adapter.ts";
import { SentinelBotEngine } from "./engine.ts";

if (import.meta.main) {
  const config = loadConfig(Deno.env.toObject(), { requireBotSecrets: true });
  const logger = new Logger("bot", config.logLevel);

  const bus = new RedisCoordBus(config.redisUrl);
  const store = await createProductionMultiRegionStore({
    config,
    bus,
    logger,
  });
  const adapter = new DiscordenoAdapter();

  const xTokenManager = config.xRefreshToken || config.xBearerToken
    ? new XTokenManager({
      clientId: config.xClientId,
      clientSecret: config.xClientSecret,
      initialRefreshToken: config.xRefreshToken,
      staticBearerToken: config.xBearerToken,
      bus,
      logger,
    })
    : undefined;

  const metaAppToken = config.metaClientId && config.metaClientSecret
    ? `${config.metaClientId}|${config.metaClientSecret}`
    : undefined;

  const socialEmbedService = new StandaloneSocialEmbedService({
    bus,
    portalBaseUrl: config.portalBaseUrl,
    maxUploadBytes: config.mediaMaxUploadBytes,
    xBearerToken: config.xBearerToken,
    xTokenManager,
    metaAppToken,
    metaAccessToken: config.metaAccessToken,
    threadsAccessToken: config.threadsAccessToken,
    logger,
    translator: createTextTranslator({
      deeplApiKey: config.deeplApiKey,
      libreTranslateUrl: config.libreTranslateUrl,
    }),
  });

  const engine = new SentinelBotEngine({
    store,
    bus,
    discord: adapter,
    portalBaseUrl: config.portalBaseUrl,
    logger,
    socialEmbedService,
    botOwnerDiscordId: config.botOwnerDiscordId,
    oauthSybilPepper: config.oauthSybilPepper,
  });

  await engine.initSubscriptions();

  let activeBot = createSentinelDiscordenoBot({
    token: config.discordBotToken,
    applicationId: config.discordApplicationId,
    devGuildId: config.discordDevGuildId,
    enablePresenceIntent: config.discordEnablePresenceIntent,
    bus,
    adapter,
    engine,
    store,
    logger,
  });

  const newsTimer = setInterval(() => {
    engine.processDueScheduledNews().catch((err) => {
      logger.error("Scheduled news worker error", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, config.newsSchedulerIntervalMs);

  const rssTimer = setInterval(() => {
    engine.pollAllRssFeeds().catch((err) => {
      logger.error("RSS polling worker error", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, config.rssPollIntervalMs);

  const pollLifecycleTimer = setInterval(() => {
    engine.processPollLifecycle().catch((err) => {
      logger.error("Poll lifecycle worker error", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, 30_000);

  const shutdown = async () => {
    logger.info("Shutting down Sentinel Discord Bot...");
    clearInterval(newsTimer);
    clearInterval(rssTimer);
    clearInterval(pollLifecycleTimer);
    await activeBot.shutdown().catch(() => {});
    await store.close();
    await bus.close();
    Deno.exit(0);
  };

  Deno.addSignalListener("SIGINT", shutdown);
  Deno.addSignalListener("SIGTERM", shutdown);

  logger.info("Starting Sentinel Discord Gateway connection...", {
    topology: store.getTopologySnapshot(),
  });
  try {
    await activeBot.start();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      config.discordEnablePresenceIntent &&
      (msg.includes("4014") || msg.toLowerCase().includes("disallowed intent"))
    ) {
      logger.warn(
        "Gateway rejected GuildPresences privileged intent (4014). Retrying without Presence Intent — enable Presence Intent in Discord Developer Portal for live member statuses.",
      );
      await activeBot.shutdown().catch(() => {});
      activeBot = createSentinelDiscordenoBot({
        token: config.discordBotToken,
        applicationId: config.discordApplicationId,
        devGuildId: config.discordDevGuildId,
        enablePresenceIntent: false,
        bus,
        adapter,
        engine,
        store,
        logger,
      });
      await activeBot.start();
    } else {
      throw err;
    }
  }
}
