import {
  ApplicationCommandOptionTypes,
  type Bot,
  ButtonStyles,
  ChannelTypes,
  type CompleteDesiredProperties,
  createBot,
  GatewayIntents,
  iconBigintToHash,
  InteractionResponseTypes,
  InteractionTypes,
  type MessageComponents,
  MessageComponentTypes,
  MessageFlags,
  OverwriteTypes,
  PresenceStatus,
  TextStyles,
} from "@discordeno/bot";
import type {
  CachedChannelWebhook,
  GuildPresenceStatus,
  Logger,
  RuntimeCoordBus,
  SentinelStore,
  TranscriptMessage,
} from "@sentinel/shared";
import { SENTINEL_SLASH_COMMANDS } from "../commands/definitions.ts";
import type { SentinelBotEngine } from "../engine.ts";
import type {
  BotButtonSpec,
  DiscordAdapter,
  ModalFieldSpec,
  ModalFileUploadSpec,
  SendChannelMessageOptions,
} from "./adapter.ts";

const BUTTON_STYLE_MAP: Record<BotButtonSpec["style"], ButtonStyles> = {
  primary: ButtonStyles.Primary,
  secondary: ButtonStyles.Secondary,
  success: ButtonStyles.Success,
  danger: ButtonStyles.Danger,
  link: ButtonStyles.Link,
};

function buildAvatarUrl(userId: bigint, avatarHash?: bigint): string | undefined {
  if (!avatarHash) return undefined;
  const hash = iconBigintToHash(avatarHash);
  const ext = hash.startsWith("a_") ? "gif" : "png";
  return `https://cdn.discordapp.com/avatars/${userId.toString()}/${hash}.${ext}`;
}

function buildComponents(options: {
  buttons?: BotButtonSpec[];
  selectMenu?: SendChannelMessageOptions["selectMenu"];
}): MessageComponents | undefined {
  const rows: MessageComponents = [];

  if (options.selectMenu) {
    rows.push({
      type: MessageComponentTypes.ActionRow,
      components: [
        {
          type: MessageComponentTypes.SelectMenu,
          customId: options.selectMenu.customId,
          placeholder: options.selectMenu.placeholder,
          options: options.selectMenu.options.map((opt) => ({
            label: opt.label,
            value: opt.value,
            description: opt.description,
            emoji: opt.emojiName ? { name: opt.emojiName } : undefined,
          })),
        },
      ],
    });
  }

  if (options.buttons && options.buttons.length > 0) {
    const btns = options.buttons.slice(0, 5).map((b) =>
      b.style === "link"
        ? {
          type: MessageComponentTypes.Button as const,
          label: b.label,
          style: ButtonStyles.Link,
          url: b.url ?? "",
          disabled: b.disabled,
          emoji: b.emojiName ? { name: b.emojiName } : undefined,
        }
        : {
          type: MessageComponentTypes.Button as const,
          customId: b.customId ?? "",
          label: b.label,
          style: BUTTON_STYLE_MAP[b.style],
          disabled: b.disabled,
          emoji: b.emojiName ? { name: b.emojiName } : undefined,
        }
    );
    rows.push({
      type: MessageComponentTypes.ActionRow,
      components: btns as unknown as [typeof btns[0]],
    });
  }

  return rows.length > 0 ? rows : undefined;
}

export const SENTINEL_DESIRED_PROPERTIES = {
  user: {
    id: true,
    username: true,
    globalName: true,
    avatar: true,
    toggles: true,
  },
  member: {
    id: true,
    guildId: true,
    roles: true,
    nick: true,
    avatar: true,
    permissions: true,
    user: true,
  },
  message: {
    id: true,
    channelId: true,
    guildId: true,
    content: true,
    author: true,
    member: true,
    attachments: true,
    webhookId: true,
    pinned: true,
  },
  attachment: {
    id: true,
    url: true,
    filename: true,
  },
  channel: {
    id: true,
    guildId: true,
    type: true,
    parentId: true,
    name: true,
  },
  webhook: {
    id: true,
    token: true,
    name: true,
    channelId: true,
  },
  interaction: {
    id: true,
    token: true,
    type: true,
    guildId: true,
    channelId: true,
    user: true,
    member: true,
    message: true,
    data: true,
  },
  voiceState: {
    guildId: true,
    channelId: true,
    userId: true,
  },
  guild: {
    id: true,
    name: true,
    systemChannelId: true,
  },
} as const;

export type SentinelRawBot = Bot<CompleteDesiredProperties<typeof SENTINEL_DESIRED_PROPERTIES>>;

/**
 * Adaptateur Discord de production adossé à `@discordeno/bot` v21.
 */
