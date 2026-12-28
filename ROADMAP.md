# ROADMAP — Sentinel Discord Bot

## Jalon 1 — Fondation & v1 Self-Hosted (Actuel)

- [x] Architecture Monorepo Deno `2.9.10` (`packages/shared`, `apps/portal`, `apps/bot`).
- [x] Schéma PostgreSQL idempotent & bus événementiel Redis Pub/Sub.
- [x] **Gatekeeper Hybride** : filtrage âge Snowflake, détection avatar par défaut, mode raid
      automatique par fenêtre glissante Redis.
- [x] **Portail OAuth 2.0 PKCE — X (Twitter)** avec protection anti-multicompte `HMAC-SHA256`
      (`1 compte social = 1 Discord`).
- [x] **Link Fixer Webhook Transparent** : `fixupx`, `kkinstagram`, `threads.moe`, `vxtiktok`,
      `rxddit`, `bskx` + bouton de suppression auteur + repli sécurisé sur pièces jointes.
- [x] **Tickets Private Threads** : panneau interactif, modales, claim staff, ajout/retrait membres,
      transcripts Markdown & HTML.
- [x] **News Hybrides** : publication/planification staff, crosspost annonces, agrégateur RSS 2.0 /
      Atom et webhook entrant signé HMAC.
- [x] **Embeds Sociaux Autonomes** : extraction directe X (4 niveaux), Instagram, Threads, Facebook,
      TikTok, Reddit et Bluesky, fallback multi-bitrate et carte `/m/:cardId`.
- [x] **Console Web SPA Nox Corp 2027 & Sondages Distribués** : dashboard modulaire sans
      rechargement, règles chaînables `Trigger → Action & Value`, variables de templates et sondages
      multi-communautés validés par le développeur (`/polls`).
- [x] **Embeds Sociaux Autonomes** : extraction directe X (4 niveaux), Instagram, Threads, Facebook,
      TikTok, Reddit et Bluesky, fallback multi-bitrate et carte `/m/:cardId`.
- [x] **Console Web SPA Nox Corp 2027 & Sondages Distribués** : dashboard modulaire sans
      rechargement, règles chaînables `Trigger → Action & Value`, variables de templates et sondages
      multi-communautés validés par le développeur (`/polls`).
- [x] Conteneurisation `Dockerfile` + `docker-compose.yml` & pipeline CI GitHub Actions.

## Jalon 2 — Extension des Fournisseurs OAuth (Voir `OAuth/PROVIDERS.md`)

- [ ] Intégration **Twitch** OAuth 2.0 (`/helix/users`).
- [ ] Intégration **YouTube (Google)** OAuth 2.0.
- [ ] Intégration **Reddit** OAuth 2.0 (avec option de seuil minimal de karma/ancienneté).
- [ ] Politique multi-provider dynamique (ex. laisser l'utilisateur choisir entre X, Twitch ou
      Reddit, ou exiger 2 providers en mode Raid élevé).

## Jalon 3 — Identités Gaming/Meta & Tableau de Bord Web

- [ ] Intégration **Steam** OpenID 2.0.
- [ ] Intégration **Meta (Facebook / Instagram)** OAuth 2.0.
- [ ] Interface Web d'administration protégée par Discord OAuth2 sur `apps/portal` (visualisation
      des logs Gatekeeper, consultation web des transcripts archivés et édition graphique des flux
      RSS).
