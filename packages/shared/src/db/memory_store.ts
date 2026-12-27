import type { OAuthProviderId } from "../oauth/types.ts";
import {
  createDefaultGuildConfig,
  type GuildConfig,
  type NewsFeedRecord,
  type ScheduledNewsRecord,
  type SentinelStore,
  type SybilCheckResult,
  type TicketRecord,
} from "./types.ts";

/**
 * Implémentation en mémoire complète de `SentinelStore` (utilisée pour les tests TDD rapides et déterministes).
 */
export class InMemoryStore implements SentinelStore {
  readonly #configs = new Map<string, GuildConfig>();
  readonly #identities = new Map<string, string>(); // `${guildId}:${provider}:${accountHash}` -> discordUserId
  readonly #tickets = new Map<string, TicketRecord>(); // threadId -> TicketRecord
  readonly #feeds = new Map<number, NewsFeedRecord>();
  readonly #seenFeedItems = new Set<string>(); // `${feedId}:${itemHash}`
  readonly #scheduledNews = new Map<number, ScheduledNewsRecord>();
  #nextTicketId = 1;
  #nextFeedId = 1;
  #nextScheduledId = 1;

  ping(): Promise<boolean> {
    return Promise.resolve(true);
  }

  hasGuildConfig(guildId: string): Promise<boolean> {
    return Promise.resolve(this.#configs.has(guildId));
  }

  getGuildConfig(guildId: string): Promise<GuildConfig> {
    const existing = this.#configs.get(guildId);
    if (existing) return Promise.resolve({ ...existing });
    const created = createDefaultGuildConfig(guildId);
    this.#configs.set(guildId, created);
    return Promise.resolve({ ...created });
  }

  async upsertGuildConfig(
    guildId: string,
    patch: Partial<Omit<GuildConfig, "guildId">>,
  ): Promise<GuildConfig> {
    const current = await this.getGuildConfig(guildId);
    const updated: GuildConfig = {
      ...current,
      ...patch,
      guildId,
    };
    this.#configs.set(guildId, updated);
    return { ...updated };
  }

  purgeGuildData(guildId: string): Promise<void> {
    this.#configs.delete(guildId);

    for (const key of Array.from(this.#identities.keys())) {
      if (key.startsWith(`${guildId}:`)) {
        this.#identities.delete(key);
      }
    }

    for (const [threadId, ticket] of Array.from(this.#tickets.entries())) {
      if (ticket.guildId === guildId) {
        this.#tickets.delete(threadId);
      }
    }

    const removedFeedIds = new Set<number>();
    for (const [feedId, feed] of Array.from(this.#feeds.entries())) {
      if (feed.guildId === guildId) {
        removedFeedIds.add(feedId);
        this.#feeds.delete(feedId);
      }
    }
    if (removedFeedIds.size > 0) {
      for (const itemKey of Array.from(this.#seenFeedItems.values())) {
        const feedId = Number(itemKey.split(":")[0]);
        if (removedFeedIds.has(feedId)) {
          this.#seenFeedItems.delete(itemKey);
        }
      }
    }

    for (const [id, item] of Array.from(this.#scheduledNews.entries())) {
      if (item.guildId === guildId) {
        this.#scheduledNews.delete(id);
      }
    }

    return Promise.resolve();
  }

  recordOAuthIdentity(params: {
    guildId: string;
    discordUserId: string;
    provider: OAuthProviderId;
    accountHash: string;
  }): Promise<SybilCheckResult> {
    const key = `${params.guildId}:${params.provider}:${params.accountHash}`;
    const existingDiscordUser = this.#identities.get(key);
    if (existingDiscordUser && existingDiscordUser !== params.discordUserId) {
      return Promise.resolve({ ok: false, existingDiscordUserId: existingDiscordUser });
    }
    this.#identities.set(key, params.discordUserId);
    return Promise.resolve({ ok: true });
  }

  countOpenTicketsByAuthor(guildId: string, authorId: string): Promise<number> {
    let count = 0;
    for (const t of this.#tickets.values()) {
      if (t.guildId === guildId && t.authorId === authorId && t.status !== "closed") {
        count++;
      }
    }
    return Promise.resolve(count);
  }

  createTicket(params: {
    guildId: string;
    threadId: string;
    parentChannelId: string;
    authorId: string;
    category: string;
    subject: string;
  }): Promise<TicketRecord> {
    const record: TicketRecord = {
      id: this.#nextTicketId++,
      guildId: params.guildId,
      threadId: params.threadId,
      parentChannelId: params.parentChannelId,
      authorId: params.authorId,
      category: params.category,
      subject: params.subject,
      status: "open",
      createdAtIso: new Date().toISOString(),
    };
    this.#tickets.set(params.threadId, record);
    return Promise.resolve({ ...record });
  }

  getTicketByThreadId(threadId: string): Promise<TicketRecord | undefined> {
    const found = this.#tickets.get(threadId);
    return Promise.resolve(found ? { ...found } : undefined);
  }

  claimTicket(threadId: string, staffUserId: string): Promise<TicketRecord | undefined> {
    const found = this.#tickets.get(threadId);
    if (!found || found.status === "closed") return Promise.resolve(undefined);
    found.claimedBy = staffUserId;
    found.status = "claimed";
    return Promise.resolve({ ...found });
  }

  closeTicket(
    threadId: string,
    closedByUserId: string,
    closeReason?: string,
  ): Promise<TicketRecord | undefined> {
    const found = this.#tickets.get(threadId);
    if (!found) return Promise.resolve(undefined);
    found.status = "closed";
    found.closedBy = closedByUserId;
    found.closeReason = closeReason;
    found.closedAtIso = new Date().toISOString();
    return Promise.resolve({ ...found });
  }

  createNewsFeed(params: {
    guildId: string;
    channelId: string;
    name: string;
    sourceType: "rss" | "webhook";
    feedUrl?: string;
    webhookSourceKey?: string;
    rolePingId?: string;
  }): Promise<NewsFeedRecord> {
    const record: NewsFeedRecord = {
      id: this.#nextFeedId++,
      guildId: params.guildId,
      channelId: params.channelId,
      name: params.name,
      sourceType: params.sourceType,
      feedUrl: params.feedUrl,
      webhookSourceKey: params.webhookSourceKey,
      rolePingId: params.rolePingId,
      enabled: true,
    };
    this.#feeds.set(record.id, record);
    return Promise.resolve({ ...record });
  }

  listNewsFeeds(guildId?: string): Promise<NewsFeedRecord[]> {
    const all = Array.from(this.#feeds.values()).filter(
      (f) => f.enabled && (!guildId || f.guildId === guildId),
    );
    return Promise.resolve(all.map((f) => ({ ...f })));
  }

  getNewsFeedByWebhookKey(webhookSourceKey: string): Promise<NewsFeedRecord | undefined> {
    for (const f of this.#feeds.values()) {
      if (f.enabled && f.webhookSourceKey === webhookSourceKey) {
        return Promise.resolve({ ...f });
      }
    }
    return Promise.resolve(undefined);
  }

  deleteNewsFeed(guildId: string, feedId: number): Promise<boolean> {
    const found = this.#feeds.get(feedId);
    if (!found || found.guildId !== guildId) return Promise.resolve(false);
    this.#feeds.delete(feedId);
    return Promise.resolve(true);
  }

  updateNewsFeedHttpCache(
    feedId: number,
    cache: { etag?: string; lastModified?: string },
  ): Promise<void> {
    const found = this.#feeds.get(feedId);
    if (found) {
      found.etag = cache.etag ?? found.etag;
      found.lastModified = cache.lastModified ?? found.lastModified;
    }
    return Promise.resolve();
  }

  markNewsItemSeen(feedId: number, itemHash: string): Promise<boolean> {
    const key = `${feedId}:${itemHash}`;
    if (this.#seenFeedItems.has(key)) return Promise.resolve(false);
    this.#seenFeedItems.add(key);
    return Promise.resolve(true);
  }

  scheduleNews(params: {
    guildId: string;
    channelId: string;
    authorId: string;
    title: string;
    body: string;
    url?: string;
    imageUrl?: string;
    rolePingId?: string;
    publishAtIso: string;
  }): Promise<ScheduledNewsRecord> {
    const record: ScheduledNewsRecord = {
      id: this.#nextScheduledId++,
      guildId: params.guildId,
      channelId: params.channelId,
      authorId: params.authorId,
      title: params.title,
      body: params.body,
      url: params.url,
      imageUrl: params.imageUrl,
      rolePingId: params.rolePingId,
      publishAtIso: params.publishAtIso,
      status: "pending",
    };
    this.#scheduledNews.set(record.id, record);
    return Promise.resolve({ ...record });
  }

  claimDueScheduledNews(nowIso: string): Promise<ScheduledNewsRecord[]> {
    const nowTs = Date.parse(nowIso);
    const due: ScheduledNewsRecord[] = [];
    for (const item of this.#scheduledNews.values()) {
      if (item.status === "pending" && Date.parse(item.publishAtIso) <= nowTs) {
        due.push({ ...item });
      }
    }
    return Promise.resolve(due);
  }

  markScheduledNewsStatus(id: number, status: "published" | "failed"): Promise<void> {
    const found = this.#scheduledNews.get(id);
    if (found) found.status = status;
    return Promise.resolve();
  }
}
