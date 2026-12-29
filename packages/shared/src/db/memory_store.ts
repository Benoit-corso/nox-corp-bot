import {
  computeAgeBucket,
  createEmptyDemographicStats,
  type PollDemographicStats,
  type VoterDemographicProfile,
  type VoterGender,
} from "../demographics.ts";
import type { OAuthProviderId } from "../oauth/types.ts";
import {
  createDefaultGuildConfig,
  type DistributedPollDeploymentRecord,
  type DistributedPollRecord,
  type DistributedPollStatus,
  type DistributedPollWithResults,
  type GuildConfig,
  type GuildLocale,
  mergeGuildConfigPatch,
  type ModerationAction,
  type ModerationCaseRecord,
  type NewsFeedRecord,
  type PollScope,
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
  readonly #moderationCases = new Map<number, ModerationCaseRecord>();
  readonly #nextCaseByGuild = new Map<string, number>();
  readonly #feeds = new Map<number, NewsFeedRecord>();
  readonly #seenFeedItems = new Set<string>(); // `${feedId}:${itemHash}`
  readonly #scheduledNews = new Map<number, ScheduledNewsRecord>();
  readonly #polls = new Map<string, DistributedPollRecord>();
  readonly #pollDeployments = new Map<string, DistributedPollDeploymentRecord[]>();
  readonly #pollVotes = new Map<
    string,
    Map<
      string,
      {
        optionIndex: number;
        sourceGuildId?: string;
        voterGender?: string;
        voterAgeBucket?: string;
        voterNationality?: string;
      }
    >
  >();
  readonly #pollDistVotes = new Map<string, Map<string, boolean>>(); // `${pollId}:${guildId}` -> (userId -> accept)
  readonly #voterProfiles = new Map<string, VoterDemographicProfile>();
  #nextTicketId = 1;
  #nextModCaseId = 1;
  #nextFeedId = 1;
  #nextScheduledId = 1;
  #nextDeploymentId = 1;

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
    const updated = mergeGuildConfigPatch(current, patch);
    if (
      patch.automationRules === undefined &&
      (patch.antiSpamMaxMessages !== undefined ||
        patch.antiSpamWindowSeconds !== undefined ||
        patch.antiSpamAction !== undefined)
    ) {
      updated.automationRules = updated.automationRules.map((r) =>
        r.id === "spam_l1"
          ? {
            ...r,
            trigger: {
              ...r.trigger,
              threshold: updated.antiSpamMaxMessages,
              windowSeconds: updated.antiSpamWindowSeconds,
            },
            action: {
              ...r.action,
              type: updated.antiSpamAction === "timeout_5m" ? "timeout" : updated.antiSpamAction,
              value: updated.antiSpamAction === "timeout_5m" ? 300 : r.action.value,
            },
          }
          : r
      );
    }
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

    for (const [id, mc] of Array.from(this.#moderationCases.entries())) {
      if (mc.guildId === guildId) {
        this.#moderationCases.delete(id);
      }
    }
    this.#nextCaseByGuild.delete(guildId);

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

  listLinkedOAuthProviders(guildId: string, discordUserId: string): Promise<OAuthProviderId[]> {
    const providers = new Set<OAuthProviderId>();
    const prefix = `${guildId}:`;
    for (const [key, uid] of this.#identities.entries()) {
      if (uid !== discordUserId || !key.startsWith(prefix)) continue;
      const parts = key.slice(prefix.length).split(":");
      if (parts[0]) providers.add(parts[0] as OAuthProviderId);
    }
    return Promise.resolve(Array.from(providers));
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

  countOpenTicketsByGuild(guildId: string): Promise<number> {
    let count = 0;
    for (const t of this.#tickets.values()) {
      if (t.guildId === guildId && t.status !== "closed") {
        count++;
      }
    }
    return Promise.resolve(count);
  }

  listGuildTickets(guildId: string, limit = 100): Promise<TicketRecord[]> {
    const list = Array.from(this.#tickets.values())
      .filter((t) => t.guildId === guildId)
      .sort((a, b) => b.id - a.id)
      .slice(0, limit)
      .map((t) => ({ ...t }));
    return Promise.resolve(list);
  }

  async resetGuildTicketCounter(
    guildId: string,
  ): Promise<{ ok: boolean; openCount: number; deletedThreadIds: string[] }> {
    const openCount = await this.countOpenTicketsByGuild(guildId);
    if (openCount > 0) return { ok: false, openCount, deletedThreadIds: [] };
    const deletedThreadIds: string[] = [];
    for (const [threadId, t] of Array.from(this.#tickets.entries())) {
      if (t.guildId === guildId && t.status === "closed") {
        deletedThreadIds.push(threadId);
        this.#tickets.delete(threadId);
      }
    }
    const cfg = await this.getGuildConfig(guildId);
    this.#configs.set(guildId, { ...cfg, nextTicketNumber: 1 });
    return { ok: true, openCount: 0, deletedThreadIds };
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
    const cfg = await this.getGuildConfig(params.guildId);
    const ticketNumber = cfg.nextTicketNumber || 1;
    this.#configs.set(params.guildId, { ...cfg, nextTicketNumber: ticketNumber + 1 });

    const record: TicketRecord = {
      id: this.#nextTicketId++,
      ticketNumber,
      guildId: params.guildId,
      threadId: params.threadId,
      parentChannelId: params.parentChannelId,
      authorId: params.authorId,
      authorName: params.authorName,
      threadName: params.threadName,
      category: params.category,
      subject: params.subject,
      status: "open",
      attachmentCount: params.attachmentCount ?? 0,
      createdAtIso: new Date().toISOString(),
    };
    this.#tickets.set(params.threadId, record);
    return { ...record };
  }

  getTicketByThreadId(threadId: string): Promise<TicketRecord | undefined> {
    const found = this.#tickets.get(threadId);
    return Promise.resolve(found ? { ...found } : undefined);
  }

  claimTicket(
    threadId: string,
    staffUserId: string,
    staffUsername?: string,
  ): Promise<TicketRecord | undefined> {
    const found = this.#tickets.get(threadId);
    if (!found || found.status === "closed") return Promise.resolve(undefined);
    found.claimedBy = staffUserId;
    found.claimedByName = staffUsername ?? found.claimedByName;
    found.status = "claimed";
    return Promise.resolve({ ...found });
  }

  closeTicket(
    threadId: string,
    closedByUserId: string,
    closeReason?: string,
    closedByName?: string,
  ): Promise<TicketRecord | undefined> {
    const found = this.#tickets.get(threadId);
    if (!found) return Promise.resolve(undefined);
    found.status = "closed";
    found.closedBy = closedByUserId;
    found.closedByName = closedByName ?? found.closedByName;
    found.closeReason = closeReason;
    found.closedAtIso = new Date().toISOString();
    return Promise.resolve({ ...found });
  }

  reopenTicket(threadId: string): Promise<TicketRecord | undefined> {
    const found = this.#tickets.get(threadId);
    if (!found) return Promise.resolve(undefined);
    found.status = "open";
    found.closedBy = undefined;
    found.closedByName = undefined;
    found.closeReason = undefined;
    found.closedAtIso = undefined;
    return Promise.resolve({ ...found });
  }

  createModerationCase(params: {
    guildId: string;
    targetUserId: string;
    targetUsername: string;
    moderatorId: string;
    moderatorUsername: string;
    action: ModerationAction;
    reason: string;
    durationSeconds?: number;
  }): Promise<ModerationCaseRecord> {
    const caseNumber = this.#nextCaseByGuild.get(params.guildId) ?? 1;
    this.#nextCaseByGuild.set(params.guildId, caseNumber + 1);
    const record: ModerationCaseRecord = {
      id: this.#nextModCaseId++,
      guildId: params.guildId,
      caseNumber,
      targetUserId: params.targetUserId,
      targetUsername: params.targetUsername,
      moderatorId: params.moderatorId,
      moderatorUsername: params.moderatorUsername,
      action: params.action,
      reason: params.reason,
      durationSeconds: params.durationSeconds,
      active: true,
      createdAtIso: new Date().toISOString(),
    };
    this.#moderationCases.set(record.id, record);
    return Promise.resolve({ ...record });
  }

  listModerationCases(
    guildId: string,
    options?: { targetUserId?: string; action?: ModerationAction; limit?: number },
  ): Promise<ModerationCaseRecord[]> {
    const limit = Math.max(1, Math.min(200, options?.limit ?? 100));
    const list = Array.from(this.#moderationCases.values())
      .filter((c) =>
        c.guildId === guildId &&
        (!options?.targetUserId || c.targetUserId === options.targetUserId) &&
        (!options?.action || c.action === options.action)
      )
      .sort((a, b) => b.id - a.id)
      .slice(0, limit)
      .map((c) => ({ ...c }));
    return Promise.resolve(list);
  }

  countActiveWarnings(guildId: string, targetUserId: string): Promise<number> {
    let count = 0;
    for (const c of this.#moderationCases.values()) {
      if (
        c.guildId === guildId &&
        c.targetUserId === targetUserId &&
        c.action === "warn" &&
        c.active
      ) {
        count++;
      }
    }
    return Promise.resolve(count);
  }

  revokeModerationCase(guildId: string, caseId: number): Promise<boolean> {
    const found = this.#moderationCases.get(caseId);
    if (!found || found.guildId !== guildId) return Promise.resolve(false);
    found.active = false;
    return Promise.resolve(true);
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

  createPoll(params: {
    id: string;
    slug: string;
    title: string;
    description: string;
    options: string[];
    createdByUserId: string;
    createdByUsername: string;
    isPublic: boolean;
    status: DistributedPollStatus;
    scope?: PollScope;
    sourceGuildId?: string;
    targetLocale?: "all" | GuildLocale;
    durationSeconds?: number;
    publishAtIso?: string;
    endsAtIso?: string;
  }): Promise<DistributedPollRecord> {
    const record: DistributedPollRecord = {
      ...params,
      scope: params.scope ?? "distributed",
      targetLocale: params.targetLocale ?? "all",
      durationSeconds: params.durationSeconds ?? 86400,
      options: [...params.options],
      createdAtIso: new Date().toISOString(),
    };
    this.#polls.set(record.id, record);
    return Promise.resolve({ ...record, options: [...record.options] });
  }

  getPollById(pollId: string): Promise<DistributedPollRecord | undefined> {
    const p = this.#polls.get(pollId);
    return Promise.resolve(p ? { ...p, options: [...p.options] } : undefined);
  }

  getPollBySlug(slug: string): Promise<DistributedPollRecord | undefined> {
    for (const p of this.#polls.values()) {
      if (p.slug === slug) return Promise.resolve({ ...p, options: [...p.options] });
    }
    return Promise.resolve(undefined);
  }

  async listPolls(options?: {
    publicOnly?: boolean;
    status?: DistributedPollStatus;
    scope?: PollScope;
    sourceGuildId?: string;
    dueToPublishBeforeIso?: string;
    dueToCloseBeforeIso?: string;
  }): Promise<DistributedPollWithResults[]> {
    const result: DistributedPollWithResults[] = [];
    const sorted = Array.from(this.#polls.values()).sort((a, b) =>
      b.createdAtIso.localeCompare(a.createdAtIso)
    );
    for (const p of sorted) {
      if (options?.publicOnly && !p.isPublic) continue;
      if (options?.status && p.status !== options.status) continue;
      if (options?.scope && p.scope !== options.scope) continue;
      if (options?.sourceGuildId && p.sourceGuildId !== options.sourceGuildId) continue;
      if (options?.dueToPublishBeforeIso) {
        if (!p.publishAtIso || p.publishAtIso > options.dueToPublishBeforeIso) continue;
      }
      if (options?.dueToCloseBeforeIso) {
        if (!p.endsAtIso || p.endsAtIso > options.dueToCloseBeforeIso) continue;
      }
      const { counts, totalVotes } = await this.getPollVoteCounts(p.id);
      const demographics = await this.getPollDemographicStats(p.id);
      const deployments = this.#pollDeployments.get(p.id) ?? [];
      result.push({
        ...p,
        options: [...p.options],
        counts,
        totalVotes,
        guildCount: deployments.length,
        demographics,
      });
    }
    return result;
  }

  updatePollStatus(
    pollId: string,
    status: DistributedPollStatus,
    patch?: { endsAtIso?: string; publishAtIso?: string },
  ): Promise<DistributedPollRecord | undefined> {
    const p = this.#polls.get(pollId);
    if (!p) return Promise.resolve(undefined);
    p.status = status;
    if (patch?.endsAtIso !== undefined) p.endsAtIso = patch.endsAtIso;
    if (patch?.publishAtIso !== undefined) p.publishAtIso = patch.publishAtIso;
    return Promise.resolve({ ...p, options: [...p.options] });
  }

  recordPollDeployment(params: {
    pollId: string;
    guildId: string;
    channelId: string;
    messageId: string;
  }): Promise<DistributedPollDeploymentRecord> {
    const list = this.#pollDeployments.get(params.pollId) ?? [];
    const filtered = list.filter((d) => d.guildId !== params.guildId);
    const record: DistributedPollDeploymentRecord = {
      id: this.#nextDeploymentId++,
      pollId: params.pollId,
      guildId: params.guildId,
      channelId: params.channelId,
      messageId: params.messageId,
      deployedAtIso: new Date().toISOString(),
    };
    filtered.push(record);
    this.#pollDeployments.set(params.pollId, filtered);
    return Promise.resolve({ ...record });
  }

  listPollDeployments(pollId: string): Promise<DistributedPollDeploymentRecord[]> {
    return Promise.resolve([...(this.#pollDeployments.get(pollId) ?? [])]);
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
    let votes = this.#pollVotes.get(params.pollId);
    if (!votes) {
      votes = new Map();
      this.#pollVotes.set(params.pollId, votes);
    }
    votes.set(params.discordUserId, {
      optionIndex: params.optionIndex,
      sourceGuildId: params.sourceGuildId,
      voterGender: params.voterGender,
      voterAgeBucket: params.voterAgeBucket,
      voterNationality: params.voterNationality,
    });
    return await this.getPollVoteCounts(params.pollId);
  }

  getPollVoteCounts(pollId: string): Promise<{ counts: number[]; totalVotes: number }> {
    const poll = this.#polls.get(pollId);
    const len = poll?.options.length ?? 0;
    const counts = new Array<number>(len).fill(0);
    const votes = this.#pollVotes.get(pollId);
    let totalVotes = 0;
    if (votes) {
      for (const v of votes.values()) {
        if (v.optionIndex >= 0 && v.optionIndex < len) {
          counts[v.optionIndex]++;
          totalVotes++;
        }
      }
    }
    return Promise.resolve({ counts, totalVotes });
  }

  getPollDemographicStats(pollId: string): Promise<PollDemographicStats> {
    const stats = createEmptyDemographicStats();
    const votes = this.#pollVotes.get(pollId);
    if (!votes) return Promise.resolve(stats);
    for (const v of votes.values()) {
      if (v.voterGender) stats.byGender[v.voterGender] = (stats.byGender[v.voterGender] ?? 0) + 1;
      if (v.voterAgeBucket) {
        stats.byAgeBucket[v.voterAgeBucket] = (stats.byAgeBucket[v.voterAgeBucket] ?? 0) + 1;
      }
      if (v.voterNationality) {
        stats.byNationality[v.voterNationality] = (stats.byNationality[v.voterNationality] ?? 0) +
          1;
      }
    }
    return Promise.resolve(stats);
  }

  castPollDistributionVote(params: {
    pollId: string;
    guildId: string;
    discordUserId: string;
    accept: boolean;
  }): Promise<{ yes: number; no: number }> {
    const key = `${params.pollId}:${params.guildId}`;
    let map = this.#pollDistVotes.get(key);
    if (!map) {
      map = new Map();
      this.#pollDistVotes.set(key, map);
    }
    map.set(params.discordUserId, params.accept);
    return this.getPollDistributionVoteCounts(params.pollId, params.guildId);
  }

  getPollDistributionVoteCounts(
    pollId: string,
    guildId: string,
  ): Promise<{ yes: number; no: number }> {
    const map = this.#pollDistVotes.get(`${pollId}:${guildId}`);
    let yes = 0;
    let no = 0;
    if (map) {
      for (const accept of map.values()) {
        if (accept) yes++;
        else no++;
      }
    }
    return Promise.resolve({ yes, no });
  }

  upsertVoterDemographicProfile(params: {
    voterHash: string;
    gender: VoterGender;
    birthDateIso: string;
    nationality: string;
  }): Promise<VoterDemographicProfile> {
    const profile: VoterDemographicProfile = {
      voterHash: params.voterHash,
      gender: params.gender,
      birthDateIso: params.birthDateIso,
      ageBucket: computeAgeBucket(params.birthDateIso),
      nationality: params.nationality,
      updatedAtIso: new Date().toISOString(),
    };
    this.#voterProfiles.set(params.voterHash, profile);
    return Promise.resolve({ ...profile });
  }

  getVoterDemographicProfile(voterHash: string): Promise<VoterDemographicProfile | undefined> {
    const p = this.#voterProfiles.get(voterHash);
    return Promise.resolve(p ? { ...p } : undefined);
  }

  deleteVoterDemographicProfile(voterHash: string): Promise<boolean> {
    return Promise.resolve(this.#voterProfiles.delete(voterHash));
  }

  listOptedInPollGuilds(
    targetLocale?: "all" | GuildLocale,
  ): Promise<Array<{ guildId: string; channelId: string }>> {
    const out: Array<{ guildId: string; channelId: string }> = [];
    for (const cfg of this.#configs.values()) {
      if (!cfg.distributedPollsEnabled || !cfg.distributedPollsChannelId) continue;
      if (targetLocale && targetLocale !== "all" && cfg.locale !== targetLocale) continue;
      out.push({ guildId: cfg.guildId, channelId: cfg.distributedPollsChannelId });
    }
    return Promise.resolve(out);
  }
}
