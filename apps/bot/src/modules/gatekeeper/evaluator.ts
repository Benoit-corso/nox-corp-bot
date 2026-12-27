import type { GuildConfig } from "@sentinel/shared";

export const DISCORD_EPOCH_MS = 1420070400000;

/**
 * Extrait l'horodatage UNIX (en millisecondes) de création d'un Snowflake Discord.
 */
export function discordSnowflakeToTimestampMs(snowflake: string): number {
  const id = BigInt(snowflake);
  return Number(id >> 22n) + DISCORD_EPOCH_MS;
}

/**
 * Calcule l'âge d'un compte Discord en jours décimaux.
 */
export function calculateAccountAgeDays(snowflake: string, nowMs = Date.now()): number {
  const createdMs = discordSnowflakeToTimestampMs(snowflake);
  return Math.max(0, (nowMs - createdMs) / 86_400_000);
}

export type QuarantineReason =
  | "account_too_young"
  | "missing_avatar"
  | "raid_mode_active"
  | "raid_surge";

export interface MemberEvaluationInput {
  userId: string;
  hasCustomAvatar: boolean;
  isBot: boolean;
  recentJoinsInWindow: number;
  config: GuildConfig;
  nowMs?: number;
}

export interface MemberEvaluationDecision {
  action: "allow" | "quarantine";
  accountAgeDays: number;
  reasons: QuarantineReason[];
  autoTriggeredRaid: boolean;
}

/**
 * Évalue de façon pure si un nouveau membre doit être autorisé directement ou placé en quarantaine OAuth.
 */
export function evaluateIncomingMember(input: MemberEvaluationInput): MemberEvaluationDecision {
  const nowMs = input.nowMs ?? Date.now();
  const accountAgeDays = calculateAccountAgeDays(input.userId, nowMs);

  if (input.isBot) {
    return {
      action: "allow",
      accountAgeDays,
      reasons: [],
      autoTriggeredRaid: false,
    };
  }

  const reasons: QuarantineReason[] = [];
  let autoTriggeredRaid = false;

  if (accountAgeDays < input.config.minAccountAgeDays) {
    reasons.push("account_too_young");
  }

  if (input.config.requireAvatar && !input.hasCustomAvatar) {
    reasons.push("missing_avatar");
  }

  if (input.config.raidModeActive) {
    reasons.push("raid_mode_active");
  }

  if (input.recentJoinsInWindow >= input.config.raidThresholdCount) {
    reasons.push("raid_surge");
    autoTriggeredRaid = true;
  }

  return {
    action: reasons.length > 0 ? "quarantine" : "allow",
    accountAgeDays,
    reasons,
    autoTriggeredRaid,
  };
}
