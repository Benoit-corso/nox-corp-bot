-- ============================================================================
-- Étape 2 (REPLICA PRIVÉ — PostgreSQL 17 sur VPS Réplica region-replica)
-- Prérequis : Le schéma 001_initial_schema.sql est appliqué automatiquement
-- par Sentinel au démarrage avant l'activation de la souscription.
-- Remplacez <SUPABASE_DB_PASSWORD> avant d'exécuter ce script une seule fois
-- sur le conteneur privé `postgres_replica`.
-- ============================================================================

-- 1. Rôle lecture-seule dédié aux applications consommatrices locales APAC
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sentinel_readonly') THEN
    CREATE ROLE sentinel_readonly WITH LOGIN PASSWORD 'CHANGE_ME_STRONG_READONLY_PASSWORD';
  END IF;
END
$$;

GRANT CONNECT ON DATABASE sentinel_replica TO sentinel_readonly;
GRANT USAGE ON SCHEMA public TO sentinel_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO sentinel_readonly;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO sentinel_readonly;

-- 2. Souscription au flux WAL chiffré TLS depuis Supabase Primary (region-primary)
CREATE SUBSCRIPTION sentinel_ap_sg_sub
  CONNECTION 'host=db.example-project.supabase.co port=5432 user=postgres password=<SUPABASE_DB_PASSWORD> dbname=postgres sslmode=require'
  PUBLICATION sentinel_global_pub
  WITH (
    copy_data = true,
    create_slot = false,
    slot_name = 'sentinel_ap_sg_slot',
    streaming = 'parallel'
  );
