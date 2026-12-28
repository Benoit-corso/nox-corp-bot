import type { Logger } from "../../logger.ts";
import type { ExtractedMedia, ExtractedSocialPost } from "../types.ts";
import { decodeHtmlEntities, extractMetaContent, parseCompactNumber } from "./meta_og.ts";

const DISCORDBOT_UA = "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)";
const FACEBOOK_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";
const TWITTERBOT_UA = "Twitterbot/1.0";
const CURL_UA = "curl/8.5.0";

const LOGIN_WALL_PATTERN =
  /(log in|log into facebook|sign up|se connecter|connexion|connectez-vous|inscrivez-vous|voir les publications|see posts,\s*photos and more on facebook|create new account|créer un nouveau compte|explore the things you love|connect with friends|vous devez vous connecter|must log in|content isn't available|ce contenu n['’]est pas disponible|checkpoint)/i;

const STATIC_FB_IMAGE_PATTERN = /(?:rsrc\.php|fb_icon|facebook_logo|static\.xx\.fbcdn\.net\/rsrc)/i;

const ROOT_FB_URL_PATTERN = /^https?:\/\/(?:www\.|m\.|mbasic\.)?facebook\.com\/?$/i;

interface MetaOEmbedResponse {
  author_name?: string;
  author_url?: string;
  html?: string;
  thumbnail_url?: string;
}

interface MetaGraphErrorBody {
  error?: {
    message?: string;
    code?: number;
  };
}

