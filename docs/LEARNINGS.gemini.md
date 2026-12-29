# Journal d'Apprentissage (PRAR Learning Log) — Sentinel

Ce journal est immuable et horodaté. Chaque cycle **Perceive, Reason, Act, Refine (PRAR)** y est
consigné conformément au protocole d'apprentissage.

---

## [2026-12-28T08:45:00+01:00] Cycle PRAR #2 — Embeds Sociaux v2, Règles Chaînables, Sondages Distribués & DA Nox Corp 2027

### 1. Perceive & Reason

- **Instagram / Threads / Facebook** : Instagram intègre les statistiques
  (`3,454 likes, 25 comments - handle: "..."`) dans `og:description` ; les extraire en amont permet
  d'aligner le rendu sur X/Twitter avec les boutons de stats et lien en dessous du média.
- **Anti-Spam chaînable** : Un modèle `Trigger -> Action & Value` avec `parentRuleId` et compteur
  glissant Redis permet de chaîner N niveaux d'escalade sans dupliquer la logique d'évaluation.
- **Sondages distribués** : La séparation `pending_approval` -> `active` (validée par
  `BOT_OWNER_DISCORD_ID`) + opt-in par serveur garantit le contrôle qualité tout en offrant une
  portée multi-communautés.

### 2. Act & Refine

- Migration `003_automation_rules_and_polls.sql` (RLS activé), refonte SPA complète sous charte Nox
  Corp 2027 (assets auto-hébergés dans `apps/portal/static/`), suppression des IDs numériques dans
  les `<select>` et validation complète par tests unitaires et d'intégration.

---

## [2026-12-27T10:15:00+01:00] Cycle PRAR #1 — Conception & Fondation de Sentinel (Deno 2.9.10)

### 1. Perceive (Perception)

- **Besoin exprimé** : Bot Discord self-hostable en Deno `2.9.10` combinant filtrage des nouveaux
  comptes, vérification OAuth conditionnelle (X dès la v1, puis Twitch, YouTube, Reddit, Steam
  consignés en checklist Markdown), gestion des tickets en fils privés avec transcripts, publication
  hybride de news (staff + RSS/webhooks) et correction automatique des liens sociaux par Webhook
  transparent.
- **Environnement vérifié** : Deno `2.9.10` (TypeScript `6.0.3`, V8 `15.8`), dossier préexistant
  `OAuth/` vide destiné au suivi OAuth.

### 2. Reason (Raisonnement & Architecture)

- **Séparation des responsabilités** : Un workspace Deno en 3 briques (`packages/shared`,
  `apps/portal`, `apps/bot`) permet de tester unitairement 100 % de la logique pure (PKCE,
  anti-Sybil `HMAC-SHA256`, réécriture d'URLs, transcripts HTML/Markdown, parseur RSS/Atom, score de
  risque Gatekeeper) sans dépendre d'une connexion réseau Discord ou X active.
- **Confidentialité & Anti-Sybil** : Plutôt que de chiffrer et stocker des tokens OAuth X inutiles
  après la vérification initiale, l'utilisation d'une empreinte déterministe
  `HMAC-SHA256(OAUTH_SYBIL_PEPPER, provider + ":" + externalId)` élimine le risque de fuite de
  jetons tout en garantissant mathématiquement la contrainte `1 compte social = 1 compte Discord`.
