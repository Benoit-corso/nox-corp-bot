import type { ComponentChildren } from "preact";
import { renderToString } from "preact-render-to-string";
import type {
  DashboardGuildSummary,
  DashboardSession,
  GuildConfig,
  LinkFixRuleId,
} from "@sentinel/shared";
import type { DiscordGuildChannelSummary, DiscordGuildRoleSummary } from "../discord_api.ts";

function DashboardShell(props: {
  title: string;
  session?: DashboardSession;
  children: ComponentChildren;
}) {
  return (
    <html lang="fr" class="dark">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{props.title} — Sentinel | Nox Corp</title>
        <script src="https://cdn.tailwindcss.com"></script>
      </head>
      <body class="min-h-screen bg-slate-950 text-slate-100 antialiased">
        <header class="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-20">
          <div class="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
            <a href="/" class="flex items-center gap-3 font-bold text-lg text-white">
              <span class="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/30">
                🛡️
              </span>
              <span>Sentinel · Nox Corp</span>
            </a>
            <nav class="flex items-center gap-3 text-sm">
              {props.session
                ? (
                  <>
                    <a
                      href="/dashboard"
                      class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium transition"
                    >
                      Mes serveurs
                    </a>
                    <span class="text-slate-400 hidden sm:inline">
                      Connecté : <strong class="text-white">{props.session.username}</strong>
                    </span>
                    <form method="POST" action="/auth/logout">
                      <button
                        type="submit"
                        class="px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-300 transition"
                      >
                        Déconnexion
                      </button>
                    </form>
                  </>
                )
                : (
                  <a
                    href="/auth/discord/login"
                    class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition"
                  >
                    Connexion Discord
                  </a>
                )}
            </nav>
          </div>
        </header>
        <main class="max-w-5xl mx-auto px-6 py-10">{props.children}</main>
      </body>
    </html>
  );
}

