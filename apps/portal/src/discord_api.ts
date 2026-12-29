import type { DashboardGuildSummary, GuildPresenceStatus } from "@sentinel/shared";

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
  position?: number;
}

export interface DiscordGuildRoleSummary {
  id: string;
  name: string;
  managed: boolean;
  color?: number;
  position?: number;
}

export interface DiscordGuildOverviewStats {
  approximateMemberCount?: number;
  approximatePresenceCount?: number;
  description?: string | null;
}

export interface DiscordGuildMemberSummary {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  bot: boolean;
  roleIds: string[];
  joinedAt?: string;
  status?: GuildPresenceStatus;
}

export interface RoleHierarchyInfo {
  botHighestPosition: number;
  roles: DiscordGuildRoleSummary[];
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
  fetchGuildOverview?(guildId: string): Promise<DiscordGuildOverviewStats | undefined>;
  fetchGuildMembers?(guildId: string, limit?: number): Promise<DiscordGuildMemberSummary[]>;
  fetchGuildRoleHierarchy?(
    guildId: string,
    botUserId: string,
  ): Promise<RoleHierarchyInfo | undefined>;
  deleteChannel?(channelId: string): Promise<boolean>;
  putChannelPermissionOverwrite?(
    channelId: string,
    overwriteId: string,
    params: { type: 0 | 1; allow: string; deny: string },
  ): Promise<boolean>;
  reorderGuildRoles?(
    guildId: string,
    positions: Array<{ id: string; position: number }>,
  ): Promise<boolean>;
  sendChannelMessage?(
    channelId: string,
    payload: Record<string, unknown>,
  ): Promise<{ id: string } | undefined>;
  updateUserRoleConnection?(params: {
    userAccessToken: string;
    applicationId: string;
    platformName: string;
    platformUsername: string;
    metadata?: Record<string, string | number>;
  }): Promise<boolean>;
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
      .map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        parentId: c.parent_id ?? null,
        position: c.position ?? 0,
      }));
  }

  async fetchGuildRoles(guildId: string): Promise<DiscordGuildRoleSummary[]> {
    if (!this.#botToken) return [];
    const res = await this.#fetchFn(`https://discord.com/api/v10/guilds/${guildId}/roles`, {
      headers: { Authorization: `Bot ${this.#botToken}` },
    }).catch(() => undefined);
    if (!res?.ok) return [];
    const raw = (await res.json()) as Array<{
      id: string;
      name: string;
      managed: boolean;
      color?: number;
      position?: number;
    }>;
    return raw
      .filter((r) => r.name !== "@everyone" && !r.managed)
      .sort((a, b) => (b.position ?? 0) - (a.position ?? 0))
      .map((r) => ({
        id: r.id,
        name: r.name,
        managed: r.managed,
        color: r.color ?? 0,
        position: r.position ?? 0,
      }));
  }

  async fetchGuildOverview(guildId: string): Promise<DiscordGuildOverviewStats | undefined> {
    if (!this.#botToken) return undefined;
    const res = await this.#fetchFn(
      `https://discord.com/api/v10/guilds/${guildId}?with_counts=true`,
      { headers: { Authorization: `Bot ${this.#botToken}` } },
    ).catch(() => undefined);
    if (!res?.ok) return undefined;
    const raw = (await res.json()) as {
      approximate_member_count?: number;
      approximate_presence_count?: number;
      description?: string | null;
    };
    return {
      approximateMemberCount: raw.approximate_member_count,
      approximatePresenceCount: raw.approximate_presence_count,
      description: raw.description ?? null,
    };
  }

  async fetchGuildMembers(guildId: string, limit = 250): Promise<DiscordGuildMemberSummary[]> {
    if (!this.#botToken) return [];
    const safeLimit = Math.min(1000, Math.max(1, limit));
    const res = await this.#fetchFn(
      `https://discord.com/api/v10/guilds/${guildId}/members?limit=${safeLimit}`,
      { headers: { Authorization: `Bot ${this.#botToken}` } },
    ).catch(() => undefined);
    if (!res?.ok) return [];
    const raw = (await res.json()) as Array<{
      nick?: string | null;
      roles?: string[];
      joined_at?: string;
      avatar?: string | null;
      user?: {
        id: string;
        username: string;
        global_name?: string | null;
        avatar?: string | null;
        bot?: boolean;
      };
    }>;

    return raw
      .filter((m) => Boolean(m.user?.id))
      .map((m) => {
        const u = m.user!;
        const avatarUrl = m.avatar
          ? `https://cdn.discordapp.com/guilds/${guildId}/users/${u.id}/avatars/${m.avatar}.png?size=64`
          : u.avatar
          ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64`
          : undefined;
        return {
          id: u.id,
          username: u.username,
          displayName: m.nick || u.global_name || u.username,
          avatarUrl,
          bot: Boolean(u.bot),
          roleIds: m.roles ?? [],
          joinedAt: m.joined_at,
        };
      });
  }

  async fetchGuildRoleHierarchy(
    guildId: string,
    botUserId: string,
  ): Promise<RoleHierarchyInfo | undefined> {
    if (!this.#botToken || !botUserId) return undefined;
    const [rolesRes, memberRes] = await Promise.all([
      this.#fetchFn(`https://discord.com/api/v10/guilds/${guildId}/roles`, {
        headers: { Authorization: `Bot ${this.#botToken}` },
      }).catch(() => undefined),
      this.#fetchFn(`https://discord.com/api/v10/guilds/${guildId}/members/${botUserId}`, {
        headers: { Authorization: `Bot ${this.#botToken}` },
      }).catch(() => undefined),
    ]);
    if (!rolesRes?.ok || !memberRes?.ok) return undefined;
    const rawRoles = (await rolesRes.json()) as Array<{
      id: string;
      name: string;
      managed: boolean;
      color?: number;
      position?: number;
    }>;
    const rawMember = (await memberRes.json()) as { roles?: string[] };
    const botRoleSet = new Set(rawMember.roles ?? []);
    let botHighestPosition = 0;
    const mapped: DiscordGuildRoleSummary[] = rawRoles.map((r) => {
      const pos = r.position ?? 0;
      if (botRoleSet.has(r.id) && pos > botHighestPosition) {
        botHighestPosition = pos;
      }
      return {
        id: r.id,
        name: r.name,
        managed: r.managed,
        color: r.color ?? 0,
        position: pos,
      };
    });
    return {
      botHighestPosition,
      roles: mapped.sort((a, b) => (b.position ?? 0) - (a.position ?? 0)),
    };
  }

  async deleteChannel(channelId: string): Promise<boolean> {
    if (!this.#botToken) return false;
    const res = await this.#fetchFn(`https://discord.com/api/v10/channels/${channelId}`, {
      method: "DELETE",
      headers: { Authorization: `Bot ${this.#botToken}` },
    }).catch(() => undefined);
    return Boolean(res && (res.ok || res.status === 404));
  }

  async putChannelPermissionOverwrite(
    channelId: string,
    overwriteId: string,
    params: { type: 0 | 1; allow: string; deny: string },
  ): Promise<boolean> {
    if (!this.#botToken) return false;
    const res = await this.#fetchFn(
      `https://discord.com/api/v10/channels/${channelId}/permissions/${overwriteId}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bot ${this.#botToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(params),
      },
    ).catch(() => undefined);
    return Boolean(res?.ok);
  }

  async reorderGuildRoles(
    guildId: string,
    positions: Array<{ id: string; position: number }>,
  ): Promise<boolean> {
    if (!this.#botToken || positions.length === 0) return false;
    const res = await this.#fetchFn(`https://discord.com/api/v10/guilds/${guildId}/roles`, {
      method: "PATCH",
      headers: {
        Authorization: `Bot ${this.#botToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(positions),
    }).catch(() => undefined);
    return Boolean(res?.ok);
  }

  async sendChannelMessage(
    channelId: string,
    payload: Record<string, unknown>,
  ): Promise<{ id: string } | undefined> {
    if (!this.#botToken) return undefined;
    const res = await this.#fetchFn(`https://discord.com/api/v10/channels/${channelId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${this.#botToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    }).catch(() => undefined);
    if (!res?.ok) return undefined;
    const json = (await res.json()) as { id?: string };
    return json.id ? { id: json.id } : undefined;
  }

  async updateUserRoleConnection(params: {
    userAccessToken: string;
    applicationId: string;
    platformName: string;
    platformUsername: string;
    metadata?: Record<string, string | number>;
  }): Promise<boolean> {
    const res = await this.#fetchFn(
      `https://discord.com/api/v10/users/@me/applications/${params.applicationId}/role-connection`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${params.userAccessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          platform_name: params.platformName,
          platform_username: params.platformUsername,
          metadata: params.metadata ?? {},
        }),
      },
    ).catch(() => undefined);
    return Boolean(res?.ok);
  }
}