- **Sécurité Link Fixer** : Un Webhook reprenant le contenu d'un membre peut être détourné pour
  mentionner `@everyone` si `allowed_mentions` n'est pas verrouillé à `{ parse: [] }`. De plus,
  supprimer un message contenant un fichier uploadé ferait perdre le média de l'utilisateur : une
  règle de repli (suppression d'embed + réponse) a donc été intégrée dès la conception.

### 3. Act & Refine (En cours)

- Mise en place du cadre documentaire complet (`GEMINI.md`, `OAuth/PROVIDERS.md`, `SRS`, `PRD`,
  `ADD`, `TDD`, `backlog.md`) avant l'écriture des tests unitaires TDD du socle `packages/shared`.

### 4. Résultats Act & Refine (Vérification Finale v0.1.0)

- **Typage `@discordeno/bot` v21 (`desiredProperties`)** : `createBot` renvoie un type générique
  `Bot<CompleteDesiredProperties<typeof SENTINEL_DESIRED_PROPERTIES>>`. Aligner `SentinelRawBot` sur
  `CompleteDesiredProperties<...>` garantit une inférence stricte zéro-`any` tout en limitant
  l'empreinte mémoire aux seules propriétés déclarées.
- **Signature du Handler HTTP Deno 2.9.10** : Typer `createPortalHandler` en
  `(req: Request) => Promise<Response>` plutôt qu'en `Deno.ServeHandler` permet à la fois de le
  passer directement à `Deno.serve(...)` (covariance des paramètres) et de l'invoquer directement en
  TDD sans instancier de faux `ServeHandlerInfo`.
- **Couverture TDD** : 27 tests unitaires et d'intégration couvrant les vecteurs RFC 7636 PKCE,
  l'anti-multicompte `HMAC-SHA256`, la réécriture des 6 familles de liens sociaux (avec préservation
  des blocs de code, `<liens>` et fichiers joints), l'échappement XSS des transcripts HTML, le
  parsing RSS 2.0/Atom, le flux complet du portail OAuth X, les webhooks entrants signés HMAC et
  tous les gestionnaires du bot Discord.

---

## [2026-12-27T10:56:00+01:00] Cycle PRAR #2 — Durcissement Production VPS & Intégration Supabase Privée

### 1. Perceive & Reason

- **Topologie cible** : Portail OAuth/Webhooks public (derrière reverse-proxy HTTPS sur VPS durci)
  et bases de données strictement privées (PostgreSQL hébergé sur Supabase `example-project` + Redis
  interne au VPS).
- **Pièges spécifiques à Supabase anticipés** :
  1. **PostgREST public par défaut** : Toute table créée dans `public` sur Supabase sans
     `ENABLE ROW LEVEL SECURITY` est exposée sur l'endpoint REST public
     `https://<ref>.supabase.co/rest/v1/` via la clé `anon`. Activer `RLS` sans politique publique
     et exécuter `REVOKE ALL` sur `PUBLIC`, `anon` et `authenticated` verrouille hermétiquement la
     base tout en laissant un accès complet au pool serveur `postgres`.
  2. **Compatibilité IPv4 & PgBouncer (Supavisor `:6543`)** : L'hôte direct Supabase
     (`db.<ref>.supabase.co:5432`) étant IPv6-only par défaut, les conteneurs Docker VPS passent
     généralement par le Transaction Pooler (`*.pooler.supabase.com:6543`), qui impose
     `ssl: "require"` et `prepare: false` dans `postgres.js`.

### 2. Act & Refine

- Implémentation et test TDD de `resolvePostgresConnectionOptions`, ajout du verrouillage RLS dans
  `001_initial_schema.sql`, et création de `docker-compose.prod.yml` (`127.0.0.1:8000`,
  `internal: true` pour Redis authentifié, `read_only`, `cap_drop: ALL`, `no-new-privileges:true`).

---

## [2026-12-27T11:12:00+01:00] Cycle PRAR #3 — Routage PostgreSQL Multi-Région (Réplica APAC $\leftrightarrow$ Primary EU/US), Read-Heavy & Fan-Out

### 1. Perceive & Reason

- **Latence inter-régions** : Entre Réplica (`region-replica`) et l'Primary (`region-primary`),
  chaque requête SQL synchrone coûte ~180 ms. Pour un bot Discord _read-heavy_ (vérification de
  configuration à chaque message/membre) et des applications réparties entre APAC, Europe et
  Amériques, les lectures doivent être servies localement (`< 1 ms` à Réplica, `~20 ms` en Europe)
  tout en préservant une source de vérité unique pour l'anti-multicompte OAuth.
