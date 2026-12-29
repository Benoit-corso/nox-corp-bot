import { type Signal, signal } from "./signals.ts";
import type {
  ConfigIslandPayload,
  IslandScope,
  LiveConnectionState,
  ModerationIslandPayload,
  OverviewIslandPayload,
  OverviewStaticData,
  TicketsIslandPayload,
} from "./types.ts";

export interface MinimalEventSource {
  addEventListener(type: string, listener: (ev: { data?: string }) => void): void;
  close(): void;
}

export interface GuildStoreOptions {
  guildId: string;
  csrfToken: string;
  initialTab?: string;
  overviewStatic?: OverviewStaticData;
  initialOverview?: OverviewIslandPayload;
  initialTickets?: TicketsIslandPayload;
  initialModeration?: ModerationIslandPayload;
  fetchFn?: typeof fetch;
  eventSourceFactory?: (url: string) => MinimalEventSource;
}

/**
 * Store réactif centralisé pour la console serveur Sentinel.
 * Gère le flux SSE unique, le cache ETag (`304 Not Modified`) par îlot et la protection `dirtyFields`.
 */
export class GuildRealtimeStore {
  readonly guildId: string;
  readonly csrfToken: string;
  readonly #fetchFn: typeof fetch;
  readonly #eventSourceFactory?: (url: string) => MinimalEventSource;

  readonly connectionState: Signal<LiveConnectionState> = signal<LiveConnectionState>("connected");
  readonly activeTab: Signal<string>;
  readonly staleScopes: Signal<Set<IslandScope>> = signal(new Set());
  readonly dirtyFields: Signal<Set<string>> = signal(new Set());

  readonly overview: Signal<OverviewIslandPayload | undefined> = signal<
    OverviewIslandPayload | undefined
  >(undefined);
  readonly tickets: Signal<TicketsIslandPayload | undefined> = signal<
    TicketsIslandPayload | undefined
  >(undefined);
  readonly moderation: Signal<ModerationIslandPayload | undefined> = signal<
    ModerationIslandPayload | undefined
  >(undefined);
  readonly config: Signal<Record<string, unknown> | undefined> = signal<
    Record<string, unknown> | undefined
  >(undefined);

  readonly #etags = new Map<IslandScope, string>();
  #eventSource?: MinimalEventSource;

  constructor(options: GuildStoreOptions) {
    this.guildId = options.guildId;
    this.csrfToken = options.csrfToken;
    this.#fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
    this.#eventSourceFactory = options.eventSourceFactory ??
      (typeof EventSource !== "undefined"
        ? (url: string) => new EventSource(url) as unknown as MinimalEventSource
        : undefined);
    this.activeTab = signal(options.initialTab ?? "overview");
    if (options.initialOverview) {
      this.overview.value = options.initialOverview;
    }
    if (options.initialTickets) {
      this.tickets.value = options.initialTickets;
    }
    if (options.initialModeration) {
      this.moderation.value = options.initialModeration;
    }
  }

  connect(): void {
    if (this.#eventSource || !this.#eventSourceFactory) return;
    let hadError = false;
    const es = this.#eventSourceFactory(
      `/api/dashboard/guilds/${encodeURIComponent(this.guildId)}/events`,
    );
    es.addEventListener("open", () => {
      this.connectionState.value = "connected";
      if (hadError) {
        hadError = false;
        const tab = this.activeTab.peek();
        if (tab === "overview" || tab === "tickets" || tab === "moderation") {
          void this.hydrateScope(tab, false);
        }
      }
    });
    es.addEventListener("error", () => {
      hadError = true;
      this.connectionState.value = "reconnecting";
    });
    es.addEventListener("sync", (ev) => {
      try {
        const parsed = JSON.parse(ev.data ?? "{}") as { scope?: string };
        const scope = parsed.scope;
        if (
          scope === "overview" || scope === "tickets" || scope === "moderation" ||
          scope === "config"
        ) {
          const isHidden = typeof document !== "undefined" && Boolean(document.hidden);
          void this.handleSyncEvent(scope, isHidden);
        }
      } catch {
        // Ignore malformed SSE payload
      }
    });
    this.#eventSource = es;
  }

  disconnect(): void {
    if (this.#eventSource) {
      this.#eventSource.close();
      this.#eventSource = undefined;
    }
    this.connectionState.value = "offline";
  }

  setActiveTab(tab: string): void {
    this.activeTab.value = tab;
    if (
      (tab === "overview" || tab === "tickets" || tab === "moderation") &&
      this.staleScopes.peek().has(tab)
    ) {
      void this.hydrateScope(tab, false);
    }
  }

  markDirty(fieldName: string): void {
    const next = new Set(this.dirtyFields.peek());
    next.add(fieldName);
    this.dirtyFields.value = next;
  }

  clearDirty(): void {
    this.dirtyFields.value = new Set();
  }

  mergeIncomingConfig(nextConfig: Record<string, unknown>): Record<string, unknown> {
    const current = this.config.peek() ?? {};
    const dirty = this.dirtyFields.peek();
    const merged: Record<string, unknown> = { ...current };
    for (const [key, val] of Object.entries(nextConfig)) {
      if (!dirty.has(key)) {
        merged[key] = val;
      }
    }
    this.config.value = merged;
    return merged;
  }

  async handleSyncEvent(scope: IslandScope, isDocumentHidden = false): Promise<void> {
    if (scope === "config") {
      if (!isDocumentHidden) {
        await this.hydrateScope("config", false);
      } else {
        const next = new Set(this.staleScopes.peek());
        next.add("config");
        this.staleScopes.value = next;
      }
      return;
    }

    if (!isDocumentHidden && this.activeTab.peek() === scope) {
      await this.hydrateScope(scope, false);
    } else {
      const next = new Set(this.staleScopes.peek());
      next.add(scope);
      this.staleScopes.value = next;
    }
  }

  async hydrateScope(scope: IslandScope, force = false): Promise<boolean> {
    const nextStale = new Set(this.staleScopes.peek());
    nextStale.delete(scope);
    this.staleScopes.value = nextStale;

    const headers: Record<string, string> = {};
    const prevEtag = this.#etags.get(scope);
    if (!force && prevEtag) {
      headers["If-None-Match"] = prevEtag;
    }

    const res = await this.#fetchFn(
      `/api/dashboard/guilds/${encodeURIComponent(this.guildId)}/islands/${scope}`,
      { headers },
    );
    if (res.status === 304 || !res.ok) return false;

    const newEtag = res.headers.get("ETag");
    if (newEtag) {
      this.#etags.set(scope, newEtag);
    }

    const data = await res.json();
    if (scope === "overview") {
      this.overview.value = data as OverviewIslandPayload;
    } else if (scope === "tickets") {
      this.tickets.value = data as TicketsIslandPayload;
    } else if (scope === "moderation") {
      this.moderation.value = data as ModerationIslandPayload;
    } else if (scope === "config") {
      const payload = data as ConfigIslandPayload;
      if (payload?.config) {
        this.mergeIncomingConfig(payload.config);
      }
    }
    return true;
  }
}
