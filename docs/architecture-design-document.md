# Document d'Architecture Système (ADD) — Sentinel

## 1. Vue d'Ensemble

Sentinel repose sur deux processus applicatifs Deno `2.9.10` découplés partageant une bibliothèque
métier (`@sentinel/shared`), une base relationnelle **PostgreSQL 17** et une instance **Redis 7** :

```mermaid
sequenceDiagram
    participant U as Membre Quarantaine
    participant D as Discord / apps/bot
    participant R as Redis 7 (State + Pub/Sub)
    participant P as Portail Web (apps/portal)
    participant X as X API v2 (OAuth2 PKCE)
    participant DB as PostgreSQL 17

    U->>D: Clic bouton "Se vérifier"
    D->>R: SETEX verify_session:<token> (600s) {guildId, discordUserId}
    D-->>U: Réponse éphémère avec URL /verify?token=<token>
    U->>P: GET /verify?token=<token>
    U->>P: GET /oauth/x/start?token=<token>
    P->>R: SETEX oauth_state:<state> (600s) {guildId, discordUserId, codeVerifier}
    P-->>U: 302 Redirect vers X OAuth2 (code_challenge S256)
    U->>X: Autorise l'application
    X-->>U: 302 Redirect /oauth/x/callback?code=...&state=...
    U->>P: GET /oauth/x/callback
    P->>R: GETDEL oauth_state:<state> (usage unique)
    P->>X: POST /2/oauth2/token (code + code_verifier)
    P->>X: GET /2/users/me
    P->>DB: Vérifie/Insère HMAC-SHA256(pepper, "x:" + xUserId)
    alt Compte X déjà lié à un autre Discord ID
        P->>R: PUBLISH sentinel:events (oauth.sybil_detected)
        P-->>U: Page d'erreur "Compte social déjà utilisé"
        R-->>D: Log d'alerte anti-multicompte dans #mod-logs
    else Compte X unique et valide
        P->>R: PUBLISH sentinel:events (oauth.verified)
        P-->>U: Page Succès Tailwind "Accès débloqué !"
        R-->>D: Retrait rôle Quarantaine + Ajout rôle Vérifié
    end
```

## 2. Décisions d'Architecture (ADR)

### ADR-01 : Monorepo Deno Workspace (`@sentinel/shared`, `@sentinel/bot`, `@sentinel/portal`)

- **Contexte** : Le bot Discord maintient une connexion WebSocket persistante (Gateway), tandis que
  le portail OAuth traite des requêtes HTTP entrantes exposées derrière un reverse-proxy HTTPS.
- **Décision** : Séparer les deux exécutables dans un workspace Deno `2.9.10` unique avec un noyau
  partagé.
- **Conséquence** : Redémarrer le portail web n'interrompt pas la session Gateway Discord ; toute la
  logique pure est testable sans réseau.

### ADR-02 : Empreinte `HMAC-SHA256` sans stockage de jetons OAuth

- **Contexte** : En self-host, stocker des `access_token` X/Twitch/Google crée une responsabilité
  critique en cas de compromission de la base.
- **Décision** : Ne jamais persister les tokens OAuth. Calculer immédiatement
  `HMAC-SHA256(OAUTH_SYBIL_PEPPER, provider + ":" + externalUserId)` et stocker uniquement cette
  empreinte irréversible.
- **Conséquence** : Conformité RGPD/minimisation maximale tout en préservant une détection
  déterministe à 100 % des multicomptes.

### ADR-03 : SSR Léger Preact + Tailwind pour le Portail OAuth

- **Contexte** : Le portail OAuth n'affiche que 3 écrans courts (invitation à se connecter, succès,
  erreur/expiration) et 2 endpoints API (`/health`, `/api/webhooks/news/:sourceId`).
- **Décision** : Utiliser `Deno.serve` natif couplé au rendu SSR `preact-render-to-string`
  (architecture Fresh-compatible sans dépendre d'une étape lourde de bundling Vite en conteneur) et
  feuilles Tailwind CSS épurées.
- **Conséquence** : Démarrage instantané (`< 150 ms`), zéro JavaScript côté client à télécharger sur
  mobile lors d'une vérification OAuth, et compatibilité totale Deno `2.9.10`.

## 3. Topologie PostgreSQL Multi-Région (Primary $\leftrightarrow$ Réplica)

### ADR-04 : Primary Unique (`region-primary`) + Réplica Privé APAC (`region-replica`) avec Routage RTT & Fan-Out

- **Contexte** : Le VPS applicatif est hébergé à **Réplica** (`region-replica`) tandis que la base
  Supabase réside en **Primary** (`region-primary`, proche de l'Europe et de l'Amérique du Nord), soit un
  RTT transcontinental d'environ `180 ms`.
- **Décision** :
  1. Conserver **Supabase Primary** comme source de vérité unique des écritures (`PRIMARY`) afin
     d'éviter tout conflit multi-maître sur la contrainte
     `UNIQUE (guild_id, provider, account_hash)` (anti-multicompte OAuth).
  2. Déployer un réplica **PostgreSQL 17 privé** sur le VPS de Réplica (`postgres_replica`,
     zéro port public) synchronisé soit par réplication logique WAL (`pgoutput` TLS), soit par
     **Fan-Out applicatif asynchrone** (`app_async_fanout`, compatible IPv4 Pooler `:6543`).
  3. Router 100 % des lectures via `MultiRegionStore` vers le nœud sain ayant le **plus faible RTT
     EWMA** (`< 1 ms` à Réplica pour l'APAC ; `~15–80 ms` en Primary pour les instances
     Europe/Amériques), protégé par une barrière _Read-Your-Own-Writes_ (`WriteFence`, 3s par entité
     mutée), un cache L1 mémoire invalidé par Fan-Out Pub/Sub et un failover automatique.
