import { type AutomationRule, createDefaultAutomationRules } from "../automation/rules.ts";
import type {
  PollDemographicStats,
  VoterDemographicProfile,
  VoterGender,
} from "../demographics.ts";
import type { LinkFixRuleId } from "../link_fixer/rewriter.ts";
import type { OAuthProviderId } from "../oauth/types.ts";

export type GuildLocale = "fr" | "en" | "es" | "de";
export type AntiSpamAction = "delete_warn" | "timeout_5m" | "quarantine";
export type PollScope = "local" | "distributed";
export type DistributedPollStatus =
  | "pending_approval"
  | "voting_distribution"
  | "active"
  | "closed"
  | "rejected";

export interface GuildConfig {
  guildId: string;
  locale: GuildLocale;
  minAccountAgeDays: number;
  requireAvatar: boolean;
  raidModeActive: boolean;
  raidThresholdCount: number;
  raidWindowSeconds: number;
  quarantineRoleId?: string;
  verifiedRoleId?: string;
  staffRoleId?: string;
  modLogChannelId?: string;
  verificationChannelId?: string;
  ticketLogChannelId?: string;
  maxOpenTicketsPerUser: number;
  ticketsLocked: boolean;
  nextTicketNumber: number;
  linkFixerEnabled: boolean;
  disabledLinkRules: LinkFixRuleId[];
  requiredOauthProviders: OAuthProviderId[];
  antiSpamEnabled: boolean;
  antiSpamMaxMessages: number;
  antiSpamWindowSeconds: number;
  antiSpamAction: AntiSpamAction;
  dynamicVoiceEnabled: boolean;
  dynamicVoiceControlPanelEnabled: boolean;
  dynamicVoiceLobbyChannelId?: string;
  dynamicVoiceCategoryId?: string;
  dynamicVoiceNameTemplate: string;
  dynamicVoiceTriggers: DynamicVoiceTrigger[];
  initialSetupCompleted: boolean;
  automationRules: AutomationRule[];
  welcomeMessageTemplate: string;
  welcomeMessageFormat: "plain" | "embed";
  ticketWelcomeTemplate: string;
  ticketWelcomeFormat: "plain" | "embed";
  distributedPollsEnabled: boolean;
  distributedPollsChannelId?: string;
}

export function createDefaultGuildConfig(guildId: string): GuildConfig {
  return {
    guildId,
    locale: "fr",
    minAccountAgeDays: 7,
    requireAvatar: true,
    raidModeActive: false,
    raidThresholdCount: 10,
    raidWindowSeconds: 30,
    maxOpenTicketsPerUser: 2,
    ticketsLocked: false,
    nextTicketNumber: 1,
    linkFixerEnabled: true,
    disabledLinkRules: [],
    requiredOauthProviders: ["x"],
    antiSpamEnabled: false,
    antiSpamMaxMessages: 6,
    antiSpamWindowSeconds: 5,
    antiSpamAction: "delete_warn",
    dynamicVoiceEnabled: true,
    dynamicVoiceControlPanelEnabled: true,
    dynamicVoiceNameTemplate: "Salon de {{username}}",
    dynamicVoiceTriggers: [],
    initialSetupCompleted: false,
    automationRules: createDefaultAutomationRules(),
    welcomeMessageTemplate:
      "{{user}}, bienvenue sur **{{server}}** ! Merci de vérifier ton compte ici : {{verify_url}}",
    welcomeMessageFormat: "plain",
    ticketWelcomeTemplate:
      "Bonjour {{user}}, votre ticket ({{category}}) **{{subject}}** a été créé. Un membre du staff va vous répondre.",
    ticketWelcomeFormat: "plain",
    distributedPollsEnabled: false,
  };
}

export interface DynamicVoiceTrigger {
  lobbyChannelId: string;
  categoryId?: string;
  nameTemplate: string;
  controlPanelEnabled: boolean;
}

/**
 * Normalise et déduplique une liste de salons vocaux déclencheurs (max 20 par serveur).
 */
export function sanitizeDynamicVoiceTriggers(input: unknown): DynamicVoiceTrigger[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: DynamicVoiceTrigger[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const lobbyChannelId = typeof rec.lobbyChannelId === "string" ? rec.lobbyChannelId.trim() : "";
    if (!lobbyChannelId || seen.has(lobbyChannelId)) continue;
    seen.add(lobbyChannelId);
    const rawCat = typeof rec.categoryId === "string" ? rec.categoryId.trim() : "";
    const rawTpl = typeof rec.nameTemplate === "string" ? rec.nameTemplate.trim() : "";
    out.push({
      lobbyChannelId,
      categoryId: rawCat || undefined,
      nameTemplate: (rawTpl || "Salon de {{username}}").slice(0, 90),
      controlPanelEnabled: rec.controlPanelEnabled !== false,
    });
    if (out.length >= 20) break;
  }
  return out;
}

/**
 * Fusionne un patch de configuration de serveur en synchronisant `dynamicVoiceTriggers` et les champs historiques.
 */
