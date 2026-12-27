import type {
  AuthorizationRequestParams,
  CallbackExchangeParams,
  OAuthProvider,
  VerifiedExternalProfile,
} from "../types.ts";

export interface XOAuthProviderOptions {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes?: string[];
  fetchFn?: typeof fetch;
}

/**
 * Fournisseur OAuth 2.0 avec PKCE (`S256`) pour X (Twitter) API v2.
 * Aucun jeton d'accès n'est conservé au-delà de l'appel immédiat à `/2/users/me`.
 */
export class XOAuthProvider implements OAuthProvider {
  readonly id = "x" as const;
  readonly displayName = "X (Twitter)";
  readonly #clientId: string;
  readonly #clientSecret: string;
  readonly #redirectUri: string;
  readonly #scopes: string[];
  readonly #fetchFn: typeof fetch;

  constructor(options: XOAuthProviderOptions) {
    this.#clientId = options.clientId;
    this.#clientSecret = options.clientSecret;
    this.#redirectUri = options.redirectUri;
    this.#scopes = options.scopes ?? ["users.read", "tweet.read"];
    this.#fetchFn = options.fetchFn ?? fetch;
  }

  buildAuthorizationUrl(params: AuthorizationRequestParams): string {
    const url = new URL("https://x.com/i/oauth2/authorize");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", this.#clientId);
    url.searchParams.set("redirect_uri", this.#redirectUri);
    url.searchParams.set("scope", this.#scopes.join(" "));
    url.searchParams.set("state", params.state);
    url.searchParams.set("code_challenge", params.codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
    return url.toString();
  }

  async exchangeCodeForProfile(params: CallbackExchangeParams): Promise<VerifiedExternalProfile> {
    const basicCredentials = btoa(`${this.#clientId}:${this.#clientSecret}`);
    const body = new URLSearchParams({
      code: params.code,
      grant_type: "authorization_code",
      client_id: this.#clientId,
      redirect_uri: this.#redirectUri,
      code_verifier: params.codeVerifier,
    });

    const tokenRes = await this.#fetchFn("https://api.x.com/2/oauth2/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${basicCredentials}`,
      },
      body: body.toString(),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text().catch(() => "");
      throw new Error(`OAuth token exchange failed (HTTP ${tokenRes.status}): ${errText}`);
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      throw new Error("OAuth token exchange failed: missing access_token in X response.");
    }

    const profileRes = await this.#fetchFn(
      "https://api.x.com/2/users/me?user.fields=created_at,username",
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${tokenJson.access_token}`,
        },
      },
    );

    if (!profileRes.ok) {
      const errText = await profileRes.text().catch(() => "");
      throw new Error(`X profile fetch failed (HTTP ${profileRes.status}): ${errText}`);
    }

    const profileJson = (await profileRes.json()) as {
      data?: { id?: string; username?: string; created_at?: string };
    };

    if (!profileJson.data?.id) {
      throw new Error("X profile fetch failed: missing user id in response.");
    }

    return {
      provider: "x",
      externalUserId: profileJson.data.id,
      username: profileJson.data.username,
      createdAtIso: profileJson.data.created_at,
    };
  }
}
