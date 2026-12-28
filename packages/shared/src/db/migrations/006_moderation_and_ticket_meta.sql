-- Migration 006 : Métadonnées tickets, setup initial serveur & historique de modération

ALTER TABLE guild_configs
  ADD COLUMN IF NOT EXISTS initial_setup_completed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS next_case_number INTEGER NOT NULL DEFAULT 1;

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS author_name TEXT,
  ADD COLUMN IF NOT EXISTS thread_name TEXT,
  ADD COLUMN IF NOT EXISTS claimed_by_name TEXT,
  ADD COLUMN IF NOT EXISTS closed_by_name TEXT,
  ADD COLUMN IF NOT EXISTS attachment_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS moderation_cases (
  id BIGSERIAL PRIMARY KEY,
  guild_id TEXT NOT NULL,
  case_number INTEGER NOT NULL,
  target_user_id TEXT NOT NULL,
  target_username TEXT NOT NULL,
  moderator_id TEXT NOT NULL,
  moderator_username TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('warn', 'timeout', 'kick', 'ban', 'unban')),
  reason TEXT NOT NULL,
  duration_seconds INTEGER,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_moderation_cases_guild_target
  ON moderation_cases (guild_id, target_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_moderation_cases_guild_case
  ON moderation_cases (guild_id, case_number DESC);

ALTER TABLE moderation_cases ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE moderation_cases FROM anon, authenticated;
  END IF;
END $$;
