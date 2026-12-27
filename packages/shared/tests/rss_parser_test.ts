import { assertEquals } from "@std/assert";
import { computeFeedItemHash, parseSyndicationFeed } from "../src/news/rss_parser.ts";

Deno.test("news/rss_parser - parses RSS 2.0 feeds including CDATA and entities", async () => {
  const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0">
    <channel>
      <title>Deno News</title>
      <item>
        <guid>deno-2-9-10</guid>
        <title><![CDATA[Deno 2.9.10 & Performance]]></title>
        <link>https://deno.com/blog/v2.9.10</link>
        <description><![CDATA[<p>Nouvelle mise à jour <b>rapide</b> !</p>]]></description>
        <pubDate>Sun, 27 Dec 2026 09:00:00 GMT</pubDate>
      </item>
    </channel>
  </rss>`;

  const parsed = parseSyndicationFeed(rssXml);
  assertEquals(parsed.feedTitle, "Deno News");
  assertEquals(parsed.items.length, 1);
  assertEquals(parsed.items[0].title, "Deno 2.9.10 & Performance");
  assertEquals(parsed.items[0].url, "https://deno.com/blog/v2.9.10");
  assertEquals(parsed.items[0].summary, "Nouvelle mise à jour rapide !");

  const h1 = await computeFeedItemHash(parsed.items[0]);
  const h2 = await computeFeedItemHash(parsed.items[0]);
  assertEquals(h1, h2);
  assertEquals(h1.length, 64);
});

Deno.test("news/rss_parser - parses Atom feeds cleanly", () => {
  const atomXml = `<?xml version="1.0" encoding="utf-8"?>
  <feed xmlns="http://www.w3.org/2005/Atom">
    <title>Security Advisories</title>
    <entry>
      <id>urn:uuid:1225c695-cfb8-4ebb-aaaa-80da344efa6a</id>
      <title>Patch Critique OAuth</title>
      <link rel="alternate" href="https://example.org/advisories/1" />
      <updated>2026-12-27T08:30:00Z</updated>
      <summary>Détails de la mise à jour de sécurité.</summary>
    </entry>
  </feed>`;

  const parsed = parseSyndicationFeed(atomXml);
  assertEquals(parsed.feedTitle, "Security Advisories");
  assertEquals(parsed.items.length, 1);
  assertEquals(parsed.items[0].guid, "urn:uuid:1225c695-cfb8-4ebb-aaaa-80da344efa6a");
  assertEquals(parsed.items[0].url, "https://example.org/advisories/1");
  assertEquals(parsed.items[0].summary, "Détails de la mise à jour de sécurité.");
});
