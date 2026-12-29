import { Redis } from "ioredis";
import type { OAuthProviderId } from "../oauth/types.ts";
import type { SocialCardPayload } from "../social_embed/types.ts";

export type GuildPresenceStatus = "online" | "idle" | "dnd" | "offline";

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
  verifyToken?: string;
}

export interface CachedChannelWebhook {
  id: string;
  token: string;
}

export interface RepostAuthorRecord {
  authorId: string;
  channelId: string;
}

export interface XApiTokenState {
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
}

export interface DashboardGuildSummary {
  id: string;
  name: string;
  icon?: string | null;
  permissions: string;
  owner?: boolean;
}

export interface DashboardSession {
  userId: string;
  username: string;
  avatar?: string | null;
  csrfToken: string;
  guilds: DashboardGuildSummary[];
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
  }
  | {
    type: "poll.notify_distribution";
    pollId: string;
  }
  | {
    type: "poll.deploy";
    pollId: string;
  }
  | {
    type: "poll.updated";
    pollId: string;
  }
  | {
    type: "poll.closed";
    pollId: string;
  }
  | {
    type: "ticket.action";
    guildId: string;
    threadId: string;
    action: "claim" | "close" | "reopen";
    actorUserId: string;
    reason?: string;
  }
  | {
    type: "dashboard.sync";
    guildId: string;
    scope: "overview" | "tickets" | "moderation" | "config";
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

  saveDashboardSession(
    sessionId: string,
    session: DashboardSession,
    ttlSeconds?: number,
  ): Promise<void>;
  getDashboardSession(sessionId: string): Promise<DashboardSession | undefined>;
  deleteDashboardSession(sessionId: string): Promise<void>;
  saveDashboardOAuthState(state: string, redirectTo: string, ttlSeconds?: number): Promise<void>;
  consumeDashboardOAuthState(state: string): Promise<string | undefined>;

  recordSpamMessageAndCount(
    guildId: string,
    userId: string,
    windowSeconds: number,
    nowMs?: number,
  ): Promise<number>;

  recordRuleTriggerAndCount(
    guildId: string,
    userId: string,
    ruleKey: string,
    windowSeconds: number,
    nowMs?: number,
  ): Promise<number>;

  registerDynamicVoiceChannel(channelId: string, guildId: string, ownerId: string): Promise<void>;
  isDynamicVoiceChannel(channelId: string): Promise<boolean>;
  getDynamicVoiceOwner(channelId: string): Promise<string | undefined>;
  findDynamicVoiceChannelByOwner(guildId: string, ownerId: string): Promise<string | undefined>;
  findDynamicVoiceChannelByMember(guildId: string, userId: string): Promise<string | undefined>;
  isDynamicVoiceMember(channelId: string, userId: string): Promise<boolean>;
  transferDynamicVoiceOwner(
    channelId: string,
    guildId: string,
    newOwnerId: string,
  ): Promise<boolean>;
  trackDynamicVoiceJoin(channelId: string, userId: string): Promise<number>;
  trackDynamicVoiceLeave(channelId: string, userId: string): Promise<number>;
  unregisterDynamicVoiceChannel(channelId: string): Promise<void>;
  purgeGuildCache(guildId: string): Promise<void>;

  saveSocialMediaCard(
    id: string,
    card: SocialCardPayload,
    ttlSeconds?: number,
  ): Promise<void>;
  getSocialMediaCard(id: string): Promise<SocialCardPayload | undefined>;

  getXApiTokenState(): Promise<XApiTokenState | undefined>;
  saveXApiTokenState(state: XApiTokenState): Promise<void>;

  setGuildPresences(
    guildId: string,
    presences: Record<string, GuildPresenceStatus>,
  ): Promise<void>;
  updateGuildMemberPresence(
    guildId: string,
    userId: string,
    status: GuildPresenceStatus,
  ): Promise<void>;
  getGuildPresences(guildId: string): Promise<Record<string, GuildPresenceStatus>>;

  setGuildVoiceStates(guildId: string, voiceStates: Record<string, string>): Promise<void>;
  updateGuildVoiceState(guildId: string, userId: string, channelId?: string): Promise<void>;
  getGuildVoiceStates(guildId: string): Promise<Record<string, string>>;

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
  readonly #dashboardSessions = new Map<string, { data: DashboardSession; exp: number }>();
  readonly #dashboardStates = new Map<string, { redirectTo: string; exp: number }>();
  readonly #spamBuckets = new Map<string, number[]>();
  readonly #dynamicVoiceChannels = new Map<
    string,
    { guildId: string; ownerId: string; members: Set<string> }
  >();
  readonly #mediaCards = new Map<string, { data: SocialCardPayload; exp: number }>();
  #xApiTokenState?: XApiTokenState;
  readonly #guildPresences = new Map<string, Map<string, GuildPresenceStatus>>();
  readonly #guildVoiceStates = new Map<string, Map<string, string>>();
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

  saveDashboardSession(
    sessionId: string,
    session: DashboardSession,
    ttlSeconds = 86400,
  ): Promise<void> {
    this.#dashboardSessions.set(sessionId, {
      data: session,
      exp: Date.now() + ttlSeconds * 1000,
    });
    return Promise.resolve();
  }

  getDashboardSession(sessionId: string): Promise<DashboardSession | undefined> {
    const entry = this.#dashboardSessions.get(sessionId);
    if (!entry) return Promise.resolve(undefined);
    if (Date.now() > entry.exp) {
      this.#dashboardSessions.delete(sessionId);
      return Promise.resolve(undefined);
    }
    return Promise.resolve(entry.data);
  }

  deleteDashboardSession(sessionId: string): Promise<void> {
    this.#dashboardSessions.delete(sessionId);
    return Promise.resolve();
  }

  saveDashboardOAuthState(state: string, redirectTo: string, ttlSeconds = 600): Promise<void> {
    this.#dashboardStates.set(state, {
      redirectTo,
      exp: Date.now() + ttlSeconds * 1000,
    });
    return Promise.resolve();
  }

  consumeDashboardOAuthState(state: string): Promise<string | undefined> {
    const entry = this.#dashboardStates.get(state);
    this.#dashboardStates.delete(state);
    if (!entry || Date.now() > entry.exp) return Promise.resolve(undefined);
    return Promise.resolve(entry.redirectTo);
  }

  recordSpamMessageAndCount(
    guildId: string,
    userId: string,
    windowSeconds: number,
    nowMs = Date.now(),
  ): Promise<number> {
    const key = `${guildId}:${userId}`;
    const cutoff = nowMs - windowSeconds * 1000;
    const list = (this.#spamBuckets.get(key) ?? []).filter((ts) => ts >= cutoff);
    list.push(nowMs);
    this.#spamBuckets.set(key, list);
    return Promise.resolve(list.length);
  }

  recordRuleTriggerAndCount(
    guildId: string,
    userId: string,
    ruleKey: string,
    windowSeconds: number,
    nowMs = Date.now(),
  ): Promise<number> {
    const key = `${guildId}:${userId}:rule:${ruleKey}`;
    const cutoff = nowMs - windowSeconds * 1000;
    const list = (this.#spamBuckets.get(key) ?? []).filter((ts) => ts >= cutoff);
    list.push(nowMs);
    this.#spamBuckets.set(key, list);
    return Promise.resolve(list.length);
  }

  registerDynamicVoiceChannel(
    channelId: string,
    guildId: string,
    ownerId: string,
  ): Promise<void> {
    this.#dynamicVoiceChannels.set(channelId, { guildId, ownerId, members: new Set() });
    return Promise.resolve();
  }

  isDynamicVoiceChannel(channelId: string): Promise<boolean> {
    return Promise.resolve(this.#dynamicVoiceChannels.has(channelId));
  }

  getDynamicVoiceOwner(channelId: string): Promise<string | undefined> {
    return Promise.resolve(this.#dynamicVoiceChannels.get(channelId)?.ownerId);
  }

  findDynamicVoiceChannelByOwner(guildId: string, ownerId: string): Promise<string | undefined> {
    for (const [channelId, entry] of this.#dynamicVoiceChannels.entries()) {
      if (entry.guildId === guildId && entry.ownerId === ownerId) {
        return Promise.resolve(channelId);
      }
    }
    return Promise.resolve(undefined);
  }

  findDynamicVoiceChannelByMember(guildId: string, userId: string): Promise<string | undefined> {
    for (const [channelId, entry] of this.#dynamicVoiceChannels.entries()) {
      if (entry.guildId === guildId && entry.members.has(userId)) {
        return Promise.resolve(channelId);
      }
    }
    return Promise.resolve(undefined);
  }

  isDynamicVoiceMember(channelId: string, userId: string): Promise<boolean> {
    return Promise.resolve(Boolean(this.#dynamicVoiceChannels.get(channelId)?.members.has(userId)));
  }

  transferDynamicVoiceOwner(
    channelId: string,
    guildId: string,
    newOwnerId: string,
  ): Promise<boolean> {
    const entry = this.#dynamicVoiceChannels.get(channelId);
    if (!entry || entry.guildId !== guildId) return Promise.resolve(false);
    entry.ownerId = newOwnerId;
    return Promise.resolve(true);
  }

  trackDynamicVoiceJoin(channelId: string, userId: string): Promise<number> {
    const entry = this.#dynamicVoiceChannels.get(channelId);
    if (!entry) return Promise.resolve(0);
    entry.members.add(userId);
    return Promise.resolve(entry.members.size);
  }

  trackDynamicVoiceLeave(channelId: string, userId: string): Promise<number> {
    const entry = this.#dynamicVoiceChannels.get(channelId);
    if (!entry) return Promise.resolve(0);
    entry.members.delete(userId);
    return Promise.resolve(entry.members.size);
  }

  unregisterDynamicVoiceChannel(channelId: string): Promise<void> {
    this.#dynamicVoiceChannels.delete(channelId);
    return Promise.resolve();
  }

  purgeGuildCache(guildId: string): Promise<void> {
    this.#raidJoins.delete(guildId);
    for (const key of Array.from(this.#spamBuckets.keys())) {
      if (key.startsWith(`${guildId}:`)) {
        this.#spamBuckets.delete(key);
      }
    }
    for (const [tok, entry] of Array.from(this.#verifySessions.entries())) {
      if (entry.data.guildId === guildId) {
        this.#verifySessions.delete(tok);
      }
    }
    for (const [state, entry] of Array.from(this.#pkceStates.entries())) {
      if (entry.data.guildId === guildId) {
        this.#pkceStates.delete(state);
      }
    }
    for (const [channelId, entry] of Array.from(this.#dynamicVoiceChannels.entries())) {
      if (entry.guildId === guildId) {
        this.#dynamicVoiceChannels.delete(channelId);
      }
    }
    return Promise.resolve();
  }

  saveSocialMediaCard(
    id: string,
    card: SocialCardPayload,
    ttlSeconds = 86400,
  ): Promise<void> {
    this.#mediaCards.set(id, {
      data: card,
      exp: Date.now() + ttlSeconds * 1000,
    });
    return Promise.resolve();
  }

  getSocialMediaCard(id: string): Promise<SocialCardPayload | undefined> {
    const entry = this.#mediaCards.get(id);
    if (!entry) return Promise.resolve(undefined);
    if (Date.now() > entry.exp) {
      this.#mediaCards.delete(id);
      return Promise.resolve(undefined);
    }
    return Promise.resolve(entry.data);
  }

  getXApiTokenState(): Promise<XApiTokenState | undefined> {
    return Promise.resolve(this.#xApiTokenState ? { ...this.#xApiTokenState } : undefined);
  }

  saveXApiTokenState(state: XApiTokenState): Promise<void> {
    this.#xApiTokenState = { ...state };
    return Promise.resolve();
  }

  setGuildPresences(
    guildId: string,
    presences: Record<string, GuildPresenceStatus>,
  ): Promise<void> {
    const map = new Map<string, GuildPresenceStatus>();
    for (const [uid, status] of Object.entries(presences)) {
      map.set(uid, status);
    }
    this.#guildPresences.set(guildId, map);
    return Promise.resolve();
  }

  updateGuildMemberPresence(
    guildId: string,
    userId: string,
    status: GuildPresenceStatus,
  ): Promise<void> {
    let map = this.#guildPresences.get(guildId);
    if (!map) {
      map = new Map<string, GuildPresenceStatus>();
      this.#guildPresences.set(guildId, map);
    }
    if (status === "offline") {
      map.delete(userId);
    } else {
      map.set(userId, status);
    }
    return Promise.resolve();
  }

  getGuildPresences(guildId: string): Promise<Record<string, GuildPresenceStatus>> {
    const map = this.#guildPresences.get(guildId);
    if (!map) return Promise.resolve({});
    return Promise.resolve(Object.fromEntries(map.entries()));
  }

  setGuildVoiceStates(guildId: string, voiceStates: Record<string, string>): Promise<void> {
    const map = new Map<string, string>();
    for (const [uid, chId] of Object.entries(voiceStates)) {
      if (chId) map.set(uid, chId);
    }
    this.#guildVoiceStates.set(guildId, map);
    return Promise.resolve();
  }

  updateGuildVoiceState(guildId: string, userId: string, channelId?: string): Promise<void> {
    let map = this.#guildVoiceStates.get(guildId);
    if (!map) {
      map = new Map<string, string>();
      this.#guildVoiceStates.set(guildId, map);
    }
    if (!channelId) {
      map.delete(userId);
    } else {
      map.set(userId, channelId);
    }
    return Promise.resolve();
  }

  getGuildVoiceStates(guildId: string): Promise<Record<string, string>> {
    const map = this.#guildVoiceStates.get(guildId);
    if (!map) return Promise.resolve({});
    return Promise.resolve(Object.fromEntries(map.entries()));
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
    this.#cmd = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      retryStrategy: (times: number) => Math.min(times * 250, 5_000),
      reconnectOnError: () => true,
    });
    this.#cmd.on("error", (err: Error) => {
      console.error("Redis command client error:", err.message);
    });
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

  async saveDashboardSession(
    sessionId: string,
    session: DashboardSession,
    ttlSeconds = 86400,
  ): Promise<void> {
    await this.#cmd.set(
      `sentinel:dash_session:${sessionId}`,
      JSON.stringify(session),
      "EX",
      ttlSeconds,
    );
  }

  async getDashboardSession(sessionId: string): Promise<DashboardSession | undefined> {
    const raw = await this.#cmd.get(`sentinel:dash_session:${sessionId}`);
    return raw ? (JSON.parse(raw) as DashboardSession) : undefined;
  }

  async deleteDashboardSession(sessionId: string): Promise<void> {
    await this.#cmd.del(`sentinel:dash_session:${sessionId}`);
  }

  async saveDashboardOAuthState(
    state: string,
    redirectTo: string,
    ttlSeconds = 600,
  ): Promise<void> {
    await this.#cmd.set(`sentinel:dash_state:${state}`, redirectTo, "EX", ttlSeconds);
  }

  async consumeDashboardOAuthState(state: string): Promise<string | undefined> {
    const raw = await this.#cmd.getdel(`sentinel:dash_state:${state}`);
    return raw ?? undefined;
  }

  async recordSpamMessageAndCount(
    guildId: string,
    userId: string,
    windowSeconds: number,
    nowMs = Date.now(),
  ): Promise<number> {
    const key = `sentinel:spam:${guildId}:${userId}`;
    const cutoff = nowMs - windowSeconds * 1000;
    const member = `${nowMs}:${Math.random().toString(36).slice(2, 8)}`;
    const tx = this.#cmd.multi();
    tx.zremrangebyscore(key, "-inf", cutoff);
    tx.zadd(key, String(nowMs), member);
    tx.zcard(key);
    tx.expire(key, windowSeconds + 30);
    const res = await tx.exec();
    return Number(res?.[2]?.[1] ?? 1);
  }

  async recordRuleTriggerAndCount(
    guildId: string,
    userId: string,
    ruleKey: string,
    windowSeconds: number,
    nowMs = Date.now(),
  ): Promise<number> {
    const key = `sentinel:rule:${guildId}:${userId}:${ruleKey}`;
    const cutoff = nowMs - windowSeconds * 1000;
    const member = `${nowMs}:${Math.random().toString(36).slice(2, 8)}`;
    const tx = this.#cmd.multi();
    tx.zremrangebyscore(key, "-inf", cutoff);
    tx.zadd(key, String(nowMs), member);
    tx.zcard(key);
    tx.expire(key, windowSeconds + 30);
    const res = await tx.exec();
    return Number(res?.[2]?.[1] ?? 1);
  }

  async registerDynamicVoiceChannel(
    channelId: string,
    guildId: string,
    ownerId: string,
  ): Promise<void> {
    await this.#cmd.set(
      `sentinel:dyn_voice:${channelId}`,
      JSON.stringify({ guildId, ownerId }),
      "EX",
      86400,
    );
    await this.#cmd.set(`sentinel:dyn_voice_owner:${guildId}:${ownerId}`, channelId, "EX", 86400);
  }

  async isDynamicVoiceChannel(channelId: string): Promise<boolean> {
    const exists = await this.#cmd.exists(`sentinel:dyn_voice:${channelId}`);
    return exists === 1;
  }

  async getDynamicVoiceOwner(channelId: string): Promise<string | undefined> {
    const raw = await this.#cmd.get(`sentinel:dyn_voice:${channelId}`);
    if (!raw) return undefined;
    try {
      const parsed = JSON.parse(raw) as { ownerId?: string };
      return parsed.ownerId;
    } catch {
      return undefined;
    }
  }

  async findDynamicVoiceChannelByOwner(
    guildId: string,
    ownerId: string,
  ): Promise<string | undefined> {
    const channelId = await this.#cmd.get(`sentinel:dyn_voice_owner:${guildId}:${ownerId}`);
    if (!channelId) return undefined;
    const stillExists = await this.isDynamicVoiceChannel(channelId);
    return stillExists ? channelId : undefined;
  }

  async findDynamicVoiceChannelByMember(
    guildId: string,
    userId: string,
  ): Promise<string | undefined> {
    const channelId = await this.#cmd.get(`sentinel:dyn_voice_member_ch:${guildId}:${userId}`);
    if (!channelId) return undefined;
    const stillExists = await this.isDynamicVoiceChannel(channelId);
    return stillExists ? channelId : undefined;
  }

  async isDynamicVoiceMember(channelId: string, userId: string): Promise<boolean> {
    const res = await this.#cmd.sismember(`sentinel:dyn_voice_members:${channelId}`, userId);
    return res === 1;
  }

  async transferDynamicVoiceOwner(
    channelId: string,
    guildId: string,
    newOwnerId: string,
  ): Promise<boolean> {
    const raw = await this.#cmd.get(`sentinel:dyn_voice:${channelId}`);
    if (!raw) return false;
    try {
      const parsed = JSON.parse(raw) as { guildId?: string; ownerId?: string };
      if (parsed.ownerId && parsed.ownerId !== newOwnerId) {
        await this.#cmd.del(`sentinel:dyn_voice_owner:${guildId}:${parsed.ownerId}`);
      }
    } catch {
      // ignore
    }
    await this.#cmd.set(
      `sentinel:dyn_voice:${channelId}`,
      JSON.stringify({ guildId, ownerId: newOwnerId }),
      "EX",
      86400,
    );
    await this.#cmd.set(
      `sentinel:dyn_voice_owner:${guildId}:${newOwnerId}`,
      channelId,
      "EX",
      86400,
    );
    return true;
  }

  async trackDynamicVoiceJoin(channelId: string, userId: string): Promise<number> {
    const key = `sentinel:dyn_voice_members:${channelId}`;
    await this.#cmd.sadd(key, userId);
    await this.#cmd.expire(key, 86400);
    const raw = await this.#cmd.get(`sentinel:dyn_voice:${channelId}`);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { guildId?: string };
        if (parsed.guildId) {
          await this.#cmd.set(
            `sentinel:dyn_voice_member_ch:${parsed.guildId}:${userId}`,
            channelId,
            "EX",
            86400,
          );
        }
      } catch {
        // ignore
      }
    }
    return await this.#cmd.scard(key);
  }

  async trackDynamicVoiceLeave(channelId: string, userId: string): Promise<number> {
    const key = `sentinel:dyn_voice_members:${channelId}`;
    await this.#cmd.srem(key, userId);
    const raw = await this.#cmd.get(`sentinel:dyn_voice:${channelId}`);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { guildId?: string };
        if (parsed.guildId) {
          await this.#cmd.del(`sentinel:dyn_voice_member_ch:${parsed.guildId}:${userId}`);
        }
      } catch {
        // ignore
      }
    }
    return await this.#cmd.scard(key);
  }

  async unregisterDynamicVoiceChannel(channelId: string): Promise<void> {
    const raw = await this.#cmd.get(`sentinel:dyn_voice:${channelId}`);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { guildId?: string; ownerId?: string };
        if (parsed.guildId && parsed.ownerId) {
          await this.#cmd.del(`sentinel:dyn_voice_owner:${parsed.guildId}:${parsed.ownerId}`);
        }
      } catch {
        // ignore
      }
    }
    await this.#cmd.del(
      `sentinel:dyn_voice:${channelId}`,
      `sentinel:dyn_voice_members:${channelId}`,
    );
  }

  async purgeGuildCache(guildId: string): Promise<void> {
    const keysToDelete: string[] = [
      `sentinel:raid_joins:${guildId}`,
      `sentinel:presences:${guildId}`,
      `sentinel:voice_states:${guildId}`,
    ];

    let cursor = "0";
    do {
      const [next, batch] = await this.#cmd.scan(
        cursor,
        "MATCH",
        `sentinel:spam:${guildId}:*`,
        "COUNT",
        100,
      );
      cursor = next;
      keysToDelete.push(...batch);
    } while (cursor !== "0");

    cursor = "0";
    do {
      const [next, batch] = await this.#cmd.scan(
        cursor,
        "MATCH",
        "sentinel:dyn_voice:*",
        "COUNT",
        100,
      );
      cursor = next;
      for (const key of batch) {
        const raw = await this.#cmd.get(key);
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as { guildId?: string };
            if (parsed.guildId === guildId) {
              const chId = key.slice("sentinel:dyn_voice:".length);
              keysToDelete.push(key, `sentinel:dyn_voice_members:${chId}`);
            }
          } catch {
            // ignore malformed entry
          }
        }
      }
    } while (cursor !== "0");

    if (keysToDelete.length > 0) {
      await this.#cmd.del(...keysToDelete);
    }
  }

  async saveSocialMediaCard(
    id: string,
    card: SocialCardPayload,
    ttlSeconds = 86400,
  ): Promise<void> {
    await this.#cmd.set(
      `sentinel:media_card:${id}`,
      JSON.stringify(card),
      "EX",
      ttlSeconds,
    );
  }

  async getSocialMediaCard(id: string): Promise<SocialCardPayload | undefined> {
    const raw = await this.#cmd.get(`sentinel:media_card:${id}`);
    return raw ? (JSON.parse(raw) as SocialCardPayload) : undefined;
  }

  async getXApiTokenState(): Promise<XApiTokenState | undefined> {
    const raw = await this.#cmd.get("sentinel:x_api_token");
    return raw ? (JSON.parse(raw) as XApiTokenState) : undefined;
  }

  async saveXApiTokenState(state: XApiTokenState): Promise<void> {
    await this.#cmd.set("sentinel:x_api_token", JSON.stringify(state));
  }

  async setGuildPresences(
    guildId: string,
    presences: Record<string, GuildPresenceStatus>,
  ): Promise<void> {
    const key = `sentinel:presences:${guildId}`;
    await this.#cmd.del(key);
    const entries = Object.entries(presences).filter(([, s]) => s !== "offline");
    if (entries.length > 0) {
      const args: string[] = [];
      for (const [uid, status] of entries) {
        args.push(uid, status);
      }
      await this.#cmd.hset(key, ...args);
      await this.#cmd.expire(key, 86400);
    }
  }

  async updateGuildMemberPresence(
    guildId: string,
    userId: string,
    status: GuildPresenceStatus,
  ): Promise<void> {
    const key = `sentinel:presences:${guildId}`;
    if (status === "offline") {
      await this.#cmd.hdel(key, userId);
    } else {
      await this.#cmd.hset(key, userId, status);
      await this.#cmd.expire(key, 86400);
    }
  }

  async getGuildPresences(guildId: string): Promise<Record<string, GuildPresenceStatus>> {
    const raw = await this.#cmd.hgetall(`sentinel:presences:${guildId}`);
    const out: Record<string, GuildPresenceStatus> = {};
    for (const [uid, status] of Object.entries(raw)) {
      if (status === "online" || status === "idle" || status === "dnd" || status === "offline") {
        out[uid] = status;
      }
    }
    return out;
  }

  async setGuildVoiceStates(
    guildId: string,
    voiceStates: Record<string, string>,
  ): Promise<void> {
    const key = `sentinel:voice_states:${guildId}`;
    await this.#cmd.del(key);
    const entries = Object.entries(voiceStates).filter(([, ch]) => Boolean(ch));
    if (entries.length > 0) {
      const args: string[] = [];
      for (const [uid, ch] of entries) {
        args.push(uid, ch);
      }
      await this.#cmd.hset(key, ...args);
      await this.#cmd.expire(key, 86400);
    }
  }

  async updateGuildVoiceState(
    guildId: string,
    userId: string,
    channelId?: string,
  ): Promise<void> {
    const key = `sentinel:voice_states:${guildId}`;
    if (!channelId) {
      await this.#cmd.hdel(key, userId);
    } else {
      await this.#cmd.hset(key, userId, channelId);
      await this.#cmd.expire(key, 86400);
    }
  }

  async getGuildVoiceStates(guildId: string): Promise<Record<string, string>> {
    return await this.#cmd.hgetall(`sentinel:voice_states:${guildId}`);
  }

  async publishEvent(event: SentinelEvent): Promise<void> {
    await this.#cmd.publish(EVENTS_CHANNEL, JSON.stringify(event));
  }

  async subscribeEvents(handler: (event: SentinelEvent) => Promise<void> | void): Promise<void> {
    if (!this.#sub) {
      this.#sub = this.#cmd.duplicate({
        maxRetriesPerRequest: null,
        retryStrategy: (times: number) => Math.min(times * 250, 5_000),
      });
      this.#sub.on("error", (err: Error) => {
        console.error("Redis subscriber client error:", err.message);
      });
      this.#sub.on("ready", () => {
        void this.#sub?.subscribe(EVENTS_CHANNEL).catch(() => {});
      });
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
