import {
  computeFeedItemHash,
  generateOpaqueToken,
  generateTicketTranscriptHtml,
  generateTicketTranscriptMarkdown,
  type LinkFixRuleId,
  type Logger,
  parseSyndicationFeed,
  rewriteSocialLinks,
  type RuntimeCoordBus,
  type SentinelEvent,
  type SentinelStore,
} from "@sentinel/shared";
import type { DiscordAdapter } from "./discord/adapter.ts";
import { evaluateIncomingMember } from "./modules/gatekeeper/evaluator.ts";

export interface BotEngineDependencies {
  store: SentinelStore;
  bus: RuntimeCoordBus;
  discord: DiscordAdapter;
  portalBaseUrl: string;
  logger: Logger;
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
  content: string;
  hasAttachments: boolean;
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

  constructor(deps: BotEngineDependencies) {
    this.#store = deps.store;
    this.#bus = deps.bus;
    this.#discord = deps.discord;
    this.#portalBaseUrl = deps.portalBaseUrl.replace(/\/+$/, "");
    this.#logger = deps.logger;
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
    }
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
  }

  // ===========================================================================
  // Module C — Link Fixer (Webhook Transparent + Repli Pièces Jointes)
  // ===========================================================================
  async handleMessageCreate(event: IncomingMessageEvent): Promise<void> {
    if (!event.guildId || event.isBot || event.isWebhook || !event.content.trim()) return;

    const cfg = await this.#store.getGuildConfig(event.guildId);
    if (!cfg.linkFixerEnabled) return;

    const rewrite = rewriteSocialLinks(event.content, {
      disabledRules: cfg.disabledLinkRules,
    });
    if (!rewrite.modified) return;

    // Cas particulier : message contenant un fichier uploadé -> conserver le message et supprimer uniquement l'embed cassé
    if (event.hasAttachments) {
      await this.#discord.suppressMessageEmbeds(event.channelId, event.messageId);
      const linksOnly = rewrite.replacements.map((r) => r.rewritten).join("\n");
      await this.#discord.sendMessage(event.channelId, {
        content: linksOnly,
        replyToMessageId: event.messageId,
      });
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
      content: rewrite.content,
      buttons: [
        {
          customId: "linkfixer:delete",
          label: "Supprimer",
          style: "secondary",
          emojiName: "🗑️",
        },
      ],
    });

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
  // Interactions : Boutons & Menus (Gatekeeper, LinkFixer, Tickets)
  // ===========================================================================
  async handleButtonInteraction(event: ButtonOrSelectInteractionEvent): Promise<void> {
    if (!event.guildId) return;

    // 1. Bouton Gatekeeper : générer un lien OAuth personnel à usage unique
    if (event.customId === "gatekeeper:verify") {
      const cfg = await this.#store.getGuildConfig(event.guildId);
      const token = generateOpaqueToken(32);
      await this.#bus.saveVerificationSession(token, {
        guildId: event.guildId,
        discordUserId: event.userId,
        allowedProviders: cfg.requiredOauthProviders,
      });

      const verifyUrl = `${this.#portalBaseUrl}/verify?token=${encodeURIComponent(token)}`;
      await this.#discord.replyInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: true,
        content:
          `🔐 **Lien personnel de vérification OAuth** (valable 10 minutes, usage unique) :\n` +
          `${verifyUrl}`,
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
      const category = event.selectedValues?.[0] ??
        event.customId.split(":")[2] ??
        "support";
      await this.#discord.openModal({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        customId: `ticket:open_modal:${category}`,
        title: `Nouveau Ticket (${category})`,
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
      const updated = await this.#store.claimTicket(event.channelId, event.userId);
      if (!updated) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Ticket introuvable ou déjà fermé.",
        });
        return;
      }
      await this.#discord.replyInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: false,
        content: `🙋 Ce ticket est désormais pris en charge par <@${event.userId}>.`,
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
    }
  }

  // ===========================================================================
  // Interactions : Soumission de Modales (Tickets & Publication News)
  // ===========================================================================
  async handleModalSubmit(event: ModalSubmitInteractionEvent): Promise<void> {
    if (!event.guildId) return;

    // 1. Création effective d'un Ticket en Fil Privé (Private Thread)
    if (event.customId.startsWith("ticket:open_modal:")) {
      const category = event.customId.slice("ticket:open_modal:".length) || "support";
      const cfg = await this.#store.getGuildConfig(event.guildId);
      const openCount = await this.#store.countOpenTicketsByAuthor(event.guildId, event.userId);

      if (openCount >= cfg.maxOpenTicketsPerUser) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content:
            `Vous avez déjà atteint la limite de **${cfg.maxOpenTicketsPerUser}** ticket(s) ouvert(s).`,
        });
        return;
      }

      const subject = (event.fields.subject ?? "Demande").trim().slice(0, 80);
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
        category,
        subject,
      });

      const staffPing = cfg.staffRoleId ? `<@&${cfg.staffRoleId}>` : "";
      await this.#discord.sendMessage(threadId, {
        content: `<@${event.userId}> ${staffPing}`.trim(),
        allowRoleMentionIds: cfg.staffRoleId ? [cfg.staffRoleId] : [],
        embeds: [
          {
            title: `Ticket #${ticket.id} — ${subject}`,
            description:
              `**Catégorie :** \`${category}\`\n**Auteur :** <@${event.userId}>\n\n${description}`,
            color: 0x5865f2,
            timestampIso: ticket.createdAtIso,
          },
        ],
        buttons: [
          {
            customId: "ticket:claim",
            label: "Prendre en charge",
            style: "primary",
            emojiName: "🙋",
          },
          {
            customId: "ticket:close_prompt",
            label: "Fermer le ticket",
            style: "danger",
            emojiName: "🔒",
          },
        ],
      });

      await this.#discord.replyInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: true,
        content: `✅ Votre ticket a été ouvert dans <#${threadId}>.`,
      });
      return;
    }

    // 2. Clôture d'un Ticket + Génération & Envoi des Transcripts Markdown & HTML
    if (event.customId === "ticket:close_modal") {
      const reason = (event.fields.reason ?? "").trim() || "Résolu";
      const closed = await this.#store.closeTicket(event.channelId, event.userId, reason);
      if (!closed) {
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "Ticket introuvable.",
        });
        return;
      }

      const cfg = await this.#store.getGuildConfig(event.guildId);
      const messages = await this.#discord.fetchThreadTranscriptMessages(event.channelId);

      const meta = {
        ticketId: closed.id,
        guildName: event.guildId,
        category: closed.category,
        subject: closed.subject,
        openedByTag: closed.authorId,
        claimedByTag: closed.claimedBy,
        closedByTag: `${event.username} (${event.userId})`,
        closeReason: reason,
        openedAtIso: closed.createdAtIso,
        closedAtIso: closed.closedAtIso ?? new Date().toISOString(),
      };

      const mdTranscript = generateTicketTranscriptMarkdown(meta, messages);
      const htmlTranscript = generateTicketTranscriptHtml(meta, messages);

      if (cfg.ticketLogChannelId) {
        await this.#discord.sendMessage(cfg.ticketLogChannelId, {
          embeds: [
            {
              title: `Ticket #${closed.id} clôturé — ${closed.subject}`,
              description: `Auteur : <@${closed.authorId}>\n` +
                `Pris en charge par : ${
                  closed.claimedBy ? `<@${closed.claimedBy}>` : "Non assigné"
                }\n` +
                `Fermé par : <@${event.userId}>\n` +
                `Motif : ${reason}`,
              color: 0x64748b,
              timestampIso: meta.closedAtIso,
            },
          ],
          files: [
            {
              name: `ticket-${closed.id}.md`,
              content: mdTranscript,
              contentType: "text/markdown; charset=utf-8",
            },
            {
              name: `ticket-${closed.id}.html`,
              content: htmlTranscript,
              contentType: "text/html; charset=utf-8",
            },
          ],
        });
      }

      await this.#discord.replyInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: false,
        content: `🔒 Ticket clôturé par <@${event.userId}> (${reason}). Archivage du fil...`,
      });

      await this.#discord.archiveAndLockThread(event.channelId);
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

  // ===========================================================================
  // Commandes Slash d'Administration (/gatekeeper, /ticket, /news, /linkfixer)
  // ===========================================================================
  async handleSlashCommand(event: SlashCommandInteractionEvent): Promise<void> {
    if (!event.guildId) return;

    if (!event.isAdminOrStaff) {
      await this.#discord.replyInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: true,
        content: "Cette commande est réservée aux administrateurs et au staff du serveur.",
      });
      return;
    }

    // 1. /gatekeeper config | raid | panel
    if (event.commandName === "gatekeeper") {
      if (event.subcommand === "config") {
        const patch: Record<string, unknown> = {};
        if (typeof event.options.min_age_days === "number") {
          patch.minAccountAgeDays = event.options.min_age_days;
        }
        if (typeof event.options.require_avatar === "boolean") {
          patch.requireAvatar = event.options.require_avatar;
        }
        if (typeof event.options.quarantine_role === "string") {
          patch.quarantineRoleId = event.options.quarantine_role;
        }
        if (typeof event.options.verified_role === "string") {
          patch.verifiedRoleId = event.options.verified_role;
        }
        if (typeof event.options.mod_log_channel === "string") {
          patch.modLogChannelId = event.options.mod_log_channel;
        }
        const updated = await this.#store.upsertGuildConfig(event.guildId, patch);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content:
            `✅ Configuration Gatekeeper mise à jour (âge min: **${updated.minAccountAgeDays}j**, avatar requis: **${updated.requireAvatar}**).`,
        });
        return;
      }

      if (event.subcommand === "raid") {
        const active = Boolean(event.options.active);
        await this.#store.upsertGuildConfig(event.guildId, { raidModeActive: active });
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: false,
          content: active
            ? "🚨 **Mode Raid activé** : tous les nouveaux arrivants devront valider leur identité OAuth."
            : "✅ **Mode Raid désactivé** : retour au filtrage hybride standard.",
        });
        return;
      }

      if (event.subcommand === "panel") {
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
              emojiName: "🔐",
            },
          ],
        });
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "✅ Panneau de vérification publié.",
        });
        return;
      }
    }

    // 2. /ticket setup | add | remove
    if (event.commandName === "ticket") {
      if (event.subcommand === "setup") {
        const patch: Record<string, unknown> = {};
        if (typeof event.options.staff_role === "string") {
          patch.staffRoleId = event.options.staff_role;
        }
        if (typeof event.options.log_channel === "string") {
          patch.ticketLogChannelId = event.options.log_channel;
        }
        if (typeof event.options.max_open === "number") {
          patch.maxOpenTicketsPerUser = event.options.max_open;
        }
        await this.#store.upsertGuildConfig(event.guildId, patch);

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
                emojiName: "🛠️",
              },
              {
                label: "Signalement",
                value: "report",
                description: "Signaler un comportement ou un problème",
                emojiName: "🚨",
              },
              {
                label: "Contestation Vérification OAuth",
                value: "oauth-appeal",
                description: "Aide concernant le filtrage ou OAuth",
                emojiName: "🔐",
              },
              {
                label: "Partenariat / Autre",
                value: "other",
                description: "Toute autre demande",
                emojiName: "📩",
              },
            ],
          },
        });

        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: true,
          content: "✅ Panneau de tickets déployé.",
        });
        return;
      }

      if (event.subcommand === "add" && typeof event.options.user === "string") {
        await this.#discord.addThreadMember(event.channelId, event.options.user);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: false,
          content: `➕ <@${event.options.user}> a été ajouté au ticket.`,
        });
        return;
      }

      if (event.subcommand === "remove" && typeof event.options.user === "string") {
        await this.#discord.removeThreadMember(event.channelId, event.options.user);
        await this.#discord.replyInteraction({
          interactionId: event.interactionId,
          interactionToken: event.interactionToken,
          ephemeral: false,
          content: `➖ <@${event.options.user}> a été retiré du ticket.`,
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
          content: `✅ Actualité publiée dans <#${targetChannel}>.`,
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
          content: `🗓️ News #${scheduled.id} programmée pour **${scheduled.publishAtIso}**.`,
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
          content: `✅ Source de news **#${feed.id}** (${feed.name}) enregistrée.${extra}`,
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
          content: ok ? "✅ Source supprimée." : "Source introuvable.",
        });
        return;
      }
    }

    // 4. /linkfixer config
    if (event.commandName === "linkfixer") {
      const enabled = typeof event.options.enabled === "boolean" ? event.options.enabled : true;
      const disabledCsv = typeof event.options.disabled_platforms === "string"
        ? event.options.disabled_platforms
        : "";
      const disabledRules = disabledCsv
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((s): s is LinkFixRuleId =>
          ["x", "instagram", "threads", "tiktok", "reddit", "bluesky"].includes(s)
        );
      await this.#store.upsertGuildConfig(event.guildId, {
        linkFixerEnabled: enabled,
        disabledLinkRules: disabledRules,
      });
      await this.#discord.replyInteraction({
        interactionId: event.interactionId,
        interactionToken: event.interactionToken,
        ephemeral: true,
        content: `✅ Link Fixer : **${enabled ? "activé" : "désactivé"}**` +
          (disabledRules.length > 0 ? ` (exclus : \`${disabledRules.join(", ")}\`)` : ""),
      });
    }
  }
}
