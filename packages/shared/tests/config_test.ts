import { assertEquals } from "@std/assert";
import { loadConfig, parseReadReplicaConfigs } from "../src/config.ts";

const BASE_ENV = {
  OAUTH_SYBIL_PEPPER: "0123456789abcdef0123456789abcdef0123456789abcdef",
};

Deno.test("config - fan-out mode defaults to logical_wal and honours explicit values", () => {
  assertEquals(loadConfig({ ...BASE_ENV }).databaseFanOutMode, "logical_wal");
  assertEquals(
    loadConfig({ ...BASE_ENV, DATABASE_FANOUT_MODE: "logical_wal" }).databaseFanOutMode,
    "logical_wal",
  );
  assertEquals(
    loadConfig({ ...BASE_ENV, DATABASE_FANOUT_MODE: "app_async_fanout" }).databaseFanOutMode,
    "app_async_fanout",
  );
  // Unknown value falls back to the safe, ID-preserving native replication mode
  assertEquals(
    loadConfig({ ...BASE_ENV, DATABASE_FANOUT_MODE: "nonsense" }).databaseFanOutMode,
    "logical_wal",
  );
});

Deno.test("config - parses DATABASE_READ_REPLICAS region=url list", () => {
  const parsed = parseReadReplicaConfigs(
    "region-replica=postgres://u:p@postgres_replica:5432/sentinel_replica, us-east-1=postgres://u:p@h:5432/db",
  );
  assertEquals(parsed.length, 2);
  assertEquals(parsed[0].region, "region-replica");
  assertEquals(parsed[1].region, "us-east-1");
  assertEquals(parseReadReplicaConfigs(undefined), []);
});
