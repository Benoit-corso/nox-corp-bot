import { assertEquals } from "@std/assert";
import { GuildRealtimeStore, type MinimalEventSource } from "../src/client/guild_store.ts";
import { signal } from "../src/client/signals.ts";

Deno.test("client/signals - notifies subscribers on change and ignores identical values", () => {
  const count = signal(0);
  const seen: number[] = [];
  const unsub = count.subscribe((v) => seen.push(v));

  count.value = 0; // unchanged
  count.value = 1;
  count.value = 2;
  unsub();
  count.value = 3;

  assertEquals(seen, [1, 2]);
  assertEquals(count.peek(), 3);
});

Deno.test("client/guild_store - SSE sync, ETag 304 caching, stale tab hydration, and dirtyFields protection", async () => {
  const listeners = new Map<string, Array<(ev: { data?: string }) => void>>();
  let closed = false;
  const mockEs: MinimalEventSource = {
    addEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    close() {
      closed = true;
    },
  };

  let fetchCount = 0;
  let etagVersion = 1;

  const store = new GuildRealtimeStore({
    guildId: "111111",
    csrfToken: "csrf_1",
    initialTab: "overview",
    eventSourceFactory: () => mockEs,
    fetchFn: (_input, init) => {
      fetchCount++;
      const reqHeaders = new Headers(init?.headers);
      const url = String(_input);
      const currentEtag = `W/"v${etagVersion}"`;
      if (reqHeaders.get("If-None-Match") === currentEtag) {
        return Promise.resolve(new Response(null, { status: 304, headers: { ETag: currentEtag } }));
      }
      if (url.endsWith("/islands/tickets")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ openCount: 1, nextTicketNumber: 2, tickets: [] }),
            { status: 200, headers: { ETag: currentEtag, "content-type": "application/json" } },
          ),
        );
      }
      if (url.endsWith("/islands/config")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              config: { ticketsLocked: true, raidModeActive: true, locale: "en" },
            }),
            { status: 200, headers: { ETag: currentEtag, "content-type": "application/json" } },
          ),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            totalMembers: 10,
            onlineCount: 4,
            offlineCount: 6,
            presences: {},
            voiceMembersByChannel: {},
          }),
          { status: 200, headers: { ETag: currentEtag, "content-type": "application/json" } },
        ),
      );
    },
  });

  store.connect();
  assertEquals(store.connectionState.peek(), "connected");

  // 1. Active tab ("overview") hydrates immediately on sync
  await store.handleSyncEvent("overview", false);
  assertEquals(store.overview.peek()?.onlineCount, 4);
  assertEquals(fetchCount, 1);

  // 2. Second sync with same ETag returns 304 without overwriting
  const updated = await store.hydrateScope("overview", false);
  assertEquals(updated, false);
  assertEquals(fetchCount, 2);

  // 3. Inactive tab ("tickets") is marked stale without fetching
  await store.handleSyncEvent("tickets", false);
  assertEquals(store.staleScopes.peek().has("tickets"), true);
  assertEquals(fetchCount, 2);

  // 4. Switching to "tickets" triggers hydration
  etagVersion = 2;
  store.setActiveTab("tickets");
  await new Promise((r) => setTimeout(r, 10));
  assertEquals(store.tickets.peek()?.openCount, 1);
  assertEquals(store.staleScopes.peek().has("tickets"), false);

  // 5. Dirty fields are preserved when config SSE arrives
  store.config.value = { ticketsLocked: false, raidModeActive: false, locale: "fr" };
  store.markDirty("locale");
  etagVersion = 3;
  await store.handleSyncEvent("config", false);
  assertEquals(store.config.peek()?.ticketsLocked, true);
  assertEquals(store.config.peek()?.locale, "fr");

  // 6. SSE reconnect (error -> open) automatically re-hydrates active tab
  etagVersion = 4;
  for (const fn of listeners.get("error") ?? []) fn({});
  assertEquals(store.connectionState.peek(), "reconnecting");
  for (const fn of listeners.get("open") ?? []) fn({});
  await new Promise((r) => setTimeout(r, 10));
  assertEquals(store.connectionState.peek(), "connected");
  assertEquals(store.tickets.peek()?.openCount, 1);

  store.disconnect();
  assertEquals(closed, true);
  assertEquals(store.connectionState.peek(), "offline");
});
