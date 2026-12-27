# Sentinel — Bot Discord Self-Hosted & Portail OAuth (Deno 2.9.10)

Suite complète d'administration, de filtrage anti-raid/anti-multicompte par OAuth externe, de
gestion de tickets, de publication de news et de correction automatique d'embeds sociaux pour
serveur Discord, prête à être auto-hébergée via **Docker Compose**.

## Fonctionnalités Principales

- **🛡️ Gatekeeper & Anti-Raid Hybride** :
  - Analyse chaque nouveau membre dès son arrivée (`guildMemberAdd`) : âge du compte Discord (via
    Snowflake), présence d'un avatar personnalisé et détection automatique de pic d'arrivées
    (fenêtre glissante Redis).
  - Bascule les comptes suspects ou arrivant en période de raid dans un rôle de **Quarantaine**,
    exigeant une validation sur le portail OAuth.
- **🔐 Vérification OAuth Conditionnelle & Anti-Multicompte (`1 social = 1 Discord`)** :
  - Portail Web dédié (**Preact SSR / Fresh + Tailwind CSS**).
  - **X (Twitter) OAuth 2.0 avec PKCE (`S256`)** actif dès la v1 ; architecture modulaire prête pour
    Twitch, YouTube, Reddit, Steam et Meta (voir [OAuth/PROVIDERS.md](OAuth/PROVIDERS.md)).
  - Respect total de la vie privée : aucun token X n'est sauvegardé ; seule une empreinte
    `HMAC-SHA256` poivrée de l'identifiant externe est stockée pour bloquer les doubles comptes.
- **🔗 Link Fixer par Webhook Transparent** :
  - Convertit automatiquement `x.com`/`twitter.com` $\rightarrow$ `fixupx.com`, `instagram.com`
    $\rightarrow$ `kkinstagram.com`, `threads.net`/`threads.com` $\rightarrow$ `threads.moe`,
    `tiktok.com` $\rightarrow$ `vxtiktok.com`, `reddit.com` $\rightarrow$ `rxddit.com`, `bsky.app`
    $\rightarrow$ `bskx.app`.
  - Supprime les paramètres de pistage (`utm_*`, `igsh`, `s`, `t`), ignore les liens entre
    `<chevrons>` ou dans les blocs de code, et republie via Webhook avec le pseudo et l'avatar de
    l'auteur (sans ping abusif).
  - En présence de fichiers uploadés sur le message, bascule en suppression d'embed + réponse pour
    ne jamais perdre les pièces jointes.
- **🎫 Système de Tickets en Fils Privés (`Private Threads`)** :
  - Panneau à menu/boutons par catégorie, ouverture par Modale, limite anti-spam par utilisateur,
    prise en charge staff (`Claim`), ajout/retrait de membres et export automatique des
    **transcripts Markdown (`.md`) et HTML autonome (`.html`)** dans un salon de logs à la
    fermeture.
- **📰 Système Hybride de Publication des News** :
  - Publication immédiate ou planifiée par le staff (`/news publish`, `/news schedule`) avec
    `crosspost` automatique dans les salons d'annonces Discord.
  - Agrégation automatique de flux **RSS 2.0 / Atom** (`/news feed add`) et endpoint **Webhook HTTP
    signé HMAC** (`POST /api/webhooks/news/:sourceId`).

---

## Prérequis

- **Production / Self-Host** : Docker Engine 24+ & Docker Compose v2 (ainsi qu'un reverse-proxy
  HTTPS type Caddy, Traefik ou Nginx devant le port `8000` du portail OAuth).
- **Développement local** : **Deno `2.9.10`**, PostgreSQL 16/17 et Redis 7.

---

## Démarrage en Production Multi-Région (VPS Réplica + Supabase Primary Privés)

Cette architecture géo-distribuée combine **deux bases PostgreSQL 100 % privées** et un **routage
Read-Heavy automatique au plus proche par latence RTT** :

- **Primary (`region-primary` Primary — Supabase `example-project`)** : source de vérité globale des
  écritures (unicité OAuth anti-multicompte garantie sans conflit) et base de lecture la plus proche
  (`~15–80 ms`) pour l'Europe et les Amériques.
- **Réplica APAC (`region-replica` Réplica — `postgres_replica` privé sur le VPS)** : zéro port
  publié sur Internet, sert 100 % des lectures _read-heavy_ locales du Bot et du Portail à
  **`< 1 ms`**, avec cache L1 mémoire, invalidation temps réel par **Fan-Out Pub/Sub**, garantie
  **_Read-Your-Own-Writes_ (`WriteFence`)** et **failover automatique** vers l'Primary.

