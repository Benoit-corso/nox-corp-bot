import type { ExtractedMedia, ExtractedSocialPost } from "../types.ts";
import { extractMetaContent, parseCompactNumber } from "./meta_og.ts";

const FACEBOOK_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

/**
 * Extrait une publication publique Facebook (posts, reels, vidéos, liens `fb.watch` / `/share/`)
 * via OpenGraph avec résolution de redirections et User-Agent `facebookexternalhit/1.1`.
 */
export async function extractFacebookPost(
  cleanUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<ExtractedSocialPost | undefined> {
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
  if (ogTitle && /^(log in|se connecter|connexion|facebook)$/i.test(ogTitle.trim())) {
    return undefined;
  }

  // Extraire les compteurs éventuels ("1.2K reactions · 45 comments · 12 shares | Texte")
  let likes: number | undefined;
  let replies: number | undefined;
  let reposts: number | undefined;
  let cleanText = ogDesc.trim();

  const statsHeaderMatch = cleanText.match(
    /^((?:[0-9.,\sKMBkmb]+\s+(?:reactions?|likes?|réactions?|J'aime|comments?|commentaires?|shares?|partages?)\s*[·|,]*\s*)+)[|·]\s*([\s\S]*)$/i,
  );
  if (statsHeaderMatch) {
    const header = statsHeaderMatch[1];
    cleanText = statsHeaderMatch[2].trim();
    const likesM = header.match(/([0-9.,KMBkmb]+)\s+(?:reactions?|likes?|réactions?|J'aime)/i);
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
