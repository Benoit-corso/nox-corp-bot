import type { CachedChannelWebhook, TranscriptMessage } from "@sentinel/shared";

export interface BotEmbed {
  title: string;
  description: string;
  url?: string;
  color?: number;
  imageUrl?: string;
  footerText?: string;
  timestampIso?: string;
}

export interface BotButtonSpec {
  customId: string;
  label: string;
  style: "primary" | "secondary" | "success" | "danger";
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
  content: string;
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
    content: string;
    buttons?: BotButtonSpec[];
  }): Promise<string>;

  replyInteraction(params: {
    interactionId: string;
    interactionToken: string;
    content: string;
    ephemeral?: boolean;
  }): Promise<void>;

  openModal(params: {
    interactionId: string;
    interactionToken: string;
    customId: string;
    title: string;
    fields: ModalFieldSpec[];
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
}
