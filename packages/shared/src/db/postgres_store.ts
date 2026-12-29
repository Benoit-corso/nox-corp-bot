import postgres from "postgres";
import { createDefaultAutomationRules, sanitizeAutomationRules } from "../automation/rules.ts";
import {
  computeAgeBucket,
  createEmptyDemographicStats,
  type PollDemographicStats,
  type VoterDemographicProfile,
  type VoterGender,
} from "../demographics.ts";
import type { LinkFixRuleId } from "../link_fixer/rewriter.ts";
import type { OAuthProviderId } from "../oauth/types.ts";
import {
  type AntiSpamAction,
  createDefaultGuildConfig,
  type DistributedPollDeploymentRecord,
  type DistributedPollRecord,
  type DistributedPollStatus,
  type DistributedPollWithResults,
  type GuildConfig,
  type GuildLocale,
  mergeGuildConfigPatch,
  type ModerationAction,
  type ModerationCaseRecord,
  type NewsFeedRecord,
  type PollScope,
  sanitizeDynamicVoiceTriggers,
  type ScheduledNewsRecord,
  type SentinelStore,
  type SybilCheckResult,
  type TicketRecord,
} from "./types.ts";

export interface ResolvedPostgresOptions {
  ssl: "require" | false;
  prepare: boolean;
}

/**
 * Détecte automatiquement les paramètres TLS et PgBouncer/Supavisor (ex: Supabase Pooler `:6543`).
 */
export function resolvePostgresConnectionOptions(databaseUrl: string): ResolvedPostgresOptions {
  let parsed: URL | undefined;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    // URL non standard : repli sécurisé par défaut
  }

  const host = parsed?.hostname.toLowerCase() ?? "";
  const port = parsed?.port ?? "";
  const sslMode = parsed?.searchParams.get("sslmode")?.toLowerCase();
  const pgbouncer = parsed?.searchParams.get("pgbouncer")?.toLowerCase();

  const isSupabase = host.endsWith(".supabase.co") || host.endsWith(".pooler.supabase.com");
  const requireSsl = isSupabase || sslMode === "require" || sslMode === "verify-full";

  // Seul le mode "transaction" (port 6543 / pgbouncer=true) est incompatible avec les requêtes
  // préparées nommées. Le Session Pooler Supabase (port 5432) les supporte.
  const isTransactionPooler = port === "6543" || pgbouncer === "true";

  return {
    ssl: requireSsl ? "require" : false,
    prepare: !isTransactionPooler,
  };
}

/**
 * Implémentation PostgreSQL de production de `SentinelStore` (compatible PostgreSQL dédié et Supabase privé).
 */
export class PostgresStore implements SentinelStore {
  readonly sql: postgres.Sql;

  constructor(databaseUrl: string) {
    const connOpts = resolvePostgresConnectionOptions(databaseUrl);
    this.sql = postgres(databaseUrl, {
      max: 10,
      idle_timeout: 20,
      connect_timeout: 15,
      ssl: connOpts.ssl,
      prepare: connOpts.prepare,
    });
  }

  async migrate(): Promise<void> {
    for (
      const file of [
        "001_initial_schema.sql",
        "002_dashboard_settings.sql",
        "003_automation_rules_and_polls.sql",
        "004_ticket_management.sql",
        "005_dynamic_voice_enabled.sql",
        "006_moderation_and_ticket_meta.sql",
        "007_message_format_and_voice_panel.sql",
        "008_polls_v2_demographics.sql",
        "009_dynamic_voice_triggers.sql",
      ]
    ) {
      const schemaUrl = new URL(`./migrations/${file}`, import.meta.url);
      const sqlText = await Deno.readTextFile(schemaUrl);
      await this.sql.unsafe(sqlText);
    }
  }

  async close(): Promise<void> {
    await this.sql.end({ timeout: 5 });
  }

