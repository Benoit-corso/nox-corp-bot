import { assert, assertEquals } from "@std/assert";
import { InMemoryStore } from "../src/db/memory_store.ts";
import { MultiRegionStore, type RegionDatabaseNode } from "../src/db/multi_region_store.ts";
import { InMemoryCoordBus } from "../src/redis/bus.ts";

/**
 * Enveloppe d'instrumentation autour de `InMemoryStore` permettant de simuler la latence RTT,
 * les pannes réseau et de compter les lectures/écritures par région.
 */
class InstrumentedRegionStore extends InMemoryStore {
  simulatedRttMs: number;
  healthy = true;
  readOps = 0;
  writeOps = 0;

  constructor(rttMs: number) {
    super();
    this.simulatedRttMs = rttMs;
  }

  override async ping(): Promise<boolean> {
    if (!this.healthy) return false;
    if (this.simulatedRttMs > 0) {
      await new Promise((r) => setTimeout(r, Math.min(this.simulatedRttMs, 15)));
    }
    return true;
  }

  override async getGuildConfig(guildId: string) {
    if (!this.healthy) throw new Error("Replica unreachable");
    this.readOps++;
    return await super.getGuildConfig(guildId);
  }

  override async upsertGuildConfig(
    guildId: string,
    patch: Parameters<InMemoryStore["upsertGuildConfig"]>[1],
  ) {
    if (!this.healthy) throw new Error("Node unreachable");
    this.writeOps++;
    return await super.upsertGuildConfig(guildId, patch);
  }

  override async recordOAuthIdentity(params: Parameters<InMemoryStore["recordOAuthIdentity"]>[0]) {
    if (!this.healthy) throw new Error("Node unreachable");
    this.writeOps++;
    return await super.recordOAuthIdentity(params);
  }

  override async listNewsFeeds(guildId?: string) {
    if (!this.healthy) throw new Error("Replica unreachable");
    this.readOps++;
    return await super.listNewsFeeds(guildId);
  }
}

Deno.test("multi_region - elects nearest database by RTT (APAC selects Replica, EU/US selects Primary)", async () => {
  const primaryStore = new InstrumentedRegionStore(180);
  const replicaStore = new InstrumentedRegionStore(1);

  const primaryNode: RegionDatabaseNode = {
    region: "region-primary",
    role: "primary",
    store: primaryStore,
    probeFn: () => Promise.resolve({ healthy: true, rttMs: 180 }),
  };
  const sgReplicaNode: RegionDatabaseNode = {
    region: "region-replica",
    role: "replica",
    store: replicaStore,
    probeFn: () => Promise.resolve({ healthy: true, rttMs: 0.8 }),
  };

  // 1. Application deployed on Replica VPS
  const sgRouter = new MultiRegionStore({
    primary: primaryNode,
    replicas: [sgReplicaNode],
    cacheTtlMs: 0, // disable L1 cache to observe every SQL read route directly
  });
  await sgRouter.refreshHealthAndLatency();

  assertEquals(sgRouter.getTopologySnapshot().nearestReadRegion, "region-replica");
  await sgRouter.getGuildConfig("guild_apac");
  await sgRouter.listNewsFeeds("guild_apac");
  assertEquals(replicaStore.readOps, 2);
  assertEquals(primaryStore.readOps, 0);

  // 2. Application deployed in Europe / Americas (Primary is 18ms, Replica is 185ms)
  const euRouter = new MultiRegionStore({
    primary: {
      ...primaryNode,
      probeFn: () => Promise.resolve({ healthy: true, rttMs: 18 }),
    },
    replicas: [
      {
        ...sgReplicaNode,
        probeFn: () => Promise.resolve({ healthy: true, rttMs: 185 }),
      },
    ],
    cacheTtlMs: 0,
  });
  await euRouter.refreshHealthAndLatency();

  assertEquals(euRouter.getTopologySnapshot().nearestReadRegion, "region-primary");
  await euRouter.getGuildConfig("guild_eu");
  assertEquals(primaryStore.readOps, 1);
});

Deno.test("multi_region - routes Sybil-critical writes to Primary Primary and guarantees Read-Your-Own-Writes via WriteFence", async () => {
  // Simulate logical_wal mode where Replica replica is lagging behind Primary primary
  const primaryPrimary = new InstrumentedRegionStore(180);
  const laggingSgReplica = new InstrumentedRegionStore(1);

  const router = new MultiRegionStore({
    primary: {
      region: "region-primary",
      role: "primary",
      store: primaryPrimary,
      probeFn: () => Promise.resolve({ healthy: true, rttMs: 180 }),
    },
    replicas: [
      {
        region: "region-replica",
        role: "replica",
        store: laggingSgReplica,
        probeFn: () => Promise.resolve({ healthy: true, rttMs: 1 }),
      },
    ],
    fanOutMode: "logical_wal", // do NOT mirror in app so laggingSgReplica deliberately stays stale!
    writeFenceMs: 60,
    cacheTtlMs: 0,
  });
  await router.refreshHealthAndLatency();

  // OAuth Sybil check always executes on Primary
  const sybilRes = await router.recordOAuthIdentity({
    guildId: "guild_1",
    discordUserId: "user_1",
    provider: "x",
    accountHash: "hash_abc",
  });
  assertEquals(sybilRes.ok, true);
  assertEquals(primaryPrimary.writeOps, 1);
  assertEquals(laggingSgReplica.writeOps, 0);

  // Mutate guild config on Primary (replica still has default minAccountAgeDays = 7)
  await router.upsertGuildConfig("guild_1", { minAccountAgeDays: 30 });

  // Immediate read MUST hit Primary due to active WriteFence -> returns fresh 30, NOT stale 7!
  const immediateCfg = await router.getGuildConfig("guild_1");
  assertEquals(immediateCfg.minAccountAgeDays, 30);

  // Wait for WriteFence to expire -> reads return to Replica replica
  await new Promise((r) => setTimeout(r, 80));
  const afterFenceCfg = await router.getGuildConfig("guild_1");
  assertEquals(afterFenceCfg.minAccountAgeDays, 7); // confirms it routed back to Replica replica
});

