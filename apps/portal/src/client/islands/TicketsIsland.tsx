import { useEffect, useState } from "preact/hooks";
import { useSignalValue } from "../signals.ts";
import type { GuildRealtimeStore } from "../guild_store.ts";
import type { TicketsIslandPayload } from "../types.ts";

export interface TicketsIslandProps {
  store?: GuildRealtimeStore;
  guildId: string;
  csrfToken: string;
  initialData: TicketsIslandPayload;
}

export function TicketsIsland(
  { store, guildId, csrfToken, initialData }: TicketsIslandProps,
) {
  const liveData = store ? useSignalValue(store.tickets) : null;
  const data = liveData ?? initialData;
  const [filter, setFilter] = useState<"all" | "open" | "closed">("all");
  const [busyThread, setBusyThread] = useState<string | null>(null);

  const tickets = data.tickets ?? [];
  const openCount = data.openCount ??
    tickets.filter((t) => t.status !== "closed").length;
  const closedCount = Math.max(0, tickets.length - openCount);

  useEffect(() => {
    const badge = document.getElementById("nox-next-ticket-badge");
    if (badge) {
      badge.textContent = `Prochain : #${data.nextTicketNumber}`;
    }
    const resetBtn = document.getElementById(
      "nox-reset-tickets-btn",
    ) as HTMLButtonElement | null;
    if (resetBtn) {
      resetBtn.disabled = openCount > 0;
      resetBtn.title = openCount > 0
        ? "Fermez tous les tickets ouverts avant de réinitialiser le compteur"
        : "Remettre le compteur à #1";
    }
  }, [data.nextTicketNumber, openCount]);

  const filteredTickets = tickets.filter((t) => {
    if (filter === "open") return t.status !== "closed";
    if (filter === "closed") return t.status === "closed";
    return true;
  });

  const handleAction = async (
    threadId: string,
    action: "claim" | "close" | "reopen",
  ) => {
    if (busyThread) return;
    setBusyThread(threadId);
    try {
      const res = await fetch(
        `/api/dashboard/guilds/${encodeURIComponent(guildId)}/tickets/${
          encodeURIComponent(threadId)
        }/${action}`,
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
        toast?.("Ticket mis à jour.");
        await store?.hydrateScope("tickets", true);
      } else {
        toast?.("Action impossible sur ce ticket.", "error");
      }
    } finally {
      setBusyThread(null);
    }
  };

  return (
    <div class="nox-card" style="display:flex;flex-direction:column;gap:0.75rem;">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;">
        <h2 id="nox-tickets-title" style="margin:0;font-size:1rem;">
          Tickets du serveur ({tickets.length})
        </h2>
        <div style="display:flex;gap:0.35rem;flex-wrap:wrap;">
          <button
            type="button"
            class={`nox-chip nox-ticket-filter ${filter === "all" ? "is-active" : ""}`}
            data-filter="all"
            onClick={() => setFilter("all")}
          >
            Tous ({tickets.length})
          </button>
          <button
            type="button"
            class={`nox-chip nox-ticket-filter ${filter === "open" ? "is-active" : ""}`}
            data-filter="open"
            onClick={() => setFilter("open")}
          >
            Ouverts (<span id="nox-open-tickets-count">{openCount}</span>)
          </button>
          <button
            type="button"
            class={`nox-chip nox-ticket-filter ${filter === "closed" ? "is-active" : ""}`}
            data-filter="closed"
            onClick={() => setFilter("closed")}
          >
            Fermés ({closedCount})
          </button>
        </div>
      </div>

      <div id="nox-tickets-list" class="nox-scroll-box">
        {filteredTickets.length === 0
          ? (
            <div style="font-size:0.84rem;color:var(--nox-text-muted);padding:0.75rem 0;">
              {tickets.length === 0
                ? "Aucun ticket enregistré sur ce serveur."
                : "Aucun ticket dans cette catégorie."}
            </div>
          )
          : filteredTickets.map((t) => {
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
            const isBusy = busyThread === t.threadId;

            return (
              <div
                key={t.threadId}
                class="nox-ticket-row"
                data-thread-id={t.threadId}
                data-ticket-status={t.status === "closed" ? "closed" : "open"}
              >
                <div style="min-width:0;flex:1;">
                  <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                    <span
                      class="nox-mono"
                      style="font-size:0.75rem;font-weight:700;"
                    >
                      #{t.ticketNumber}
                    </span>
                    <strong style="font-size:0.85rem;">{t.subject}</strong>
                    <span
                      class={`nox-badge ${badgeClass} nox-ticket-status-badge`}
                    >
                      {statusTxt}
                    </span>
                    <span class="nox-badge">{t.category}</span>
                    {t.attachmentCount > 0 && (
                      <span class="nox-badge">
                        <span class="material-symbols-outlined ms ms-sm">
                          attach_file
                        </span>
                        {t.attachmentCount} pièce
                        {t.attachmentCount > 1 ? "s" : ""} jointe
                        {t.attachmentCount > 1 ? "s" : ""}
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
                          disabled={isBusy}
                          onClick={() => handleAction(t.threadId, "claim")}
                          style="padding:0.25rem 0.55rem;font-size:0.74rem;"
                        >
                          Claim
                        </button>
                      )}
                      <button
                        type="button"
                        class="nox-btn nox-btn-danger nox-ticket-act"
                        disabled={isBusy}
                        onClick={() => handleAction(t.threadId, "close")}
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
                      disabled={isBusy}
                      onClick={() => handleAction(t.threadId, "reopen")}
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
  );
}
