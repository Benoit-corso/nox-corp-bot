# Changelog

Toutes les modifications notables de ce projet sont documentées dans ce fichier. Le format est basé
sur [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et ce projet adhère au
[Semantic Versioning](https://semver.org/lang/fr/).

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
