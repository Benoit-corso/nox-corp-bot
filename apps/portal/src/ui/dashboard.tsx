import {
  AVAILABLE_TEMPLATE_VARIABLES,
  type DashboardGuildSummary,
  type DashboardSession,
  type DistributedPollWithResults,
  type GuildConfig,
} from "@sentinel/shared";
import type { DiscordGuildChannelSummary, DiscordGuildRoleSummary } from "../discord_api.ts";
import { NoxShell, renderNoxPage } from "./shell.tsx";

export function renderLandingPage(params: {
  inviteUrl: string;
  session?: DashboardSession;
  activePolls?: DistributedPollWithResults[];
}): Response {
  const polls = params.activePolls ?? [];

  return renderNoxPage(
    <NoxShell title="Accueil" activeNav="home" session={params.session}>
      <div style="display:flex;flex-direction:column;gap:2.5rem;">
        <section class="nox-card" style="padding:2.5rem 2rem;text-align:center;">
          <span class="nox-badge nox-badge-sage" style="margin-bottom:1rem;">
            SENTINEL · COLLECTIF NOX CORP
          </span>
          <h1 style="margin:0 auto;max-width:740px;font-size:clamp(1.9rem, 3vw, 2.75rem);font-weight:700;line-height:1.18;">
            Sécurisez, modérez et animez vos communautés Discord en un clic
          </h1>
          <p
            class="nox-serif"
            style="margin:1rem auto 0;max-width:640px;font-size:1.05rem;color:var(--nox-text-secondary);line-height:1.65;"
          >
            Filtrage anti-raid &amp; vérification OAuth anti-multicompte, moteur d'automatisation
            chaînable, embeds sociaux autonomes (X, Instagram, Threads, Facebook, TikTok, Reddit,
            Bluesky) et sondages distribués multi-serveurs.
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
          </div>
        </section>

        <section class="nox-grid-3">
          <div class="nox-card">
            <span class="nox-badge nox-badge-amber" style="margin-bottom:0.75rem;">
              0x01 // GARDE
            </span>
            <h2 style="margin:0 0 0.4rem;font-size:1.05rem;">Anti-Raid &amp; Règles Chaînables</h2>
            <p style="margin:0;font-size:0.875rem;color:var(--nox-text-secondary);line-height:1.55;">
              Quarantaine OAuth anti-multicompte et moteur Trigger → Action &amp; Value avec
              escalade multi-niveaux et variables dynamiques.
            </p>
          </div>
          <div class="nox-card">
            <span class="nox-badge nox-badge-sage" style="margin-bottom:0.75rem;">
              0x02 // MÉDIAS
            </span>
            <h2 style="margin:0 0 0.4rem;font-size:1.05rem;">Embeds Sociaux Autonomes</h2>
            <p style="margin:0;font-size:0.875rem;color:var(--nox-text-secondary);line-height:1.55;">
              Extraction directe sans domaine tiers, upload vidéo adaptatif, traduction intégrée et
              mise en page uniforme sur 7 plateformes.
            </p>
          </div>
          <div class="nox-card">
            <span class="nox-badge nox-badge-red" style="margin-bottom:0.75rem;">
              0x03 // COLLECTIF
            </span>
            <h2 style="margin:0 0 0.4rem;font-size:1.05rem;">Sondages Distribués</h2>
            <p style="margin:0;font-size:0.875rem;color:var(--nox-text-secondary);line-height:1.55;">
              Consultations multi-serveurs synchronisées en temps réel avec vote unique par compte
              et résultats publics.
            </p>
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
  saved?: boolean;
}): Response {
  const { session, guild, config, channels, roles } = params;
  const textChannels = [0, 5, 15];
  const voiceChannels = [2, 13];
  const categoryChannels = [4];

  const iconUrl = guild.icon
    ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=128`
    : undefined;

  return renderNoxPage(
    <NoxShell title={guild.name} activeNav="dashboard" session={session}>
      <div class="nox-dashboard-shell">
        <div style="flex-shrink:0;">
          {/* Breadcrumb & Header inspirés de la Capture 3 */}
          <div style="display:flex;flex-direction:column;gap:0.9rem;">
            <div style="font-size:0.82rem;color:var(--nox-text-secondary);">
              <a href="/dashboard" style="hover:underline;">Serveurs</a>
              <span style="margin:0 0.45rem;color:var(--nox-text-muted);">/</span>
              <span style="color:var(--nox-text-primary);">{guild.name}</span>
            </div>

            <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
              <div style="display:flex;align-items:center;gap:0.9rem;">
                {iconUrl
                  ? (
                    <img
                      src={iconUrl}
                      alt={guild.name}
                      width="44"
                      height="44"
                      style="border-radius:8px;border:1px solid var(--nox-border-strong);"
                    />
                  )
                  : (
                    <div style="width:44px;height:44px;border-radius:8px;background:var(--nox-bg-elevated);border:1px solid var(--nox-border-strong);display:flex;align-items:center;justify-content:center;font-weight:700;">
                      {guild.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                <div>
                  <div style="display:flex;align-items:center;gap:0.65rem;flex-wrap:wrap;">
                    <h1 style="margin:0;font-size:1.5rem;font-weight:700;">{guild.name}</h1>
                    <span class="nox-badge nox-badge-sage">● active</span>
                  </div>
                  <div style="font-size:0.82rem;color:var(--nox-text-secondary);margin-top:0.2rem;">
                    Console de gestion modulaire · Sentinel
                  </div>
                </div>
              </div>

              <div style="display:flex;align-items:center;gap:0.65rem;">
                <button
                  type="button"
                  id="nox-save-top-btn"
                  class="nox-btn nox-btn-primary"
                >
                  Enregistrer les paramètres
                </button>
              </div>
            </div>
          </div>

          {/* Barre d'onglets SPA horizontaux */}
          <div class="nox-tabs" role="tablist">
            <button type="button" class="nox-tab is-active" data-tab="general">Général</button>
            <button type="button" class="nox-tab" data-tab="rules">Règles &amp; Anti-Spam</button>
            <button type="button" class="nox-tab" data-tab="raid">Anti-Raid &amp; OAuth</button>
            <button type="button" class="nox-tab" data-tab="tickets">Tickets</button>
            <button type="button" class="nox-tab" data-tab="voice">Salons Vocaux</button>
          </div>
        </div>

        <div class="nox-tab-viewport">
          <form id="nox-guild-form" data-guild-id={guild.id}>
            <input type="hidden" name="csrf_token" value={session.csrfToken} />

            {/* ONGLET 1 : GÉNÉRAL (inclut Réécriture liens sociaux & Sondages distribués) */}
            <section class="nox-tab-panel is-active" data-panel="general">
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
                    <h2 style="margin:0;font-size:1.1rem;">Moteur Trigger → Action &amp; Value</h2>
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

                <div id="nox-rules-list" style="display:flex;flex-direction:column;gap:1rem;"></div>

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
              <div class="nox-card" style="display:flex;flex-direction:column;gap:1.25rem;">
                <h2 style="margin:0;font-size:1.1rem;">Tickets en Fils Privés</h2>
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
            </section>

            {/* ONGLET 5 : SALONS VOCAUX DYNAMIQUES */}
            <section class="nox-tab-panel" data-panel="voice">
              <div class="nox-card" style="display:flex;flex-direction:column;gap:1.25rem;">
                <h2 style="margin:0;font-size:1.1rem;">Salons Vocaux Dynamiques</h2>
                <p style="margin:0;font-size:0.85rem;color:var(--nox-text-secondary);">
                  Chaque créateur de salon temporaire peut gérer son salon via{" "}
                  <code class="nox-mono">/voice rename|lock|limit|kick|ban</code>.
                </p>
                <div class="nox-grid-2">
                  <ChannelSelect
                    name="dynamic_voice_lobby_channel_id"
                    label="Salon Vocal Déclencheur (Lobby)"
                    value={config.dynamicVoiceLobbyChannelId}
                    channels={channels}
                    allowedTypes={voiceChannels}
                  />
                  <ChannelSelect
                    name="dynamic_voice_category_id"
                    label="Catégorie de création"
                    value={config.dynamicVoiceCategoryId}
                    channels={channels}
                    allowedTypes={categoryChannels}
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
                  />
                  <VariableChips
                    targetSelector="#nox-voice-template"
                    tokens={["{{username}}", "{{user}}", "{{server}}"]}
                  />
                </div>
              </div>
            </section>
          </form>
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
      document.querySelectorAll('.nox-tab').forEach(function(t) { t.classList.remove('is-active'); });
      document.querySelectorAll('.nox-tab-panel').forEach(function(p) { p.classList.remove('is-active'); });
      tab.classList.add('is-active');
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
      ticketWelcomeTemplate: String(fd.get('ticket_welcome_template') || ''),
      linkFixerEnabled: fd.get('link_fixer_enabled') === '1',
      disabledLinkRules: disabledRules,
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

  var saveBtn = document.getElementById('nox-save-top-btn');
  if (saveBtn) saveBtn.addEventListener('click', saveDashboard);
  ${params.saved ? "window.noxToast('Paramètres enregistrés avec succès.');" : ""}
})();
`,
        }}
      />
    </NoxShell>,
  );
}
