-- ============================================================================
-- Étape 1 (PRIMARY — Supabase Primary region-primary : example-project)
-- Crée la publication logique PostgreSQL 17 pour streamer en temps réel (WAL)
-- toutes les tables Sentinel vers le réplica privé du VPS Réplica.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'sentinel_global_pub'
  ) THEN
    CREATE PUBLICATION sentinel_global_pub FOR TABLE
      guild_configs,
      oauth_identities,
      tickets,
      news_feeds,
      news_items,
      scheduled_news;
  END IF;
END
$$;

-- Créer le slot logique dédié au réplica APAC Réplica (si non existant)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_replication_slots WHERE slot_name = 'sentinel_ap_sg_slot'
  ) THEN
    PERFORM pg_create_logical_replication_slot('sentinel_ap_sg_slot', 'pgoutput');
  END IF;
END
$$;