- **Résolution du lag de réplication & des contraintes réseau** :
  - La barrière `WriteFence` ciblée par clé logique (`guild:<id>`, `ticket:<threadId>`) offre une
    garantie _Read-Your-Own-Writes_ stricte pendant la fenêtre de propagation transcontinentale sans
    pénaliser les lectures non mutées.
  - Le double support `logical_wal` (`pgoutput`) + `app_async_fanout` garantit que la réplication
    vers Réplica fonctionne même lorsque l'environnement Docker ne dispose que d'une connectivité
    sortante IPv4 vers le Transaction Pooler Supabase (`:6543`).

### 2. Act & Refine

- Validation complète par 35 tests TDD unitaires et d'intégration (élection RTT dynamique APAC vs
  EU, `WriteFence` sous lag simulé, Fan-Out d'écriture et d'invalidation L1 inter-instances, et
  failover automatique en cas de perte du réplica Réplica).

---

## [2026-12-28T22:55:00+01:00] Cycle PRAR #4 — Tickets v2, Setup Permissions, Embeds, Trigger→Action Material Design & Modération

### 1. Perceive & Reason

- **Modales Discord v2 (`type: 18` Label + `type: 19` FileUpload)** : lors de la soumission
  `ModalSubmit`, certains payloads Discord/Discordeno conservent `custom_id` et `content_type` en
  `snake_case` à l'intérieur des composants `type: 18`. Normaliser systématiquement
  `customId ?? custom_id` et `contentType ?? content_type` évite la perte silencieuse des champs
  `subject`/`description` à la soumission.
- **Hiérarchie des rôles Discord** : `fetchGuildRoles` filtrant `!r.managed` masquait le rôle géré
  du bot. L'ajout de `fetchGuildRoleHierarchy` (non filtré + `/members/{botId}`) permet de vérifier
  `botHighestPosition > staffRolePosition` avant toute configuration automatique des permissions.

### 2. Act & Refine

- Migration `006_moderation_and_ticket_meta.sql`, commandes `/warn`, `/kick`, `/ban`, `/history`,
  constructeur d'embeds avec aperçu temps réel, refonte Material Design Outlined + DA Nox Corp du
  moteur `Trigger → Action`, et validation complète (`81 passed | 0 failed`, `fmt:check`, `lint`,
  `check` verts).

---

## [2026-12-29T14:00:00+01:00] Cycle PRAR #5 — Preact Islands (Phases 1 & 2), Durcissement Gateway/CORS/SSE/Redis, Nouveaux Déclencheurs & Setup Wizard Obligatoire

### 1. Perceive & Reason

- **Hydratation Preact Islands** : séparer strictement `apps/portal/src/client/` (navigateur pur,
  zéro import serveur `postgres`/`ioredis`) permet à `deno bundle --platform browser` de produire un
  bundle léger (`32.89KB`) tout en conservant le rendu SSR isomorphe dans `dashboard.tsx`.
- **Stabilité Temps Réel & Sécurité** :
  - `RedisCoordBus` doit utiliser `maxRetriesPerRequest: null` sur le client Pub/Sub `#sub` et un
    ré-abonnement sur `ready` pour survivre aux redémarrages Redis sans erreur non gérée.
  - Les endpoints Discord (`/api/discord/interactions`, `/api/discord/webhooks`) doivent valider la
    fenêtre temporelle `x-signature-timestamp` (±300s) en plus de la signature Ed25519 pour bloquer
    le replay, et `createPortalHandler` doit appliquer un contrôle CORS strict et des en-têtes
    défensifs.
- **Première Installation Obligatoire** : remplacer le bandeau informatif par une modal bloquante
  (`data-mandatory="1"`) en 4 étapes garantit la configuration du rôle Staff et de la hiérarchie
  avant toute administration.

### 2. Act & Refine

- Extraction des îlots `LiveStatusPill`, `OverviewIsland`, `TicketsIsland` et `ModerationIsland`,
  ajout des déclencheurs `member_leave`, `voice_leave`, `ticket_closed`, `caps_flood` et
  `attachment_flood`, sidebar d'aide droite, modal d'installation obligatoire, et validation
  complète (`deno task build:islands`, `fmt:check`, `lint`, `check`, `89 passed | 0 failed`).