export class DiscordenoAdapter implements DiscordAdapter {
  #bot?: SentinelRawBot;

  attachBot(bot: SentinelRawBot): void {
    this.#bot = bot;
  }

  get bot(): SentinelRawBot {
    if (!this.#bot) throw new Error("Discordeno bot instance not attached yet.");
    return this.#bot;
  }

  async addRole(guildId: string, userId: string, roleId: string, reason?: string): Promise<void> {
    await this.bot.helpers.addRole(guildId, userId, roleId, reason);
  }

  async removeRole(
    guildId: string,
    userId: string,
    roleId: string,
    reason?: string,
  ): Promise<void> {
    await this.bot.helpers.removeRole(guildId, userId, roleId, reason);
  }

  #mapEmbeds(embeds?: SendChannelMessageOptions["embeds"]) {
    return embeds?.map((e) => ({
      author: e.author
        ? { name: e.author.name, url: e.author.url, iconUrl: e.author.iconUrl }
        : undefined,
      title: e.title,
      description: e.description,
      url: e.url,
      color: e.color,
      image: e.imageUrl ? { url: e.imageUrl } : undefined,
      thumbnail: e.thumbnailUrl ? { url: e.thumbnailUrl } : undefined,
      footer: e.footerText ? { text: e.footerText } : undefined,
      timestamp: e.timestampIso,
    }));
  }

