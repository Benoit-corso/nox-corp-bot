/**
 * Moteur de règles modulaires et chaînables `Trigger -> Action & Value`.
 * Permet d'enchaîner des événements (ex: Niveau 1 -> Niveau 2 -> Niveau 3).
 */

export type RuleTriggerType =
  | "spam_messages"
  | "spam_repeat_strikes"
  | "mention_flood"
  | "link_flood"
  | "caps_flood"
  | "attachment_flood"
  | "warn_threshold"
  | "invite_link"
  | "member_join"
  | "member_join_suspect"
  | "member_leave"
  | "ticket_opened"
  | "ticket_closed"
  | "voice_join"
  | "voice_leave";

export type RuleActionType =
  | "delete_warn"
  | "timeout"
  | "quarantine"
  | "kick"
  | "ban"
  | "log_channel"
  | "add_role";

/**
 * Indique si une action attend une valeur numérique de durée en secondes.
 */
export function actionUsesDuration(action: RuleActionType): boolean {
  return action === "timeout";
}

export function actionUsesChannel(action: RuleActionType): boolean {
  return action === "log_channel";
}

export function actionUsesRole(action: RuleActionType): boolean {
  return action === "add_role";
}

export function triggerUsesThreshold(trigger: RuleTriggerType): boolean {
  return (
    trigger !== "member_join" &&
    trigger !== "member_join_suspect" &&
    trigger !== "member_leave" &&
    trigger !== "ticket_opened" &&
    trigger !== "ticket_closed" &&
    trigger !== "voice_join" &&
    trigger !== "voice_leave"
  );
}

export function triggerUsesWindow(trigger: RuleTriggerType): boolean {
  return (
    trigger === "spam_messages" ||
    trigger === "spam_repeat_strikes" ||
    trigger === "mention_flood" ||
    trigger === "link_flood" ||
    trigger === "attachment_flood" ||
    trigger === "invite_link"
  );
}

export interface RuleTriggerSpec {
  type: RuleTriggerType;
  threshold: number;
  windowSeconds: number;
  /** Si défini, cette règle se déclenche lorsque `parentRuleId` a été déclenchée `threshold` fois dans `windowSeconds`. */
  parentRuleId?: string;
}

export type MessageRenderFormat = "plain" | "embed";

export interface RuleActionSpec {
  type: RuleActionType;
  /** Valeur numérique associée à l'action (ex: durée du timeout en secondes). */
  value?: number;
  /** Message personnalisé supportant les variables `{{user}}`, `{{channel}}`, `{{duration}}`, etc. */
  messageTemplate?: string;
  messageFormat?: MessageRenderFormat;
  targetChannelId?: string;
  targetRoleId?: string;
}

export interface AutomationRule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: RuleTriggerSpec;
  action: RuleActionSpec;
}

const VALID_TRIGGER_TYPES = new Set<RuleTriggerType>([
  "spam_messages",
  "spam_repeat_strikes",
  "mention_flood",
  "link_flood",
  "caps_flood",
  "attachment_flood",
  "warn_threshold",
  "invite_link",
  "member_join",
  "member_join_suspect",
  "member_leave",
  "ticket_opened",
  "ticket_closed",
  "voice_join",
  "voice_leave",
]);

const VALID_ACTION_TYPES = new Set<RuleActionType>([
  "delete_warn",
  "timeout",
  "quarantine",
  "kick",
  "ban",
  "log_channel",
  "add_role",
]);

export function createDefaultAutomationRules(): AutomationRule[] {
  return [
    {
      id: "spam_l1",
      name: "Anti-Spam Niveau 1",
      enabled: true,
      trigger: {
        type: "spam_messages",
        threshold: 6,
        windowSeconds: 5,
      },
      action: {
        type: "delete_warn",
        value: 0,
        messageTemplate:
          "{{user}}, merci de ralentir l'envoi de messages dans {{channel}} ({{rule}}).",
      },
    },
    {
      id: "spam_l2",
      name: "Escalade Récidive Niveau 2",
      enabled: false,
      trigger: {
        type: "spam_repeat_strikes",
        threshold: 2,
        windowSeconds: 600,
        parentRuleId: "spam_l1",
      },
      action: {
        type: "timeout",
        value: 300,
        messageTemplate:
          "{{user}} a reçu une sanction ({{duration}}) suite à {{count}} récidives dans {{channel}}.",
      },
    },
  ];
}

/**
 * Valide et normalise un tableau de règles provenant d'une requête API ou d'un JSONB.
 */
export function sanitizeAutomationRules(raw: unknown): AutomationRule[] {
  if (!Array.isArray(raw)) return createDefaultAutomationRules();
  const sanitized: AutomationRule[] = [];

  for (let i = 0; i < raw.length && i < 30; i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== "object") continue;

    const triggerObj = (item.trigger ?? {}) as Record<string, unknown>;
    const actionObj = (item.action ?? {}) as Record<string, unknown>;

    const triggerType = VALID_TRIGGER_TYPES.has(triggerObj.type as RuleTriggerType)
      ? (triggerObj.type as RuleTriggerType)
      : "spam_messages";
    const actionType = VALID_ACTION_TYPES.has(actionObj.type as RuleActionType)
      ? (actionObj.type as RuleActionType)
      : "delete_warn";

    const idRaw = typeof item.id === "string" && item.id.trim() ? item.id.trim() : `rule_${i + 1}`;
    const id = idRaw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48);
    const name = typeof item.name === "string" && item.name.trim()
      ? item.name.trim().slice(0, 80)
      : `Règle ${i + 1}`;

    const threshold = Math.max(1, Math.min(100, Number(triggerObj.threshold) || 5));
    const windowSeconds = Math.max(1, Math.min(86400, Number(triggerObj.windowSeconds) || 10));
    const parentRuleId =
      typeof triggerObj.parentRuleId === "string" && triggerObj.parentRuleId.trim()
        ? triggerObj.parentRuleId.trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48)
        : undefined;

    const rawValue = Number(actionObj.value);
    const value = Number.isFinite(rawValue) && rawValue >= 0
      ? Math.min(2419200, Math.round(rawValue))
      : undefined;
    const messageTemplate = typeof actionObj.messageTemplate === "string"
      ? actionObj.messageTemplate.trim().slice(0, 500)
      : undefined;
    const messageFormat: MessageRenderFormat = actionObj.messageFormat === "embed"
      ? "embed"
      : "plain";
    const targetChannelId =
      typeof actionObj.targetChannelId === "string" && actionObj.targetChannelId.trim()
        ? actionObj.targetChannelId.trim()
        : undefined;
    const targetRoleId = typeof actionObj.targetRoleId === "string" && actionObj.targetRoleId.trim()
      ? actionObj.targetRoleId.trim()
      : undefined;

    sanitized.push({
      id,
      name,
      enabled: Boolean(item.enabled),
      trigger: {
        type: triggerType,
        threshold,
        windowSeconds,
        ...(parentRuleId && parentRuleId !== id ? { parentRuleId } : {}),
      },
      action: {
        type: actionType,
        ...(value !== undefined ? { value } : {}),
        ...(messageTemplate ? { messageTemplate } : {}),
        messageFormat,
        ...(targetChannelId ? { targetChannelId } : {}),
        ...(targetRoleId ? { targetRoleId } : {}),
      },
    });
  }

  return sanitized;
}