function unescapeFbJsonUrl(raw: string): string {
  return raw.replace(/\\u0026/g, "&").replace(/\\\//g, "/");
}

async function extractViaMetaGraphOEmbed(
  cleanUrl: string,
  token: string,
  fetchFn: typeof fetch,
  logger?: Logger,
): Promise<ExtractedSocialPost | undefined> {
  const isVideo = /\/(reel|reels|watch|videos)\b|fb\.watch/i.test(cleanUrl);
  const endpointKind = isVideo ? "oembed_video" : "oembed_post";
  const endpoint = `https://graph.facebook.com/v22.0/${endpointKind}?url=${
    encodeURIComponent(cleanUrl)
  }&omitscript=true&access_token=${encodeURIComponent(token)}`;

  const res = await fetchFn(endpoint, {
    signal: fetchFn === fetch ? AbortSignal.timeout(8_000) : undefined,
    headers: { Accept: "application/json" },
  }).catch(() => undefined);

  if (!res) return undefined;
  if (!res.ok) {
    const errBody = (await res.json().catch(() => undefined)) as MetaGraphErrorBody | undefined;
    logger?.warn("Meta Graph oEmbed error", {
      endpointKind,
      status: res.status,
      code: errBody?.error?.code,
      message: errBody?.error?.message,
    });
    return undefined;
  }

  const data = (await res.json().catch(() => undefined)) as MetaOEmbedResponse | undefined;
  if (!data) return undefined;

  const pMatch = data.html?.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
  const cleanText = pMatch?.[1]
    ? decodeHtmlEntities(pMatch[1].replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim()
    : "";

  const media: ExtractedMedia[] = [];
  if (data.thumbnail_url && !STATIC_FB_IMAGE_PATTERN.test(data.thumbnail_url)) {
    media.push({ kind: "image", url: data.thumbnail_url });
  }

  const hasAuthor = Boolean(data.author_name && !/^facebook$/i.test(data.author_name.trim()));
  if (!cleanText && media.length === 0 && !hasAuthor) {
    return undefined;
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

function isLoginOrRootUrl(url: string | undefined): boolean {
  if (!url) return false;
  return /\/(?:login|checkpoint)\b/i.test(url) || ROOT_FB_URL_PATTERN.test(url.trim());
}

function extractEmbeddedJsonMedia(html: string): ExtractedMedia[] {
  const media: ExtractedMedia[] = [];
  const seen = new Set<string>();

  const hdVideoMatch = html.match(/"playable_url_quality_hd"\s*:\s*"(https:[^"]+)"/);
  const sdVideoMatch = html.match(/"playable_url"\s*:\s*"(https:[^"]+)"/);
  const videoUrl = hdVideoMatch?.[1] ?? sdVideoMatch?.[1];
  if (videoUrl) {
    const clean = unescapeFbJsonUrl(videoUrl);
    seen.add(clean);
    media.push({ kind: "video", url: clean, mimeType: "video/mp4" });
  }

  for (const m of html.matchAll(/"photo_image"\s*:\s*\{\s*"uri"\s*:\s*"(https:[^"]+)"/g)) {
    const clean = unescapeFbJsonUrl(m[1]);
    if (!seen.has(clean) && !STATIC_FB_IMAGE_PATTERN.test(clean)) {
      seen.add(clean);
      media.push({ kind: "image", url: clean });
      if (media.length >= 10) break;
    }
  }

  return media;
}

function parseFacebookHtml(
  html: string,
  cleanUrl: string,
  resUrl?: string,
): ExtractedSocialPost | undefined {
  if (isLoginOrRootUrl(resUrl)) return undefined;

  const ogTitle = extractMetaContent(html, "og:title") ??
    extractMetaContent(html, "twitter:title");
  const ogDesc = extractMetaContent(html, "og:description") ??
    extractMetaContent(html, "description") ?? "";
  const rawOgImages = extractAllMetaContents(html, "og:image");
  const ogImages = rawOgImages.filter((img) => !STATIC_FB_IMAGE_PATTERN.test(img));
  const ogImage = ogImages[0];
  const ogVideo = extractMetaContent(html, "og:video:secure_url") ??
    extractMetaContent(html, "og:video");
  const rawOgUrl = extractMetaContent(html, "og:url");

  if (isLoginOrRootUrl(rawOgUrl)) return undefined;
  if (ogTitle && LOGIN_WALL_PATTERN.test(ogTitle)) return undefined;
  if (ogDesc && LOGIN_WALL_PATTERN.test(ogDesc)) return undefined;

  const isGenericTitle = !ogTitle || /^facebook$/i.test(ogTitle.trim());
  if (isGenericTitle && !ogDesc.trim() && ogImages.length === 0 && !ogVideo) {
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

  let media: ExtractedMedia[] = [];
  if (ogVideo) {
    media.push({ kind: "video", url: ogVideo, thumbnailUrl: ogImage, mimeType: "video/mp4" });
  } else if (ogImages.length > 0) {
    for (const imgUrl of ogImages.slice(0, 10)) {
      media.push({ kind: "image", url: imgUrl });
    }
  } else {
    media = extractEmbeddedJsonMedia(html);
  }

  if (isGenericTitle && !cleanText && media.length === 0) {
    return undefined;
  }

  const authorName = ogTitle?.replace(/\s*[|-]\s*Facebook$/i, "").trim() || "Facebook";
  const canonicalUrl = rawOgUrl && !isLoginOrRootUrl(rawOgUrl) ? rawOgUrl : cleanUrl;

  return {
    platform: "facebook",
    canonicalUrl,
    authorName,
    text: cleanText,
    stats: (likes !== undefined || replies !== undefined || reposts !== undefined)
      ? { likes, replies, reposts }
      : undefined,
    media,
  };
}

async function fetchFacebookCandidate(
  targetUrl: string,
  ua: string,
  cleanUrl: string,
  fetchFn: typeof fetch,
): Promise<ExtractedSocialPost | undefined> {
  const res = await fetchFn(targetUrl, {
    redirect: "follow",
    signal: fetchFn === fetch ? AbortSignal.timeout(8_000) : undefined,
    headers: {
      "User-Agent": ua,
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7",
      "Sec-Fetch-Mode": "navigate",
    },
  }).catch(() => undefined);

  if (!res || !res.ok) return undefined;
  const html = await res.text().catch(() => "");
  if (!html) return undefined;

  return parseFacebookHtml(html, cleanUrl, res.url);
}

/**
 * Extrait une publication publique Facebook :
 * 1. API officielle Meta Graph `v22.0` (`oembed_post` / `oembed_video`, si token configuré)
 * 2. OpenGraph multi-UA (`Discordbot/2.0`, `facebookexternalhit/1.1`, `Twitterbot/1.0`, `curl/8.5.0`)
 *    avec rejet strict des murs de connexion et repli `mbasic.facebook.com`.
 */
export async function extractFacebookPost(
  cleanUrl: string,
  fetchFn: typeof fetch = fetch,
  options?: { metaAppToken?: string; metaAccessToken?: string; logger?: Logger },
): Promise<ExtractedSocialPost | undefined> {
  const graphToken = options?.metaAccessToken ?? options?.metaAppToken;
  if (graphToken) {
    const graphPost = await extractViaMetaGraphOEmbed(
      cleanUrl,
      graphToken,
      fetchFn,
      options?.logger,
    );
    if (graphPost) return graphPost;
  }

  for (const ua of [DISCORDBOT_UA, FACEBOOK_UA, TWITTERBOT_UA, CURL_UA]) {
    const parsed = await fetchFacebookCandidate(cleanUrl, ua, cleanUrl, fetchFn);
    if (parsed) return parsed;
  }

  // Repli ultime via mbasic.facebook.com pour les URLs www/m.facebook.com bloquées par JS/login wall
  try {
    const parsedUrl = new URL(cleanUrl);
    if (/^(?:www\.|m\.)?facebook\.com$/i.test(parsedUrl.hostname)) {
      parsedUrl.hostname = "mbasic.facebook.com";
      const mbasicUrl = parsedUrl.toString();
      for (const ua of [CURL_UA, DISCORDBOT_UA]) {
        const parsed = await fetchFacebookCandidate(mbasicUrl, ua, cleanUrl, fetchFn);
        if (parsed) return parsed;
      }
    }
  } catch {
    // URL invalide ignorée
  }

  options?.logger?.warn("Facebook extraction failed across all tiers", { url: cleanUrl });
  return undefined;
}
