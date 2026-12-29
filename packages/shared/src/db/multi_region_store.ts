import type { DatabaseFanOutMode, SentinelConfig } from "../config.ts";
import { generateOpaqueToken } from "../crypto.ts";
import type { Logger } from "../logger.ts";
import type { OAuthProviderId } from "../oauth/types.ts";
import type { RuntimeCoordBus } from "../redis/bus.ts";
import { PostgresStore } from "./postgres_store.ts";
import type {
  DistributedPollDeploymentRecord,
  DistributedPollRecord,
  DistributedPollStatus,
  DistributedPollWithResults,
  GuildConfig,
  ModerationAction,
  ModerationCaseRecord,
  NewsFeedRecord,
  ScheduledNewsRecord,
  SentinelStore,
  SybilCheckResult,
  TicketRecord,
} from "./types.ts";

export interface NodeProbeResult {
  healthy: boolean;
  rttMs: number;
}

export interface RegionDatabaseNode {
  region: string;
  role: "primary" | "replica";
  store: SentinelStore;
  closeFn?: () => Promise<void>;
  probeFn?: () => Promise<NodeProbeResult>;
}

interface ManagedNodeState {
  node: RegionDatabaseNode;
  healthy: boolean;
  ewmaRttMs: number;
}

export interface TopologyNodeSnapshot {
  region: string;
  role: "primary" | "replica";
  healthy: boolean;
  rttMs: number;
}

export interface TopologySnapshot {
  primaryRegion: string;
  nearestReadRegion: string;
  fanOutMode: DatabaseFanOutMode;
  nodes: TopologyNodeSnapshot[];
}

export interface MultiRegionStoreOptions {
  primary: RegionDatabaseNode;
  replicas?: RegionDatabaseNode[];
  bus?: RuntimeCoordBus;
  logger?: Logger;
  fanOutMode?: DatabaseFanOutMode;
  writeFenceMs?: number;
  cacheTtlMs?: number;
}

/**
 * Routeur PostgreSQL Multi-Région (Read-Heavy Nearest-Replica + Read-Your-Own-Writes + Fan-Out).
 *
 * - Toutes les écritures critiques convergent vers le Primary (ex: Supabase Primary `region-primary`).
 * - Toutes les lectures ciblent dynamiquement le nœud sain ayant la plus faible latence RTT
 *   (ex: PostgreSQL 17 privé `< 1 ms` sur le VPS Réplica `region-replica`, ou Primary pour EU/US).
 * - Une barrière temporelle `WriteFence` par entité garantit la cohérence *Read-Your-Own-Writes*
 *   malgré le délai physique (~180 ms) entre l'Primary et Réplica.
 * - Un cache L1 mémoire + invalidation Pub/Sub Fan-Out absorbe le trafic intense (ex: `getGuildConfig`).
 */
export class MultiRegionStore implements SentinelStore {
  readonly #instanceId = generateOpaqueToken(8);
  readonly #primaryState: ManagedNodeState;
  readonly #replicaStates: ManagedNodeState[];
  readonly #bus?: RuntimeCoordBus;
  readonly #logger?: Logger;
  readonly #fanOutMode: DatabaseFanOutMode;
  readonly #writeFenceMs: number;
  readonly #cacheTtlMs: number;

  readonly #writeFences = new Map<string, number>(); // scopeKey -> fenceUntilMs
  readonly #guildConfigCache = new Map<string, { value: GuildConfig; expiresAtMs: number }>();
  readonly #pendingFanOut = new Set<Promise<void>>();
  #probeTimer?: ReturnType<typeof setInterval>;

