-- ============================================================================
-- Migration 008 : Sondages Locaux vs Distribués, Vote de Distribution &
--                 Profils Démographiques Anonymes
-- ============================================================================

ALTER TABLE distributed_polls
  ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'distributed',
  ADD COLUMN IF NOT EXISTS source_guild_id TEXT,
  ADD COLUMN IF NOT EXISTS target_locale TEXT NOT NULL DEFAULT 'all',
  ADD COLUMN IF NOT EXISTS duration_seconds INTEGER NOT NULL DEFAULT 86400,
  ADD COLUMN IF NOT EXISTS publish_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_distributed_polls_lifecycle
  ON distributed_polls (status, publish_at, ends_at);

CREATE TABLE IF NOT EXISTS distributed_poll_distribution_votes (
  poll_id TEXT NOT NULL REFERENCES distributed_polls(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL,
  discord_user_id TEXT NOT NULL,
  accept BOOLEAN NOT NULL,
  voted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (poll_id, guild_id, discord_user_id)
);

CREATE TABLE IF NOT EXISTS voter_demographic_profiles (
  voter_hash TEXT PRIMARY KEY,
  gender TEXT NOT NULL,
  birth_date DATE NOT NULL,
  nationality TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE distributed_poll_votes
  ADD COLUMN IF NOT EXISTS voter_gender TEXT,
  ADD COLUMN IF NOT EXISTS voter_age_bucket TEXT,
  ADD COLUMN IF NOT EXISTS voter_nationality TEXT;

ALTER TABLE distributed_poll_distribution_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE voter_demographic_profiles ENABLE ROW LEVEL SECURITY;
