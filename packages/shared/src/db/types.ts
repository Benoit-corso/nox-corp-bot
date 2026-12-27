import type { LinkFixRuleId } from "../link_fixer/rewriter.ts";
import type { OAuthProviderId } from "../oauth/types.ts";

export interface GuildConfig {
  guildId: string;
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
  linkFixerEnabled: boolean;
  disabledLinkRules: LinkFixRuleId[];
  requiredOauthProviders: OAuthProviderId[];
}

export function createDefaultGuildConfig(guildId: string): GuildConfig {
  return {
    guildId,
    minAccountAgeDays: 7,
    requireAvatar: true,
    raidModeActive: false,
    raidThresholdCount: 10,
    raidWindowSeconds: 30,
    maxOpenTicketsPerUser: 2,
    linkFixerEnabled: true,
    disabledLinkRules: [],
    requiredOauthProviders: ["x"],
  };
}

export type SybilCheckResult =
  | { ok: true }
  | { ok: false; existingDiscordUserId: string };

export interface TicketRecord {
  id: number;
  guildId: string;
  threadId: string;
  parentChannelId: string;
  authorId: string;
  category: string;
  subject: string;
  status: "open" | "claimed" | "closed";
  claimedBy?: string;
  closedBy?: string;
  closeReason?: string;
  createdAtIso: string;
  closedAtIso?: string;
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

export interface SentinelStore {
  ping(): Promise<boolean>;
  getGuildConfig(guildId: string): Promise<GuildConfig>;
  upsertGuildConfig(
    guildId: string,
    patch: Partial<Omit<GuildConfig, "guildId">>,
  ): Promise<GuildConfig>;

  recordOAuthIdentity(params: {
    guildId: string;
    discordUserId: string;
    provider: OAuthProviderId;
    accountHash: string;
  }): Promise<SybilCheckResult>;

  countOpenTicketsByAuthor(guildId: string, authorId: string): Promise<number>;
  createTicket(params: {
    guildId: string;
    threadId: string;
    parentChannelId: string;
    authorId: string;
    category: string;
    subject: string;
  }): Promise<TicketRecord>;
  getTicketByThreadId(threadId: string): Promise<TicketRecord | undefined>;
  claimTicket(threadId: string, staffUserId: string): Promise<TicketRecord | undefined>;
  closeTicket(
    threadId: string,
    closedByUserId: string,
    closeReason?: string,
  ): Promise<TicketRecord | undefined>;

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
}
