# Sentinel — Bot Discord Self-Hosted & Portail Web (Deno 2.9.10)

Suite complète d'administration, de filtrage anti-raid/anti-multicompte par OAuth externe, de
modération avancée, de salons vocaux dynamiques, de publication de news et d'intégration autonome de
liens sociaux pour serveur Discord, prête à être auto-hébergée via **Docker Compose**.

---

## Fonctionnalités Principales

- **Gatekeeper & Anti-Raid Hybride** :
  - Analyse chaque nouveau membre dès son arrivée (`guildMemberAdd`) : âge du compte Discord (via
    Snowflake), présence d'un avatar personnalisé et détection automatique de pic d'arrivées
    (fenêtre glissante Redis).
  - Bascule les comptes suspects ou arrivant en période de raid dans un rôle de **Quarantaine**,
    exigeant une validation sur le portail OAuth.
- **Vérification OAuth Conditionnelle & Anti-Multicompte (`1 social = 1 Discord`)** :
  - Portail Web dédié (**Preact SSR + Material Symbols**) avec support des **Linked Roles Discord**.
  - **X (Twitter) OAuth 2.0 avec PKCE (`S256`)** et rafraîchissement automatique des jetons ;
    architecture modulaire extensible (voir [OAuth/PROVIDERS.md](OAuth/PROVIDERS.md)).
  - Respect total de la vie privée : aucun token tiers n'est stocké en base ; seule une empreinte
    `HMAC-SHA256` poivrée de l'identifiant externe est conservée.
- **Embeds Sociaux Autonomes & Link Fixer Transparent** :
  - Extraction directe sans proxy tiers pour **X / Twitter** (API v2, Guest GraphQL, Syndication,
    oEmbed), **Instagram** (carrousels jusqu'à 20 médias + Reels MP4 + stats), **Threads** (posts,
    réponses, citations Instagram), **Facebook**, **TikTok**, **Reddit** et **Bluesky**.
  - Upload adaptatif multi-bitrate (fallback automatique sur variante MP4 <= 10 Mo ou carte
    (`/social <link> <langue>`) et boutons de statistiques/lien original sous le média.
- **Gestionnaire d'Événements Multi-Chaînes (`Trigger → Action`)** :
  - Plusieurs chaînes indépendantes et collapsables, déclenchables sur tous les événements du
    serveur : rafale de messages, flood de mentions/liens, abus de majuscules (`caps_flood`), spam
    de pièces jointes (`attachment_flood`), invitations Discord, seuil d'avertissements,
    arrivée/départ de membre, arrivée suspecte, ouverture/clôture de ticket, entrée/sortie vocale.
  - Actions chaînables (`delete_warn`, `timeout`, `quarantine`, `add_role`, `log_channel`, `kick`,
    `ban`) avec tiroir d'aide latéral (variables dynamiques copiables, constantes, guide).
- **Modération & Historique Complet** :
  - Commandes Slash staff `/warn`, `/kick`, `/ban` et `/history` adossées à `moderation_cases`, avec
    escalade automatique sur seuil d'avertissements et tableau filtrable/révocable dans la
    dashboard.
- **Tickets en Fils Privés (`Private Threads`)** :
  - Panneau interactif par catégorie, modale avec pièces jointes, limite configurable jusqu'à 50
    tickets, verrouillage global, prise en charge (`Claim`), ajout/retrait de membres, clôture par
    embed et reset complet (purge des fils archivés Discord + base de données).
- **Salons Vocaux Dynamiques (Join-to-Create)** :
  - Création automatique à la connexion au salon déclencheur, suppression automatique dès que le
    salon est vide, et gestion complète via `/voice` (`rename`, `status`, `lock`, `limit`, `kick`,
    `ban`, `claim`, `transfer`).
- **Constructeur d'Embeds Personnalisés** :
  - Éditeur visuel dans la console web avec aperçu Discord en direct et publication directe dans
    n'importe quel salon textuel.
- **Sondages Distribués Multi-Communautés & News Hybrides** :
  - Sondages synchronisés multi-serveurs (`/poll` + page publique `/polls`), publication de news
    immédiate ou planifiée (`/news`), agrégation RSS 2.0/Atom et webhook HTTP signé HMAC.
- **Console Web PWA Temps Réel (Preact Islands + SSE)** :
  - Interface SPA/PWA avec **Material Symbols**, îlots Preact isomorphes SSR + hydratés
    (`OverviewIsland`, `TicketsIsland`, `ModerationIsland`, `LiveStatusPill`), synchronisation temps
    réel via **Server-Sent Events (`EventSource` + Redis Pub/Sub)**, endpoints légers avec `ETag`
    (`304 Not Modified`), et modal obligatoire de première installation (hiérarchie des rôles et
    permissions).

---

## Prérequis

- **Production / Self-Host** : Docker Engine 24+ & Docker Compose v2 (et un reverse-proxy HTTPS type
  Caddy, Traefik ou Nginx devant le port `8000`).
- **Développement local** : **Deno `2.9.10`**, PostgreSQL 16/17 et Redis 7.

---

## Démarrage en Production (Docker Compose)

1. **Configurer `.env`** :
   ```bash
   cp .env.example .env
   chmod 600 .env
   ```
   - Renseignez `DATABASE_URL` avec l'URI PostgreSQL de votre base principale (TLS `sslmode=require`
     recommandé).
   - Optionnel (architecture multi-nœuds _Read-Heavy_) : configurez `DATABASE_READ_REPLICAS`,
     `DATABASE_PRIMARY_REGION`, `DATABASE_FANOUT_MODE` (`logical_wal` ou `app_async_fanout`) et les
     scripts génériques dans `packages/shared/src/db/replication/`.
   - Définissez des secrets forts (`openssl rand -hex 32`) pour `REPLICA_PG_PASSWORD`,
     `REDIS_PASSWORD`, `OAUTH_SYBIL_PEPPER` et `NEWS_WEBHOOK_SECRET`.
   - Définissez `PORTAL_BASE_URL=https://votre-domaine.tld` et les identifiants Discord OAuth2.

