# Changelog

Toutes les modifications notables de ce projet sont documentées dans ce fichier. Le format est basé
sur [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et ce projet adhère au
[Semantic Versioning](https://semver.org/lang/fr/).

## [0.5.0] - 2026-12-29

### Ajouté

- **Architecture Preact Islands (Phases 1 & 2)** : bundle client `deno task build:islands`
  (`apps/portal/static/islands/dashboard.js`), signaux réactifs (`signal` / `useSignalValue`),
  `GuildRealtimeStore` et îlots isomorphes SSR + hydratés (`LiveStatusPill`, `OverviewIsland`,
  `TicketsIsland`, `ModerationIsland`) avec endpoints ETag `304` et flux SSE.
- **Sécurisation Gateway, Webhooks, CORS & Caches** :
  - Gateway Discord : synchronisation unique des commandes Slash au démarrage (`commandsSynced`),
    handler `guildMemberRemove` et purge mémoire sur `guildDelete`.
  - Middleware CORS strict (`PORTAL_BASE_URL` + `CORS_ALLOWED_ORIGINS`) et en-têtes de sécurité
    (`nosniff`, `DENY`, `Referrer-Policy`, `Vary: Origin`).
  - Protection anti-replay Ed25519 (±300s) sur `/api/discord/interactions` et
    `/api/discord/webhooks`, et limite de payload (256 KiB) sur `/api/webhooks/news/:sourceKey`.
  - Résilience Redis Pub/Sub (`retryStrategy`, `maxRetriesPerRequest: null`, ré-abonnement `ready`),
    caches L1 bornés avec déduplication anti-stampede (`inFlightGuildMeta`), et resynchronisation
    SSE automatique après reconnexion.
- **Nouveaux Déclencheurs & Sidebar d'Aide** : ajout de `member_leave`, `voice_leave`,
  `ticket_closed`, `caps_flood` et `attachment_flood`, regroupement par `<optgroup>` et tiroir
  d'aide escamotable à droite (variables copiables, constantes, guide).
- **Modal Obligatoire de Première Installation** : assistant bloquant en 4 étapes (Hiérarchie via
  `GET /setup-check`, Rôles, Salons, Validation via `POST /setup-server`) tant que
  `initialSetupCompleted` est faux.

## [0.4.0] - 2026-12-28

### Ajouté

- **Modération Complète & Historique (`/warn`, `/kick`, `/ban`, `/history`)** : migration SQL `006`
  (`moderation_cases`), traçabilité des sanctions manuelles et automatiques, escalade sur seuil
  d'avertissements (`warn_threshold`), onglet **Modération** sur la dashboard avec filtres et
  révocation.
- **Constructeur d'Embeds Personnalisés (`Embeds`)** : éditeur complet + aperçu Discord en direct et
  publication directe dans les salons depuis la dashboard.
- **Vérification de Hiérarchie & Assistant Première Installation** : contrôle `Bot > Modération` et
  configuration automatique des permissions des salons de modération et de vérification
  (`/api/dashboard/guilds/:guildId/setup-server`).
- **Moteur `Trigger → Action` Material Design + DA Nox Corp** : champs dynamiques (désactivation
  automatique de `Valeur / Durée (secondes)` hors `timeout`), nouveaux déclencheurs
  (`warn_threshold`, `invite_link`, `member_join_suspect`).

### Modifié

- **Modale & Dashboard Tickets** : titre court `"Nouveau Ticket"`, rappels/erreurs en bas, parsing
  robuste `type: 18` (`customId ?? custom_id`) + pièces jointes, affichage des noms lisibles
  (auteur, fil, modérateur, clôture), codes couleurs orange/vert/rouge et reset purgeant aussi les
  fils archivés Discord & BDD.
- **Réorganisation Dashboard** : onglets `Anti-Spam` et `Gatekeeper`, intégration des Salons Vocaux
  Dynamiques dans l'onglet `Général`, libellé simplifié `Activer la réécriture des liens sociaux`.

## [0.3.0] - 2026-12-28

### Ajouté

- **Embeds Sociaux Uniformes (Instagram, Threads & Facebook)** : extraction des stats Instagram en
  boutons inférieurs (parité X/Twitter) + Reels MP4, extracteur Threads à 2 niveaux (`/embed` +
  `facebookexternalhit`), et support complet de **Facebook** (`facebook.com`, `fb.watch`,
  `/share/`).
- **Moteur Réutilisable `Trigger → Action & Value` & Variables** : règles anti-spam chaînables
  multi-niveaux (`parentRuleId`) et moteur unifié `renderTemplate` (`{{user}}`, `{{username}}`,
  `{{channel}}`, `{{server}}`, `{{count}}`, `{{duration}}`, `{{rule}}`, `{{verify_url}}`,
  `{{category}}`, `{{subject}}`).
- **Sondages Distribués Multi-Communautés (`/poll` + `/polls`)** : migration SQL `003`, validation
  développeur (`BOT_OWNER_DISCORD_ID`), opt-in par serveur, vote unique `1 Discord = 1 vote` et
  onglet public dédié sur le site.
- **Refonte Portail SPA — Direction Artistique Nox Corp 2027** : charte
  Obsidienne/Ambre/Carmin/Sauge auto-hébergée, sélecteurs textuels sans IDs numériques, onglets SPA
  sans rechargement et toasts éphémères.

## [0.1.0] - 2026-12-27

### Ajouté

- **Workspace Deno `2.9.10`** structuré en trois modules (`@sentinel/shared`, `@sentinel/portal`,
  `@sentinel/bot`).
- **Module Gatekeeper** : évaluation à l'arrivée (âge du compte Snowflake, avatar personnalisé, mode
  raid automatique via fenêtre glissante Redis) et mise en quarantaine.
- **Portail OAuth 2.0 PKCE (`@sentinel/portal`)** : support complet de **X (Twitter)**, jetons de
  vérification à usage unique dans Redis, anti-multicompte par empreinte `HMAC-SHA256` dans
  PostgreSQL et déblocage temps réel via Redis Pub/Sub.
- **Suivi OAuth (`OAuth/PROVIDERS.md`)** : checklist et spécifications pour X (actif), Twitch,
  YouTube, Reddit, Steam et Meta.
- **Module Link Fixer** : réécriture automatique vers `fixupx.com`, `kkinstagram.com`,
  `threads.moe`, `vxtiktok.com`, `rxddit.com` et `bskx.app`, republication par Webhook transparent,
  nettoyage des trackers URL et suppression par l'auteur.
- **Module Tickets** : création de fils privés (`Private Threads`) via panneau/modale, prise en
  charge staff (`Claim`), gestion des participants et génération de transcripts `.md` et `.html`
  sécurisés contre les XSS.
- **Module News** : publication immédiate et planifiée par le staff, crosspost automatique dans les
  salons d'annonces, poller RSS 2.0 / Atom avec déduplication et webhook HTTP entrant signé HMAC.
- **Déploiement & Qualité** : `Dockerfile`, `docker-compose.yml` (dev local),
  `docker-compose.prod.yml` (VPS durci avec `cap_drop: ALL`, `read_only`, `no-new-privileges`, Redis
  isolé sur réseau interne avec mot de passe, portail sur `127.0.0.1:8000` derrière reverse-proxy
  public et support natif Supabase TLS/Pooler + verrouillage privé RLS), workflow GitHub Actions CI
  et suite complète de tests TDD.

## [0.2.0] - 2026-12-27

### Ajouté

- **Routeur PostgreSQL Multi-Région (`MultiRegionStore`)** : routage automatique _Read-Heavy_ vers
  la base de données la plus proche par mesure dynamique de latence RTT EWMA (`region-primary`
  Supabase Primary pour Europe/Amériques $\leftrightarrow$ `region-replica` PostgreSQL 17 privé sur
  VPS Réplica à `< 1 ms`), avec circuit-breaker et failover automatique sans interruption.
- **Cohérence _Read-Your-Own-Writes_ (`WriteFence`) & Cache L1 Fan-Out** : barrière temporelle
  post-écriture par entité absorbant le délai transcontinental (~180 ms) et invalidation de cache
  inter-instances via Redis Pub/Sub (`store.cache_invalidate`).
- **Double Mécanisme de Réplication & Fan-Out** : support du mode applicatif asynchrone
  `app_async_fanout` (compatible IPv4 Supavisor Pooler `:6543`) et des scripts SQL natifs PostgreSQL
  17 Logical Replication (`pgoutput` TLS : `01_primary_publication.sql` et
  `02_replica_subscription.sql`).
- **Réplica Privé Durci Réplica (`docker-compose.prod.yml`)** : ajout du conteneur privé
  `postgres_replica` (`wal_level=logical`, `scram-sha-256`, zéro port exposé publiquement) et
  exposition de la télémétrie RTT multi-région sur `GET /health`.

## [0.2.0] - 2026-12-27

### Ajouté

- **Routeur PostgreSQL Multi-Région (`MultiRegionStore`)** : routage automatique _Read-Heavy_ vers
  la base de données la plus proche par mesure dynamique de latence RTT EWMA (`region-primary`
  Supabase Primary pour Europe/Amériques $\leftrightarrow$ `region-replica` PostgreSQL 17 privé sur
  VPS Réplica à `< 1 ms`), avec circuit-breaker et failover automatique sans interruption.
- **Cohérence _Read-Your-Own-Writes_ (`WriteFence`) & Cache L1 Fan-Out** : barrière temporelle
  post-écriture par entité absorbant le délai transcontinental (~180 ms) et invalidation de cache
  inter-instances via Redis Pub/Sub (`store.cache_invalidate`).
- **Double Mécanisme de Réplication & Fan-Out** : support du mode applicatif asynchrone
  `app_async_fanout` (compatible IPv4 Supavisor Pooler `:6543`) et des scripts SQL natifs PostgreSQL
  17 Logical Replication (`pgoutput` TLS : `01_primary_publication.sql` et
  `02_replica_subscription.sql`).
- **Réplica Privé Durci Réplica (`docker-compose.prod.yml`)** : ajout du conteneur privé
  `postgres_replica` (`wal_level=logical`, `scram-sha-256`, zéro port exposé publiquement) et
  exposition de la télémétrie RTT multi-région sur `GET /health`.
