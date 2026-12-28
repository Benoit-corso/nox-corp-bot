import type { ExtractedMedia, ExtractedSocialPost } from "../types.ts";
import { decodeHtmlEntities, extractMetaContent, parseCompactNumber } from "./meta_og.ts";

const DISCORDBOT_UA = "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)";
const FACEBOOK_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

const LOGIN_WALL_PATTERN =
  /(log in|sign up|se connecter|connexion|connectez-vous|inscrivez-vous|voir les publications|see posts,\s*photos and more on facebook|create new account|créer un nouveau compte)/i;

interface MetaOEmbedResponse {
  author_name?: string;
  author_url?: string;
  html?: string;
  thumbnail_url?: string;
}

async function extractViaMetaGraphOEmbed(
  cleanUrl: string,
  metaAppToken: string,
  fetchFn: typeof fetch,
): Promise<ExtractedSocialPost | undefined> {
  const isVideo = /\/(reel|reels|watch|videos)\b|fb\.watch/i.test(cleanUrl);
  const endpointKind = isVideo ? "oembed_video" : "oembed_post";
  const endpoint = `https://graph.facebook.com/v21.0/${endpointKind}?url=${
    encodeURIComponent(cleanUrl)
  }&omitscript=true&access_token=${encodeURIComponent(metaAppToken)}`;

  const res = await fetchFn(endpoint, {
    signal: fetchFn === fetch ? AbortSignal.timeout(8_000) : undefined,
    headers: { Accept: "application/json" },
  }).catch(() => undefined);
  if (!res?.ok) return undefined;

  const data = (await res.json().catch(() => undefined)) as MetaOEmbedResponse | undefined;
  if (!data || (!data.author_name && !data.html && !data.thumbnail_url)) return undefined;

  const pMatch = data.html?.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
  const cleanText = pMatch?.[1]
    ? decodeHtmlEntities(pMatch[1].replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim()
    : "";

  const media: ExtractedMedia[] = [];
  if (data.thumbnail_url) {
    media.push({ kind: "image", url: data.thumbnail_url });
  }

  return {
    platform: "facebook",
    canonicalUrl: cleanUrl,
    authorName: data.author_name ?? "Facebook",
    text: cleanText,
    media,
  };
}

function extractAllMetaContents(html: string, key: string): string[] {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const r1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`,
    "gi",
  );
  const r2 = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
    "gi",
  );
  const results: string[] = [];
  const seen = new Set<string>();
  for (const regex of [r1, r2]) {
    for (const m of html.matchAll(regex)) {
      const val = m[1] ? decodeHtmlEntities(m[1]).trim() : "";
      if (val && !seen.has(val)) {
        seen.add(val);
        results.push(val);
      }
    }
  }
  return results;
}

function parseFacebookHtml(
  html: string,
  fallbackUrl: string,
): ExtractedSocialPost | undefined {
  const ogTitle = extractMetaContent(html, "og:title") ??
    extractMetaContent(html, "twitter:title");
  const ogDesc = extractMetaContent(html, "og:description") ??
    extractMetaContent(html, "description") ?? "";
  const ogImages = extractAllMetaContents(html, "og:image");
  const ogImage = ogImages[0];
  const ogVideo = extractMetaContent(html, "og:video:secure_url") ??
    extractMetaContent(html, "og:video");
  const ogUrl = extractMetaContent(html, "og:url") ?? fallbackUrl;

  if (!ogTitle && !ogDesc && ogImages.length === 0 && !ogVideo) return undefined;

  // Rejeter strictement les pages génériques "Facebook" ou murs de connexion
  if (
    (ogTitle && (LOGIN_WALL_PATTERN.test(ogTitle) || /^facebook$/i.test(ogTitle.trim()))) ||
    (ogDesc && LOGIN_WALL_PATTERN.test(ogDesc)) ||
    (ogUrl && /\/login/i.test(ogUrl))
  ) {
    if (!ogDesc && ogImages.length === 0 && !ogVideo) return undefined;
    if (LOGIN_WALL_PATTERN.test(ogTitle ?? "") || LOGIN_WALL_PATTERN.test(ogDesc)) {
      return undefined;
    }
    if (
      /^facebook$/i.test((ogTitle ?? "").trim()) && !ogDesc && ogImages.length === 0 && !ogVideo
    ) {
      return undefined;
    }
  }

  let likes: number | undefined;
  let replies: number | undefined;
  let reposts: number | undefined;
  let cleanText = ogDesc.trim();

  const statsHeaderMatch = cleanText.match(
    /^((?:[0-9.,\sKMBkmb]+\s+(?:reactions?|likes?|réactions?|J['’]aime|comments?|commentaires?|shares?|partages?)\s*[·|,]*\s*)+)[|·]\s*([\s\S]*)$/i,
  );
  if (statsHeaderMatch) {
    const header = statsHeaderMatch[1];
    cleanText = statsHeaderMatch[2].trim();
    const likesM = header.match(/([0-9.,KMBkmb]+)\s+(?:reactions?|likes?|réactions?|J['’]aime)/i);
    const commentsM = header.match(/([0-9.,KMBkmb]+)\s+(?:comments?|commentaires?)/i);
    const sharesM = header.match(/([0-9.,KMBkmb]+)\s+(?:shares?|partages?)/i);
    if (likesM) likes = parseCompactNumber(likesM[1]);
    if (commentsM) replies = parseCompactNumber(commentsM[1]);
    if (sharesM) reposts = parseCompactNumber(sharesM[1]);
  }

  const media: ExtractedMedia[] = [];
  if (ogVideo) {
    media.push({ kind: "video", url: ogVideo, thumbnailUrl: ogImage, mimeType: "video/mp4" });
  } else if (ogImages.length > 0) {
    for (const imgUrl of ogImages.slice(0, 10)) {
      media.push({ kind: "image", url: imgUrl });
    }
  }

  const authorName = ogTitle?.replace(/\s*[|-]\s*Facebook$/i, "").trim() || "Facebook";

  return {
    platform: "facebook",
    canonicalUrl: ogUrl,
    authorName,
    text: cleanText,
    stats: (likes !== undefined || replies !== undefined || reposts !== undefined)
      ? { likes, replies, reposts }
      : undefined,
    media,
  };
}

/**
 * Extrait une publication publique Facebook :
 * 1. API officielle Meta Graph `oembed_post` / `oembed_video` (si `metaAppToken` est configuré)
 * 2. OpenGraph avec `Discordbot/2.0`, puis `facebookexternalhit/1.1` en repli (avec rejet des murs de connexion).
 */
export async function extractFacebookPost(
  cleanUrl: string,
  fetchFn: typeof fetch = fetch,
  options?: { metaAppToken?: string },
): Promise<ExtractedSocialPost | undefined> {
  if (options?.metaAppToken) {
    const graphPost = await extractViaMetaGraphOEmbed(cleanUrl, options.metaAppToken, fetchFn);
    if (graphPost) return graphPost;
  }

  for (const ua of [DISCORDBOT_UA, FACEBOOK_UA]) {
    const res = await fetchFn(cleanUrl, {
      redirect: "follow",
      signal: fetchFn === fetch ? AbortSignal.timeout(8_000) : undefined,
      headers: {
        "User-Agent": ua,
        Accept: "text/html,application/xhtml+xml",
      },
    }).catch(() => undefined);

    if (!res || !res.ok) continue;
    const html = await res.text().catch(() => "");
    if (!html) continue;

    const parsed = parseFacebookHtml(html, res.url || cleanUrl);
    if (parsed) return parsed;
  }

  return undefined;
}