2. **Démarrer la pile durcie** (`read_only`, `cap_drop: ALL`, `no-new-privileges`, bases de données
   privées sans port exposé sur Internet, portail lié sur `127.0.0.1:8000`) :
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   ```
   l'état du service via `curl -s http://127.0.0.1:8000/health`.

3. **Exposer publiquement le portail via votre Reverse-Proxy HTTPS** :
   ```caddyfile
   votre-domaine.tld {
       reverse_proxy 127.0.0.1:8000
   }
   ```

---

## Commandes Slash Principales

- `/panel verify` · `/panel ticket` — Déployer les panneaux interactifs.
- `/raid active:<true|false>` — Activer ou désactiver le Mode Raid.
- `/warn` · `/kick` · `/ban` · `/history` — Modération et consultation des antécédents.
- `/ticket add|remove` — Gérer les participants d'un ticket.
- `/voice rename|status|lock|limit|kick|ban|claim|transfer` — Gérer un salon vocal dynamique.
- `/news publish|schedule|feed_add|feed_list|feed_remove` — Publier et agréger des actualités.
- `/social link:<url> [langue]` — Extraire une publication sociale avec média et traduction.
- `/poll create|list|close` — Gérer les sondages distribués multi-serveurs.
- `/clear [amount] [channel] [include_pinned]` — Nettoyer un salon.

---

## Commandes de Développement (Deno 2.9.10)

```bash
deno task build:islands  # Générer le bundle navigateur des îlots Preact
deno task fmt:check      # Vérifier le formatage
deno task lint           # Analyser la qualité statique
deno task check          # Vérifier le typage TypeScript strict sur tout le workspace
deno task test           # Exécuter la suite complète de tests unitaires et d'intégration
deno task dev:portal     # Lancer le portail web en mode watch (HMR)
deno task dev:bot        # Lancer le bot Discord en mode watch (HMR)
```

## Documentation

- [OAuth/PROVIDERS.md](OAuth/PROVIDERS.md) — Spécifications des fournisseurs OAuth.
- [ROADMAP.md](ROADMAP.md) & [CHANGELOG.md](CHANGELOG.md) — Feuille de route et historique.
- [docs/architecture-design-document.md](docs/architecture-design-document.md) — Architecture
- [docs/technical-design-document.md](docs/technical-design-document.md) — Schéma SQL, contrats
  Redis et sécurité.
