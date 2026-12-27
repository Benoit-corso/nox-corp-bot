CREATE TABLE IF NOT EXISTS guild_configs (
  guild_id TEXT PRIMARY KEY,
  min_account_age_days INTEGER NOT NULL DEFAULT 7,
  require_avatar BOOLEAN NOT NULL DEFAULT TRUE,
  raid_mode_active BOOLEAN NOT NULL DEFAULT FALSE,
  raid_threshold_count INTEGER NOT NULL DEFAULT 10,
  raid_window_seconds INTEGER NOT NULL DEFAULT 30,
  quarantine_role_id TEXT,
  verified_role_id TEXT,
  staff_role_id TEXT,
  mod_log_channel_id TEXT,
  verification_channel_id TEXT,
  ticket_log_channel_id TEXT,
  max_open_tickets_per_user INTEGER NOT NULL DEFAULT 2,
  link_fixer_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  disabled_link_rules TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  required_oauth_providers TEXT[] NOT NULL DEFAULT ARRAY['x']::TEXT[],
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS oauth_identities (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  discord_user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  account_hash TEXT NOT NULL,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (guild_id, provider, account_hash)
);

CREATE INDEX IF NOT EXISTS idx_oauth_identities_discord_user
  ON oauth_identities (guild_id, discord_user_id);

CREATE TABLE IF NOT EXISTS tickets (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  thread_id TEXT NOT NULL UNIQUE,
  parent_channel_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  claimed_by TEXT,
  closed_by TEXT,
  close_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_tickets_open_author
  ON tickets (guild_id, author_id, status);

CREATE TABLE IF NOT EXISTS news_feeds (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  name TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'rss',
  feed_url TEXT,
  webhook_source_key TEXT UNIQUE,
  role_ping_id TEXT,
  etag TEXT,
  last_modified TEXT,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS news_items (
  id BIGSERIAL PRIMARY KEY,
  feed_id BIGINT NOT NULL REFERENCES news_feeds(id) ON DELETE CASCADE,
  item_hash TEXT NOT NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (feed_id, item_hash)
);

CREATE TABLE IF NOT EXISTS scheduled_news (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  url TEXT,
  image_url TEXT,
  role_ping_id TEXT,
  publish_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scheduled_news_due
  ON scheduled_news (status, publish_at);

-- ============================================================================
-- Verrouillage BDD Privée (Protection PostgREST / Supabase API publique)
-- Active Row Level Security (RLS) sans politique publique et révoque tout accès
-- des rôles API `anon` et `authenticated` afin que seul le backend Sentinel
-- (connecté via DATABASE_URL serveur) puisse lire ou écrire ces tables.
-- ============================================================================
ALTER TABLE guild_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE oauth_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE news_feeds ENABLE ROW LEVEL SECURITY;
ALTER TABLE news_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduled_news ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  guild_configs,
  oauth_identities,
  tickets,
  news_feeds,
  news_items,
  scheduled_news
FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE
      guild_configs,
      oauth_identities,
      tickets,
      news_feeds,
      news_items,
      scheduled_news
    FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE
      guild_configs,
      oauth_identities,
      tickets,
      news_feeds,
      news_items,
      scheduled_news
    FROM authenticated;
  END IF;
END
$$;
