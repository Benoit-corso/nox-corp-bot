# Backlog Produit & Technique — Sentinel

## Sprint 1 (v0.1.0 — Terminé)

- [x] Initialisation Git, Workspace Deno `2.9.10` et documentation complète (`GEMINI.md`,
      `OAuth/PROVIDERS.md`, `docs/*`).
- [x] **Shared Core** : Utilitaires cryptographiques WebCrypto (`PKCE S256`, `HMAC-SHA256`, jetons
      CSPRNG).
- [x] **Shared Core** : Schéma PostgreSQL + Repositories & Bus Redis Pub/Sub (avec implémentations
      In-Memory de test pour exécution TDD hors-ligne).
- [x] **Shared Core** : Fournisseur OAuth **X (Twitter)** (`PKCE S256`).
- [x] **Shared Core** : Moteur `LinkRewriter` (`fixupx`, `kkinstagram`, `threads.moe`, `vxtiktok`,
      `rxddit`, `bskx`).
- [x] **Shared Core** : Générateur de transcripts Tickets (`.md` & `.html` anti-XSS) et Parseur RSS
      2.0 / Atom.
- [x] **Portal App** : Serveur HTTP/SSR Preact + Tailwind (`/verify`, `/oauth/:provider/start`,
      `/oauth/:provider/callback`, `/api/webhooks/news/:sourceKey`, `/health`).
- [x] **Bot App** : Évaluateur et handler Gatekeeper + Anti-Raid + Panneau de vérification.
- [x] **Bot App** : Handler Link Fixer par Webhook transparent + bouton suppression auteur +
      fallback pièces jointes.
- [x] **Bot App** : Gestionnaire Tickets en `Private Threads` + modales + export transcripts `.md`
      et `.html`.
- [x] **Bot App** : Commandes `/news` + auto-crosspost + scheduler publications & flux RSS.
- [x] **DevOps** : `Dockerfile` (`denoland/deno:2.9.10`), `docker-compose.yml`,
      `.github/workflows/ci.yml` et validation globale `fmt` / `lint` / `check` / `test`.

## Backlog Futur (Jalons 2 & 3)

- [ ] Provider OAuth **Twitch** (`OAuth/PROVIDERS.md`)
- [ ] Provider OAuth **YouTube / Google** (`OAuth/PROVIDERS.md`)
- [ ] Provider OAuth **Reddit** avec filtre optionnel de karma/ancienneté (`OAuth/PROVIDERS.md`)
- [ ] Provider OpenID **Steam** (`OAuth/PROVIDERS.md`)
- [ ] Provider OAuth **Meta** (`OAuth/PROVIDERS.md`)
- [ ] Dashboard Web d'administration Discord OAuth2 sur `@sentinel/portal`
