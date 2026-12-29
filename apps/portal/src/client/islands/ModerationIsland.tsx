import { useState } from "preact/hooks";
import { useSignalValue } from "../signals.ts";
import type { GuildRealtimeStore } from "../guild_store.ts";
import type { ModerationIslandPayload } from "../types.ts";

export interface ModerationIslandProps {
  store?: GuildRealtimeStore;
  guildId: string;
  csrfToken: string;
  initialData: ModerationIslandPayload;
}

export function ModerationIsland(
  { store, guildId, csrfToken, initialData }: ModerationIslandProps,
) {
  const liveData = store ? useSignalValue(store.moderation) : null;
  const data = liveData ?? initialData;
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [busyCaseId, setBusyCaseId] = useState<number | null>(null);

  const cases = data.cases ?? [];
  const query = search.trim().toLowerCase();

  const filteredCases = cases.filter((c) => {
    const okAction = actionFilter === "all" || c.action === actionFilter;
    if (!okAction) return false;
    if (!query) return true;
    const hay = `${c.targetUsername} ${c.moderatorUsername} ${c.reason}`
      .toLowerCase();
    return hay.includes(query);
  });

  const handleRevoke = async (caseId: number) => {
    if (busyCaseId !== null) return;
    setBusyCaseId(caseId);
    try {
      const res = await fetch(
        `/api/dashboard/guilds/${encodeURIComponent(guildId)}/moderation/${
          encodeURIComponent(String(caseId))
        }/revoke`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ csrfToken }),
        },
      );
      const toast = (globalThis as {
        noxToast?: (msg: string, type?: string) => void;
      }).noxToast;
      if (res.ok) {
        toast?.("Avertissement révoqué.");
        await store?.hydrateScope("moderation", true);
      } else {
        toast?.("Impossible de révoquer ce cas.", "error");
      }
    } finally {
      setBusyCaseId(null);
    }
  };

  return (
    <div class="nox-card" style="display:flex;flex-direction:column;gap:0.9rem;">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.65rem;">
        <div>
          <h2 id="nox-mod-title" style="margin:0;font-size:1.05rem;">
            Historique de Modération ({cases.length})
          </h2>
          <p style="margin:0.2rem 0 0;font-size:0.82rem;color:var(--nox-text-secondary);">
            Avertissements (<code class="nox-mono">/warn</code>), expulsions (
            <code class="nox-mono">/kick</code>), bannissements (
            <code class="nox-mono">/ban</code>) et sanctions automatiques.
          </p>
        </div>
        <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
          {(
            [
              ["all", "Tous"],
              ["warn", "Warn"],
              ["timeout", "Timeout"],
              ["kick", "Kick"],
              ["ban", "Ban"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              class={`nox-chip nox-mod-filter ${actionFilter === val ? "is-active" : ""}`}
              data-filter={val}
              onClick={() => setActionFilter(val)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <label class="md-field">
        <span class="md-field-label">Rechercher (membre, modérateur, motif)</span>
        <input
          type="search"
          id="nox-mod-search"
          class="md-input"
          placeholder="Filtrer l'historique..."
          value={search}
          onInput={(e) => setSearch((e.target as HTMLInputElement).value)}
        />
      </label>

      <div id="nox-mod-list" class="nox-scroll-box">
        {filteredCases.length === 0
          ? (
            <div style="font-size:0.84rem;color:var(--nox-text-muted);padding:0.75rem 0;">
              {cases.length === 0
                ? "Aucune sanction enregistrée sur ce serveur."
                : "Aucune sanction ne correspond à ce filtre."}
            </div>
          )
          : filteredCases.map((c) => {
            const actionBadge = c.action === "ban"
              ? "nox-badge-red"
              : c.action === "kick"
              ? "nox-badge-orange"
              : c.action === "timeout"
              ? "nox-badge-amber"
              : "nox-badge-sage";
            return (
              <div
                key={c.id}
                class="nox-ticket-row nox-mod-row"
                data-mod-action={c.action}
              >
                <div style="min-width:0;flex:1;">
                  <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                    <span
                      class="nox-mono"
                      style="font-size:0.75rem;font-weight:700;"
                    >
                      #{c.caseNumber}
                    </span>
                    <span class={`nox-badge ${actionBadge}`}>
                      {c.action.toUpperCase()}
                    </span>
                    <strong style="font-size:0.85rem;">
                      {c.targetUsername}
                    </strong>
                    {!c.active && c.action === "warn" && <span class="nox-badge">Révoqué</span>}
                  </div>
                  <div style="font-size:0.8rem;color:var(--nox-text-secondary);margin-top:0.2rem;">
                    {c.reason}
                  </div>
                  <div
                    class="nox-mono"
                    style="font-size:0.71rem;color:var(--nox-text-muted);margin-top:0.15rem;"
                  >
                    Par : {c.moderatorUsername} ·{" "}
                    {(c.createdAtIso || "").slice(0, 16).replace("T", " ")}
                  </div>
                </div>
                {c.action === "warn" && c.active && (
                  <button
                    type="button"
                    class="nox-btn nox-mod-revoke"
                    disabled={busyCaseId === c.id}
                    onClick={() => handleRevoke(c.id)}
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
  );
}
