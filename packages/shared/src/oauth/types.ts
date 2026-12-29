export type OAuthProviderId =
  | "x"
  | "twitch"
  | "youtube"
  | "reddit"
  | "steam"
  | "meta"
  | "threads"
  | "instagram";

export interface AuthorizationRequestParams {
  state: string;
  codeChallenge: string;
}

export interface CallbackExchangeParams {
  code: string;
  codeVerifier: string;
}

export interface VerifiedExternalProfile {
  provider: OAuthProviderId;
  externalUserId: string;
  username?: string;
  createdAtIso?: string;
}

export interface OAuthProvider {
  readonly id: OAuthProviderId;
  readonly displayName: string;
  buildAuthorizationUrl(params: AuthorizationRequestParams): Promise<string> | string;
  exchangeCodeForProfile(params: CallbackExchangeParams): Promise<VerifiedExternalProfile>;
}
