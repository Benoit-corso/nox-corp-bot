export type DatabaseFanOutMode = "logical_wal" | "app_async_fanout";

export interface ReadReplicaEndpointConfig {
  region: string;
  url: string;
}

/**
 * Configuration typée de Sentinel (chargée depuis les variables d'environnement).
 */
export interface SentinelConfig {
  discordBotToken: string;
  discordApplicationId: string;
  discordClientId: string;
  discordClientSecret: string;
  discordPublicKey?: string;
  discordEnablePresenceIntent: boolean;
  discordInviteUrl: string;
  discordDevGuildId?: string;
  botOwnerDiscordId?: string;
  portalHost: string;
  portalPort: number;
  portalBaseUrl: string;
  corsAllowedOrigins: string[];
  oauthSybilPepper: string;
  newsWebhookSecret: string;
  xClientId?: string;
  xClientSecret?: string;
  xBearerToken?: string;
  xRefreshToken?: string;
  metaClientId?: string;
  metaClientSecret?: string;
  metaAccessToken?: string;
  instagramLoginConfigId?: string;
  threadsClientId?: string;
  threadsClientSecret?: string;
  threadsAccessToken?: string;
  databaseUrl: string;
  databasePrimaryRegion: string;
  databaseReadReplicas: ReadReplicaEndpointConfig[];
  databaseFanOutMode: DatabaseFanOutMode;
  databaseWriteFenceMs: number;
  databaseCacheTtlMs: number;
  databaseProbeIntervalMs: number;
  redisUrl: string;
  logLevel: "debug" | "info" | "warn" | "error";
  newsSchedulerIntervalMs: number;
  rssPollIntervalMs: number;
  mediaMaxUploadBytes: number;
  deeplApiKey?: string;
  libreTranslateUrl?: string;
}

/**
 * Parse la variable `DATABASE_READ_REPLICAS` au format `region1=postgres://...,region2=postgres://...`.
 */
export function parseReadReplicaConfigs(raw?: string): ReadReplicaEndpointConfig[] {
  if (!raw || !raw.trim()) return [];
  const entries: ReadReplicaEndpointConfig[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const region = trimmed.slice(0, eqIdx).trim();
    const url = trimmed.slice(eqIdx + 1).trim();
    if (region && url) {
      entries.push({ region, url });
    }
  }
  return entries;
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
  const discordClientId = env.DISCORD_CLIENT_ID || discordApplicationId;
  const discordClientSecret = env.DISCORD_CLIENT_SECRET ?? "";
  const discordInviteUrl = env.DISCORD_INVITE_URL ||
    (discordClientId
      ? `https://discord.com/oauth2/authorize?client_id=${discordClientId}&permissions=564413213043734&integration_type=0&scope=bot+applications.commands`
      : "");
  if (options.requireBotSecrets && (!discordBotToken || !discordApplicationId)) {
    throw new Error("DISCORD_BOT_TOKEN and DISCORD_APPLICATION_ID are required to start the bot.");
  }

  const rawLevel = (env.LOG_LEVEL ?? "info").toLowerCase();
  const logLevel =
    rawLevel === "debug" || rawLevel === "info" || rawLevel === "warn" || rawLevel === "error"
      ? rawLevel
      : "info";

  const rawFanOut = (env.DATABASE_FANOUT_MODE ?? "logical_wal").toLowerCase();
  const databaseFanOutMode: DatabaseFanOutMode = rawFanOut === "app_async_fanout"
    ? "app_async_fanout"
    : "logical_wal";

  const primaryUrl = env.DATABASE_PRIMARY_URL ??
    env.DATABASE_URL ??
    "postgres://sentinel:sentinel_dev_password@localhost:5432/sentinel_bot";

  return {
    discordBotToken,
    discordApplicationId,
    discordClientId,
    discordClientSecret,
    discordPublicKey: env.DISCORD_PUBLIC_KEY || undefined,
    discordEnablePresenceIntent:
      (env.DISCORD_ENABLE_PRESENCE_INTENT ?? "true").toLowerCase() !== "false",
    discordInviteUrl,
    discordDevGuildId: env.DISCORD_DEV_GUILD_ID || undefined,
    botOwnerDiscordId: env.BOT_OWNER_DISCORD_ID || undefined,
    portalHost: env.PORTAL_HOST ?? "0.0.0.0",
    portalPort,
    portalBaseUrl,
    corsAllowedOrigins: (env.CORS_ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((s) => s.trim().replace(/\/+$/, ""))
      .filter(Boolean),
    oauthSybilPepper,
    newsWebhookSecret: env.NEWS_WEBHOOK_SECRET ?? oauthSybilPepper,
    xClientId: env.X_CLIENT_ID || undefined,
    xClientSecret: env.X_CLIENT_SECRET || undefined,
    xBearerToken: env.X_BEARER_TOKEN || undefined,
    xRefreshToken: env.X_REFRESH_TOKEN || undefined,
    metaClientId: env.META_CLIENT_ID || undefined,
    metaClientSecret: env.META_CLIENT_SECRET || undefined,
    metaAccessToken: env.META_ACCESS_TOKEN || undefined,
    instagramLoginConfigId: env.INSTAGRAM_LOGIN_CONFIG_ID || undefined,
    threadsClientId: env.THREADS_CLIENT_ID || undefined,
    threadsClientSecret: env.THREADS_CLIENT_SECRET || undefined,
    threadsAccessToken: env.THREADS_ACCESS_TOKEN || undefined,
    databaseUrl: primaryUrl,
    databasePrimaryRegion: env.DATABASE_PRIMARY_REGION ?? "region-primary",
    databaseReadReplicas: parseReadReplicaConfigs(env.DATABASE_READ_REPLICAS),
    databaseFanOutMode,
    databaseWriteFenceMs: Number(env.DATABASE_WRITE_FENCE_MS ?? "3000"),
    databaseCacheTtlMs: Number(env.DATABASE_CACHE_TTL_MS ?? "30000"),
    databaseProbeIntervalMs: Number(env.DATABASE_PROBE_INTERVAL_MS ?? "30000"),
    redisUrl: env.REDIS_URL ?? "redis://localhost:6379",
    logLevel,
    newsSchedulerIntervalMs: Number(env.NEWS_SCHEDULER_INTERVAL_MS ?? "30000"),
    rssPollIntervalMs: Number(env.RSS_POLL_INTERVAL_MS ?? "300000"),
    mediaMaxUploadBytes: Number(env.MEDIA_MAX_UPLOAD_BYTES ?? String(10 * 1024 * 1024)),
    deeplApiKey: env.DEEPL_API_KEY || undefined,
    libreTranslateUrl: env.LIBRETRANSLATE_URL || undefined,
  };
}
