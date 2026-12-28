import type { DashboardGuildSummary } from "@sentinel/shared";

export interface DiscordUserProfile {
  id: string;
  username: string;
  globalName?: string | null;
  avatar?: string | null;
}

export interface DiscordGuildChannelSummary {
  id: string;
  name: string;
  type: number; // 0 = text, 2 = voice, 4 = category, 5 = announcement
  parentId?: string | null;
}

export interface DiscordGuildRoleSummary {
  id: string;
  name: string;
  managed: boolean;
}

export interface PortalDiscordApi {
  exchangeOAuthCode(params: {
    code: string;
    redirectUri: string;
  }): Promise<string>;
  fetchCurrentUser(userAccessToken: string): Promise<DiscordUserProfile>;
  fetchUserGuilds(userAccessToken: string): Promise<DashboardGuildSummary[]>;
  checkBotInGuild(guildId: string): Promise<boolean>;
  fetchGuildChannels(guildId: string): Promise<DiscordGuildChannelSummary[]>;
  fetchGuildRoles(guildId: string): Promise<DiscordGuildRoleSummary[]>;
}

const ADMINISTRATOR_BIT = 0x8n;
const MANAGE_GUILD_BIT = 0x20n;

/**
 * Vérifie si l'utilisateur dispose de la permission `ADMINISTRATOR` ou `MANAGE_GUILD` sur le serveur.
 */
export function canManageGuild(guild: DashboardGuildSummary): boolean {
  if (guild.owner) return true;
  try {
    const perms = BigInt(guild.permissions);
    return (perms & ADMINISTRATOR_BIT) !== 0n || (perms & MANAGE_GUILD_BIT) !== 0n;
  } catch {
    return false;
  }
}

export interface HttpPortalDiscordApiOptions {
  clientId: string;
  clientSecret: string;
  botToken?: string;
  fetchFn?: typeof fetch;
}

/**
 * Client HTTP officiel Discord API v10 pour la Dashboard Web (`apps/portal`).
 */
export class HttpPortalDiscordApi implements PortalDiscordApi {
  readonly #clientId: string;
  readonly #clientSecret: string;
  readonly #botToken?: string;
  readonly #fetchFn: typeof fetch;

  constructor(options: HttpPortalDiscordApiOptions) {
    this.#clientId = options.clientId;
    this.#clientSecret = options.clientSecret;
    this.#botToken = options.botToken;
    this.#fetchFn = options.fetchFn ?? fetch;
  }

  async exchangeOAuthCode(params: { code: string; redirectUri: string }): Promise<string> {
    const body = new URLSearchParams({
      client_id: this.#clientId,
      client_secret: this.#clientSecret,
      grant_type: "authorization_code",
      code: params.code,
      redirect_uri: params.redirectUri,
    });

    const res = await this.#fetchFn("https://discord.com/api/v10/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    if (!res.ok) {
      throw new Error(`Discord OAuth token exchange failed (HTTP ${res.status})`);
    }
    const json = (await res.json()) as { access_token?: string };
    if (!json.access_token) {
      throw new Error("Discord OAuth token exchange returned no access_token");
    }
    return json.access_token;
  }

  async fetchCurrentUser(userAccessToken: string): Promise<DiscordUserProfile> {
    const res = await this.#fetchFn("https://discord.com/api/v10/users/@me", {
      headers: { Authorization: `Bearer ${userAccessToken}` },
    });
    if (!res.ok) {
      throw new Error(`Discord /users/@me failed (HTTP ${res.status})`);
    }
    const raw = (await res.json()) as {
      id: string;
      username: string;
      global_name?: string | null;
      avatar?: string | null;
    };
    return {
      id: raw.id,
      username: raw.global_name ?? raw.username,
      globalName: raw.global_name,
      avatar: raw.avatar,
    };
  }

  async fetchUserGuilds(userAccessToken: string): Promise<DashboardGuildSummary[]> {
    const res = await this.#fetchFn("https://discord.com/api/v10/users/@me/guilds", {
      headers: { Authorization: `Bearer ${userAccessToken}` },
    });
    if (!res.ok) {
      throw new Error(`Discord /users/@me/guilds failed (HTTP ${res.status})`);
    }
    return (await res.json()) as DashboardGuildSummary[];
  }

  async checkBotInGuild(guildId: string): Promise<boolean> {
    if (!this.#botToken) return false;
    const res = await this.#fetchFn(`https://discord.com/api/v10/guilds/${guildId}`, {
      headers: { Authorization: `Bot ${this.#botToken}` },
    }).catch(() => undefined);
    return Boolean(res?.ok);
  }

  async fetchGuildChannels(guildId: string): Promise<DiscordGuildChannelSummary[]> {
    if (!this.#botToken) return [];
    const res = await this.#fetchFn(`https://discord.com/api/v10/guilds/${guildId}/channels`, {
      headers: { Authorization: `Bot ${this.#botToken}` },
    }).catch(() => undefined);
    if (!res?.ok) return [];
    const raw = (await res.json()) as Array<{
      id: string;
      name: string;
      type: number;
      position?: number;
      parent_id?: string | null;
    }>;
    return raw
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((c) => ({ id: c.id, name: c.name, type: c.type, parentId: c.parent_id ?? null }));
  }

  async fetchGuildRoles(guildId: string): Promise<DiscordGuildRoleSummary[]> {
    if (!this.#botToken) return [];
    const res = await this.#fetchFn(`https://discord.com/api/v10/guilds/${guildId}/roles`, {
      headers: { Authorization: `Bot ${this.#botToken}` },
    }).catch(() => undefined);
    if (!res?.ok) return [];
    const raw = (await res.json()) as Array<{ id: string; name: string; managed: boolean }>;
    return raw
      .filter((r) => r.name !== "@everyone" && !r.managed)
      .map((r) => ({ id: r.id, name: r.name, managed: r.managed }));
  }
}
