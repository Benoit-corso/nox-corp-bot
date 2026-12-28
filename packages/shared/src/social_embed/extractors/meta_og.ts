import type { ExtractedMedia, ExtractedSocialPost } from "../types.ts";

export function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

export function extractMetaContent(html: string, key: string): string | undefined {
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
 * Convertit un compteur texte (`3,454`, `22K`, `1,2M`) en entier.
 */
export function parseCompactNumber(raw: string): number | undefined {
  const cleaned = raw.trim().replace(/\s+/g, "");
  const suffixMatch = cleaned.match(/^([0-9][0-9.,]*)\s*([kKmMbB])?$/);
  if (!suffixMatch) return undefined;

  const numStr = suffixMatch[1];
  const suffix = suffixMatch[2]?.toUpperCase();

  let normalized: number;
  if (suffix) {
    normalized = Number(numStr.replace(",", "."));
    if (suffix === "K") normalized *= 1_000;
    else if (suffix === "M") normalized *= 1_000_000;
    else if (suffix === "B") normalized *= 1_000_000_000;
  } else {
    normalized = Number(numStr.replace(/[.,](?=\d{3}(?:$|[.,]))/g, "").replace(",", "."));
  }

  return Number.isFinite(normalized) ? Math.round(normalized) : undefined;
}

interface ParsedInstagramDescription {
  likes?: number;
  comments?: number;
  handle?: string;
  createdAtIso?: string;
  caption: string;
}

/**
 * Parse le préfixe structuré d'Instagram dans `og:description` (avec ou sans légende) :
 * - `3,454 likes, 25 comments - laprovence on December 26, 2026: "Texte..."`
 * - `22K likes, 566 comments - jlmelenchon on December 26, 2026`
 */
export function parseInstagramDescription(rawDesc: string): ParsedInstagramDescription {
  const trimmed = rawDesc.trim();
  const enMatch = trimmed.match(
    /^([0-9.,\sKMBkmb]+)\s+likes?(?:,\s*([0-9.,\sKMBkmb]+)\s+comments?)?\s*[-–—]\s*([A-Za-z0-9_.]+)(?:\s+on\s+([^:]+))?(?::\s*([\s\S]*))?$/i,
  );
  if (enMatch) {
    const likes = parseCompactNumber(enMatch[1]);
    const comments = enMatch[2] ? parseCompactNumber(enMatch[2]) : undefined;
    const handle = enMatch[3];
    const datePart = enMatch[4]?.replace(/\.+$/, "").trim();
    let createdAtIso: string | undefined;
    if (datePart) {
      const parsed = new Date(datePart);
      if (!Number.isNaN(parsed.getTime())) createdAtIso = parsed.toISOString();
    }
    const caption = enMatch[5] ? stripOuterQuotes(enMatch[5]) : "";
    return { likes, comments, handle, createdAtIso, caption };
  }

  const frMatch = trimmed.match(
    /^([0-9.,\sKMBkmb]+)\s+J['’]aime(?:,\s*([0-9.,\sKMBkmb]+)\s+commentaires?)?\s*[-–—]\s*([A-Za-z0-9_.]+)(?:\s+le\s+([^:]+))?(?::\s*([\s\S]*))?$/i,
  );
  if (frMatch) {
    const likes = parseCompactNumber(frMatch[1]);
    const comments = frMatch[2] ? parseCompactNumber(frMatch[2]) : undefined;
    const handle = frMatch[3];
    const caption = frMatch[5] ? stripOuterQuotes(frMatch[5]) : "";
    return { likes, comments, handle, caption };
  }

  return { caption: stripOuterQuotes(trimmed) };
}

function stripOuterQuotes(text: string): string {
  const s = text.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("“") && s.endsWith("”"))) {
    return s.slice(1, -1).trim();
  }
  return s.replace(/^["“]/, "").replace(/["”]\.?$/, "").trim();
}

function isCroppedInstagramUrl(url: string): boolean {
  return /\/c\d+\.\d+\.\d+\.\d+\/|\/s\d+x\d+\//i.test(url);
}

async function tryInstagramCaptionedEmbed(
  cleanUrl: string,
  fetchFn: typeof fetch,
): Promise<{ videoUrl?: string; imageUrl?: string; avatarUrl?: string } | undefined> {
  const match = cleanUrl.match(/instagram\.com\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  if (!match) return undefined;
  const kind = match[1].toLowerCase() === "reels" ? "reel" : match[1].toLowerCase();
  const shortcode = match[2];
  const embedUrl = `https://www.instagram.com/${kind}/${shortcode}/embed/captioned/`;

  const res = await fetchFn(embedUrl, {
    redirect: "follow",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml",
    },
  }).catch(() => undefined);
  if (!res || !res.ok) return undefined;

  const html = await res.text().catch(() => "");
  if (!html) return undefined;

  const videoMatch = html.match(/"video_url"\s*:\s*"(https:[^"]+)"/);
  const videoUrl = videoMatch?.[1]
    ? videoMatch[1].replace(/\\u0026/g, "&").replace(/\\\//g, "/")
    : undefined;

  const displayMatch = html.match(/"display_url"\s*:\s*"(https:[^"]+)"/);
  const displayUrl = displayMatch?.[1]
    ? displayMatch[1].replace(/\\u0026/g, "&").replace(/\\\//g, "/")
    : undefined;

  const imgMatch = html.match(/class="EmbeddedMediaImage"[^>]+src="([^"]+)"/i);
  const embeddedImg = imgMatch?.[1] ? decodeHtmlEntities(imgMatch[1]) : undefined;
  const imageUrl = displayUrl ?? embeddedImg;

  const avatarMatch = html.match(/class="Avatar[^"]*"[^>]*>\s*<img[^>]+src="([^"]+)"/i);
  const avatarUrl = avatarMatch?.[1] ? decodeHtmlEntities(avatarMatch[1]) : undefined;

  if (!videoUrl && !imageUrl && !avatarUrl) return undefined;
  return { videoUrl, imageUrl, avatarUrl };
}

