import {
  type AutomationRule,
  computeFeedItemHash,
  computeSybilAccountHash,
  type DistributedPollRecord,
  formatDurationHuman,
  generateOpaqueToken,
  type GuildConfig,
  type GuildLocale,
  type Logger,
  type ModerationAction,
  normalizeGender,
  normalizeNationality,
  parseBirthDateToIso,
  parseSyndicationFeed,
  type PollDemographicStats,
  renderTemplate,
  type ResolvedSocialEmbed,
  type RuleTriggerType,
  type RuntimeCoordBus,
  type SentinelEvent,
  type SentinelStore,
  StandaloneSocialEmbedService,
} from "@sentinel/shared";
import type {
  BotButtonSpec,
  BotEmbed,
  BotFileAttachment,
  DiscordAdapter,
} from "./discord/adapter.ts";
import { evaluateIncomingMember } from "./modules/gatekeeper/evaluator.ts";

export interface BotEngineDependencies {
  store: SentinelStore;
  bus: RuntimeCoordBus;
  discord: DiscordAdapter;
  portalBaseUrl: string;
  logger: Logger;
  socialEmbedService?: StandaloneSocialEmbedService;
  botOwnerDiscordId?: string;
  oauthSybilPepper?: string;
}

export interface IncomingMemberEvent {
  guildId: string;
  userId: string;
  username: string;
  hasCustomAvatar: boolean;
  isBot: boolean;
}

export interface IncomingMessageEvent {
  guildId?: string;
  channelId: string;
  parentChannelId?: string;
  isThread: boolean;
  messageId: string;
  authorId: string;
  authorDisplayName: string;
  authorAvatarUrl?: string;
  isBot: boolean;
  isWebhook: boolean;
  isStaff?: boolean;
  content: string;
  hasAttachments: boolean;
}

export interface VoiceStateEvent {
  guildId: string;
  userId: string;
  username: string;
  oldChannelId?: string;
  newChannelId?: string;
}

export interface ButtonOrSelectInteractionEvent {
  interactionId: string;
  interactionToken: string;
  guildId?: string;
  channelId: string;
  messageId?: string;
  userId: string;
  username: string;
  isStaff: boolean;
  customId: string;
  selectedValues?: string[];
}

export interface ModalSubmitInteractionEvent {
  interactionId: string;
  interactionToken: string;
  guildId?: string;
  channelId: string;
  userId: string;
  username: string;
  isStaff: boolean;
  customId: string;
  fields: Record<string, string>;
  attachments?: Array<{ filename: string; url: string; contentType?: string }>;
}

export interface SlashCommandInteractionEvent {
  interactionId: string;
  interactionToken: string;
  guildId?: string;
  channelId: string;
  userId: string;
  username: string;
  isAdminOrStaff: boolean;
  commandName: string;
  subcommandGroup?: string;
  subcommand?: string;
  options: Record<string, string | number | boolean | undefined>;
}

/**
 * Moteur métier principal du Bot Discord Sentinel (indépendant du transport WebSocket pour une testabilité à 100 %).
 */
export class SentinelBotEngine {
  readonly #store: SentinelStore;
  readonly #bus: RuntimeCoordBus;
  readonly #discord: DiscordAdapter;
  readonly #portalBaseUrl: string;
  readonly #logger: Logger;
  readonly #socialEmbedService: StandaloneSocialEmbedService;
  readonly #botOwnerDiscordId?: string;
  readonly #oauthSybilPepper: string;
  readonly #pollRefreshTimers = new Map<string, ReturnType<typeof setTimeout>>();
  readonly #lockedDynamicVoiceChannels = new Set<string>();

  constructor(deps: BotEngineDependencies) {
    this.#store = deps.store;
    this.#bus = deps.bus;
    this.#discord = deps.discord;
    this.#portalBaseUrl = deps.portalBaseUrl.replace(/\/+$/, "");
    this.#logger = deps.logger;
    this.#botOwnerDiscordId = deps.botOwnerDiscordId;
    this.#oauthSybilPepper = deps.oauthSybilPepper ?? "sentinel-voter-hash-default";
    this.#socialEmbedService = deps.socialEmbedService ??
      new StandaloneSocialEmbedService({
        bus: deps.bus,
        portalBaseUrl: this.#portalBaseUrl,
      });
  }

