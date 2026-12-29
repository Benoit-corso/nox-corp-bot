# Audit Technique — Refonte Frontend Preact + Signals + SSE

Ce document analyse l'architecture actuelle du frontend de **Sentinel** (`apps/portal`) et propose
un plan de refonte incrémentale vers des **îlots Preact hydratés** pilotés par **`@preact/signals`**
et le bus **SSE (Server-Sent Events)** déjà en place.

---

## 1. État des Lieux & Limites Actuelles

### Ce qui fonctionne déjà bien

- **Rendu SSR rapide** via `preact` + `preact-render-to-string` (zéro bundler requis aujourd'hui,
  démarrage instantané, SEO et premier affichage immédiat).
- **Couche Temps Réel & Allègement Serveur en place** :
  - Bus SSE multiplexé (`GET /api/dashboard/guilds/:guildId/events` et `GET /api/polls/events`)
    relié à un unique abonnement Redis Pub/Sub.
  - Endpoints d'îlots légers avec `ETag` / `304 Not Modified` (`/islands/overview`, `/tickets`,
    `/moderation`, `/config`, `/api/polls/live`).
  - Cache L1 TTL (20 s) sur les appels Discord REST (`fetchGuildChannels`, `fetchGuildRoles`,
    `fetchGuildMembers`).

### Points de friction identifiés

1. **JS inline massif dans `apps/portal/src/ui/dashboard.tsx`** :
   - Le fichier dépasse ~2 900 lignes et mêle du JSX SSR typé avec ~1 100 lignes de JavaScript
     ES5/ES6 brut injecté via `dangerouslySetInnerHTML`.
   - Aucune vérification TypeScript (`deno check`) ni lint (`deno lint`) sur le code exécuté dans le
     navigateur.
2. **Duplication du rendu SSR vs Client** :
   - La structure HTML des tickets, de l'historique de modération, des membres en vocal et des
     cartes d'événements est écrite **deux fois** : une fois en JSX côté serveur et une fois en
     concaténation de chaînes HTML côté client (`hydrateTicketsIsland`, `hydrateModerationIsland`,
     `renderRules`).
3. **Gestion manuelle des formulaires & conflits** :
   - `dirtyFields` est géré impérativement via listeners DOM, sans validation réactive par champ ni
     synchronisation bidirectionnelle fine lorsque le bot ou un autre modérateur modifie la
     configuration ou les règles (`automationRules`).

---

## 2. Architecture Cible : Preact Islands + `@preact/signals` + SSE

L'objectif n'est **pas** de réécrire le portail en SPA client lourd (qui perdrait le SSR et
alourdirait le bundle), mais d'adopter une architecture **Islands Hydration** native avec **Preact**
(déjà dans `deno.json`, ~4 Ko gzip) et **`@preact/signals`**.

### 2.1 Bus d'État Réactif Partagé (`apps/portal/src/client/guild_store.ts`)

Un store unique par serveur instancie **une seule connexion `EventSource`** et expose des signaux
réactifs consommés uniquement par les îlots montés :

```ts
// Exemple de contrat cible (partagé entre SSR et Client)
export interface GuildSignalsStore {
  liveStatus: Signal<"connected" | "reconnecting" | "offline">;
  activeTab: Signal<DashboardTabId>;
  overview: Signal<OverviewIslandData>;
  tickets: Signal<TicketsIslandData>;
  moderation: Signal<ModerationIslandData>;
  config: Signal<GuildConfig>;
  dirtyFields: Signal<Set<string>>;
}
```

- **Routage SSE centralisé** :
  - `event: sync` (`scope: "overview" | "tickets" | "moderation" | "config"`) → met à jour le signal
    correspondant via `fetch(..., { headers: { "If-None-Match": etag } })` uniquement si l'îlot est
    visible, sinon le marque `stale`.
  - **Synchronisation des champs/formulaires** : lorsqu'un événement `config` arrive, seuls les
    champs absents de `dirtyFields` sont mis à jour dans le signal `config`. Si un champ modifié
    localement a changé côté serveur, un indicateur discret _« Modifié par un autre admin »_ permet
    d'appliquer ou de conserver sa saisie.