export function mergeGuildConfigPatch(
  current: GuildConfig,
  patch: Partial<Omit<GuildConfig, "guildId">>,
): GuildConfig {
  const merged: GuildConfig = {
    ...current,
    ...patch,
    guildId: current.guildId,
  };
  if (patch.dynamicVoiceTriggers !== undefined) {
    const sanitized = sanitizeDynamicVoiceTriggers(patch.dynamicVoiceTriggers);
    merged.dynamicVoiceTriggers = sanitized;
    const first = sanitized[0];
    if (first) {
      if (patch.dynamicVoiceLobbyChannelId === undefined) {
        merged.dynamicVoiceLobbyChannelId = first.lobbyChannelId;
      }
      if (patch.dynamicVoiceCategoryId === undefined) {
        merged.dynamicVoiceCategoryId = first.categoryId;
      }
      if (patch.dynamicVoiceNameTemplate === undefined) {
        merged.dynamicVoiceNameTemplate = first.nameTemplate;
      }
      if (patch.dynamicVoiceControlPanelEnabled === undefined) {
        merged.dynamicVoiceControlPanelEnabled = first.controlPanelEnabled;
      }
    } else if (patch.dynamicVoiceLobbyChannelId === undefined) {
      merged.dynamicVoiceLobbyChannelId = undefined;
      if (patch.dynamicVoiceCategoryId === undefined) {
        merged.dynamicVoiceCategoryId = undefined;
      }
    }
  } else {
    merged.dynamicVoiceTriggers = sanitizeDynamicVoiceTriggers(merged.dynamicVoiceTriggers);
  }
  return merged;
}

export type SybilCheckResult =
  | { ok: true }
  | { ok: false; existingDiscordUserId: string };

export interface TicketRecord {
  id: number;
  ticketNumber: number;
  guildId: string;
  threadId: string;
  parentChannelId: string;
  authorId: string;
  authorName?: string;
  threadName?: string;
  category: string;
  subject: string;
  status: "open" | "claimed" | "closed";
  claimedBy?: string;
  claimedByName?: string;
  closedBy?: string;
  closedByName?: string;
  closeReason?: string;
  attachmentCount: number;
  createdAtIso: string;
  closedAtIso?: string;
}

export type ModerationAction = "warn" | "timeout" | "kick" | "ban" | "unban";

export interface ModerationCaseRecord {
  id: number;
  guildId: string;
  caseNumber: number;
  targetUserId: string;
  targetUsername: string;
  moderatorId: string;
  moderatorUsername: string;
  action: ModerationAction;
  reason: string;
  durationSeconds?: number;
  active: boolean;
  createdAtIso: string;
}

export interface NewsFeedRecord {
  id: number;
  guildId: string;
  channelId: string;
  name: string;
  sourceType: "rss" | "webhook";
  feedUrl?: string;
  webhookSourceKey?: string;
  rolePingId?: string;
  etag?: string;
  lastModified?: string;
  enabled: boolean;
}

export interface ScheduledNewsRecord {
  id: number;
  guildId: string;
  channelId: string;
  authorId: string;
  title: string;
  body: string;
  url?: string;
  imageUrl?: string;
  rolePingId?: string;
  publishAtIso: string;
  status: "pending" | "published" | "failed";
}

export interface DistributedPollRecord {
  id: string;
  slug: string;
  title: string;
  description: string;
  options: string[];
  createdByUserId: string;
  createdByUsername: string;
  isPublic: boolean;
  status: DistributedPollStatus;
  scope: PollScope;
  sourceGuildId?: string;
  targetLocale: "all" | GuildLocale;
  durationSeconds: number;
  publishAtIso?: string;
  endsAtIso?: string;
  createdAtIso: string;
}

export interface DistributedPollDeploymentRecord {
  id: number;
  pollId: string;
  guildId: string;
  channelId: string;
  messageId: string;
  deployedAtIso: string;
}

export interface DistributedPollWithResults extends DistributedPollRecord {
  counts: number[];
  totalVotes: number;
  guildCount: number;
  demographics: PollDemographicStats;
}

export interface SentinelStore {
  ping(): Promise<boolean>;
  hasGuildConfig(guildId: string): Promise<boolean>;
  getGuildConfig(guildId: string): Promise<GuildConfig>;
  upsertGuildConfig(
    guildId: string,
    patch: Partial<Omit<GuildConfig, "guildId">>,
  ): Promise<GuildConfig>;
  purgeGuildData(guildId: string): Promise<void>;

  recordOAuthIdentity(params: {
    guildId: string;
    discordUserId: string;
    provider: OAuthProviderId;
    accountHash: string;
  }): Promise<SybilCheckResult>;
  listLinkedOAuthProviders(guildId: string, discordUserId: string): Promise<OAuthProviderId[]>;

