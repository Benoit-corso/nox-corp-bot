/**
 * Configuration typée de Sentinel (chargée depuis les variables d'environnement).
 */
export interface SentinelConfig {
  discordBotToken: string;
  discordApplicationId: string;
  discordDevGuildId?: string;
  portalHost: string;
  portalPort: number;
  portalBaseUrl: string;
  oauthSybilPepper: string;
  newsWebhookSecret: string;
  xClientId?: string;
  xClientSecret?: string;
  databaseUrl: string;
  redisUrl: string;
  logLevel: "debug" | "info" | "warn" | "error";
  newsSchedulerIntervalMs: number;
  rssPollIntervalMs: number;
}

/**
 * Charge et valide la configuration depuis `Deno.env` (ou un dictionnaire fourni pour les tests).
 */
export function loadConfig(
  env: Record<string, string | undefined> = Deno.env.toObject(),
  options: { requireBotSecrets?: boolean } = {},
): SentinelConfig {
  const portalPort = Number(env.PORTAL_PORT ?? "8000");
  const portalBaseUrl = (env.PORTAL_BASE_URL ?? `http://localhost:${portalPort}`).replace(
    /\/+$/,
    "",
  );
  const oauthSybilPepper = env.OAUTH_SYBIL_PEPPER ?? "";
  if (oauthSybilPepper.length < 32) {
    throw new Error(
      "OAUTH_SYBIL_PEPPER must be set and contain at least 32 characters for Sybil HMAC security.",
    );
  }

  const discordBotToken = env.DISCORD_BOT_TOKEN ?? "";
  const discordApplicationId = env.DISCORD_APPLICATION_ID ?? "";
  if (options.requireBotSecrets && (!discordBotToken || !discordApplicationId)) {
    throw new Error("DISCORD_BOT_TOKEN and DISCORD_APPLICATION_ID are required to start the bot.");
  }

  const rawLevel = (env.LOG_LEVEL ?? "info").toLowerCase();
  const logLevel =
    rawLevel === "debug" || rawLevel === "info" || rawLevel === "warn" || rawLevel === "error"
      ? rawLevel
      : "info";

  return {
    discordBotToken,
    discordApplicationId,
    discordDevGuildId: env.DISCORD_DEV_GUILD_ID || undefined,
    portalHost: env.PORTAL_HOST ?? "0.0.0.0",
    portalPort,
    portalBaseUrl,
    oauthSybilPepper,
    newsWebhookSecret: env.NEWS_WEBHOOK_SECRET ?? oauthSybilPepper,
    xClientId: env.X_CLIENT_ID || undefined,
    xClientSecret: env.X_CLIENT_SECRET || undefined,
    databaseUrl: env.DATABASE_URL ??
      "postgres://sentinel:sentinel_dev_password@localhost:5432/sentinel_bot",
    redisUrl: env.REDIS_URL ?? "redis://localhost:6379",
    logLevel,
    newsSchedulerIntervalMs: Number(env.NEWS_SCHEDULER_INTERVAL_MS ?? "30000"),
    rssPollIntervalMs: Number(env.RSS_POLL_INTERVAL_MS ?? "300000"),
  };
}
