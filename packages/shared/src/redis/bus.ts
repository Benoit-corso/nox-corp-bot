import { Redis } from "ioredis";
import type { OAuthProviderId } from "../oauth/types.ts";

export interface VerificationTicketSession {
  guildId: string;
  discordUserId: string;
  allowedProviders: OAuthProviderId[];
}

export interface OAuthPkceSession {
  guildId: string;
  discordUserId: string;
  provider: OAuthProviderId;
  codeVerifier: string;
}

export interface CachedChannelWebhook {
  id: string;
  token: string;
}

export interface RepostAuthorRecord {
  authorId: string;
  channelId: string;
}

export type SentinelEvent =
  | {
    type: "oauth.verified";
    guildId: string;
    discordUserId: string;
    provider: OAuthProviderId;
    externalUsername?: string;
  }
  | {
    type: "oauth.sybil_detected";
    guildId: string;
    discordUserId: string;
    existingDiscordUserId: string;
    provider: OAuthProviderId;
  }
  | {
    type: "news.webhook_received";
    guildId: string;
    channelId: string;
    rolePingId?: string;
    sourceName: string;
    title: string;
    body: string;
    url?: string;
    imageUrl?: string;
  }
  | {
    type: "store.cache_invalidate";
    scopeKey: string;
    fenceUntilMs: number;
    originInstanceId: string;
  };

/**
 * Bus de coordination temps réel (sessions OAuth/PKCE éphémères, détection anti-raid, cache Webhooks et Pub/Sub).
 */
export interface RuntimeCoordBus {
  ping(): Promise<boolean>;
  saveVerificationSession(
    token: string,
    session: VerificationTicketSession,
    ttlSeconds?: number,
  ): Promise<void>;
  getVerificationSession(token: string): Promise<VerificationTicketSession | undefined>;
  deleteVerificationSession(token: string): Promise<void>;

  saveOAuthPkceState(
    state: string,
    session: OAuthPkceSession,
    ttlSeconds?: number,
  ): Promise<void>;
  consumeOAuthPkceState(state: string): Promise<OAuthPkceSession | undefined>;

  recordJoinAndCountWindow(
    guildId: string,
    discordUserId: string,
    windowSeconds: number,
    nowMs?: number,
  ): Promise<number>;

  getCachedWebhook(channelId: string): Promise<CachedChannelWebhook | undefined>;
  setCachedWebhook(channelId: string, webhook: CachedChannelWebhook): Promise<void>;
  invalidateCachedWebhook(channelId: string): Promise<void>;

  recordRepostOwner(messageId: string, record: RepostAuthorRecord): Promise<void>;
  getRepostOwner(messageId: string): Promise<RepostAuthorRecord | undefined>;

  publishEvent(event: SentinelEvent): Promise<void>;
  subscribeEvents(handler: (event: SentinelEvent) => Promise<void> | void): Promise<void>;
  close(): Promise<void>;
}

/**
 * Implémentation en mémoire de `RuntimeCoordBus` pour tests unitaires et d'intégration rapides.
 */
export class InMemoryCoordBus implements RuntimeCoordBus {
  readonly #verifySessions = new Map<string, { data: VerificationTicketSession; exp: number }>();
  readonly #pkceStates = new Map<string, { data: OAuthPkceSession; exp: number }>();
  readonly #raidJoins = new Map<string, Array<{ userId: string; ts: number }>>();
  readonly #webhooks = new Map<string, CachedChannelWebhook>();
  readonly #repostOwners = new Map<string, RepostAuthorRecord>();
  readonly #subscribers: Array<(event: SentinelEvent) => Promise<void> | void> = [];

  ping(): Promise<boolean> {
    return Promise.resolve(true);
  }