function htmlResponse(node: preact.VNode, status = 200): Response {
  return new Response("<!DOCTYPE html>" + renderToString(node), {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function renderLandingPage(params: {
  inviteUrl: string;
  session?: DashboardSession;
}): Response {
  return htmlResponse(
    <DashboardShell title="Accueil" session={params.session}>
      <section class="text-center max-w-3xl mx-auto py-8 space-y-6">
        <span class="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
          Bot Discord Self-Hosted · Nox Corporation
        </span>
        <h1 class="text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
          Sécurisez et automatisez votre serveur Discord en 1 clic
        </h1>
        <p class="text-base sm:text-lg text-slate-300 leading-relaxed">
          Filtrage anti-raid &amp; vérification OAuth anti-multicompte, anti-spam temps réel, salons
          vocaux dynamiques, tickets en fils privés, embeds sociaux avec traduction et diffusion de
          news.
        </p>
        <div class="flex flex-wrap items-center justify-center gap-4 pt-2">
          {params.inviteUrl && (
            <a
              href={params.inviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="px-6 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold shadow-lg shadow-emerald-600/25 transition"
            >
              ➕ Inviter le bot sur mon serveur
            </a>
          )}
          <a
            href={params.session ? "/dashboard" : "/auth/discord/login"}
            class="px-6 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shadow-lg shadow-indigo-600/25 transition"
          >
            ⚙️ {params.session ? "Accéder à ma Dashboard" : "Configurer via Discord"}
          </a>
        </div>
      </section>

      <section class="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 pt-8">
        {[
          {
            icon: "🛡️",
            title: "Gatekeeper & Anti-Raid",
            desc:
              "Quarantaine automatique selon l'âge du compte, avatar et détection de raid, déblocage OAuth X anti-multicompte.",
          },
          {
            icon: "⚡",
            title: "Anti-Spam Temps Réel",
            desc:
              "Limitation par fenêtre glissante avec suppression automatique, timeout 5 min ou mise en quarantaine.",
          },
          {
            icon: "🔊",
            title: "Salons Vocaux Dynamiques",
            desc:
              "Salon Join-to-Create : crée un vocal privé au passage d'un membre et le supprime dès qu'il est vide.",
          },
          {
            icon: "🔗",
            title: "Link Fixer & Traduction",
            desc:
              "Corrige X (fixupx + traduction /social), Instagram (kkinstagram), Threads (threads.moe), TikTok, Reddit et Bluesky.",
          },
          {
            icon: "🎫",
            title: "Tickets en Fils Privés",
            desc:
              "Ouverture par modale, prise en charge staff (Claim) et archivage automatique par embed.",
          },
          {
            icon: "📰",
            title: "News & RSS Hybrides",
            desc:
              "Publication planifiée, crosspost automatique, flux RSS/Atom et webhooks entrants signés HMAC.",
          },
        ].map((card) => (
          <div
            key={card.title}
            class="rounded-2xl bg-slate-900/90 border border-slate-800 p-6 space-y-2"
          >
            <div class="text-2xl">{card.icon}</div>
            <h2 class="font-bold text-white text-base">{card.title}</h2>
            <p class="text-sm text-slate-400 leading-relaxed">{card.desc}</p>
          </div>
        ))}
      </section>
    </DashboardShell>,
  );
}

export function renderDashboardGuildListPage(params: {
  session: DashboardSession;
  guilds: Array<DashboardGuildSummary & { botPresent: boolean }>;
  inviteBaseUrl: string;
}): Response {
  return htmlResponse(
    <DashboardShell title="Mes Serveurs" session={params.session}>
      <div class="space-y-6">
        <div>
          <h1 class="text-2xl font-bold text-white">Sélectionnez un serveur Discord</h1>
          <p class="text-sm text-slate-400 mt-1">
            Seuls les serveurs où vous disposez des droits Administrateur ou Gérer le serveur sont
            affichés.
          </p>
        </div>

        {params.guilds.length === 0
          ? (
            <div class="rounded-2xl bg-slate-900 border border-slate-800 p-8 text-center text-slate-400">
              Aucun serveur administrable trouvé sur votre compte Discord.
            </div>
          )
          : (
            <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {params.guilds.map((g) => {
                const inviteForGuild = params.inviteBaseUrl
                  ? `${params.inviteBaseUrl}&guild_id=${
                    encodeURIComponent(g.id)
                  }&disable_guild_select=true`
                  : "#";
                return (
                  <div
                    key={g.id}
                    class="rounded-2xl bg-slate-900 border border-slate-800 p-5 flex flex-col justify-between gap-4"
                  >
                    <div class="flex items-center justify-between gap-3">
                      <div>
                        <h2 class="font-bold text-white truncate max-w-[190px]">{g.name}</h2>
                        <p class="text-xs text-slate-500 font-mono">{g.id}</p>
                      </div>
                      <span
                        class={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          g.botPresent
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                            : "bg-slate-800 text-slate-400 border border-slate-700"
                        }`}
                      >
                        {g.botPresent ? "Actif" : "Non installé"}
                      </span>
                    </div>

                    {g.botPresent
                      ? (
                        <a
                          href={`/dashboard/${g.id}`}
                          class="w-full text-center py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition"
                        >
                          ⚙️ Configurer
                        </a>
                      )
                      : (
                        <a
                          href={inviteForGuild}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="w-full text-center py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition"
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
    </DashboardShell>,
  );
}

function ChannelSelect(props: {
  name: string;
  label: string;
  value?: string;
  channels: DiscordGuildChannelSummary[];
  allowedTypes: number[];
}) {
  const filtered = props.channels.filter((c) => props.allowedTypes.includes(c.type));
  return (
    <label class="block space-y-1.5">
      <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">
        {props.label}
      </span>
      <select
        name={props.name}
        class="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
      >
        <option value="">— Aucun —</option>
        {filtered.map((ch) => (
          <option key={ch.id} value={ch.id} selected={props.value === ch.id}>
            {ch.type === 4 ? `📁 ${ch.name}` : ch.type === 2 ? `🔊 ${ch.name}` : `#${ch.name}`}
          </option>
        ))}
        {props.value && !filtered.some((c) => c.id === props.value) && (
          <option value={props.value} selected>ID actuel : {props.value}</option>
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
  return (
    <label class="block space-y-1.5">
      <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">
        {props.label}
      </span>
      <select
        name={props.name}
        class="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
      >
        <option value="">— Aucun —</option>
        {props.roles.map((r) => (
          <option key={r.id} value={r.id} selected={props.value === r.id}>
            @{r.name}
          </option>
        ))}
        {props.value && !props.roles.some((r) => r.id === props.value) && (
          <option value={props.value} selected>ID actuel : {props.value}</option>
        )}
      </select>
    </label>
  );
}

const LINK_PLATFORMS: Array<{ id: LinkFixRuleId; label: string }> = [
  { id: "x", label: "X / Twitter (fixupx.com)" },
  { id: "instagram", label: "Instagram (kkinstagram.com)" },
  { id: "threads", label: "Threads (threads.moe)" },
  { id: "tiktok", label: "TikTok (vxtiktok.com)" },
  { id: "reddit", label: "Reddit (rxddit.com)" },
  { id: "bluesky", label: "Bluesky (bskx.app)" },
];

export function renderGuildSettingsPage(params: {
  session: DashboardSession;
  guild: DashboardGuildSummary;
  config: GuildConfig;
  channels: DiscordGuildChannelSummary[];
  roles: DiscordGuildRoleSummary[];
  saved?: boolean;
}): Response {
  const { session, guild, config, channels, roles, saved } = params;
  return htmlResponse(
    <DashboardShell title={`Configuration · ${guild.name}`} session={session}>
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <a href="/dashboard" class="text-xs text-indigo-400 hover:underline">
              ← Retour à mes serveurs
            </a>
            <h1 class="text-2xl font-bold text-white mt-1">{guild.name}</h1>
            <p class="text-xs text-slate-500 font-mono">Guild ID : {guild.id}</p>
          </div>
          {saved && (
            <div class="px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-sm font-medium">
              ✅ Paramètres enregistrés et synchronisés en temps réel avec le bot !
            </div>
          )}
        </div>

        <form method="POST" action={`/dashboard/${guild.id}/settings`} class="space-y-6">
          <input type="hidden" name="csrf_token" value={session.csrfToken} />

          {/* Section 1 : Général & Langue */}
          <section class="rounded-2xl bg-slate-900 border border-slate-800 p-6 space-y-4">
            <h2 class="text-lg font-bold text-white">🌐 Général &amp; Langue</h2>
            <div class="grid sm:grid-cols-3 gap-4">
              <label class="block space-y-1.5">
                <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Langue du serveur
                </span>
                <select
                  name="locale"
                  class="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                >
                  <option value="fr" selected={config.locale === "fr"}>Français (fr)</option>
                  <option value="en" selected={config.locale === "en"}>English (en)</option>
                  <option value="es" selected={config.locale === "es"}>Español (es)</option>
                  <option value="de" selected={config.locale === "de"}>Deutsch (de)</option>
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
                allowedTypes={[0, 5]}
              />
            </div>
          </section>

          {/* Section 2 : Sécurité & Anti-Raid (Gatekeeper) */}
          <section class="rounded-2xl bg-slate-900 border border-slate-800 p-6 space-y-4">
            <h2 class="text-lg font-bold text-white">🛡️ Sécurité, Gatekeeper &amp; Anti-Raid</h2>
            <div class="grid sm:grid-cols-3 gap-4">
              <label class="block space-y-1.5">
                <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Âge min. du compte (jours)
                </span>
                <input
                  type="number"
                  name="min_account_age_days"
                  min={0}
                  max={365}
                  value={config.minAccountAgeDays}
                  class="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                />
              </label>
              <label class="block space-y-1.5">
                <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Seuil Raid (arrivées)
                </span>
                <input
                  type="number"
                  name="raid_threshold_count"
                  min={2}
                  max={100}
                  value={config.raidThresholdCount}
                  class="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                />
              </label>
              <label class="block space-y-1.5">
                <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Fenêtre Raid (secondes)
                </span>
                <input
                  type="number"
                  name="raid_window_seconds"
                  min={5}
                  max={300}
                  value={config.raidWindowSeconds}
                  class="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                />
              </label>
            </div>

            <div class="grid sm:grid-cols-3 gap-4">
              <RoleSelect
                name="quarantine_role_id"
                label="Rôle Quarantaine"
                value={config.quarantineRoleId}
                roles={roles}
              />
              <RoleSelect
                name="verified_role_id"
                label="Rôle Vérifié"
                value={config.verifiedRoleId}
                roles={roles}
              />
              <ChannelSelect
                name="verification_channel_id"
                label="Salon Vérification OAuth"
                value={config.verificationChannelId}
                channels={channels}
                allowedTypes={[0]}
              />
            </div>

            <div class="flex flex-wrap gap-6 pt-1 text-sm">
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  name="require_avatar"
                  value="1"
                  checked={config.requireAvatar}
                  class="rounded border-slate-600 bg-slate-950 text-indigo-600"
                />
                <span>Exiger un avatar personnalisé</span>
              </label>
              <label class="inline-flex items-center gap-2 cursor-pointer text-amber-300">
                <input
                  type="checkbox"
                  name="raid_mode_active"
                  value="1"
                  checked={config.raidModeActive}
                  class="rounded border-slate-600 bg-slate-950 text-amber-500"
                />
                <span>🚨 Mode Raid actif (OAuth forcé pour tout nouvel arrivant)</span>
              </label>
            </div>
          </section>

          {/* Section 3 : Anti-Spam */}
          <section class="rounded-2xl bg-slate-900 border border-slate-800 p-6 space-y-4">
            <div class="flex items-center justify-between gap-4">
              <h2 class="text-lg font-bold text-white">⚡ Protection Anti-Spam</h2>
              <label class="inline-flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  name="anti_spam_enabled"
                  value="1"
                  checked={config.antiSpamEnabled}
                  class="rounded border-slate-600 bg-slate-950 text-indigo-600"
                />
                <span>Activer l'anti-spam</span>
              </label>
            </div>
            <div class="grid sm:grid-cols-3 gap-4">
              <label class="block space-y-1.5">
                <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Max messages
                </span>
                <input
                  type="number"
                  name="anti_spam_max_messages"
                  min={2}
                  max={50}
                  value={config.antiSpamMaxMessages}
                  class="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                />
              </label>
              <label class="block space-y-1.5">
                <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Fenêtre (secondes)
                </span>
                <input
                  type="number"
                  name="anti_spam_window_seconds"
                  min={1}
                  max={60}
                  value={config.antiSpamWindowSeconds}
                  class="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                />
              </label>
              <label class="block space-y-1.5">
                <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Sanction
                </span>
                <select
                  name="anti_spam_action"
                  class="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                >
                  <option value="delete_warn" selected={config.antiSpamAction === "delete_warn"}>
                    Supprimer + Avertir
                  </option>
                  <option value="timeout_5m" selected={config.antiSpamAction === "timeout_5m"}>
                    Supprimer + Timeout 5 min
                  </option>
                  <option value="quarantine" selected={config.antiSpamAction === "quarantine"}>
                    Supprimer + Quarantaine
                  </option>
                </select>
              </label>
            </div>
          </section>

          {/* Section 4 : Salons Vocaux Dynamiques */}
          <section class="rounded-2xl bg-slate-900 border border-slate-800 p-6 space-y-4">
            <h2 class="text-lg font-bold text-white">
              🔊 Salons Vocaux Dynamiques (Join-to-Create)
            </h2>
            <div class="grid sm:grid-cols-3 gap-4">
              <ChannelSelect
                name="dynamic_voice_lobby_channel_id"
                label="Salon Vocal Déclencheur"
                value={config.dynamicVoiceLobbyChannelId}
                channels={channels}
                allowedTypes={[2]}
              />
              <ChannelSelect
                name="dynamic_voice_category_id"
                label="Catégorie Cible"
                value={config.dynamicVoiceCategoryId}
                channels={channels}
                allowedTypes={[4]}
              />
              <label class="block space-y-1.5">
                <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Modèle de nom ({"{user}"})
                </span>
                <input
                  type="text"
                  name="dynamic_voice_name_template"
                  maxLength={80}
                  value={config.dynamicVoiceNameTemplate}
                  class="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                />
              </label>
            </div>
          </section>

          {/* Section 5 : Link Fixer & Tickets */}
          <section class="rounded-2xl bg-slate-900 border border-slate-800 p-6 space-y-4">
            <div class="flex items-center justify-between gap-4">
              <h2 class="text-lg font-bold text-white">🔗 Link Fixer &amp; Tickets</h2>
              <label class="inline-flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  name="link_fixer_enabled"
                  value="1"
                  checked={config.linkFixerEnabled}
                  class="rounded border-slate-600 bg-slate-950 text-indigo-600"
                />
                <span>Activer Link Fixer auto</span>
              </label>
            </div>

            <div class="space-y-2">
              <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Plateformes exclues de la réécriture automatique
              </span>
              <div class="grid sm:grid-cols-3 gap-2 text-sm">
                {LINK_PLATFORMS.map((p) => (
                  <label key={p.id} class="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      name="disabled_link_rules"
                      value={p.id}
                      checked={config.disabledLinkRules.includes(p.id)}
                      class="rounded border-slate-600 bg-slate-950 text-indigo-600"
                    />
                    <span>{p.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div class="grid sm:grid-cols-2 gap-4 pt-2">
              <ChannelSelect
                name="ticket_log_channel_id"
                label="Salon Archivage Tickets (Embeds)"
                value={config.ticketLogChannelId}
                channels={channels}
                allowedTypes={[0, 5]}
              />
              <label class="block space-y-1.5">
                <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Max tickets ouverts par membre (1–50)
                </span>
                <input
                  type="number"
                  name="max_open_tickets_per_user"
                  min={1}
                  max={50}
                  value={config.maxOpenTicketsPerUser}
                  class="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                />
              </label>
            </div>
          </section>

          <div class="flex justify-end">
            <button
              type="submit"
              class="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shadow-lg shadow-indigo-600/25 transition"
            >
              💾 Enregistrer la configuration
            </button>
          </div>
        </form>
      </div>
    </DashboardShell>,
  );
}