1. **Configurer `.env`** :
   ```bash
   cp .env.example .env
   chmod 600 .env
   ```
   - Renseignez `DATABASE_URL` avec l'URI **Session Pooler (`aws-0-region.pooler.supabase.com`,
     port `5432`, IPv4)** de votre projet Supabase (`example-project`). TLS (`ssl=require`) est
     activé automatiquement, et `ROW LEVEL SECURITY` verrouille l'API publique PostgREST.
   - Définissez des mots de passe forts (`openssl rand -hex 32`) pour `REPLICA_PG_PASSWORD`,
     `REDIS_PASSWORD`, `OAUTH_SYBIL_PEPPER` et `NEWS_WEBHOOK_SECRET`.
   - `DATABASE_FANOUT_MODE=logical_wal` _(défaut)_ : réplication logique native PostgreSQL 17
     (`pgoutput`) de l'Primary vers Réplica. Les identifiants sont copiés tels quels. La
     souscription exige la **connexion directe** `db.example-project.supabase.co:5432` (IPv6,
     ou add-on IPv4 Supabase), pas le pooler. Ordre d'activation :
     1. Démarrez la pile : le bot crée le schéma sur `postgres_replica` au premier lancement.
     2. Exécutez
        [01_primary_publication.sql](packages/shared/src/db/replication/01_primary_publication.sql)
        sur Supabase (SQL Editor).
     3. Remplacez `<SUPABASE_DB_PASSWORD>` puis exécutez
        [02_replica_subscription.sql](packages/shared/src/db/replication/02_replica_subscription.sql)
        sur `postgres_replica` (`docker compose exec postgres_replica psql ...`). Remplacez
        aussi le mot de passe `sentinel_readonly` dans ce script.
   - `app_async_fanout` reste disponible si l'IPv6 est impossible, mais les identifiants
     auto-incrémentés peuvent diverger entre les deux bases.
   - Définissez `PORTAL_BASE_URL=https://auth.votre-domaine.tld` et déclarez
     `https://auth.votre-domaine.tld/oauth/x/callback` dans le portail développeur X.

2. **Démarrer la pile durcie** (`read_only`, `cap_drop: ALL`, `no-new-privileges`,
   `postgres_replica` et `redis` privés sans port hôte, portail lié uniquement sur
   `127.0.0.1:8000`) :
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   ```
   Vérifiez l'élection RTT de la base la plus proche via `curl -s http://127.0.0.1:8000/health`
   (`topology.nearestReadRegion` doit afficher `"region-replica"` sur le VPS Réplica).

3. **Exposer publiquement le portail via votre Reverse-Proxy HTTPS** (exemple Caddy ou Nginx sur le
   VPS) :
   ```caddyfile
   auth.votre-domaine.tld {
       reverse_proxy 127.0.0.1:8000
   }
   ```

4. **Configurer le serveur Discord** (commandes administrateur) :
   - `/gatekeeper config` : définir l'âge minimal (ex. `7` jours), l'exigence d'avatar, le rôle de
     quarantaine, le rôle vérifié et le salon de logs.
   - `/gatekeeper panel` : publier le bouton de vérification OAuth dans votre salon `#vérification`.
   - `/ticket setup` : déployer le panneau d'ouverture de tickets et définir le rôle Staff + salon
     `#ticket-logs`.
   - `/news feed add` ou `/news publish` : configurer et publier vos actualités.
   - `/linkfixer config` : activer/désactiver la réécriture par salon ou par plateforme.

---

## Commandes de Développement (Deno 2.9.10)

```bash
deno task fmt:check   # Vérifier le formatage
deno task lint        # Analyser la qualité statique
deno task check       # Vérifier le typage TypeScript strict sur tout le workspace
deno task test        # Exécuter la suite complète de tests unitaires et TDD
deno task dev:portal  # Lancer le portail OAuth & Webhooks en mode watch
deno task dev:bot     # Lancer le bot Discord en mode watch
```

## Documentation Complète

- [OAuth/PROVIDERS.md](OAuth/PROVIDERS.md) — Checklist et spécifications des fournisseurs OAuth.
- [ROADMAP.md](ROADMAP.md) & [CHANGELOG.md](CHANGELOG.md) — Feuille de route et historique des
  versions.
- [docs/architecture-design-document.md](docs/architecture-design-document.md) — Architecture
  système détaillée.
- [docs/technical-design-document.md](docs/technical-design-document.md) — Schéma SQL, contrats
  Redis et sécurité.
