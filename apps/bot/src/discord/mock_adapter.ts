import type { CachedChannelWebhook, TranscriptMessage } from "@sentinel/shared";
import type { DiscordAdapter, ModalFieldSpec, SendChannelMessageOptions } from "./adapter.ts";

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
    content: string;
    returnedMessageId: string;
  }> = [];
  readonly interactionReplies: Array<{ content: string; ephemeral: boolean }> = [];
  readonly openedModals: Array<{ customId: string; title: string; fields: ModalFieldSpec[] }> = [];
  readonly createdPrivateThreads: Array<
    { parentChannelId: string; threadId: string; name: string }
  > = [];
  readonly archivedLockedThreads: string[] = [];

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
    content: string;
  }): Promise<string> {
    const returnedMessageId = `mock_wh_msg_${this.#nextId++}`;
    this.executedWebhooks.push({
      webhookId: params.webhook.id,
      threadId: params.threadId,
      username: params.username,
      content: params.content,
      returnedMessageId,
    });
    return Promise.resolve(returnedMessageId);
  }

  replyInteraction(params: {
    interactionId: string;
    interactionToken: string;
    content: string;
    ephemeral?: boolean;
  }): Promise<void> {
    this.interactionReplies.push({
      content: params.content,
      ephemeral: Boolean(params.ephemeral),
    });
    return Promise.resolve();
  }

  openModal(params: {
    interactionId: string;
    interactionToken: string;
    customId: string;
    title: string;
    fields: ModalFieldSpec[];
  }): Promise<void> {
    this.openedModals.push({
      customId: params.customId,
      title: params.title,
      fields: params.fields,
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
}
