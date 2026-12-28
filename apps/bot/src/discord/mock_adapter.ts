import type { CachedChannelWebhook, TranscriptMessage } from "@sentinel/shared";
import type {
  DiscordAdapter,
  ModalFieldSpec,
  ModalFileUploadSpec,
  SendChannelMessageOptions,
} from "./adapter.ts";

/**
 * Adaptateur Discord déterministe en mémoire pour les tests unitaires et d'intégration TDD.
 */
export class MockDiscordAdapter implements DiscordAdapter {
  readonly addedRoles: Array<{ guildId: string; userId: string; roleId: string }> = [];
  readonly removedRoles: Array<{ guildId: string; userId: string; roleId: string }> = [];
  readonly sentMessages: Array<
    { channelId: string; messageId: string } & SendChannelMessageOptions
  > = [];
  readonly deletedMessages: string[] = [];
  readonly suppressedEmbedMessages: string[] = [];
  readonly crosspostedMessages: Array<{ channelId: string; messageId: string }> = [];
  readonly executedWebhooks: Array<{
    webhookId: string;
    threadId?: string;
    username: string;
    content?: string;
    embeds?: SendChannelMessageOptions["embeds"];
    files?: SendChannelMessageOptions["files"];
    returnedMessageId: string;
  }> = [];
  readonly interactionReplies: Array<{
    content: string;
    ephemeral: boolean;
    embeds?: SendChannelMessageOptions["embeds"];
    files?: SendChannelMessageOptions["files"];
    buttons?: SendChannelMessageOptions["buttons"];
  }> = [];
  readonly deferredInteractions: Array<{ ephemeral: boolean }> = [];
  readonly openedModals: Array<{
    customId: string;
    title: string;
    fields: ModalFieldSpec[];
    fileUpload?: ModalFileUploadSpec;
  }> = [];
  readonly createdPrivateThreads: Array<
    { parentChannelId: string; threadId: string; name: string }
  > = [];
  readonly archivedLockedThreads: string[] = [];
  readonly timedOutMembers: Array<{ guildId: string; userId: string; durationMs: number }> = [];
  readonly kickedMembers: Array<{ guildId: string; userId: string; reason?: string }> = [];
  readonly bannedMembers: Array<{ guildId: string; userId: string; reason?: string }> = [];
  readonly editedMessages: Array<
    & { channelId: string; messageId: string }
    & Pick<
      SendChannelMessageOptions,
      "content" | "embeds" | "buttons"
    >
  > = [];
  readonly createdVoiceChannels: Array<{
    guildId: string;
    channelId: string;
    name: string;
    parentCategoryId?: string;
  }> = [];
  readonly movedVoiceMembers: Array<{ guildId: string; userId: string; channelId: string }> = [];
  readonly deletedChannels: string[] = [];
  readonly purgedChannels: Array<{ channelId: string; limit?: number; includePinned: boolean }> =
    [];

  readonly #announcementChannels = new Set<string>();
  readonly #threadMessages = new Map<string, TranscriptMessage[]>();
  #nextId = 1;

  markAnnouncementChannel(channelId: string): void {
    this.#announcementChannels.add(channelId);
  }

  seedThreadMessages(threadId: string, messages: TranscriptMessage[]): void {
    this.#threadMessages.set(threadId, messages);
  }

  addRole(guildId: string, userId: string, roleId: string): Promise<void> {
    this.addedRoles.push({ guildId, userId, roleId });
    return Promise.resolve();
  }

  removeRole(guildId: string, userId: string, roleId: string): Promise<void> {
    this.removedRoles.push({ guildId, userId, roleId });
    return Promise.resolve();
  }

  sendMessage(channelId: string, options: SendChannelMessageOptions): Promise<string> {
    const messageId = `mock_msg_${this.#nextId++}`;
    this.sentMessages.push({ channelId, messageId, ...options });
    return Promise.resolve(messageId);
  }

  deleteMessage(_channelId: string, messageId: string): Promise<void> {
    this.deletedMessages.push(messageId);
    return Promise.resolve();
  }

