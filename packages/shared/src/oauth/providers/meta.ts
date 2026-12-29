import type {
  AuthorizationRequestParams,
  CallbackExchangeParams,
  OAuthProvider,
  VerifiedExternalProfile,
} from "../types.ts";

export interface MetaOAuthProviderOptions {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  mode?: "facebook" | "threads" | "instagram";
  configId?: string;
  scopes?: string[];
  fetchFn?: typeof fetch;
}

/**
 * Fournisseur OAuth 2.0 pour Meta (Facebook Graph v22.0 / Instagram Unified Login / Threads API).
 * Aucun jeton d'accès n'est conservé après l'appel immédiat au profil utilisateur.
 */
export class MetaOAuthProvider implements OAuthProvider {
  readonly id: "meta" | "threads" | "instagram";
  readonly displayName: string;
  readonly #clientId: string;
  readonly #clientSecret: string;
  readonly #redirectUri: string;
  readonly #mode: "facebook" | "threads" | "instagram";
  readonly #configId?: string;
  readonly #scopes: string[];
  readonly #fetchFn: typeof fetch;

  constructor(options: MetaOAuthProviderOptions) {
    this.#clientId = options.clientId;
    this.#clientSecret = options.clientSecret;
    this.#redirectUri = options.redirectUri;
    this.#mode = options.mode ?? "facebook";
    this.#configId = options.configId;
    this.id = this.#mode === "threads"
      ? "threads"
      : this.#mode === "instagram"
      ? "instagram"
      : "meta";
    this.displayName = this.#mode === "threads"
      ? "Threads"
      : this.#mode === "instagram"
      ? "Instagram"
      : "Meta (Facebook)";
    this.#scopes = options.scopes ??
      (this.#mode === "threads"
        ? ["threads_basic"]
        : this.#mode === "instagram"
        ? ["instagram_basic"]
        : ["public_profile"]);
    this.#fetchFn = options.fetchFn ?? fetch;
  }

  buildAuthorizationUrl(params: AuthorizationRequestParams): string {
    const base = this.#mode === "threads"
      ? "https://threads.net/oauth/authorize"
      : "https://www.facebook.com/v22.0/dialog/oauth";
    const url = new URL(base);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", this.#clientId);
    url.searchParams.set("redirect_uri", this.#redirectUri);
    if (this.#mode === "instagram" && this.#configId) {
      url.searchParams.set("config_id", this.#configId);
      url.searchParams.set("override_default_response_type", "true");
    } else {
      url.searchParams.set("scope", this.#scopes.join(","));
    }
    url.searchParams.set("state", params.state);
    return url.toString();
  }

  async exchangeCodeForProfile(params: CallbackExchangeParams): Promise<VerifiedExternalProfile> {
    let accessToken = "";

    if (this.#mode === "threads") {
      const body = new URLSearchParams({
        client_id: this.#clientId,
        client_secret: this.#clientSecret,
        grant_type: "authorization_code",
        redirect_uri: this.#redirectUri,
        code: params.code,
      });
      const tokenRes = await this.#fetchFn("https://graph.threads.net/oauth/access_token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      });
      if (!tokenRes.ok) {
        const errText = await tokenRes.text().catch(() => "");
        throw new Error(
          `Threads OAuth token exchange failed (HTTP ${tokenRes.status}): ${errText}`,
        );
      }
      const tokenJson = (await tokenRes.json()) as { access_token?: string };
      accessToken = tokenJson.access_token ?? "";
    } else {
      const tokenUrl = new URL("https://graph.facebook.com/v22.0/oauth/access_token");
      tokenUrl.searchParams.set("client_id", this.#clientId);
      tokenUrl.searchParams.set("client_secret", this.#clientSecret);
      tokenUrl.searchParams.set("redirect_uri", this.#redirectUri);
      tokenUrl.searchParams.set("code", params.code);
      const tokenRes = await this.#fetchFn(tokenUrl.toString());
      if (!tokenRes.ok) {
        const errText = await tokenRes.text().catch(() => "");
        throw new Error(`Meta OAuth token exchange failed (HTTP ${tokenRes.status}): ${errText}`);
      }
      const tokenJson = (await tokenRes.json()) as { access_token?: string };
      accessToken = tokenJson.access_token ?? "";
    }

    if (!accessToken) {
      throw new Error("Meta OAuth token exchange failed: missing access_token.");
    }

    const meUrl = this.#mode === "threads"
      ? "https://graph.threads.net/v1.0/me?fields=id,username"
      : "https://graph.facebook.com/v22.0/me?fields=id,name";

    const profileRes = await this.#fetchFn(meUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!profileRes.ok) {
      const errText = await profileRes.text().catch(() => "");
      throw new Error(`Meta OAuth profile fetch failed (HTTP ${profileRes.status}): ${errText}`);
    }

    const profile = (await profileRes.json()) as {
      id?: string;
      username?: string;
      name?: string;
    };
    if (!profile.id) {
      throw new Error("Meta OAuth profile fetch failed: missing id.");
    }

    return {
      provider: this.id,
      externalUserId: profile.id,
      username: profile.username ?? profile.name,
    };
  }
}
