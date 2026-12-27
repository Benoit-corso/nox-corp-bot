-- ============================================================================
-- Migration 002 : Paramètres Dashboard Web (Langue, Anti-Spam, Salons Dynamiques)
-- ============================================================================

ALTER TABLE guild_configs
  ADD COLUMN IF NOT EXISTS locale TEXT NOT NULL DEFAULT 'fr',
  ADD COLUMN IF NOT EXISTS anti_spam_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS anti_spam_max_messages INTEGER NOT NULL DEFAULT 6,
  ADD COLUMN IF NOT EXISTS anti_spam_window_seconds INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS anti_spam_action TEXT NOT NULL DEFAULT 'delete_warn',
  ADD COLUMN IF NOT EXISTS dynamic_voice_lobby_channel_id TEXT,
  ADD COLUMN IF NOT EXISTS dynamic_voice_category_id TEXT,
  ADD COLUMN IF NOT EXISTS dynamic_voice_name_template TEXT NOT NULL DEFAULT '🔊 Salon de {user}';
