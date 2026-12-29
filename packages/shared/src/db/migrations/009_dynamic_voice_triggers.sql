-- Multi-trigger dynamic voice channels per guild (each lobby can target its own category & template)
ALTER TABLE guild_configs
  ADD COLUMN IF NOT EXISTS dynamic_voice_triggers JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Backfill existing single-lobby configuration into dynamic_voice_triggers
UPDATE guild_configs
SET dynamic_voice_triggers = jsonb_build_array(
  jsonb_build_object(
    'lobbyChannelId', dynamic_voice_lobby_channel_id,
    'categoryId', dynamic_voice_category_id,
    'nameTemplate', COALESCE(NULLIF(dynamic_voice_name_template, ''), 'Salon de {{username}}'),
    'controlPanelEnabled', COALESCE(dynamic_voice_control_panel_enabled, TRUE)
  )
)
WHERE dynamic_voice_lobby_channel_id IS NOT NULL
  AND dynamic_voice_lobby_channel_id <> ''
  AND (dynamic_voice_triggers IS NULL OR dynamic_voice_triggers = '[]'::jsonb);
