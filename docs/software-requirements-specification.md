# Spécification des Exigences Logicielles (SRS) — Sentinel

## 1. Exigences Fonctionnelles (FR)

### FR-1 : Filtrage des Nouveaux Arrivants (Gatekeeper)

- **FR-1.1** : À chaque événement `GUILD_MEMBER_ADD`, le système doit calculer l'âge du compte
  Discord à partir de son Snowflake ID.
- **FR-1.2** : Le système doit évaluer le profil selon les règles du serveur : âge minimal en jours,
  exigence d'un avatar personnalisé et état du Mode Raid.
- **FR-1.3** : Le système doit détecter automatiquement un raid lorsque le nombre d'arrivées dépasse
  `raid_threshold_count` sur une fenêtre glissante `raid_window_seconds`.
- **FR-1.4** : Tout compte ne satisfaisant pas les critères doit recevoir le rôle de Quarantaine et
  être invité à passer la vérification OAuth.

### FR-2 : Vérification OAuth Conditionnelle & Anti-Multicompte

- **FR-2.1** : Un membre en quarantaine doit pouvoir générer un lien de vérification personnel à
  usage unique (TTL 10 minutes).
- **FR-2.2** : Le portail Web doit exécuter le flux OAuth 2.0 Authorization Code avec **PKCE
  (`S256`)** auprès de **X (Twitter)** en v1, via un registre extensible vers Twitch, YouTube,
  Reddit, Steam et Meta.
- **FR-2.3** : Le système doit rejeter toute tentative où le compte externe vérifié est déjà associé
  à un autre `discord_user_id` sur le même serveur (anti-Sybil).
- **FR-2.4** : En cas de succès, le rôle de Quarantaine est retiré et le rôle Vérifié est attribué
  automatiquement en quasi temps réel.

### FR-3 : Gestion des Tickets

- **FR-3.1** : Les membres doivent pouvoir ouvrir un ticket via un panneau interactif ouvrant une
  Modale (Sujet, Description), créant un **Fil Privé (`Private Thread`)** non invitable par les
  non-modérateurs.
- **FR-3.2** : Le système doit limiter le nombre de tickets simultanément ouverts par un même
  utilisateur.
- **FR-3.3** : Les modérateurs doivent pouvoir prendre en charge (`Claim`) un ticket,
  ajouter/retirer des participants et fermer le ticket avec motif.
- **FR-3.4** : À la fermeture, le système génère un transcript Markdown (`.md`) et HTML autonome
  (`.html`), les publie dans le salon `#ticket-logs`, puis verrouille et archive le fil.

### FR-4 : Publication des News

- **FR-4.1** : Le staff doit pouvoir publier immédiatement ou planifier à une date future une
  actualité formatée (Embed + notification optionnelle de rôle).
- **FR-4.2** : Si le salon cible est un salon d'annonces Discord, le message doit être
  automatiquement crossposté.
- **FR-4.3** : Le système doit supporter l'agrégation périodique de flux RSS 2.0 / Atom avec
  déduplication persistante ainsi que la réception de Webhooks HTTP entrants signés HMAC.

### FR-5 : Republication Transparente des Liens (Link Fixer)

- **FR-5.1** : Les liens sociaux supportés (`x.com`, `twitter.com`, `instagram.com`, `threads.net`,
  `threads.com`, `tiktok.com`, `reddit.com`, `bsky.app`) doivent être réécrits vers leurs
  équivalents compatibles embeds Discord (`fixupx.com`, `kkinstagram.com`, `threads.moe`,
  `vxtiktok.com`, `rxddit.com`, `bskx.app`).
- **FR-5.2** : Les liens encadrés de `<...>` ou placés dans des blocs de code Markdown ne doivent
  jamais être modifiés.
- **FR-5.3** : La republication s'effectue par Webhook avec le nom d'affichage et l'avatar de
  l'auteur, sans autoriser aucune mention (`allowed_mentions` vide), suivie de la suppression du
  message original (sauf présence de fichiers joints où le bot supprime uniquement l'embed original
  et répond).

## 2. Exigences Non-Fonctionnelles (NFR)

- **NFR-1 (Runtime)** : Exécution native sur **Deno `2.9.10`** avec typage TypeScript strict.
- **NFR-2 (Confidentialité)** : Zéro stockage en base des jetons d'accès OAuth tiers ; hachage
  irréversible `HMAC-SHA256` poivré des identifiants externes.
- **NFR-3 (Sécurité XSS)** : Échappement intégral du contenu utilisateur dans les transcripts HTML
  et les pages du portail OAuth.
- **NFR-4 (Exploitabilité Self-Host)** : Déploiement reproductible via `docker compose up -d` avec
  healthchecks sur PostgreSQL, Redis et le Portail HTTP.