  async ping(): Promise<boolean> {
    try {
      await this.sql`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  async hasGuildConfig(guildId: string): Promise<boolean> {
    const rows = await this.sql`
      SELECT 1 FROM guild_configs WHERE guild_id = ${guildId} LIMIT 1
    `;
    return rows.length > 0;
  }

  async getGuildConfig(guildId: string): Promise<GuildConfig> {
    const rows = await this.sql`
      SELECT * FROM guild_configs WHERE guild_id = ${guildId} LIMIT 1
    `;
    if (rows.length === 0) {
      const defaults = createDefaultGuildConfig(guildId);
      await this.sql`
        INSERT INTO guild_configs (guild_id) VALUES (${guildId})
        ON CONFLICT (guild_id) DO NOTHING
      `;
      return defaults;
    }
    return this.#mapGuildConfig(rows[0]);
  }

  async upsertGuildConfig(
    guildId: string,
    patch: Partial<Omit<GuildConfig, "guildId">>,
  ): Promise<GuildConfig> {
    const current = await this.getGuildConfig(guildId);
    const merged = mergeGuildConfigPatch(current, patch);
    const rows = await this.sql`
      INSERT INTO guild_configs (
        guild_id, locale, min_account_age_days, require_avatar, raid_mode_active,
        raid_threshold_count, raid_window_seconds, quarantine_role_id,
        verified_role_id, staff_role_id, mod_log_channel_id,
        verification_channel_id, ticket_log_channel_id, max_open_tickets_per_user,
        tickets_locked, next_ticket_number,
        link_fixer_enabled, disabled_link_rules, required_oauth_providers,
        anti_spam_enabled, anti_spam_max_messages, anti_spam_window_seconds, anti_spam_action,
        dynamic_voice_enabled, dynamic_voice_control_panel_enabled,
        dynamic_voice_lobby_channel_id, dynamic_voice_category_id, dynamic_voice_name_template,
        dynamic_voice_triggers,
        initial_setup_completed,
        automation_rules, welcome_message_template, welcome_message_format,
        ticket_welcome_template, ticket_welcome_format,
        distributed_polls_enabled, distributed_polls_channel_id,
        updated_at
      ) VALUES (
        ${merged.guildId},
        ${merged.locale},
        ${merged.minAccountAgeDays},
        ${merged.requireAvatar},
        ${merged.raidModeActive},
        ${merged.raidThresholdCount},
        ${merged.raidWindowSeconds},
        ${merged.quarantineRoleId ?? null},
        ${merged.verifiedRoleId ?? null},
        ${merged.staffRoleId ?? null},
        ${merged.modLogChannelId ?? null},
        ${merged.verificationChannelId ?? null},
        ${merged.ticketLogChannelId ?? null},
        ${merged.maxOpenTicketsPerUser},
        ${merged.ticketsLocked},
        ${merged.nextTicketNumber},
        ${merged.linkFixerEnabled},
        ${merged.disabledLinkRules},
        ${merged.requiredOauthProviders},
        ${merged.antiSpamEnabled},
        ${merged.antiSpamMaxMessages},
        ${merged.antiSpamWindowSeconds},
        ${merged.antiSpamAction},
        ${merged.dynamicVoiceEnabled},
        ${merged.dynamicVoiceControlPanelEnabled},
        ${merged.dynamicVoiceLobbyChannelId ?? null},
        ${merged.dynamicVoiceCategoryId ?? null},
        ${merged.dynamicVoiceNameTemplate},
        ${JSON.stringify(merged.dynamicVoiceTriggers)}::jsonb,
        ${merged.initialSetupCompleted},
        ${JSON.stringify(merged.automationRules)}::jsonb,
        ${merged.welcomeMessageTemplate},
        ${merged.welcomeMessageFormat},
        ${merged.ticketWelcomeTemplate},
        ${merged.ticketWelcomeFormat},
        ${merged.distributedPollsEnabled},
        ${merged.distributedPollsChannelId ?? null},
        NOW()
      )
      ON CONFLICT (guild_id) DO UPDATE SET
        locale = EXCLUDED.locale,
        min_account_age_days = EXCLUDED.min_account_age_days,
        require_avatar = EXCLUDED.require_avatar,
        raid_mode_active = EXCLUDED.raid_mode_active,
        raid_threshold_count = EXCLUDED.raid_threshold_count,
        raid_window_seconds = EXCLUDED.raid_window_seconds,
        quarantine_role_id = EXCLUDED.quarantine_role_id,
        verified_role_id = EXCLUDED.verified_role_id,
        staff_role_id = EXCLUDED.staff_role_id,
        mod_log_channel_id = EXCLUDED.mod_log_channel_id,
        verification_channel_id = EXCLUDED.verification_channel_id,
        ticket_log_channel_id = EXCLUDED.ticket_log_channel_id,
        max_open_tickets_per_user = EXCLUDED.max_open_tickets_per_user,
        tickets_locked = EXCLUDED.tickets_locked,
        next_ticket_number = EXCLUDED.next_ticket_number,
        link_fixer_enabled = EXCLUDED.link_fixer_enabled,
        disabled_link_rules = EXCLUDED.disabled_link_rules,
        required_oauth_providers = EXCLUDED.required_oauth_providers,
        anti_spam_enabled = EXCLUDED.anti_spam_enabled,
        anti_spam_max_messages = EXCLUDED.anti_spam_max_messages,
        anti_spam_window_seconds = EXCLUDED.anti_spam_window_seconds,
        anti_spam_action = EXCLUDED.anti_spam_action,
        dynamic_voice_enabled = EXCLUDED.dynamic_voice_enabled,
        dynamic_voice_control_panel_enabled = EXCLUDED.dynamic_voice_control_panel_enabled,
        dynamic_voice_lobby_channel_id = EXCLUDED.dynamic_voice_lobby_channel_id,
        dynamic_voice_category_id = EXCLUDED.dynamic_voice_category_id,
        dynamic_voice_name_template = EXCLUDED.dynamic_voice_name_template,
        dynamic_voice_triggers = EXCLUDED.dynamic_voice_triggers,
        initial_setup_completed = EXCLUDED.initial_setup_completed,
        automation_rules = EXCLUDED.automation_rules,
        welcome_message_template = EXCLUDED.welcome_message_template,
        welcome_message_format = EXCLUDED.welcome_message_format,
        ticket_welcome_template = EXCLUDED.ticket_welcome_template,
        ticket_welcome_format = EXCLUDED.ticket_welcome_format,
        distributed_polls_enabled = EXCLUDED.distributed_polls_enabled,
        distributed_polls_channel_id = EXCLUDED.distributed_polls_channel_id,
        updated_at = NOW()
      RETURNING *
    `;
    return this.#mapGuildConfig(rows[0]);
  }

  async purgeGuildData(guildId: string): Promise<void> {
    await this.sql.begin(async (tx) => {
      const q = tx as unknown as postgres.Sql;
      await q`DELETE FROM scheduled_news WHERE guild_id = ${guildId}`;
      await q`DELETE FROM news_feeds WHERE guild_id = ${guildId}`;
      await q`DELETE FROM moderation_cases WHERE guild_id = ${guildId}`;
      await q`DELETE FROM tickets WHERE guild_id = ${guildId}`;
      await q`DELETE FROM oauth_identities WHERE guild_id = ${guildId}`;
      await q`DELETE FROM guild_configs WHERE guild_id = ${guildId}`;
    });
  }

  async recordOAuthIdentity(params: {
    guildId: string;
    discordUserId: string;
    provider: OAuthProviderId;
    accountHash: string;
  }): Promise<SybilCheckResult> {
    const existing = await this.sql`
      SELECT discord_user_id FROM oauth_identities
      WHERE guild_id = ${params.guildId}
        AND provider = ${params.provider}
        AND account_hash = ${params.accountHash}
      LIMIT 1
    `;
    if (existing.length > 0) {
      const ownerId = String(existing[0].discord_user_id);
      if (ownerId !== params.discordUserId) {
        return { ok: false, existingDiscordUserId: ownerId };
      }
      return { ok: true };
    }

    const inserted = await this.sql`
      INSERT INTO oauth_identities (guild_id, discord_user_id, provider, account_hash)
      VALUES (${params.guildId}, ${params.discordUserId}, ${params.provider}, ${params.accountHash})
      ON CONFLICT (guild_id, provider, account_hash) DO NOTHING
      RETURNING discord_user_id
    `;
    if (inserted.length === 0) {
      const raceOwner = await this.sql`
        SELECT discord_user_id FROM oauth_identities
        WHERE guild_id = ${params.guildId}
          AND provider = ${params.provider}
          AND account_hash = ${params.accountHash}
        LIMIT 1
      `;
      const ownerId = String(raceOwner[0]?.discord_user_id ?? "");
      if (ownerId && ownerId !== params.discordUserId) {
        return { ok: false, existingDiscordUserId: ownerId };
      }
    }
    return { ok: true };
  }

  async listLinkedOAuthProviders(
    guildId: string,
    discordUserId: string,
  ): Promise<OAuthProviderId[]> {
    const rows = await this.sql`
      SELECT DISTINCT provider FROM oauth_identities
      WHERE guild_id = ${guildId} AND discord_user_id = ${discordUserId}
    `;
    return rows.map((r) => String(r.provider) as OAuthProviderId);
  }

  async countOpenTicketsByAuthor(guildId: string, authorId: string): Promise<number> {
    const rows = await this.sql`
      SELECT COUNT(*)::int AS cnt FROM tickets
      WHERE guild_id = ${guildId} AND author_id = ${authorId} AND status <> 'closed'
    `;
    return Number(rows[0]?.cnt ?? 0);
  }

  async countOpenTicketsByGuild(guildId: string): Promise<number> {
    const rows = await this.sql`
      SELECT COUNT(*)::int AS cnt FROM tickets
      WHERE guild_id = ${guildId} AND status <> 'closed'
    `;
    return Number(rows[0]?.cnt ?? 0);
  }

  async listGuildTickets(guildId: string, limit = 100): Promise<TicketRecord[]> {
    const rows = await this.sql`
      SELECT * FROM tickets
      WHERE guild_id = ${guildId}
      ORDER BY id DESC
      LIMIT ${limit}
    `;
    return rows.map((r) => this.#mapTicket(r));
  }

  async resetGuildTicketCounter(
    guildId: string,
  ): Promise<{ ok: boolean; openCount: number; deletedThreadIds: string[] }> {
    return await this.sql.begin(async (tx) => {
      const q = tx as unknown as postgres.Sql;
      const openRows = await q`
        SELECT COUNT(*)::int AS cnt FROM tickets
        WHERE guild_id = ${guildId} AND status <> 'closed'
      `;
      const openCount = Number(openRows[0]?.cnt ?? 0);
      if (openCount > 0) return { ok: false, openCount, deletedThreadIds: [] };
      const closedRows = await q`
        SELECT thread_id FROM tickets
        WHERE guild_id = ${guildId} AND status = 'closed'
      `;
      const deletedThreadIds = closedRows.map((r) => String(r.thread_id));
      await q`
        DELETE FROM tickets
        WHERE guild_id = ${guildId} AND status = 'closed'
      `;
      await q`
        INSERT INTO guild_configs (guild_id, next_ticket_number)
        VALUES (${guildId}, 1)
        ON CONFLICT (guild_id) DO UPDATE SET next_ticket_number = 1, updated_at = NOW()
      `;
      return { ok: true, openCount: 0, deletedThreadIds };
    });
  }

  async createTicket(params: {
    guildId: string;
    threadId: string;
    parentChannelId: string;
    authorId: string;
    authorName?: string;
    threadName?: string;
    category: string;
    subject: string;
    attachmentCount?: number;
  }): Promise<TicketRecord> {
    const rows = await this.sql.begin(async (tx) => {
      const q = tx as unknown as postgres.Sql;
      await q`
        INSERT INTO guild_configs (guild_id) VALUES (${params.guildId})
        ON CONFLICT (guild_id) DO NOTHING
      `;
      const cfgRows = await q`
        UPDATE guild_configs
        SET next_ticket_number = next_ticket_number + 1
        WHERE guild_id = ${params.guildId}
        RETURNING next_ticket_number - 1 AS ticket_number
      `;
      const ticketNumber = Number(cfgRows[0]?.ticket_number ?? 1);
      return await q`
        INSERT INTO tickets (
          guild_id, thread_id, parent_channel_id, author_id, author_name,
          thread_name, category, subject, ticket_number, attachment_count
        ) VALUES (
          ${params.guildId}, ${params.threadId}, ${params.parentChannelId},
          ${params.authorId}, ${params.authorName ?? null}, ${params.threadName ?? null},
          ${params.category}, ${params.subject}, ${ticketNumber}, ${params.attachmentCount ?? 0}
        )
        RETURNING *
      `;
    });
    return this.#mapTicket(rows[0]);
  }

  async getTicketByThreadId(threadId: string): Promise<TicketRecord | undefined> {
    const rows = await this.sql`SELECT * FROM tickets WHERE thread_id = ${threadId} LIMIT 1`;
    return rows.length > 0 ? this.#mapTicket(rows[0]) : undefined;
  }

  async claimTicket(
    threadId: string,
    staffUserId: string,
    staffUsername?: string,
  ): Promise<TicketRecord | undefined> {
    const rows = await this.sql`
      UPDATE tickets
      SET claimed_by = ${staffUserId},
          claimed_by_name = ${staffUsername ?? null},
          status = 'claimed'
      WHERE thread_id = ${threadId} AND status <> 'closed'
      RETURNING *
    `;
    return rows.length > 0 ? this.#mapTicket(rows[0]) : undefined;
  }

  async closeTicket(
    threadId: string,
    closedByUserId: string,
    closeReason?: string,
    closedByName?: string,
  ): Promise<TicketRecord | undefined> {
    const rows = await this.sql`
      UPDATE tickets
      SET status = 'closed',
          closed_by = ${closedByUserId},
          closed_by_name = ${closedByName ?? null},
          close_reason = ${closeReason ?? null},
          closed_at = NOW()
      WHERE thread_id = ${threadId}
      RETURNING *
    `;
    return rows.length > 0 ? this.#mapTicket(rows[0]) : undefined;
  }

  async reopenTicket(threadId: string): Promise<TicketRecord | undefined> {
    const rows = await this.sql`
      UPDATE tickets
      SET status = 'open',
          closed_by = NULL,
          closed_by_name = NULL,
          close_reason = NULL,
          closed_at = NULL
      WHERE thread_id = ${threadId}
      RETURNING *
    `;
    return rows.length > 0 ? this.#mapTicket(rows[0]) : undefined;
  }

  async createModerationCase(params: {
    guildId: string;
    targetUserId: string;
    targetUsername: string;
    moderatorId: string;
    moderatorUsername: string;
    action: ModerationAction;
    reason: string;
    durationSeconds?: number;
  }): Promise<ModerationCaseRecord> {
    const rows = await this.sql.begin(async (tx) => {
      const q = tx as unknown as postgres.Sql;
      await q`
        INSERT INTO guild_configs (guild_id) VALUES (${params.guildId})
        ON CONFLICT (guild_id) DO NOTHING
      `;
      const cfgRows = await q`
        UPDATE guild_configs
        SET next_case_number = next_case_number + 1
        WHERE guild_id = ${params.guildId}
        RETURNING next_case_number - 1 AS case_number
      `;
      const caseNumber = Number(cfgRows[0]?.case_number ?? 1);
      return await q`
        INSERT INTO moderation_cases (
          guild_id, case_number, target_user_id, target_username,
          moderator_id, moderator_username, action, reason, duration_seconds
        ) VALUES (
          ${params.guildId}, ${caseNumber}, ${params.targetUserId}, ${params.targetUsername},
          ${params.moderatorId}, ${params.moderatorUsername}, ${params.action},
          ${params.reason}, ${params.durationSeconds ?? null}
        )
        RETURNING *
      `;
    });
    return this.#mapModerationCase(rows[0]);
  }

  async listModerationCases(
    guildId: string,
    options?: { targetUserId?: string; action?: ModerationAction; limit?: number },
  ): Promise<ModerationCaseRecord[]> {
    const limit = Math.max(1, Math.min(200, options?.limit ?? 100));
    const rows = options?.targetUserId && options?.action
      ? await this.sql`
        SELECT * FROM moderation_cases
        WHERE guild_id = ${guildId}
          AND target_user_id = ${options.targetUserId}
          AND action = ${options.action}
        ORDER BY id DESC
        LIMIT ${limit}
      `
      : options?.targetUserId
      ? await this.sql`
        SELECT * FROM moderation_cases
        WHERE guild_id = ${guildId} AND target_user_id = ${options.targetUserId}
        ORDER BY id DESC
        LIMIT ${limit}
      `
      : options?.action
      ? await this.sql`
        SELECT * FROM moderation_cases
        WHERE guild_id = ${guildId} AND action = ${options.action}
        ORDER BY id DESC
        LIMIT ${limit}
      `
      : await this.sql`
        SELECT * FROM moderation_cases
        WHERE guild_id = ${guildId}
        ORDER BY id DESC
        LIMIT ${limit}
      `;
    return rows.map((r) => this.#mapModerationCase(r));
  }

  async countActiveWarnings(guildId: string, targetUserId: string): Promise<number> {
    const rows = await this.sql`
      SELECT COUNT(*)::int AS cnt FROM moderation_cases
      WHERE guild_id = ${guildId}
        AND target_user_id = ${targetUserId}
        AND action = 'warn'
        AND active = TRUE
    `;
    return Number(rows[0]?.cnt ?? 0);
  }

  async revokeModerationCase(guildId: string, caseId: number): Promise<boolean> {
    const rows = await this.sql`
      UPDATE moderation_cases
      SET active = FALSE
      WHERE guild_id = ${guildId} AND id = ${caseId}
      RETURNING id
    `;
    return rows.length > 0;
  }

  async createNewsFeed(params: {
    guildId: string;
    channelId: string;
    name: string;
    sourceType: "rss" | "webhook";
    feedUrl?: string;
    webhookSourceKey?: string;
    rolePingId?: string;
  }): Promise<NewsFeedRecord> {
    const rows = await this.sql`
      INSERT INTO news_feeds (
        guild_id, channel_id, name, source_type, feed_url, webhook_source_key, role_ping_id
      ) VALUES (
        ${params.guildId}, ${params.channelId}, ${params.name}, ${params.sourceType},
        ${params.feedUrl ?? null}, ${params.webhookSourceKey ?? null}, ${params.rolePingId ?? null}
      )
      RETURNING *
    `;
    return this.#mapNewsFeed(rows[0]);
  }

  async listNewsFeeds(guildId?: string): Promise<NewsFeedRecord[]> {
    const rows = guildId
      ? await this
        .sql`SELECT * FROM news_feeds WHERE enabled = TRUE AND guild_id = ${guildId} ORDER BY id ASC`
      : await this.sql`SELECT * FROM news_feeds WHERE enabled = TRUE ORDER BY id ASC`;
    return rows.map((r) => this.#mapNewsFeed(r));
  }

  async getNewsFeedByWebhookKey(webhookSourceKey: string): Promise<NewsFeedRecord | undefined> {
    const rows = await this.sql`
      SELECT * FROM news_feeds WHERE enabled = TRUE AND webhook_source_key = ${webhookSourceKey} LIMIT 1
    `;
    return rows.length > 0 ? this.#mapNewsFeed(rows[0]) : undefined;
  }

  async deleteNewsFeed(guildId: string, feedId: number): Promise<boolean> {
    const rows = await this.sql`
      DELETE FROM news_feeds WHERE id = ${feedId} AND guild_id = ${guildId} RETURNING id
    `;
    return rows.length > 0;
  }

  async updateNewsFeedHttpCache(
    feedId: number,
    cache: { etag?: string; lastModified?: string },
  ): Promise<void> {
    await this.sql`
      UPDATE news_feeds
      SET etag = COALESCE(${cache.etag ?? null}, etag),
          last_modified = COALESCE(${cache.lastModified ?? null}, last_modified)
      WHERE id = ${feedId}
    `;
  }

  async markNewsItemSeen(feedId: number, itemHash: string): Promise<boolean> {
    const rows = await this.sql`
      INSERT INTO news_items (feed_id, item_hash)
      VALUES (${feedId}, ${itemHash})
      ON CONFLICT (feed_id, item_hash) DO NOTHING
      RETURNING id
    `;
    return rows.length > 0;
  }

  async scheduleNews(params: {
    guildId: string;
    channelId: string;
    authorId: string;
    title: string;
    body: string;
    url?: string;
    imageUrl?: string;
    rolePingId?: string;
    publishAtIso: string;
  }): Promise<ScheduledNewsRecord> {
    const rows = await this.sql`
      INSERT INTO scheduled_news (
        guild_id, channel_id, author_id, title, body, url, image_url, role_ping_id, publish_at
      ) VALUES (
        ${params.guildId}, ${params.channelId}, ${params.authorId},
        ${params.title}, ${params.body}, ${params.url ?? null},
        ${params.imageUrl ?? null}, ${params.rolePingId ?? null}, ${params.publishAtIso}
      )
      RETURNING *
    `;
    return this.#mapScheduledNews(rows[0]);
  }

  async claimDueScheduledNews(nowIso: string): Promise<ScheduledNewsRecord[]> {
    const rows = await this.sql`
      SELECT * FROM scheduled_news
      WHERE status = 'pending' AND publish_at <= ${nowIso}
      ORDER BY publish_at ASC
      LIMIT 25
    `;
    return rows.map((r) => this.#mapScheduledNews(r));
  }

  async markScheduledNewsStatus(id: number, status: "published" | "failed"): Promise<void> {
    await this.sql`UPDATE scheduled_news SET status = ${status} WHERE id = ${id}`;
  }

  async createPoll(params: {
    id: string;
    slug: string;
    title: string;
    description: string;
    options: string[];
    createdByUserId: string;
    createdByUsername: string;
    isPublic: boolean;
    status: DistributedPollStatus;
    scope?: PollScope;
    sourceGuildId?: string;
    targetLocale?: "all" | GuildLocale;
    durationSeconds?: number;
    publishAtIso?: string;
    endsAtIso?: string;
  }): Promise<DistributedPollRecord> {
    const rows = await this.sql`
      INSERT INTO distributed_polls (
        id, slug, title, description, options_json,
        created_by_user_id, created_by_username, is_public, status,
        scope, source_guild_id, target_locale, duration_seconds, publish_at, ends_at
      ) VALUES (
        ${params.id},
        ${params.slug},
        ${params.title},
        ${params.description},
        ${JSON.stringify(params.options)}::jsonb,
        ${params.createdByUserId},
        ${params.createdByUsername},
        ${params.isPublic},
        ${params.status},
        ${params.scope ?? "distributed"},
        ${params.sourceGuildId ?? null},
        ${params.targetLocale ?? "all"},
        ${params.durationSeconds ?? 86400},
        ${params.publishAtIso ?? null},
        ${params.endsAtIso ?? null}
      )
      RETURNING *
    `;
    return this.#mapPoll(rows[0]);
  }

  async getPollById(pollId: string): Promise<DistributedPollRecord | undefined> {
    const rows = await this.sql`SELECT * FROM distributed_polls WHERE id = ${pollId} LIMIT 1`;
    return rows[0] ? this.#mapPoll(rows[0]) : undefined;
  }

  async getPollBySlug(slug: string): Promise<DistributedPollRecord | undefined> {
    const rows = await this.sql`SELECT * FROM distributed_polls WHERE slug = ${slug} LIMIT 1`;
    return rows[0] ? this.#mapPoll(rows[0]) : undefined;
  }

  async listPolls(options?: {
    publicOnly?: boolean;
    status?: DistributedPollStatus;
    scope?: PollScope;
    sourceGuildId?: string;
    dueToPublishBeforeIso?: string;
    dueToCloseBeforeIso?: string;
  }): Promise<DistributedPollWithResults[]> {
    const rows = await this.sql`
      SELECT * FROM distributed_polls
      WHERE (${options?.publicOnly ?? false} = FALSE OR is_public = TRUE)
        AND (${options?.status ?? null}::text IS NULL OR status = ${options?.status ?? null})
        AND (${options?.scope ?? null}::text IS NULL OR scope = ${options?.scope ?? null})
        AND (${options?.sourceGuildId ?? null}::text IS NULL OR source_guild_id = ${
      options?.sourceGuildId ?? null
    })
        AND (${
      options?.dueToPublishBeforeIso ?? null
    }::timestamptz IS NULL OR (publish_at IS NOT NULL AND publish_at <= ${
      options?.dueToPublishBeforeIso ?? null
    }::timestamptz))
        AND (${
      options?.dueToCloseBeforeIso ?? null
    }::timestamptz IS NULL OR (ends_at IS NOT NULL AND ends_at <= ${
      options?.dueToCloseBeforeIso ?? null
    }::timestamptz))
      ORDER BY created_at DESC
      LIMIT 50
    `;
    const result: DistributedPollWithResults[] = [];
    for (const row of rows) {
      const poll = this.#mapPoll(row);
      const { counts, totalVotes } = await this.getPollVoteCounts(poll.id);
      const demographics = await this.getPollDemographicStats(poll.id);
      const deployments = await this.listPollDeployments(poll.id);
      result.push({
        ...poll,
        counts,
        totalVotes,
        guildCount: deployments.length,
        demographics,
      });
    }
    return result;
  }

  async updatePollStatus(
    pollId: string,
    status: DistributedPollStatus,
    patch?: { endsAtIso?: string; publishAtIso?: string },
  ): Promise<DistributedPollRecord | undefined> {
    const rows = await this.sql`
      UPDATE distributed_polls
      SET status = ${status},
          ends_at = COALESCE(${patch?.endsAtIso ?? null}::timestamptz, ends_at),
          publish_at = COALESCE(${patch?.publishAtIso ?? null}::timestamptz, publish_at)
      WHERE id = ${pollId}
      RETURNING *
    `;
    return rows[0] ? this.#mapPoll(rows[0]) : undefined;
  }

  async recordPollDeployment(params: {
    pollId: string;
    guildId: string;
    channelId: string;
    messageId: string;
  }): Promise<DistributedPollDeploymentRecord> {
    const rows = await this.sql`
      INSERT INTO distributed_poll_deployments (poll_id, guild_id, channel_id, message_id)
      VALUES (${params.pollId}, ${params.guildId}, ${params.channelId}, ${params.messageId})
      ON CONFLICT (poll_id, guild_id) DO UPDATE SET
        channel_id = EXCLUDED.channel_id,
        message_id = EXCLUDED.message_id,
        deployed_at = NOW()
      RETURNING *
    `;
    return {
      id: Number(rows[0].id),
      pollId: String(rows[0].poll_id),
      guildId: String(rows[0].guild_id),
      channelId: String(rows[0].channel_id),
      messageId: String(rows[0].message_id),
      deployedAtIso: new Date(rows[0].deployed_at).toISOString(),
    };
  }

  async listPollDeployments(pollId: string): Promise<DistributedPollDeploymentRecord[]> {
    const rows = await this.sql`
      SELECT * FROM distributed_poll_deployments WHERE poll_id = ${pollId}
    `;
    return rows.map((r) => ({
      id: Number(r.id),
      pollId: String(r.poll_id),
      guildId: String(r.guild_id),
      channelId: String(r.channel_id),
      messageId: String(r.message_id),
      deployedAtIso: new Date(r.deployed_at).toISOString(),
    }));
  }

  async castPollVote(params: {
    pollId: string;
    discordUserId: string;
    optionIndex: number;
    sourceGuildId?: string;
    voterGender?: string;
    voterAgeBucket?: string;
    voterNationality?: string;
  }): Promise<{ counts: number[]; totalVotes: number }> {
    await this.sql`
      INSERT INTO distributed_poll_votes (
        poll_id, discord_user_id, option_index, source_guild_id,
        voter_gender, voter_age_bucket, voter_nationality
      )
      VALUES (
        ${params.pollId},
        ${params.discordUserId},
        ${params.optionIndex},
        ${params.sourceGuildId ?? null},
        ${params.voterGender ?? null},
        ${params.voterAgeBucket ?? null},
        ${params.voterNationality ?? null}
      )
      ON CONFLICT (poll_id, discord_user_id) DO UPDATE SET
        option_index = EXCLUDED.option_index,
        source_guild_id = EXCLUDED.source_guild_id,
        voter_gender = COALESCE(EXCLUDED.voter_gender, distributed_poll_votes.voter_gender),
        voter_age_bucket = COALESCE(EXCLUDED.voter_age_bucket, distributed_poll_votes.voter_age_bucket),
        voter_nationality = COALESCE(EXCLUDED.voter_nationality, distributed_poll_votes.voter_nationality),
        voted_at = NOW()
    `;
    return await this.getPollVoteCounts(params.pollId);
  }

  async getPollVoteCounts(pollId: string): Promise<{ counts: number[]; totalVotes: number }> {
    const poll = await this.getPollById(pollId);
    const len = poll?.options.length ?? 0;
    const counts = new Array<number>(len).fill(0);
    if (len === 0) return { counts, totalVotes: 0 };
    const rows = await this.sql`
      SELECT option_index, COUNT(*)::int AS cnt
      FROM distributed_poll_votes
      WHERE poll_id = ${pollId}
      GROUP BY option_index
    `;
    let totalVotes = 0;
    for (const r of rows) {
      const idx = Number(r.option_index);
      const cnt = Number(r.cnt);
      if (idx >= 0 && idx < len) {
        counts[idx] = cnt;
        totalVotes += cnt;
      }
    }
    return { counts, totalVotes };
  }

  async getPollDemographicStats(pollId: string): Promise<PollDemographicStats> {
    const stats = createEmptyDemographicStats();
    const rows = await this.sql`
      SELECT voter_gender, voter_age_bucket, voter_nationality
      FROM distributed_poll_votes
      WHERE poll_id = ${pollId}
    `;
    for (const r of rows) {
      if (r.voter_gender) {
        const g = String(r.voter_gender);
        stats.byGender[g] = (stats.byGender[g] ?? 0) + 1;
      }
      if (r.voter_age_bucket) {
        const a = String(r.voter_age_bucket);
        stats.byAgeBucket[a] = (stats.byAgeBucket[a] ?? 0) + 1;
      }
      if (r.voter_nationality) {
        const n = String(r.voter_nationality);
        stats.byNationality[n] = (stats.byNationality[n] ?? 0) + 1;
      }
    }
    return stats;
  }

  async castPollDistributionVote(params: {
    pollId: string;
    guildId: string;
    discordUserId: string;
    accept: boolean;
  }): Promise<{ yes: number; no: number }> {
    await this.sql`
      INSERT INTO distributed_poll_distribution_votes (poll_id, guild_id, discord_user_id, accept)
      VALUES (${params.pollId}, ${params.guildId}, ${params.discordUserId}, ${params.accept})
      ON CONFLICT (poll_id, guild_id, discord_user_id) DO UPDATE SET
        accept = EXCLUDED.accept,
        voted_at = NOW()
    `;
    return await this.getPollDistributionVoteCounts(params.pollId, params.guildId);
  }

  async getPollDistributionVoteCounts(
    pollId: string,
    guildId: string,
  ): Promise<{ yes: number; no: number }> {
    const rows = await this.sql`
      SELECT
        COALESCE(SUM(CASE WHEN accept THEN 1 ELSE 0 END), 0)::int AS yes_cnt,
        COALESCE(SUM(CASE WHEN NOT accept THEN 1 ELSE 0 END), 0)::int AS no_cnt
      FROM distributed_poll_distribution_votes
      WHERE poll_id = ${pollId} AND guild_id = ${guildId}
    `;
    return {
      yes: Number(rows[0]?.yes_cnt ?? 0),
      no: Number(rows[0]?.no_cnt ?? 0),
    };
  }

  async upsertVoterDemographicProfile(params: {
    voterHash: string;
    gender: VoterGender;
    birthDateIso: string;
    nationality: string;
  }): Promise<VoterDemographicProfile> {
    const rows = await this.sql`
      INSERT INTO voter_demographic_profiles (voter_hash, gender, birth_date, nationality, updated_at)
      VALUES (${params.voterHash}, ${params.gender}, ${params.birthDateIso}::date, ${params.nationality}, NOW())
      ON CONFLICT (voter_hash) DO UPDATE SET
        gender = EXCLUDED.gender,
        birth_date = EXCLUDED.birth_date,
        nationality = EXCLUDED.nationality,
        updated_at = NOW()
      RETURNING *
    `;
    const birthIso = new Date(rows[0].birth_date).toISOString().slice(0, 10);
    return {
      voterHash: String(rows[0].voter_hash),
      gender: String(rows[0].gender) as VoterGender,
      birthDateIso: birthIso,
      ageBucket: computeAgeBucket(birthIso),
      nationality: String(rows[0].nationality),
      updatedAtIso: new Date(rows[0].updated_at).toISOString(),
    };
  }

  async getVoterDemographicProfile(
    voterHash: string,
  ): Promise<VoterDemographicProfile | undefined> {
    const rows = await this.sql`
      SELECT * FROM voter_demographic_profiles WHERE voter_hash = ${voterHash} LIMIT 1
    `;
    if (!rows[0]) return undefined;
    const birthIso = new Date(rows[0].birth_date).toISOString().slice(0, 10);
    return {
      voterHash: String(rows[0].voter_hash),
      gender: String(rows[0].gender) as VoterGender,
      birthDateIso: birthIso,
      ageBucket: computeAgeBucket(birthIso),
      nationality: String(rows[0].nationality),
      updatedAtIso: new Date(rows[0].updated_at).toISOString(),
    };
  }

  async deleteVoterDemographicProfile(voterHash: string): Promise<boolean> {
    const rows = await this.sql`
      DELETE FROM voter_demographic_profiles WHERE voter_hash = ${voterHash} RETURNING voter_hash
    `;
    return rows.length > 0;
  }

  async listOptedInPollGuilds(
    targetLocale?: "all" | GuildLocale,
  ): Promise<Array<{ guildId: string; channelId: string }>> {
    const rows = await this.sql`
      SELECT guild_id, distributed_polls_channel_id
      FROM guild_configs
      WHERE distributed_polls_enabled = TRUE
        AND distributed_polls_channel_id IS NOT NULL
        AND distributed_polls_channel_id <> ''
        AND (${targetLocale ?? "all"} = 'all' OR locale = ${targetLocale ?? "all"})
    `;
    return rows.map((r) => ({
      guildId: String(r.guild_id),
      channelId: String(r.distributed_polls_channel_id),
    }));
  }

  #mapPoll(row: postgres.Row): DistributedPollRecord {
    const optsRaw = typeof row.options_json === "string"
      ? JSON.parse(row.options_json)
      : row.options_json;
    return {
      id: String(row.id),
      slug: String(row.slug),
      title: String(row.title),
      description: String(row.description ?? ""),
      options: Array.isArray(optsRaw) ? optsRaw.map(String) : [],
      createdByUserId: String(row.created_by_user_id),
      createdByUsername: String(row.created_by_username),
      isPublic: Boolean(row.is_public),
      status: String(row.status) as DistributedPollStatus,
      scope: (row.scope ? String(row.scope) : "distributed") as PollScope,
      sourceGuildId: row.source_guild_id ? String(row.source_guild_id) : undefined,
      targetLocale: (row.target_locale ? String(row.target_locale) : "all") as "all" | GuildLocale,
      durationSeconds: Number(row.duration_seconds ?? 86400),
      publishAtIso: row.publish_at ? new Date(row.publish_at).toISOString() : undefined,
      endsAtIso: row.ends_at ? new Date(row.ends_at).toISOString() : undefined,
      createdAtIso: new Date(row.created_at).toISOString(),
    };
  }

  #mapGuildConfig(row: postgres.Row): GuildConfig {
    const defaults = createDefaultGuildConfig(String(row.guild_id));
    const rawRules = typeof row.automation_rules === "string"
      ? JSON.parse(row.automation_rules)
      : row.automation_rules;
    const parsedRules = Array.isArray(rawRules) && rawRules.length > 0
      ? sanitizeAutomationRules(rawRules)
      : createDefaultAutomationRules();

    return {
      guildId: String(row.guild_id),
      locale: (row.locale ? String(row.locale) : "fr") as GuildLocale,
      minAccountAgeDays: Number(row.min_account_age_days),
      requireAvatar: Boolean(row.require_avatar),
      raidModeActive: Boolean(row.raid_mode_active),
      raidThresholdCount: Number(row.raid_threshold_count),
      raidWindowSeconds: Number(row.raid_window_seconds),
      quarantineRoleId: row.quarantine_role_id ? String(row.quarantine_role_id) : undefined,
      verifiedRoleId: row.verified_role_id ? String(row.verified_role_id) : undefined,
      staffRoleId: row.staff_role_id ? String(row.staff_role_id) : undefined,
      modLogChannelId: row.mod_log_channel_id ? String(row.mod_log_channel_id) : undefined,
      verificationChannelId: row.verification_channel_id
        ? String(row.verification_channel_id)
        : undefined,
      ticketLogChannelId: row.ticket_log_channel_id ? String(row.ticket_log_channel_id) : undefined,
      maxOpenTicketsPerUser: Number(row.max_open_tickets_per_user),
      ticketsLocked: Boolean(row.tickets_locked ?? false),
      nextTicketNumber: Number(row.next_ticket_number ?? 1),
      linkFixerEnabled: Boolean(row.link_fixer_enabled),
      disabledLinkRules: (row.disabled_link_rules ?? []) as LinkFixRuleId[],
      requiredOauthProviders: (row.required_oauth_providers ?? ["x"]) as OAuthProviderId[],
      antiSpamEnabled: Boolean(row.anti_spam_enabled ?? false),
      antiSpamMaxMessages: Number(row.anti_spam_max_messages ?? 6),
      antiSpamWindowSeconds: Number(row.anti_spam_window_seconds ?? 5),
      antiSpamAction:
        (row.anti_spam_action ? String(row.anti_spam_action) : "delete_warn") as AntiSpamAction,
      dynamicVoiceEnabled: Boolean(row.dynamic_voice_enabled ?? true),
      dynamicVoiceControlPanelEnabled: Boolean(row.dynamic_voice_control_panel_enabled ?? true),
      dynamicVoiceLobbyChannelId: row.dynamic_voice_lobby_channel_id
        ? String(row.dynamic_voice_lobby_channel_id)
        : undefined,
      dynamicVoiceCategoryId: row.dynamic_voice_category_id
        ? String(row.dynamic_voice_category_id)
        : undefined,
      dynamicVoiceNameTemplate: row.dynamic_voice_name_template
        ? String(row.dynamic_voice_name_template)
        : defaults.dynamicVoiceNameTemplate,
      dynamicVoiceTriggers: sanitizeDynamicVoiceTriggers(
        typeof row.dynamic_voice_triggers === "string"
          ? (() => {
            try {
              return JSON.parse(row.dynamic_voice_triggers as string);
            } catch {
              return [];
            }
          })()
          : row.dynamic_voice_triggers,
      ),
      initialSetupCompleted: Boolean(row.initial_setup_completed ?? false),
      automationRules: parsedRules,
      welcomeMessageTemplate: row.welcome_message_template
        ? String(row.welcome_message_template)
        : defaults.welcomeMessageTemplate,
      welcomeMessageFormat: row.welcome_message_format === "embed" ? "embed" : "plain",
      ticketWelcomeTemplate: row.ticket_welcome_template
        ? String(row.ticket_welcome_template)
        : defaults.ticketWelcomeTemplate,
      ticketWelcomeFormat: row.ticket_welcome_format === "embed" ? "embed" : "plain",
      distributedPollsEnabled: Boolean(row.distributed_polls_enabled ?? false),
      distributedPollsChannelId: row.distributed_polls_channel_id
        ? String(row.distributed_polls_channel_id)
        : undefined,
    };
  }

  #mapTicket(row: postgres.Row): TicketRecord {
    return {
      id: Number(row.id),
      ticketNumber: Number(row.ticket_number ?? row.id),
      guildId: String(row.guild_id),
      threadId: String(row.thread_id),
      parentChannelId: String(row.parent_channel_id),
      authorId: String(row.author_id),
      authorName: row.author_name ? String(row.author_name) : undefined,
      threadName: row.thread_name ? String(row.thread_name) : undefined,
      category: String(row.category),
      subject: String(row.subject),
      status: row.status as TicketRecord["status"],
      claimedBy: row.claimed_by ? String(row.claimed_by) : undefined,
      claimedByName: row.claimed_by_name ? String(row.claimed_by_name) : undefined,
      closedBy: row.closed_by ? String(row.closed_by) : undefined,
      closedByName: row.closed_by_name ? String(row.closed_by_name) : undefined,
      closeReason: row.close_reason ? String(row.close_reason) : undefined,
      attachmentCount: Number(row.attachment_count ?? 0),
      createdAtIso: new Date(row.created_at).toISOString(),
      closedAtIso: row.closed_at ? new Date(row.closed_at).toISOString() : undefined,
    };
  }

  #mapModerationCase(row: postgres.Row): ModerationCaseRecord {
    return {
      id: Number(row.id),
      guildId: String(row.guild_id),
      caseNumber: Number(row.case_number),
      targetUserId: String(row.target_user_id),
      targetUsername: String(row.target_username),
      moderatorId: String(row.moderator_id),
      moderatorUsername: String(row.moderator_username),
      action: String(row.action) as ModerationAction,
      reason: String(row.reason),
      durationSeconds: row.duration_seconds !== null && row.duration_seconds !== undefined
        ? Number(row.duration_seconds)
        : undefined,
      active: Boolean(row.active),
      createdAtIso: new Date(row.created_at).toISOString(),
    };
  }

  #mapNewsFeed(row: postgres.Row): NewsFeedRecord {
    return {
      id: Number(row.id),
      guildId: String(row.guild_id),
      channelId: String(row.channel_id),
      name: String(row.name),
      sourceType: row.source_type as "rss" | "webhook",
      feedUrl: row.feed_url ? String(row.feed_url) : undefined,
      webhookSourceKey: row.webhook_source_key ? String(row.webhook_source_key) : undefined,
      rolePingId: row.role_ping_id ? String(row.role_ping_id) : undefined,
      etag: row.etag ? String(row.etag) : undefined,
      lastModified: row.last_modified ? String(row.last_modified) : undefined,
      enabled: Boolean(row.enabled),
    };
  }

  #mapScheduledNews(row: postgres.Row): ScheduledNewsRecord {
    return {
      id: Number(row.id),
      guildId: String(row.guild_id),
      channelId: String(row.channel_id),
      authorId: String(row.author_id),
      title: String(row.title),
      body: String(row.body),
      url: row.url ? String(row.url) : undefined,
      imageUrl: row.image_url ? String(row.image_url) : undefined,
      rolePingId: row.role_ping_id ? String(row.role_ping_id) : undefined,
      publishAtIso: new Date(row.publish_at).toISOString(),
      status: row.status as ScheduledNewsRecord["status"],
    };
  }
}
