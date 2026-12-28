-- Migration 004 : Verrouillage des tickets, numérotation par serveur et réouverture
ALTER TABLE guild_configs
  ADD COLUMN IF NOT EXISTS tickets_locked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS next_ticket_number INTEGER NOT NULL DEFAULT 1;

ALTER TABLE tickets
  ADD COLUMN IF NOT EXISTS ticket_number INTEGER NOT NULL DEFAULT 1;
