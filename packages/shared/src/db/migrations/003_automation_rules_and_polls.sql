-- ============================================================================
-- Migration 003 : Règles chaînables (Trigger -> Action & Value),
--                 Templates de messages & Sondages Distribués Multi-Serveurs
-- ============================================================================

ALTER TABLE guild_configs
  ADD COLUMN IF NOT EXISTS automation_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS welcome_message_template TEXT,
  ADD COLUMN IF NOT EXISTS ticket_welcome_template TEXT,
  ADD COLUMN IF NOT EXISTS distributed_polls_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS distributed_polls_channel_id TEXT;

CREATE TABLE IF NOT EXISTS distributed_polls (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  options_json JSONB NOT NULL,
  created_by_user_id TEXT NOT NULL,
  created_by_username TEXT NOT NULL,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'pending_approval',
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_distributed_polls_status
  ON distributed_polls (status, created_at DESC);

CREATE TABLE IF NOT EXISTS distributed_poll_deployments (
  id BIGSERIAL PRIMARY KEY,
  poll_id TEXT NOT NULL REFERENCES distributed_polls(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  deployed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (poll_id, guild_id)
);

CREATE TABLE IF NOT EXISTS distributed_poll_votes (
  poll_id TEXT NOT NULL REFERENCES distributed_polls(id) ON DELETE CASCADE,
  discord_user_id TEXT NOT NULL,
  option_index INTEGER NOT NULL,
  source_guild_id TEXT,
  voted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (poll_id, discord_user_id)
);

-- Sécurité Supabase : activer RLS sur les nouvelles tables (accès réservé au rôle Postgres backend)
ALTER TABLE distributed_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE distributed_poll_deployments ENABLE ROW LEVEL SECURITY;
ALTER TABLE distributed_poll_votes ENABLE ROW LEVEL SECURITY;
