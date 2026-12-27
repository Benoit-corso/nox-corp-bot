# Document de Conception Technique (TDDoc) — Sentinel

## 1. Schéma Relationnel PostgreSQL (`001_initial_schema.sql`)

1. **`guild_configs`** :
   - `guild_id TEXT PRIMARY KEY`
   - `min_account_age_days INTEGER NOT NULL DEFAULT 7`
   - `require_avatar BOOLEAN NOT NULL DEFAULT TRUE`
   - `raid_mode_active BOOLEAN NOT NULL DEFAULT FALSE`
   - `raid_threshold_count INTEGER NOT NULL DEFAULT 10`
   - `raid_window_seconds INTEGER NOT NULL DEFAULT 30`
   - `quarantine_role_id TEXT`
   - `verified_role_id TEXT`
   - `staff_role_id TEXT`
   - `mod_log_channel_id TEXT`
   - `verification_channel_id TEXT`
   - `ticket_log_channel_id TEXT`
   - `max_open_tickets_per_user INTEGER NOT NULL DEFAULT 2`
   - `link_fixer_enabled BOOLEAN NOT NULL DEFAULT TRUE`
   - `required_oauth_providers TEXT[] NOT NULL DEFAULT ARRAY['x']`
   - `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

2. **`oauth_identities`** :
   - `id BIGSERIAL PRIMARY KEY`
   - `guild_id TEXT NOT NULL`
   - `discord_user_id TEXT NOT NULL`
   - `provider TEXT NOT NULL` (`'x'`, `'twitch'`, `'youtube'`, `'reddit'`, `'steam'`, `'meta'`)
   - `account_hash TEXT NOT NULL` (Hex `HMAC-SHA256`)
   - `verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `UNIQUE (guild_id, provider, account_hash)` _(Contrainte Anti-Sybil : 1 compte social = 1
     Discord par serveur)_

3. **`tickets`** :
   - `id BIGSERIAL PRIMARY KEY`
   - `guild_id TEXT NOT NULL`
   - `thread_id TEXT NOT NULL UNIQUE`
   - `parent_channel_id TEXT NOT NULL`
   - `author_id TEXT NOT NULL`
   - `category TEXT NOT NULL`
   - `subject TEXT NOT NULL`
   - `status TEXT NOT NULL DEFAULT 'open'` (`'open'`, `'claimed'`, `'closed'`)
   - `claimed_by TEXT`
   - `closed_by TEXT`
   - `close_reason TEXT`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `closed_at TIMESTAMPTZ`

4. **`news_feeds`** & **`news_items`** & **`scheduled_news`** :
   - `news_feeds` : flux RSS/Atom ou sources Webhook enregistrés par serveur (`id`, `guild_id`,
     `channel_id`, `source_type`, `feed_url`, `role_ping_id`, `etag`, `last_modified`, `enabled`).
   - `news_items` : table de déduplication (`feed_id`, `item_hash`, `published_at`,
     `UNIQUE(feed_id, item_hash)`).
   - `scheduled_news` : publications programmées par le staff (`id`, `guild_id`, `channel_id`,
     `author_id`, `title`, `body`, `url`, `image_url`, `role_ping_id`, `publish_at`, `status`).

## 2. Contrats Redis & Pub/Sub

- `sentinel:verify_token:<token>` $\rightarrow$ JSON `{ guildId, discordUserId, providers }` (TTL
  `600s`)
- `sentinel:oauth_state:<state>` $\rightarrow$ JSON
  `{ guildId, discordUserId, provider, codeVerifier }` (TTL `600s`)
- `sentinel:raid_joins:<guildId>` $\rightarrow$ Sorted Set (`ZADD` timestamp ms $\rightarrow$
  `discordUserId`, purgé hors fenêtre)
- `sentinel:webhook_cache:<channelId>` $\rightarrow$ JSON `{ id, token }` (TTL `3600s`)
- Canal Pub/Sub `sentinel:events` :
  - `oauth.verified` : `{ type: "oauth.verified", guildId, discordUserId, provider }`
  - `oauth.sybil_detected` :
    `{ type: "oauth.sybil_detected", guildId, discordUserId, existingDiscordUserId, provider }`
  - `news.webhook_received` :
    `{ type: "news.webhook_received", guildId, channelId, rolePingId, title, body, url, imageUrl, sourceName }`

## 3. Contrats Multi-Région & Fan-Out (`MultiRegionStore`)

- **Variables d'environnement** :
  - `DATABASE_PRIMARY_REGION` (défaut : `region-primary`)
  - `DATABASE_URL` / `DATABASE_PRIMARY_URL` : URI du Primary Supabase Primary (`ssl=require`,
    `prepare=false` auto sur `:6543`).
  - `DATABASE_READ_REPLICAS` : liste `region=postgres://...` (ex :
    `region-replica=postgres://sentinel_sg:...@postgres_replica:5432/sentinel_replica`).
  - `DATABASE_FANOUT_MODE` : `app_async_fanout` (miroir d'écriture asynchrone IPv4) ou `logical_wal`
    (PostgreSQL 17 `PUBLICATION` / `SUBSCRIPTION`).
  - `DATABASE_WRITE_FENCE_MS` (défaut : `3000`) & `DATABASE_CACHE_TTL_MS` (défaut : `30000`).
- **Événement Pub/Sub Fan-Out (`sentinel:events`)** :
  - `store.cache_invalidate` :
    `{ type: "store.cache_invalidate", scopeKey, fenceUntilMs, originInstanceId }`.
