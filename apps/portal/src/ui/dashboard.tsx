import {
  AVAILABLE_TEMPLATE_VARIABLES,
  type DashboardGuildSummary,
  type DashboardSession,
  type DistributedPollWithResults,
  type GuildConfig,
  type ModerationCaseRecord,
  TicketRecord,
} from "@sentinel/shared";
import type {
  DiscordGuildChannelSummary,
  DiscordGuildMemberSummary,
  DiscordGuildOverviewStats,
  DiscordGuildRoleSummary,
} from "../discord_api.ts";
import { NoxShell, renderNoxPage } from "./shell.tsx";

const FEATURE_MODULES = [
  {
    code: "0x01 // GARDE",
    badgeClass: "nox-badge-amber",
    title: "Gatekeeper & Anti-Raid",
    desc:
      "Filtrage automatique à l'arrivée (âge du compte Snowflake, avatar par défaut, détection de vagues par fenêtre glissante Redis) et mise en quarantaine immédiate.",
  },
  {
    code: "0x02 // IDENTITÉ",
    badgeClass: "nox-badge-sage",
    title: "Portail OAuth & Linked Roles",
    desc:
      "Vérification externe (X OAuth 2.0 PKCE, Discord Linked Roles) avec garantie cryptographique 1 compte social = 1 compte Discord via HMAC-SHA256 sans stockage de jeton.",
  },
  {
    code: "0x03 // AUTOMATION",
    badgeClass: "nox-badge-red",
    title: "Anti-Spam & Règles Chaînables",
    desc:
      "Moteur Trigger → Action & Value multi-niveaux (suppression, timeout, avertissement, kick, ban) avec variables dynamiques {{user}}, {{channel}}, {{duration}}.",
  },
  {
    code: "0x04 // MÉDIAS",
    badgeClass: "nox-badge-sage",
    title: "Link Fixer & /social Autonome",
    desc:
      "Intégration native sans domaine tiers pour X, Instagram (carrousels 20 médias), Threads (posts, réponses, citations IG), Facebook, TikTok, Reddit et Bluesky avec traduction.",
  },
  {
    code: "0x05 // SUPPORT",
    badgeClass: "nox-badge-amber",
    title: "Tickets en Fils Privés",
    desc:
      "Panneau interactif multi-catégories, modale avec pièces jointes, prise en charge staff (Claim), limite configurable jusqu'à 50 tickets et archivage par embed.",
  },
  {
    code: "0x06 // VOCAL",
    badgeClass: "nox-badge-sage",
    title: "Salons Vocaux Dynamiques",
    desc:
      "Création automatique à la connexion et suppression à la fermeture, avec contrôle complet pour le propriétaire via /voice (rename, lock, limite, kick, ban).",
  },
  {
    code: "0x07 // VEILLE",
    badgeClass: "nox-badge-amber",
    title: "News Hybrides & Flux RSS",
    desc:
      "Publication immédiate ou planifiée, crosspost automatique sur les salons d'annonces, agrégateur RSS/Atom dédupliqué et webhook HTTP entrant signé HMAC.",
  },
  {
    code: "0x08 // COLLECTIF",
    badgeClass: "nox-badge-red",
    title: "Sondages Distribués",
    desc:
      "Consultations communautaires multi-serveurs synchronisées en temps réel, vote unique par utilisateur, validation propriétaire et résultats publics sur le portail.",
  },
];

