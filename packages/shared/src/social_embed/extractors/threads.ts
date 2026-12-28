import type { ExtractedMedia, ExtractedSocialPost } from "../types.ts";
import {
  decodeHtmlEntities,
  extractMetaContent,
  parseCompactNumber,
  parseInstagramDescription,
} from "./meta_og.ts";

const FACEBOOK_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

interface ThreadsOEmbedResponse {
  author_name?: string;
  author_url?: string;
  html?: string;
  thumbnail_url?: string;
}

async function extractViaThreadsOEmbed(
  cleanUrl: string,
  threadsAppToken: string,
  fetchFn: typeof fetch,
): Promise<ExtractedSocialPost | undefined> {
  const endpoint = `https://graph.threads.net/v1.0/oembed?url=${
    encodeURIComponent(cleanUrl)
  }&access_token=${encodeURIComponent(threadsAppToken)}`;
  const res = await fetchFn(endpoint, {
    headers: { Accept: "application/json" },
  }).catch(() => undefined);
  if (!res?.ok) return undefined;

  const data = (await res.json().catch(() => undefined)) as ThreadsOEmbedResponse | undefined;
  if (!data || (!data.author_name && !data.html)) return undefined;

  const handleMatch = data.author_url?.match(/threads\.(?:net|com)\/@?([A-Za-z0-9_.]+)/i);
  const handle = handleMatch?.[1];
  const pMatch = data.html?.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
  const cleanText = pMatch?.[1]
    ? decodeHtmlEntities(pMatch[1].replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim()
    : "";

  const media: ExtractedMedia[] = [];
  if (data.thumbnail_url) {
    media.push({ kind: "image", url: data.thumbnail_url });
  }

  return {
    platform: "threads",
    canonicalUrl: cleanUrl,
    authorName: data.author_name ?? handle ?? "Threads",
    authorHandle: handle,
    text: cleanText,
    media,
  };
}

/**
 * Extrait une publication Threads via une chaîne à 3 niveaux :
 * 1. API officielle Threads `graph.threads.net/v1.0/oembed` (si `threadsAppToken` est configuré)
 * 2. Endpoint public `/embed` sur `threads.net`
 * 3. Page canonique avec User-Agent `facebookexternalhit/1.1` + OpenGraph.
 */
export async function extractThreadsPost(
  cleanUrl: string,
  fetchFn: typeof fetch = fetch,
  options?: { threadsAppToken?: string },
): Promise<ExtractedSocialPost | undefined> {
  const normalizedBase = cleanUrl.replace(/threads\.com/i, "threads.net").replace(/\/+$/, "");

  if (options?.threadsAppToken) {
    const official = await extractViaThreadsOEmbed(
      normalizedBase,
      options.threadsAppToken,
      fetchFn,
    );
    if (official) return official;
  }

  const embedEndpoint = `${normalizedBase}/embed`;

  // Niveau 2 : endpoint /embed
  const embedRes = await fetchFn(embedEndpoint, {
    redirect: "follow",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml",
    },
  }).catch(() => undefined);

  if (embedRes?.ok) {
    const html = await embedRes.text().catch(() => "");
    if (html && !/^(login|log in|se connecter)/i.test(extractMetaContent(html, "og:title") ?? "")) {
      const handleMatch = normalizedBase.match(/threads\.net\/@?([A-Za-z0-9_.]+)\/post\//i);
      const handle = handleMatch?.[1];
      const textMatch = html.match(/class="BodyTextContainer"[^>]*>([\s\S]*?)<\/div>/i) ??
        html.match(/<span[^>]*dir="auto"[^>]*>([\s\S]*?)<\/span>/i);
      const rawText = textMatch?.[1]
        ? decodeHtmlEntities(textMatch[1].replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""))
          .trim()
        : undefined;
      const videoMatch = html.match(/<video[^>]+src="([^"]+)"/i) ??
        html.match(/"video_url"\s*:\s*"(https:[^"]+)"/);
      const videoUrl = videoMatch?.[1]
        ? decodeHtmlEntities(videoMatch[1].replace(/\\u0026/g, "&").replace(/\\\//g, "/"))
        : undefined;
      const imgMatch = html.match(/class="MediaImage"[^>]+src="([^"]+)"/i) ??
        html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i);
      const imageUrl = imgMatch?.[1] ? decodeHtmlEntities(imgMatch[1]) : undefined;

      if (rawText || videoUrl || imageUrl) {
        const media: ExtractedMedia[] = [];
        if (videoUrl) {
          media.push({
            kind: "video",
            url: videoUrl,
            thumbnailUrl: imageUrl,
            mimeType: "video/mp4",
          });
        } else if (imageUrl) {
          media.push({ kind: "image", url: imageUrl });
        }

        const likesMatch = html.match(/([0-9.,KMBkmb]+)\s*(?:likes?|J'aime)/i);
        const repliesMatch = html.match(/([0-9.,KMBkmb]+)\s*(?:replies|réponses?)/i);
        const likes = likesMatch ? parseCompactNumber(likesMatch[1]) : undefined;
        const replies = repliesMatch ? parseCompactNumber(repliesMatch[1]) : undefined;

        return {
          platform: "threads",
          canonicalUrl: normalizedBase,
          authorName: handle ?? "Threads",
          authorHandle: handle,
          text: rawText ?? "",
          stats: (likes !== undefined || replies !== undefined) ? { likes, replies } : undefined,
          media,
        };
      }
    }
  }

  // Niveau 3 : Requête OpenGraph avec facebookexternalhit/1.1
  const res = await fetchFn(normalizedBase, {
    redirect: "follow",
    headers: {
      "User-Agent": FACEBOOK_UA,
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
  const ogUrl = extractMetaContent(html, "og:url") ?? normalizedBase;

  if (!ogTitle && !ogDesc && !ogImage && !ogVideo) return undefined;
  if (ogTitle && /^(login|log in|se connecter|threads)/i.test(ogTitle) && !ogDesc) {
    return undefined;
  }

  const parsed = parseInstagramDescription(ogDesc);
  const handleMatch = ogUrl.match(/threads\.(?:net|com)\/@?([A-Za-z0-9_.]+)/i);
  const authorHandle = parsed.handle ?? handleMatch?.[1];
  const authorName = ogTitle
    ?.replace(/\s*\(@[^)]+\)\s*on\s*Threads[\s\S]*$/i, "")
    .replace(/\s+on\s+Threads[\s\S]*$/i, "")
    .trim() || authorHandle || "Threads";

  const media: ExtractedMedia[] = [];
  if (ogVideo) {
    media.push({ kind: "video", url: ogVideo, thumbnailUrl: ogImage, mimeType: "video/mp4" });
  } else if (ogImage) {
    media.push({ kind: "image", url: ogImage });
  }

  return {
    platform: "threads",
    canonicalUrl: ogUrl,
    authorName,
    authorHandle,
    text: parsed.caption,
    stats: (parsed.likes !== undefined || parsed.comments !== undefined)
      ? { likes: parsed.likes, replies: parsed.comments }
      : undefined,
    media,
    createdAtIso: parsed.createdAtIso,
  };
}
