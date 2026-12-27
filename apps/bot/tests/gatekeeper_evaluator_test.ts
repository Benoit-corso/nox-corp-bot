import { assert, assertEquals } from "@std/assert";
import { createDefaultGuildConfig } from "@sentinel/shared";
import {
  calculateAccountAgeDays,
  discordSnowflakeToTimestampMs,
  evaluateIncomingMember,
} from "../src/modules/gatekeeper/evaluator.ts";

Deno.test("gatekeeper/evaluator - extracts accurate creation date from Discord Snowflake", () => {
  // Discord Epoch = 1420070400000 (2015-01-01T00:00:00.000Z)
  // 10 days after Discord epoch: (10 * 86400 * 1000) << 22
  const tenDaysMs = 10 * 86_400_000;
  const snowflake = ((BigInt(tenDaysMs)) << 22n).toString();
  const ts = discordSnowflakeToTimestampMs(snowflake);
  assertEquals(ts, 1420070400000 + tenDaysMs);

  const ageDays = calculateAccountAgeDays(snowflake, 1420070400000 + 25 * 86_400_000);
  assertEquals(Math.round(ageDays), 15);
});

Deno.test("gatekeeper/evaluator - allows established account with avatar outside raid mode", () => {
  const config = createDefaultGuildConfig("guild_1");
  const nowMs = Date.UTC(2026, 11, 27, 10, 0, 0);
  // Account created 120 days ago
  const createdOffset = BigInt(nowMs - 120 * 86_400_000 - 1420070400000);
  const oldSnowflake = (createdOffset << 22n).toString();

  const decision = evaluateIncomingMember({
    userId: oldSnowflake,
    hasCustomAvatar: true,
    isBot: false,
    recentJoinsInWindow: 2,
    config,
    nowMs,
  });

  assertEquals(decision.action, "allow");
  assertEquals(decision.reasons.length, 0);
  assertEquals(decision.autoTriggeredRaid, false);
});

Deno.test("gatekeeper/evaluator - quarantines fresh account, missing avatar, or raid surge", () => {
  const config = {
    ...createDefaultGuildConfig("guild_1"),
    minAccountAgeDays: 14,
    requireAvatar: true,
    raidThresholdCount: 5,
  };
  const nowMs = Date.UTC(2026, 11, 27, 10, 0, 0);
  // Account created 2 days ago
  const youngOffset = BigInt(nowMs - 2 * 86_400_000 - 1420070400000);
  const youngSnowflake = (youngOffset << 22n).toString();

  const decision = evaluateIncomingMember({
    userId: youngSnowflake,
    hasCustomAvatar: false,
    isBot: false,
    recentJoinsInWindow: 6,
    config,
    nowMs,
  });

  assertEquals(decision.action, "quarantine");
  assertEquals(decision.autoTriggeredRaid, true);
  assert(decision.reasons.includes("account_too_young"));
  assert(decision.reasons.includes("missing_avatar"));
  assert(decision.reasons.includes("raid_surge"));
});