  /**
   * Abonne le bot aux événements temps réel émis par le Portail OAuth & Webhooks via Redis Pub/Sub.
   */
  async initSubscriptions(): Promise<void> {
    await this.#bus.subscribeEvents(async (event) => {
      await this.#handleCoordEvent(event);
    });
  }

  async #handleCoordEvent(event: SentinelEvent): Promise<void> {
    if (event.type === "oauth.verified") {
      const cfg = await this.#store.getGuildConfig(event.guildId);
      if (cfg.quarantineRoleId) {
        await this.#discord.removeRole(
          event.guildId,
          event.discordUserId,
          cfg.quarantineRoleId,
          `Verified via OAuth (${event.provider})`,
        );
      }
      if (cfg.verifiedRoleId) {
        await this.#discord.addRole(
          event.guildId,
          event.discordUserId,
          cfg.verifiedRoleId,
          `Verified via OAuth (${event.provider})`,
        );
      }
      if (cfg.modLogChannelId) {
        await this.#discord.sendMessage(cfg.modLogChannelId, {
          embeds: [
            {
              title: "Membre vérifié par OAuth",
              description:
                `Utilisateur : <@${event.discordUserId}> (\`${event.discordUserId}\`)\n` +
                `Fournisseur : **${event.provider.toUpperCase()}**`,
              color: 0x22c55e,
              timestampIso: new Date().toISOString(),
            },
          ],
        });
      }
      return;
    }

    if (event.type === "oauth.sybil_detected") {
      const cfg = await this.#store.getGuildConfig(event.guildId);
      if (cfg.modLogChannelId) {
        await this.#discord.sendMessage(cfg.modLogChannelId, {
          embeds: [
            {
              title: "Alerte Anti-Multicompte (Sybil bloqué)",
              description:
                `Tentative bloquée pour <@${event.discordUserId}> (\`${event.discordUserId}\`).\n` +
                `Le compte **${event.provider.toUpperCase()}** utilisé appartient déjà à <@${event.existingDiscordUserId}> (\`${event.existingDiscordUserId}\`).`,
              color: 0xef4444,
              timestampIso: new Date().toISOString(),
            },
          ],
        });
      }
      return;
    }

    if (event.type === "ticket.action") {
      if (event.action === "claim") {
        await this.#discord.sendMessage(event.threadId, {
          content: `Ce ticket est pris en charge par <@${event.actorUserId}> (via console web).`,
        }).catch(() => {});
      } else if (event.action === "close") {
        await this.#discord.sendMessage(event.threadId, {
          content: `Ticket fermé par <@${event.actorUserId}> via la console web.${
            event.reason ? ` Motif : ${event.reason}` : ""
          }`,
        }).catch(() => {});
        await this.#discord.archiveAndLockThread(event.threadId).catch(() => {});
      } else if (event.action === "reopen") {
        await this.#discord.sendMessage(event.threadId, {
          content: `Ticket rouvert par <@${event.actorUserId}> via la console web.`,
        }).catch(() => {});
      }
      return;
    }

    if (event.type === "news.webhook_received") {
      await this.publishNews({
        guildId: event.guildId,
        channelId: event.channelId,
        title: event.title,
        body: event.body,
        url: event.url,
        imageUrl: event.imageUrl,
        rolePingId: event.rolePingId,
        sourceLabel: event.sourceName,
      });
      return;
    }

    if (event.type === "poll.notify_distribution") {
      await this.notifyDistributionVoteForPoll(event.pollId);
      return;
    }

    if (event.type === "poll.deploy") {
      await this.deployDistributedPoll(event.pollId);
      return;
    }

    if (event.type === "poll.updated" || event.type === "poll.closed") {
      await this.refreshDistributedPoll(event.pollId);
    }
  }

  // ===========================================================================
  // Cycle de vie Serveur (Arrivée -> Lien Dashboard, Départ -> Purge complète)
  // ===========================================================================
  async handleGuildJoin(event: {
    guildId: string;
    guildName: string;
    systemChannelId?: string;
  }): Promise<void> {
    const alreadyConfigured = await this.#store.hasGuildConfig(event.guildId);
    await this.#store.getGuildConfig(event.guildId);
    if (alreadyConfigured) return;

    const targetChannelId = await this.#discord.findWelcomeChannelId(
      event.guildId,
      event.systemChannelId,
    );
    if (!targetChannelId) return;

    const dashboardUrl = `${this.#portalBaseUrl}/dashboard/${event.guildId}`;
    await this.#discord.sendMessage(targetChannelId, {
      embeds: [
        {
          title: `Merci d'avoir ajouté Sentinel sur ${event.guildName} !`,
          description:
            `Configurez la langue, la sécurité anti-raid/OAuth, l'anti-spam, les salons vocaux dynamiques, le Link Fixer et les tickets directement depuis votre panel d'administration :\n\n` +
            `**[Ouvrir le panel d'administration](${dashboardUrl})**\n` +
            `\`${dashboardUrl}\``,
          url: dashboardUrl,
          color: 0x5865f2,
          timestampIso: new Date().toISOString(),
        },
      ],
    });
  }

  async handleGuildLeave(guildId: string): Promise<void> {
    await this.#store.purgeGuildData(guildId);
    await this.#bus.purgeGuildCache(guildId);
    this.#logger.info("Purged all stored data and cache for departed guild", { guildId });
  }

  // ===========================================================================
  // Module A — Gatekeeper & Anti-Raid
  // ===========================================================================
  async handleMemberJoin(event: IncomingMemberEvent): Promise<void> {
    if (event.isBot) return;
    const cfg = await this.#store.getGuildConfig(event.guildId);
    const recentJoins = await this.#bus.recordJoinAndCountWindow(
      event.guildId,
      event.userId,
      cfg.raidWindowSeconds,
    );

    const decision = evaluateIncomingMember({
      userId: event.userId,
      hasCustomAvatar: event.hasCustomAvatar,
      isBot: event.isBot,
      recentJoinsInWindow: recentJoins,
      config: cfg,
    });

    if (decision.autoTriggeredRaid && !cfg.raidModeActive) {
      await this.#store.upsertGuildConfig(event.guildId, { raidModeActive: true });
      this.#logger.warn("Auto-enabled raid mode due to join surge", {
        guildId: event.guildId,
        recentJoins,
      });
    }

    if (decision.action === "allow") {
      if (cfg.verifiedRoleId) {
        await this.#discord.addRole(
          event.guildId,
          event.userId,
          cfg.verifiedRoleId,
          "Gatekeeper checks passed",
        );
      }
      await this.#evaluateEventChains(
        "member_join",
        {
          guildId: event.guildId,
          userId: event.userId,
          username: event.username,
        },
        cfg,
      );
      return;
    }

    if (cfg.quarantineRoleId) {
      await this.#discord.addRole(
        event.guildId,
        event.userId,
        cfg.quarantineRoleId,
        `Gatekeeper quarantine: ${decision.reasons.join(", ")}`,
      );
    }

    if (cfg.modLogChannelId) {
      await this.#discord.sendMessage(cfg.modLogChannelId, {
        embeds: [
          {
            title: decision.autoTriggeredRaid
              ? "Mode Raid activé — Compte mis en quarantaine"
              : "Compte filtré — Quarantaine OAuth requise",
            description:
              `Membre : <@${event.userId}> (\`${event.username}\` / \`${event.userId}\`)\n` +
              `Âge du compte : **${decision.accountAgeDays.toFixed(1)} jours**\n` +
              `Motifs : \`${decision.reasons.join(", ")}\``,
            color: 0xf59e0b,
            timestampIso: new Date().toISOString(),
          },
        ],
      });
    }

    await this.#evaluateEventChains(
      "member_join",
      {
        guildId: event.guildId,
        userId: event.userId,
        username: event.username,
      },
      cfg,
    );
    await this.#bus.publishEvent({
      type: "dashboard.sync",
      guildId: event.guildId,
      scope: "overview",
    }).catch(() => {});
    await this.#evaluateEventChains(
      "member_join_suspect",
      {
        guildId: event.guildId,
        userId: event.userId,
        username: event.username,
      },
      cfg,
    );
  }

  async handleMemberLeave(event: {
    guildId: string;
    userId: string;
    username: string;
  }): Promise<void> {
    const cfg = await this.#store.getGuildConfig(event.guildId);
    await this.#evaluateEventChains(
      "member_leave",
      {
        guildId: event.guildId,
        userId: event.userId,
        username: event.username,
      },
      cfg,
    );
  }

  // ===========================================================================
  // Module C — Anti-Spam + Link Fixer (Webhook Transparent + Repli Pièces Jointes)
  // ===========================================================================
  async handleMessageCreate(event: IncomingMessageEvent): Promise<void> {
    if (!event.guildId || event.isBot || event.isWebhook) return;

    const cfg = await this.#store.getGuildConfig(event.guildId);

    if (cfg.antiSpamEnabled && !event.isStaff) {
      const triggered = await this.#evaluateAutomationRules(event, cfg);
      if (triggered) return;
    }

    if (!event.content.trim() || !cfg.linkFixerEnabled) return;

    const resolved = await this.#socialEmbedService.resolveFromContent(event.content, {
      disabledPlatforms: cfg.disabledLinkRules,
    });
    if (!resolved) return;

    const files: BotFileAttachment[] = resolved.uploadedFiles.map((f) => ({
      name: f.name,
      content: f.data,
      contentType: f.contentType,
    }));

    const commentary = event.content
      .replace(resolved.matchedRawUrl, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    const contentParts = [commentary, resolved.largeVideoCardUrl].filter((s) => Boolean(s));
    const finalContent = contentParts.join("\n") || undefined;

    const MAX_DISCORD_FILES_PER_MESSAGE = 10;
    const firstBatch = files.slice(0, MAX_DISCORD_FILES_PER_MESSAGE);

    // Cas particulier : message contenant un fichier uploadé -> conserver le message et supprimer uniquement l'embed cassé
    if (event.hasAttachments) {
      await this.#discord.suppressMessageEmbeds(event.channelId, event.messageId);
      await this.#discord.sendMessage(event.channelId, {
        content: resolved.largeVideoCardUrl,
        embeds: resolved.largeVideoCardUrl ? undefined : resolved.embeds,
        files: firstBatch.length > 0 ? firstBatch : undefined,
        buttons: this.#buildSocialFooterButtons(resolved, false),
        replyToMessageId: event.messageId,
      });
      for (
        let offset = MAX_DISCORD_FILES_PER_MESSAGE;
        offset < files.length;
        offset += MAX_DISCORD_FILES_PER_MESSAGE
      ) {
        await this.#discord.sendMessage(event.channelId, {
          files: files.slice(offset, offset + MAX_DISCORD_FILES_PER_MESSAGE),
        });
      }
      return;
    }

    const webhookParentChannelId = event.isThread && event.parentChannelId
      ? event.parentChannelId
      : event.channelId;

    let cached = await this.#bus.getCachedWebhook(webhookParentChannelId);
    if (!cached) {
      cached = await this.#discord.ensureChannelWebhook(webhookParentChannelId);
      await this.#bus.setCachedWebhook(webhookParentChannelId, cached);
    }

    const repostId = await this.#discord.executeRepostWebhook({
      webhook: cached,
      threadId: event.isThread ? event.channelId : undefined,
      username: event.authorDisplayName,
      avatarUrl: event.authorAvatarUrl,
      content: finalContent,
      embeds: resolved.largeVideoCardUrl ? undefined : resolved.embeds,
      files: firstBatch.length > 0 ? firstBatch : undefined,
      buttons: this.#buildSocialFooterButtons(resolved, true),
    });

    for (
      let offset = MAX_DISCORD_FILES_PER_MESSAGE;
      offset < files.length;
      offset += MAX_DISCORD_FILES_PER_MESSAGE
    ) {
      await this.#discord.executeRepostWebhook({
        webhook: cached,
        threadId: event.isThread ? event.channelId : undefined,
        username: event.authorDisplayName,
        avatarUrl: event.authorAvatarUrl,
        files: files.slice(offset, offset + MAX_DISCORD_FILES_PER_MESSAGE),
      });
    }

    await this.#bus.recordRepostOwner(repostId, {
      authorId: event.authorId,
      channelId: event.channelId,
    });

    await this.#discord.deleteMessage(
      event.channelId,
      event.messageId,
      "Sentinel Link Fixer transparent repost",
    );
  }

  // ===========================================================================
  // Module F — Salons Vocaux Dynamiques (Join-to-Create)
  // ===========================================================================
  async handleVoiceStateUpdate(event: VoiceStateEvent): Promise<void> {
    if (event.oldChannelId === event.newChannelId) return;

    const cfg = await this.#store.getGuildConfig(event.guildId);

    if (event.oldChannelId) {
      await this.#evaluateEventChains(
        "voice_leave",
        {
          guildId: event.guildId,
          userId: event.userId,
          username: event.username,
          channelId: event.oldChannelId,
        },
        cfg,
      );
      if (await this.#bus.isDynamicVoiceChannel(event.oldChannelId)) {
        const remaining = await this.#bus.trackDynamicVoiceLeave(event.oldChannelId, event.userId);
        if (remaining <= 0) {
          let deleted = false;
          try {
            await this.#discord.deleteChannel(event.oldChannelId, "Dynamic voice channel empty");
            deleted = true;
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (msg.includes("10003") || msg.includes("404") || msg.includes("Unknown Channel")) {
              deleted = true;
            } else {
              this.#logger.warn("Failed to delete empty dynamic voice channel, retrying unlocked", {
                guildId: event.guildId,
                channelId: event.oldChannelId,
                error: msg,
              });
              await this.#discord.setVoiceChannelLocked(event.guildId, event.oldChannelId, false)
                .catch(() => {});
              try {
                await this.#discord.deleteChannel(
                  event.oldChannelId,
                  "Dynamic voice channel empty",
                );
                deleted = true;
              } catch (retryErr) {
                const retryMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
                if (
                  retryMsg.includes("10003") || retryMsg.includes("404") ||
                  retryMsg.includes("Unknown Channel")
                ) {
                  deleted = true;
                } else {
                  this.#logger.error("Dynamic voice channel deletion failed after unlock retry", {
                    guildId: event.guildId,
                    channelId: event.oldChannelId,
                    error: retryMsg,
                  });
                }
              }
            }
          }

          if (deleted) {
            await this.#bus.unregisterDynamicVoiceChannel(event.oldChannelId);
            this.#lockedDynamicVoiceChannels.delete(event.oldChannelId);
            await this.#bus.publishEvent({
              type: "dashboard.sync",
              guildId: event.guildId,
              scope: "overview",
            }).catch(() => {});
          }
        }
      }
    }

    if (event.newChannelId) {
      await this.#evaluateEventChains(
        "voice_join",
        {
          guildId: event.guildId,
          userId: event.userId,
          username: event.username,
          channelId: event.newChannelId,
        },
        cfg,
      );

      if (await this.#bus.isDynamicVoiceChannel(event.newChannelId)) {
        await this.#bus.trackDynamicVoiceJoin(event.newChannelId, event.userId);
        return;
      }

      if (
        cfg.dynamicVoiceEnabled &&
        cfg.dynamicVoiceLobbyChannelId &&
        event.newChannelId === cfg.dynamicVoiceLobbyChannelId
      ) {
        this.#logger.info("Member joined dynamic voice lobby", {
          guildId: event.guildId,
          userId: event.userId,
          lobbyChannelId: event.newChannelId,
          categoryId: cfg.dynamicVoiceCategoryId,
        });
        try {
          const channelName = renderTemplate(
            cfg.dynamicVoiceNameTemplate || "Salon de {{username}}",
            {
              user: event.username,
              username: event.username,
              channel: event.newChannelId,
              server: event.guildId,
            },
          ).slice(0, 90);

          const createdId = await this.#discord.createVoiceChannel({
            guildId: event.guildId,
            name: channelName,
            parentCategoryId: cfg.dynamicVoiceCategoryId,
          });

          await this.#bus.registerDynamicVoiceChannel(createdId, event.guildId, event.userId);
          await this.#bus.trackDynamicVoiceJoin(createdId, event.userId);
          await this.#bus.updateGuildVoiceState(event.guildId, event.userId, createdId).catch(
            () => {},
          );
          await this.#discord.moveMemberVoiceChannel(event.guildId, event.userId, createdId);
          if (cfg.dynamicVoiceControlPanelEnabled) {
            await this.#discord.sendMessage(createdId, {
              embeds: [
                {
                  title: "Panneau du salon vocal",
                  description:
                    `Salon créé par <@${event.userId}>. Utilisez les boutons ci-dessous pour gérer votre salon sans taper de commande.`,
                  color: 0xeab308,
                },
              ],
              buttons: [
                { customId: "dvoice:rename", label: "Renommer", style: "primary" },
                { customId: "dvoice:status", label: "Statut", style: "secondary" },
                {
                  customId: "dvoice:toggle_lock",
                  label: "Verrouiller / Ouvrir",
                  style: "secondary",
                },
                { customId: "dvoice:limit", label: "Limite", style: "secondary" },
                { customId: "dvoice:claim", label: "Claim", style: "success" },
              ],
            }).catch(() => {});
          }
          await this.#bus.publishEvent({
            type: "dashboard.sync",
            guildId: event.guildId,
            scope: "overview",
          }).catch(() => {});
        } catch (err) {
          this.#logger.error(
            "Failed to create or move member into dynamic voice channel (check Manage Channels & Move Members permissions)",
            {
              guildId: event.guildId,
              userId: event.userId,
              lobbyChannelId: event.newChannelId,
              error: err instanceof Error ? err.message : String(err),
            },
          );
        }
      }
    }
  }

  // ===========================================================================
  // Interactions : Boutons & Menus (Gatekeeper, LinkFixer, Tickets)
  // ===========================================================================
  async handleButtonInteraction(event: ButtonOrSelectInteractionEvent): Promise<void> {
    if (!event.guildId) return;

    // 0-bis. Vote communautaire pour accepter/refuser la distribution d'un sondage sur ce serveur
    if (event.customId.startsWith("poll:dist_vote:")) {
      const parts = event.customId.split(":");
      const pollId = parts[2];
      const accept = parts[3] === "yes";
      if (!pollId) return;

      const poll = await this.#store.getPollById(pollId);
      if (!poll || poll.status !== "voting_distribution") {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Ce vote de distribution est terminé ou introuvable.",
        });
        return;
      }

      const counts = await this.#store.castPollDistributionVote({
        pollId,
        guildId: event.guildId,
        discordUserId: event.userId,
        accept,
      });

      const deployments = await this.#store.listPollDeployments(pollId);
      const dep = deployments.find((d) => d.guildId === event.guildId);
      if (dep) {
        await this.#discord.editMessage(
          dep.channelId,
          dep.messageId,
          this.#buildDistributionVotePayload(poll, counts),
        ).catch(() => {});
      }

      await this.#discord.replyInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: true,
        content: accept
          ? `Vote enregistré : **Pour** la diffusion sur ce serveur (${counts.yes} Pour / ${counts.no} Contre).`
          : `Vote enregistré : **Contre** la diffusion sur ce serveur (${counts.yes} Pour / ${counts.no} Contre).`,
      });
      return;
    }

    // 0. Bouton Sondage : vérifier profil démographique anonyme puis enregistrer le vote
    if (event.customId.startsWith("poll:vote:")) {
      const parts = event.customId.split(":");
      const pollId = parts[2];
      const optionIndex = Number(parts[3]);
      if (!pollId || Number.isNaN(optionIndex)) return;

      const poll = await this.#store.getPollById(pollId);
      if (!poll || poll.status !== "active") {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Ce sondage est clôturé ou introuvable.",
        });
        return;
      }

      if (optionIndex < 0 || optionIndex >= poll.options.length) return;

      const voterHash = await computeSybilAccountHash(
        this.#oauthSybilPepper,
        "poll_voter",
        event.userId,
      );
      const profile = await this.#store.getVoterDemographicProfile(voterHash);
      if (!profile) {
        await this.#discord.openModal({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          customId: `poll:profile_modal:${pollId}:${optionIndex}`,
          title: "Profil anonyme requis (1ère fois)",
          fields: [
            {
              customId: "gender",
              label: "Sexe (H / F / NB / Autre)",
              style: "short",
              required: true,
              placeholder: "Ex : H, F, NB ou Autre",
            },
            {
              customId: "birth_date",
              label: "Date de naissance (JJ/MM/AAAA)",
              style: "short",
              required: true,
              placeholder: "Ex : 15/06/1998",
            },
            {
              customId: "nationality",
              label: "Nationalité (code pays ISO, ex: FR, BE, CH)",
              style: "short",
              required: true,
              placeholder: "Ex : FR",
            },
          ],
        });
        return;
      }

      await this.#store.castPollVote({
        pollId,
        discordUserId: event.userId,
        optionIndex,
        sourceGuildId: event.guildId,
        voterGender: profile.gender,
        voterAgeBucket: profile.ageBucket,
        voterNationality: profile.nationality,
      });

      await this.#discord.replyInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: true,
        content: `Vote enregistré pour **${poll.options[optionIndex]}** !`,
      });

      if (poll.scope === "distributed") {
        await this.#bus.publishEvent({ type: "poll.updated", pollId });
      }
      await this.refreshDistributedPoll(pollId);
      return;
    }

    // 1. Bouton Gatekeeper : générer un lien OAuth personnel à usage unique
    if (event.customId === "gatekeeper:verify") {
      const cfg = await this.#store.getGuildConfig(event.guildId);
      const token = generateOpaqueToken(32);
      await this.#bus.saveVerificationSession(token, {
        guildId: event.guildId,
        discordUserId: event.userId,
        allowedProviders: cfg.requiredOauthProviders.length > 0
          ? cfg.requiredOauthProviders
          : ["x", "twitch", "youtube", "reddit", "steam", "meta", "threads", "instagram"],
      });

      const verifyUrl = `${this.#portalBaseUrl}/verify?token=${encodeURIComponent(token)}`;
      await this.#discord.replyInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: true,
        embeds: [
          {
            title: "Vérification de votre compte",
            description:
              "Cliquez sur le bouton ci-dessous pour confirmer votre identité via notre portail sécurisé.\n\n" +
              "• **Validité :** 10 minutes (usage unique)\n" +
              "• **Confidentialité :** aucun jeton tiers n'est conservé.",
            color: 0xeab308,
            footerText: "Sentinel Gatekeeper · Nox Corp",
          },
        ],
        buttons: [
          {
            label: "Vérifier mon compte",
            style: "link",
            url: verifyUrl,
          },
        ],
      });
      return;
    }

    // 2. Bouton Link Fixer : suppression par l'auteur original (ou un membre du staff)
    if (event.customId === "linkfixer:delete" && event.messageId) {
      const owner = await this.#bus.getRepostOwner(event.messageId);
      if (!owner || (owner.authorId !== event.userId && !event.isStaff)) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Seul l'auteur original de ce message (ou un modérateur) peut le supprimer.",
        });
        return;
      }
      await this.#discord.deleteMessage(event.channelId, event.messageId, "Deleted by author");
      await this.#discord.replyInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: true,
        content: "Message supprimé.",
      });
      return;
    }

    // 3. Ouverture d'une modale de Ticket depuis le panneau
    if (event.customId === "ticket:category_select" || event.customId.startsWith("ticket:open:")) {
      const cfg = await this.#store.getGuildConfig(event.guildId);
      if (cfg.ticketsLocked) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "L'ouverture de nouveaux tickets est actuellement verrouillée sur ce serveur.",
        });
        return;
      }

      const category = event.selectedValues?.[0] ??
        event.customId.split(":")[2] ??
        "support";
      await this.#discord.openModal({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        customId: `ticket:open_modal:${category}`,
        title: "Nouveau Ticket",
        fields: [
          {
            customId: "subject",
            label: "Sujet de votre demande",
            style: "short",
            required: true,
            placeholder: "Ex : Problème de vérification OAuth",
          },
          {
            customId: "description",
            label: "Description détaillée",
            style: "paragraph",
            required: true,
            placeholder: "Expliquez votre situation afin que l'équipe puisse vous aider.",
          },
        ],
        fileUpload: {
          customId: "attachments",
          label: "Pièces jointes (optionnel)",
          description: "Captures d'écran ou fichiers utiles (max 5)",
          maxValues: 5,
          required: false,
        },
        footerNote:
          "Rappel : décrivez clairement votre demande. Les pièces jointes sont optionnelles (max 5 fichiers).",
      });
      return;
    }

    // 4. Prise en charge (Claim) d'un Ticket par le Staff
    if (event.customId === "ticket:claim") {
      if (!event.isStaff) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Seul un membre du staff peut prendre ce ticket en charge.",
        });
        return;
      }
      const updated = await this.#store.claimTicket(event.channelId, event.userId, event.username);
      if (!updated) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Ticket introuvable ou déjà fermé.",
        });
        return;
      }
      await this.#bus.publishEvent({
        type: "dashboard.sync",
        guildId: event.guildId,
        scope: "tickets",
      }).catch(() => {});
      await this.#discord.replyInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: false,
        content: `Ce ticket est désormais pris en charge par <@${event.userId}>.`,
      });
      return;
    }

    // 5. Demande de fermeture d'un Ticket -> ouvre une modale de motif
    if (event.customId === "ticket:close_prompt") {
      const ticket = await this.#store.getTicketByThreadId(event.channelId);
      if (!ticket || (!event.isStaff && ticket.authorId !== event.userId)) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Vous n'avez pas la permission de fermer ce ticket.",
        });
        return;
      }
      await this.#discord.openModal({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        customId: "ticket:close_modal",
        title: "Clôture du Ticket",
        fields: [
          {
            customId: "reason",
            label: "Motif de clôture / Résumé",
            style: "short",
            required: false,
            placeholder: "Ex : Demande résolue",
          },
        ],
      });
      return;
    }

    // 7. Panneau interactif des Salons Vocaux Dynamiques
    if (event.customId.startsWith("dvoice:")) {
      const targetChannelId = event.channelId;
      const isDyn = await this.#bus.isDynamicVoiceChannel(targetChannelId);
      if (!isDyn) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Ce bouton n'est plus lié à un salon vocal dynamique actif.",
        });
        return;
      }

      if (event.customId === "dvoice:claim") {
        const currentOwner = await this.#bus.getDynamicVoiceOwner(targetChannelId);
        if (currentOwner === event.userId) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content: "Vous êtes déjà propriétaire de ce salon vocal.",
          });
          return;
        }
        const inChannel = await this.#bus.isDynamicVoiceMember(targetChannelId, event.userId);
        if (!inChannel) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content: "Rejoignez le salon vocal pour pouvoir le récupérer.",
          });
          return;
        }
        if (
          currentOwner &&
          await this.#bus.isDynamicVoiceMember(targetChannelId, currentOwner)
        ) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content:
              `Impossible : le propriétaire actuel (<@${currentOwner}>) est toujours présent dans le salon.`,
          });
          return;
        }
        await this.#bus.transferDynamicVoiceOwner(targetChannelId, event.guildId, event.userId);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Vous êtes désormais propriétaire de ce salon vocal.",
        });
        return;
      }

      const ownerId = await this.#bus.getDynamicVoiceOwner(targetChannelId);
      if (ownerId !== event.userId) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content:
            "Seul le propriétaire actuel du salon peut utiliser ce contrôle (ou utilisez Claim s'il est parti).",
        });
        return;
      }

      if (event.customId === "dvoice:toggle_lock") {
        const nextLocked = !this.#lockedDynamicVoiceChannels.has(targetChannelId);
        if (nextLocked) {
          this.#lockedDynamicVoiceChannels.add(targetChannelId);
        } else {
          this.#lockedDynamicVoiceChannels.delete(targetChannelId);
        }
        await this.#discord.setVoiceChannelLocked(event.guildId, targetChannelId, nextLocked);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: nextLocked
            ? "Votre salon vocal est désormais **verrouillé**."
            : "Votre salon vocal est désormais **ouvert**.",
        });
        return;
      }

      if (event.customId === "dvoice:rename") {
        await this.#discord.openModal({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          customId: "dvoice:rename_modal",
          title: "Renommer le salon vocal",
          fields: [
            {
              customId: "name",
              label: "Nouveau nom du salon",
              style: "short",
              required: true,
              placeholder: "Ex : Session Gaming",
            },
          ],
        });
        return;
      }

      if (event.customId === "dvoice:status") {
        await this.#discord.openModal({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          customId: "dvoice:status_modal",
          title: "Statut du salon vocal",
          fields: [
            {
              customId: "status",
              label: "Statut (laisser vide pour effacer)",
              style: "short",
              required: false,
              placeholder: "Ex : En partie classée",
            },
          ],
        });
        return;
      }

      if (event.customId === "dvoice:limit") {
        await this.#discord.openModal({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          customId: "dvoice:limit_modal",
          title: "Limite de places",
          fields: [
            {
              customId: "limit",
              label: "Nombre de places (0 = illimité, max 99)",
              style: "short",
              required: true,
              placeholder: "Ex : 5",
            },
          ],
        });
      }
    }
  }

  // ===========================================================================
  // Interactions : Soumission de Modales (Tickets & Publication News)
  // ===========================================================================
  async handleModalSubmit(event: ModalSubmitInteractionEvent): Promise<void> {
    if (!event.guildId) return;

    // 0. Contrôles vocaux dynamiques via modales
    if (event.customId.startsWith("dvoice:")) {
      const targetChannelId = event.channelId;
      const ownerId = await this.#bus.getDynamicVoiceOwner(targetChannelId);
      if (ownerId !== event.userId) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Seul le propriétaire actuel du salon peut modifier ce paramètre.",
        });
        return;
      }

      if (event.customId === "dvoice:rename_modal") {
        const nextName = (event.fields.name ?? "").trim().slice(0, 90);
        if (!nextName) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content: "Indiquez un nom valide.",
          });
          return;
        }
        await this.#discord.renameVoiceChannel(targetChannelId, nextName);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: `Salon renommé en **${nextName}**.`,
        });
        return;
      }

      if (event.customId === "dvoice:status_modal") {
        const nextStatus = (event.fields.status ?? "").trim().slice(0, 120);
        await this.#discord.setVoiceChannelStatus(targetChannelId, nextStatus);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: nextStatus
            ? `Statut du salon mis à jour : **${nextStatus}**.`
            : "Statut du salon effacé.",
        });
        return;
      }

      if (event.customId === "dvoice:limit_modal") {
        const rawNum = Number.parseInt((event.fields.limit ?? "").trim(), 10);
        const max = Number.isFinite(rawNum) ? Math.max(0, Math.min(99, rawNum)) : 0;
        await this.#discord.setVoiceChannelLimit(targetChannelId, max);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: max === 0
            ? "Limite de places supprimée (**illimité**)."
            : `Limite fixée à **${max}** place(s).`,
        });
        return;
      }
    }

    // 0-bis. Profil démographique anonyme pour les sondages
    if (event.customId.startsWith("poll:profile_modal:")) {
      const gender = normalizeGender(event.fields.gender ?? "");
      const birthDateIso = parseBirthDateToIso(event.fields.birth_date ?? "");
      const nationality = normalizeNationality(event.fields.nationality ?? "");

      if (!gender || !birthDateIso || !nationality) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content:
            "Informations invalides. Indiquez le sexe (`H`/`F`/`NB`/`Autre`), une date de naissance (`JJ/MM/AAAA`) et un code pays (`FR`, `BE`, `CH`, `CA`...).",
        });
        return;
      }

      const voterHash = await computeSybilAccountHash(
        this.#oauthSybilPepper,
        "poll_voter",
        event.userId,
      );
      const savedProfile = await this.#store.upsertVoterDemographicProfile({
        voterHash,
        gender,
        birthDateIso,
        nationality,
      });

      const parts = event.customId.split(":");
      const pollId = parts[2];
      const optionIndex = Number(parts[3]);

      if (pollId && pollId !== "only" && !Number.isNaN(optionIndex)) {
        const poll = await this.#store.getPollById(pollId);
        if (
          poll && poll.status === "active" && optionIndex >= 0 && optionIndex < poll.options.length
        ) {
          await this.#store.castPollVote({
            pollId,
            discordUserId: event.userId,
            optionIndex,
            sourceGuildId: event.guildId,
            voterGender: savedProfile.gender,
            voterAgeBucket: savedProfile.ageBucket,
            voterNationality: savedProfile.nationality,
          });
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content: `Profil anonyme enregistré et vote validé pour **${
              poll.options[optionIndex]
            }** !`,
          });
          if (poll.scope === "distributed") {
            await this.#bus.publishEvent({ type: "poll.updated", pollId });
          }
          await this.refreshDistributedPoll(pollId);
          return;
        }
      }

      await this.#discord.replyInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: true,
        content:
          `Profil anonyme enregistré (${savedProfile.gender}, ${savedProfile.ageBucket}, ${savedProfile.nationality}). Vous pouvez désormais voter en un clic.`,
      });
      return;
    }

    // 1. Création effective d'un Ticket en Fil Privé (Private Thread)
    if (event.customId.startsWith("ticket:open_modal:")) {
      await this.#discord.deferInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: true,
      });

      try {
        const category = event.customId.slice("ticket:open_modal:".length) || "support";
        const cfg = await this.#store.getGuildConfig(event.guildId);
        if (cfg.ticketsLocked) {
          await this.#discord.editDeferredInteraction({
            interactionToken: event.interactionToken,
            embeds: [
              {
                title: "Nouveau Ticket",
                description: "Votre demande n'a pas pu aboutir pour le moment.",
                color: 0xf59e0b,
                footerText:
                  "Avertissement : L'ouverture de nouveaux tickets est actuellement verrouillée sur ce serveur.",
              },
            ],
          });
          return;
        }
        const openCount = await this.#store.countOpenTicketsByAuthor(event.guildId, event.userId);

        if (openCount >= cfg.maxOpenTicketsPerUser) {
          await this.#discord.editDeferredInteraction({
            interactionToken: event.interactionToken,
            embeds: [
              {
                title: "Nouveau Ticket",
                description: "Limite de tickets simultanés atteinte.",
                color: 0xf59e0b,
                footerText:
                  `Avertissement : Vous avez déjà ${cfg.maxOpenTicketsPerUser} ticket(s) ouvert(s).`,
              },
            ],
          });
          return;
        }

        const subject = (event.fields.subject ?? "Demande").trim().slice(0, 80) || "Demande";
        const description = (event.fields.description ?? "").trim();
        const safeThreadName = `ticket-${category}-${event.username}`
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, "-")
          .slice(0, 90);

        const threadId = await this.#discord.createPrivateTicketThread({
          parentChannelId: event.channelId,
          name: safeThreadName,
          invitable: false,
        });

        await this.#discord.addThreadMember(threadId, event.userId);

        const ticket = await this.#store.createTicket({
          guildId: event.guildId,
          threadId,
          parentChannelId: event.channelId,
          authorId: event.userId,
          authorName: event.username,
          threadName: safeThreadName,
          category,
          subject,
          attachmentCount: (event.attachments ?? []).length,
        });

        const staffPing = cfg.staffRoleId ? `<@&${cfg.staffRoleId}>` : "";
        const ticketIntro = renderTemplate(
          cfg.ticketWelcomeTemplate ||
            "Bonjour {{user}}, votre ticket ({{category}}) **{{subject}}** a été créé.",
          {
            user: `<@${event.userId}>`,
            username: event.username,
            channel: `<#${threadId}>`,
            category,
            subject,
          },
        );
        const attachmentLines = (event.attachments ?? []).map((a) => `- [${a.filename}](${a.url})`);
        const firstImageAtt = (event.attachments ?? []).find((a) =>
          a.contentType?.startsWith("image/") || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(a.url)
        );
        const attachmentBlock = attachmentLines.length > 0
          ? `\n\n**Pièces jointes :**\n${attachmentLines.join("\n")}`
          : "";

        const baseMentions = `<@${event.userId}> ${staffPing}`.trim();
        const isTicketEmbed = cfg.ticketWelcomeFormat === "embed";
        await this.#discord.sendMessage(threadId, {
          content: isTicketEmbed ? baseMentions : `${baseMentions}\n${ticketIntro}`,
          allowRoleMentionIds: cfg.staffRoleId ? [cfg.staffRoleId] : [],
          embeds: [
            {
              title: `Ticket #${ticket.ticketNumber} — ${subject}`,
              description: `${
                isTicketEmbed ? `${ticketIntro}\n\n` : ""
              }**Catégorie :** \`${category}\`\n**Auteur :** <@${event.userId}>${
                description ? `\n\n${description}` : ""
              }${attachmentBlock}`,
              color: 0xeab308,
              imageUrl: firstImageAtt?.url,
              timestampIso: ticket.createdAtIso,
            },
          ],
          buttons: [
            {
              customId: "ticket:claim",
              label: "Prendre en charge",
              style: "primary",
            },
            {
              customId: "ticket:close_prompt",
              label: "Fermer le ticket",
              style: "danger",
            },
          ],
        });

        await this.#discord.editDeferredInteraction({
          interactionToken: event.interactionToken,
          content: `Votre ticket a été ouvert dans <#${threadId}>.`,
        });

        await this.#bus.publishEvent({
          type: "dashboard.sync",
          guildId: event.guildId,
          scope: "tickets",
        }).catch(() => {});

        await this.#evaluateEventChains(
          "ticket_opened",
          {
            guildId: event.guildId,
            userId: event.userId,
            username: event.username,
            channelId: threadId,
            extraVars: { category, subject },
          },
          cfg,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.#logger.error("Failed to create ticket from modal", {
          guildId: event.guildId,
          userId: event.userId,
          channelId: event.channelId,
          error: msg,
        });
        await this.#discord.editDeferredInteraction({
          interactionToken: event.interactionToken,
          embeds: [
            {
              title: "Nouveau Ticket",
              description: "La création du fil privé n'a pas pu être finalisée.",
              color: 0xdc3535,
              footerText: `Erreur : ${msg.slice(0, 180)}`,
            },
          ],
        });
      }
      return;
    }

    // 2. Clôture d'un Ticket + Génération & Envoi des Transcripts Markdown & HTML
    if (event.customId === "ticket:close_modal") {
      await this.#discord.deferInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: false,
      });

      try {
        const reason = (event.fields.reason ?? "").trim() || "Résolu";
        const closed = await this.#store.closeTicket(
          event.channelId,
          event.userId,
          reason,
          event.username,
        );
        if (!closed) {
          await this.#discord.editDeferredInteraction({
            interactionToken: event.interactionToken,
            content: "Ticket introuvable.",
          });
          return;
        }
        await this.#bus.publishEvent({
          type: "dashboard.sync",
          guildId: event.guildId,
          scope: "tickets",
        }).catch(() => {});

        const cfg = await this.#store.getGuildConfig(event.guildId);
        const closedAtIso = closed.closedAtIso ?? new Date().toISOString();
        await this.#evaluateEventChains(
          "ticket_closed",
          {
            guildId: event.guildId,
            userId: event.userId,
            username: event.username,
            channelId: event.channelId,
            extraVars: { category: closed.category, subject: closed.subject },
          },
          cfg,
        );

        if (cfg.ticketLogChannelId) {
          await this.#discord.sendMessage(cfg.ticketLogChannelId, {
            embeds: [
              {
                title: `Ticket #${closed.id} archivé — ${closed.subject}`,
                description: `Fil archivé : <#${event.channelId}>\n` +
                  `Catégorie : \`${closed.category}\`\n` +
                  `Auteur : <@${closed.authorId}>\n` +
                  `Pris en charge par : ${
                    closed.claimedBy ? `<@${closed.claimedBy}>` : "Non assigné"
                  }\n` +
                  `Fermé par : <@${event.userId}>\n` +
                  `Motif : ${reason}`,
                color: 0x64748b,
                timestampIso: closedAtIso,
              },
            ],
          });
        }

        await this.#discord.editDeferredInteraction({
          interactionToken: event.interactionToken,
          content: `Ticket clôturé par <@${event.userId}> (${reason}). Archivage du fil...`,
        });

        await this.#discord.archiveAndLockThread(event.channelId);
      } catch (err) {
        this.#logger.error("Failed to close ticket from modal", {
          guildId: event.guildId,
          threadId: event.channelId,
          error: err instanceof Error ? err.message : String(err),
        });
        await this.#discord.editDeferredInteraction({
          interactionToken: event.interactionToken,
          content: "Une erreur est survenue lors de la clôture du ticket.",
        });
      }
    }
  }

  // ===========================================================================
  // Module E — Publication Hybride des News (Staff, Planifiées, RSS/Atom)
  // ===========================================================================
  async publishNews(params: {
    guildId: string;
    channelId: string;
    title: string;
    body: string;
    url?: string;
    imageUrl?: string;
    rolePingId?: string;
    sourceLabel?: string;
  }): Promise<string> {
    const msgId = await this.#discord.sendMessage(params.channelId, {
      content: params.rolePingId ? `<@&${params.rolePingId}>` : undefined,
      allowRoleMentionIds: params.rolePingId ? [params.rolePingId] : [],
      embeds: [
        {
          title: params.title,
          description: params.body,
          url: params.url,
          imageUrl: params.imageUrl,
          color: 0x6366f1,
          footerText: params.sourceLabel ? `Source : ${params.sourceLabel}` : "Actualités",
          timestampIso: new Date().toISOString(),
        },
      ],
    });

    await this.#discord.crosspostIfAnnouncementChannel(params.channelId, msgId);
    return msgId;
  }

  async processDueScheduledNews(nowIso = new Date().toISOString()): Promise<number> {
    const dueList = await this.#store.claimDueScheduledNews(nowIso);
    let published = 0;

    for (const item of dueList) {
      try {
        await this.publishNews({
          guildId: item.guildId,
          channelId: item.channelId,
          title: item.title,
          body: item.body,
          url: item.url,
          imageUrl: item.imageUrl,
          rolePingId: item.rolePingId,
          sourceLabel: "Publication programmée",
        });
        await this.#store.markScheduledNewsStatus(item.id, "published");
        published++;
      } catch (err) {
        this.#logger.error("Failed to publish scheduled news", {
          id: item.id,
          error: err instanceof Error ? err.message : String(err),
        });
        await this.#store.markScheduledNewsStatus(item.id, "failed");
      }
    }

    return published;
  }

  async pollAllRssFeeds(fetchFn: typeof fetch = fetch): Promise<number> {
    const feeds = (await this.#store.listNewsFeeds()).filter(
      (f) => f.sourceType === "rss" && Boolean(f.feedUrl),
    );
    let totalPublished = 0;

    for (const feed of feeds) {
      if (!feed.feedUrl) continue;
      try {
        const headers = new Headers({
          "User-Agent": "SentinelDiscordBot/0.1 (+Deno-2.9.10)",
        });
        if (feed.etag) headers.set("If-None-Match", feed.etag);
        if (feed.lastModified) headers.set("If-Modified-Since", feed.lastModified);

        const res = await fetchFn(feed.feedUrl, { headers });
        if (res.status === 304) continue;
        if (!res.ok) {
          this.#logger.warn("RSS poll returned non-OK status", {
            feedId: feed.id,
            status: res.status,
          });
          continue;
        }

        const xml = await res.text();
        await this.#store.updateNewsFeedHttpCache(feed.id, {
          etag: res.headers.get("etag") ?? undefined,
          lastModified: res.headers.get("last-modified") ?? undefined,
        });

        const parsed = parseSyndicationFeed(xml);
        const latestItems = parsed.items.slice(0, 5).reverse();
        for (const item of latestItems) {
          const hash = await computeFeedItemHash(item);
          const isNew = await this.#store.markNewsItemSeen(feed.id, hash);
          if (!isNew) continue;

          await this.publishNews({
            guildId: feed.guildId,
            channelId: feed.channelId,
            title: item.title,
            body: item.summary || item.url,
            url: item.url || undefined,
            rolePingId: feed.rolePingId,
            sourceLabel: feed.name || parsed.feedTitle,
          });
          totalPublished++;
        }
      } catch (err) {
        this.#logger.error("RSS feed polling error", {
          feedId: feed.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return totalPublished;
  }

  #buildSocialFooterButtons(
    resolved: ResolvedSocialEmbed,
    includeDelete: boolean,
  ): BotButtonSpec[] {
    const buttons: BotButtonSpec[] = [];
    if (resolved.statsLine) {
      buttons.push({
        customId: "social:stats",
        label: resolved.statsLine.slice(0, 80),
        style: "secondary",
        disabled: true,
      });
    }
    buttons.push({
      label: "Voir la publication originale",
      style: "link",
      url: resolved.post.canonicalUrl,
    });
    if (includeDelete) {
      buttons.push({
        customId: "linkfixer:delete",
        label: "Supprimer",
        style: "secondary",
      });
    }
    return buttons;
  }

  // ===========================================================================
  // Commandes Slash (/panel, /raid, /ticket, /news, /social, /clear, /poll, /voice)
  // ===========================================================================
  async handleSlashCommand(event: SlashCommandInteractionEvent): Promise<void> {
    if (!event.guildId) return;

    // 00. /voice <action> [valeur] [membre] — réservé au propriétaire du salon vocal dynamique
    if (event.commandName === "voice") {
      const action = String(event.options.action ?? event.subcommand ?? "").trim().toLowerCase();

      if (action === "claim") {
        const currentChannelId = await this.#bus.findDynamicVoiceChannelByMember(
          event.guildId,
          event.userId,
        );
        if (!currentChannelId) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content:
              "Vous devez vous trouver dans un salon vocal dynamique pour le récupérer (`/voice claim`).",
          });
          return;
        }
        const currentOwner = await this.#bus.getDynamicVoiceOwner(currentChannelId);
        if (currentOwner === event.userId) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content: "Vous êtes déjà propriétaire de ce salon vocal.",
          });
          return;
        }
        if (currentOwner && await this.#bus.isDynamicVoiceMember(currentChannelId, currentOwner)) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content:
              `Impossible : le propriétaire actuel (<@${currentOwner}>) est toujours présent dans le salon.`,
          });
          return;
        }
        await this.#bus.transferDynamicVoiceOwner(currentChannelId, event.guildId, event.userId);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: false,
          content: `<@${event.userId}> est désormais propriétaire de ce salon vocal.`,
        });
        return;
      }

      const targetChannelId = await this.#bus.findDynamicVoiceChannelByOwner(
        event.guildId,
        event.userId,
      );
      if (!targetChannelId) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content:
            "Vous devez être le propriétaire d'un salon vocal dynamique actif pour utiliser `/voice` (ou utilisez `/voice claim` si le propriétaire est parti).",
        });
        return;
      }

      if (action === "transfer") {
        const targetUser = String(event.options.membre ?? event.options.user ?? "").trim();
        if (!targetUser || targetUser === event.userId) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content: "Sélectionnez un autre membre présent dans le salon via `membre`.",
          });
          return;
        }
        const isPresent = await this.#bus.isDynamicVoiceMember(targetChannelId, targetUser);
        if (!isPresent) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content:
              `<@${targetUser}> doit être présent dans votre salon vocal pour recevoir la propriété.`,
          });
          return;
        }
        await this.#bus.transferDynamicVoiceOwner(targetChannelId, event.guildId, targetUser);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: false,
          content: `Propriété du salon transférée à <@${targetUser}> par <@${event.userId}>.`,
        });
        return;
      }

      if (action === "rename") {
        const nextName = String(event.options.valeur ?? event.options.name ?? "").trim().slice(
          0,
          90,
        );
        if (!nextName) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content: "Veuillez fournir un nom valide dans `valeur`.",
          });
          return;
        }
        await this.#discord.renameVoiceChannel(targetChannelId, nextName);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: `Salon renommé en **${nextName}**.`,
        });
        return;
      }

      if (action === "status") {
        const nextStatus = String(event.options.valeur ?? event.options.status ?? "").trim().slice(
          0,
          500,
        );
        await this.#discord.setVoiceChannelStatus(targetChannelId, nextStatus);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: nextStatus
            ? `Statut du salon mis à jour : **${nextStatus}**.`
            : "Statut du salon effacé.",
        });
        return;
      }

      if (action === "lock") {
        let locked = true;
        if (typeof event.options.locked === "boolean") {
          locked = event.options.locked;
        } else {
          const rawVal = String(event.options.valeur ?? "").trim().toLowerCase();
          if (["off", "false", "0", "unlock", "non", "open", "ouvert"].includes(rawVal)) {
            locked = false;
          }
        }
        await this.#discord.setVoiceChannelLocked(event.guildId, targetChannelId, locked);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: locked
            ? "Votre salon vocal est désormais **verrouillé**."
            : "Votre salon vocal est désormais **ouvert**.",
        });
        return;
      }

      if (action === "limit") {
        const rawMax = Number(event.options.valeur ?? event.options.max ?? 0);
        const max = Number.isFinite(rawMax) ? Math.max(0, Math.min(99, Math.trunc(rawMax))) : 0;
        await this.#discord.setVoiceChannelLimit(targetChannelId, max);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: max === 0
            ? "Limite de places supprimée (**illimité**)."
            : `Limite fixée à **${max}** place(s).`,
        });
        return;
      }

      if (action === "kick") {
        const targetUser = String(event.options.membre ?? event.options.user ?? "").trim();
        if (!targetUser || targetUser === event.userId) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content: "Sélectionnez un autre membre valide dans `membre` à expulser.",
          });
          return;
        }
        await this.#discord.disconnectVoiceMember(event.guildId, targetUser);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: `<@${targetUser}> a été expulsé de votre salon vocal.`,
        });
        return;
      }

      if (action === "ban") {
        const targetUser = String(event.options.membre ?? event.options.user ?? "").trim();
        if (!targetUser || targetUser === event.userId) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content: "Sélectionnez un autre membre valide dans `membre` à bannir.",
          });
          return;
        }
        await this.#discord.banMemberFromVoiceChannel(event.guildId, targetChannelId, targetUser);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: `<@${targetUser}> a été banni de votre salon vocal.`,
        });
        return;
      }
      return;
    }

    // 0. /social <link> [langue] — accessible à tous les membres du serveur
    if (event.commandName === "social") {
      await this.#discord.deferInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: false,
      });

      const link = typeof event.options.link === "string" ? event.options.link.trim() : "";
      const langue = typeof event.options.langue === "string"
        ? event.options.langue.trim().toLowerCase()
        : undefined;

      try {
        const resolved = await this.#socialEmbedService.resolveFromContent(link, {
          translateLang: langue,
        });
        if (!resolved) {
          await this.#discord.editDeferredInteraction({
            interactionToken: event.interactionToken,
            content:
              "Impossible d'extraire cette publication (lien non supporté, post privé ou indisponible).",
          });
          return;
        }

        const files: BotFileAttachment[] = resolved.uploadedFiles.map((f) => ({
          name: f.name,
          content: f.data,
          contentType: f.contentType,
        }));

        const MAX_DISCORD_FILES_PER_MESSAGE = 10;
        await this.#discord.editDeferredInteraction({
          interactionToken: event.interactionToken,
          content: resolved.largeVideoCardUrl,
          embeds: resolved.largeVideoCardUrl ? undefined : resolved.embeds,
          files: files.length > 0 ? files.slice(0, MAX_DISCORD_FILES_PER_MESSAGE) : undefined,
          buttons: this.#buildSocialFooterButtons(resolved, false),
        });
        for (
          let offset = MAX_DISCORD_FILES_PER_MESSAGE;
          offset < files.length;
          offset += MAX_DISCORD_FILES_PER_MESSAGE
        ) {
          await this.#discord.sendMessage(event.channelId, {
            files: files.slice(offset, offset + MAX_DISCORD_FILES_PER_MESSAGE),
          });
        }
      } catch (err) {
        this.#logger.error("Failed to process /social command", {
          error: err instanceof Error ? err.message : String(err),
        });
        await this.#discord.editDeferredInteraction({
          interactionToken: event.interactionToken,
          content: "Erreur technique lors de l'extraction de la publication.",
        });
      }
      return;
    }

    if (event.commandName === "poll" && event.subcommand === "profile") {
      const voterHash = await computeSybilAccountHash(
        this.#oauthSybilPepper,
        "poll_voter",
        event.userId,
      );
      if (event.options.delete === true) {
        const removed = await this.#store.deleteVoterDemographicProfile(voterHash);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: removed
            ? "Votre profil démographique anonyme a été supprimé."
            : "Aucun profil démographique enregistré.",
        });
        return;
      }
      await this.#discord.openModal({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        customId: "poll:profile_modal:only:0",
        title: "Profil démographique anonyme",
        fields: [
          {
            customId: "gender",
            label: "Sexe (H / F / NB / Autre)",
            style: "short",
            required: true,
            placeholder: "Ex : H, F, NB ou Autre",
          },
          {
            customId: "birth_date",
            label: "Date de naissance (JJ/MM/AAAA)",
            style: "short",
            required: true,
            placeholder: "Ex : 15/06/1998",
          },
          {
            customId: "nationality",
            label: "Nationalité (code pays ISO, ex: FR, BE, CH)",
            style: "short",
            required: true,
            placeholder: "Ex : FR",
          },
        ],
      });
      return;
    }

    if (!event.isAdminOrStaff) {
      await this.#discord.replyInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: true,
        content: "Cette commande est réservée aux administrateurs et au staff du serveur.",
      });
      return;
    }

    // 1. /panel verify | ticket
    if (event.commandName === "panel") {
      if (event.subcommand === "verify") {
        await this.#discord.sendMessage(event.channelId, {
          embeds: [
            {
              title: "Vérification d'identité requise",
              description:
                "Pour accéder à l'ensemble du serveur, cliquez sur le bouton ci-dessous afin de vérifier votre compte via notre portail sécurisé.",
              color: 0x5865f2,
            },
          ],
          buttons: [
            {
              customId: "gatekeeper:verify",
              label: "Vérifier mon compte",
              style: "success",
            },
          ],
        });
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Panneau de vérification publié.",
        });
        return;
      }

      if (event.subcommand === "ticket") {
        await this.#discord.sendMessage(event.channelId, {
          embeds: [
            {
              title: "Support & Assistance — Ouvrir un Ticket",
              description:
                "Sélectionnez une catégorie ci-dessous pour ouvrir un fil privé avec l'équipe du serveur.",
              color: 0x5865f2,
            },
          ],
          selectMenu: {
            customId: "ticket:category_select",
            placeholder: "Choisir la catégorie du ticket...",
            options: [
              {
                label: "Support Général",
                value: "support",
                description: "Question ou assistance technique",
              },
              {
                label: "Signalement",
                value: "report",
                description: "Signaler un comportement ou un problème",
              },
              {
                label: "Contestation Vérification OAuth",
                value: "oauth-appeal",
                description: "Aide concernant le filtrage ou OAuth",
              },
              {
                label: "Partenariat / Autre",
                value: "other",
                description: "Toute autre demande",
              },
            ],
          },
        });
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Panneau de tickets déployé.",
        });
        return;
      }
    }

    // 2. /raid active
    if (event.commandName === "raid") {
      const active = Boolean(event.options.active);
      await this.#store.upsertGuildConfig(event.guildId, { raidModeActive: active });
      await this.#discord.replyInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: false,
        content: active
          ? "**Mode Raid activé** : tous les nouveaux arrivants devront valider leur identité OAuth."
          : "**Mode Raid désactivé** : retour au filtrage hybride standard.",
      });
      return;
    }

    // 3. /ticket add | remove
    if (event.commandName === "ticket") {
      if (event.subcommand === "add" && typeof event.options.user === "string") {
        await this.#discord.addThreadMember(event.channelId, event.options.user);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: false,
          content: `<@${event.options.user}> a été ajouté au ticket.`,
        });
        return;
      }

      if (event.subcommand === "remove" && typeof event.options.user === "string") {
        await this.#discord.removeThreadMember(event.channelId, event.options.user);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: false,
          content: `<@${event.options.user}> a été retiré du ticket.`,
        });
        return;
      }
    }

    // 3. /news publish | schedule | feed_add | feed_remove | feed_list
    if (event.commandName === "news") {
      if (event.subcommand === "publish") {
        const targetChannel = typeof event.options.channel === "string"
          ? event.options.channel
          : event.channelId;
        await this.publishNews({
          guildId: event.guildId,
          channelId: targetChannel,
          title: String(event.options.title ?? "Annonce"),
          body: String(event.options.body ?? ""),
          url: typeof event.options.url === "string" ? event.options.url : undefined,
          imageUrl: typeof event.options.image_url === "string"
            ? event.options.image_url
            : undefined,
          rolePingId: typeof event.options.role_ping === "string"
            ? event.options.role_ping
            : undefined,
          sourceLabel: event.username,
        });
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: `Actualité publiée dans <#${targetChannel}>.`,
        });
        return;
      }

      if (event.subcommand === "schedule") {
        const publishAtRaw = String(event.options.publish_at ?? "");
        const parsedTs = Date.parse(publishAtRaw);
        if (Number.isNaN(parsedTs)) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content:
              "Format de date invalide. Utilisez le format ISO 8601 (ex: `2026-12-28T18:00:00Z`).",
          });
          return;
        }
        const targetChannel = typeof event.options.channel === "string"
          ? event.options.channel
          : event.channelId;
        const scheduled = await this.#store.scheduleNews({
          guildId: event.guildId,
          channelId: targetChannel,
          authorId: event.userId,
          title: String(event.options.title ?? "Annonce"),
          body: String(event.options.body ?? ""),
          url: typeof event.options.url === "string" ? event.options.url : undefined,
          rolePingId: typeof event.options.role_ping === "string"
            ? event.options.role_ping
            : undefined,
          publishAtIso: new Date(parsedTs).toISOString(),
        });
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: `News #${scheduled.id} programmée pour **${scheduled.publishAtIso}**.`,
        });
        return;
      }

      if (event.subcommand === "feed_add") {
        const sourceType = event.options.feed_url ? "rss" : "webhook";
        const webhookKey = sourceType === "webhook" ? generateOpaqueToken(12) : undefined;
        const feed = await this.#store.createNewsFeed({
          guildId: event.guildId,
          channelId: typeof event.options.channel === "string"
            ? event.options.channel
            : event.channelId,
          name: String(event.options.name ?? "Flux Externe"),
          sourceType,
          feedUrl: typeof event.options.feed_url === "string" ? event.options.feed_url : undefined,
          webhookSourceKey: webhookKey,
          rolePingId: typeof event.options.role_ping === "string"
            ? event.options.role_ping
            : undefined,
        });
        const extra = webhookKey
          ? `\nEndpoint Webhook signé HMAC : \`${this.#portalBaseUrl}/api/webhooks/news/${webhookKey}\``
          : "";
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: `Source de news **#${feed.id}** (${feed.name}) enregistrée.${extra}`,
        });
        return;
      }

      if (event.subcommand === "feed_list") {
        const feeds = await this.#store.listNewsFeeds(event.guildId);
        const summary = feeds.length === 0 ? "Aucune source automatique enregistrée." : feeds
          .map((f) =>
            `- **#${f.id}** \`${f.name}\` (${f.sourceType}) -> <#${f.channelId}> ${f.feedUrl ?? ""}`
          )
          .join("\n");
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: summary,
        });
        return;
      }

      if (event.subcommand === "feed_remove" && typeof event.options.id === "number") {
        const ok = await this.#store.deleteNewsFeed(event.guildId, event.options.id);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: ok ? "Source supprimée." : "Source introuvable.",
        });
        return;
      }
    }

    // 5. /clear [amount] [channel] [include_pinned]
    if (event.commandName === "clear") {
      await this.#discord.deferInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: true,
      });

      try {
        const targetChannel = typeof event.options.channel === "string"
          ? event.options.channel
          : event.channelId;
        const limit = typeof event.options.amount === "number"
          ? Math.min(1000, Math.max(1, Math.trunc(event.options.amount)))
          : undefined;
        const includePinned = Boolean(event.options.include_pinned);

        const deletedCount = await this.#discord.purgeChannelMessages({
          channelId: targetChannel,
          limit,
          includePinned,
        });

        await this.#discord.editDeferredInteraction({
          interactionToken: event.interactionToken,
          content: `**${deletedCount}** message(s) supprimé(s) dans <#${targetChannel}>.`,
        });
      } catch (err) {
        this.#logger.error("Failed to clear channel messages", {
          guildId: event.guildId,
          channelId: event.channelId,
          error: err instanceof Error ? err.message : String(err),
        });
        await this.#discord.editDeferredInteraction({
          interactionToken: event.interactionToken,
          content:
            "Impossible de supprimer les messages (vérifiez la permission `Gérer les messages` du bot).",
        });
      }
      return;
    }

    // 6. /poll <create|submit|list|close> — Sondages locaux & distribués (staff)
    if (event.commandName === "poll") {
      if (event.subcommand === "list") {
        const [distributed, local] = await Promise.all([
          this.#store.listPolls({ status: "active", scope: "distributed" }),
          this.#store.listPolls({ status: "active", scope: "local", sourceGuildId: event.guildId }),
        ]);
        const lines: string[] = [];
        for (const p of local) {
          lines.push(`- [Local] **${p.title}** (\`${p.slug}\`) — **${p.totalVotes}** vote(s)`);
        }
        for (const p of distributed) {
          lines.push(
            `- [Distribué] **${p.title}** (\`${p.slug}\`) — **${p.totalVotes}** vote(s) sur **${p.guildCount}** serveur(s) — ${this.#portalBaseUrl}/polls/${p.slug}`,
          );
        }
        const summary = lines.length === 0
          ? "Aucun sondage actif pour le moment."
          : lines.join("\n");
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: summary,
        });
        return;
      }

      if (event.subcommand === "close") {
        const key = String(event.options.poll_id ?? "").trim();
        const found = (await this.#store.getPollById(key)) ??
          (await this.#store.getPollBySlug(key));
        if (!found) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content: "Sondage introuvable.",
          });
          return;
        }
        const isOwner = Boolean(
          this.#botOwnerDiscordId && event.userId === this.#botOwnerDiscordId,
        );
        const canCloseLocal = found.scope === "local" &&
          found.sourceGuildId === event.guildId &&
          event.isAdminOrStaff;
        if (!isOwner && !canCloseLocal) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content: found.scope === "local"
              ? "Seule l'équipe de modération du serveur peut clôturer un sondage local."
              : "Seul le développeur Nox Corp peut clôturer un sondage distribué.",
          });
          return;
        }
        await this.#store.updatePollStatus(found.id, "closed");
        if (found.scope === "distributed") {
          await this.#bus.publishEvent({ type: "poll.closed", pollId: found.id });
        }
        await this.refreshDistributedPoll(found.id);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: `Sondage **${found.title}** clôturé.`,
        });
        return;
      }

      if (event.subcommand === "create" || event.subcommand === "submit") {
        const title = String(event.options.title ?? "").trim().slice(0, 140);
        const rawOpts = String(event.options.options ?? "")
          .split("|")
          .map((o) => o.trim())
          .filter(Boolean)
          .slice(0, 5);
        if (!title || rawOpts.length < 2) {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content: "Indiquez un titre et au moins 2 choix séparés par `|` (ex: `Oui | Non`).",
          });
          return;
        }

        const durationHours = typeof event.options.duration_hours === "number"
          ? Math.min(720, Math.max(1, Math.trunc(event.options.duration_hours)))
          : event.subcommand === "create"
          ? 24
          : 48;
        const durationSeconds = durationHours * 3600;
        const id = generateOpaqueToken(10);
        const slugBase = title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 36);
        const slug = `${slugBase || "sondage"}-${id.slice(0, 6)}`;
        const description = typeof event.options.description === "string"
          ? event.options.description.trim()
          : "";

        if (event.subcommand === "create") {
          const endsAtIso = new Date(Date.now() + durationSeconds * 1000).toISOString();
          const poll = await this.#store.createPoll({
            id,
            slug,
            title,
            description,
            options: rawOpts,
            createdByUserId: event.userId,
            createdByUsername: event.username,
            isPublic: false,
            status: "active",
            scope: "local",
            sourceGuildId: event.guildId,
            targetLocale: "all",
            durationSeconds,
            endsAtIso,
          });
          const payload = this.#buildPollMessagePayload(
            poll,
            new Array(rawOpts.length).fill(0),
            0,
            1,
          );
          const msgId = await this.#discord.sendMessage(event.channelId, payload);
          await this.#store.recordPollDeployment({
            pollId: poll.id,
            guildId: event.guildId,
            channelId: event.channelId,
            messageId: msgId,
          });
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content:
              `Sondage local créé dans <#${event.channelId}> (clôture dans ${durationHours}h).`,
          });
          return;
        }

        // subcommand === "submit" (Sondage distribué soumis à Nox Corp)
        const cfg = await this.#store.getGuildConfig(event.guildId);
        const rawLocale = typeof event.options.target_locale === "string"
          ? event.options.target_locale.trim().toLowerCase()
          : cfg.locale;
        const targetLocale: "all" | GuildLocale =
          rawLocale === "all" || rawLocale === "fr" || rawLocale === "en" ||
            rawLocale === "es" || rawLocale === "de"
            ? rawLocale
            : "all";

        let publishAtIso: string | undefined;
        if (typeof event.options.publish_at === "string" && event.options.publish_at.trim()) {
          const parsedTs = Date.parse(event.options.publish_at.trim());
          if (Number.isNaN(parsedTs)) {
            await this.#discord.replyInteraction({
              interactionId: event.interactionId,
              interactionToken: event.interactionToken,
              ephemeral: true,
              content:
                "Date de publication invalide. Utilisez le format ISO (ex: `2026-12-30T18:00:00Z`).",
            });
            return;
          }
          publishAtIso = new Date(parsedTs).toISOString();
        }

        const isOwner = Boolean(
          this.#botOwnerDiscordId && event.userId === this.#botOwnerDiscordId,
        );
        const isScheduledFuture = Boolean(
          publishAtIso && Date.parse(publishAtIso) > Date.now(),
        );
        const status = !isOwner
          ? "pending_approval"
          : isScheduledFuture
          ? "voting_distribution"
          : "active";
        const endsAtIso = status === "active"
          ? new Date(Date.now() + durationSeconds * 1000).toISOString()
          : undefined;

        const poll = await this.#store.createPoll({
          id,
          slug,
          title,
          description,
          options: rawOpts,
          createdByUserId: event.userId,
          createdByUsername: event.username,
          isPublic: true,
          status,
          scope: "distributed",
          sourceGuildId: event.guildId,
          targetLocale,
          durationSeconds,
          publishAtIso,
          endsAtIso,
        });

        if (status === "active") {
          const deployed = await this.deployDistributedPoll(poll.id, {
            guildId: event.guildId,
            channelId: event.channelId,
          });
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content:
              `Sondage validé et diffusé sur **${deployed}** serveur(s) !\nPage publique : ${this.#portalBaseUrl}/polls/${poll.slug}`,
          });
        } else if (status === "voting_distribution") {
          const notified = await this.notifyDistributionVoteForPoll(poll.id);
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content:
              `Sondage validé pour publication le **${publishAtIso}** (${notified} serveur(s) notifié(s) pour le vote d'acceptation).`,
          });
        } else {
          await this.#discord.replyInteraction({
            interactionId: event.interactionId,
            interactionToken: event.interactionToken,
            ephemeral: true,
            content:
              `Sondage soumis à Nox Corp (\`${poll.slug}\`, cible: \`${targetLocale}\`, durée: ${durationHours}h). Une fois validé sur ${this.#portalBaseUrl}/polls, les serveurs éligibles seront notifiés.`,
          });
        }
      }
      return;
    }

    // Commandes de Modération Staff : /warn, /kick, /ban, /history
    if (
      event.commandName === "warn" ||
      event.commandName === "kick" ||
      event.commandName === "ban" ||
      event.commandName === "history"
    ) {
      if (!event.isAdminOrStaff) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Permission refusée : réservé à l'équipe de modération.",
        });
        return;
      }

      const targetUserId = typeof event.options.membre === "string" ? event.options.membre : "";
      if (!targetUserId) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Membre cible manquant.",
        });
        return;
      }

      if (event.commandName === "history") {
        const cases = await this.#store.listModerationCases(event.guildId, {
          targetUserId,
          limit: 15,
        });
        const activeWarns = await this.#store.countActiveWarnings(event.guildId, targetUserId);
        const lines = cases.length === 0
          ? ["Aucun antécédent enregistré pour ce membre."]
          : cases.map((c) => {
            const statusTag = c.action === "warn" && !c.active ? " *(révoqué)*" : "";
            const dateStr = c.createdAtIso.slice(0, 10);
            return `**#${c.caseNumber}** \`${c.action.toUpperCase()}\`${statusTag} — ${c.reason} · *par <@${c.moderatorId}> (${dateStr})*`;
          });
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          embeds: [
            {
              title: "Historique de Modération",
              description: `Membre : <@${targetUserId}> (\`${targetUserId}\`)\n` +
                `Avertissements actifs : **${activeWarns}**\n\n` +
                lines.join("\n").slice(0, 3400),
              color: 0xeab308,
              timestampIso: new Date().toISOString(),
            },
          ],
        });
        return;
      }

      if (targetUserId === event.userId) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Vous ne pouvez pas vous sanctionner vous-même.",
        });
        return;
      }

      const reason = String(event.options.raison ?? "").trim().slice(0, 400) ||
        "Aucune raison précisée";
      const cfg = await this.#store.getGuildConfig(event.guildId);
      const action = event.commandName as ModerationAction;

      if (action === "kick") {
        await this.#discord.sendDirectMessage(
          targetUserId,
          `Vous avez été expulsé du serveur pour le motif suivant : **${reason}**`,
        ).catch(() => {});
        await this.#discord.kickMember(
          event.guildId,
          targetUserId,
          `${reason} (par ${event.username})`,
        );
      } else if (action === "ban") {
        const days = Math.max(0, Math.min(7, Number(event.options.jours_suppression ?? 0)));
        await this.#discord.sendDirectMessage(
          targetUserId,
          `Vous avez été banni du serveur pour le motif suivant : **${reason}**`,
        ).catch(() => {});
        await this.#discord.banMember(
          event.guildId,
          targetUserId,
          `${reason} (par ${event.username})`,
          days * 86400,
        );
      } else if (action === "warn") {
        await this.#discord.sendDirectMessage(
          targetUserId,
          `Vous avez reçu un avertissement sur le serveur : **${reason}**`,
        ).catch(() => {});
      }

      const createdCase = await this.#store.createModerationCase({
        guildId: event.guildId,
        targetUserId,
        targetUsername: targetUserId,
        moderatorId: event.userId,
        moderatorUsername: event.username,
        action,
        reason,
      });
      await this.#bus.publishEvent({
        type: "dashboard.sync",
        guildId: event.guildId,
        scope: "moderation",
      }).catch(() => {});

      if (cfg.modLogChannelId) {
        await this.#discord.sendMessage(cfg.modLogChannelId, {
          embeds: [
            {
              title: `Sanction #${createdCase.caseNumber} — ${action.toUpperCase()}`,
              description: `Membre : <@${targetUserId}> (\`${targetUserId}\`)\n` +
                `Modérateur : <@${event.userId}> (\`${event.username}\`)\n` +
                `Motif : ${reason}`,
              color: action === "ban" ? 0xdc3535 : action === "kick" ? 0xf97316 : 0xeab308,
              timestampIso: createdCase.createdAtIso,
            },
          ],
        }).catch(() => {});
      }

      let escalationNote = "";
      if (action === "warn") {
        const activeWarns = await this.#store.countActiveWarnings(event.guildId, targetUserId);
        const escalated = await this.#evaluateWarnThresholdRules(
          event.guildId,
          targetUserId,
          activeWarns,
          cfg,
        );
        if (escalated) {
          escalationNote = `\nRègle d'escalade déclenchée (${activeWarns} avertissements actifs).`;
        }
      }

      await this.#discord.replyInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: false,
        content:
          `Cas **#${createdCase.caseNumber}** (\`${action.toUpperCase()}\`) enregistré pour <@${targetUserId}> — Motif : ${reason}${escalationNote}`,
      });
    }
  }

  // ===========================================================================
  // Moteur réutilisable Trigger -> Action & Value (chaînable)
  // ===========================================================================
  async #evaluateAutomationRules(
    event: IncomingMessageEvent,
    cfg: GuildConfig,
  ): Promise<boolean> {
    const enabledRootRules = (cfg.automationRules ?? []).filter(
      (r) =>
        r.enabled &&
        !r.trigger.parentRuleId &&
        (r.trigger.type === "spam_messages" ||
          r.trigger.type === "mention_flood" ||
          r.trigger.type === "link_flood" ||
          r.trigger.type === "caps_flood" ||
          r.trigger.type === "attachment_flood" ||
          r.trigger.type === "invite_link"),
    );

    // Rétrocompatibilité si aucune règle racine active n'est définie
    if (enabledRootRules.length === 0) {
      const msgCount = await this.#bus.recordSpamMessageAndCount(
        event.guildId!,
        event.authorId,
        cfg.antiSpamWindowSeconds,
      );
      if (msgCount <= cfg.antiSpamMaxMessages) return false;

      const legacyRule: AutomationRule = {
        id: "spam_legacy",
        name: "Anti-Spam",
        enabled: true,
        trigger: {
          type: "spam_messages",
          threshold: cfg.antiSpamMaxMessages,
          windowSeconds: cfg.antiSpamWindowSeconds,
        },
        action: {
          type: cfg.antiSpamAction === "timeout_5m" ? "timeout" : cfg.antiSpamAction,
          value: cfg.antiSpamAction === "timeout_5m" ? 300 : 0,
        },
      };
      await this.#executeRuleAction(event, cfg, legacyRule, msgCount);
      return true;
    }

    let anyTriggered = false;
    for (const rule of enabledRootRules) {
      let count = 0;
      if (rule.trigger.type === "spam_messages") {
        count = await this.#bus.recordRuleTriggerAndCount(
          event.guildId!,
          event.authorId,
          `msg:${rule.id}`,
          rule.trigger.windowSeconds,
        );
      } else if (rule.trigger.type === "mention_flood") {
        const mentions = (event.content.match(/<@!?\d+>/g) ?? []).length;
        if (mentions === 0) continue;
        count = mentions;
        if (mentions <= rule.trigger.threshold) {
          count = await this.#bus.recordRuleTriggerAndCount(
            event.guildId!,
            event.authorId,
            `mentions:${rule.id}`,
            rule.trigger.windowSeconds,
          );
        }
      } else if (rule.trigger.type === "link_flood") {
        if (!/https?:\/\//i.test(event.content)) continue;
        count = await this.#bus.recordRuleTriggerAndCount(
          event.guildId!,
          event.authorId,
          `links:${rule.id}`,
          rule.trigger.windowSeconds,
        );
      } else if (rule.trigger.type === "caps_flood") {
        const letters = event.content.match(/[a-zA-ZÀ-ÿ]/g) ?? [];
        if (letters.length < 10) continue;
        const upperCount = letters.filter((ch) =>
          ch === ch.toUpperCase() && ch !== ch.toLowerCase()
        ).length;
        const ratio = Math.round((upperCount / letters.length) * 100);
        if (ratio >= rule.trigger.threshold) {
          count = ratio;
        } else {
          continue;
        }
      } else if (rule.trigger.type === "attachment_flood") {
        if (!event.hasAttachments) continue;
        count = await this.#bus.recordRuleTriggerAndCount(
          event.guildId!,
          event.authorId,
          `attachments:${rule.id}`,
          rule.trigger.windowSeconds,
        );
      } else if (rule.trigger.type === "invite_link") {
        if (
          !/(?:discord\.gg|discord\.com\/invite|discordapp\.com\/invite)\/[a-zA-Z0-9-]+/i.test(
            event.content,
          )
        ) {
          continue;
        }
        count = await this.#bus.recordRuleTriggerAndCount(
          event.guildId!,
          event.authorId,
          `invites:${rule.id}`,
          rule.trigger.windowSeconds,
        );
      }

      const triggered = rule.trigger.type === "caps_flood"
        ? count >= rule.trigger.threshold
        : count > rule.trigger.threshold;
      if (triggered) {
        anyTriggered = true;
        await this.#executeRuleAction(event, cfg, rule, count);
        await this.#triggerChainedRules(event, cfg, rule.id);
      }
    }

    return anyTriggered;
  }

  async #triggerChainedRules(
    event: IncomingMessageEvent,
    cfg: GuildConfig,
    parentRuleId: string,
  ): Promise<void> {
    const children = (cfg.automationRules ?? []).filter(
      (r) =>
        r.enabled &&
        r.trigger.type === "spam_repeat_strikes" &&
        r.trigger.parentRuleId === parentRuleId,
    );

    for (const child of children) {
      const strikes = await this.#bus.recordRuleTriggerAndCount(
        event.guildId!,
        event.authorId,
        `strike:${child.id}`,
        child.trigger.windowSeconds,
      );
      if (strikes >= child.trigger.threshold) {
        await this.#executeRuleAction(event, cfg, child, strikes);
        await this.#triggerChainedRules(event, cfg, child.id);
      }
    }
  }

  async #executeRuleAction(
    event: IncomingMessageEvent,
    cfg: GuildConfig,
    rule: AutomationRule,
    count: number,
  ): Promise<void> {
    const guildId = event.guildId!;
    const durationSeconds = rule.action.value ?? 300;
    const durationText = formatDurationHuman(durationSeconds);
    const renderedMsg = renderTemplate(
      rule.action.messageTemplate ||
        "{{user}}, action **{{rule}}** déclenchée dans {{channel}}.",
      {
        user: `<@${event.authorId}>`,
        username: event.authorDisplayName,
        channel: `<#${event.channelId}>`,
        server: guildId,
        count,
        duration: durationText,
        rule: rule.name,
      },
    );

    const msgPayload = rule.action.messageFormat === "embed"
      ? {
        embeds: [
          {
            title: rule.name,
            description: renderedMsg,
            color: 0xeab308,
            timestampIso: new Date().toISOString(),
          },
        ],
      }
      : { content: renderedMsg };

    await this.#discord.deleteMessage(
      event.channelId,
      event.messageId,
      `Sentinel Rule: ${rule.name}`,
    ).catch(() => {});

    if (rule.action.type === "timeout") {
      await this.#discord.timeoutMember(
        guildId,
        event.authorId,
        Math.max(5, durationSeconds) * 1000,
        `Sentinel Rule: ${rule.name}`,
      ).catch(() => {});
      await this.#discord.sendMessage(event.channelId, msgPayload).catch(() => {});
    } else if (rule.action.type === "quarantine" && cfg.quarantineRoleId) {
      await this.#discord.addRole(
        guildId,
        event.authorId,
        cfg.quarantineRoleId,
        `Sentinel Rule: ${rule.name}`,
      ).catch(() => {});
      await this.#discord.sendMessage(event.channelId, msgPayload).catch(() => {});
    } else if (rule.action.type === "kick") {
      await this.#discord.kickMember(guildId, event.authorId, `Sentinel Rule: ${rule.name}`)
        .catch(() => {});
    } else if (rule.action.type === "ban") {
      await this.#discord.banMember(guildId, event.authorId, `Sentinel Rule: ${rule.name}`)
        .catch(() => {});
    } else if (rule.action.type === "log_channel") {
      const targetCh = rule.action.targetChannelId ?? cfg.modLogChannelId ?? event.channelId;
      await this.#discord.sendMessage(targetCh, msgPayload).catch(() => {});
    } else if (rule.action.type === "add_role" && rule.action.targetRoleId) {
      await this.#discord.addRole(
        guildId,
        event.authorId,
        rule.action.targetRoleId,
        `Sentinel Rule: ${rule.name}`,
      ).catch(() => {});
    } else {
      await this.#discord.sendMessage(event.channelId, msgPayload).catch(() => {});
    }

    if (cfg.modLogChannelId) {
      await this.#discord.sendMessage(cfg.modLogChannelId, {
        embeds: [
          {
            title: `Règle déclenchée — ${rule.name}`,
            description: `Membre : <@${event.authorId}> (\`${event.authorId}\`)\n` +
              `Salon : <#${event.channelId}>\n` +
              `Action : \`${rule.action.type}\`${
                rule.action.value ? ` (${durationText})` : ""
              } · Déclencheur : \`${count}\``,
            color: 0xeab308,
            timestampIso: new Date().toISOString(),
          },
        ],
      }).catch(() => {});
    }

    const mappedAction: ModerationAction | undefined = rule.action.type === "timeout"
      ? "timeout"
      : rule.action.type === "kick"
      ? "kick"
      : rule.action.type === "ban"
      ? "ban"
      : rule.action.type === "delete_warn"
      ? "warn"
      : undefined;
    if (mappedAction) {
      await this.#store.createModerationCase({
        guildId,
        targetUserId: event.authorId,
        targetUsername: event.authorDisplayName,
        moderatorId: "sentinel",
        moderatorUsername: "Sentinel (Auto)",
        action: mappedAction,
        reason: `Règle automatique : ${rule.name}`,
        durationSeconds: mappedAction === "timeout" ? durationSeconds : undefined,
      }).catch(() => {});
      await this.#bus.publishEvent({
        type: "dashboard.sync",
        guildId,
        scope: "moderation",
      }).catch(() => {});
    }
  }

  async #evaluateEventChains(
    triggerType: RuleTriggerType,
    ctx: {
      guildId: string;
      userId: string;
      username: string;
      channelId?: string;
      extraVars?: Record<string, string | number>;
    },
    cfg: GuildConfig,
  ): Promise<boolean> {
    const matchingRoots = (cfg.automationRules ?? []).filter(
      (r) => r.enabled && !r.trigger.parentRuleId && r.trigger.type === triggerType,
    );
    let anyTriggered = false;
    for (const rule of matchingRoots) {
      anyTriggered = true;
      await this.#executeEventRule(ctx, cfg, rule, 1);
      await this.#triggerChainedEventRules(ctx, cfg, rule.id);
    }
    return anyTriggered;
  }

  async #triggerChainedEventRules(
    ctx: {
      guildId: string;
      userId: string;
      username: string;
      channelId?: string;
      extraVars?: Record<string, string | number>;
    },
    cfg: GuildConfig,
    parentRuleId: string,
  ): Promise<void> {
    const children = (cfg.automationRules ?? []).filter(
      (r) => r.enabled && r.trigger.parentRuleId === parentRuleId,
    );
    for (const child of children) {
      const count = child.trigger.type === "spam_repeat_strikes"
        ? await this.#bus.recordRuleTriggerAndCount(
          ctx.guildId,
          ctx.userId,
          `strike:${child.id}`,
          child.trigger.windowSeconds,
        )
        : 1;
      if (child.trigger.type !== "spam_repeat_strikes" || count >= child.trigger.threshold) {
        await this.#executeEventRule(ctx, cfg, child, count);
        await this.#triggerChainedEventRules(ctx, cfg, child.id);
      }
    }
  }

  async #executeEventRule(
    ctx: {
      guildId: string;
      userId: string;
      username: string;
      channelId?: string;
      extraVars?: Record<string, string | number>;
    },
    cfg: GuildConfig,
    rule: AutomationRule,
    count: number,
  ): Promise<void> {
    const durationSeconds = rule.action.value ?? 300;
    const durationText = formatDurationHuman(durationSeconds);
    const renderedMsg = renderTemplate(
      rule.action.messageTemplate ||
        "{{user}} — règle **{{rule}}** déclenchée.",
      {
        user: `<@${ctx.userId}>`,
        username: ctx.username,
        channel: ctx.channelId ? `<#${ctx.channelId}>` : `#${ctx.guildId}`,
        server: ctx.guildId,
        count,
        duration: durationText,
        rule: rule.name,
        ...(ctx.extraVars ?? {}),
      },
    );

    const msgPayload = rule.action.messageFormat === "embed"
      ? {
        embeds: [
          {
            title: rule.name,
            description: renderedMsg,
            color: 0xeab308,
            timestampIso: new Date().toISOString(),
          },
        ],
      }
      : { content: renderedMsg };

    if (rule.action.type === "timeout") {
      await this.#discord.timeoutMember(
        ctx.guildId,
        ctx.userId,
        Math.max(5, durationSeconds) * 1000,
        `Automation: ${rule.name}`,
      ).catch(() => {});
    } else if (rule.action.type === "quarantine" && cfg.quarantineRoleId) {
      await this.#discord.addRole(
        ctx.guildId,
        ctx.userId,
        cfg.quarantineRoleId,
        `Automation: ${rule.name}`,
      ).catch(() => {});
    } else if (rule.action.type === "kick") {
      await this.#discord.kickMember(ctx.guildId, ctx.userId, `Automation: ${rule.name}`)
        .catch(() => {});
    } else if (rule.action.type === "ban") {
      await this.#discord.banMember(ctx.guildId, ctx.userId, `Automation: ${rule.name}`)
        .catch(() => {});
    } else if (rule.action.type === "add_role" && rule.action.targetRoleId) {
      await this.#discord.addRole(
        ctx.guildId,
        ctx.userId,
        rule.action.targetRoleId,
        `Automation: ${rule.name}`,
      ).catch(() => {});
    } else if (rule.action.type === "log_channel") {
      const targetCh = rule.action.targetChannelId ?? cfg.modLogChannelId ?? ctx.channelId;
      if (targetCh) {
        await this.#discord.sendMessage(targetCh, msgPayload).catch(() => {});
      }
    } else if (ctx.channelId) {
      await this.#discord.sendMessage(ctx.channelId, msgPayload).catch(() => {});
    }
  }

  async #evaluateWarnThresholdRules(
    guildId: string,
    targetUserId: string,
    activeWarns: number,
    cfg: GuildConfig,
  ): Promise<boolean> {
    const warnRules = (cfg.automationRules ?? []).filter(
      (r) => r.enabled && !r.trigger.parentRuleId && r.trigger.type === "warn_threshold",
    );
    let triggered = false;
    for (const rule of warnRules) {
      if (activeWarns < rule.trigger.threshold) continue;
      triggered = true;
      await this.#executeEventRule(
        {
          guildId,
          userId: targetUserId,
          username: targetUserId,
          extraVars: { count: activeWarns },
        },
        cfg,
        rule,
        activeWarns,
      );
      if (
        rule.action.type === "timeout" ||
        rule.action.type === "kick" ||
        rule.action.type === "ban"
      ) {
        await this.#store.createModerationCase({
          guildId,
          targetUserId,
          targetUsername: targetUserId,
          moderatorId: "sentinel",
          moderatorUsername: "Sentinel (Auto)",
          action: rule.action.type,
          reason: `Seuil de ${activeWarns} avertissements atteint (${rule.name})`,
          durationSeconds: rule.action.type === "timeout" ? (rule.action.value ?? 3600) : undefined,
        }).catch(() => {});
      }
      await this.#triggerChainedEventRules(
        {
          guildId,
          userId: targetUserId,
          username: targetUserId,
          extraVars: { count: activeWarns },
        },
        cfg,
        rule.id,
      );
    }
    return triggered;
  }

  // ===========================================================================
  // Sondages Distribués Multi-Serveurs
  // ===========================================================================
  async notifyDistributionVoteForPoll(pollId: string): Promise<number> {
    const poll = await this.#store.getPollById(pollId);
    if (!poll || poll.status !== "voting_distribution") return 0;
    const optedIn = await this.#store.listOptedInPollGuilds(poll.targetLocale);
    let notified = 0;
    for (const entry of optedIn) {
      try {
        const counts = await this.#store.getPollDistributionVoteCounts(poll.id, entry.guildId);
        const payload = this.#buildDistributionVotePayload(poll, counts);
        const messageId = await this.#discord.sendMessage(entry.channelId, payload);
        await this.#store.recordPollDeployment({
          pollId: poll.id,
          guildId: entry.guildId,
          channelId: entry.channelId,
          messageId,
        });
        notified++;
      } catch (err) {
        this.#logger.warn("Failed to notify guild for poll distribution vote", {
          pollId: poll.id,
          guildId: entry.guildId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return notified;
  }

  #buildDistributionVotePayload(
    poll: DistributedPollRecord,
    counts: { yes: number; no: number },
  ): { embeds: BotEmbed[]; buttons: BotButtonSpec[] } {
    return {
      embeds: [
        {
          title: `Proposition de sondage distribué : ${poll.title}`,
          description: `${poll.description ? `${poll.description}\n\n` : ""}` +
            `Ce sondage a été validé par **Nox Corp**. Les membres de ce serveur peuvent voter pour accepter ou refuser sa diffusion.\n\n` +
            `• **Langue cible :** \`${poll.targetLocale}\`\n` +
            `• **Durée :** ${Math.round(poll.durationSeconds / 3600)}h\n` +
            `• **Publication prévue :** ${poll.publishAtIso ?? "Immédiate"}\n` +
            `• **Votes actuels :** Pour **${counts.yes}** · Contre **${counts.no}**`,
          color: 0xeab308,
          footerText: "Accepté par défaut sauf si une majorité vote Contre",
          timestampIso: poll.createdAtIso,
        },
      ],
      buttons: [
        {
          customId: `poll:dist_vote:${poll.id}:yes`,
          label: "Accepter sur ce serveur",
          style: "success",
        },
        {
          customId: `poll:dist_vote:${poll.id}:no`,
          label: "Refuser sur ce serveur",
          style: "danger",
        },
      ],
    };
  }

  async processPollLifecycle(nowMs = Date.now()): Promise<void> {
    const nowIso = new Date(nowMs).toISOString();

    // 1. Publier les sondages planifiés arrivés à échéance (en respectant les votes de distribution)
    const dueToPublish = await this.#store.listPolls({
      status: "voting_distribution",
      dueToPublishBeforeIso: nowIso,
    });
    for (const poll of dueToPublish) {
      const endsAtIso = new Date(nowMs + poll.durationSeconds * 1000).toISOString();
      await this.#store.updatePollStatus(poll.id, "active", { endsAtIso });
      await this.deployDistributedPoll(poll.id, undefined, true);
      await this.#bus.publishEvent({ type: "poll.deploy", pollId: poll.id }).catch(() => {});
    }

    // 2. Clôturer les sondages expirés et remplacer le message Discord par les résultats + stats
    const dueToClose = await this.#store.listPolls({
      status: "active",
      dueToCloseBeforeIso: nowIso,
    });
    for (const poll of dueToClose) {
      await this.#store.updatePollStatus(poll.id, "closed");
      if (poll.scope === "distributed") {
        await this.#bus.publishEvent({ type: "poll.closed", pollId: poll.id }).catch(() => {});
      }
      await this.refreshDistributedPoll(poll.id);
    }
  }

  async deployDistributedPoll(
    pollId: string,
    fallbackTarget?: { guildId: string; channelId: string },
    filterByDistributionVote = false,
  ): Promise<number> {
    const poll = await this.#store.getPollById(pollId);
    if (!poll || poll.status !== "active") return 0;

    const existingDeps = await this.#store.listPollDeployments(pollId);
    const existingByGuild = new Map(existingDeps.map((d) => [d.guildId, d]));

    const optedIn = await this.#store.listOptedInPollGuilds(poll.targetLocale);
    const targets = new Map<string, string>();
    for (const entry of optedIn) {
      if (filterByDistributionVote) {
        const dv = await this.#store.getPollDistributionVoteCounts(pollId, entry.guildId);
        if (dv.no > dv.yes) {
          const prev = existingByGuild.get(entry.guildId);
          if (prev) {
            await this.#discord.editMessage(prev.channelId, prev.messageId, {
              embeds: [
                {
                  title: `Sondage refusé par la communauté : ${poll.title}`,
                  description:
                    `Ce serveur a voté contre la diffusion de ce sondage (${dv.yes} Pour / ${dv.no} Contre).`,
                  color: 0x6e6c66,
                },
              ],
              buttons: [],
            }).catch(() => {});
          }
          continue;
        }
      }
      targets.set(entry.guildId, entry.channelId);
    }
    if (fallbackTarget && !targets.has(fallbackTarget.guildId)) {
      targets.set(fallbackTarget.guildId, fallbackTarget.channelId);
    }

    const { counts, totalVotes } = await this.#store.getPollVoteCounts(pollId);
    const demographics = await this.#store.getPollDemographicStats(pollId);
    const payload = this.#buildPollMessagePayload(
      poll,
      counts,
      totalVotes,
      targets.size,
      demographics,
    );

    let deployedCount = 0;
    for (const [guildId, channelId] of targets.entries()) {
      try {
        const existing = existingByGuild.get(guildId);
        let messageId: string;
        if (existing) {
          await this.#discord.editMessage(existing.channelId, existing.messageId, payload);
          messageId = existing.messageId;
        } else {
          messageId = await this.#discord.sendMessage(channelId, payload);
          await this.#store.recordPollDeployment({
            pollId: poll.id,
            guildId,
            channelId,
            messageId,
          });
        }
        deployedCount++;
      } catch (err) {
        this.#logger.warn("Failed to deploy distributed poll to guild", {
          pollId: poll.id,
          guildId,
          channelId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return deployedCount;
  }

  async refreshDistributedPoll(pollId: string): Promise<void> {
    const existingTimer = this.#pollRefreshTimers.get(pollId);
    if (existingTimer) clearTimeout(existingTimer);

    const poll = await this.#store.getPollById(pollId);
    if (!poll) return;
    const deployments = await this.#store.listPollDeployments(pollId);
    if (deployments.length === 0) return;

    const { counts, totalVotes } = await this.#store.getPollVoteCounts(pollId);
    const demographics = await this.#store.getPollDemographicStats(pollId);
    const payload = this.#buildPollMessagePayload(
      poll,
      counts,
      totalVotes,
      deployments.length,
      demographics,
    );

    for (const dep of deployments) {
      await this.#discord.editMessage(dep.channelId, dep.messageId, payload).catch(() => {});
    }
  }

  #buildPollMessagePayload(
    poll: DistributedPollRecord,
    counts: number[],
    totalVotes: number,
    guildCount: number,
    demographics?: PollDemographicStats,
  ): { embeds: BotEmbed[]; buttons: BotButtonSpec[] } {
    const isClosed = poll.status !== "active";
    const lines = poll.options.map((opt, idx) => {
      const cnt = counts[idx] ?? 0;
      const pct = totalVotes > 0 ? Math.round((cnt / totalVotes) * 100) : 0;
      const filled = Math.round(pct / 10);
      const bar = "█".repeat(filled) + "░".repeat(10 - filled);
      return `**${idx + 1}. ${opt}**\n\`${bar}\` **${pct}%** (${cnt} vote${cnt > 1 ? "s" : ""})`;
    });

    let statsBlock = "";
    if (isClosed && demographics && totalVotes > 0) {
      const fmtMap = (m: Record<string, number>) =>
        Object.entries(m)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([k, v]) => `${k}: ${v}`)
          .join(" · ");
      const gStr = fmtMap(demographics.byGender);
      const aStr = fmtMap(demographics.byAgeBucket);
      const nStr = fmtMap(demographics.byNationality);
      statsBlock = `\n\n**Statistiques anonymes :**` +
        (gStr ? `\n• Genre : ${gStr}` : "") +
        (aStr ? `\n• Âge : ${aStr}` : "") +
        (nStr ? `\n• Nationalités : ${nStr}` : "");
    }

    const headerDesc = poll.description ? `${poll.description}\n\n` : "";
    const scopeLabel = poll.scope === "local" ? "Sondage local" : "Sondage distribué";
    const embed: BotEmbed = {
      title: `${isClosed ? "[RÉSULTATS FINAUX] " : ""}${poll.title}`,
      description: `${headerDesc}${lines.join("\n\n")}${statsBlock}`,
      url: poll.isPublic ? `${this.#portalBaseUrl}/polls/${poll.slug}` : undefined,
      color: isClosed ? 0x2fb89a : 0xeab308,
      footerText: `${scopeLabel} · ${totalVotes} vote(s) · ${guildCount} serveur(s)`,
      timestampIso: poll.createdAtIso,
    };

    const buttons: BotButtonSpec[] = isClosed
      ? (poll.isPublic
        ? [{
          label: "Voir les résultats et stats en ligne",
          style: "link",
          url: `${this.#portalBaseUrl}/polls/${poll.slug}`,
        }]
        : [])
      : [
        ...poll.options.slice(0, 4).map((opt, idx) => ({
          customId: `poll:vote:${poll.id}:${idx}`,
          label: `${idx + 1}. ${opt}`.slice(0, 80),
          style: "primary" as const,
        })),
        ...(poll.isPublic
          ? [{
            label: "Page publique",
            style: "link" as const,
            url: `${this.#portalBaseUrl}/polls/${poll.slug}`,
          }]
          : []),
      ];

    return { embeds: [embed], buttons };
  }
}
