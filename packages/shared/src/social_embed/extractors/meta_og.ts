import type { ExtractedMedia, ExtractedSocialPost } from "../types.ts";

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function extractMetaContent(html: string, key: string): string | undefined {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const r1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`,
    "i",
  );
  const r2 = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
    "i",
  );
  const match = html.match(r1) ?? html.match(r2);
  return match?.[1] ? decodeHtmlEntities(match[1]).trim() : undefined;
}

/**
 * Extrait une publication publique Instagram ou Threads via les balises OpenGraph publiques.
 * Retourne `undefined` sans erreur si la publication est derrière un mur de connexion ou privée.
 */
export async function extractMetaOpenGraphPost(
  platform: "instagram" | "threads",
  cleanUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<ExtractedSocialPost | undefined> {
  const res = await fetchFn(cleanUrl, {
    redirect: "follow",
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
      Accept: "text/html,application/xhtml+xml",
    },
  }).catch(() => undefined);

  if (!res || !res.ok) return undefined;
  const html = await res.text().catch(() => "");
  if (!html) return undefined;

  const ogTitle = extractMetaContent(html, "og:title") ??
    extractMetaContent(html, "twitter:title");
  const ogDesc = extractMetaContent(html, "og:description") ??
    extractMetaContent(html, "description") ?? "";
  const ogImage = extractMetaContent(html, "og:image");
  const ogVideo = extractMetaContent(html, "og:video:secure_url") ??
    extractMetaContent(html, "og:video");
  const ogUrl = extractMetaContent(html, "og:url") ?? cleanUrl;

  if (!ogTitle && !ogDesc && !ogImage && !ogVideo) {
    return undefined;
  }

  // Ignorer les pages génériques de connexion Meta
  if (ogTitle && /^(login|log in|se connecter)/i.test(ogTitle)) {
    return undefined;
  }

  const media: ExtractedMedia[] = [];
  if (ogVideo) {
    media.push({
      kind: "video",
      url: ogVideo,
      thumbnailUrl: ogImage,
      mimeType: "video/mp4",
    });
  } else if (ogImage) {
    media.push({
      kind: "image",
      url: ogImage,
    });
  }

  const authorName = ogTitle?.replace(/\s+on\s+(Instagram|Threads).*$/i, "").trim() ||
    (platform === "instagram" ? "Instagram" : "Threads");

  return {
    platform,
    canonicalUrl: ogUrl,
    authorName,
    text: ogDesc,
    media,
  };
}
