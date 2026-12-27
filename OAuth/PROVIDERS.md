# Fournisseurs OAuth & Identité — Feuille de Route et Spécifications

Ce document recense l'état d'intégration des fournisseurs d'identité OAuth / OpenID utilisés par le
module **Gatekeeper** pour vérifier les comptes filtrés et garantir l'unicité (**1 compte social = 1
compte Discord** via empreinte `HMAC-SHA256`).

## État d'avancement (Checklist)

- [x] **X (Twitter)** — OAuth 2.0 Authorization Code avec PKCE (`S256`) _(Actif en v1)_
- [ ] **Twitch** — OAuth 2.0 / OpenID Connect (`user:read:email` ou profil public `/helix/users`)
- [ ] **YouTube (Google)** — OAuth 2.0 (`https://www.googleapis.com/auth/youtube.readonly`)
- [ ] **Reddit** — OAuth 2.0 (`identity`, endpoint `/api/v1/me`)
- [ ] **Steam** — OpenID 2.0 (`https://steamcommunity.com/openid/login` + validation
      `check_authentication`)
- [ ] **Meta (Facebook / Instagram)** — OAuth 2.0 Graph API

---

## Architecture d'Extension (`packages/shared/src/oauth/`)

Chaque fournisseur implémente le contrat strict `OAuthProvider` :

```ts
export interface OAuthProvider {
  readonly id: OAuthProviderId;
  readonly displayName: string;
  buildAuthorizationUrl(params: AuthorizationRequestParams): Promise<string> | string;
  exchangeCodeForProfile(params: CallbackExchangeParams): Promise<VerifiedExternalProfile>;
}
```

### Garanties de Sécurité et de Confidentialité

1. **PKCE (`S256`) obligatoire** sur tous les flux OAuth 2.0 supportés (dont X).
2. **État à usage unique** : le couple `(state, codeVerifier, guildId, discordUserId)` vit
   uniquement dans Redis avec un TTL strict de `600s` et est détruit dès consommation (`GETDEL`).
3. **Zéro conservation de jetons tiers** : une fois l'`id` externe du profil récupéré,
   l'`access_token` et le `refresh_token` sont immédiatement abandonnés.
4. **Anti-Multicompte (Sybil Resistance)** : seul
   `HMAC-SHA256(OAUTH_SYBIL_PEPPER, "${provider}:${externalUserId}")` est persisté dans PostgreSQL
   avec une contrainte `UNIQUE (guild_id, provider, account_hash)`.

---

## Spécifications par Fournisseur

### 1. X (Twitter) — `[x]` Implémenté

- **Authorize URL** : `https://twitter.com/i/oauth2/authorize` (ou
  `https://x.com/i/oauth2/authorize`)
- **Token URL** : `https://api.x.com/2/oauth2/token`
- **Profile Endpoint** : `https://api.x.com/2/users/me?user.fields=created_at,username`
- **Scopes minimaux** : `users.read tweet.read` (requis par l'API v2 de X pour `/2/users/me`)
- **Callback à enregistrer** : `${PORTAL_BASE_URL}/oauth/x/callback`

### 2. Twitch — `[ ]` Planifié (Jalon 2)

- **Authorize URL** : `https://id.twitch.tv/oauth2/authorize`
- **Token URL** : `https://id.twitch.tv/oauth2/token`
- **Profile Endpoint** : `https://api.twitch.tv/helix/users` (en-têtes `Authorization: Bearer` +
  `Client-Id`)
- **Scopes minimaux** : _(aucun scope sensible requis pour l'ID utilisateur public Twitch)_

### 3. YouTube (Google) — `[ ]` Planifié (Jalon 2)

- **Authorize URL** : `https://accounts.google.com/o/oauth2/v2/auth`
- **Token URL** : `https://oauth2.googleapis.com/token`
- **Profile Endpoint** : `https://www.googleapis.com/oauth2/v3/userinfo` (et optionnellement
  vérification d'existence de chaîne `/youtube/v3/channels?part=id&mine=true`)
- **Scopes minimaux** : `openid` (et `https://www.googleapis.com/auth/youtube.readonly` si contrôle
  d'ancienneté de chaîne requis)

### 4. Reddit — `[ ]` Planifié (Jalon 2)

- **Authorize URL** : `https://www.reddit.com/api/v1/authorize` (`duration=temporary`)
- **Token URL** : `https://www.reddit.com/api/v1/access_token` (Basic Auth + `User-Agent`
  personnalisé obligatoire)
- **Profile Endpoint** : `https://oauth.reddit.com/api/v1/me` (permet aussi de lire `created_utc` et
  `total_karma`)
- **Scopes minimaux** : `identity`

### 5. Steam — `[ ]` Planifié (Jalon 3)

- **Protocole** : OpenID 2.0 sans secret OAuth (ou vérification complémentaire `GetPlayerSummaries`
  via `STEAM_WEB_API_KEY`)
- **Endpoint OpenID** : `https://steamcommunity.com/openid/login`
- **Extraction ID** : `openid.claimed_id` (`https://steamcommunity.com/openid/id/<steamid64>`) après
  appel POST `openid.mode=check_authentication` vers Steam pour prévenir toute falsification
  d'assertion.

### 6. Meta (Facebook / Instagram) — `[ ]` Planifié (Jalon 3)

- **Authorize URL** : `https://www.facebook.com/v21.0/dialog/oauth`
- **Token URL** : `https://graph.facebook.com/v21.0/oauth/access_token`
- **Profile Endpoint** : `https://graph.facebook.com/me?fields=id`
