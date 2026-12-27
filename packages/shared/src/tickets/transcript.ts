import { escapeHtml } from "../crypto.ts";

export interface TicketTranscriptMeta {
  ticketId: number;
  guildName: string;
  category: string;
  subject: string;
  openedByTag: string;
  claimedByTag?: string;
  closedByTag: string;
  closeReason?: string;
  openedAtIso: string;
  closedAtIso: string;
}

export interface TranscriptMessage {
  id: string;
  authorId: string;
  authorTag: string;
  content: string;
  createdAtIso: string;
  attachments: string[];
}

/**
 * Génère le transcript Markdown d'un ticket clôturé.
 */
export function generateTicketTranscriptMarkdown(
  meta: TicketTranscriptMeta,
  messages: TranscriptMessage[],
): string {
  const lines: string[] = [
    `# Transcript Ticket #${meta.ticketId} — ${meta.subject}`,
    "",
    `- **Serveur** : ${meta.guildName}`,
    `- **Catégorie** : ${meta.category}`,
    `- **Ouvert par** : ${meta.openedByTag} (${meta.openedAtIso})`,
    `- **Pris en charge par** : ${meta.claimedByTag ?? "Non assigné"}`,
    `- **Fermé par** : ${meta.closedByTag} (${meta.closedAtIso})`,
    `- **Motif de clôture** : ${meta.closeReason || "Aucun motif spécifié"}`,
    "",
    "---",
    "",
    "## Historique des Messages",
    "",
  ];

  for (const msg of messages) {
    lines.push(`### [${msg.createdAtIso}] ${msg.authorTag} (\`${msg.authorId}\`)`);
    lines.push(msg.content || "*(Message vide)*");
    if (msg.attachments.length > 0) {
      lines.push("");
      lines.push("**Pièces jointes :**");
      for (const att of msg.attachments) {
        lines.push(`- ${att}`);
      }
    }
    lines.push("");
  }

  return lines.join("\n");
}

/**
 * Génère un transcript HTML autonome (thème sombre Discord) intégralement protégé contre les injections XSS.
 */
export function generateTicketTranscriptHtml(
  meta: TicketTranscriptMeta,
  messages: TranscriptMessage[],
): string {
  const rows = messages
    .map((msg) => {
      const attachmentsHtml = msg.attachments.length > 0
        ? `<ul class="attachments">${
          msg.attachments
            .map(
              (url) =>
                `<li><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${
                  escapeHtml(url)
                }</a></li>`,
            )
            .join("")
        }</ul>`
        : "";
      return `<article class="msg">
        <header>
          <span class="author">${escapeHtml(msg.authorTag)}</span>
          <span class="uid">(${escapeHtml(msg.authorId)})</span>
          <time>${escapeHtml(msg.createdAtIso)}</time>
        </header>
        <pre class="body">${escapeHtml(msg.content || "")}</pre>
        ${attachmentsHtml}
      </article>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Ticket #${meta.ticketId} — ${escapeHtml(meta.subject)}</title>
  <style>
    body { background: #1e1f22; color: #dbdee1; font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 24px; }
    .container { max-width: 900px; margin: 0 auto; }
    .meta { background: #2b2d31; border-radius: 8px; padding: 16px 20px; margin-bottom: 24px; border-left: 4px solid #5865f2; }
    .meta h1 { margin: 0 0 12px; font-size: 1.3rem; color: #ffffff; }
    .meta dl { display: grid; grid-template-columns: 170px 1fr; gap: 6px 12px; margin: 0; font-size: 0.9rem; }
    .meta dt { color: #949ba4; font-weight: 600; }
    .meta dd { margin: 0; }
    .msg { background: #2b2d31; border-radius: 8px; padding: 12px 16px; margin-bottom: 10px; }
    .msg header { display: flex; gap: 8px; align-items: baseline; margin-bottom: 6px; font-size: 0.85rem; }
    .author { color: #f2f3f5; font-weight: 700; }
    .uid, time { color: #949ba4; }
    .body { margin: 0; white-space: pre-wrap; word-break: break-word; font-family: inherit; font-size: 0.95rem; }
    .attachments { margin: 8px 0 0; padding-left: 18px; font-size: 0.85rem; }
    .attachments a { color: #00a8fc; }
  </style>
</head>
<body>
  <div class="container">
    <section class="meta">
      <h1>Ticket #${meta.ticketId} — ${escapeHtml(meta.subject)}</h1>
      <dl>
        <dt>Serveur</dt><dd>${escapeHtml(meta.guildName)}</dd>
        <dt>Catégorie</dt><dd>${escapeHtml(meta.category)}</dd>
        <dt>Ouvert par</dt><dd>${escapeHtml(meta.openedByTag)} (${
    escapeHtml(meta.openedAtIso)
  })</dd>
        <dt>Pris en charge par</dt><dd>${escapeHtml(meta.claimedByTag ?? "Non assigné")}</dd>
        <dt>Fermé par</dt><dd>${escapeHtml(meta.closedByTag)} (${escapeHtml(meta.closedAtIso)})</dd>
        <dt>Motif</dt><dd>${escapeHtml(meta.closeReason || "Aucun motif spécifié")}</dd>
      </dl>
    </section>
    <main>${rows}</main>
  </div>
</body>
</html>`;
}
