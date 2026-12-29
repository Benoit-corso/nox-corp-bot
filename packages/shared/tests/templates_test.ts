import { assertEquals } from "@std/assert";
import {
  actionUsesChannel,
  actionUsesDuration,
  actionUsesRole,
  createDefaultAutomationRules,
  formatDurationHuman,
  renderTemplate,
  sanitizeAutomationRules,
  triggerUsesThreshold,
  triggerUsesWindow,
} from "../mod.ts";

Deno.test("templates - renderTemplate replaces double-brace variables and legacy {user}", () => {
  const out = renderTemplate(
    "⚠️ {{user}} ({{username}}) dans {{channel}} sur {{server}} : {{count}} msgs -> {{duration}} [{{rule}}]",
    {
      user: "<@123>",
      username: "Nox",
      channel: "<#456>",
      server: "Nox Corp",
      count: 7,
      duration: formatDurationHuman(300),
      rule: "Anti-Spam Niveau 1",
    },
  );
  assertEquals(
    out,
    "⚠️ <@123> (Nox) dans <#456> sur Nox Corp : 7 msgs -> 5m [Anti-Spam Niveau 1]",
  );

  const legacy = renderTemplate("Salon de {user}", { user: "Nox" });
  assertEquals(legacy, "Salon de Nox");
});

Deno.test("automation - sanitizeAutomationRules validates chained rules and clamps values", () => {
  const defaults = createDefaultAutomationRules();
  assertEquals(defaults.length, 2);
  assertEquals(defaults[1].trigger.parentRuleId, "spam_l1");

  const sanitized = sanitizeAutomationRules([
    {
      id: "r1!",
      name: "Niveau 1",
      enabled: true,
      trigger: { type: "spam_messages", threshold: 999, windowSeconds: 5 },
      action: { type: "timeout", value: 120, messageTemplate: "Stop {{user}}" },
    },
    {
      id: "r2",
      name: "Niveau 2",
      enabled: true,
      trigger: {
        type: "spam_repeat_strikes",
        threshold: 2,
        windowSeconds: 600,
        parentRuleId: "r1!",
      },
      action: { type: "kick" },
    },
  ]);

  assertEquals(sanitized.length, 2);
  assertEquals(sanitized[0].id, "r1_");
  assertEquals(sanitized[0].trigger.threshold, 100);
  assertEquals(sanitized[0].action.type, "timeout");
  assertEquals(sanitized[0].action.value, 120);
  assertEquals(sanitized[1].trigger.parentRuleId, "r1_");

  assertEquals(actionUsesDuration("timeout"), true);
  assertEquals(actionUsesDuration("kick"), false);
  assertEquals(actionUsesDuration("ban"), false);
  assertEquals(actionUsesDuration("delete_warn"), false);

  const extended = sanitizeAutomationRules([
    {
      id: "w1",
      name: "Escalade Warns",
      enabled: true,
      trigger: { type: "warn_threshold", threshold: 3, windowSeconds: 60 },
      action: { type: "kick" },
    },
    {
      id: "inv1",
      name: "Anti-Invite",
      enabled: true,
      trigger: { type: "invite_link", threshold: 1, windowSeconds: 10 },
      action: { type: "delete_warn" },
    },
  ]);
  assertEquals(extended[0].trigger.type, "warn_threshold");
  assertEquals(extended[1].trigger.type, "invite_link");

  assertEquals(actionUsesChannel("log_channel"), true);
  assertEquals(actionUsesChannel("timeout"), false);
  assertEquals(actionUsesRole("add_role"), true);
  assertEquals(actionUsesRole("kick"), false);
  assertEquals(triggerUsesThreshold("member_join"), false);
  assertEquals(triggerUsesThreshold("ticket_opened"), false);
  assertEquals(triggerUsesThreshold("voice_join"), false);
  assertEquals(triggerUsesThreshold("spam_messages"), true);
  assertEquals(triggerUsesWindow("invite_link"), true);
  assertEquals(triggerUsesWindow("member_join"), false);

  const multiEvents = sanitizeAutomationRules([
    {
      id: "join_role",
      name: "Rôle arrivée",
      enabled: true,
      trigger: { type: "member_join", threshold: 1, windowSeconds: 1 },
      action: { type: "add_role", targetRoleId: "role_member" },
    },
    {
      id: "ticket_log",
      name: "Log ticket",
      enabled: true,
      trigger: { type: "ticket_opened", threshold: 1, windowSeconds: 1 },
      action: { type: "log_channel", targetChannelId: "chan_logs" },
    },
    {
      id: "voice_log",
      name: "Log vocal",
      enabled: true,
      trigger: { type: "voice_join", threshold: 1, windowSeconds: 1 },
      action: { type: "log_channel", targetChannelId: "chan_logs" },
    },
  ]);
  assertEquals(multiEvents.length, 3);
  assertEquals(multiEvents[0].action.targetRoleId, "role_member");
  assertEquals(multiEvents[1].trigger.type, "ticket_opened");
  assertEquals(multiEvents[2].trigger.type, "voice_join");
  assertEquals(sanitizeAutomationRules([]), []);

  const newTriggers = sanitizeAutomationRules([
    {
      id: "leave_log",
      name: "Départ",
      enabled: true,
      trigger: { type: "member_leave", threshold: 1, windowSeconds: 1 },
      action: { type: "log_channel", targetChannelId: "chan_logs" },
    },
    {
      id: "v_leave",
      name: "Sortie vocal",
      enabled: true,
      trigger: { type: "voice_leave", threshold: 1, windowSeconds: 1 },
      action: { type: "log_channel", targetChannelId: "chan_logs" },
    },
    {
      id: "t_close",
      name: "Ticket fermé",
      enabled: true,
      trigger: { type: "ticket_closed", threshold: 1, windowSeconds: 1 },
      action: { type: "log_channel", targetChannelId: "chan_logs" },
    },
    {
      id: "caps",
      name: "Majuscules",
      enabled: true,
      trigger: { type: "caps_flood", threshold: 75, windowSeconds: 10 },
      action: { type: "delete_warn" },
    },
    {
      id: "atts",
      name: "Pièces jointes",
      enabled: true,
      trigger: { type: "attachment_flood", threshold: 3, windowSeconds: 10 },
      action: { type: "timeout", value: 60 },
    },
  ]);
  assertEquals(newTriggers.length, 5);
  assertEquals(triggerUsesThreshold("member_leave"), false);
  assertEquals(triggerUsesThreshold("voice_leave"), false);
  assertEquals(triggerUsesThreshold("ticket_closed"), false);
  assertEquals(triggerUsesThreshold("caps_flood"), true);
  assertEquals(triggerUsesThreshold("attachment_flood"), true);
  assertEquals(triggerUsesWindow("attachment_flood"), true);
  assertEquals(triggerUsesWindow("caps_flood"), false);

  const formatted = sanitizeAutomationRules([
    {
      id: "fmt_embed",
      name: "Embed Test",
      enabled: true,
      trigger: { type: "member_join", threshold: 1, windowSeconds: 1 },
      action: { type: "log_channel", messageTemplate: "Hi", messageFormat: "embed" },
    },
    {
      id: "fmt_default",
      name: "Plain Test",
      enabled: true,
      trigger: { type: "member_join", threshold: 1, windowSeconds: 1 },
      action: { type: "log_channel", messageTemplate: "Hi" },
    },
  ]);
  assertEquals(formatted[0].action.messageFormat, "embed");
  assertEquals(formatted[1].action.messageFormat, "plain");
});
