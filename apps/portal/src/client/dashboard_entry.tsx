import { hydrate } from "preact";
import { GuildRealtimeStore } from "./guild_store.ts";
import { LiveStatusPill } from "./islands/LiveStatusPill.tsx";
import { OverviewIsland } from "./islands/OverviewIsland.tsx";
import { TicketsIsland } from "./islands/TicketsIsland.tsx";
import { ModerationIsland } from "./islands/ModerationIsland.tsx";
import type { DashboardBootstrapPayload, IslandScope } from "./types.ts";

function readBootstrapPayload(): DashboardBootstrapPayload | null {
  const el = document.getElementById("__NOX_BOOTSTRAP__");
  if (!el || !el.textContent) return null;
  try {
    return JSON.parse(el.textContent) as DashboardBootstrapPayload;
  } catch {
    return null;
  }
}

function bootDashboardIslands(): void {
  const bootstrap = readBootstrapPayload();
  if (!bootstrap?.guildId) return;

  const store = new GuildRealtimeStore({
    guildId: bootstrap.guildId,
    csrfToken: bootstrap.csrfToken,
    initialTab: bootstrap.initialTab,
    overviewStatic: bootstrap.overviewStatic,
    initialOverview: bootstrap.initialOverview,
    initialTickets: bootstrap.initialTickets,
    initialModeration: bootstrap.initialModeration,
  });

  (globalThis as { __NOX_STORE__?: GuildRealtimeStore }).__NOX_STORE__ = store;
  store.connect();

  const liveRoot = document.getElementById("nox-live-island-root");
  if (liveRoot) {
    hydrate(<LiveStatusPill store={store} />, liveRoot);
  }

  const overviewRoot = document.getElementById("nox-overview-island-root");
  if (overviewRoot && bootstrap.overviewStatic && bootstrap.initialOverview) {
    hydrate(
      <OverviewIsland
        store={store}
        staticData={bootstrap.overviewStatic}
        initialData={bootstrap.initialOverview}
      />,
      overviewRoot,
    );
  }

  const ticketsRoot = document.getElementById("nox-tickets-island-root");
  if (ticketsRoot && bootstrap.initialTickets) {
    hydrate(
      <TicketsIsland
        store={store}
        guildId={bootstrap.guildId}
        csrfToken={bootstrap.csrfToken}
        initialData={bootstrap.initialTickets}
      />,
      ticketsRoot,
    );
  }

  const moderationRoot = document.getElementById("nox-moderation-island-root");
  if (moderationRoot && bootstrap.initialModeration) {
    hydrate(
      <ModerationIsland
        store={store}
        guildId={bootstrap.guildId}
        csrfToken={bootstrap.csrfToken}
        initialData={bootstrap.initialModeration}
      />,
      moderationRoot,
    );
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    const tab = store.activeTab.value;
    if (tab === "overview" || tab === "tickets" || tab === "moderation") {
      void store.hydrateScope(tab as IslandScope, false);
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootDashboardIslands);
} else {
  bootDashboardIslands();
}