  countOpenTicketsByAuthor(guildId: string, authorId: string): Promise<number>;
  countOpenTicketsByGuild(guildId: string): Promise<number>;
  listGuildTickets(guildId: string, limit?: number): Promise<TicketRecord[]>;
  resetGuildTicketCounter(
    guildId: string,
  ): Promise<{ ok: boolean; openCount: number; deletedThreadIds: string[] }>;
  createTicket(params: {
    guildId: string;
    threadId: string;
    parentChannelId: string;
    authorId: string;
    authorName?: string;
    threadName?: string;
    category: string;
    subject: string;
    attachmentCount?: number;
  }): Promise<TicketRecord>;
  getTicketByThreadId(threadId: string): Promise<TicketRecord | undefined>;
  claimTicket(
    threadId: string,
    staffUserId: string,
    staffUsername?: string,
  ): Promise<TicketRecord | undefined>;
  closeTicket(
    threadId: string,
    closedByUserId: string,
    closeReason?: string,
    closedByName?: string,
  ): Promise<TicketRecord | undefined>;
  reopenTicket(threadId: string): Promise<TicketRecord | undefined>;

  createModerationCase(params: {
    guildId: string;
    targetUserId: string;
    targetUsername: string;
    moderatorId: string;
    moderatorUsername: string;
    action: ModerationAction;
    reason: string;
    durationSeconds?: number;
  }): Promise<ModerationCaseRecord>;
  listModerationCases(
    guildId: string,
    options?: { targetUserId?: string; action?: ModerationAction; limit?: number },
  ): Promise<ModerationCaseRecord[]>;
  countActiveWarnings(guildId: string, targetUserId: string): Promise<number>;
  revokeModerationCase(guildId: string, caseId: number): Promise<boolean>;

  createNewsFeed(params: {
    guildId: string;
    channelId: string;
    name: string;
    sourceType: "rss" | "webhook";
    feedUrl?: string;
    webhookSourceKey?: string;
    rolePingId?: string;
  }): Promise<NewsFeedRecord>;
  listNewsFeeds(guildId?: string): Promise<NewsFeedRecord[]>;
  getNewsFeedByWebhookKey(webhookSourceKey: string): Promise<NewsFeedRecord | undefined>;
  deleteNewsFeed(guildId: string, feedId: number): Promise<boolean>;
  updateNewsFeedHttpCache(
    feedId: number,
    cache: { etag?: string; lastModified?: string },
  ): Promise<void>;
  markNewsItemSeen(feedId: number, itemHash: string): Promise<boolean>;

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
  }): Promise<ScheduledNewsRecord>;
  claimDueScheduledNews(nowIso: string): Promise<ScheduledNewsRecord[]>;
  markScheduledNewsStatus(id: number, status: "published" | "failed"): Promise<void>;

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
  }): Promise<DistributedPollRecord>;
  getPollById(pollId: string): Promise<DistributedPollRecord | undefined>;
  getPollBySlug(slug: string): Promise<DistributedPollRecord | undefined>;
  listPolls(options?: {
    publicOnly?: boolean;
    status?: DistributedPollStatus;
    scope?: PollScope;
    sourceGuildId?: string;
    dueToPublishBeforeIso?: string;
    dueToCloseBeforeIso?: string;
  }): Promise<
    DistributedPollWithResults[]
  >;
  updatePollStatus(
    pollId: string,
    status: DistributedPollStatus,
    patch?: { endsAtIso?: string; publishAtIso?: string },
  ): Promise<DistributedPollRecord | undefined>;
  recordPollDeployment(params: {
    pollId: string;
    guildId: string;
    channelId: string;
    messageId: string;
  }): Promise<DistributedPollDeploymentRecord>;
  listPollDeployments(pollId: string): Promise<DistributedPollDeploymentRecord[]>;
  castPollVote(params: {
    pollId: string;
    discordUserId: string;
    optionIndex: number;
    sourceGuildId?: string;
    voterGender?: string;
    voterAgeBucket?: string;
    voterNationality?: string;
  }): Promise<{ counts: number[]; totalVotes: number }>;
  getPollVoteCounts(pollId: string): Promise<{ counts: number[]; totalVotes: number }>;
  getPollDemographicStats(pollId: string): Promise<PollDemographicStats>;
  castPollDistributionVote(params: {
    pollId: string;
    guildId: string;
    discordUserId: string;
    accept: boolean;
  }): Promise<{ yes: number; no: number }>;
  getPollDistributionVoteCounts(
    pollId: string,
    guildId: string,
  ): Promise<{ yes: number; no: number }>;
  upsertVoterDemographicProfile(params: {
    voterHash: string;
    gender: VoterGender;
    birthDateIso: string;
    nationality: string;
  }): Promise<VoterDemographicProfile>;
  getVoterDemographicProfile(voterHash: string): Promise<VoterDemographicProfile | undefined>;
  deleteVoterDemographicProfile(voterHash: string): Promise<boolean>;
  listOptedInPollGuilds(
    targetLocale?: "all" | GuildLocale,
  ): Promise<Array<{ guildId: string; channelId: string }>>;
}
