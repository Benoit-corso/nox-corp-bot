# Document d'Exigences Produit (PRD) — Sentinel

## 1. Vision Produit

Offrir aux administrateurs de serveurs Discord communautaires une solution **100 % auto-hébergée
(self-hosted)**, souveraine et légère, réunissant protection anti-raid/anti-multicompte par preuve
d'identité sociale OAuth, support utilisateur par tickets, diffusion d'actualités et confort de
lecture des liens sociaux.

## 2. Personas

1. **Administrateur Self-Host (Nox)** : Souhaite déployer le bot sur son propre serveur via Docker
   Compose, garder la maîtrise des données, éviter les SaaS tiers payants et étendre facilement les
   fournisseurs OAuth au fil du temps.
2. **Modérateur / Staff** : A besoin d'alertes claires sur les comptes suspects/doubles comptes,
   d'un workflow de tickets propre sans polluer la liste des salons, et d'un outil simple pour
   publier ou programmer les annonces.
3. **Membre de la Communauté** : Veut partager des liens X/Instagram/Threads avec un aperçu
   vidéo/image fonctionnel de façon transparente, ouvrir un ticket rapidement et ne subir une étape
   OAuth que si son compte présente un risque réel.

## 3. Parcours Utilisateurs Clés

- **Arrivée d'un compte récent (< 7 jours)** : Rôle Quarantaine $\rightarrow$ Salon `#vérification`
  $\rightarrow$ Clic _"Vérifier mon compte"_ $\rightarrow$ Lien éphémère vers Portail Fresh
  $\rightarrow$ Connexion X OAuth 2.0 PKCE $\rightarrow$ Vérification unicité `HMAC-SHA256`
  $\rightarrow$ Accès immédiat au serveur.
- **Partage d'un lien X ou Instagram** : Le membre colle `https://x.com/user/status/123?s=20`
  $\rightarrow$ Le message réapparaît instantanément sous son pseudo/avatar avec
  `https://fixupx.com/user/status/123` et un embed vidéo fonctionnel, avec possibilité pour l'auteur
  de supprimer le message via bouton.
- **Support par Ticket** : Clic sur le panneau `#support` $\rightarrow$ Modale $\rightarrow$ Fil
  privé créé avec le staff $\rightarrow$ `Claim` $\rightarrow$ Résolution & Fermeture $\rightarrow$
  Archivage HTML/Markdown dans `#ticket-logs`.

## 4. Hors Périmètre v1 (Reporté aux Jalons 2 & 3)

- Fournisseurs OAuth secondaires listés dans `OAuth/PROVIDERS.md` (Twitch, YouTube, Reddit, Steam,
  Meta).
- Dashboard Web complet d'administration graphique (la configuration v1 s'effectue via commandes
  Slash Discord sécurisées par permissions administrateur).
