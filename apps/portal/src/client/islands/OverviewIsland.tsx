import { useState } from "preact/hooks";
import { useSignalValue } from "../signals.ts";
import type { GuildRealtimeStore } from "../guild_store.ts";
import type {
  OverviewChannelItem,
  OverviewIslandPayload,
  OverviewRoleItem,
  OverviewStaticData,
} from "../types.ts";

export interface OverviewIslandProps {
  store?: GuildRealtimeStore;
  staticData: OverviewStaticData;
  initialData: OverviewIslandPayload;
}

function statusLabel(status?: string): string {
  if (status === "online") return "En ligne";
  if (status === "idle") return "Inactif";
  if (status === "dnd") return "Ne pas déranger";
  return "Hors ligne";
}

function formatRoleColor(color: number): string {
  if (!color) return "#8B93A7";
  return `#${color.toString(16).padStart(6, "0")}`;
}

function channelIconName(type: number): string {
  if (type === 2 || type === 13) return "volume_up";
  if (type === 5) return "campaign";
  if (type === 15 || type === 16) return "forum";
  return "tag";
}

export function OverviewIsland(
  { store, staticData, initialData }: OverviewIslandProps,
) {
  const liveData = store ? useSignalValue(store.overview) : null;
  const data = liveData ?? initialData;

  const [memberFilter, setMemberFilter] = useState<
    "all" | "online" | "offline" | "bot"
  >("all");
  const [memberSearch, setMemberSearch] = useState("");

  const channels = data.channels ?? staticData.channels;
  const roles = data.roles ?? staticData.roles;
  const members = data.members ?? staticData.members;

  const sortByChannelOrder = (
    a: OverviewChannelItem,
    b: OverviewChannelItem,
  ): number => {
    const aVoice = a.type === 2 || a.type === 13 ? 1 : 0;
    const bVoice = b.type === 2 || b.type === 13 ? 1 : 0;
    if (aVoice !== bVoice) return aVoice - bVoice;
    return (a.position ?? 0) - (b.position ?? 0);
  };

  const categories = channels
    .filter((c) => c.type === 4)
    .slice()
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const nonCategoryChannels = channels
    .filter((c) => c.type !== 4)
    .slice()
    .sort(sortByChannelOrder);
  const roleMap = new Map<string, OverviewRoleItem>(
    roles.map((r) => [r.id, r]),
  );

  const presences = data.presences ?? {};
  const voiceMap = data.voiceMembersByChannel ?? {};

  const membersWithPresence = members.map((m) => {
    const st = presences[m.id] ?? m.status ?? "offline";
    return { ...m, effectiveStatus: st };
  });

  const trackedOnlineCount =
    membersWithPresence.filter((m) => m.effectiveStatus !== "offline").length;
  const botsCount = membersWithPresence.filter((m) => m.bot).length;
  const query = memberSearch.trim().toLowerCase();

  const filteredMembers = membersWithPresence.filter((m) => {
    const isOnline = m.effectiveStatus !== "offline";
    const okFilter = memberFilter === "all" ||
      (memberFilter === "online" && isOnline) ||
      (memberFilter === "offline" && !isOnline) ||
      (memberFilter === "bot" && Boolean(m.bot));
    if (!okFilter) return false;
    if (!query) return true;

    const memberRoles = m.roleIds
      .map((rid) => roleMap.get(rid))
      .filter((r): r is OverviewRoleItem => Boolean(r));
    const hay = [
      m.displayName ?? m.username,
      m.username,
      ...memberRoles.map((r) => r.name),
    ].join(" ").toLowerCase();
    return hay.includes(query);
  });

  const renderChannelItem = (c: OverviewChannelItem) => {
    const isVoice = c.type === 2 || c.type === 13;
    const voiceMembers = isVoice ? (voiceMap[c.id] ?? []) : [];
    return (
      <div key={c.id}>
        <div class="nox-chan-row">
          <span style="display:inline-flex;align-items:center;gap:0.4rem;">
            <span
              class="material-symbols-outlined ms ms-sm"
              style="color:var(--nox-text-muted);"
            >
              {channelIconName(c.type)}
            </span>
            {c.name}
          </span>
        </div>
        {isVoice && (
          <div
            class="nox-voice-members"
            data-voice-channel-id={c.id}
            style={voiceMembers.length === 0 ? "display:none;" : undefined}
          >
            {voiceMembers.map((vm) => (
              <div key={vm.id} class="nox-voice-member-item">
                {vm.avatarUrl
                  ? (
                    <img
                      src={vm.avatarUrl}
                      alt={vm.displayName}
                      width="18"
                      height="18"
                      style="border-radius:999px;flex-shrink:0;"
                    />
                  )
                  : (
                    <span class="material-symbols-outlined ms ms-sm">
                      mic
                    </span>
                  )}
                <span>{vm.displayName}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const uncategorized = nonCategoryChannels.filter((c) => !c.parentId);

  return (
    <div style="display:flex;flex-direction:column;gap:1.15rem;">
      <div class="nox-grid-4">
        <div class="nox-kpi-card">
          <span class="nox-kpi-label">Membres totaux</span>
          <span id="nox-kpi-total" class="nox-kpi-value">
            {data.totalMembers}
          </span>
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
            <span id="nox-kpi-online">{data.onlineCount}</span>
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
            <span id="nox-kpi-offline">{data.offlineCount}</span>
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
                  {uncategorized.length > 0 && (
                    <div class="nox-cat-group">
                      <div class="nox-cat-title">
                        <span>Sans catégorie</span>
                        <span class="nox-mono">{uncategorized.length}</span>
                      </div>
                      {uncategorized.map(renderChannelItem)}
                    </div>
                  )}
                  {categories.map((cat) => {
                    const children = nonCategoryChannels.filter((c) => c.parentId === cat.id);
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
                          : children.map(renderChannelItem)}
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
                class={`nox-chip nox-member-filter ${memberFilter === "all" ? "is-active" : ""}`}
                data-filter="all"
                onClick={() => setMemberFilter("all")}
              >
                Tous ({members.length})
              </button>
              <button
                type="button"
                class={`nox-chip nox-member-filter ${memberFilter === "online" ? "is-active" : ""}`}
                data-filter="online"
                onClick={() => setMemberFilter("online")}
              >
                En ligne (
                <span id="nox-filter-online-count">{trackedOnlineCount}</span>)
              </button>
              <button
                type="button"
                class={`nox-chip nox-member-filter ${
                  memberFilter === "offline" ? "is-active" : ""
                }`}
                data-filter="offline"
                onClick={() => setMemberFilter("offline")}
              >
                Hors ligne (
                <span id="nox-filter-offline-count">
                  {members.length - trackedOnlineCount}
                </span>)
              </button>
              <button
                type="button"
                class={`nox-chip nox-member-filter ${memberFilter === "bot" ? "is-active" : ""}`}
                data-filter="bot"
                onClick={() => setMemberFilter("bot")}
              >
                Bots ({botsCount})
              </button>
            </div>
          </div>

          <input
            type="search"
            id="nox-member-search"
            class="nox-input"
            placeholder="Rechercher un membre (@pseudo, nom ou rôle)..."
            value={memberSearch}
            onInput={(e) => setMemberSearch((e.target as HTMLInputElement).value)}
          />

          <div id="nox-member-list" class="nox-scroll-box">
            {filteredMembers.length === 0
              ? (
                <div style="font-size:0.85rem;color:var(--nox-text-muted);padding:1rem 0;">
                  {members.length === 0
                    ? "Aucun membre récupéré (vérifiez l'intent Server Members sur le bot)."
                    : "Aucun membre ne correspond à ce filtre."}
                </div>
              )
              : filteredMembers.map((m) => {
                const st = m.effectiveStatus;
                const isOnline = st !== "offline";
                const displayName = m.displayName ?? m.username;
                const memberRoles = m.roleIds
                  .map((rid) => roleMap.get(rid))
                  .filter((r): r is OverviewRoleItem => Boolean(r))
                  .sort((a, b) => (b.position ?? 0) - (a.position ?? 0));

                return (
                  <div
                    key={m.id}
                    class="nox-member-row"
                    data-member-id={m.id}
                    data-status={isOnline ? "online" : "offline"}
                    data-bot={m.bot ? "1" : "0"}
                  >
                    <div style="display:flex;align-items:center;gap:0.65rem;min-width:0;">
                      {m.avatarUrl
                        ? (
                          <img
                            src={m.avatarUrl}
                            alt={displayName}
                            width="32"
                            height="32"
                            style="border-radius:999px;flex-shrink:0;"
                          />
                        )
                        : (
                          <div style="width:32px;height:32px;border-radius:999px;background:var(--nox-bg-surface);border:1px solid var(--nox-border-strong);display:flex;align-items:center;justify-content:center;font-size:0.72rem;font-weight:700;flex-shrink:0;">
                            {displayName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      <div style="min-width:0;">
                        <div style="display:flex;align-items:center;gap:0.45rem;">
                          <span
                            class={`nox-status-dot is-${st}`}
                            title={statusLabel(st)}
                          />
                          <strong style="font-size:0.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                            {displayName}
                          </strong>
                        </div>
                        <div
                          class="nox-mono nox-member-status-line"
                          data-username={m.username}
                          style="font-size:0.72rem;color:var(--nox-text-muted);"
                        >
                          @{m.username} · {statusLabel(st)}
                        </div>
                      </div>
                    </div>

                    <div style="display:flex;gap:0.3rem;flex-wrap:wrap;justify-content:flex-end;max-width:48%;">
                      {m.bot && (
                        <span class="nox-role-pill">
                          <span style="width:7px;height:7px;border-radius:999px;background:var(--nox-accent-sage);" />
                          Bot
                        </span>
                      )}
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
                        <span class="nox-role-pill">
                          +{memberRoles.length - 4}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      </div>
    </div>
  );
}
