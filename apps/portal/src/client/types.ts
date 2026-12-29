export type IslandScope = "overview" | "tickets" | "moderation" | "config";

export type LiveConnectionState = "connected" | "reconnecting" | "offline";

export interface OverviewChannelItem {
  id: string;
  name: string;
  type: number;
  parentId?: string | null;
  position?: number;
}

export interface OverviewRoleItem {
  id: string;
  name: string;
  color: number;
  position: number;
}

export interface OverviewMemberItem {
  id: string;
  username: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  bot?: boolean;
  roleIds: string[];
  status?: "online" | "idle" | "dnd" | "offline";
}

export interface OverviewStaticData {
  channels: OverviewChannelItem[];
  roles: OverviewRoleItem[];
  members: OverviewMemberItem[];
}

export interface DashboardBootstrapPayload {
  guildId: string;
  csrfToken: string;
  initialTab: string;
  overviewStatic?: OverviewStaticData;
  initialOverview?: OverviewIslandPayload;
  initialTickets?: TicketsIslandPayload;
  initialModeration?: ModerationIslandPayload;
}

export interface VoiceMemberBrief {
  id: string;
  displayName: string;
  avatarUrl?: string;
}

export interface OverviewIslandPayload {
  totalMembers: number;
  onlineCount: number;
  offlineCount: number;
  presences: Record<string, "online" | "idle" | "dnd" | "offline">;
  voiceMembersByChannel: Record<string, VoiceMemberBrief[]>;
  channels?: OverviewChannelItem[];
  roles?: OverviewRoleItem[];
  members?: OverviewMemberItem[];
}

export interface TicketIslandItem {
  id: number;
  ticketNumber: number;
  threadId: string;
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
  attachmentCount: number;
}

export interface TicketsIslandPayload {
  openCount: number;
  nextTicketNumber: number;
  tickets: TicketIslandItem[];
}

export interface ModerationCaseIslandItem {
  id: number;
  caseNumber: number;
  targetUserId: string;
  targetUsername: string;
  moderatorId: string;
  moderatorUsername: string;
  action: "warn" | "timeout" | "kick" | "ban" | "unban";
  reason: string;
  active: boolean;
  createdAtIso: string;
}

export interface ModerationIslandPayload {
  cases: ModerationCaseIslandItem[];
}

export interface ConfigIslandPayload {
  config: Record<string, unknown>;
}
