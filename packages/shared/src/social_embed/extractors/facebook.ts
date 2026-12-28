import type { ExtractedMedia, ExtractedSocialPost } from "../types.ts";
import { decodeHtmlEntities, extractMetaContent, parseCompactNumber } from "./meta_og.ts";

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

/**
 * Extrait une publication publique Facebook :
 * 1. API officielle Meta Graph `oembed_post` / `oembed_video` (si `metaAppToken` est configuré)
 * 2. OpenGraph avec `facebookexternalhit/1.1` et rejet strict des pages de connexion (login wall).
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

  const res = await fetchFn(cleanUrl, {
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
  const ogUrl = extractMetaContent(html, "og:url") ?? res.url ?? cleanUrl;

  if (!ogTitle && !ogDesc && !ogImage && !ogVideo) return undefined;

  // Rejeter strictement les pages "Se connecter à Facebook" / Login wall
  if (
    (ogTitle && LOGIN_WALL_PATTERN.test(ogTitle)) ||
    (ogDesc && LOGIN_WALL_PATTERN.test(ogDesc)) ||
    (ogUrl && /\/login/i.test(ogUrl))
  ) {
    return undefined;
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
  } else if (ogImage) {
    media.push({ kind: "image", url: ogImage });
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