  constructor(options: MultiRegionStoreOptions) {
    this.#primaryState = {
      node: options.primary,
      healthy: true,
      ewmaRttMs: 50,
    };
    this.#replicaStates = (options.replicas ?? []).map((r) => ({
      node: r,
      healthy: true,
      ewmaRttMs: 10,
    }));
    this.#bus = options.bus;
    this.#logger = options.logger;
    this.#fanOutMode = options.fanOutMode ?? "logical_wal";
    this.#writeFenceMs = options.writeFenceMs ?? 3_000;
    this.#cacheTtlMs = options.cacheTtlMs ?? 30_000;
  }

  /**
   * Abonne ce routeur aux événements de Fan-Out (`store.cache_invalidate`) émis par les autres instances.
   */
  async initFanOutSubscriptions(): Promise<void> {
    if (!this.#bus) return;
    await this.#bus.subscribeEvents((event) => {
      if (event.type !== "store.cache_invalidate") return;
      if (event.originInstanceId === this.#instanceId) return;

      this.#applyInvalidateScope(event.scopeKey, event.fenceUntilMs);
    });
  }

  /**
   * Sonde en parallèle le Primary et tous les Réplicas afin de mesurer leur RTT réel et leur santé.
   */
  async refreshHealthAndLatency(): Promise<TopologySnapshot> {
    const allStates = [this.#primaryState, ...this.#replicaStates];
    await Promise.all(
      allStates.map(async (st) => {
        try {
          if (st.node.probeFn) {
            const res = await st.node.probeFn();
            st.healthy = res.healthy;
            if (res.healthy) {
              st.ewmaRttMs = st.ewmaRttMs === 50 || st.ewmaRttMs === 10
                ? res.rttMs
                : 0.7 * res.rttMs + 0.3 * st.ewmaRttMs;
            }
            return;
          }
          const t0 = performance.now();
          const ok = await st.node.store.ping();
          const rtt = Math.max(0.1, performance.now() - t0);
          st.healthy = ok;
          if (ok) {
            st.ewmaRttMs = 0.7 * rtt + 0.3 * st.ewmaRttMs;
          }
        } catch {
          st.healthy = false;
        }
      }),
    );

    return this.getTopologySnapshot();
  }

  startBackgroundProbing(intervalMs = 30_000): void {
    if (this.#probeTimer !== undefined) return;
    this.#probeTimer = setInterval(() => {
      this.refreshHealthAndLatency().catch((err) => {
        this.#logger?.warn("Multi-region DB health probe error", {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }, intervalMs);
  }

  getTopologySnapshot(): TopologySnapshot {
    const nearest = this.#selectOrderedReadCandidates()[0] ?? this.#primaryState;
    return {
      primaryRegion: this.#primaryState.node.region,
      nearestReadRegion: nearest.node.region,
      fanOutMode: this.#fanOutMode,
      nodes: [this.#primaryState, ...this.#replicaStates].map((s) => ({
        region: s.node.region,
        role: s.node.role,
        healthy: s.healthy,
        rttMs: Number(s.ewmaRttMs.toFixed(2)),
      })),
    };
  }

  async flushPendingFanOut(): Promise<void> {
    if (this.#pendingFanOut.size === 0) return;
    await Promise.allSettled(Array.from(this.#pendingFanOut));
  }

  async close(): Promise<void> {
    if (this.#probeTimer !== undefined) {
      clearInterval(this.#probeTimer);
      this.#probeTimer = undefined;
    }
    await this.flushPendingFanOut();
    await Promise.allSettled(
      [this.#primaryState, ...this.#replicaStates].map((s) =>
        s.node.closeFn ? s.node.closeFn() : Promise.resolve()
      ),
    );
  }

  async ping(): Promise<boolean> {
    const primaryOk = await this.#primaryState.node.store.ping();
    return primaryOk;
  }

  // ===========================================================================
  // Helpers internes : Routage Read-Heavy, Write-Fence & Fan-Out
  // ===========================================================================
  #selectOrderedReadCandidates(): ManagedNodeState[] {
    const healthyNodes = [this.#primaryState, ...this.#replicaStates]
      .filter((s) => s.healthy)
      .sort((a, b) => a.ewmaRttMs - b.ewmaRttMs);
    return healthyNodes.length > 0 ? healthyNodes : [this.#primaryState];
  }

  #isWriteFenced(scopeKey: string): boolean {
    const until = this.#writeFences.get(scopeKey);
    if (!until) return false;
    if (Date.now() >= until) {
      this.#writeFences.delete(scopeKey);
      return false;
    }
    return true;
  }

  #applyInvalidateScope(scopeKey: string, fenceUntilMs: number): void {
    const now = Date.now();
    if (fenceUntilMs > now) {
      if (this.#writeFences.size >= 1000) {
        for (const [k, until] of this.#writeFences.entries()) {
          if (until <= now) this.#writeFences.delete(k);
        }
        if (this.#writeFences.size >= 1000) {
          const oldest = this.#writeFences.keys().next().value;
          if (oldest !== undefined) this.#writeFences.delete(oldest);
        }
      }
      this.#writeFences.set(scopeKey, fenceUntilMs);
    }
    if (scopeKey.startsWith("guild:")) {
      const guildId = scopeKey.slice("guild:".length);
      this.#guildConfigCache.delete(guildId);
    }
  }

  async #recordWriteAndFanOut(
    scopeKey: string,
    replicaMirrorOp?: (replicaStore: SentinelStore) => Promise<unknown>,
  ): Promise<void> {
    const fenceUntilMs = Date.now() + this.#writeFenceMs;
    this.#applyInvalidateScope(scopeKey, fenceUntilMs);

    if (
      this.#fanOutMode === "app_async_fanout" && replicaMirrorOp && this.#replicaStates.length > 0
    ) {
      const fanOutPromise = Promise.all(
        this.#replicaStates.map(async (rep) => {
          try {
            await replicaMirrorOp(rep.node.store);
          } catch (err) {
            this.#logger?.warn("Async write fan-out to replica failed", {
              region: rep.node.region,
              scopeKey,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }),
      ).then(() => {});

      this.#pendingFanOut.add(fanOutPromise);
      fanOutPromise.finally(() => this.#pendingFanOut.delete(fanOutPromise));
    }

    if (this.#bus) {
      await this.#bus.publishEvent({
        type: "store.cache_invalidate",
        scopeKey,
        fenceUntilMs,
        originInstanceId: this.#instanceId,
      });
    }
  }

  async #executeRead<T>(
    scopeKeys: string[],
    op: (store: SentinelStore) => Promise<T>,
  ): Promise<T> {
    const fenced = scopeKeys.some((k) => this.#isWriteFenced(k));
    if (fenced) {
      return await op(this.#primaryState.node.store);
    }

    const candidates = this.#selectOrderedReadCandidates();
    let lastError: unknown;

    for (const candidate of candidates) {
      try {
        return await op(candidate.node.store);
      } catch (err) {
        lastError = err;
        candidate.healthy = false;
        this.#logger?.warn("Read node failed; failing over to next nearest database", {
          failedRegion: candidate.node.region,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // Dernier recours : tenter le Primary même s'il avait été marqué dégradé
    if (!candidates.includes(this.#primaryState)) {
      return await op(this.#primaryState.node.store);
    }
    throw lastError instanceof Error ? lastError : new Error("All database nodes failed");
  }

  // ===========================================================================
  // Implémentation SentinelStore
  // ===========================================================================
  async hasGuildConfig(guildId: string): Promise<boolean> {
    return await this.#executeRead(["guild:" + guildId], (s) => s.hasGuildConfig(guildId));
  }

  async getGuildConfig(guildId: string): Promise<GuildConfig> {
    if (this.#cacheTtlMs > 0) {
      const cached = this.#guildConfigCache.get(guildId);
      if (cached && Date.now() < cached.expiresAtMs) {
        return { ...cached.value };
      }
    }

    const fetched = await this.#executeRead(["guild:" + guildId], (s) => s.getGuildConfig(guildId));

    if (this.#cacheTtlMs > 0) {
      const now = Date.now();
      if (this.#guildConfigCache.size >= 500) {
        for (const [k, entry] of this.#guildConfigCache.entries()) {
          if (entry.expiresAtMs <= now) this.#guildConfigCache.delete(k);
        }
        if (this.#guildConfigCache.size >= 500) {
          const oldest = this.#guildConfigCache.keys().next().value;
          if (oldest !== undefined) this.#guildConfigCache.delete(oldest);
        }
      }
      this.#guildConfigCache.set(guildId, {
        value: { ...fetched },
        expiresAtMs: now + this.#cacheTtlMs,
      });
    }
    return fetched;
  }

  async upsertGuildConfig(
    guildId: string,
    patch: Partial<Omit<GuildConfig, "guildId">>,
  ): Promise<GuildConfig> {
    const updated = await this.#primaryState.node.store.upsertGuildConfig(guildId, patch);
    await this.#recordWriteAndFanOut(
      `guild:${guildId}`,
      (rep) => rep.upsertGuildConfig(guildId, updated),
    );
    if (this.#cacheTtlMs > 0) {
      this.#guildConfigCache.set(guildId, {
        value: { ...updated },
        expiresAtMs: Date.now() + this.#cacheTtlMs,
      });
    }
    return updated;
  }

  async purgeGuildData(guildId: string): Promise<void> {
    await this.#primaryState.node.store.purgeGuildData(guildId);
    this.#guildConfigCache.delete(guildId);
    this.#writeFences.delete(`guild:${guildId}`);
    await this.#recordWriteAndFanOut(`guild:${guildId}`, (rep) => rep.purgeGuildData(guildId));
  }

  async recordOAuthIdentity(params: {
    guildId: string;
    discordUserId: string;
    provider: OAuthProviderId;
    accountHash: string;
  }): Promise<SybilCheckResult> {
    // Contrainte critique d'unicité globale : toujours exécutée sur le Primary
    const res = await this.#primaryState.node.store.recordOAuthIdentity(params);
    if (res.ok) {
      await this.#recordWriteAndFanOut(
        `oauth:${params.guildId}:${params.provider}:${params.accountHash}`,
        (rep) => rep.recordOAuthIdentity(params),
      );
    }
    return res;
  }

  async listLinkedOAuthProviders(
    guildId: string,
    discordUserId: string,
  ): Promise<OAuthProviderId[]> {
    return await this.#executeRead(
      [`oauth_linked:${guildId}:${discordUserId}`],
      (s) => s.listLinkedOAuthProviders(guildId, discordUserId),
    );
  }

  async countOpenTicketsByAuthor(guildId: string, authorId: string): Promise<number> {
    return await this.#executeRead(
      [`tickets_author:${guildId}:${authorId}`],
      (s) => s.countOpenTicketsByAuthor(guildId, authorId),
    );
  }

  async countOpenTicketsByGuild(guildId: string): Promise<number> {
    return await this.#executeRead(
      [`tickets_guild:${guildId}`],
      (s) => s.countOpenTicketsByGuild(guildId),
    );
  }

  async listGuildTickets(guildId: string, limit = 100): Promise<TicketRecord[]> {
    return await this.#executeRead(
      [`tickets_guild:${guildId}`],
      (s) => s.listGuildTickets(guildId, limit),
    );
  }

  async resetGuildTicketCounter(
    guildId: string,
  ): Promise<{ ok: boolean; openCount: number; deletedThreadIds: string[] }> {
    const res = await this.#primaryState.node.store.resetGuildTicketCounter(guildId);
    if (res.ok) {
      await this.#recordWriteAndFanOut(
        `guild_config:${guildId}`,
        (rep) => rep.resetGuildTicketCounter(guildId),
      );
      this.#writeFences.set(`tickets_guild:${guildId}`, Date.now() + this.#writeFenceMs);
    }
    return res;
  }

  async createTicket(params: {
    guildId: string;
    threadId: string;
    parentChannelId: string;
    authorId: string;
    authorName?: string;
    threadName?: string;
    category: string;
    subject: string;
    attachmentCount?: number;
  }): Promise<TicketRecord> {
    const created = await this.#primaryState.node.store.createTicket(params);
    await this.#recordWriteAndFanOut(
      `tickets_author:${params.guildId}:${params.authorId}`,
      (rep) => rep.createTicket(params),
    );
    this.#writeFences.set(`ticket:${params.threadId}`, Date.now() + this.#writeFenceMs);
    return created;
  }

  async getTicketByThreadId(threadId: string): Promise<TicketRecord | undefined> {
    return await this.#executeRead([`ticket:${threadId}`], (s) => s.getTicketByThreadId(threadId));
  }

  async claimTicket(
    threadId: string,
    staffUserId: string,
    staffUsername?: string,
  ): Promise<TicketRecord | undefined> {
    const updated = await this.#primaryState.node.store.claimTicket(
      threadId,
      staffUserId,
      staffUsername,
    );
    if (updated) {
      await this.#recordWriteAndFanOut(
        `ticket:${threadId}`,
        (rep) => rep.claimTicket(threadId, staffUserId, staffUsername),
      );
    }
    return updated;
  }

  async closeTicket(
    threadId: string,
    closedByUserId: string,
    closeReason?: string,
    closedByName?: string,
  ): Promise<TicketRecord | undefined> {
    const closed = await this.#primaryState.node.store.closeTicket(
      threadId,
      closedByUserId,
      closeReason,
      closedByName,
    );
    if (closed) {
      await this.#recordWriteAndFanOut(
        `ticket:${threadId}`,
        (rep) => rep.closeTicket(threadId, closedByUserId, closeReason, closedByName),
      );
      this.#writeFences.set(
        `tickets_author:${closed.guildId}:${closed.authorId}`,
        Date.now() + this.#writeFenceMs,
      );
      this.#writeFences.set(
        `tickets_guild:${closed.guildId}`,
        Date.now() + this.#writeFenceMs,
      );
    }
    return closed;
  }

  async reopenTicket(threadId: string): Promise<TicketRecord | undefined> {
    const reopened = await this.#primaryState.node.store.reopenTicket(threadId);
    if (reopened) {
      await this.#recordWriteAndFanOut(
        `ticket:${threadId}`,
        (rep) => rep.reopenTicket(threadId),
      );
      this.#writeFences.set(
        `tickets_author:${reopened.guildId}:${reopened.authorId}`,
        Date.now() + this.#writeFenceMs,
      );
      this.#writeFences.set(
        `tickets_guild:${reopened.guildId}`,
        Date.now() + this.#writeFenceMs,
      );
    }
    return reopened;
  }

  async createModerationCase(params: {
    guildId: string;
    targetUserId: string;
    targetUsername: string;
    moderatorId: string;
    moderatorUsername: string;
    action: ModerationAction;
    reason: string;
    durationSeconds?: number;
  }): Promise<ModerationCaseRecord> {
    const created = await this.#primaryState.node.store.createModerationCase(params);
    await this.#recordWriteAndFanOut(
      `mod:${params.guildId}`,
      (rep) => rep.createModerationCase(params),
    );
    return created;
  }

  async listModerationCases(
    guildId: string,
    options?: { targetUserId?: string; action?: ModerationAction; limit?: number },
  ): Promise<ModerationCaseRecord[]> {
    return await this.#executeRead(
      [`mod:${guildId}`],
      (s) => s.listModerationCases(guildId, options),
    );
  }

  async countActiveWarnings(guildId: string, targetUserId: string): Promise<number> {
    return await this.#executeRead(
      [`mod:${guildId}`],
      (s) => s.countActiveWarnings(guildId, targetUserId),
    );
  }

  async revokeModerationCase(guildId: string, caseId: number): Promise<boolean> {
    const ok = await this.#primaryState.node.store.revokeModerationCase(guildId, caseId);
    if (ok) {
      await this.#recordWriteAndFanOut(
        `mod:${guildId}`,
        (rep) => rep.revokeModerationCase(guildId, caseId),
      );
    }
    return ok;
  }

  async createNewsFeed(params: {
    guildId: string;
    channelId: string;
    name: string;
    sourceType: "rss" | "webhook";
    feedUrl?: string;
    webhookSourceKey?: string;
    rolePingId?: string;
  }): Promise<NewsFeedRecord> {
    const feed = await this.#primaryState.node.store.createNewsFeed(params);
    await this.#recordWriteAndFanOut("news_feeds", (rep) => rep.createNewsFeed(params));
    return feed;
  }

  async listNewsFeeds(guildId?: string): Promise<NewsFeedRecord[]> {
    return await this.#executeRead(["news_feeds"], (s) => s.listNewsFeeds(guildId));
  }

  async getNewsFeedByWebhookKey(webhookSourceKey: string): Promise<NewsFeedRecord | undefined> {
    return await this.#executeRead(
      ["news_feeds"],
      (s) => s.getNewsFeedByWebhookKey(webhookSourceKey),
    );
  }

  async deleteNewsFeed(guildId: string, feedId: number): Promise<boolean> {
    const deleted = await this.#primaryState.node.store.deleteNewsFeed(guildId, feedId);
    if (deleted) {
      await this.#recordWriteAndFanOut("news_feeds", (rep) => rep.deleteNewsFeed(guildId, feedId));
    }
    return deleted;
  }

  async updateNewsFeedHttpCache(
    feedId: number,
    cache: { etag?: string; lastModified?: string },
  ): Promise<void> {
    await this.#primaryState.node.store.updateNewsFeedHttpCache(feedId, cache);
    await this.#recordWriteAndFanOut(
      "news_feeds",
      (rep) => rep.updateNewsFeedHttpCache(feedId, cache),
    );
  }

  async markNewsItemSeen(feedId: number, itemHash: string): Promise<boolean> {
    // La déduplication atomique d'articles RSS doit être arbitrée par le Primary
    const isNew = await this.#primaryState.node.store.markNewsItemSeen(feedId, itemHash);
    if (isNew && this.#fanOutMode === "app_async_fanout") {
      await this.#recordWriteAndFanOut(
        `feed_item:${feedId}`,
        (rep) => rep.markNewsItemSeen(feedId, itemHash),
      );
    }
    return isNew;
  }

  async scheduleNews(params: {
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
    return await this.#primaryState.node.store.scheduleNews(params);
  }

  async claimDueScheduledNews(nowIso: string): Promise<ScheduledNewsRecord[]> {
    return await this.#primaryState.node.store.claimDueScheduledNews(nowIso);
  }

  async markScheduledNewsStatus(id: number, status: "published" | "failed"): Promise<void> {
    await this.#primaryState.node.store.markScheduledNewsStatus(id, status);
  }

  async createPoll(params: {
    id: string;
    slug: string;
    title: string;
    description: string;
    options: string[];
    createdByUserId: string;
    createdByUsername: string;
    isPublic: boolean;
    status: DistributedPollStatus;
    scope?: "local" | "distributed";
    sourceGuildId?: string;
    targetLocale?: "all" | "fr" | "en" | "es" | "de";
    durationSeconds?: number;
    publishAtIso?: string;
    endsAtIso?: string;
  }): Promise<DistributedPollRecord> {
    const poll = await this.#primaryState.node.store.createPoll(params);
    await this.#recordWriteAndFanOut("polls", (rep) => rep.createPoll(params));
    return poll;
  }

  async getPollById(pollId: string): Promise<DistributedPollRecord | undefined> {
    return await this.#executeRead(["polls"], (s) => s.getPollById(pollId));
  }

  async getPollBySlug(slug: string): Promise<DistributedPollRecord | undefined> {
    return await this.#executeRead(["polls"], (s) => s.getPollBySlug(slug));
  }

  async listPolls(options?: {
    publicOnly?: boolean;
    status?: DistributedPollStatus;
    scope?: "local" | "distributed";
    sourceGuildId?: string;
    dueToPublishBeforeIso?: string;
    dueToCloseBeforeIso?: string;
  }): Promise<DistributedPollWithResults[]> {
    return await this.#executeRead(["polls"], (s) => s.listPolls(options));
  }

  async updatePollStatus(
    pollId: string,
    status: DistributedPollStatus,
    patch?: { endsAtIso?: string; publishAtIso?: string },
  ): Promise<DistributedPollRecord | undefined> {
    const updated = await this.#primaryState.node.store.updatePollStatus(pollId, status, patch);
    if (updated) {
      await this.#recordWriteAndFanOut(
        "polls",
        (rep) => rep.updatePollStatus(pollId, status, patch),
      );
    }
    return updated;
  }

  async recordPollDeployment(params: {
    pollId: string;
    guildId: string;
    channelId: string;
    messageId: string;
  }): Promise<DistributedPollDeploymentRecord> {
    const dep = await this.#primaryState.node.store.recordPollDeployment(params);
    await this.#recordWriteAndFanOut("polls", (rep) => rep.recordPollDeployment(params));
    return dep;
  }

  async listPollDeployments(pollId: string): Promise<DistributedPollDeploymentRecord[]> {
    return await this.#executeRead(["polls"], (s) => s.listPollDeployments(pollId));
  }

  async castPollVote(params: {
    pollId: string;
    discordUserId: string;
    optionIndex: number;
    sourceGuildId?: string;
    voterGender?: string;
    voterAgeBucket?: string;
    voterNationality?: string;
  }): Promise<{ counts: number[]; totalVotes: number }> {
    const res = await this.#primaryState.node.store.castPollVote(params);
    await this.#recordWriteAndFanOut("polls", (rep) => rep.castPollVote(params));
    return res;
  }

  async getPollVoteCounts(pollId: string): Promise<{ counts: number[]; totalVotes: number }> {
    return await this.#executeRead(["polls"], (s) => s.getPollVoteCounts(pollId));
  }

  async getPollDemographicStats(pollId: string) {
    return await this.#executeRead(["polls"], (s) => s.getPollDemographicStats(pollId));
  }

  async castPollDistributionVote(params: {
    pollId: string;
    guildId: string;
    discordUserId: string;
    accept: boolean;
  }): Promise<{ yes: number; no: number }> {
    const res = await this.#primaryState.node.store.castPollDistributionVote(params);
    await this.#recordWriteAndFanOut("polls", (rep) => rep.castPollDistributionVote(params));
    return res;
  }

  async getPollDistributionVoteCounts(
    pollId: string,
    guildId: string,
  ): Promise<{ yes: number; no: number }> {
    return await this.#executeRead(
      ["polls"],
      (s) => s.getPollDistributionVoteCounts(pollId, guildId),
    );
  }

  async upsertVoterDemographicProfile(params: {
    voterHash: string;
    gender: "male" | "female" | "non_binary" | "other";
    birthDateIso: string;
    nationality: string;
  }) {
    const res = await this.#primaryState.node.store.upsertVoterDemographicProfile(params);
    await this.#recordWriteAndFanOut(
      `voter:${params.voterHash}`,
      (rep) => rep.upsertVoterDemographicProfile(params),
    );
    return res;
  }

  async getVoterDemographicProfile(voterHash: string) {
    return await this.#executeRead(
      [`voter:${voterHash}`],
      (s) => s.getVoterDemographicProfile(voterHash),
    );
  }

  async deleteVoterDemographicProfile(voterHash: string): Promise<boolean> {
    const ok = await this.#primaryState.node.store.deleteVoterDemographicProfile(voterHash);
    if (ok) {
      await this.#recordWriteAndFanOut(
        `voter:${voterHash}`,
        (rep) => rep.deleteVoterDemographicProfile(voterHash),
      );
    }
    return ok;
  }

  async listOptedInPollGuilds(
    targetLocale?: "all" | "fr" | "en" | "es" | "de",
  ): Promise<Array<{ guildId: string; channelId: string }>> {
    return await this.#executeRead(["polls"], (s) => s.listOptedInPollGuilds(targetLocale));
  }
}

