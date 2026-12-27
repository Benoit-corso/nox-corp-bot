import postgres from "postgres";
import type { LinkFixRuleId } from "../link_fixer/rewriter.ts";
import type { OAuthProviderId } from "../oauth/types.ts";
import {
  type AntiSpamAction,
  createDefaultGuildConfig,
  type GuildConfig,
  type GuildLocale,
  type NewsFeedRecord,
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
    for (const file of ["001_initial_schema.sql", "002_dashboard_settings.sql"]) {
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
    const merged: GuildConfig = { ...current, ...patch, guildId };
    const rows = await this.sql`
      INSERT INTO guild_configs (
        guild_id, locale, min_account_age_days, require_avatar, raid_mode_active,
        raid_threshold_count, raid_window_seconds, quarantine_role_id,
        verified_role_id, staff_role_id, mod_log_channel_id,
        verification_channel_id, ticket_log_channel_id, max_open_tickets_per_user,
        link_fixer_enabled, disabled_link_rules, required_oauth_providers,
        anti_spam_enabled, anti_spam_max_messages, anti_spam_window_seconds, anti_spam_action,
        dynamic_voice_lobby_channel_id, dynamic_voice_category_id, dynamic_voice_name_template,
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
        ${merged.linkFixerEnabled},
        ${merged.disabledLinkRules},
        ${merged.requiredOauthProviders},
        ${merged.antiSpamEnabled},
        ${merged.antiSpamMaxMessages},
        ${merged.antiSpamWindowSeconds},
        ${merged.antiSpamAction},
        ${merged.dynamicVoiceLobbyChannelId ?? null},
        ${merged.dynamicVoiceCategoryId ?? null},
        ${merged.dynamicVoiceNameTemplate},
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
        link_fixer_enabled = EXCLUDED.link_fixer_enabled,
        disabled_link_rules = EXCLUDED.disabled_link_rules,
        required_oauth_providers = EXCLUDED.required_oauth_providers,
        anti_spam_enabled = EXCLUDED.anti_spam_enabled,
        anti_spam_max_messages = EXCLUDED.anti_spam_max_messages,
        anti_spam_window_seconds = EXCLUDED.anti_spam_window_seconds,
        anti_spam_action = EXCLUDED.anti_spam_action,
        dynamic_voice_lobby_channel_id = EXCLUDED.dynamic_voice_lobby_channel_id,
        dynamic_voice_category_id = EXCLUDED.dynamic_voice_category_id,
        dynamic_voice_name_template = EXCLUDED.dynamic_voice_name_template,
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

  async countOpenTicketsByAuthor(guildId: string, authorId: string): Promise<number> {
    const rows = await this.sql`
      SELECT COUNT(*)::int AS cnt FROM tickets
      WHERE guild_id = ${guildId} AND author_id = ${authorId} AND status <> 'closed'
    `;
    return Number(rows[0]?.cnt ?? 0);
  }

  async createTicket(params: {
    guildId: string;
    threadId: string;
    parentChannelId: string;
    authorId: string;
    category: string;
    subject: string;
  }): Promise<TicketRecord> {
    const rows = await this.sql`
      INSERT INTO tickets (guild_id, thread_id, parent_channel_id, author_id, category, subject)
      VALUES (
        ${params.guildId}, ${params.threadId}, ${params.parentChannelId},
        ${params.authorId}, ${params.category}, ${params.subject}
      )
      RETURNING *
    `;
    return this.#mapTicket(rows[0]);
  }

  async getTicketByThreadId(threadId: string): Promise<TicketRecord | undefined> {
    const rows = await this.sql`SELECT * FROM tickets WHERE thread_id = ${threadId} LIMIT 1`;
    return rows.length > 0 ? this.#mapTicket(rows[0]) : undefined;
  }

  async claimTicket(threadId: string, staffUserId: string): Promise<TicketRecord | undefined> {
    const rows = await this.sql`
      UPDATE tickets
      SET claimed_by = ${staffUserId}, status = 'claimed'
      WHERE thread_id = ${threadId} AND status <> 'closed'
      RETURNING *
    `;
    return rows.length > 0 ? this.#mapTicket(rows[0]) : undefined;
  }

  async closeTicket(
    threadId: string,
    closedByUserId: string,
    closeReason?: string,
  ): Promise<TicketRecord | undefined> {
    const rows = await this.sql`
      UPDATE tickets
      SET status = 'closed',
          closed_by = ${closedByUserId},
          close_reason = ${closeReason ?? null},
          closed_at = NOW()
      WHERE thread_id = ${threadId}
      RETURNING *
    `;
    return rows.length > 0 ? this.#mapTicket(rows[0]) : undefined;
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

  #mapGuildConfig(row: postgres.Row): GuildConfig {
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
      linkFixerEnabled: Boolean(row.link_fixer_enabled),
      disabledLinkRules: (row.disabled_link_rules ?? []) as LinkFixRuleId[],
      requiredOauthProviders: (row.required_oauth_providers ?? ["x"]) as OAuthProviderId[],
      antiSpamEnabled: Boolean(row.anti_spam_enabled ?? false),
      antiSpamMaxMessages: Number(row.anti_spam_max_messages ?? 6),
      antiSpamWindowSeconds: Number(row.anti_spam_window_seconds ?? 5),
      antiSpamAction:
        (row.anti_spam_action ? String(row.anti_spam_action) : "delete_warn") as AntiSpamAction,
      dynamicVoiceLobbyChannelId: row.dynamic_voice_lobby_channel_id
        ? String(row.dynamic_voice_lobby_channel_id)
        : undefined,
      dynamicVoiceCategoryId: row.dynamic_voice_category_id
        ? String(row.dynamic_voice_category_id)
        : undefined,
      dynamicVoiceNameTemplate: row.dynamic_voice_name_template
        ? String(row.dynamic_voice_name_template)
        : "🔊 Salon de {user}",
    };
  }

  #mapTicket(row: postgres.Row): TicketRecord {
    return {
      id: Number(row.id),
      guildId: String(row.guild_id),
      threadId: String(row.thread_id),
      parentChannelId: String(row.parent_channel_id),
      authorId: String(row.author_id),
      category: String(row.category),
      subject: String(row.subject),
      status: row.status as TicketRecord["status"],
      claimedBy: row.claimed_by ? String(row.claimed_by) : undefined,
      closedBy: row.closed_by ? String(row.closed_by) : undefined,
      closeReason: row.close_reason ? String(row.close_reason) : undefined,
      createdAtIso: new Date(row.created_at).toISOString(),
      closedAtIso: row.closed_at ? new Date(row.closed_at).toISOString() : undefined,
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
