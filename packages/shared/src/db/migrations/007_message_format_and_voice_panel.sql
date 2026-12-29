ALTER TABLE guild_configs
  ADD COLUMN IF NOT EXISTS welcome_message_format TEXT NOT NULL DEFAULT 'plain',
  ADD COLUMN IF NOT EXISTS ticket_welcome_format TEXT NOT NULL DEFAULT 'plain',
  ADD COLUMN IF NOT EXISTS dynamic_voice_control_panel_enabled BOOLEAN NOT NULL DEFAULT TRUE;