  #mapFiles(files?: SendChannelMessageOptions["files"]) {
    return files?.map((f) => ({
      name: f.name,
      blob: new Blob(
        [typeof f.content === "string" ? f.content : new Uint8Array(f.content)],
        { type: f.contentType },
      ),
    }));
  }

  async sendMessage(channelId: string, options: SendChannelMessageOptions): Promise<string> {
    const msg = await this.bot.helpers.sendMessage(channelId, {
      content: options.content,
      embeds: this.#mapEmbeds(options.embeds),
      components: buildComponents({
        buttons: options.buttons,
        selectMenu: options.selectMenu,
      }),
      files: this.#mapFiles(options.files),
      messageReference: options.replyToMessageId
        ? { messageId: options.replyToMessageId, failIfNotExists: false }
        : undefined,
      allowedMentions: {
        parse: [],
        roles: (options.allowRoleMentionIds ?? []).map((id) => BigInt(id)),
      },
    });
    return msg.id.toString();
  }

  async deleteMessage(channelId: string, messageId: string, reason?: string): Promise<void> {
    await this.bot.helpers.deleteMessage(channelId, messageId, reason);
  }

  async suppressMessageEmbeds(channelId: string, messageId: string): Promise<void> {
    await this.bot.helpers.editMessage(channelId, messageId, {
      flags: MessageFlags.SuppressEmbeds,
    });
  }

  async crosspostIfAnnouncementChannel(channelId: string, messageId: string): Promise<boolean> {
    const ch = await this.bot.helpers.getChannel(channelId);
    if (ch.type !== ChannelTypes.GuildAnnouncement) return false;
    await this.bot.helpers.publishMessage(channelId, messageId);
    return true;
  }

  async ensureChannelWebhook(channelId: string): Promise<CachedChannelWebhook> {
    const existing = await this.bot.helpers.getChannelWebhooks(channelId);
    const found = existing.find((w) => w.name === "Sentinel Link Fixer" && Boolean(w.token));
    if (found && found.token) {
      return { id: found.id.toString(), token: found.token };
    }
    const created = await this.bot.helpers.createWebhook(channelId, {
      name: "Sentinel Link Fixer",
    });
    if (!created.token) {
      throw new Error("Discord failed to return a webhook token on creation.");
    }
    return { id: created.id.toString(), token: created.token };
  }

  async executeRepostWebhook(params: {
    webhook: CachedChannelWebhook;
    threadId?: string;
    username: string;
    avatarUrl?: string;
    content?: string;
    embeds?: SendChannelMessageOptions["embeds"];
    files?: SendChannelMessageOptions["files"];
    buttons?: BotButtonSpec[];
  }): Promise<string> {
    const msg = await this.bot.helpers.executeWebhook(params.webhook.id, params.webhook.token, {
      wait: true,
      threadId: params.threadId,
      username: params.username,
      avatarUrl: params.avatarUrl,
      content: params.content,
      embeds: this.#mapEmbeds(params.embeds),
      files: this.#mapFiles(params.files),
      allowedMentions: { parse: [] },
      components: buildComponents({ buttons: params.buttons }),
    });
    return msg?.id?.toString() ?? "";
  }

  async replyInteraction(params: {
    interactionId: string;
    interactionToken: string;
    content?: string;
    embeds?: SendChannelMessageOptions["embeds"];
    buttons?: BotButtonSpec[];
    ephemeral?: boolean;
  }): Promise<void> {
    await this.bot.helpers.sendInteractionResponse(params.interactionId, params.interactionToken, {
      type: InteractionResponseTypes.ChannelMessageWithSource,
      data: {
        content: params.content,
        embeds: this.#mapEmbeds(params.embeds),
        components: buildComponents({ buttons: params.buttons }),
        flags: params.ephemeral ? MessageFlags.Ephemeral : undefined,
      },
    });
  }

  async deferInteraction(params: {
    interactionId: string;
    interactionToken: string;
    ephemeral?: boolean;
  }): Promise<void> {
    await this.bot.helpers.sendInteractionResponse(params.interactionId, params.interactionToken, {
      type: InteractionResponseTypes.DeferredChannelMessageWithSource,
      data: {
        flags: params.ephemeral ? MessageFlags.Ephemeral : undefined,
      },
    });
  }

  async editDeferredInteraction(params: {
    interactionToken: string;
    content?: string;
    embeds?: SendChannelMessageOptions["embeds"];
    files?: SendChannelMessageOptions["files"];
    buttons?: BotButtonSpec[];
  }): Promise<void> {
    await this.bot.helpers.editOriginalInteractionResponse(params.interactionToken, {
      content: params.content,
      embeds: this.#mapEmbeds(params.embeds),
      files: this.#mapFiles(params.files),
      components: buildComponents({ buttons: params.buttons }),
    });
  }

  async openModal(params: {
    interactionId: string;
    interactionToken: string;
    customId: string;
    title: string;
    fields: ModalFieldSpec[];
    fileUpload?: ModalFileUploadSpec;
    footerNote?: string;
  }): Promise<void> {
    if (params.fileUpload) {
      const labelComponents: Array<Record<string, unknown>> = params.fields.map((field) => ({
        type: 18, // LABEL
        label: field.label.slice(0, 45),
        component: {
          type: MessageComponentTypes.InputText,
          custom_id: field.customId,
          style: field.style === "paragraph" ? TextStyles.Paragraph : TextStyles.Short,
          required: field.required ?? true,
          ...(field.placeholder ? { placeholder: field.placeholder.slice(0, 100) } : {}),
        },
      }));

      labelComponents.push({
        type: 18, // LABEL
        label: params.fileUpload.label.slice(0, 45),
        ...(params.fileUpload.description
          ? { description: params.fileUpload.description.slice(0, 100) }
          : {}),
        component: {
          type: 19, // FILE_UPLOAD
          custom_id: params.fileUpload.customId,
          min_values: params.fileUpload.required ? 1 : 0,
          max_values: params.fileUpload.maxValues ?? 5,
          required: params.fileUpload.required ?? false,
        },
      });

      if (params.footerNote) {
        labelComponents.push({
          type: 10, // TEXT_DISPLAY en bas de la modale
          content: params.footerNote.slice(0, 1000),
        });
      }

      await this.bot.rest.post(
        this.bot.rest.routes.interactions.responses.callback(
          params.interactionId,
          params.interactionToken,
        ),
        {
          body: {
            type: InteractionResponseTypes.Modal,
            data: {
              custom_id: params.customId,
              title: params.title.slice(0, 45),
              components: labelComponents,
            },
          },
        },
      );
      return;
    }

    const components: MessageComponents = params.fields.map((field) => ({
      type: MessageComponentTypes.ActionRow,
      components: [
        {
          type: MessageComponentTypes.InputText,
          customId: field.customId,
          label: field.label,
          style: field.style === "paragraph" ? TextStyles.Paragraph : TextStyles.Short,
          required: field.required ?? true,
          placeholder: field.placeholder,
        },
      ],
    }));

    await this.bot.helpers.sendInteractionResponse(params.interactionId, params.interactionToken, {
      type: InteractionResponseTypes.Modal,
      data: {
        customId: params.customId,
        title: params.title,
        components,
      },
    });
  }

  async createPrivateTicketThread(params: {
    parentChannelId: string;
    name: string;
    invitable?: boolean;
  }): Promise<string> {
    const thread = await this.bot.helpers.startThreadWithoutMessage(params.parentChannelId, {
      name: params.name,
      autoArchiveDuration: 1440,
      type: ChannelTypes.PrivateThread,
      invitable: params.invitable ?? false,
    });
    return thread.id.toString();
  }

  async addThreadMember(threadId: string, userId: string): Promise<void> {
    await this.bot.helpers.addThreadMember(threadId, userId);
  }

  async removeThreadMember(threadId: string, userId: string): Promise<void> {
    await this.bot.helpers.removeThreadMember(threadId, userId);
  }

  async fetchThreadTranscriptMessages(threadId: string): Promise<TranscriptMessage[]> {
    const rawMessages = await this.bot.helpers.getMessages(threadId, { limit: 100 });
    return rawMessages
      .slice()
      .reverse()
      .map((m) => {
        const createdMs = Number(m.id >> 22n) + 1420070400000;
        return {
          id: m.id.toString(),
          authorId: m.author.id.toString(),
          authorTag: m.author.globalName ?? m.author.username,
          content: m.content,
          createdAtIso: new Date(createdMs).toISOString(),
          attachments: (m.attachments ?? []).map((a) => a.url),
        };
      });
  }

  async archiveAndLockThread(threadId: string): Promise<void> {
    await this.bot.helpers.editChannel(threadId, {
      archived: true,
      locked: true,
    });
  }

  async timeoutMember(
    guildId: string,
    userId: string,
    durationMs: number,
    reason?: string,
  ): Promise<void> {
    await this.bot.helpers.editMember(
      guildId,
      userId,
      { communicationDisabledUntil: new Date(Date.now() + durationMs).toISOString() },
      reason,
    );
  }

  async kickMember(guildId: string, userId: string, reason?: string): Promise<void> {
    await this.bot.helpers.kickMember(guildId, userId, reason);
  }

  async banMember(
    guildId: string,
    userId: string,
    reason?: string,
    deleteMessageSeconds?: number,
  ): Promise<void> {
    await this.bot.helpers.banMember(
      guildId,
      userId,
      deleteMessageSeconds && deleteMessageSeconds > 0
        ? { deleteMessageSeconds: Math.min(604800, deleteMessageSeconds) }
        : undefined,
      reason,
    );
  }

  async sendDirectMessage(userId: string, content: string): Promise<void> {
    const dmChannel = await this.bot.helpers.getDmChannel(userId);
    await this.bot.helpers.sendMessage(dmChannel.id, { content });
  }

  async editMessage(
    channelId: string,
    messageId: string,
    options: Pick<SendChannelMessageOptions, "content" | "embeds" | "buttons">,
  ): Promise<void> {
    await this.bot.helpers.editMessage(channelId, messageId, {
      content: options.content,
      embeds: this.#mapEmbeds(options.embeds),
      components: buildComponents({ buttons: options.buttons }),
    });
  }

  async createVoiceChannel(params: {
    guildId: string;
    name: string;
    parentCategoryId?: string;
  }): Promise<string> {
    const ch = await this.bot.helpers.createChannel(params.guildId, {
      name: params.name,
      type: ChannelTypes.GuildVoice,
      parentId: params.parentCategoryId,
    });
    return ch.id.toString();
  }

  async moveMemberVoiceChannel(
    guildId: string,
    userId: string,
    channelId: string,
  ): Promise<void> {
    await this.bot.helpers.editMember(guildId, userId, { channelId });
  }

  async renameVoiceChannel(channelId: string, name: string): Promise<void> {
    await this.bot.helpers.editChannel(channelId, { name: name.slice(0, 100) });
  }

  async setVoiceChannelStatus(channelId: string, status: string): Promise<void> {
    await this.bot.rest.put(`/channels/${channelId}/voice-status`, {
      body: { status: status.slice(0, 500) },
    });
  }

  async setVoiceChannelLimit(channelId: string, userLimit: number): Promise<void> {
    await this.bot.helpers.editChannel(channelId, {
      userLimit: Math.max(0, Math.min(99, Math.trunc(userLimit))),
    });
  }

  async setVoiceChannelLocked(
    guildId: string,
    channelId: string,
    locked: boolean,
  ): Promise<void> {
    if (locked) {
      await this.bot.helpers.editChannelPermissionOverrides(channelId, {
        id: this.bot.id,
        type: OverwriteTypes.Member,
        allow: [
          "VIEW_CHANNEL",
          "CONNECT",
          "MANAGE_CHANNELS",
          "MOVE_MEMBERS",
          "SEND_MESSAGES",
        ],
        deny: [],
      }).catch(() => {});
    }
    await this.bot.helpers.editChannelPermissionOverrides(channelId, {
      id: BigInt(guildId),
      type: OverwriteTypes.Role,
      deny: locked ? ["CONNECT"] : [],
      allow: [],
    });
  }

  async disconnectVoiceMember(guildId: string, userId: string): Promise<void> {
    await this.bot.helpers.editMember(guildId, userId, { channelId: null });
  }

  async banMemberFromVoiceChannel(
    guildId: string,
    channelId: string,
    userId: string,
  ): Promise<void> {
    await this.disconnectVoiceMember(guildId, userId).catch(() => {});
    await this.bot.helpers.editChannelPermissionOverrides(channelId, {
      id: BigInt(userId),
      type: OverwriteTypes.Member,
      deny: ["CONNECT"],
    });
  }

  async deleteChannel(channelId: string, reason?: string): Promise<void> {
    await this.bot.helpers.deleteChannel(channelId, reason);
  }

  async findWelcomeChannelId(
    guildId: string,
    systemChannelId?: string,
  ): Promise<string | undefined> {
    if (systemChannelId) return systemChannelId;
    const channels = await this.bot.helpers.getChannels(guildId).catch(() => []);
    const firstText = channels.find((c) => c.type === ChannelTypes.GuildText);
    return firstText?.id.toString();
  }

  async purgeChannelMessages(params: {
    channelId: string;
    limit?: number;
    includePinned?: boolean;
  }): Promise<number> {
    const maxToDelete = params.limit ? Math.min(100, Math.max(1, params.limit)) : 1000;
    const fourteenDaysThresholdMs = Date.now() - (14 * 86_400_000 - 60_000);
    let deleted = 0;
    let before: string | undefined;

    while (deleted < maxToDelete) {
      const batch = await this.bot.helpers.getMessages(params.channelId, {
        limit: 100,
        before,
      });
      if (batch.length === 0) break;

      const oldestId = batch[batch.length - 1].id.toString();
      const eligible = params.includePinned ? batch : batch.filter((m) => !m.pinned);
      const remaining = maxToDelete - deleted;
      const toDelete = eligible.slice(0, remaining);

      const recentIds: string[] = [];
      const oldIds: string[] = [];

      for (const msg of toDelete) {
        const createdMs = Number(msg.id >> 22n) + 1420070400000;
        if (createdMs > fourteenDaysThresholdMs) {
          recentIds.push(msg.id.toString());
        } else {
          oldIds.push(msg.id.toString());
        }
      }

      if (recentIds.length >= 2) {
        await this.bot.helpers.deleteMessages(params.channelId, recentIds, "Sentinel /clear");
        deleted += recentIds.length;
      } else if (recentIds.length === 1) {
        await this.bot.helpers.deleteMessage(params.channelId, recentIds[0], "Sentinel /clear");
        deleted += 1;
      }

      for (const oldId of oldIds) {
        await this.bot.helpers.deleteMessage(params.channelId, oldId, "Sentinel /clear");
        deleted += 1;
      }

      if (batch.length < 100 || toDelete.length === 0) break;
      before = oldestId;
    }

    return deleted;
  }
}

