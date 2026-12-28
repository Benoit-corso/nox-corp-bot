-- Migration 005 : Activation/désactivation des salons vocaux dynamiques par serveur
ALTER TABLE guild_configs
  ADD COLUMN IF NOT EXISTS dynamic_voice_enabled BOOLEAN NOT NULL DEFAULT TRUE;