  saveVerificationSession(
    token: string,
    session: VerificationTicketSession,
    ttlSeconds = 600,
  ): Promise<void> {
    this.#verifySessions.set(token, {
      data: session,
      exp: Date.now() + ttlSeconds * 1000,
    });
    return Promise.resolve();
  }

  getVerificationSession(token: string): Promise<VerificationTicketSession | undefined> {
    const entry = this.#verifySessions.get(token);
    if (!entry) return Promise.resolve(undefined);
    if (Date.now() > entry.exp) {
      this.#verifySessions.delete(token);
      return Promise.resolve(undefined);
    }
    return Promise.resolve(entry.data);
  }

  deleteVerificationSession(token: string): Promise<void> {
    this.#verifySessions.delete(token);
    return Promise.resolve();
  }

  saveOAuthPkceState(
    state: string,
    session: OAuthPkceSession,
    ttlSeconds = 600,
  ): Promise<void> {
    this.#pkceStates.set(state, {
      data: session,
      exp: Date.now() + ttlSeconds * 1000,
    });
    return Promise.resolve();
  }

  consumeOAuthPkceState(state: string): Promise<OAuthPkceSession | undefined> {
    const entry = this.#pkceStates.get(state);
    this.#pkceStates.delete(state);
    if (!entry || Date.now() > entry.exp) return Promise.resolve(undefined);
    return Promise.resolve(entry.data);
  }

  recordJoinAndCountWindow(
    guildId: string,
    discordUserId: string,
    windowSeconds: number,
    nowMs = Date.now(),
  ): Promise<number> {
    const cutoff = nowMs - windowSeconds * 1000;
    const list = (this.#raidJoins.get(guildId) ?? []).filter((e) => e.ts >= cutoff);
    const filtered = list.filter((e) => e.userId !== discordUserId);
    filtered.push({ userId: discordUserId, ts: nowMs });
    this.#raidJoins.set(guildId, filtered);
    return Promise.resolve(filtered.length);
  }

  getCachedWebhook(channelId: string): Promise<CachedChannelWebhook | undefined> {
    return Promise.resolve(this.#webhooks.get(channelId));
  }

  setCachedWebhook(channelId: string, webhook: CachedChannelWebhook): Promise<void> {
    this.#webhooks.set(channelId, webhook);
    return Promise.resolve();
  }

  invalidateCachedWebhook(channelId: string): Promise<void> {
    this.#webhooks.delete(channelId);
    return Promise.resolve();
  }

  recordRepostOwner(messageId: string, record: RepostAuthorRecord): Promise<void> {
    this.#repostOwners.set(messageId, record);
    return Promise.resolve();
  }

  getRepostOwner(messageId: string): Promise<RepostAuthorRecord | undefined> {
    return Promise.resolve(this.#repostOwners.get(messageId));
  }

  async publishEvent(event: SentinelEvent): Promise<void> {
    for (const sub of this.#subscribers) {
      await sub(event);
    }
  }

  subscribeEvents(handler: (event: SentinelEvent) => Promise<void> | void): Promise<void> {
    this.#subscribers.push(handler);
    return Promise.resolve();
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}

const EVENTS_CHANNEL = "sentinel:events";

/**
 * Implémentation Redis 7 de production de `RuntimeCoordBus`.
 */
export class RedisCoordBus implements RuntimeCoordBus {
  readonly #cmd: Redis;
  #sub?: Redis;

  constructor(redisUrl: string) {
    this.#cmd = new Redis(redisUrl, { maxRetriesPerRequest: 3 });
  }

  async ping(): Promise<boolean> {
    try {
      const pong = await this.#cmd.ping();
      return pong === "PONG";
    } catch {
      return false;
    }
  }

  async saveVerificationSession(
    token: string,
    session: VerificationTicketSession,
    ttlSeconds = 600,
  ): Promise<void> {
    await this.#cmd.set(
      `sentinel:verify_token:${token}`,
      JSON.stringify(session),
      "EX",
      ttlSeconds,
    );
  }

  async getVerificationSession(token: string): Promise<VerificationTicketSession | undefined> {
    const raw = await this.#cmd.get(`sentinel:verify_token:${token}`);
    return raw ? (JSON.parse(raw) as VerificationTicketSession) : undefined;
  }

  async deleteVerificationSession(token: string): Promise<void> {
    await this.#cmd.del(`sentinel:verify_token:${token}`);
  }

  async saveOAuthPkceState(
    state: string,
    session: OAuthPkceSession,
    ttlSeconds = 600,
  ): Promise<void> {
    await this.#cmd.set(
      `sentinel:oauth_state:${state}`,
      JSON.stringify(session),
      "EX",
      ttlSeconds,
    );
  }

  async consumeOAuthPkceState(state: string): Promise<OAuthPkceSession | undefined> {
    const key = `sentinel:oauth_state:${state}`;
    const raw = await this.#cmd.getdel(key);
    return raw ? (JSON.parse(raw) as OAuthPkceSession) : undefined;
  }

  async recordJoinAndCountWindow(
    guildId: string,
    discordUserId: string,
    windowSeconds: number,
    nowMs = Date.now(),
  ): Promise<number> {
    const key = `sentinel:raid_joins:${guildId}`;
    const cutoff = nowMs - windowSeconds * 1000;
    const tx = this.#cmd.multi();
    tx.zremrangebyscore(key, "-inf", cutoff);
    tx.zadd(key, String(nowMs), discordUserId);
    tx.zcard(key);
    tx.expire(key, windowSeconds + 60);
    const res = await tx.exec();
    const countVal = res?.[2]?.[1];
    return Number(countVal ?? 1);
  }

  async getCachedWebhook(channelId: string): Promise<CachedChannelWebhook | undefined> {
    const raw = await this.#cmd.get(`sentinel:webhook_cache:${channelId}`);
    return raw ? (JSON.parse(raw) as CachedChannelWebhook) : undefined;
  }

  async setCachedWebhook(channelId: string, webhook: CachedChannelWebhook): Promise<void> {
    await this.#cmd.set(`sentinel:webhook_cache:${channelId}`, JSON.stringify(webhook), "EX", 3600);
  }

  async invalidateCachedWebhook(channelId: string): Promise<void> {
    await this.#cmd.del(`sentinel:webhook_cache:${channelId}`);
  }

  async recordRepostOwner(messageId: string, record: RepostAuthorRecord): Promise<void> {
    await this.#cmd.set(`sentinel:repost_owner:${messageId}`, JSON.stringify(record), "EX", 86400);
  }

  async getRepostOwner(messageId: string): Promise<RepostAuthorRecord | undefined> {
    const raw = await this.#cmd.get(`sentinel:repost_owner:${messageId}`);
    return raw ? (JSON.parse(raw) as RepostAuthorRecord) : undefined;
  }

  async publishEvent(event: SentinelEvent): Promise<void> {
    await this.#cmd.publish(EVENTS_CHANNEL, JSON.stringify(event));
  }

  async subscribeEvents(handler: (event: SentinelEvent) => Promise<void> | void): Promise<void> {
    if (!this.#sub) {
      this.#sub = this.#cmd.duplicate();
      await this.#sub.subscribe(EVENTS_CHANNEL);
    }
    this.#sub.on("message", (channel, message) => {
      if (channel !== EVENTS_CHANNEL) return;
      try {
        const parsed = JSON.parse(message) as SentinelEvent;
        Promise.resolve(handler(parsed)).catch((err) => {
          console.error("SentinelEvent subscriber error:", err);
        });
      } catch (err) {
        console.error("Invalid SentinelEvent payload:", err);
      }
    });
  }

  async close(): Promise<void> {
    if (this.#sub) {
      await this.#sub.quit().catch(() => {});
    }
    await this.#cmd.quit().catch(() => {});
  }
}
