import type { CachedChannelWebhook, TranscriptMessage } from "@sentinel/shared";

export interface BotEmbed {
  author?: {
    name: string;
    url?: string;
    iconUrl?: string;
  };
  title?: string;
  description: string;
  url?: string;
  color?: number;
  imageUrl?: string;
  thumbnailUrl?: string;
  footerText?: string;
  timestampIso?: string;
}

export interface BotButtonSpec {
  customId?: string;
  label: string;
  style: "primary" | "secondary" | "success" | "danger" | "link";
  url?: string;
  disabled?: boolean;
  emojiName?: string;
}

export interface BotSelectOptionSpec {
  label: string;
  value: string;
  description?: string;
  emojiName?: string;
}

export interface BotFileAttachment {
  name: string;
  content: string | Uint8Array;
  contentType: string;
}

export interface SendChannelMessageOptions {
  content?: string;
  embeds?: BotEmbed[];
  buttons?: BotButtonSpec[];
  selectMenu?: {
    customId: string;
    placeholder: string;
    options: BotSelectOptionSpec[];
  };
  files?: BotFileAttachment[];
  replyToMessageId?: string;
  allowRoleMentionIds?: string[];
}

export interface ModalFieldSpec {
  customId: string;
  label: string;
  style: "short" | "paragraph";
  required?: boolean;
  placeholder?: string;
}

export interface ModalFileUploadSpec {
  customId: string;
  label: string;
  description?: string;
  maxValues?: number;
  required?: boolean;
}

export interface DiscordAdapter {
  addRole(guildId: string, userId: string, roleId: string, reason?: string): Promise<void>;
  removeRole(guildId: string, userId: string, roleId: string, reason?: string): Promise<void>;

  sendMessage(channelId: string, options: SendChannelMessageOptions): Promise<string>;
  deleteMessage(channelId: string, messageId: string, reason?: string): Promise<void>;
  suppressMessageEmbeds(channelId: string, messageId: string): Promise<void>;
  crosspostIfAnnouncementChannel(channelId: string, messageId: string): Promise<boolean>;

  ensureChannelWebhook(channelId: string): Promise<CachedChannelWebhook>;
  executeRepostWebhook(params: {
    webhook: CachedChannelWebhook;
    threadId?: string;
    username: string;
    avatarUrl?: string;
    content?: string;
    embeds?: BotEmbed[];
    files?: BotFileAttachment[];
    buttons?: BotButtonSpec[];
  }): Promise<string>;

  replyInteraction(params: {
    interactionId: string;
    interactionToken: string;
    content?: string;
    embeds?: BotEmbed[];
    buttons?: BotButtonSpec[];
    ephemeral?: boolean;
  }): Promise<void>;

  deferInteraction(params: {
    interactionId: string;
    interactionToken: string;
    ephemeral?: boolean;
  }): Promise<void>;

  editDeferredInteraction(params: {
    interactionToken: string;
    content?: string;
    embeds?: BotEmbed[];
    files?: BotFileAttachment[];
    buttons?: BotButtonSpec[];
  }): Promise<void>;

  openModal(params: {
    interactionId: string;
    interactionToken: string;
    customId: string;
    title: string;
    fields: ModalFieldSpec[];
    fileUpload?: ModalFileUploadSpec;
    footerNote?: string;
  }): Promise<void>;

  createPrivateTicketThread(params: {
    parentChannelId: string;
    name: string;
    invitable?: boolean;
  }): Promise<string>;
  addThreadMember(threadId: string, userId: string): Promise<void>;
  removeThreadMember(threadId: string, userId: string): Promise<void>;
  fetchThreadTranscriptMessages(threadId: string): Promise<TranscriptMessage[]>;
  archiveAndLockThread(threadId: string): Promise<void>;

  timeoutMember(
    guildId: string,
    userId: string,
    durationMs: number,
    reason?: string,
  ): Promise<void>;
  kickMember(guildId: string, userId: string, reason?: string): Promise<void>;
  sendDirectMessage(userId: string, content: string): Promise<void>;
  banMember(
    guildId: string,
    userId: string,
    reason?: string,
    deleteMessageSeconds?: number,
  ): Promise<void>;
  editMessage(
    channelId: string,
    messageId: string,
    options: Pick<SendChannelMessageOptions, "content" | "embeds" | "buttons">,
  ): Promise<void>;
  createVoiceChannel(params: {
    guildId: string;
    name: string;
    parentCategoryId?: string;
  }): Promise<string>;
  moveMemberVoiceChannel(guildId: string, userId: string, channelId: string): Promise<void>;
  renameVoiceChannel(channelId: string, name: string): Promise<void>;
  setVoiceChannelStatus(channelId: string, status: string): Promise<void>;
  setVoiceChannelLimit(channelId: string, userLimit: number): Promise<void>;
  setVoiceChannelLocked(guildId: string, channelId: string, locked: boolean): Promise<void>;
  disconnectVoiceMember(guildId: string, userId: string): Promise<void>;
  banMemberFromVoiceChannel(guildId: string, channelId: string, userId: string): Promise<void>;
  deleteChannel(channelId: string, reason?: string): Promise<void>;
  findWelcomeChannelId(guildId: string, systemChannelId?: string): Promise<string | undefined>;
  purgeChannelMessages(params: {
    channelId: string;
    limit?: number;
    includePinned?: boolean;
  }): Promise<number>;
}
