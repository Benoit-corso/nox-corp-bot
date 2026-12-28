import type { Logger } from "../../logger.ts";
import type { RuntimeCoordBus, XApiTokenState } from "../../redis/bus.ts";

export interface XTokenManagerOptions {
  clientId?: string;
  clientSecret?: string;
  initialRefreshToken?: string;
  staticBearerToken?: string;
  bus: RuntimeCoordBus;
  logger?: Logger;
  fetchFn?: typeof fetch;
}

const TOKEN_REFRESH_MARGIN_MS = 60_000;

/**
 * Gère le cycle de vie et la rotation automatique du `refresh_token` OAuth 2.0 X (Twitter).
 * Persiste le dernier `access_token` et le `refresh_token` rotatif dans Redis (`RuntimeCoordBus`)
 * afin de survivre aux redémarrages et d'éviter toute expiration silencieuse après 2h.
 */
export class XTokenManager {
  readonly #clientId?: string;
  readonly #clientSecret?: string;
  readonly #initialRefreshToken?: string;
  readonly #staticBearerToken?: string;
  readonly #bus: RuntimeCoordBus;
  readonly #logger?: Logger;
  readonly #fetchFn: typeof fetch;
  #memoryState?: XApiTokenState;
  #inFlightRefresh?: Promise<string | undefined>;

  constructor(options: XTokenManagerOptions) {
    this.#clientId = options.clientId;
    this.#clientSecret = options.clientSecret;
    this.#initialRefreshToken = options.initialRefreshToken;
    this.#staticBearerToken = options.staticBearerToken;
    this.#bus = options.bus;
    this.#logger = options.logger;
    this.#fetchFn = options.fetchFn ?? fetch;
  }

  /**
   * Retourne un `access_token` / `bearer_token` valide.
   * Si le jeton est expiré (ou `forceRefresh = true`), déclenche un rafraîchissement OAuth 2.0.
   */
  async getValidAccessToken(forceRefresh = false): Promise<string | undefined> {
    const persisted = (await this.#bus.getXApiTokenState().catch(() => undefined)) ??
      this.#memoryState;
    if (persisted) {
      this.#memoryState = persisted;
    }

    if (
      !forceRefresh &&
      persisted?.accessToken &&
      Date.now() < persisted.expiresAtMs - TOKEN_REFRESH_MARGIN_MS
    ) {
      return persisted.accessToken;
    }

    const refreshToken = persisted?.refreshToken || this.#initialRefreshToken;
    if (refreshToken && this.#clientId && this.#clientSecret) {
      if (!this.#inFlightRefresh) {
        this.#inFlightRefresh = this.#refreshWithToken(refreshToken).finally(() => {
          this.#inFlightRefresh = undefined;
        });
      }
      const refreshed = await this.#inFlightRefresh;
      if (refreshed) return refreshed;
    }

    return this.#staticBearerToken;
  }

  async #refreshWithToken(refreshToken: string): Promise<string | undefined> {
    const basicCredentials = btoa(`${this.#clientId}:${this.#clientSecret}`);
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: this.#clientId!,
    });

    const res = await this.#fetchFn("https://api.x.com/2/oauth2/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${basicCredentials}`,
      },
      body: body.toString(),
    }).catch(() => undefined);

    if (!res || !res.ok) {
      const errText = res ? await res.text().catch(() => "") : "network_error";
      this.#logger?.warn("X OAuth2 refresh_token exchange failed", {
        status: res?.status ?? "network_error",
        detail: errText.slice(0, 200),
      });
      return undefined;
    }

    const json = (await res.json().catch(() => undefined)) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    } | undefined;

    if (!json?.access_token) {
      this.#logger?.warn("X OAuth2 refresh response missing access_token");
      return undefined;
    }

    const ttlSeconds = typeof json.expires_in === "number" && json.expires_in > 0
      ? json.expires_in
      : 7200;

    const nextState: XApiTokenState = {
      accessToken: json.access_token,
      refreshToken: json.refresh_token || refreshToken,
      expiresAtMs: Date.now() + ttlSeconds * 1000,
    };

    this.#memoryState = nextState;
    await this.#bus.saveXApiTokenState(nextState).catch(() => {});
    this.#logger?.info("Refreshed X OAuth2 access token via refresh_token", {
      expiresInSeconds: ttlSeconds,
      rotatedRefreshToken: Boolean(json.refresh_token),
    });

    return nextState.accessToken;
  }
}