async function tryInstagramMediaEndpoint(
  cleanUrl: string,
  fetchFn: typeof fetch,
): Promise<string | undefined> {
  const match = cleanUrl.match(/instagram\.com\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  if (!match) return undefined;
  const kind = match[1].toLowerCase() === "reels" ? "reel" : match[1].toLowerCase();
  const shortcode = match[2];
  const mediaUrl = `https://www.instagram.com/${kind}/${shortcode}/media/?size=l`;

  const res = await fetchFn(mediaUrl, {
    method: "HEAD",
    redirect: "follow",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    },
  }).catch(() => undefined);

  const ct = res?.headers.get("content-type") ?? "";
  if (res?.ok && res.url && ct.startsWith("image/")) {
    return res.url;
  }
  return undefined;
}

async function tryInstagramOEmbed(
  cleanUrl: string,
  metaAppToken: string,
  fetchFn: typeof fetch,
): Promise<ExtractedSocialPost | undefined> {
  const endpoint = `https://graph.facebook.com/v21.0/instagram_oembed?url=${
    encodeURIComponent(cleanUrl)
  }&access_token=${encodeURIComponent(metaAppToken)}`;
  const res = await fetchFn(endpoint, {
    headers: { Accept: "application/json" },
  }).catch(() => undefined);
  if (!res?.ok) return undefined;

  const json = (await res.json().catch(() => undefined)) as {
    author_name?: string;
    title?: string;
    thumbnail_url?: string;
  } | undefined;
  if (!json?.author_name && !json?.thumbnail_url) return undefined;

  return {
    platform: "instagram",
    canonicalUrl: cleanUrl,
    authorName: json.author_name ?? "Instagram",
    text: json.title ?? "",
    media: json.thumbnail_url ? [{ kind: "image", url: json.thumbnail_url }] : [],
  };
}

/**
 * Extrait une publication publique Instagram avec image non recadrée d'origine,
 * stats extraites en barre inférieure et repli officiel `instagram_oembed` si configuré.
 */
export async function extractMetaOpenGraphPost(
  platform: "instagram" | "threads",
  cleanUrl: string,
  fetchFn: typeof fetch = fetch,
  options?: { metaAppToken?: string },
): Promise<ExtractedSocialPost | undefined> {
  const [res, igEmbed] = await Promise.all([
    fetchFn(cleanUrl, {
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
        Accept: "text/html,application/xhtml+xml",
      },
    }).catch(() => undefined),
    platform === "instagram"
      ? tryInstagramCaptionedEmbed(cleanUrl, fetchFn)
      : Promise.resolve(undefined),
  ]);

  if (!res || !res.ok) {
    if (platform === "instagram" && options?.metaAppToken) {
      return await tryInstagramOEmbed(cleanUrl, options.metaAppToken, fetchFn);
    }
    return undefined;
  }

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

  if (!ogTitle && !ogDesc && !ogImage && !ogVideo && !igEmbed) {
    if (platform === "instagram" && options?.metaAppToken) {
      return await tryInstagramOEmbed(cleanUrl, options.metaAppToken, fetchFn);
    }
    return undefined;
  }

  if (ogTitle && /^(login|log in|se connecter)/i.test(ogTitle)) {
    if (platform === "instagram" && options?.metaAppToken) {
      return await tryInstagramOEmbed(cleanUrl, options.metaAppToken, fetchFn);
    }
    return undefined;
  }

  const parsed = parseInstagramDescription(ogDesc);

  let finalImage = igEmbed?.imageUrl;
  if (!finalImage && ogImage) {
    if (platform === "instagram" && isCroppedInstagramUrl(ogImage)) {
      finalImage = (await tryInstagramMediaEndpoint(cleanUrl, fetchFn)) ?? ogImage;
    } else {
      finalImage = ogImage;
    }
  }

  const media: ExtractedMedia[] = [];
  const finalVideo = igEmbed?.videoUrl ?? ogVideo;
  if (finalVideo) {
    media.push({
      kind: "video",
      url: finalVideo,
      thumbnailUrl: finalImage,
      mimeType: "video/mp4",
    });
  } else if (finalImage) {
    media.push({
      kind: "image",
      url: finalImage,
    });
  }

  const authorName = ogTitle
    ?.replace(/\s+on\s+(Instagram|Threads)[\s\S]*$/i, "")
    .replace(/\s+sur\s+(Instagram|Threads)[\s\S]*$/i, "")
    .trim() || (platform === "instagram" ? "Instagram" : "Threads");

  return {
    platform,
    canonicalUrl: ogUrl,
    authorName,
    authorHandle: parsed.handle,
    authorAvatarUrl: igEmbed?.avatarUrl,
    text: parsed.caption,
    stats: (parsed.likes !== undefined || parsed.comments !== undefined)
      ? {
        likes: parsed.likes,
        replies: parsed.comments,
      }
      : undefined,
    media,
    createdAtIso: parsed.createdAtIso,
  };
}