Deno.test("multi_region - fan-out mode propagates writes asynchronously to replicas and invalidates L1 caches across instances", async () => {
  const sharedBus = new InMemoryCoordBus();
  const primaryPrimary = new InstrumentedRegionStore(180);
  const sgReplica = new InstrumentedRegionStore(1);

  const makeInstance = () =>
    new MultiRegionStore({
      primary: {
        region: "region-primary",
        role: "primary",
        store: primaryPrimary,
        probeFn: () => Promise.resolve({ healthy: true, rttMs: 180 }),
      },
      replicas: [
        {
          region: "region-replica",
          role: "replica",
          store: sgReplica,
          probeFn: () => Promise.resolve({ healthy: true, rttMs: 1 }),
        },
      ],
      bus: sharedBus,
      fanOutMode: "app_async_fanout",
      writeFenceMs: 10,
      cacheTtlMs: 30_000,
    });

  const botInstance = makeInstance();
  const portalInstance = makeInstance();
  await botInstance.initFanOutSubscriptions();
  await portalInstance.initFanOutSubscriptions();
  await botInstance.refreshHealthAndLatency();
  await portalInstance.refreshHealthAndLatency();

  // 1. Bot caches guild_1 config in L1 (raidModeActive = false)
  const initial = await botInstance.getGuildConfig("guild_1");
  assertEquals(initial.raidModeActive, false);
  const readsBefore = sgReplica.readOps;

  // Second read hits L1 memory cache (0 extra SQL queries!)
  await botInstance.getGuildConfig("guild_1");
  assertEquals(sgReplica.readOps, readsBefore);

  // 2. Portal updates guild_1 config -> writes to Primary, fans out async write to Replica replica,
  //    and broadcasts cache invalidation to Bot via Pub/Sub!
  await portalInstance.upsertGuildConfig("guild_1", { raidModeActive: true });
  await portalInstance.flushPendingFanOut();
  await new Promise((r) => setTimeout(r, 20)); // let short writeFence pass so Bot reads directly from Replica replica

  const refreshedOnBot = await botInstance.getGuildConfig("guild_1");
  assertEquals(refreshedOnBot.raidModeActive, true);
  assert(sgReplica.writeOps >= 1);
});

Deno.test("multi_region - automatically fails over to Primary Primary if Replica replica goes down and recovers when healthy", async () => {
  const primaryPrimary = new InstrumentedRegionStore(180);
  const sgReplica = new InstrumentedRegionStore(1);

  await primaryPrimary.upsertGuildConfig("guild_ha", { minAccountAgeDays: 21 });
  await sgReplica.upsertGuildConfig("guild_ha", { minAccountAgeDays: 21 });

  const router = new MultiRegionStore({
    primary: {
      region: "region-primary",
      role: "primary",
      store: primaryPrimary,
      probeFn: () => Promise.resolve({ healthy: primaryPrimary.healthy, rttMs: 180 }),
    },
    replicas: [
      {
        region: "region-replica",
        role: "replica",
        store: sgReplica,
        probeFn: () => Promise.resolve({ healthy: sgReplica.healthy, rttMs: 1 }),
      },
    ],
    cacheTtlMs: 0,
  });
  await router.refreshHealthAndLatency();
  assertEquals(router.getTopologySnapshot().nearestReadRegion, "region-replica");

  // Simulate sudden Replica replica crash BEFORE next scheduled health check!
  sgReplica.healthy = false;
  const beforeFallbackReads = primaryPrimary.readOps;

  const cfgDuringOutage = await router.getGuildConfig("guild_ha");
  assertEquals(cfgDuringOutage.minAccountAgeDays, 21);
  assertEquals(primaryPrimary.readOps, beforeFallbackReads + 1);
  assertEquals(router.getTopologySnapshot().nearestReadRegion, "region-primary");

  // Replica replica recovers -> next health probe restores APAC local routing
  sgReplica.healthy = true;
  await router.refreshHealthAndLatency();
  assertEquals(router.getTopologySnapshot().nearestReadRegion, "region-replica");
});