export function renderLandingPage(params: {
  inviteUrl: string;
  session?: DashboardSession;
  activePolls?: DistributedPollWithResults[];
}): Response {
  const polls = params.activePolls ?? [];

  return renderNoxPage(
    <NoxShell title="Accueil" activeNav="home" session={params.session}>
      <div style="display:flex;flex-direction:column;gap:2.25rem;">
        <section class="nox-card" style="padding:2.5rem 2rem;text-align:center;">
          <span class="nox-badge nox-badge-sage" style="margin-bottom:1rem;">
            SENTINEL · COLLECTIF NOX CORP · DENO 2.9
          </span>
          <h1 style="margin:0 auto;max-width:780px;font-size:clamp(1.9rem, 3.1vw, 2.8rem);font-weight:700;line-height:1.16;">
            L'infrastructure modulaire de sécurité, médias et gouvernance pour Discord
          </h1>
          <p
            class="nox-serif"
            style="margin:1rem auto 0;max-width:680px;font-size:1.05rem;color:var(--nox-text-secondary);line-height:1.65;"
          >
            Architecture self-hosted multi-région conçue pour protéger vos serveurs contre les raids
            et multicomptes, enrichir les liens sociaux sans proxy tiers, automatiser la modération
            et piloter vos communautés depuis une console web temps réel.
          </p>
          <div style="display:flex;align-items:center;justify-content:center;gap:0.85rem;flex-wrap:wrap;margin-top:1.75rem;">
            {params.inviteUrl && (
              <a
                href={params.inviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                class="nox-btn nox-btn-primary"
              >
                <span class="material-symbols-outlined ms">add_circle</span>{" "}
                Inviter le bot sur mon serveur
              </a>
            )}
            <a
              href={params.session ? "/dashboard" : "/auth/discord/login"}
              class="nox-btn"
            >
              {params.session ? "Gérer mes serveurs →" : "Ouvrir la Console Discord"}
            </a>
            <a href="/polls" class="nox-btn nox-btn-sage">
              <span class="material-symbols-outlined ms">bar_chart</span> Sondages publics
            </a>
            <a href="/linked-roles" class="nox-btn">
              <span class="material-symbols-outlined ms">link</span> Rôles Liés
            </a>
          </div>
        </section>

        <section class="nox-grid-4">
          <div class="nox-kpi-card">
            <span class="nox-kpi-label">Intégration médias</span>
            <span class="nox-kpi-value">7 plateformes</span>
            <span style="font-size:0.78rem;color:var(--nox-text-secondary);">
              X, Instagram, Threads, Facebook, TikTok, Reddit, Bluesky
            </span>
          </div>
          <div class="nox-kpi-card">
            <span class="nox-kpi-label">Sécurité OAuth</span>
            <span class="nox-kpi-value">Zero-Token</span>
            <span style="font-size:0.78rem;color:var(--nox-text-secondary);">
              Empreinte HMAC-SHA256 &amp; PKCE S256 sans stockage de jeton
            </span>
          </div>
          <div class="nox-kpi-card">
            <span class="nox-kpi-label">Haute Disponibilité</span>
            <span class="nox-kpi-value">Multi-Région</span>
            <span style="font-size:0.78rem;color:var(--nox-text-secondary);">
              PostgreSQL EU/APAC + Bus Redis temps réel
            </span>
          </div>
          <div class="nox-kpi-card">
            <span class="nox-kpi-label">Conformité Discord</span>
            <span class="nox-kpi-value">Ed25519</span>
            <span style="font-size:0.78rem;color:var(--nox-text-secondary);">
              Interactions, Webhooks &amp; Linked Roles vérifiés
            </span>
          </div>
        </section>

        <section style="display:flex;flex-direction:column;gap:1rem;">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;">
            <div>
              <h2 style="margin:0;font-size:1.35rem;font-weight:700;">
                Suite fonctionnelle complète
              </h2>
              <p style="margin:0.25rem 0 0;font-size:0.86rem;color:var(--nox-text-secondary);">
                Chaque module est configurable indépendamment depuis la console serveur.
              </p>
            </div>
            <a
              href={params.session ? "/dashboard" : "/auth/discord/login"}
              class="nox-btn"
              style="font-size:0.82rem;"
            >
              Configurer un serveur →
            </a>
          </div>
          <div class="nox-grid-3">
            {FEATURE_MODULES.map((m) => (
              <div key={m.code} class="nox-card">
                <span class={`nox-badge ${m.badgeClass}`} style="margin-bottom:0.75rem;">
                  {m.code}
                </span>
                <h3 style="margin:0 0 0.4rem;font-size:1.02rem;">{m.title}</h3>
                <p style="margin:0;font-size:0.855rem;color:var(--nox-text-secondary);line-height:1.55;">
                  {m.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section class="nox-card" style="display:flex;flex-direction:column;gap:1rem;">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;">
            <div>
              <span class="nox-badge nox-badge-sage" style="margin-bottom:0.5rem;">
                CONFORMITÉ &amp; TRANSPARENCE
              </span>
              <h2 style="margin:0;font-size:1.2rem;">
                Documents légaux &amp; portail de vérification Discord
              </h2>
            </div>
          </div>
          <div class="nox-grid-3">
            <a href="/privacy-policy.html" class="nox-card-elevated" style="display:block;">
              <strong style="font-size:0.95rem;">Politique de Confidentialité</strong>
              <p style="margin:0.35rem 0 0;font-size:0.82rem;color:var(--nox-text-secondary);line-height:1.5;">
                Minimisation RGPD, hachage Sybil irréversible et purge automatique des serveurs.
              </p>
            </a>
            <a href="/terms-of-service.html" class="nox-card-elevated" style="display:block;">
              <strong style="font-size:0.95rem;">Conditions d'Utilisation</strong>
              <p style="margin:0.35rem 0 0;font-size:0.82rem;color:var(--nox-text-secondary);line-height:1.5;">
                Règles d'utilisation du bot, modération et responsabilité des administrateurs.
              </p>
            </a>
            <a href="/linked-roles" class="nox-card-elevated" style="display:block;">
              <strong style="font-size:0.95rem;">Vérification des Rôles Liés</strong>
              <p style="margin:0.35rem 0 0;font-size:0.82rem;color:var(--nox-text-secondary);line-height:1.5;">
                Liaison officielle Discord Role Connections via OAuth2 sécurisé.
              </p>
            </a>
          </div>
        </section>

        {polls.length > 0 && (
          <section class="nox-card" style="display:flex;flex-direction:column;gap:1rem;">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;">
              <div style="display:flex;align-items:center;gap:0.65rem;">
                <span class="nox-badge nox-badge-sage">● LIVE</span>
                <h2 style="margin:0;font-size:1.15rem;">Sondages en cours</h2>
              </div>
              <a href="/polls" class="nox-btn" style="padding:0.35rem 0.8rem;font-size:0.8rem;">
                Voir l'onglet Sondages →
              </a>
            </div>
            <div class="nox-grid-2">
              {polls.slice(0, 2).map((p) => (
                <a
                  key={p.id}
                  href={`/polls/${p.slug}`}
                  class="nox-card-elevated"
                  style="display:flex;flex-direction:column;gap:0.45rem;"
                >
                  <strong style="font-size:0.98rem;">{p.title}</strong>
                  <span class="nox-mono" style="font-size:0.75rem;color:var(--nox-text-secondary);">
                    {p.totalVotes} vote(s) · {p.guildCount} communauté(s)
                  </span>
                </a>
              ))}
            </div>
          </section>
        )}
      </div>
    </NoxShell>,
  );
}

export function renderDashboardGuildListPage(params: {
  session: DashboardSession;
  guilds: Array<DashboardGuildSummary & { botPresent: boolean }>;
  inviteBaseUrl: string;
}): Response {
  return renderNoxPage(
    <NoxShell title="Mes serveurs" activeNav="dashboard" session={params.session}>
      <div style="display:flex;flex-direction:column;gap:1.5rem;">
        <div>
          <h1 style="margin:0;font-size:1.75rem;font-weight:700;">Serveurs administrables</h1>
          <p style="margin:0.35rem 0 0;color:var(--nox-text-secondary);font-size:0.9rem;">
            Sélectionnez un serveur pour ouvrir sa console de gestion modulaire.
          </p>
        </div>

        {params.guilds.length === 0
          ? (
            <div
              class="nox-card"
              style="text-align:center;padding:3rem;color:var(--nox-text-secondary);"
            >
              Aucun serveur trouvé où vous disposez de la permission{" "}
              <strong>Gérer le serveur</strong> ou <strong>Administrateur</strong>.
            </div>
          )
          : (
            <div class="nox-grid-3">
              {params.guilds.map((g) => {
                const iconUrl = g.icon
                  ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128`
                  : undefined;
                const inviteForGuild = `${params.inviteBaseUrl}&guild_id=${
                  encodeURIComponent(g.id)
                }`;
                return (
                  <div
                    key={g.id}
                    class="nox-card"
                    style="display:flex;flex-direction:column;justify-content:space-between;gap:1.25rem;"
                  >
                    <div style="display:flex;align-items:center;gap:0.85rem;">
                      {iconUrl
                        ? (
                          <img
                            src={iconUrl}
                            alt={g.name}
                            width="44"
                            height="44"
                            style="border-radius:8px;border:1px solid var(--nox-border-strong);"
                          />
                        )
                        : (
                          <div style="width:44px;height:44px;border-radius:8px;background:var(--nox-bg-elevated);border:1px solid var(--nox-border-strong);display:flex;align-items:center;justify-content:center;font-weight:700;">
                            {g.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      <div style="min-width:0;">
                        <div style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                          {g.name}
                        </div>
                        <div style="margin-top:0.25rem;">
                          {g.botPresent
                            ? <span class="nox-badge nox-badge-sage">● actif</span>
                            : <span class="nox-badge">Non invité</span>}
                        </div>
                      </div>
                    </div>

                    {g.botPresent
                      ? (
                        <a href={`/dashboard/${g.id}`} class="nox-btn nox-btn-primary">
                          Ouvrir la console →
                        </a>
                      )
                      : (
                        <a
                          href={inviteForGuild}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="nox-btn nox-btn-sage"
                        >
                          <span class="material-symbols-outlined ms ms-sm">add</span>{" "}
                          Inviter en 1 clic
                        </a>
                      )}
                  </div>
                );
              })}
            </div>
          )}
      </div>
    </NoxShell>,
  );
}

function ChannelSelect(props: {
  name: string;
  label: string;
  value?: string;
  channels: DiscordGuildChannelSummary[];
  allowedTypes: number[];
  disabled?: boolean;
}) {
  const filtered = props.channels.filter((c) => props.allowedTypes.includes(c.type));
  const categories = props.channels.filter((c) => c.type === 4);
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));

  const formatLabel = (ch: DiscordGuildChannelSummary) =>
    ch.type === 4 ? `[Cat] ${ch.name}` : ch.type === 2 ? `[Vocal] ${ch.name}` : `#${ch.name}`;

  const grouped = new Map<string, DiscordGuildChannelSummary[]>();
  const uncategorized: DiscordGuildChannelSummary[] = [];

  for (const ch of filtered) {
    if (ch.type !== 4 && ch.parentId && categoryNameById.has(ch.parentId)) {
      const catName = categoryNameById.get(ch.parentId)!;
      const bucket = grouped.get(catName) ?? [];
      bucket.push(ch);
      grouped.set(catName, bucket);
    } else {
      uncategorized.push(ch);
    }
  }

  const missingSaved = Boolean(props.value && !filtered.some((c) => c.id === props.value));
  return (
    <label style="display:block;">
      <span class="nox-label">{props.label}</span>
      <select name={props.name} class="nox-select" disabled={props.disabled}>
        <option value="">— Aucun salon sélectionné —</option>
        {Array.from(grouped.entries()).map(([catName, items]) => (
          <optgroup key={catName} label={catName}>
            {items.map((ch) => (
              <option key={ch.id} value={ch.id} selected={props.value === ch.id}>
                {formatLabel(ch)}
              </option>
            ))}
          </optgroup>
        ))}
        {uncategorized.length > 0 && grouped.size > 0
          ? (
            <optgroup label="Sans catégorie">
              {uncategorized.map((ch) => (
                <option key={ch.id} value={ch.id} selected={props.value === ch.id}>
                  {formatLabel(ch)}
                </option>
              ))}
            </optgroup>
          )
          : uncategorized.map((ch) => (
            <option key={ch.id} value={ch.id} selected={props.value === ch.id}>
              {formatLabel(ch)}
            </option>
          ))}
        {missingSaved && (
          <option value={props.value} selected>
            Salon introuvable (veuillez en choisir un)
          </option>
        )}
      </select>
    </label>
  );
}

function RoleSelect(props: {
  name: string;
  label: string;
  value?: string;
  roles: DiscordGuildRoleSummary[];
}) {
  const missingSaved = Boolean(props.value && !props.roles.some((r) => r.id === props.value));
  return (
    <label style="display:block;">
      <span class="nox-label">{props.label}</span>
      <select name={props.name} class="nox-select">
        <option value="">— Aucun rôle sélectionné —</option>
        {props.roles.map((r) => (
          <option key={r.id} value={r.id} selected={props.value === r.id}>
            @{r.name}
          </option>
        ))}
        {missingSaved && (
          <option value={props.value} selected>
            Rôle introuvable (veuillez en choisir un)
          </option>
        )}
      </select>
    </label>
  );
}

function VariableChips(props: { targetSelector: string; tokens?: string[] }) {
  const list = props.tokens
    ? AVAILABLE_TEMPLATE_VARIABLES.filter((v) => props.tokens!.includes(v.token))
    : AVAILABLE_TEMPLATE_VARIABLES;

  return (
    <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;margin-top:0.45rem;">
      <span style="font-size:0.72rem;color:var(--nox-text-muted);">Variables :</span>
      {list.map((v) => (
        <button
          key={v.token}
          type="button"
          class="nox-chip nox-var-chip"
          title={v.description}
          data-target={props.targetSelector}
          data-token={v.token}
        >
          {v.label}
        </button>
      ))}
    </div>
  );
}

export function renderGuildSettingsPage(params: {
  session: DashboardSession;
  guild: DashboardGuildSummary;
  config: GuildConfig;
  channels: DiscordGuildChannelSummary[];
  roles: DiscordGuildRoleSummary[];
  overview?: DiscordGuildOverviewStats;
  members?: DiscordGuildMemberSummary[];
  tickets?: TicketRecord[];
  openTicketsCount?: number;
  moderationCases?: ModerationCaseRecord[];
  roleHierarchyStatus?: {
    checked: boolean;
    isValid: boolean;
    botHighestPosition: number;
    staffRolePosition?: number;
    staffRoleName?: string;
  };
  saved?: boolean;
}): Response {
  const { session, guild, config, channels, roles, overview, roleHierarchyStatus } = params;
  const members = params.members ?? [];
  const tickets = params.tickets ?? [];
  const moderationCases = params.moderationCases ?? [];
  const openTicketsCount = params.openTicketsCount ??
    tickets.filter((t) => t.status !== "closed").length;
  const textChannels = [0, 5, 15];
  const voiceChannels = [2, 13];
  const categoryChannels = [4];

  const categories = channels.filter((c) => c.type === 4);
  const nonCategoryChannels = channels.filter((c) => c.type !== 4);
  const roleMap = new Map(roles.map((r) => [r.id, r]));

  const trackedOnlineCount = members.filter((m) => m.status && m.status !== "offline").length;
  const totalMembersCount = overview?.approximateMemberCount ?? members.length;
  const onlineCount = overview?.approximatePresenceCount ?? trackedOnlineCount;
  const offlineCount = Math.max(0, totalMembersCount - onlineCount);

  const channelTypeIcon = (type: number) => {
    if (type === 2 || type === 13) return "volume_up";
    if (type === 5) return "campaign";
    if (type === 15) return "forum";
    return "tag";
  };

  const formatRoleColor = (color?: number) => {
    if (!color || color === 0) return "#9ca3af";
    return `#${color.toString(16).padStart(6, "0")}`;
  };

  const statusLabel = (status?: string) => {
    if (status === "online") return "En ligne";
    if (status === "idle") return "Inactif";
    if (status === "dnd") return "Ne pas déranger";
    return "Hors ligne";
  };

  const iconUrl = guild.icon
    ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=128`
    : undefined;

  return renderNoxPage(
    <NoxShell title={guild.name} activeNav="dashboard" session={session} fullViewport>
      <div class="nox-workspace">
        <aside class="nox-sidebar" aria-label="Navigation du serveur">
          <div>
            <div class="nox-sidebar-guild">
              {iconUrl
                ? (
                  <img
                    src={iconUrl}
                    alt={guild.name}
                    width="36"
                    height="36"
                    style="border-radius:8px;border:1px solid var(--nox-border-strong);flex-shrink:0;"
                  />
                )
                : (
                  <div style="width:36px;height:36px;border-radius:8px;background:var(--nox-bg-elevated);border:1px solid var(--nox-border-strong);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:0.85rem;flex-shrink:0;">
                    {guild.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
              <div style="min-width:0;">
                <div style="font-weight:700;font-size:0.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                  {guild.name}
                </div>
                <span class="nox-badge nox-badge-sage" style="margin-top:0.2rem;font-size:0.65rem;">
                  ● active
                </span>
              </div>
            </div>

            <div class="nox-sidebar-group" role="tablist">
              <div class="nox-sidebar-label">Observation</div>
              <button
                type="button"
                class="nox-tab is-active"
                data-tab="overview"
                data-label="Vue du serveur"
              >
                <span class="material-symbols-outlined ms">explore</span>
                <span>Vue du serveur</span>
              </button>
            </div>

            <div class="nox-sidebar-group" role="tablist">
              <div class="nox-sidebar-label">Configuration</div>
              <button type="button" class="nox-tab" data-tab="general" data-label="Général">
                <span class="material-symbols-outlined ms">tune</span>
                <span>Général</span>
              </button>
              <button
                type="button"
                class="nox-tab"
                data-tab="rules"
                data-label="Gestion d'événements"
              >
                <span class="material-symbols-outlined ms">account_tree</span>
                <span>Gestion d'événements</span>
              </button>
              <button
                type="button"
                class="nox-tab"
                data-tab="raid"
                data-label="Gatekeeper"
              >
                <span class="material-symbols-outlined ms">verified_user</span>
                <span>Gatekeeper</span>
              </button>
              <button type="button" class="nox-tab" data-tab="tickets" data-label="Tickets">
                <span class="material-symbols-outlined ms">confirmation_number</span>
                <span>Tickets</span>
              </button>
              <button type="button" class="nox-tab" data-tab="embeds" data-label="Embeds">
                <span class="material-symbols-outlined ms">auto_awesome</span>
                <span>Embeds</span>
              </button>
              <button type="button" class="nox-tab" data-tab="moderation" data-label="Modération">
                <span class="material-symbols-outlined ms">gavel</span>
                <span>Modération</span>
              </button>
            </div>
          </div>

          <div class="nox-sidebar-footer">
            <a href="/dashboard" style="color:var(--nox-text-secondary);font-weight:600;">
              ← Changer de serveur
            </a>
          </div>
        </aside>

        <div class="nox-workspace-main">
          <div class="nox-workspace-header">
            <div style="display:flex;align-items:center;gap:0.45rem;font-size:0.86rem;min-width:0;">
              <a href="/dashboard" style="color:var(--nox-text-secondary);">Serveurs</a>
              <span style="color:var(--nox-text-muted);">/</span>
              <span style="color:var(--nox-text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                {guild.name}
              </span>
              <span style="color:var(--nox-text-muted);">/</span>
              <strong id="nox-active-tab-label" style="color:var(--nox-text-primary);">
                Vue du serveur
              </strong>
            </div>

            <div style="display:flex;align-items:center;gap:0.65rem;">
              <span
                id="nox-live-pill"
                class="nox-badge nox-badge-sage"
                title="Synchronisation temps réel SSE"
              >
                ● Live
              </span>
              <button
                type="button"
                id="nox-save-top-btn"
                class="nox-btn nox-btn-primary"
                style="padding:0.45rem 0.95rem;font-size:0.82rem;"
              >
                Enregistrer les paramètres
              </button>
            </div>
          </div>

          <div class="nox-tab-viewport">
            {roleHierarchyStatus?.checked && !roleHierarchyStatus.isValid && (
              <div
                class="nox-card"
                style="margin-bottom:1rem;border-color:var(--nox-accent-red-border);background:var(--nox-accent-red-soft);display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;"
              >
                <div style="font-size:0.85rem;">
                  <strong style="color:var(--nox-accent-red);display:inline-flex;align-items:center;gap:0.3rem;">
                    <span class="material-symbols-outlined ms ms-sm">warning</span>{" "}
                    Hiérarchie des rôles insuffisante :
                  </strong>{" "}
                  le rôle du bot (position{" "}
                  {roleHierarchyStatus.botHighestPosition}) doit être strictement au-dessus du rôle
                  de modération <strong>{roleHierarchyStatus.staffRoleName ?? "Staff"}</strong>{" "}
                  (position{" "}
                  {roleHierarchyStatus.staffRolePosition ?? "?"}) dans les paramètres Discord pour
                  gérer les salons et la modération.
                </div>
              </div>
            )}

            {(!roleHierarchyStatus?.checked || roleHierarchyStatus.isValid) &&
              !config.initialSetupCompleted && (
              <div
                id="nox-initial-setup-banner"
                class="nox-card"
                style="margin-bottom:1rem;border-color:var(--nox-accent-amber-border);background:var(--nox-accent-amber-soft);display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;"
              >
                <div style="font-size:0.85rem;">
                  <strong style="color:var(--nox-accent-amber);display:inline-flex;align-items:center;gap:0.3rem;">
                    <span class="material-symbols-outlined ms ms-sm">rocket_launch</span>{" "}
                    Première installation :
                  </strong>{" "}
                  organisez automatiquement la hiérarchie des rôles et verrouillez les permissions
                  des salons de modération et de vérification.
                </div>
                <button
                  type="button"
                  id="nox-run-setup-btn"
                  class="nox-btn nox-btn-primary"
                  style="padding:0.42rem 0.9rem;font-size:0.8rem;"
                >
                  Appliquer la configuration recommandée
                </button>
              </div>
            )}

            <form id="nox-guild-form" data-guild-id={guild.id}>
              <input type="hidden" name="csrf_token" value={session.csrfToken} />

              {/* ONGLET 0 : VUE DU SERVEUR (Catégories, Canaux, Membres, Statuts, Rôles) */}
              <section class="nox-tab-panel is-active" data-panel="overview">
                <div style="display:flex;flex-direction:column;gap:1.15rem;">
                  <div class="nox-grid-4">
                    <div class="nox-kpi-card">
                      <span class="nox-kpi-label">Membres totaux</span>
                      <span id="nox-kpi-total" class="nox-kpi-value">{totalMembersCount}</span>
                      <span style="font-size:0.75rem;color:var(--nox-text-muted);">
                        {members.length} chargé(s) dans l'annuaire
                      </span>
                    </div>
                    <div class="nox-kpi-card">
                      <span class="nox-kpi-label">En ligne</span>
                      <span
                        class="nox-kpi-value"
                        style="display:flex;align-items:center;gap:0.5rem;"
                      >
                        <span class="nox-status-dot is-online" />
                        <span id="nox-kpi-online">{onlineCount}</span>
                      </span>
                      <span style="font-size:0.75rem;color:var(--nox-text-muted);">
                        Actifs / Inactifs / NPD
                      </span>
                    </div>
                    <div class="nox-kpi-card">
                      <span class="nox-kpi-label">Hors ligne</span>
                      <span
                        class="nox-kpi-value"
                        style="display:flex;align-items:center;gap:0.5rem;"
                      >
                        <span class="nox-status-dot is-offline" />
                        <span id="nox-kpi-offline">{offlineCount}</span>
                      </span>
                      <span style="font-size:0.75rem;color:var(--nox-text-muted);">
                        Invisibles ou déconnectés
                      </span>
                    </div>
                    <div class="nox-kpi-card">
                      <span class="nox-kpi-label">Structure</span>
                      <span class="nox-kpi-value">{nonCategoryChannels.length}</span>
                      <span style="font-size:0.75rem;color:var(--nox-text-muted);">
                        {categories.length} catégorie(s) · {roles.length} rôle(s)
                      </span>
                    </div>
                  </div>

                  <div class="nox-overview-split">
                    {/* Colonne gauche : Canaux */}
                    <div class="nox-card" style="display:flex;flex-direction:column;gap:0.65rem;">
                      <div style="display:flex;align-items:center;justify-content:space-between;">
                        <h2 style="margin:0;font-size:0.98rem;">Canaux</h2>
                        <span
                          class="nox-mono"
                          style="font-size:0.75rem;color:var(--nox-text-muted);"
                        >
                          {channels.length} total
                        </span>
                      </div>

                      <div class="nox-scroll-box">
                        {channels.length === 0
                          ? (
                            <div style="font-size:0.85rem;color:var(--nox-text-muted);padding:1rem 0;">
                              Aucun salon récupéré pour ce serveur.
                            </div>
                          )
                          : (
                            <>
                              {nonCategoryChannels.filter((c) => !c.parentId).length > 0 && (
                                <div class="nox-cat-group">
                                  <div class="nox-cat-title">
                                    <span>Sans catégorie</span>
                                    <span class="nox-mono">
                                      {nonCategoryChannels.filter((c) => !c.parentId).length}
                                    </span>
                                  </div>
                                  {nonCategoryChannels
                                    .filter((c) => !c.parentId)
                                    .map((ch) => (
                                      <div key={ch.id} class="nox-chan-row">
                                        <span style="display:inline-flex;align-items:center;gap:0.4rem;">
                                          <span
                                            class="material-symbols-outlined ms ms-sm"
                                            style="color:var(--nox-text-muted);"
                                          >
                                            {channelTypeIcon(ch.type)}
                                          </span>
                                          {ch.name}
                                        </span>
                                      </div>
                                    ))}
                                </div>
                              )}

                              {categories.map((cat) => {
                                const children = nonCategoryChannels.filter(
                                  (c) => c.parentId === cat.id,
                                );
                                return (
                                  <div key={cat.id} class="nox-cat-group">
                                    <div class="nox-cat-title">
                                      <span style="display:inline-flex;align-items:center;gap:0.35rem;">
                                        <span class="material-symbols-outlined ms ms-sm">
                                          folder
                                        </span>
                                        {cat.name}
                                      </span>
                                      <span class="nox-mono">{children.length}</span>
                                    </div>
                                    {children.length === 0
                                      ? (
                                        <div style="font-size:0.78rem;color:var(--nox-text-muted);padding:0.2rem 0.4rem;">
                                          Catégorie vide
                                        </div>
                                      )
                                      : children.map((ch) => (
                                        <div key={ch.id} class="nox-chan-row">
                                          <span style="display:inline-flex;align-items:center;gap:0.4rem;">
                                            <span
                                              class="material-symbols-outlined ms ms-sm"
                                              style="color:var(--nox-text-muted);"
                                            >
                                              {channelTypeIcon(ch.type)}
                                            </span>
                                            {ch.name}
                                          </span>
                                        </div>
                                      ))}
                                  </div>
                                );
                              })}
                            </>
                          )}
                      </div>
                    </div>

                    {/* Colonne droite : Membres */}
                    <div class="nox-card" style="display:flex;flex-direction:column;gap:0.65rem;">
                      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;">
                        <h2 style="margin:0;font-size:0.98rem;">Membres</h2>
                        <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
                          <button
                            type="button"
                            class="nox-chip nox-member-filter is-active"
                            data-filter="all"
                          >
                            Tous ({members.length})
                          </button>
                          <button
                            type="button"
                            class="nox-chip nox-member-filter"
                            data-filter="online"
                          >
                            En ligne ({trackedOnlineCount})
                          </button>
                          <button
                            type="button"
                            class="nox-chip nox-member-filter"
                            data-filter="offline"
                          >
                            Hors ligne ({members.length - trackedOnlineCount})
                          </button>
                          <button
                            type="button"
                            class="nox-chip nox-member-filter"
                            data-filter="bot"
                          >
                            Bots ({members.filter((m) => m.bot).length})
                          </button>
                        </div>
                      </div>

                      <input
                        type="search"
                        id="nox-member-search"
                        class="nox-input"
                        placeholder="Rechercher un membre (@pseudo, nom ou rôle)..."
                      />

                      <div id="nox-member-list" class="nox-scroll-box">
                        {members.length === 0
                          ? (
                            <div style="font-size:0.85rem;color:var(--nox-text-muted);padding:1rem 0;">
                              Aucun membre récupéré (vérifiez l'intent Server Members sur le bot).
                            </div>
                          )
                          : members.map((m) => {
                            const st = m.status ?? "offline";
                            const isOnline = st !== "offline";
                            const memberRoles = m.roleIds
                              .map((rid) => roleMap.get(rid))
                              .filter((r): r is DiscordGuildRoleSummary => Boolean(r));
                            const searchText = [
                              m.displayName,
                              m.username,
                              ...memberRoles.map((r) => r.name),
                            ].join(" ").toLowerCase();

                            return (
                              <div
                                key={m.id}
                                class="nox-member-row"
                                data-member-id={m.id}
                                data-search={searchText}
                                data-status={isOnline ? "online" : "offline"}
                                data-bot={m.bot ? "1" : "0"}
                              >
                                <div style="display:flex;align-items:center;gap:0.65rem;min-width:0;">
                                  {m.avatarUrl
                                    ? (
                                      <img
                                        src={m.avatarUrl}
                                        alt={m.displayName}
                                        width="32"
                                        height="32"
                                        style="border-radius:999px;flex-shrink:0;"
                                      />
                                    )
                                    : (
                                      <div style="width:32px;height:32px;border-radius:999px;background:var(--nox-bg-surface);border:1px solid var(--nox-border-strong);display:flex;align-items:center;justify-content:center;font-size:0.72rem;font-weight:700;flex-shrink:0;">
                                        {m.displayName.slice(0, 2).toUpperCase()}
                                      </div>
                                    )}
                                  <div style="min-width:0;">
                                    <div style="display:flex;align-items:center;gap:0.45rem;">
                                      <span
                                        class={`nox-status-dot is-${st}`}
                                        title={statusLabel(st)}
                                      />
                                      <strong style="font-size:0.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                                        {m.displayName}
                                      </strong>
                                      {m.bot && <span class="nox-badge">BOT</span>}
                                    </div>
                                    <div
                                      class="nox-mono"
                                      style="font-size:0.72rem;color:var(--nox-text-muted);"
                                    >
                                      @{m.username} · {statusLabel(st)}
                                    </div>
                                  </div>
                                </div>

                                <div style="display:flex;gap:0.3rem;flex-wrap:wrap;justify-content:flex-end;max-width:48%;">
                                  {memberRoles.slice(0, 4).map((r) => (
                                    <span key={r.id} class="nox-role-pill">
                                      <span
                                        style={`width:7px;height:7px;border-radius:999px;background:${
                                          formatRoleColor(r.color)
                                        };`}
                                      />
                                      {r.name}
                                    </span>
                                  ))}
                                  {memberRoles.length > 4 && (
                                    <span class="nox-role-pill">+{memberRoles.length - 4}</span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* ONGLET 1 : GÉNÉRAL (inclut Réécriture liens sociaux & Sondages distribués) */}
              <section class="nox-tab-panel" data-panel="general">
                <div style="display:flex;flex-direction:column;gap:1.25rem;">
                  <div class="nox-card" style="display:flex;flex-direction:column;gap:1.25rem;">
                    <h2 style="margin:0;font-size:1.1rem;">Paramètres généraux du serveur</h2>
                    <div class="nox-grid-2">
                      <label style="display:block;">
                        <span class="nox-label">Langue du bot</span>
                        <select name="locale" class="nox-select">
                          <option value="fr" selected={config.locale === "fr"}>Français</option>
                          <option value="en" selected={config.locale === "en"}>English</option>
                          <option value="es" selected={config.locale === "es"}>Español</option>
                          <option value="de" selected={config.locale === "de"}>Deutsch</option>
                        </select>
                      </label>
                      <RoleSelect
                        name="staff_role_id"
                        label="Rôle Staff / Modération"
                        value={config.staffRoleId}
                        roles={roles}
                      />
                      <ChannelSelect
                        name="mod_log_channel_id"
                        label="Salon Logs Modération"
                        value={config.modLogChannelId}
                        channels={channels}
                        allowedTypes={textChannels}
                      />
                      <ChannelSelect
                        name="verification_channel_id"
                        label="Salon de Vérification"
                        value={config.verificationChannelId}
                        channels={channels}
                        allowedTypes={textChannels}
                      />
                    </div>

                    <div style="padding-top:0.75rem;border-top:1px solid var(--nox-border);display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;">
                      <label style="display:flex;align-items:center;gap:0.55rem;font-size:0.875rem;font-weight:600;cursor:pointer;">
                        <input
                          type="checkbox"
                          name="link_fixer_enabled"
                          value="1"
                          checked={config.linkFixerEnabled}
                        />
                        Activer la réécriture des liens sociaux
                      </label>
                      <button
                        type="button"
                        id="nox-reapply-setup-btn"
                        class="nox-btn"
                        style="padding:0.35rem 0.75rem;font-size:0.78rem;"
                        disabled={Boolean(
                          roleHierarchyStatus?.checked && !roleHierarchyStatus.isValid,
                        )}
                      >
                        <span class="material-symbols-outlined ms ms-sm">shield</span>{" "}
                        Vérifier hiérarchie &amp; permissions salons
                      </button>
                    </div>
                  </div>

                  <div class="nox-card" style="display:flex;flex-direction:column;gap:0.9rem;">
                    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.65rem;">
                      <div>
                        <h2 style="margin:0;font-size:1.1rem;">Salons Vocaux Dynamiques</h2>
                        <p style="margin:0.25rem 0 0;font-size:0.83rem;color:var(--nox-text-secondary);">
                          Chaque créateur peut gérer son salon via{" "}
                          <code class="nox-mono">/voice &lt;action&gt; [valeur] [membre]</code>{" "}
                          (<code class="nox-mono">rename</code>,{" "}
                          <code class="nox-mono">status</code>, <code class="nox-mono">lock</code>,
                          {" "}
                          <code class="nox-mono">limit</code>, <code class="nox-mono">kick</code>,
                          {" "}
                          <code class="nox-mono">ban</code>).
                        </p>
                      </div>
                      <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.84rem;font-weight:600;cursor:pointer;">
                        <input
                          type="checkbox"
                          id="nox-voice-toggle"
                          name="dynamic_voice_enabled"
                          value="1"
                          checked={config.dynamicVoiceEnabled}
                        />
                        Activer les salons vocaux dynamiques
                      </label>
                    </div>
                    <div
                      id="nox-voice-settings-box"
                      class={config.dynamicVoiceEnabled ? "" : "nox-section-disabled"}
                      style="display:flex;flex-direction:column;gap:0.85rem;"
                    >
                      <div class="nox-grid-2">
                        <ChannelSelect
                          name="dynamic_voice_lobby_channel_id"
                          label="Salon Vocal Déclencheur (Lobby)"
                          value={config.dynamicVoiceLobbyChannelId}
                          channels={channels}
                          allowedTypes={voiceChannels}
                          disabled={!config.dynamicVoiceEnabled}
                        />
                        <ChannelSelect
                          name="dynamic_voice_category_id"
                          label="Catégorie de création"
                          value={config.dynamicVoiceCategoryId}
                          channels={channels}
                          allowedTypes={categoryChannels}
                          disabled={!config.dynamicVoiceEnabled}
                        />
                      </div>
                      <div>
                        <label class="nox-label">Modèle de nom du salon vocal créé</label>
                        <input
                          id="nox-voice-template"
                          type="text"
                          name="dynamic_voice_name_template"
                          value={config.dynamicVoiceNameTemplate}
                          class="nox-input"
                          disabled={!config.dynamicVoiceEnabled}
                        />
                        <VariableChips
                          targetSelector="#nox-voice-template"
                          tokens={["{{username}}", "{{user}}", "{{server}}"]}
                        />
                      </div>
                    </div>
                  </div>

                  <div class="nox-card" style="display:flex;flex-direction:column;gap:1.1rem;">
                    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;">
                      <div>
                        <h2 style="margin:0;font-size:1.1rem;">
                          Sondages Distribués Multi-Communautés
                        </h2>
                        <p style="margin:0.25rem 0 0;font-size:0.85rem;color:var(--nox-text-secondary);">
                          Autorisez le bot à diffuser dans votre salon les sondages globaux validés
                          par le développeur.
                        </p>
                      </div>
                      <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.875rem;font-weight:600;cursor:pointer;">
                        <input
                          id="nox-polls-toggle"
                          type="checkbox"
                          name="distributed_polls_enabled"
                          value="1"
                          checked={config.distributedPollsEnabled}
                        />
                        Recevoir les sondages distribués
                      </label>
                    </div>

                    <div
                      id="nox-polls-settings-box"
                      class={`nox-grid-2 ${
                        config.distributedPollsEnabled ? "" : "nox-section-disabled"
                      }`}
                    >
                      <ChannelSelect
                        name="distributed_polls_channel_id"
                        label="Salon de réception des sondages"
                        value={config.distributedPollsChannelId}
                        channels={channels}
                        allowedTypes={textChannels}
                        disabled={!config.distributedPollsEnabled}
                      />
                      <div style="display:flex;align-items:flex-end;">
                        <a href="/polls" class="nox-btn nox-btn-sage">
                          Voir les sondages publics →
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* ONGLET 2 : GESTIONNAIRE D'ÉVÉNEMENTS */}
              <section class="nox-tab-panel" data-panel="rules">
                <div class="nox-card" style="display:flex;flex-direction:column;gap:1.25rem;">
                  <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;">
                    <div>
                      <h2 style="margin:0;font-size:1.1rem;">
                        Gestionnaire d'événements
                      </h2>
                      <p style="margin:0.25rem 0 0;font-size:0.85rem;color:var(--nox-text-secondary);">
                        Orchestrez des scénarios réactifs multi-étapes à partir des événements
                        Discord du serveur.
                      </p>
                    </div>
                    <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.875rem;font-weight:600;cursor:pointer;">
                      <input
                        type="checkbox"
                        name="anti_spam_enabled"
                        value="1"
                        checked={config.antiSpamEnabled}
                      />
                      Activer les déclencheurs messages (Anti-Spam)
                    </label>
                  </div>

                  <div id="nox-rules-list" style="display:flex;flex-direction:column;gap:1.15rem;">
                  </div>

                  <div style="display:flex;gap:0.65rem;flex-wrap:wrap;">
                    <button type="button" id="nox-add-rule-btn" class="nox-btn nox-btn-primary">
                      + Nouvelle chaîne (Événement)
                    </button>
                  </div>
                </div>
              </section>

              {/* ONGLET 3 : ANTI-RAID & OAUTH */}
              <section class="nox-tab-panel" data-panel="raid">
                <div class="nox-card" style="display:flex;flex-direction:column;gap:1.25rem;">
                  <h2 style="margin:0;font-size:1.1rem;">Gatekeeper, Anti-Raid &amp; OAuth</h2>
                  <div class="nox-grid-2">
                    <label style="display:block;">
                      <span class="nox-label">Âge minimum du compte (jours)</span>
                      <input
                        type="number"
                        name="min_account_age_days"
                        min="0"
                        max="365"
                        value={config.minAccountAgeDays}
                        class="nox-input"
                      />
                    </label>
                    <label style="display:block;">
                      <span class="nox-label">Seuil d'alerte Raid (arrivées / 30s)</span>
                      <input
                        type="number"
                        name="raid_threshold_count"
                        min="2"
                        max="100"
                        value={config.raidThresholdCount}
                        class="nox-input"
                      />
                    </label>
                    <RoleSelect
                      name="quarantine_role_id"
                      label="Rôle Quarantaine"
                      value={config.quarantineRoleId}
                      roles={roles}
                    />
                    <RoleSelect
                      name="verified_role_id"
                      label="Rôle Membre Vérifié"
                      value={config.verifiedRoleId}
                      roles={roles}
                    />
                  </div>

                  <div style="display:flex;gap:1.5rem;flex-wrap:wrap;">
                    <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.875rem;">
                      <input
                        type="checkbox"
                        name="require_avatar"
                        value="1"
                        checked={config.requireAvatar}
                      />
                      Exiger un avatar personnalisé
                    </label>
                    <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.875rem;">
                      <input
                        type="checkbox"
                        name="raid_mode_active"
                        value="1"
                        checked={config.raidModeActive}
                      />
                      Mode Raid actif (OAuth forcé)
                    </label>
                  </div>

                  <div>
                    <label class="nox-label">Message d'accueil / quarantaine</label>
                    <textarea
                      id="nox-welcome-template"
                      name="welcome_message_template"
                      rows={2}
                      class="nox-textarea"
                    >
                      {config.welcomeMessageTemplate}
                    </textarea>
                    <VariableChips
                      targetSelector="#nox-welcome-template"
                      tokens={["{{user}}", "{{username}}", "{{server}}", "{{verify_url}}"]}
                    />
                  </div>
                </div>
              </section>

              {/* ONGLET 4 : TICKETS */}
              <section class="nox-tab-panel" data-panel="tickets">
                <div style="display:flex;flex-direction:column;gap:1.1rem;">
                  <div class="nox-card" style="display:flex;flex-direction:column;gap:0.9rem;">
                    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.65rem;">
                      <h2 style="margin:0;font-size:1rem;">Configuration des Tickets</h2>
                      <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
                        <span
                          id="nox-next-ticket-badge"
                          class="nox-badge nox-badge-sage"
                        >
                          Prochain : #{config.nextTicketNumber}
                        </span>
                        <button
                          type="button"
                          id="nox-reset-tickets-btn"
                          class="nox-btn"
                          disabled={openTicketsCount > 0}
                          title={openTicketsCount > 0
                            ? "Fermez tous les tickets ouverts avant de réinitialiser le compteur"
                            : "Remettre le compteur à #1"}
                          style="padding:0.32rem 0.7rem;font-size:0.76rem;"
                        >
                          ↺ Reset compteur (#1)
                        </button>
                      </div>
                    </div>

                    <div class="nox-grid-2">
                      <ChannelSelect
                        name="ticket_log_channel_id"
                        label="Salon d'archivage des Tickets"
                        value={config.ticketLogChannelId}
                        channels={channels}
                        allowedTypes={textChannels}
                      />
                      <label style="display:block;">
                        <span class="nox-label">Tickets max simultanés par membre (1–50)</span>
                        <input
                          type="number"
                          name="max_open_tickets_per_user"
                          min="1"
                          max="50"
                          value={config.maxOpenTicketsPerUser}
                          class="nox-input"
                        />
                      </label>
                    </div>

                    <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.84rem;font-weight:600;cursor:pointer;">
                      <input
                        type="checkbox"
                        name="tickets_locked"
                        value="1"
                        checked={config.ticketsLocked}
                      />
                      <span class="material-symbols-outlined ms ms-sm">lock</span>{" "}
                      Verrouiller l'ouverture de nouveaux tickets sur le serveur
                    </label>

                    <div>
                      <label class="nox-label">Message d'ouverture de ticket</label>
                      <textarea
                        id="nox-ticket-template"
                        name="ticket_welcome_template"
                        rows={2}
                        class="nox-textarea"
                      >
                        {config.ticketWelcomeTemplate}
                      </textarea>
                      <VariableChips
                        targetSelector="#nox-ticket-template"
                        tokens={[
                          "{{user}}",
                          "{{username}}",
                          "{{channel}}",
                          "{{category}}",
                          "{{subject}}",
                        ]}
                      />
                    </div>
                  </div>

                  <div class="nox-card" style="display:flex;flex-direction:column;gap:0.75rem;">
                    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;">
                      <h2 id="nox-tickets-title" style="margin:0;font-size:1rem;">
                        Tickets du serveur ({tickets.length})
                      </h2>
                      <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
                        <button
                          type="button"
                          class="nox-chip nox-ticket-filter is-active"
                          data-filter="all"
                        >
                          Tous ({tickets.length})
                        </button>
                        <button
                          type="button"
                          class="nox-chip nox-ticket-filter"
                          data-filter="open"
                        >
                          Ouverts (<span id="nox-open-tickets-count">{openTicketsCount}</span>)
                        </button>
                        <button
                          type="button"
                          class="nox-chip nox-ticket-filter"
                          data-filter="closed"
                        >
                          Fermés ({tickets.length - openTicketsCount})
                        </button>
                      </div>
                    </div>

                    <div id="nox-tickets-list" class="nox-scroll-box">
                      {tickets.length === 0
                        ? (
                          <div style="font-size:0.84rem;color:var(--nox-text-muted);padding:0.75rem 0;">
                            Aucun ticket enregistré sur ce serveur.
                          </div>
                        )
                        : tickets.map((t) => {
                          const badgeClass = t.status === "closed"
                            ? "nox-badge-red"
                            : t.status === "claimed"
                            ? "nox-badge-sage"
                            : "nox-badge-orange";
                          const claimedLabel = t.claimedByName || t.claimedBy || "Modérateur";
                          const closedLabel = t.closedByName || t.closedBy || "Staff";
                          const statusTxt = t.status === "closed"
                            ? `Fermé par ${closedLabel}`
                            : t.status === "claimed"
                            ? `Pris en charge · ${claimedLabel}`
                            : "Ouvert — En attente";
                          const authorDisplay = t.authorName || t.authorId;
                          const threadDisplay = t.threadName ? `#${t.threadName}` : t.threadId;
                          return (
                            <div
                              key={t.threadId}
                              class="nox-ticket-row"
                              data-thread-id={t.threadId}
                              data-ticket-status={t.status === "closed" ? "closed" : "open"}
                            >
                              <div style="min-width:0;flex:1;">
                                <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                                  <span class="nox-mono" style="font-size:0.75rem;font-weight:700;">
                                    #{t.ticketNumber}
                                  </span>
                                  <strong style="font-size:0.85rem;">{t.subject}</strong>
                                  <span class={`nox-badge ${badgeClass} nox-ticket-status-badge`}>
                                    {statusTxt}
                                  </span>
                                  <span class="nox-badge">{t.category}</span>
                                  {t.attachmentCount > 0 && (
                                    <span class="nox-badge">
                                      <span class="material-symbols-outlined ms ms-sm">
                                        attach_file
                                      </span>
                                      {t.attachmentCount} pièce{t.attachmentCount > 1 ? "s" : ""}
                                      {" "}
                                      jointe{t.attachmentCount > 1 ? "s" : ""}
                                    </span>
                                  )}
                                </div>
                                <div
                                  class="nox-mono"
                                  style="font-size:0.72rem;color:var(--nox-text-muted);margin-top:0.2rem;"
                                >
                                  Auteur : {authorDisplay} · Fil : {threadDisplay}
                                </div>
                              </div>

                              <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
                                {t.status !== "closed" && (
                                  <>
                                    {t.status === "open" && (
                                      <button
                                        type="button"
                                        class="nox-btn nox-ticket-act"
                                        data-action="claim"
                                        data-thread={t.threadId}
                                        style="padding:0.25rem 0.55rem;font-size:0.74rem;"
                                      >
                                        Claim
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      class="nox-btn nox-btn-danger nox-ticket-act"
                                      data-action="close"
                                      data-thread={t.threadId}
                                      style="padding:0.25rem 0.55rem;font-size:0.74rem;"
                                    >
                                      Fermer
                                    </button>
                                  </>
                                )}
                                {t.status === "closed" && (
                                  <button
                                    type="button"
                                    class="nox-btn nox-btn-sage nox-ticket-act"
                                    data-action="reopen"
                                    data-thread={t.threadId}
                                    style="padding:0.25rem 0.55rem;font-size:0.74rem;"
                                  >
                                    Rouvrir
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                </div>
              </section>

              {/* ONGLET 5 : CONSTRUCTEUR D'EMBEDS PERSONNALISÉS */}
              <section class="nox-tab-panel" data-panel="embeds">
                <div class="nox-embed-split">
                  <div class="nox-card" style="display:flex;flex-direction:column;gap:0.9rem;">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;">
                      <h2 style="margin:0;font-size:1.05rem;">Constructeur d'Embed Discord</h2>
                      <button
                        type="button"
                        id="nox-embed-send-btn"
                        class="nox-btn nox-btn-primary"
                        style="padding:0.42rem 0.9rem;font-size:0.8rem;"
                      >
                        <span class="material-symbols-outlined ms ms-sm">send</span>{" "}
                        Publier dans le salon
                      </button>
                    </div>

                    <ChannelSelect
                      name="embed_target_channel_id"
                      label="Salon de destination"
                      value={config.modLogChannelId}
                      channels={channels}
                      allowedTypes={textChannels}
                    />

                    <label class="md-field">
                      <span class="md-field-label">Message au-dessus de l'embed (optionnel)</span>
                      <input
                        type="text"
                        id="nox-emb-content"
                        class="md-input"
                        placeholder="Ex : Nouvelle annonce importante"
                      />
                    </label>

                    <div class="nox-grid-2">
                      <label class="md-field">
                        <span class="md-field-label">Titre de l'embed</span>
                        <input
                          type="text"
                          id="nox-emb-title"
                          class="md-input"
                          placeholder="Titre principal"
                        />
                      </label>
                      <label class="md-field">
                        <span class="md-field-label">Couleur (Hex)</span>
                        <input
                          type="color"
                          id="nox-emb-color"
                          class="md-input"
                          value="#EAB308"
                          style="height:40px;padding:0.2rem 0.4rem;"
                        />
                      </label>
                    </div>

                    <label class="md-field">
                      <span class="md-field-label">Description (Markdown supporté)</span>
                      <textarea
                        id="nox-emb-desc"
                        class="md-textarea nox-textarea"
                        rows={3}
                        placeholder="Contenu de votre message..."
                      />
                    </label>

                    <div class="nox-grid-2">
                      <label class="md-field">
                        <span class="md-field-label">Auteur (nom)</span>
                        <input
                          type="text"
                          id="nox-emb-author"
                          class="md-input"
                          placeholder="Nox Corp"
                        />
                      </label>
                      <label class="md-field">
                        <span class="md-field-label">URL du titre (optionnel)</span>
                        <input
                          type="url"
                          id="nox-emb-url"
                          class="md-input"
                          placeholder="https://..."
                        />
                      </label>
                      <label class="md-field">
                        <span class="md-field-label">Image principale (URL)</span>
                        <input
                          type="url"
                          id="nox-emb-image"
                          class="md-input"
                          placeholder="https://..."
                        />
                      </label>
                      <label class="md-field">
                        <span class="md-field-label">Miniature / Thumbnail (URL)</span>
                        <input
                          type="url"
                          id="nox-emb-thumb"
                          class="md-input"
                          placeholder="https://..."
                        />
                      </label>
                    </div>

                    <div class="nox-grid-2">
                      <label class="md-field">
                        <span class="md-field-label">Pied de page (Footer)</span>
                        <input
                          type="text"
                          id="nox-emb-footer"
                          class="md-input"
                          placeholder="Sentinel · Nox Corp"
                        />
                      </label>
                      <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.84rem;font-weight:600;padding-top:0.65rem;cursor:pointer;">
                        <input type="checkbox" id="nox-emb-timestamp" checked />
                        Afficher l'horodatage
                      </label>
                    </div>

                    <div style="border-top:1px solid var(--nox-border);padding-top:0.75rem;display:flex;flex-direction:column;gap:0.5rem;">
                      <div style="display:flex;align-items:center;justify-content:space-between;">
                        <span class="nox-label" style="margin:0;">Champs (Fields)</span>
                        <button
                          type="button"
                          id="nox-emb-add-field"
                          class="nox-btn nox-btn-sage"
                          style="padding:0.25rem 0.65rem;font-size:0.75rem;"
                        >
                          + Ajouter un champ
                        </button>
                      </div>
                      <div
                        id="nox-emb-fields-list"
                        style="display:flex;flex-direction:column;gap:0.5rem;"
                      >
                      </div>
                    </div>
                  </div>

                  <div class="nox-card" style="display:flex;flex-direction:column;gap:0.75rem;">
                    <div style="display:flex;align-items:center;justify-content:space-between;">
                      <h2 style="margin:0;font-size:1rem;">Aperçu Discord en direct</h2>
                      <span class="nox-badge nox-badge-amber">LIVE PREVIEW</span>
                    </div>
                    <div class="nox-discord-preview-box">
                      <div
                        id="nox-emb-prev-content"
                        style="font-size:0.88rem;margin-bottom:0.45rem;white-space:pre-wrap;display:none;"
                      />
                      <div id="nox-emb-prev-card" class="nox-discord-embed">
                        <div style="display:flex;justify-content:space-between;gap:0.75rem;align-items:flex-start;">
                          <div style="min-width:0;flex:1;display:flex;flex-direction:column;gap:0.35rem;">
                            <div
                              id="nox-emb-prev-author"
                              style="font-size:0.76rem;font-weight:700;color:#ffffff;display:none;"
                            />
                            <div
                              id="nox-emb-prev-title"
                              style="font-size:0.96rem;font-weight:700;color:#ffffff;"
                            >
                              Titre de l'embed
                            </div>
                            <div
                              id="nox-emb-prev-desc"
                              style="font-size:0.84rem;color:#dbdee1;white-space:pre-wrap;line-height:1.45;"
                            >
                              Aperçu de votre description...
                            </div>
                            <div id="nox-emb-prev-fields" class="nox-discord-embed-fields" />
                          </div>
                          <img
                            id="nox-emb-prev-thumb"
                            alt=""
                            style="width:64px;height:64px;object-fit:cover;border-radius:6px;display:none;flex-shrink:0;"
                          />
                        </div>
                        <img
                          id="nox-emb-prev-image"
                          alt=""
                          style="width:100%;max-height:240px;object-fit:cover;border-radius:4px;margin-top:0.35rem;display:none;"
                        />
                        <div
                          id="nox-emb-prev-footer"
                          style="font-size:0.72rem;color:#949ba4;margin-top:0.25rem;"
                        >
                          Sentinel · Nox Corp · Aujourd'hui
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* ONGLET 6 : HISTORIQUE DE MODÉRATION */}
              <section class="nox-tab-panel" data-panel="moderation">
                <div class="nox-card" style="display:flex;flex-direction:column;gap:0.9rem;">
                  <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.65rem;">
                    <div>
                      <h2 id="nox-mod-title" style="margin:0;font-size:1.05rem;">
                        Historique de Modération ({moderationCases.length})
                      </h2>
                      <p style="margin:0.2rem 0 0;font-size:0.82rem;color:var(--nox-text-secondary);">
                        Avertissements (<code class="nox-mono">/warn</code>), expulsions (
                        <code class="nox-mono">/kick</code>), bannissements (
                        <code class="nox-mono">/ban</code>) et sanctions automatiques.
                      </p>
                    </div>
                    <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
                      <button
                        type="button"
                        class="nox-chip nox-mod-filter is-active"
                        data-filter="all"
                      >
                        Tous
                      </button>
                      <button type="button" class="nox-chip nox-mod-filter" data-filter="warn">
                        Warn
                      </button>
                      <button type="button" class="nox-chip nox-mod-filter" data-filter="timeout">
                        Timeout
                      </button>
                      <button type="button" class="nox-chip nox-mod-filter" data-filter="kick">
                        Kick
                      </button>
                      <button type="button" class="nox-chip nox-mod-filter" data-filter="ban">
                        Ban
                      </button>
                    </div>
                  </div>

                  <label class="md-field">
                    <span class="md-field-label">Rechercher (membre, modérateur, motif)</span>
                    <input
                      type="search"
                      id="nox-mod-search"
                      class="md-input"
                      placeholder="Filtrer l'historique..."
                    />
                  </label>

                  <div id="nox-mod-list" class="nox-scroll-box">
                    {moderationCases.length === 0
                      ? (
                        <div style="font-size:0.84rem;color:var(--nox-text-muted);padding:0.75rem 0;">
                          Aucune sanction enregistrée sur ce serveur.
                        </div>
                      )
                      : moderationCases.map((c) => {
                        const actionBadge = c.action === "ban"
                          ? "nox-badge-red"
                          : c.action === "kick"
                          ? "nox-badge-orange"
                          : c.action === "timeout"
                          ? "nox-badge-amber"
                          : "nox-badge-sage";
                        const targetDisplay = members.find((m) =>
                          m.id === c.targetUserId
                        )?.displayName ??
                          c.targetUsername;
                        const modDisplay =
                          members.find((m) => m.id === c.moderatorId)?.displayName ??
                            c.moderatorUsername;
                        return (
                          <div
                            key={c.id}
                            class="nox-ticket-row nox-mod-row"
                            data-mod-action={c.action}
                            data-search={`${targetDisplay} ${modDisplay} ${c.reason}`.toLowerCase()}
                          >
                            <div style="min-width:0;flex:1;">
                              <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                                <span class="nox-mono" style="font-size:0.75rem;font-weight:700;">
                                  #{c.caseNumber}
                                </span>
                                <span class={`nox-badge ${actionBadge}`}>
                                  {c.action.toUpperCase()}
                                </span>
                                <strong style="font-size:0.85rem;">{targetDisplay}</strong>
                                {!c.active && c.action === "warn" && (
                                  <span class="nox-badge">Révoqué</span>
                                )}
                              </div>
                              <div style="font-size:0.8rem;color:var(--nox-text-secondary);margin-top:0.2rem;">
                                {c.reason}
                              </div>
                              <div
                                class="nox-mono"
                                style="font-size:0.71rem;color:var(--nox-text-muted);margin-top:0.15rem;"
                              >
                                Par : {modDisplay} · {c.createdAtIso.slice(0, 16).replace("T", " ")}
                              </div>
                            </div>
                            {c.action === "warn" && c.active && (
                              <button
                                type="button"
                                class="nox-btn nox-mod-revoke"
                                data-case-id={String(c.id)}
                                style="padding:0.25rem 0.55rem;font-size:0.74rem;"
                              >
                                Révoquer
                              </button>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>
              </section>
            </form>
          </div>
        </div>
      </div>

      <script
        dangerouslySetInnerHTML={{
          __html: `
(function() {
  var initialRules = ${JSON.stringify(config.automationRules)};
  var rules = Array.isArray(initialRules) ? initialRules.slice() : [];
  var guildId = ${JSON.stringify(guild.id)};
  var textChannelsJson = ${
            JSON.stringify(
              channels.filter((c) => textChannels.includes(c.type)).map((c) => ({
                id: c.id,
                name: c.name,
              })),
            )
          };
  var rolesJson = ${JSON.stringify(roles.map((r) => ({ id: r.id, name: r.name })))};

  function autoResizeTextarea(el) {
    if (!el || el.tagName !== 'TEXTAREA') return;
    el.style.height = 'auto';
    el.style.height = Math.max(72, el.scrollHeight) + 'px';
  }

  document.querySelectorAll('.nox-textarea').forEach(function(ta) {
    autoResizeTextarea(ta);
    ta.addEventListener('input', function() { autoResizeTextarea(ta); });
  });

  // 1. Navigation SPA par onglets sans rechargement
  document.querySelectorAll('.nox-tab').forEach(function(tab) {
    tab.addEventListener('click', function() {
      var target = tab.getAttribute('data-tab');
      var label = tab.getAttribute('data-label') || tab.textContent;
      document.querySelectorAll('.nox-tab').forEach(function(t) { t.classList.remove('is-active'); });
      document.querySelectorAll('.nox-tab-panel').forEach(function(p) { p.classList.remove('is-active'); });
      tab.classList.add('is-active');
      var headerLabel = document.getElementById('nox-active-tab-label');
      if (headerLabel && label) headerLabel.textContent = label.trim();
      var panel = document.querySelector('.nox-tab-panel[data-panel="' + target + '"]');
      if (panel) {
        panel.classList.add('is-active');
        panel.querySelectorAll('.nox-textarea').forEach(autoResizeTextarea);
      }
    });
  });

  // 2. Insertion de variables {{...}} via chips
  document.querySelectorAll('.nox-var-chip').forEach(function(chip) {
    chip.addEventListener('click', function() {
      var selector = chip.getAttribute('data-target');
      var token = chip.getAttribute('data-token');
      var el = document.querySelector(selector);
      if (!el) return;
      var start = el.selectionStart || el.value.length;
      var end = el.selectionEnd || el.value.length;
      el.value = el.value.slice(0, start) + token + el.value.slice(end);
      autoResizeTextarea(el);
      el.focus();
    });
  });

  // 3. Constructeur interactif Multi-Chaînes Trigger -> Action (Material Design + DA Nox Corp)
  function actionHasDuration(actionType) {
    return actionType === 'timeout';
  }
  function actionHasChannel(actionType) {
    return actionType === 'log_channel';
  }
  function actionHasRole(actionType) {
    return actionType === 'add_role';
  }
  function triggerUsesThreshold(triggerType) {
    return triggerType !== 'member_join' &&
      triggerType !== 'member_join_suspect' &&
      triggerType !== 'ticket_opened' &&
      triggerType !== 'voice_join';
  }
  function triggerUsesWindow(triggerType) {
    return triggerType === 'spam_messages' ||
      triggerType === 'spam_repeat_strikes' ||
      triggerType === 'mention_flood' ||
      triggerType === 'link_flood' ||
      triggerType === 'invite_link';
  }

  function removeRuleAndDescendants(ruleId) {
    var toDelete = new Set([ruleId]);
    var changed = true;
    while (changed) {
      changed = false;
      rules.forEach(function(r) {
        if (r.trigger && r.trigger.parentRuleId && toDelete.has(r.trigger.parentRuleId) && !toDelete.has(r.id)) {
          toDelete.add(r.id);
          changed = true;
        }
      });
    }
    rules = rules.filter(function(r) { return !toDelete.has(r.id); });
  }

  var collapsedChains = new Set();
  var collapsedRules = new Set();

  function buildRuleCardElement(rule, isChild, onRootNameChange) {
    var card = document.createElement('div');
    card.className = 'md-rule-card' + (collapsedRules.has(rule.id) ? ' is-collapsed' : '');

    var hasThresh = triggerUsesThreshold(rule.trigger.type);
    var hasWin = triggerUsesWindow(rule.trigger.type);
    var hasDur = actionHasDuration(rule.action.type);
    var hasChan = actionHasChannel(rule.action.type);
    var hasRole = actionHasRole(rule.action.type);

    var channelOpts = '<option value="">Salon par défaut / Logs</option>';
    textChannelsJson.forEach(function(c) {
      var sel = rule.action.targetChannelId === c.id ? 'selected' : '';
      channelOpts += '<option value="' + c.id + '" ' + sel + '>#' + c.name.replace(/</g, '&lt;') + '</option>';
    });
    var roleOpts = '<option value="">Choisir un rôle...</option>';
    rolesJson.forEach(function(r) {
      var sel = rule.action.targetRoleId === r.id ? 'selected' : '';
      roleOpts += '<option value="' + r.id + '" ' + sel + '>@' + r.name.replace(/</g, '&lt;') + '</option>';
    });

    var triggerOptions = isChild
      ? '<option value="spam_repeat_strikes" ' + (rule.trigger.type === 'spam_repeat_strikes' ? 'selected' : '') + '>Si récidive (N fois dans fenêtre)</option>' +
        '<option value="member_join" ' + (rule.trigger.type !== 'spam_repeat_strikes' ? 'selected' : '') + '>Immédiatement après l\\'étape précédente</option>'
      : '<option value="spam_messages" ' + (rule.trigger.type === 'spam_messages' ? 'selected' : '') + '>Message · Rafale de messages</option>' +
        '<option value="mention_flood" ' + (rule.trigger.type === 'mention_flood' ? 'selected' : '') + '>Message · Flood de mentions</option>' +
        '<option value="link_flood" ' + (rule.trigger.type === 'link_flood' ? 'selected' : '') + '>Message · Flood de liens</option>' +
        '<option value="invite_link" ' + (rule.trigger.type === 'invite_link' ? 'selected' : '') + '>Message · Invitation Discord</option>' +
        '<option value="warn_threshold" ' + (rule.trigger.type === 'warn_threshold' ? 'selected' : '') + '>Modération · Seuil d\\'avertissements</option>' +
        '<option value="member_join" ' + (rule.trigger.type === 'member_join' ? 'selected' : '') + '>Membre · Nouveau membre rejoint</option>' +
        '<option value="member_join_suspect" ' + (rule.trigger.type === 'member_join_suspect' ? 'selected' : '') + '>Gatekeeper · Arrivée suspecte</option>' +
        '<option value="ticket_opened" ' + (rule.trigger.type === 'ticket_opened' ? 'selected' : '') + '>Tickets · Ouverture d\\'un ticket</option>' +
        '<option value="voice_join" ' + (rule.trigger.type === 'voice_join' ? 'selected' : '') + '>Vocal · Connexion à un salon vocal</option>';

    card.innerHTML =
      '<div class="md-rule-header" style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;">' +
        '<div style="display:flex;align-items:center;gap:0.55rem;flex:1;min-width:220px;">' +
          '<button type="button" class="md-collapse-btn rule-collapse-btn" title="Plier / Déplier">' +
            '<span class="material-symbols-outlined ms ms-sm">expand_more</span>' +
          '</button>' +
          '<input type="checkbox" class="rule-enabled" ' + (rule.enabled ? 'checked' : '') + ' />' +
          '<label class="md-field" style="flex:1;max-width:320px;">' +
            '<span class="md-field-label">' + (isChild ? 'Nom de la sous-règle' : 'Nom de la règle') + '</span>' +
            '<input type="text" class="md-input rule-name" value="' + rule.name.replace(/"/g, '&quot;') + '" style="font-weight:600;" />' +
          '</label>' +
          '<span class="nox-badge rule-summary-badge">' + rule.action.type + '</span>' +
        '</div>' +
        '<button type="button" class="nox-btn nox-btn-danger rule-remove" style="padding:0.28rem 0.65rem;font-size:0.75rem;">' +
          (isChild ? 'Supprimer la sous-règle' : 'Supprimer la chaîne') +
        '</button>' +
      '</div>' +
      '<div class="md-rule-body">' +
        '<div class="md-rule-stage">' +
          '<div class="md-rule-stage-head"><span class="md-stage-pill is-when">QUAND</span><span>' + (isChild ? 'Condition d\\'enchaînement' : 'Événement déclencheur') + '</span></div>' +
          '<div class="nox-grid-3">' +
            '<label class="md-field">' +
              '<span class="md-field-label">Événement</span>' +
              '<select class="md-select rule-trigger-type">' + triggerOptions + '</select>' +
            '</label>' +
            '<label class="md-field rule-thresh-wrap ' + (hasThresh ? '' : 'is-disabled') + '">' +
              '<span class="md-field-label">Seuil</span>' +
              '<input type="number" min="1" max="100" class="md-input rule-threshold" value="' + (hasThresh ? rule.trigger.threshold : '') + '" placeholder="' + (hasThresh ? '5' : 'Non applicable') + '" ' + (hasThresh ? '' : 'disabled') + ' />' +
            '</label>' +
            '<label class="md-field rule-window-wrap ' + (hasWin ? '' : 'is-disabled') + '">' +
              '<span class="md-field-label">Fenêtre (secondes)</span>' +
              '<input type="number" min="1" max="86400" class="md-input rule-window" value="' + (hasWin ? rule.trigger.windowSeconds : '') + '" placeholder="' + (hasWin ? '10' : 'Non applicable') + '" ' + (hasWin ? '' : 'disabled') + ' />' +
            '</label>' +
          '</div>' +
        '</div>' +
        '<div class="md-rule-stage">' +
          '<div class="md-rule-stage-head"><span class="md-stage-pill is-then">ALORS</span><span>Action appliquée</span></div>' +
          '<div class="nox-grid-3">' +
            '<label class="md-field">' +
              '<span class="md-field-label">Action</span>' +
              '<select class="md-select rule-action-type">' +
                '<option value="delete_warn" ' + (rule.action.type === 'delete_warn' ? 'selected' : '') + '>Supprimer &amp; Avertir</option>' +
                '<option value="timeout" ' + (rule.action.type === 'timeout' ? 'selected' : '') + '>Exclusion temporaire (Timeout)</option>' +
                '<option value="quarantine" ' + (rule.action.type === 'quarantine' ? 'selected' : '') + '>Quarantaine (Rôle)</option>' +
                '<option value="add_role" ' + (rule.action.type === 'add_role' ? 'selected' : '') + '>Attribuer un rôle</option>' +
                '<option value="log_channel" ' + (rule.action.type === 'log_channel' ? 'selected' : '') + '>Envoyer un message / log</option>' +
                '<option value="kick" ' + (rule.action.type === 'kick' ? 'selected' : '') + '>Expulser (Kick)</option>' +
                '<option value="ban" ' + (rule.action.type === 'ban' ? 'selected' : '') + '>Bannir (Ban)</option>' +
              '</select>' +
            '</label>' +
            '<label class="md-field rule-value-wrap ' + (hasDur ? '' : 'is-disabled') + '">' +
              '<span class="md-field-label">Valeur / Durée (secondes)</span>' +
              '<input type="number" min="0" max="2419200" class="md-input rule-action-value" value="' + (hasDur ? (rule.action.value || 300) : '') + '" placeholder="' + (hasDur ? '300' : 'Non applicable') + '" ' + (hasDur ? '' : 'disabled') + ' />' +
            '</label>' +
            '<label class="md-field">' +
              '<span class="md-field-label">Message ({{user}}, {{channel}}, {{duration}})</span>' +
              '<input type="text" class="md-input rule-message" value="' + (rule.action.messageTemplate || '').replace(/"/g, '&quot;') + '" />' +
            '</label>' +
          '</div>' +
          '<div class="nox-grid-2">' +
            '<label class="md-field rule-channel-wrap ' + (hasChan ? '' : 'is-disabled') + '" style="' + (hasChan ? '' : 'display:none;') + '">' +
              '<span class="md-field-label">Salon cible</span>' +
              '<select class="md-select rule-target-channel" ' + (hasChan ? '' : 'disabled') + '>' + channelOpts + '</select>' +
            '</label>' +
            '<label class="md-field rule-role-wrap ' + (hasRole ? '' : 'is-disabled') + '" style="' + (hasRole ? '' : 'display:none;') + '">' +
              '<span class="md-field-label">Rôle à attribuer</span>' +
              '<select class="md-select rule-target-role" ' + (hasRole ? '' : 'disabled') + '>' + roleOpts + '</select>' +
            '</label>' +
          '</div>' +
        '</div>' +
      '</div>';

    var threshWrap = card.querySelector('.rule-thresh-wrap');
    var threshInput = card.querySelector('.rule-threshold');
    var winWrap = card.querySelector('.rule-window-wrap');
    var winInput = card.querySelector('.rule-window');
    var valWrap = card.querySelector('.rule-value-wrap');
    var valInput = card.querySelector('.rule-action-value');
    var chanWrap = card.querySelector('.rule-channel-wrap');
    var chanSelect = card.querySelector('.rule-target-channel');
    var roleWrap = card.querySelector('.rule-role-wrap');
    var roleSelect = card.querySelector('.rule-target-role');
    var summaryBadge = card.querySelector('.rule-summary-badge');

    card.querySelector('.rule-collapse-btn').addEventListener('click', function() {
      var collapsed = card.classList.toggle('is-collapsed');
      if (collapsed) collapsedRules.add(rule.id);
      else collapsedRules.delete(rule.id);
    });
    card.querySelector('.rule-enabled').addEventListener('change', function(e) { rule.enabled = e.target.checked; });
    card.querySelector('.rule-name').addEventListener('input', function(e) {
      rule.name = e.target.value;
      if (typeof onRootNameChange === 'function') {
        onRootNameChange(rule.name);
      }
    });
    card.querySelector('.rule-trigger-type').addEventListener('change', function(e) {
      rule.trigger.type = e.target.value;
      var t = triggerUsesThreshold(rule.trigger.type);
      threshInput.disabled = !t;
      threshWrap.classList.toggle('is-disabled', !t);
      threshInput.value = t ? String(rule.trigger.threshold || 2) : '';
      threshInput.placeholder = t ? '2' : 'Non applicable';

      var w = triggerUsesWindow(rule.trigger.type);
      winInput.disabled = !w;
      winWrap.classList.toggle('is-disabled', !w);
      winInput.value = w ? String(rule.trigger.windowSeconds || 10) : '';
      winInput.placeholder = w ? '10' : 'Non applicable';
    });
    threshInput.addEventListener('input', function(e) { rule.trigger.threshold = Number(e.target.value) || 1; });
    winInput.addEventListener('input', function(e) { rule.trigger.windowSeconds = Number(e.target.value) || 5; });
    card.querySelector('.rule-action-type').addEventListener('change', function(e) {
      rule.action.type = e.target.value;
      if (summaryBadge) summaryBadge.textContent = rule.action.type;
      var d = actionHasDuration(rule.action.type);
      valInput.disabled = !d;
      valWrap.classList.toggle('is-disabled', !d);
      if (!d) {
        rule.action.value = 0;
        valInput.value = '';
        valInput.placeholder = 'Non applicable';
      } else {
        rule.action.value = rule.action.value || 300;
        valInput.value = String(rule.action.value);
        valInput.placeholder = '300';
      }
      var c = actionHasChannel(rule.action.type);
      chanWrap.style.display = c ? '' : 'none';
      chanWrap.classList.toggle('is-disabled', !c);
      chanSelect.disabled = !c;

      var r = actionHasRole(rule.action.type);
      roleWrap.style.display = r ? '' : 'none';
      roleWrap.classList.toggle('is-disabled', !r);
      roleSelect.disabled = !r;
    });
    valInput.addEventListener('input', function(e) { rule.action.value = Number(e.target.value) || 0; });
    card.querySelector('.rule-message').addEventListener('input', function(e) { rule.action.messageTemplate = e.target.value; });
    chanSelect.addEventListener('change', function(e) { rule.action.targetChannelId = e.target.value || undefined; });
    roleSelect.addEventListener('change', function(e) { rule.action.targetRoleId = e.target.value || undefined; });
    card.querySelector('.rule-remove').addEventListener('click', function() {
      removeRuleAndDescendants(rule.id);
      renderRules();
    });
    return card;
  }

  function collectChainSteps(rootId) {
    var ordered = [];
    var currentId = rootId;
    var guard = 0;
    while (guard < 25) {
      guard++;
      var next = rules.find(function(r) { return r.trigger && r.trigger.parentRuleId === currentId; });
      if (!next) break;
      ordered.push(next);
      currentId = next.id;
    }
    return ordered;
  }

  function renderRules() {
    var container = document.getElementById('nox-rules-list');
    if (!container) return;
    container.innerHTML = '';

    var roots = rules.filter(function(r) { return !r.trigger || !r.trigger.parentRuleId; });
    if (roots.length === 0) {
      container.innerHTML = '<div style="font-size:0.84rem;color:var(--nox-text-muted);padding:0.5rem 0;">Aucune chaîne d\\'événements configurée. Cliquez sur « + Nouvelle chaîne (Événement) » pour commencer.</div>';
      return;
    }

    roots.forEach(function(root, cIdx) {
      var group = document.createElement('div');
      group.className = 'md-chain-group' + (collapsedChains.has(root.id) ? ' is-collapsed' : '');

      var header = document.createElement('div');
      header.className = 'md-chain-header';
      header.innerHTML =
        '<div style="display:flex;align-items:center;gap:0.5rem;min-width:0;">' +
          '<button type="button" class="md-collapse-btn chain-collapse-btn" title="Plier / Déplier la chaîne">' +
            '<span class="material-symbols-outlined ms ms-sm">expand_more</span>' +
          '</button>' +
          '<span class="nox-badge nox-badge-amber">CHAÎNE #' + (cIdx + 1) + '</span>' +
          '<strong class="md-chain-title" style="font-size:0.9rem;">' + (root.name || 'Sans nom').replace(/</g, '&lt;') + '</strong>' +
        '</div>' +
        '<button type="button" class="nox-btn nox-btn-sage chain-add-step" style="padding:0.28rem 0.65rem;font-size:0.75rem;">+ Ajouter une sous-règle</button>';
      group.appendChild(header);

      var titleEl = header.querySelector('.md-chain-title');
      header.querySelector('.chain-collapse-btn').addEventListener('click', function() {
        var collapsed = group.classList.toggle('is-collapsed');
        if (collapsed) collapsedChains.add(root.id);
        else collapsedChains.delete(root.id);
      });

      var bodyWrap = document.createElement('div');
      bodyWrap.className = 'md-chain-body';
      bodyWrap.appendChild(buildRuleCardElement(root, false, function(nextName) {
        if (titleEl) titleEl.textContent = nextName.trim() || 'Sans nom';
      }));

      var children = collectChainSteps(root.id);
      if (children.length > 0) {
        var childWrap = document.createElement('div');
        childWrap.className = 'md-chain-children';
        children.forEach(function(child, sIdx) {
          var conn = document.createElement('div');
          conn.className = 'md-chain-step-connector';
          conn.textContent = 'Étape ' + (sIdx + 2) + ' (sous-règle)';
          childWrap.appendChild(conn);
          childWrap.appendChild(buildRuleCardElement(child, true));
        });
        bodyWrap.appendChild(childWrap);
      }
      group.appendChild(bodyWrap);

      var lastId = children.length > 0 ? children[children.length - 1].id : root.id;
      header.querySelector('.chain-add-step').addEventListener('click', function() {
        collapsedChains.delete(root.id);
        rules.push({
          id: 'step_' + (rules.length + 1) + '_' + Date.now().toString(36).slice(-4),
          name: 'Étape ' + (children.length + 2) + ' — ' + root.name,
          enabled: true,
          trigger: {
            type: 'spam_repeat_strikes',
            threshold: 2,
            windowSeconds: 600,
            parentRuleId: lastId
          },
          action: {
            type: 'timeout',
            value: 600,
            messageTemplate: '{{user}} sanctionné ({{duration}}) suite à {{rule}}.'
          }
        });
        renderRules();
      });

      container.appendChild(group);
    });
  }

  renderRules();

  var addRuleBtn = document.getElementById('nox-add-rule-btn');
  if (addRuleBtn) {
    addRuleBtn.addEventListener('click', function() {
      rules.push({
        id: 'chain_' + (rules.length + 1) + '_' + Date.now().toString(36).slice(-4),
        name: 'Nouvelle chaîne #' + (rules.filter(function(r) { return !r.trigger || !r.trigger.parentRuleId; }).length + 1),
        enabled: true,
        trigger: {
          type: 'member_join',
          threshold: 1,
          windowSeconds: 10
        },
        action: {
          type: 'log_channel',
          value: 0,
          messageTemplate: 'Bienvenue {{user}} sur le serveur !'
        }
      });
      renderRules();
    });
  }

  // 4. Sauvegarde AJAX JSON + Toast éphémère
  async function saveDashboard() {
    var form = document.getElementById('nox-guild-form');
    if (!form) return;
    var fd = new FormData(form);
    var disabledRules = [];
    form.querySelectorAll('input[name="disabled_link_rules"]:checked').forEach(function(cb) {
      disabledRules.push(cb.value);
    });

    var payload = {
      csrfToken: String(fd.get('csrf_token') || ''),
      locale: String(fd.get('locale') || 'fr'),
      staffRoleId: String(fd.get('staff_role_id') || ''),
      modLogChannelId: String(fd.get('mod_log_channel_id') || ''),
      verificationChannelId: String(fd.get('verification_channel_id') || ''),
      minAccountAgeDays: Number(fd.get('min_account_age_days') || 7),
      raidThresholdCount: Number(fd.get('raid_threshold_count') || 10),
      quarantineRoleId: String(fd.get('quarantine_role_id') || ''),
      verifiedRoleId: String(fd.get('verified_role_id') || ''),
      requireAvatar: fd.get('require_avatar') === '1',
      raidModeActive: fd.get('raid_mode_active') === '1',
      welcomeMessageTemplate: String(fd.get('welcome_message_template') || ''),
      antiSpamEnabled: fd.get('anti_spam_enabled') === '1',
      automationRules: rules,
      ticketLogChannelId: String(fd.get('ticket_log_channel_id') || ''),
      maxOpenTicketsPerUser: Number(fd.get('max_open_tickets_per_user') || 2),
      ticketsLocked: fd.get('tickets_locked') === '1',
      ticketWelcomeTemplate: String(fd.get('ticket_welcome_template') || ''),
      linkFixerEnabled: fd.get('link_fixer_enabled') === '1',
      disabledLinkRules: disabledRules,
      dynamicVoiceEnabled: fd.get('dynamic_voice_enabled') === '1',
      dynamicVoiceLobbyChannelId: String(fd.get('dynamic_voice_lobby_channel_id') || ''),
      dynamicVoiceCategoryId: String(fd.get('dynamic_voice_category_id') || ''),
      dynamicVoiceNameTemplate: String(fd.get('dynamic_voice_name_template') || ''),
      distributedPollsEnabled: fd.get('distributed_polls_enabled') === '1',
      distributedPollsChannelId: String(fd.get('distributed_polls_channel_id') || '')
    };

    var res = await fetch('/api/dashboard/guilds/' + encodeURIComponent(guildId) + '/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      window.noxToast('Paramètres enregistrés et synchronisés avec le bot.');
    } else {
      window.noxToast('Erreur lors de l\\'enregistrement.', 'error');
    }
  }

  var pollsToggle = document.getElementById('nox-polls-toggle');
  var pollsBox = document.getElementById('nox-polls-settings-box');
  if (pollsToggle && pollsBox) {
    pollsToggle.addEventListener('change', function() {
      var enabled = pollsToggle.checked;
      pollsBox.classList.toggle('nox-section-disabled', !enabled);
      pollsBox.querySelectorAll('select, input').forEach(function(el) {
        el.disabled = !enabled;
      });
    });
  }

  var voiceToggle = document.getElementById('nox-voice-toggle');
  var voiceBox = document.getElementById('nox-voice-settings-box');
  if (voiceToggle && voiceBox) {
    voiceToggle.addEventListener('change', function() {
      var enabled = voiceToggle.checked;
      voiceBox.classList.toggle('nox-section-disabled', !enabled);
      voiceBox.querySelectorAll('select, input').forEach(function(el) {
        el.disabled = !enabled;
      });
    });
  }

  var saveBtn = document.getElementById('nox-save-top-btn');
  if (saveBtn) saveBtn.addEventListener('click', saveDashboard);

  // 5. Filtrage temps réel de l'annuaire des membres (Onglet Vue du serveur)
  var memberSearch = document.getElementById('nox-member-search');
  var activeMemberFilter = 'all';
  function applyMemberFilters() {
    var q = memberSearch ? memberSearch.value.trim().toLowerCase() : '';
    document.querySelectorAll('#nox-member-list .nox-member-row').forEach(function(row) {
      var hay = row.getAttribute('data-search') || '';
      var st = row.getAttribute('data-status') || 'offline';
      var isBot = row.getAttribute('data-bot') === '1';
      var matchQuery = !q || hay.indexOf(q) !== -1;
      var matchFilter =
        activeMemberFilter === 'all' ||
        (activeMemberFilter === 'online' && st === 'online') ||
        (activeMemberFilter === 'offline' && st === 'offline') ||
        (activeMemberFilter === 'bot' && isBot);
      row.style.display = (matchQuery && matchFilter) ? '' : 'none';
    });
  }
  if (memberSearch) {
    memberSearch.addEventListener('input', applyMemberFilters);
  }
  document.querySelectorAll('.nox-member-filter').forEach(function(btn) {
    btn.addEventListener('click', function() {
      document.querySelectorAll('.nox-member-filter').forEach(function(b) {
        b.classList.remove('is-active');
      });
      btn.classList.add('is-active');
      activeMemberFilter = btn.getAttribute('data-filter') || 'all';
      applyMemberFilters();
    });
  });

  // 6. Gestion interactive des Tickets (Filtres, Claim/Fermer/Rouvrir, Reset compteur)
  var csrfEl = document.querySelector('input[name="csrf_token"]');
  var csrfTokenVal = csrfEl ? csrfEl.value : '';

  document.querySelectorAll('.nox-ticket-filter').forEach(function(btn) {
    btn.addEventListener('click', function() {
      document.querySelectorAll('.nox-ticket-filter').forEach(function(b) {
        b.classList.remove('is-active');
      });
      btn.classList.add('is-active');
      var f = btn.getAttribute('data-filter') || 'all';
      document.querySelectorAll('#nox-tickets-list .nox-ticket-row').forEach(function(row) {
        var st = row.getAttribute('data-ticket-status') || 'open';
        row.style.display = (f === 'all' || f === st) ? '' : 'none';
      });
    });
  });

  var resetTicketsBtn = document.getElementById('nox-reset-tickets-btn');
  if (resetTicketsBtn) {
    resetTicketsBtn.addEventListener('click', async function() {
      var res = await fetch('/api/dashboard/guilds/' + encodeURIComponent(guildId) + '/tickets/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csrfToken: csrfTokenVal })
      });
      var json = await res.json().catch(function() { return {}; });
      if (res.ok) {
        var badge = document.getElementById('nox-next-ticket-badge');
        if (badge) badge.textContent = 'Prochain : #1';
        var listBox = document.getElementById('nox-tickets-list');
        if (listBox) {
          listBox.innerHTML = '<div style="font-size:0.84rem;color:var(--nox-text-muted);padding:0.75rem 0;">Aucun ticket enregistré sur ce serveur.</div>';
        }
        window.noxToast('Tickets archivés supprimés (Discord & Dashboard) et compteur remis à #1.');
      } else {
        window.noxToast(json.error || 'Impossible de réinitialiser le compteur.', 'error');
      }
    });
  }

  // 7. Assistant Première Installation (Hiérarchie + Permissions Salons)
  async function runServerSetup() {
    var res = await fetch('/api/dashboard/guilds/' + encodeURIComponent(guildId) + '/setup-server', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csrfToken: csrfTokenVal })
    });
    var json = await res.json().catch(function() { return {}; });
    if (res.ok) {
      var banner = document.getElementById('nox-initial-setup-banner');
      if (banner) banner.style.display = 'none';
      window.noxToast(json.message || 'Configuration des rôles et salons appliquée.');
    } else {
      window.noxToast(json.error || 'Erreur lors de la configuration des permissions.', 'error');
    }
  }
  var setupBtn = document.getElementById('nox-run-setup-btn');
  if (setupBtn) setupBtn.addEventListener('click', runServerSetup);
  var reapplySetupBtn = document.getElementById('nox-reapply-setup-btn');
  if (reapplySetupBtn) reapplySetupBtn.addEventListener('click', runServerSetup);

  // 8. Constructeur d'Embeds + Aperçu temps réel
  var embFields = [];
  function renderEmbedPreview() {
    var contentVal = (document.getElementById('nox-emb-content') || {}).value || '';
    var titleVal = (document.getElementById('nox-emb-title') || {}).value || '';
    var descVal = (document.getElementById('nox-emb-desc') || {}).value || '';
    var colorVal = (document.getElementById('nox-emb-color') || {}).value || '#EAB308';
    var authorVal = (document.getElementById('nox-emb-author') || {}).value || '';
    var imageVal = (document.getElementById('nox-emb-image') || {}).value || '';
    var thumbVal = (document.getElementById('nox-emb-thumb') || {}).value || '';
    var footerVal = (document.getElementById('nox-emb-footer') || {}).value || '';
    var showTs = Boolean((document.getElementById('nox-emb-timestamp') || {}).checked);

    var prevContent = document.getElementById('nox-emb-prev-content');
    if (prevContent) {
      prevContent.textContent = contentVal;
      prevContent.style.display = contentVal.trim() ? 'block' : 'none';
    }
    var prevCard = document.getElementById('nox-emb-prev-card');
    if (prevCard) prevCard.style.borderLeftColor = colorVal;

    var prevAuthor = document.getElementById('nox-emb-prev-author');
    if (prevAuthor) {
      prevAuthor.textContent = authorVal;
      prevAuthor.style.display = authorVal.trim() ? 'block' : 'none';
    }
    var prevTitle = document.getElementById('nox-emb-prev-title');
    if (prevTitle) {
      prevTitle.textContent = titleVal.trim() || 'Titre de l\\'embed';
    }
    var prevDesc = document.getElementById('nox-emb-prev-desc');
    if (prevDesc) {
      prevDesc.textContent = descVal.trim() || 'Aperçu de votre description...';
    }
    var prevThumb = document.getElementById('nox-emb-prev-thumb');
    if (prevThumb) {
      if (thumbVal.trim()) {
        prevThumb.src = thumbVal.trim();
        prevThumb.style.display = 'block';
      } else {
        prevThumb.style.display = 'none';
      }
    }
    var prevImg = document.getElementById('nox-emb-prev-image');
    if (prevImg) {
      if (imageVal.trim()) {
        prevImg.src = imageVal.trim();
        prevImg.style.display = 'block';
      } else {
        prevImg.style.display = 'none';
      }
    }
    var prevFooter = document.getElementById('nox-emb-prev-footer');
    if (prevFooter) {
      var parts = [];
      if (footerVal.trim()) parts.push(footerVal.trim());
      if (showTs) parts.push('Aujourd\\'hui');
      prevFooter.textContent = parts.join(' · ');
      prevFooter.style.display = parts.length > 0 ? 'block' : 'none';
    }
    var prevFieldsBox = document.getElementById('nox-emb-prev-fields');
    if (prevFieldsBox) {
      prevFieldsBox.innerHTML = '';
      embFields.forEach(function(f) {
        if (!f.name.trim() && !f.value.trim()) return;
        var item = document.createElement('div');
        item.className = 'nox-discord-embed-field' + (f.inline ? '' : ' is-full');
        var n = document.createElement('div');
        n.style.cssText = 'font-size:0.76rem;font-weight:700;color:#ffffff;';
        n.textContent = f.name || 'Champ';
        var v = document.createElement('div');
        v.style.cssText = 'font-size:0.78rem;color:#dbdee1;white-space:pre-wrap;';
        v.textContent = f.value || '...';
        item.appendChild(n);
        item.appendChild(v);
        prevFieldsBox.appendChild(item);
      });
    }
  }

  function renderEmbedFieldsEditor() {
    var box = document.getElementById('nox-emb-fields-list');
    if (!box) return;
    box.innerHTML = '';
    embFields.forEach(function(f, idx) {
      var row = document.createElement('div');
      row.style.cssText = 'display:grid;grid-template-columns:1fr 1.4fr auto auto;gap:0.45rem;align-items:center;';
      row.innerHTML =
        '<input type="text" class="md-input emb-f-name" placeholder="Nom" value="' + f.name.replace(/"/g, '&quot;') + '" />' +
        '<input type="text" class="md-input emb-f-val" placeholder="Valeur" value="' + f.value.replace(/"/g, '&quot;') + '" />' +
        '<label style="display:flex;align-items:center;gap:0.3rem;font-size:0.76rem;"><input type="checkbox" class="emb-f-inline" ' + (f.inline ? 'checked' : '') + ' /> Inline</label>' +
        '<button type="button" class="nox-btn nox-btn-danger emb-f-del" style="padding:0.25rem 0.5rem;font-size:0.74rem;">✕</button>';
      row.querySelector('.emb-f-name').addEventListener('input', function(e) { f.name = e.target.value; renderEmbedPreview(); });
      row.querySelector('.emb-f-val').addEventListener('input', function(e) { f.value = e.target.value; renderEmbedPreview(); });
      row.querySelector('.emb-f-inline').addEventListener('change', function(e) { f.inline = e.target.checked; renderEmbedPreview(); });
      row.querySelector('.emb-f-del').addEventListener('click', function() {
        embFields.splice(idx, 1);
        renderEmbedFieldsEditor();
        renderEmbedPreview();
      });
      box.appendChild(row);
    });
  }

  ['nox-emb-content', 'nox-emb-title', 'nox-emb-desc', 'nox-emb-color', 'nox-emb-author', 'nox-emb-url', 'nox-emb-image', 'nox-emb-thumb', 'nox-emb-footer', 'nox-emb-timestamp']
    .forEach(function(id) {
      var el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', renderEmbedPreview);
        el.addEventListener('change', renderEmbedPreview);
      }
    });
  var addEmbFieldBtn = document.getElementById('nox-emb-add-field');
  if (addEmbFieldBtn) {
    addEmbFieldBtn.addEventListener('click', function() {
      if (embFields.length >= 10) return;
      embFields.push({ name: '', value: '', inline: true });
      renderEmbedFieldsEditor();
      renderEmbedPreview();
    });
  }
  renderEmbedPreview();

  var sendEmbBtn = document.getElementById('nox-embed-send-btn');
  if (sendEmbBtn) {
    sendEmbBtn.addEventListener('click', async function() {
      var channelSel = document.querySelector('select[name="embed_target_channel_id"]');
      var channelId = channelSel ? channelSel.value : '';
      if (!channelId) {
        window.noxToast('Sélectionnez un salon de destination.', 'error');
        return;
      }
      var res = await fetch('/api/dashboard/guilds/' + encodeURIComponent(guildId) + '/embeds/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          csrfToken: csrfTokenVal,
          channelId: channelId,
          content: (document.getElementById('nox-emb-content') || {}).value || '',
          embed: {
            title: (document.getElementById('nox-emb-title') || {}).value || '',
            description: (document.getElementById('nox-emb-desc') || {}).value || '',
            color: (document.getElementById('nox-emb-color') || {}).value || '#EAB308',
            authorName: (document.getElementById('nox-emb-author') || {}).value || '',
            url: (document.getElementById('nox-emb-url') || {}).value || '',
            imageUrl: (document.getElementById('nox-emb-image') || {}).value || '',
            thumbnailUrl: (document.getElementById('nox-emb-thumb') || {}).value || '',
            footerText: (document.getElementById('nox-emb-footer') || {}).value || '',
            timestamp: Boolean((document.getElementById('nox-emb-timestamp') || {}).checked),
            fields: embFields
          }
        })
      });
      var json = await res.json().catch(function() { return {}; });
      if (res.ok) {
        window.noxToast('Embed publié dans le salon sélectionné !');
      } else {
        window.noxToast(json.error || 'Erreur lors de la publication de l\\'embed.', 'error');
      }
    });
  }

  // 9. Filtres & Révocation Historique de Modération
  var modSearch = document.getElementById('nox-mod-search');
  var activeModFilter = 'all';
  function applyModFilters() {
    var q = modSearch ? modSearch.value.trim().toLowerCase() : '';
    document.querySelectorAll('#nox-mod-list .nox-mod-row').forEach(function(row) {
      var act = row.getAttribute('data-mod-action') || '';
      var hay = row.getAttribute('data-search') || '';
      var ok = (activeModFilter === 'all' || act === activeModFilter) && (!q || hay.indexOf(q) !== -1);
      row.style.display = ok ? '' : 'none';
    });
  }
  if (modSearch) modSearch.addEventListener('input', applyModFilters);
  document.querySelectorAll('.nox-mod-filter').forEach(function(btn) {
    btn.addEventListener('click', function() {
      document.querySelectorAll('.nox-mod-filter').forEach(function(b) { b.classList.remove('is-active'); });
      btn.classList.add('is-active');
      activeModFilter = btn.getAttribute('data-filter') || 'all';
      applyModFilters();
    });
  });
  function bindModRevokeButtons() {
    document.querySelectorAll('.nox-mod-revoke').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        var caseId = btn.getAttribute('data-case-id');
        if (!caseId) return;
        var res = await fetch('/api/dashboard/guilds/' + encodeURIComponent(guildId) + '/moderation/' + encodeURIComponent(caseId) + '/revoke', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ csrfToken: csrfTokenVal })
        });
        if (res.ok) {
          window.noxToast('Avertissement révoqué.');
          hydrateIsland('moderation', true);
        } else {
          window.noxToast('Impossible de révoquer ce cas.', 'error');
        }
      });
    });
  }
  bindModRevokeButtons();

  function bindTicketActions() {
    document.querySelectorAll('.nox-ticket-act').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        var threadId = btn.getAttribute('data-thread');
        var action = btn.getAttribute('data-action');
        if (!threadId || !action) return;
        var res = await fetch('/api/dashboard/guilds/' + encodeURIComponent(guildId) + '/tickets/' + encodeURIComponent(threadId) + '/' + action, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ csrfToken: csrfTokenVal })
        });
        if (res.ok) {
          window.noxToast('Ticket mis à jour.');
          hydrateIsland('tickets', true);
        } else {
          window.noxToast('Action impossible sur ce ticket.', 'error');
        }
      });
    });
  }
  bindTicketActions();

  // 10. Island Hydration & Live Sync SSE (ETag 304 + rafraîchissement paresseux par onglet)
  var activeTabName = 'overview';
  var staleIslands = new Set();
  var etagByIsland = {};

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function hydrateOverviewIsland(data) {
    var kTot = document.getElementById('nox-kpi-total');
    var kOn = document.getElementById('nox-kpi-online');
    var kOff = document.getElementById('nox-kpi-offline');
    if (kTot && data.totalMembers !== undefined) kTot.textContent = String(data.totalMembers);
    if (kOn && data.onlineCount !== undefined) kOn.textContent = String(data.onlineCount);
    if (kOff && data.offlineCount !== undefined) kOff.textContent = String(data.offlineCount);

    var presences = data.presences || {};
    document.querySelectorAll('#nox-member-list .nox-member-row').forEach(function(row) {
      var mid = row.getAttribute('data-member-id');
      if (!mid || !presences[mid]) return;
      var st = presences[mid];
      row.setAttribute('data-status', st === 'offline' ? 'offline' : 'online');
      var dot = row.querySelector('.nox-status-dot');
      if (dot) {
        dot.className = 'nox-status-dot is-' + st;
      }
    });
    applyMemberFilters();
  }

  function hydrateTicketsIsland(data) {
    var listBox = document.getElementById('nox-tickets-list');
    var titleEl = document.getElementById('nox-tickets-title');
    var openCountEl = document.getElementById('nox-open-tickets-count');
    var nextBadge = document.getElementById('nox-next-ticket-badge');
    var tickets = Array.isArray(data.tickets) ? data.tickets : [];

    if (titleEl) titleEl.textContent = 'Tickets du serveur (' + tickets.length + ')';
    if (openCountEl && data.openCount !== undefined) openCountEl.textContent = String(data.openCount);
    if (nextBadge && data.nextTicketNumber !== undefined) nextBadge.textContent = 'Prochain : #' + data.nextTicketNumber;
    if (!listBox) return;

    if (tickets.length === 0) {
      listBox.innerHTML = '<div style="font-size:0.84rem;color:var(--nox-text-muted);padding:0.75rem 0;">Aucun ticket enregistré sur ce serveur.</div>';
      return;
    }

    listBox.innerHTML = tickets.map(function(t) {
      var badgeClass = t.status === 'closed' ? 'nox-badge-red' : (t.status === 'claimed' ? 'nox-badge-sage' : 'nox-badge-orange');
      var statusTxt = t.status === 'closed'
        ? ('Fermé par ' + escHtml(t.closedByName || t.closedBy || 'Staff'))
        : (t.status === 'claimed'
          ? ('Pris en charge · ' + escHtml(t.claimedByName || t.claimedBy || 'Modérateur'))
          : 'Ouvert — En attente');
      var attBadge = t.attachmentCount > 0
        ? '<span class="nox-badge"><span class="material-symbols-outlined ms ms-sm">attach_file</span> ' + t.attachmentCount + ' pièce' + (t.attachmentCount > 1 ? 's' : '') + ' jointe' + (t.attachmentCount > 1 ? 's' : '') + '</span>'
        : '';
      var btns = t.status !== 'closed'
        ? ((t.status === 'open'
            ? '<button type="button" class="nox-btn nox-ticket-act" data-action="claim" data-thread="' + escHtml(t.threadId) + '" style="padding:0.25rem 0.55rem;font-size:0.74rem;">Claim</button>'
            : '') +
          '<button type="button" class="nox-btn nox-btn-danger nox-ticket-act" data-action="close" data-thread="' + escHtml(t.threadId) + '" style="padding:0.25rem 0.55rem;font-size:0.74rem;">Fermer</button>')
        : '<button type="button" class="nox-btn nox-btn-sage nox-ticket-act" data-action="reopen" data-thread="' + escHtml(t.threadId) + '" style="padding:0.25rem 0.55rem;font-size:0.74rem;">Rouvrir</button>';

      return '<div class="nox-ticket-row" data-thread-id="' + escHtml(t.threadId) + '" data-ticket-status="' + (t.status === 'closed' ? 'closed' : 'open') + '">' +
        '<div style="min-width:0;flex:1;">' +
          '<div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">' +
            '<span class="nox-mono" style="font-size:0.75rem;font-weight:700;">#' + t.ticketNumber + '</span>' +
            '<strong style="font-size:0.85rem;">' + escHtml(t.subject) + '</strong>' +
            '<span class="nox-badge ' + badgeClass + ' nox-ticket-status-badge">' + statusTxt + '</span>' +
            '<span class="nox-badge">' + escHtml(t.category) + '</span>' +
            attBadge +
          '</div>' +
          '<div class="nox-mono" style="font-size:0.72rem;color:var(--nox-text-muted);margin-top:0.2rem;">' +
            'Auteur : ' + escHtml(t.authorName || t.authorId) + ' · Fil : ' + escHtml(t.threadName ? '#' + t.threadName : t.threadId) +
          '</div>' +
        '</div>' +
        '<div style="display:flex;gap:0.35rem;flex-wrap:wrap;">' + btns + '</div>' +
      '</div>';
    }).join('');

    bindTicketActions();
  }

  function hydrateModerationIsland(data) {
    var listBox = document.getElementById('nox-mod-list');
    var titleEl = document.getElementById('nox-mod-title');
    var cases = Array.isArray(data.cases) ? data.cases : [];
    if (titleEl) titleEl.textContent = 'Historique de Modération (' + cases.length + ')';
    if (!listBox) return;

    if (cases.length === 0) {
      listBox.innerHTML = '<div style="font-size:0.84rem;color:var(--nox-text-muted);padding:0.75rem 0;">Aucune sanction enregistrée sur ce serveur.</div>';
      return;
    }

    listBox.innerHTML = cases.map(function(c) {
      var badge = c.action === 'ban' ? 'nox-badge-red' : (c.action === 'kick' ? 'nox-badge-orange' : (c.action === 'timeout' ? 'nox-badge-amber' : 'nox-badge-sage'));
      var revoked = (!c.active && c.action === 'warn') ? '<span class="nox-badge">Révoqué</span>' : '';
      var revokeBtn = (c.action === 'warn' && c.active)
        ? '<button type="button" class="nox-btn nox-mod-revoke" data-case-id="' + c.id + '" style="padding:0.25rem 0.55rem;font-size:0.74rem;">Révoquer</button>'
        : '';
      var hay = (c.targetUsername + ' ' + c.moderatorUsername + ' ' + c.reason).toLowerCase();
      return '<div class="nox-ticket-row nox-mod-row" data-mod-action="' + escHtml(c.action) + '" data-search="' + escHtml(hay) + '">' +
        '<div style="min-width:0;flex:1;">' +
          '<div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">' +
            '<span class="nox-mono" style="font-size:0.75rem;font-weight:700;">#' + c.caseNumber + '</span>' +
            '<span class="nox-badge ' + badge + '">' + escHtml(c.action).toUpperCase() + '</span>' +
            '<strong style="font-size:0.85rem;">' + escHtml(c.targetUsername) + '</strong>' +
            revoked +
          '</div>' +
          '<div style="font-size:0.8rem;color:var(--nox-text-secondary);margin-top:0.2rem;">' + escHtml(c.reason) + '</div>' +
          '<div class="nox-mono" style="font-size:0.71rem;color:var(--nox-text-muted);margin-top:0.15rem;">' +
            'Par : ' + escHtml(c.moderatorUsername) + ' · ' + escHtml((c.createdAtIso || '').slice(0, 16).replace('T', ' ')) +
          '</div>' +
        '</div>' +
        revokeBtn +
      '</div>';
    }).join('');

    applyModFilters();
    bindModRevokeButtons();
  }

  async function hydrateIsland(scope, force) {
    if (scope !== 'overview' && scope !== 'tickets' && scope !== 'moderation') return;
    staleIslands.delete(scope);
    var headers = {};
    if (!force && etagByIsland[scope]) {
      headers['If-None-Match'] = etagByIsland[scope];
    }
    try {
      var res = await fetch('/api/dashboard/guilds/' + encodeURIComponent(guildId) + '/islands/' + scope, { headers: headers });
      if (res.status === 304 || !res.ok) return;
      var newEtag = res.headers.get('ETag');
      if (newEtag) etagByIsland[scope] = newEtag;
      var data = await res.json();
      if (scope === 'overview') hydrateOverviewIsland(data);
      else if (scope === 'tickets') hydrateTicketsIsland(data);
      else if (scope === 'moderation') hydrateModerationIsland(data);
    } catch {
      // Silencieux en cas de micro-coupure réseau
    }
  }

  document.querySelectorAll('.nox-tab').forEach(function(tab) {
    tab.addEventListener('click', function() {
      activeTabName = tab.getAttribute('data-tab') || 'overview';
      if (staleIslands.has(activeTabName)) {
        hydrateIsland(activeTabName, false);
      }
    });
  });

  document.addEventListener('visibilitychange', function() {
    if (!document.hidden && staleIslands.has(activeTabName)) {
      hydrateIsland(activeTabName, false);
    }
  });

  if (typeof EventSource !== 'undefined') {
    var livePill = document.getElementById('nox-live-pill');
    var es = new EventSource('/api/dashboard/guilds/' + encodeURIComponent(guildId) + '/events');
    es.addEventListener('open', function() {
      if (livePill) {
        livePill.className = 'nox-badge nox-badge-sage';
        livePill.textContent = '● Live';
      }
    });
    es.addEventListener('error', function() {
      if (livePill) {
        livePill.className = 'nox-badge nox-badge-amber';
        livePill.textContent = '○ Reconnexion...';
      }
    });
    es.addEventListener('sync', function(ev) {
      try {
        var payload = JSON.parse(ev.data || '{}');
        var scope = payload.scope;
        if (scope === 'overview' || scope === 'tickets' || scope === 'moderation') {
          if (!document.hidden && activeTabName === scope) {
            hydrateIsland(scope, false);
          } else {
            staleIslands.add(scope);
          }
        }
      } catch {
        // Ignore malformed frame
      }
    });
  }

  ${params.saved ? "window.noxToast('Paramètres enregistrés avec succès.');" : ""}
})();
`,
        }}
      />
    </NoxShell>,
  );
}
