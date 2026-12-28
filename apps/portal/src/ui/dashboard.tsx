import {
  AVAILABLE_TEMPLATE_VARIABLES,
  type DashboardGuildSummary,
  type DashboardSession,
  type DistributedPollWithResults,
  type GuildConfig,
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
                ➕ Inviter le bot sur mon serveur
              </a>
            )}
            <a
              href={params.session ? "/dashboard" : "/auth/discord/login"}
              class="nox-btn"
            >
              {params.session ? "Gérer mes serveurs →" : "Ouvrir la Console Discord"}
            </a>
            <a href="/polls" class="nox-btn nox-btn-sage">
              📊 Sondages publics
            </a>
            <a href="/linked-roles" class="nox-btn">
              🔗 Rôles Liés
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
                          ➕ Inviter en 1 clic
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
    ch.type === 4 ? `📁 ${ch.name}` : ch.type === 2 ? `🔊 ${ch.name}` : `#${ch.name}`;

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
          <optgroup key={catName} label={`📁 ${catName}`}>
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
  saved?: boolean;
}): Response {
  const { session, guild, config, channels, roles, overview } = params;
  const members = params.members ?? [];
  const tickets = params.tickets ?? [];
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
    if (type === 2 || type === 13) return "🔊";
    if (type === 5) return "📣";
    if (type === 15) return "💬";
    return "#";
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
                <span>🧭</span>
                <span>Vue du serveur</span>
              </button>
            </div>

            <div class="nox-sidebar-group" role="tablist">
              <div class="nox-sidebar-label">Configuration</div>
              <button type="button" class="nox-tab" data-tab="general" data-label="Général">
                <span>⚙️</span>
                <span>Général</span>
              </button>
              <button
                type="button"
                class="nox-tab"
                data-tab="rules"
                data-label="Règles & Anti-Spam"
              >
                <span>🛡️</span>
                <span>Règles &amp; Anti-Spam</span>
              </button>
              <button
                type="button"
                class="nox-tab"
                data-tab="raid"
                data-label="Anti-Raid & OAuth"
              >
                <span>🔐</span>
                <span>Anti-Raid &amp; OAuth</span>
              </button>
              <button type="button" class="nox-tab" data-tab="tickets" data-label="Tickets">
                <span>🎫</span>
                <span>Tickets</span>
              </button>
              <button type="button" class="nox-tab" data-tab="voice" data-label="Salons Vocaux">
                <span>🔊</span>
                <span>Salons Vocaux</span>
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

            <button
              type="button"
              id="nox-save-top-btn"
              class="nox-btn nox-btn-primary"
              style="padding:0.45rem 0.95rem;font-size:0.82rem;"
            >
              Enregistrer les paramètres
            </button>
          </div>

          <div class="nox-tab-viewport">
            <form id="nox-guild-form" data-guild-id={guild.id}>
              <input type="hidden" name="csrf_token" value={session.csrfToken} />

              {/* ONGLET 0 : VUE DU SERVEUR (Catégories, Canaux, Membres, Statuts, Rôles) */}
              <section class="nox-tab-panel is-active" data-panel="overview">
                <div style="display:flex;flex-direction:column;gap:1.15rem;">
                  <div class="nox-grid-4">
                    <div class="nox-kpi-card">
                      <span class="nox-kpi-label">Membres totaux</span>
                      <span class="nox-kpi-value">{totalMembersCount}</span>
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
                        {onlineCount}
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
                        {offlineCount}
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
                                        <span>
                                          <span style="margin-right:0.4rem;color:var(--nox-text-muted);">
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
                                      <span>📁 {cat.name}</span>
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
                                          <span>
                                            <span style="margin-right:0.4rem;color:var(--nox-text-muted);">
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

                    <div style="padding-top:0.75rem;border-top:1px solid var(--nox-border);">
                      <label style="display:flex;align-items:center;gap:0.55rem;font-size:0.875rem;font-weight:600;cursor:pointer;">
                        <input
                          type="checkbox"
                          name="link_fixer_enabled"
                          value="1"
                          checked={config.linkFixerEnabled}
                        />
                        Activer la réécriture automatique des liens sociaux (X, Instagram, Threads,
                        Facebook, TikTok, Reddit, Bluesky)
                      </label>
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

              {/* ONGLET 2 : RÈGLES CHAÎNABLES & ANTI-SPAM */}
              <section class="nox-tab-panel" data-panel="rules">
                <div class="nox-card" style="display:flex;flex-direction:column;gap:1.25rem;">
                  <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;">
                    <div>
                      <h2 style="margin:0;font-size:1.1rem;">
                        Moteur Trigger → Action &amp; Value
                      </h2>
                      <p style="margin:0.25rem 0 0;font-size:0.85rem;color:var(--nox-text-secondary);">
                        Chaînez vos règles de modération automatique (Niveau 1 → Escalade Niveau
                        2...).
                      </p>
                    </div>
                    <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.875rem;font-weight:600;">
                      <input
                        type="checkbox"
                        name="anti_spam_enabled"
                        value="1"
                        checked={config.antiSpamEnabled}
                      />
                      Activer l'Anti-Spam
                    </label>
                  </div>

                  <div id="nox-rules-list" style="display:flex;flex-direction:column;gap:1rem;">
                  </div>

                  <div>
                    <button type="button" id="nox-add-rule-btn" class="nox-btn nox-btn-sage">
                      + Ajouter une règle chaînée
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
                      🔒 Verrouiller l'ouverture de nouveaux tickets sur le serveur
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
                      <h2 style="margin:0;font-size:1rem;">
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
                            ? "nox-badge-amber"
                            : "nox-badge-sage";
                          const statusTxt = t.status === "closed"
                            ? "Fermé"
                            : t.status === "claimed"
                            ? "Pris en charge"
                            : "Ouvert";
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
                                </div>
                                <div
                                  class="nox-mono"
                                  style="font-size:0.72rem;color:var(--nox-text-muted);margin-top:0.2rem;"
                                >
                                  Auteur : {t.authorId} · Fil : {t.threadId}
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

              {/* ONGLET 5 : SALONS VOCAUX DYNAMIQUES */}
              <section class="nox-tab-panel" data-panel="voice">
                <div class="nox-card" style="display:flex;flex-direction:column;gap:0.9rem;">
                  <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.65rem;">
                    <h2 style="margin:0;font-size:1rem;">Salons Vocaux Dynamiques</h2>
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
                  <p style="margin:0;font-size:0.83rem;color:var(--nox-text-secondary);">
                    Chaque créateur de salon temporaire peut gérer son salon via{" "}
                    <code class="nox-mono">/voice &lt;action&gt; [valeur] [membre]</code>{" "}
                    (<code class="nox-mono">rename</code>, <code class="nox-mono">status</code>,
                    {" "}
                    <code class="nox-mono">lock</code>, <code class="nox-mono">limit</code>,{" "}
                    <code class="nox-mono">kick</code>,{" "}
                    <code class="nox-mono">ban</code>). Assurez-vous que le rôle du bot possède les
                    permissions <strong>Gérer les salons</strong> et{" "}
                    <strong>Déplacer des membres</strong>.
                  </p>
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

  // 3. Constructeur interactif de règles Trigger -> Action & Value
  function renderRules() {
    var container = document.getElementById('nox-rules-list');
    if (!container) return;
    container.innerHTML = '';

    rules.forEach(function(rule, idx) {
      var card = document.createElement('div');
      card.className = 'nox-card-elevated';
      card.style.display = 'flex';
      card.style.flexDirection = 'column';
      card.style.gap = '0.85rem';

      var parentOptions = '<option value="">Déclencheur direct (racine)</option>';
      rules.forEach(function(other) {
        if (other.id !== rule.id) {
          var sel = rule.trigger.parentRuleId === other.id ? 'selected' : '';
          parentOptions += '<option value="' + other.id + '" ' + sel + '>Chaîné après : ' + other.name + '</option>';
        }
      });

      card.innerHTML =
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;">' +
          '<div style="display:flex;align-items:center;gap:0.65rem;flex:1;min-width:220px;">' +
            '<input type="checkbox" class="rule-enabled" ' + (rule.enabled ? 'checked' : '') + ' />' +
            '<input type="text" class="nox-input rule-name" value="' + rule.name.replace(/"/g, '&quot;') + '" style="max-width:260px;font-weight:600;" />' +
          '</div>' +
          (idx > 0 ? '<button type="button" class="nox-btn nox-btn-danger rule-remove" style="padding:0.25rem 0.65rem;font-size:0.75rem;">Supprimer</button>' : '') +
        '</div>' +
        '<div class="nox-grid-3">' +
          '<label style="display:block;"><span class="nox-label">Déclencheur (Trigger)</span>' +
            '<select class="nox-select rule-trigger-type">' +
              '<option value="spam_messages" ' + (rule.trigger.type === 'spam_messages' ? 'selected' : '') + '>Rafale de messages</option>' +
              '<option value="spam_repeat_strikes" ' + (rule.trigger.type === 'spam_repeat_strikes' ? 'selected' : '') + '>Récidives d\\'une règle parente</option>' +
              '<option value="mention_flood" ' + (rule.trigger.type === 'mention_flood' ? 'selected' : '') + '>Flood de mentions</option>' +
              '<option value="link_flood" ' + (rule.trigger.type === 'link_flood' ? 'selected' : '') + '>Flood de liens</option>' +
            '</select>' +
          '</label>' +
          '<label style="display:block;"><span class="nox-label">Seuil (nombre)</span>' +
            '<input type="number" min="1" max="100" class="nox-input rule-threshold" value="' + rule.trigger.threshold + '" />' +
          '</label>' +
          '<label style="display:block;"><span class="nox-label">Fenêtre (secondes)</span>' +
            '<input type="number" min="1" max="86400" class="nox-input rule-window" value="' + rule.trigger.windowSeconds + '" />' +
          '</label>' +
        '</div>' +
        '<div class="nox-grid-3">' +
          '<label style="display:block;"><span class="nox-label">Chaînage (optionnel)</span>' +
            '<select class="nox-select rule-parent">' + parentOptions + '</select>' +
          '</label>' +
          '<label style="display:block;"><span class="nox-label">Sanction (Action)</span>' +
            '<select class="nox-select rule-action-type">' +
              '<option value="delete_warn" ' + (rule.action.type === 'delete_warn' ? 'selected' : '') + '>Supprimer & Avertir</option>' +
              '<option value="timeout" ' + (rule.action.type === 'timeout' ? 'selected' : '') + '>Exclusion temporaire (Timeout)</option>' +
              '<option value="quarantine" ' + (rule.action.type === 'quarantine' ? 'selected' : '') + '>Quarantaine (Rôle)</option>' +
              '<option value="kick" ' + (rule.action.type === 'kick' ? 'selected' : '') + '>Expulser (Kick)</option>' +
              '<option value="ban" ' + (rule.action.type === 'ban' ? 'selected' : '') + '>Bannir (Ban)</option>' +
            '</select>' +
          '</label>' +
          '<label style="display:block;"><span class="nox-label">Valeur / Durée (secondes)</span>' +
            '<input type="number" min="0" max="2419200" class="nox-input rule-action-value" value="' + (rule.action.value || 0) + '" />' +
          '</label>' +
        '</div>' +
        '<div>' +
          '<span class="nox-label">Message personnalisé ({{user}}, {{channel}}, {{duration}}, {{count}}, {{rule}})</span>' +
          '<input type="text" class="nox-input rule-message" value="' + (rule.action.messageTemplate || '').replace(/"/g, '&quot;') + '" />' +
        '</div>';

      card.querySelector('.rule-enabled').addEventListener('change', function(e) { rule.enabled = e.target.checked; });
      card.querySelector('.rule-name').addEventListener('input', function(e) { rule.name = e.target.value; });
      card.querySelector('.rule-trigger-type').addEventListener('change', function(e) { rule.trigger.type = e.target.value; });
      card.querySelector('.rule-threshold').addEventListener('input', function(e) { rule.trigger.threshold = Number(e.target.value) || 1; });
      card.querySelector('.rule-window').addEventListener('input', function(e) { rule.trigger.windowSeconds = Number(e.target.value) || 5; });
      card.querySelector('.rule-parent').addEventListener('change', function(e) {
        rule.trigger.parentRuleId = e.target.value || undefined;
        if (rule.trigger.parentRuleId) rule.trigger.type = 'spam_repeat_strikes';
      });
      card.querySelector('.rule-action-type').addEventListener('change', function(e) { rule.action.type = e.target.value; });
      card.querySelector('.rule-action-value').addEventListener('input', function(e) { rule.action.value = Number(e.target.value) || 0; });
      card.querySelector('.rule-message').addEventListener('input', function(e) { rule.action.messageTemplate = e.target.value; });

      var rm = card.querySelector('.rule-remove');
      if (rm) {
        rm.addEventListener('click', function() {
          rules.splice(idx, 1);
          renderRules();
        });
      }
      container.appendChild(card);
    });
  }

  renderRules();

  var addRuleBtn = document.getElementById('nox-add-rule-btn');
  if (addRuleBtn) {
    addRuleBtn.addEventListener('click', function() {
      var prevId = rules.length > 0 ? rules[rules.length - 1].id : undefined;
      rules.push({
        id: 'rule_' + (rules.length + 1) + '_' + Date.now().toString(36).slice(-4),
        name: 'Escalade Niveau ' + (rules.length + 1),
        enabled: true,
        trigger: {
          type: prevId ? 'spam_repeat_strikes' : 'spam_messages',
          threshold: 2,
          windowSeconds: 600,
          parentRuleId: prevId
        },
        action: {
          type: 'timeout',
          value: 600,
          messageTemplate: '🔇 {{user}} sanctionné ({{duration}}) dans {{channel}} ({{rule}}).'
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
        window.noxToast('Compteur de tickets réinitialisé à #1.');
      } else {
        window.noxToast(json.error || 'Impossible de réinitialiser le compteur.', 'error');
      }
    });
  }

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
        setTimeout(function() { location.reload(); }, 450);
      } else {
        window.noxToast('Action impossible sur ce ticket.', 'error');
      }
    });
  });

  ${params.saved ? "window.noxToast('Paramètres enregistrés avec succès.');" : ""}
})();
`,
        }}
      />
    </NoxShell>,
  );
}