/**
 * Fabrique de production instanciant le Primary (ex: Supabase Primary) + les Réplicas régionaux
 * (ex: PostgreSQL 17 privé sur VPS Réplica) et lançant les sondes RTT automatiques.
 */
export async function createProductionMultiRegionStore(params: {
  config: SentinelConfig;
  bus: RuntimeCoordBus;
  logger: Logger;
}): Promise<MultiRegionStore> {
  const { config, bus, logger } = params;

  const primaryPg = new PostgresStore(config.databaseUrl);
  await primaryPg.migrate();

  const replicaNodes: RegionDatabaseNode[] = [];
  for (const repCfg of config.databaseReadReplicas) {
    const repPg = new PostgresStore(repCfg.url);
    try {
      await repPg.migrate();
    } catch (err) {
      logger.warn("Replica migration check skipped or replica read-only", {
        region: repCfg.region,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    replicaNodes.push({
      region: repCfg.region,
      role: "replica",
      store: repPg,
      closeFn: () => repPg.close(),
    });
  }

  const router = new MultiRegionStore({
    primary: {
      region: config.databasePrimaryRegion,
      role: "primary",
      store: primaryPg,
      closeFn: () => primaryPg.close(),
    },
    replicas: replicaNodes,
    bus,
    logger,
    fanOutMode: config.databaseFanOutMode,
    writeFenceMs: config.databaseWriteFenceMs,
    cacheTtlMs: config.databaseCacheTtlMs,
  });

  await router.initFanOutSubscriptions();
  const snapshot = await router.refreshHealthAndLatency();
  router.startBackgroundProbing(config.databaseProbeIntervalMs);

  logger.info("Initialized Multi-Region PostgreSQL Router", {
    primaryRegion: snapshot.primaryRegion,
    nearestReadRegion: snapshot.nearestReadRegion,
    fanOutMode: snapshot.fanOutMode,
    nodes: snapshot.nodes,
  });

  return router;
}