### 2.2 Découpage en Composants Isomorphes (SSR + Hydratation)

Chaque îlot devient un module unique importé à la fois par le serveur (`renderToString`) et par le
bundle client (`hydrate(h(Island, props), rootEl)`) :

| Îlot                        | Responsabilité                                                                   | Flux SSE / API associé                             |
| :-------------------------- | :------------------------------------------------------------------------------- | :------------------------------------------------- |
| `OverviewIsland.tsx`        | KPIs, arbre canaux, membres en vocal, filtre membres temps réel                  | `sync:overview` → `/islands/overview`              |
| `EventManagerIsland.tsx`    | Chaînes `Trigger → Action`, collapse, champs dynamiques Material Design          | `sync:config` → `/api/dashboard/guilds/:id/config` |
| `TicketsIsland.tsx`         | Liste tickets, filtres, `Claim` / `Fermer` / `Rouvrir`, `Reset`                  | `sync:tickets` → `/islands/tickets`                |
| `ModerationIsland.tsx`      | Historique `/warn` `/kick` `/ban`, filtres, révocation                           | `sync:moderation` → `/islands/moderation`          |
| `EmbedBuilderIsland.tsx`    | Éditeur + aperçu Discord temps réel en JSX pur (plus de DOM manuel)              | `POST /embeds/send`                                |
| `GuildConfigFormIsland.tsx` | Paramètres Général, Gatekeeper, Salons Vocaux, Sondages + tracking `dirtyFields` | `sync:config` → `/islands/config`                  |
| `PollsLiveIsland.tsx`       | Barres de progression, votes optimistes et mise à jour multi-serveurs            | `GET /api/polls/events` → `/api/polls/live`        |

### 2.3 Pipeline de Build sous Deno 2.9.10

- **Zéro Node/npm requis** : utiliser `deno bundle` (ou `esbuild` via `npm:esbuild` dans une tâche
  `deno task build:client`) pour compiler `apps/portal/src/client/entry_dashboard.tsx` et
  `entry_polls.tsx` vers `apps/portal/static/islands/*.js` (~12–18 Ko gzip au total).
- **Données initiales SSR** : sérialiser les props initiales dans un
  `<script type="application/json" id="__NOX_DATA__">` (échappé XSS) pour que `hydrate(...)`
  s'attache instantanément au DOM SSR sans requête réseau supplémentaire au chargement.
- **Mode développement** : `deno task dev:portal` avec `--watch` recompile/sert automatiquement les
  îlots.

---

## 3. Plan de Migration Incrémentale (Sans Coupure)

1. **Phase 1 — Socle Client & Build** :
   - Ajouter `@preact/signals` dans `deno.json` et créer `guild_store.ts` (connexion `EventSource` +
     cache `ETag` + `dirtyFields`).
   - Ajouter la tâche `build:client` générant `apps/portal/static/islands/dashboard.js`.
2. **Phase 2 — Îlots Temps Réel (`TicketsIsland`, `ModerationIsland`, `OverviewIsland`)** :
   - Extraire les 3 composants de `dashboard.tsx` vers `apps/portal/src/ui/islands/` et supprimer
     les fonctions `hydrate*Island` en JS brut.
   - Gain immédiat : suppression de la duplication HTML SSR/Client et typage strict end-to-end.
3. **Phase 3 — Constructeurs Interactifs (`EventManagerIsland`, `EmbedBuilderIsland`,
   `PollsLiveIsland`)** :
   - Migrer `renderRules()` (chaînes, sous-règles, collapse, champs dynamiques) et l'aperçu d'Embeds
     en composants Preact déclaratifs.
4. **Phase 4 — Formulaire Unifié (`GuildConfigFormIsland`) & Validation** :
   - Remplacer les `FormData` manuels par un formulaire contrôlé Preact relié à `config` et
     `dirtyFields`, avec détection de conflits multi-administrateurs sur événement SSE `config`.
