# GEMINI.md — Sentinel Discord Bot & OAuth Gatekeeper

## 1. Objectif du Projet

**Sentinel** est une suite Discord self-hosted écrite en **TypeScript sur Deno `2.9.10`**, conçue
pour sécuriser et animer un serveur Discord communautaire :

1. **Gatekeeper & Anti-Raid** : Filtrage automatique des nouveaux arrivants (âge Snowflake, avatar
   par défaut, mode raid par fenêtre glissante Redis) avec mise en quarantaine.
2. **Portail OAuth 2.0 & Anti-Multicompte** : Vérification externe via portail web **Fresh /
   Preact + Tailwind CSS** (v1 : **X / Twitter OAuth 2.0 PKCE**, extensible à Twitch, YouTube,
   Reddit, Steam, Meta) avec garantie cryptographique `1 compte social = 1 compte Discord`
   (`HMAC-SHA256`).
3. **Tickets en Fils Privés** : Panneau interactif, création de `Private Threads`, prise en charge
   staff (`Claim`), ajout/retrait de membres et génération de transcripts Markdown & HTML sécurisés
   à la clôture.
4. **Publication Hybride de News** : Commandes Slash/Modales staff, planification différée,
   crosspost automatique sur les salons d'annonces, agrégation RSS 2.0 / Atom et webhook HTTP
   entrant signé.
5. **Link Fixer Transparent** : Réécriture automatique des liens sociaux (`fixupx.com`,
   `kkinstagram.com`, `threads.moe`, `vxtiktok.com`, `rxddit.com`, `bskx.app`) via **Webhook**
   reprenant le pseudo et l'avatar de l'auteur (avec repli sans perte en présence de fichiers
   joints).

## 2. Architecture du Monorepo (Deno Workspace)

- `packages/shared/` : Noyau métier pur, cryptographie WebCrypto (`PKCE S256`, `HMAC-SHA256`),
  migrations et dépôts PostgreSQL (`npm:postgres`), client et bus Pub/Sub Redis (`npm:ioredis`),
  registre OAuth, réécrivain de liens, générateur de transcripts et parseur RSS/Atom.
- `apps/bot/` : Processus Discord propulsé par `npm:@discordeno/bot@^21.0.0`, gestionnaire
  d'événements Gateway, commandes Slash, worker de planification News/RSS et abonné Redis Pub/Sub.
- `apps/portal/` : Portail Web HTTP / Fresh (Preact SSR + Tailwind CSS) exposant `/verify`,
  `/oauth/:provider/start`, `/oauth/:provider/callback`, `POST /api/webhooks/news/:sourceId` et
  `GET /health`.
- `OAuth/PROVIDERS.md` : Suivi à cocher et spécifications protocolaires des fournisseurs OAuth.
- `docs/` : Documentation complète (SRS, PRD, ADD, TDD, Backlog, `LEARNINGS.gemini.md`).

## 3. Commandes de Développement & Vérification

- **Formatage** : `deno task fmt:check` (ou `deno fmt`)
- **Linting** : `deno task lint`
- **Vérification de types** : `deno task check`
- **Tests unitaires & intégration** : `deno task test`
- **Démarrage complet Self-Host** : `docker compose up -d --build`
- **Migrations SQL** : exécutées automatiquement au démarrage du bot/portail ou via
  `deno task db:migrate`.

## 4. Conventions Spécifiques

- Aucune donnée sensible (tokens OAuth tiers) ne doit être stockée en base de données : seule
  l'empreinte `HMAC-SHA256` poivrée (`OAUTH_SYBIL_PEPPER`) de l'identifiant externe est persistée.
- Tout envoi par Webhook utilisateur (`Link Fixer`) doit forcer `allowedMentions: { parse: [] }`
  pour empêcher toute injection `@everyone` / `@here`.
- Toute exécution de processus persistant lors des vérifications locales doit être bornée par un
  `timeout` explicite.