const ADMINISTRATOR_PERMISSION_BIT = 8n;
const MANAGE_GUILD_PERMISSION_BIT = 32n;

/**
 * Construit et connecte l'instance `@discordeno/bot` v21 au moteur métier `SentinelBotEngine`.
 */
export function createSentinelDiscordenoBot(params: {
  token: string;
  applicationId: string;
  devGuildId?: string;
  enablePresenceIntent?: boolean;
  bus?: RuntimeCoordBus;
  adapter: DiscordenoAdapter;
  engine: SentinelBotEngine;
  store: SentinelStore;
  logger: Logger;
}): SentinelRawBot {
  const {
    token,
    applicationId,
    devGuildId,
    enablePresenceIntent,
    bus,
    adapter,
    engine,
    store,
    logger,
  } = params;
  const lastPresenceSyncByGuild = new Map<string, number>();

  const normalizePresenceStatus = (rawStatus: unknown): GuildPresenceStatus => {
    if (rawStatus === PresenceStatus.online || rawStatus === "online") return "online";
    if (rawStatus === PresenceStatus.dnd || rawStatus === "dnd") return "dnd";
    if (rawStatus === PresenceStatus.idle || rawStatus === "idle") return "idle";
    return "offline";
  };

  const voiceChannelByMember = new Map<string, string>();
  const knownGuildIds = new Set<string>();
  let commandsSynced = false;

  const baseIntents = GatewayIntents.Guilds |
    GatewayIntents.GuildMembers |
    GatewayIntents.GuildMessages |
    GatewayIntents.MessageContent |
    GatewayIntents.GuildVoiceStates;

  const bot = createBot({
    token,
    applicationId: BigInt(applicationId),
    intents: enablePresenceIntent ? baseIntents | GatewayIntents.GuildPresences : baseIntents,
    desiredProperties: SENTINEL_DESIRED_PROPERTIES,
    events: {
      raw: async (payload) => {
        if (!bus || !payload.d) return;
        try {
          if (
            payload.t === "CHANNEL_CREATE" ||
            payload.t === "CHANNEL_UPDATE" ||
            payload.t === "CHANNEL_DELETE" ||
            payload.t === "GUILD_ROLE_CREATE" ||
            payload.t === "GUILD_ROLE_UPDATE" ||
            payload.t === "GUILD_ROLE_DELETE" ||
            payload.t === "GUILD_MEMBER_ADD" ||
            payload.t === "GUILD_MEMBER_UPDATE" ||
            payload.t === "GUILD_MEMBER_REMOVE"
          ) {
            const ev = payload.d as { guild_id?: string };
            if (ev.guild_id) {
              await bus.publishEvent({
                type: "dashboard.sync",
                guildId: ev.guild_id,
                scope: "overview",
              });
            }
            return;
          }

          if (payload.t === "PRESENCE_UPDATE") {
            const p = payload.d as {
              guild_id?: string;
              user?: { id?: string };
              status?: unknown;
            };
            const guildId = p.guild_id;
            const userId = p.user?.id;
            if (!guildId || !userId || p.status === undefined) return;
            const st = normalizePresenceStatus(p.status);
            await bus.updateGuildMemberPresence(guildId, userId, st);
            const now = Date.now();
            const lastSync = lastPresenceSyncByGuild.get(guildId) ?? 0;
            if (now - lastSync >= 2_000) {
              lastPresenceSyncByGuild.set(guildId, now);
              await bus.publishEvent({
                type: "dashboard.sync",
                guildId,
                scope: "overview",
              });
            }
            return;
          }

          if (payload.t !== "GUILD_CREATE") return;
          const d = payload.d as {
            id?: string;
            presences?: Array<{ user?: { id?: string }; status?: unknown }>;
            voice_states?: Array<{ user_id?: string; channel_id?: string | null }>;
          };
          const guildId = d.id;
          if (!guildId) return;

          const presencesMap: Record<string, GuildPresenceStatus> = {
            [applicationId]: "online",
          };
          if (Array.isArray(d.presences)) {
            for (const p of d.presences) {
              const uid = p.user?.id;
              if (!uid) continue;
              const st = normalizePresenceStatus(p.status);
              if (st !== "offline") {
                presencesMap[uid] = st;
              }
            }
          }
          await bus.setGuildPresences(guildId, presencesMap);

          if (Array.isArray(d.voice_states)) {
            const voiceMap: Record<string, string> = {};
            for (const vs of d.voice_states) {
              if (vs.user_id && vs.channel_id) {
                voiceMap[vs.user_id] = vs.channel_id;
                voiceChannelByMember.set(`${guildId}:${vs.user_id}`, vs.channel_id);
              }
            }
            await bus.setGuildVoiceStates(guildId, voiceMap);
          }

          await bus.publishEvent({ type: "dashboard.sync", guildId, scope: "overview" });
        } catch {
          // Ne pas perturber le gateway si Redis est indisponible
        }
      },

      ready: async ({ shardId, user, guilds }) => {
        for (const gId of guilds) {
          const guildIdStr = gId.toString();
          knownGuildIds.add(guildIdStr);
          if (bus) {
            await bus.updateGuildMemberPresence(guildIdStr, user.id.toString(), "online")
              .catch(() => {});
            await bus.publishEvent({
              type: "dashboard.sync",
              guildId: guildIdStr,
              scope: "overview",
            }).catch(() => {});
          }
        }
        logger.info("Discord Gateway shard ready", {
          shardId,
          botUser: user.username,
          guildCount: guilds.length,
        });
        if (!commandsSynced) {
          commandsSynced = true;
          try {
            if (devGuildId) {
              await bot.helpers.upsertGuildApplicationCommands(devGuildId, SENTINEL_SLASH_COMMANDS);
              logger.info("Synced Slash Commands to dev guild", { devGuildId });
            } else {
              await bot.helpers.upsertGlobalApplicationCommands(SENTINEL_SLASH_COMMANDS);
              logger.info("Synced Global Slash Commands");
            }
          } catch (err) {
            commandsSynced = false;
            logger.error("Failed to sync Slash Commands", {
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }
      },

      guildMemberRemove: async (user, guildId) => {
        try {
          const guildIdStr = guildId.toString();
          const userId = user.id.toString();
          const username = user.globalName ?? user.username;
          voiceChannelByMember.delete(`${guildIdStr}:${userId}`);
          if (bus) {
            await bus.updateGuildMemberPresence(guildIdStr, userId, "offline").catch(() => {});
            await bus.updateGuildVoiceState(guildIdStr, userId, undefined).catch(() => {});
            await bus.publishEvent({
              type: "dashboard.sync",
              guildId: guildIdStr,
              scope: "overview",
            }).catch(() => {});
          }
          await engine.handleMemberLeave({
            guildId: guildIdStr,
            userId,
            username,
          });
        } catch (err) {
          logger.error("Error in guildMemberRemove handler", {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      },

      guildMemberAdd: async (member, user) => {
        try {
          await engine.handleMemberJoin({
            guildId: member.guildId.toString(),
            userId: user.id.toString(),
            username: user.username,
            hasCustomAvatar: Boolean(user.avatar || member.avatar),
            isBot: Boolean(user.toggles?.bot),
          });
        } catch (err) {
          logger.error("Error in guildMemberAdd handler", {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      },

      messageCreate: async (message) => {
        if (!message.guildId || message.author.toggles?.bot || message.webhookId) return;
        try {
          const ch = await bot.helpers.getChannel(message.channelId).catch(() => undefined);
          const isThread = ch
            ? ch.type === ChannelTypes.PublicThread ||
              ch.type === ChannelTypes.PrivateThread ||
              ch.type === ChannelTypes.AnnouncementThread
            : false;

          const displayName = message.member?.nick ?? message.author.globalName ??
            message.author.username;

          const cfg = await store.getGuildConfig(message.guildId.toString());
          const memberRoles = message.member?.roles ?? [];
          const isStaff = cfg.staffRoleId
            ? memberRoles.some((r) => r.toString() === cfg.staffRoleId)
            : false;

          await engine.handleMessageCreate({
            guildId: message.guildId.toString(),
            channelId: message.channelId.toString(),
            parentChannelId: ch?.parentId?.toString(),
            isThread,
            messageId: message.id.toString(),
            authorId: message.author.id.toString(),
            authorDisplayName: displayName,
            authorAvatarUrl: buildAvatarUrl(message.author.id, message.author.avatar),
            isBot: Boolean(message.author.toggles?.bot),
            isWebhook: Boolean(message.webhookId),
            isStaff,
            content: message.content,
            hasAttachments: (message.attachments?.length ?? 0) > 0,
          });
        } catch (err) {
          logger.error("Error in messageCreate handler", {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      },

      voiceStateUpdate: async (voiceState) => {
        try {
          const guildId = voiceState.guildId.toString();
          const userId = voiceState.userId.toString();
          const key = `${guildId}:${userId}`;
          const oldChannelId = voiceChannelByMember.get(key);
          const newChannelId = voiceState.channelId?.toString();

          if (newChannelId) {
            voiceChannelByMember.set(key, newChannelId);
          } else {
            voiceChannelByMember.delete(key);
          }

          if (oldChannelId === newChannelId) return;

          if (bus) {
            await bus.updateGuildVoiceState(guildId, userId, newChannelId).catch(() => {});
            await bus.publishEvent({
              type: "dashboard.sync",
              guildId,
              scope: "overview",
            }).catch(() => {});
          }

          const user = await bot.helpers.getUser(voiceState.userId).catch(() => undefined);
          const username = user?.globalName ?? user?.username ?? userId;

          await engine.handleVoiceStateUpdate({
            guildId,
            userId,
            username,
            oldChannelId,
            newChannelId,
          });
        } catch (err) {
          logger.error("Error in voiceStateUpdate handler", {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      },

      guildCreate: async (guild) => {
        const guildId = guild.id.toString();
        if (knownGuildIds.has(guildId)) return;
        knownGuildIds.add(guildId);
        try {
          await engine.handleGuildJoin({
            guildId,
            guildName: guild.name,
            systemChannelId: guild.systemChannelId?.toString(),
          });
        } catch (err) {
          logger.error("Error in guildCreate handler", {
            guildId,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      },

      guildUnavailable: (id) => {
        logger.warn("Guild temporarily unavailable (Discord outage) — keeping data intact", {
          guildId: id.toString(),
        });
      },

      guildDelete: async (id) => {
        const guildId = id.toString();
        knownGuildIds.delete(guildId);
        lastPresenceSyncByGuild.delete(guildId);
        const prefix = `${guildId}:`;
        for (const key of voiceChannelByMember.keys()) {
          if (key.startsWith(prefix)) {
            voiceChannelByMember.delete(key);
          }
        }
        try {
          await engine.handleGuildLeave(guildId);
        } catch (err) {
          logger.error("Error in guildDelete handler", {
            guildId,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      },

      interactionCreate: async (interaction) => {
        try {
          const guildId = interaction.guildId?.toString();
          const channelId = interaction.channelId?.toString() ?? "";
          const userId = interaction.user.id.toString();
          const username = interaction.user.globalName ?? interaction.user.username;

          let isStaff = false;
          if (guildId) {
            const permBits = interaction.member?.permissions?.bitfield ?? 0n;
            const hasAdminBit = (permBits & ADMINISTRATOR_PERMISSION_BIT) !== 0n ||
              (permBits & MANAGE_GUILD_PERMISSION_BIT) !== 0n;
            const cfg = await store.getGuildConfig(guildId);
            const hasStaffRole = cfg.staffRoleId
              ? (interaction.member?.roles ?? []).some((r) => r.toString() === cfg.staffRoleId)
              : false;
            isStaff = hasAdminBit || hasStaffRole;
          }

          if (interaction.type === InteractionTypes.ApplicationCommand && interaction.data) {
            let subcommand: string | undefined;
            const flatOptions: Record<string, string | number | boolean | undefined> = {};

            for (const opt of interaction.data.options ?? []) {
              if (opt.type === ApplicationCommandOptionTypes.SubCommand) {
                subcommand = opt.name;
                for (const subOpt of opt.options ?? []) {
                  flatOptions[subOpt.name] = subOpt.value;
                }
              } else {
                flatOptions[opt.name] = opt.value;
              }
            }

            await engine.handleSlashCommand({
              interactionId: interaction.id.toString(),
              interactionToken: interaction.token,
              guildId,
              channelId,
              userId,
              username,
              isAdminOrStaff: isStaff,
              commandName: interaction.data.name,
              subcommand,
              options: flatOptions,
            });
            return;
          }

          if (
            interaction.type === InteractionTypes.MessageComponent && interaction.data?.customId
          ) {
            await engine.handleButtonInteraction({
              interactionId: interaction.id.toString(),
              interactionToken: interaction.token,
              guildId,
              channelId,
              messageId: interaction.message?.id?.toString(),
              userId,
              username,
              isStaff,
              customId: interaction.data.customId,
              selectedValues: interaction.data.values,
            });
            return;
          }

          if (interaction.type === InteractionTypes.ModalSubmit && interaction.data?.customId) {
            const fields: Record<string, string> = {};
            for (const row of interaction.data.components ?? []) {
              const rawRow = row as unknown as {
                component?: { customId?: string; custom_id?: string; value?: unknown };
                components?: Array<{ customId?: string; custom_id?: string; value?: unknown }>;
              };
              const singleComp = rawRow.component;
              const singleId = singleComp?.customId ?? singleComp?.custom_id;
              if (singleId && typeof singleComp?.value === "string") {
                fields[singleId] = singleComp.value;
              }
              for (const comp of rawRow.components ?? []) {
                const compId = comp.customId ?? comp.custom_id;
                if (compId && typeof comp.value === "string") {
                  fields[compId] = comp.value;
                }
              }
            }

            const attachments: Array<{ filename: string; url: string; contentType?: string }> = [];
            const resolvedAtts = interaction.data.resolved?.attachments;
            if (resolvedAtts) {
              const values = resolvedAtts instanceof Map
                ? Array.from(resolvedAtts.values())
                : Object.values(resolvedAtts);
              for (const rawAtt of values) {
                const att = rawAtt as {
                  url?: string;
                  filename?: string;
                  contentType?: string;
                  content_type?: string;
                };
                if (att && typeof att.url === "string") {
                  attachments.push({
                    filename: att.filename ?? "fichier",
                    url: att.url,
                    contentType: att.contentType ?? att.content_type,
                  });
                }
              }
            }

            await engine.handleModalSubmit({
              interactionId: interaction.id.toString(),
              interactionToken: interaction.token,
              guildId,
              channelId,
              userId,
              username,
              isStaff,
              customId: interaction.data.customId,
              fields,
              attachments: attachments.length > 0 ? attachments : undefined,
            });
          }
        } catch (err) {
          logger.error("Error in interactionCreate handler", {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      },

      presenceUpdate: async (presence) => {
        if (!bus) return;
        try {
          const guildId = presence.guildId?.toString();
          const userId = presence.user?.id?.toString();
          const rawStatus = presence.status;
          if (!guildId || !userId || rawStatus === undefined) return;
          const status = normalizePresenceStatus(rawStatus);
          await bus.updateGuildMemberPresence(guildId, userId, status);
          const now = Date.now();
          const lastSync = lastPresenceSyncByGuild.get(guildId) ?? 0;
          if (now - lastSync >= 3_000) {
            lastPresenceSyncByGuild.set(guildId, now);
            await bus.publishEvent({
              type: "dashboard.sync",
              guildId,
              scope: "overview",
            });
          }
        } catch {
          // Ne pas perturber le gateway si Redis est momentanément indisponible
        }
      },
    },
  });

  adapter.attachBot(bot);
  return bot;
}
