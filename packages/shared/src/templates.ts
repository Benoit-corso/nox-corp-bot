/**
 * Moteur unifié de variables de templates pour les messages Discord et noms de salons.
 * Supporte `{{variable}}` (insensible à la casse) et le format historique `{user}`.
 */

export interface TemplateContext {
  user?: string;
  username?: string;
  channel?: string;
  server?: string;
  count?: number | string;
  duration?: string;
  rule?: string;
  verify_url?: string;
  category?: string;
  subject?: string;
}

export interface TemplateVariableSpec {
  token: string;
  label: string;
  description: string;
}

export const AVAILABLE_TEMPLATE_VARIABLES: TemplateVariableSpec[] = [
  { token: "{{user}}", label: "{{user}}", description: "Mention ou nom du membre" },
  { token: "{{username}}", label: "{{username}}", description: "Pseudo sans mention" },
  { token: "{{channel}}", label: "{{channel}}", description: "Mention ou nom du salon" },
  { token: "{{server}}", label: "{{server}}", description: "Nom du serveur" },
  { token: "{{count}}", label: "{{count}}", description: "Compteur (messages, membres...)" },
  { token: "{{duration}}", label: "{{duration}}", description: "Durée formatée (ex: 5m, 1h)" },
  { token: "{{rule}}", label: "{{rule}}", description: "Nom de la règle déclenchée" },
  { token: "{{verify_url}}", label: "{{verify_url}}", description: "Lien portail OAuth" },
  { token: "{{category}}", label: "{{category}}", description: "Catégorie de ticket" },
  { token: "{{subject}}", label: "{{subject}}", description: "Sujet du ticket" },
];

/**
 * Formate une durée en secondes vers une notation lisible compacte (`300` -> `5m`, `3600` -> `1h`).
 */
export function formatDurationHuman(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s === 0) return "0s";
  if (s % 86400 === 0) return `${s / 86400}j`;
  if (s % 3600 === 0) return `${s / 3600}h`;
  if (s % 60 === 0) return `${s / 60}m`;
  return `${s}s`;
}

/**
 * Remplace les variables `{{var}}` (et `{user}` historique) dans un modèle de texte.
 */
export function renderTemplate(template: string, ctx: TemplateContext): string {
  const map: Record<string, string> = {
    user: ctx.user ?? "",
    username: ctx.username ?? ctx.user ?? "",
    channel: ctx.channel ?? "",
    server: ctx.server ?? "",
    count: ctx.count !== undefined ? String(ctx.count) : "",
    duration: ctx.duration ?? "",
    rule: ctx.rule ?? "",
    verify_url: ctx.verify_url ?? "",
    category: ctx.category ?? "",
    subject: ctx.subject ?? "",
  };

  return template
    .replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key: string) => {
      const normalized = key.toLowerCase();
      return Object.prototype.hasOwnProperty.call(map, normalized) ? map[normalized] : full;
    })
    .replace(/\{user\}/gi, map.user);
}