  suppressMessageEmbeds(_channelId: string, messageId: string): Promise<void> {
    this.suppressedEmbedMessages.push(messageId);
    return Promise.resolve();
  }

  crosspostIfAnnouncementChannel(channelId: string, messageId: string): Promise<boolean> {
    if (!this.#announcementChannels.has(channelId)) return Promise.resolve(false);
    this.crosspostedMessages.push({ channelId, messageId });
    return Promise.resolve(true);
  }

  ensureChannelWebhook(channelId: string): Promise<CachedChannelWebhook> {
    return Promise.resolve({ id: `wh_${channelId}`, token: `whtok_${channelId}` });
  }

  executeRepostWebhook(params: {
    webhook: CachedChannelWebhook;
    threadId?: string;
    username: string;
    avatarUrl?: string;
    content?: string;
    embeds?: SendChannelMessageOptions["embeds"];
    files?: SendChannelMessageOptions["files"];
  }): Promise<string> {
    const returnedMessageId = `mock_wh_msg_${this.#nextId++}`;
    this.executedWebhooks.push({
      webhookId: params.webhook.id,
      threadId: params.threadId,
      username: params.username,
      content: params.content,
      embeds: params.embeds,
      files: params.files,
      returnedMessageId,
    });
    return Promise.resolve(returnedMessageId);
  }

  readonly voiceUpdates: Array<
    | { kind: "rename"; channelId: string; name: string }
    | { kind: "status"; channelId: string; status: string }
    | { kind: "limit"; channelId: string; userLimit: number }
    | { kind: "lock"; guildId: string; channelId: string; locked: boolean }
    | { kind: "kick"; guildId: string; userId: string }
    | { kind: "ban"; guildId: string; channelId: string; userId: string }
  > = [];

  replyInteraction(params: {
    interactionId: string;
    interactionToken: string;
    content?: string;
    embeds?: SendChannelMessageOptions["embeds"];
    buttons?: SendChannelMessageOptions["buttons"];
    ephemeral?: boolean;
  }): Promise<void> {
    this.interactionReplies.push({
      content: params.content ?? "",
      ephemeral: Boolean(params.ephemeral),
      embeds: params.embeds,
      buttons: params.buttons,
    });
    return Promise.resolve();
  }

  deferInteraction(params: {
    interactionId: string;
    interactionToken: string;
    ephemeral?: boolean;
  }): Promise<void> {
    this.deferredInteractions.push({
      ephemeral: Boolean(params.ephemeral),
    });
    return Promise.resolve();
  }

  editDeferredInteraction(params: {
    interactionToken: string;
    content?: string;
    embeds?: SendChannelMessageOptions["embeds"];
    files?: SendChannelMessageOptions["files"];
    buttons?: SendChannelMessageOptions["buttons"];
  }): Promise<void> {
    const lastDeferred = this.deferredInteractions[this.deferredInteractions.length - 1];
    this.interactionReplies.push({
      content: params.content ?? "",
      ephemeral: lastDeferred ? lastDeferred.ephemeral : true,
      embeds: params.embeds,
      files: params.files,
      buttons: params.buttons,
    });
    return Promise.resolve();
  }

  openModal(params: {
    interactionId: string;
    interactionToken: string;
    customId: string;
    title: string;
    fields: ModalFieldSpec[];
    fileUpload?: ModalFileUploadSpec;
    footerNote?: string;
  }): Promise<void> {
    this.openedModals.push({
      customId: params.customId,
      title: params.title,
      fields: params.fields,
      fileUpload: params.fileUpload,
    });
    return Promise.resolve();
  }

  createPrivateTicketThread(params: { parentChannelId: string; name: string }): Promise<string> {
    const threadId = `mock_thread_${this.#nextId++}`;
    this.createdPrivateThreads.push({
      parentChannelId: params.parentChannelId,
      threadId,
      name: params.name,
    });
    return Promise.resolve(threadId);
  }

  addThreadMember(_threadId: string, _userId: string): Promise<void> {
    return Promise.resolve();
  }

  removeThreadMember(_threadId: string, _userId: string): Promise<void> {
    return Promise.resolve();
  }

  fetchThreadTranscriptMessages(threadId: string): Promise<TranscriptMessage[]> {
    return Promise.resolve(this.#threadMessages.get(threadId) ?? []);
  }

  archiveAndLockThread(threadId: string): Promise<void> {
    this.archivedLockedThreads.push(threadId);
    return Promise.resolve();
  }

  timeoutMember(guildId: string, userId: string, durationMs: number): Promise<void> {
    this.timedOutMembers.push({ guildId, userId, durationMs });
    return Promise.resolve();
  }

  createVoiceChannel(params: {
    guildId: string;
    name: string;
    parentCategoryId?: string;
  }): Promise<string> {
    const channelId = `mock_voice_${this.#nextId++}`;
    this.createdVoiceChannels.push({
      guildId: params.guildId,
      channelId,
      name: params.name,
      parentCategoryId: params.parentCategoryId,
    });
    return Promise.resolve(channelId);
  }

  moveMemberVoiceChannel(guildId: string, userId: string, channelId: string): Promise<void> {
    this.movedVoiceMembers.push({ guildId, userId, channelId });
    return Promise.resolve();
  }

  renameVoiceChannel(channelId: string, name: string): Promise<void> {
    this.voiceUpdates.push({ kind: "rename", channelId, name });
    return Promise.resolve();
  }

  setVoiceChannelStatus(channelId: string, status: string): Promise<void> {
    this.voiceUpdates.push({ kind: "status", channelId, status });
    return Promise.resolve();
  }

  setVoiceChannelLimit(channelId: string, userLimit: number): Promise<void> {
    this.voiceUpdates.push({ kind: "limit", channelId, userLimit });
    return Promise.resolve();
  }

  setVoiceChannelLocked(guildId: string, channelId: string, locked: boolean): Promise<void> {
    this.voiceUpdates.push({ kind: "lock", guildId, channelId, locked });
    return Promise.resolve();
  }

  disconnectVoiceMember(guildId: string, userId: string): Promise<void> {
    this.voiceUpdates.push({ kind: "kick", guildId, userId });
    return Promise.resolve();
  }

  banMemberFromVoiceChannel(guildId: string, channelId: string, userId: string): Promise<void> {
    this.voiceUpdates.push({ kind: "ban", guildId, channelId, userId });
    return Promise.resolve();
  }

  deleteChannel(channelId: string): Promise<void> {
    this.deletedChannels.push(channelId);
    return Promise.resolve();
  }

  findWelcomeChannelId(_guildId: string, systemChannelId?: string): Promise<string | undefined> {
    return Promise.resolve(systemChannelId ?? "mock_general_channel");
  }

  kickMember(guildId: string, userId: string, reason?: string): Promise<void> {
    this.kickedMembers.push({ guildId, userId, reason });
    return Promise.resolve();
  }

  banMember(
    guildId: string,
    userId: string,
    reason?: string,
    _deleteMessageSeconds?: number,
  ): Promise<void> {
    this.bannedMembers.push({ guildId, userId, reason });
    return Promise.resolve();
  }

  sendDirectMessage(_userId: string, _content: string): Promise<void> {
    return Promise.resolve();
  }

  editMessage(
    channelId: string,
    messageId: string,
    options: Pick<SendChannelMessageOptions, "content" | "embeds" | "buttons">,
  ): Promise<void> {
    this.editedMessages.push({ channelId, messageId, ...options });
    return Promise.resolve();
  }

  purgeChannelMessages(params: {
    channelId: string;
    limit?: number;
    includePinned?: boolean;
  }): Promise<number> {
    this.purgedChannels.push({
      channelId: params.channelId,
      limit: params.limit,
      includePinned: Boolean(params.includePinned),
    });
    return Promise.resolve(params.limit ?? 25);
  }
}
