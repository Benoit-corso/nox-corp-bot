import { bytesToHex } from "../crypto.ts";

export interface SyndicationItem {
  guid: string;
  title: string;
  url: string;
  summary: string;
  publishedAtIso?: string;
}

export interface ParsedSyndicationFeed {
  feedTitle: string;
  items: SyndicationItem[];
}

function unwrapCdataAndClean(raw: string): string {
  const withoutCdata = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1");
  const withoutHtml = withoutCdata.replace(/<[^>]+>/g, " ");
  return withoutHtml
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(xmlBlock: string, tagName: string): string | undefined {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = xmlBlock.match(regex);
  return match ? unwrapCdataAndClean(match[1]) : undefined;
}

/**
 * Parse un flux XML RSS 2.0 ou Atom 1.0 sans dépendance externe lourde.
 */
export function parseSyndicationFeed(xml: string): ParsedSyndicationFeed {
  const isAtom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);

  if (isAtom) {
    const headerPart = xml.split(/<entry[\s>]/i)[0] ?? xml;
    const feedTitle = extractTag(headerPart, "title") ?? "Flux Atom";
    const entryMatches = xml.match(/<entry(?:[\s>][\s\S]*?)<\/entry>/gi) ?? [];
    const items: SyndicationItem[] = entryMatches.map((entry) => {
      const title = extractTag(entry, "title") ?? "Sans titre";
      const hrefMatch = entry.match(/<link[^>]*href=["']([^"']+)["'][^>]*>/i);
      const url = hrefMatch?.[1]?.trim() ?? extractTag(entry, "link") ?? "";
      const guid = extractTag(entry, "id") ?? url ?? title;
      const summary = extractTag(entry, "summary") ?? extractTag(entry, "content") ?? "";
      const publishedRaw = extractTag(entry, "published") ?? extractTag(entry, "updated");
      return {
        guid,
        title,
        url,
        summary: summary.slice(0, 500),
        publishedAtIso: publishedRaw,
      };
    });
    return { feedTitle, items };
  }

  const headerPart = xml.split(/<item[\s>]/i)[0] ?? xml;
  const feedTitle = extractTag(headerPart, "title") ?? "Flux RSS";
  const itemMatches = xml.match(/<item(?:[\s>][\s\S]*?)<\/item>/gi) ?? [];
  const items: SyndicationItem[] = itemMatches.map((item) => {
    const title = extractTag(item, "title") ?? "Sans titre";
    const url = extractTag(item, "link") ?? "";
    const guid = extractTag(item, "guid") ?? url ?? title;
    const summary = extractTag(item, "description") ?? "";
    const pubDate = extractTag(item, "pubDate");
    return {
      guid,
      title,
      url,
      summary: summary.slice(0, 500),
      publishedAtIso: pubDate,
    };
  });

  return { feedTitle, items };
}

/**
 * Calcule une empreinte SHA-256 stable pour dédupliquer un article RSS/Atom.
 */
export async function computeFeedItemHash(
  item: Pick<SyndicationItem, "guid" | "url">,
): Promise<string> {
  const key = `${item.guid.trim()}|${item.url.trim()}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return bytesToHex(new Uint8Array(digest));
}
