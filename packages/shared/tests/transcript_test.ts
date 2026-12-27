import { assert, assertEquals } from "@std/assert";
import {
  generateTicketTranscriptHtml,
  generateTicketTranscriptMarkdown,
  type TranscriptMessage,
} from "../src/tickets/transcript.ts";

const sampleMessages: TranscriptMessage[] = [
  {
    id: "1",
    authorId: "1001",
    authorTag: "EvilUser<script>alert(1)</script>",
    content: 'Bonjour, j\'ai un souci avec <img src=x onerror="alert(2)"> & OAuth',
    createdAtIso: "2026-12-27T10:00:00.000Z",
    attachments: ["https://cdn.discordapp.com/attachments/1/2/capture.png"],
  },
  {
    id: "2",
    authorId: "2002",
    authorTag: "ModNox",
    content: "Je prends le ticket en charge !",
    createdAtIso: "2026-12-27T10:02:00.000Z",
    attachments: [],
  },
];

Deno.test("tickets/transcript - generates clean Markdown summary and message history", () => {
  const md = generateTicketTranscriptMarkdown(
    {
      ticketId: 42,
      guildName: "Serveur Nox",
      category: "support",
      subject: "Problème vérification X",
      openedByTag: "User#0001",
      claimedByTag: "ModNox",
      closedByTag: "ModNox",
      closeReason: "Résolu avec succès",
      openedAtIso: "2026-12-27T09:59:00.000Z",
      closedAtIso: "2026-12-27T10:05:00.000Z",
    },
    sampleMessages,
  );

  assert(md.includes("# Transcript Ticket #42"));
  assert(md.includes("Problème vérification X"));
  assert(md.includes("capture.png"));
  assert(md.includes("Résolu avec succès"));
});

Deno.test("tickets/transcript - generates standalone HTML and strictly escapes all XSS payloads", () => {
  const html = generateTicketTranscriptHtml(
    {
      ticketId: 42,
      guildName: 'Guild "<script>"',
      category: "support",
      subject: "Test <b>XSS</b>",
      openedByTag: "User",
      closedByTag: "ModNox",
      closeReason: "Fermé",
      openedAtIso: "2026-12-27T09:59:00.000Z",
      closedAtIso: "2026-12-27T10:05:00.000Z",
    },
    sampleMessages,
  );

  assert(html.startsWith("<!DOCTYPE html>"));
  assertEquals(html.includes("<script>"), false);
  assertEquals(html.includes('<img src=x onerror="alert(2)">'), false);
  assert(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert(html.includes("&lt;img src=x onerror=&quot;alert(2)&quot;&gt;"));
});
