import {
  createDefaultOAuthRegistry,
  loadConfig,
  Logger,
  PostgresStore,
  RedisCoordBus,
} from "@sentinel/shared";
import { createPortalHandler } from "./app.tsx";

if (import.meta.main) {
  const config = loadConfig();
  const logger = new Logger("portal", config.logLevel);

  const store = new PostgresStore(config.databaseUrl);
  await store.migrate();
  const bus = new RedisCoordBus(config.redisUrl);

  const registry = createDefaultOAuthRegistry({
    x: config.xClientId && config.xClientSecret
      ? {
        clientId: config.xClientId,
        clientSecret: config.xClientSecret,
        redirectUri: `${config.portalBaseUrl}/oauth/x/callback`,
      }
      : undefined,
  });

  const handler = createPortalHandler({
    store,
    bus,
    registry,
    oauthSybilPepper: config.oauthSybilPepper,
    newsWebhookSecret: config.newsWebhookSecret,
    logger,
  });

  const server = Deno.serve(
    {
      hostname: config.portalHost,
      port: config.portalPort,
      onListen: ({ hostname, port }) => {
        logger.info("Sentinel OAuth & Webhook Portal listening", {
          hostname,
          port,
          activeProviders: registry.list().map((p) => p.id),
        });
      },
    },
    handler,
  );

  const shutdown = async () => {
    logger.info("Shutting down portal...");
    await server.shutdown();
    await bus.close();
    await store.close();
    Deno.exit(0);
  };

  Deno.addSignalListener("SIGINT", shutdown);
  Deno.addSignalListener("SIGTERM", shutdown);
}
