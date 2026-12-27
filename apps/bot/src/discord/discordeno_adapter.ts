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
  TextStyles,
} from "@discordeno/bot";
import type {
  CachedChannelWebhook,
  Logger,
  SentinelStore,
  TranscriptMessage,
} from "@sentinel/shared";
import { SENTINEL_SLASH_COMMANDS } from "../commands/definitions.ts";
import type { SentinelBotEngine } from "../engine.ts";
import type {
  BotButtonSpec,
  DiscordAdapter,
  ModalFieldSpec,
  SendChannelMessageOptions,
} from "./adapter.ts";

const BUTTON_STYLE_MAP: Record<BotButtonSpec["style"], ButtonStyles> = {
  primary: ButtonStyles.Primary,
  secondary: ButtonStyles.Secondary,
  success: ButtonStyles.Success,
  danger: ButtonStyles.Danger,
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
    const btns = options.buttons.slice(0, 5).map((b) => ({
      type: MessageComponentTypes.Button as const,
      customId: b.customId,
      label: b.label,
      style: BUTTON_STYLE_MAP[b.style],
      emoji: b.emojiName ? { name: b.emojiName } : undefined,
    }));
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

  async sendMessage(channelId: string, options: SendChannelMessageOptions): Promise<string> {
    const msg = await this.bot.helpers.sendMessage(channelId, {
      content: options.content,
      embeds: options.embeds?.map((e) => ({
        title: e.title,
        description: e.description,
        url: e.url,
        color: e.color,
        image: e.imageUrl ? { url: e.imageUrl } : undefined,
        footer: e.footerText ? { text: e.footerText } : undefined,
        timestamp: e.timestampIso,
      })),
      components: buildComponents({
        buttons: options.buttons,
        selectMenu: options.selectMenu,
      }),
      files: options.files?.map((f) => ({
        name: f.name,
        blob: new Blob([f.content], { type: f.contentType }),
      })),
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
    content: string;
    buttons?: BotButtonSpec[];
  }): Promise<string> {
    const msg = await this.bot.helpers.executeWebhook(params.webhook.id, params.webhook.token, {
      wait: true,
      threadId: params.threadId,
      username: params.username,
      avatarUrl: params.avatarUrl,
      content: params.content,
      allowedMentions: { parse: [] },
      components: buildComponents({ buttons: params.buttons }),
    });
    return msg?.id?.toString() ?? "";
  }

  async replyInteraction(params: {
    interactionId: string;
    interactionToken: string;
    content: string;
    ephemeral?: boolean;
  }): Promise<void> {
    await this.bot.helpers.sendInteractionResponse(params.interactionId, params.interactionToken, {
      type: InteractionResponseTypes.ChannelMessageWithSource,
      data: {
        content: params.content,
        flags: params.ephemeral ? MessageFlags.Ephemeral : undefined,
      },
    });
  }

  async openModal(params: {
    interactionId: string;
    interactionToken: string;
    customId: string;
    title: string;
    fields: ModalFieldSpec[];
  }): Promise<void> {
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
  adapter: DiscordenoAdapter;
  engine: SentinelBotEngine;
  store: SentinelStore;
  logger: Logger;
}): SentinelRawBot {
  const { token, applicationId, devGuildId, adapter, engine, store, logger } = params;

  const bot = createBot({
    token,
    applicationId: BigInt(applicationId),
    intents: GatewayIntents.Guilds |
      GatewayIntents.GuildMembers |
      GatewayIntents.GuildMessages |
      GatewayIntents.MessageContent,
    desiredProperties: SENTINEL_DESIRED_PROPERTIES,
    events: {
      ready: async ({ shardId, user }) => {
        logger.info("Discord Gateway shard ready", {
          shardId,
          botUser: user.username,
        });
        try {
          if (devGuildId) {
            await bot.helpers.upsertGuildApplicationCommands(devGuildId, SENTINEL_SLASH_COMMANDS);
            logger.info("Synced Slash Commands to dev guild", { devGuildId });
          } else {
            await bot.helpers.upsertGlobalApplicationCommands(SENTINEL_SLASH_COMMANDS);
            logger.info("Synced Global Slash Commands");
          }
        } catch (err) {
          logger.error("Failed to sync Slash Commands", {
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
            content: message.content,
            hasAttachments: (message.attachments?.length ?? 0) > 0,
          });
        } catch (err) {
          logger.error("Error in messageCreate handler", {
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
              for (const comp of row.components ?? []) {
                if (comp.customId && typeof comp.value === "string") {
                  fields[comp.customId] = comp.value;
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
            });
          }
        } catch (err) {
          logger.error("Error in interactionCreate handler", {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      },
    },
  });

  adapter.attachBot(bot);
  return bot;
}
