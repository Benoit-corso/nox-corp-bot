import type { Logger } from "../../logger.ts";
import type { ExtractedMedia, ExtractedSocialPost } from "../types.ts";
import {
  decodeHtmlEntities,
  extractMetaContent,
  extractMetaOpenGraphPost,
  parseCompactNumber,
  parseInstagramDescription,
} from "./meta_og.ts";

const FACEBOOK_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";
const CURL_UA = "curl/8.5.0";
const DISCORDBOT_UA = "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)";
const TWITTERBOT_UA = "Twitterbot/1.0";
const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const GENERIC_THREADS_TITLE = /^(login|log in|se connecter|threads)$/i;

interface ThreadsOEmbedResponse {
  author_name?: string;
  author_url?: string;
  html?: string;
  thumbnail_url?: string;
}

interface ThreadsErrorBody {
  error?: {
    message?: string;
    code?: number;
  };
}

function stripXmtParam(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.searchParams.delete("xmt");
    return u.toString();
  } catch {
    return rawUrl;
  }
}

function cleanEmbedText(rawHtml: string): string {
  return decodeHtmlEntities(
    rawHtml
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  ).trim();
}

function parseEmbedTimestamp(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  // Format Threads /embed : "1:35 AM · Dec 28, 2026"
  const m = raw.trim().match(/^(\d{1,2}:\d{2}\s*[AP]M)\s*[·•]\s*([A-Za-z]+\s+\d{1,2},\s+\d{4})$/i);
  if (m) {
    const parsed = new Date(`${m[2]} ${m[1]} UTC`);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  const fallback = new Date(raw.trim());
  return !Number.isNaN(fallback.getTime()) ? fallback.toISOString() : undefined;
}

function parseActionBarStats(
  html: string,
  targetIdx = -1,
): { likes?: number; replies?: number; reposts?: number } | undefined {
  const containers = [
    ...html.matchAll(/<div\s+class="[^"]*ActionBarContainer[^"]*">([\s\S]*?)<\/div>/gi),
  ];
  if (containers.length > 0) {
    const idx = targetIdx >= 0 && targetIdx < containers.length ? targetIdx : containers.length - 1;
    const targetBar = containers[idx][1];
    const icons = targetBar.split(/<span\s+class="ActionBarIcon">/i).slice(1);
    const counts = icons.map((seg) => {
      const m = seg.match(/class="ActionBarCount"[^>]*>([^<]+)</i);
      return m?.[1] ? parseCompactNumber(m[1]) : undefined;
    });
    const likes = counts[0];
    const replies = counts[1];
    const reposts = counts[2];
    if (likes !== undefined || replies !== undefined || reposts !== undefined) {
      return { likes, replies, reposts };
    }
  }

  // Repli format texte simple ("42 likes · 7 replies")
  const likesMatch = html.match(/([0-9.,KMBkmb]+)\s*(?:likes?|J'aime)/i);
  const repliesMatch = html.match(/([0-9.,KMBkmb]+)\s*(?:replies|réponses?)/i);
  const likes = likesMatch ? parseCompactNumber(likesMatch[1]) : undefined;
  const replies = repliesMatch ? parseCompactNumber(repliesMatch[1]) : undefined;
  if (likes !== undefined || replies !== undefined) {
    return { likes, replies };
  }
  return undefined;
}

function extractMediaFromEmbedSegment(segment: string): ExtractedMedia[] {
  const media: ExtractedMedia[] = [];
  const seen = new Set<string>();

  for (
    const m of segment.matchAll(/<(?:video[^>]+src|source[^>]+src)="([^"]+)"/gi)
  ) {
    const u = decodeHtmlEntities(m[1]);
    if (u.startsWith("http") && !seen.has(u)) {
      seen.add(u);
      media.push({ kind: "video", url: u, mimeType: "video/mp4" });
    }
  }
  for (const m of segment.matchAll(/"video_url"\s*:\s*"(https:[^"]+)"/g)) {
    const u = decodeHtmlEntities(m[1].replace(/\\u0026/g, "&").replace(/\\\//g, "/"));
    if (!seen.has(u)) {
      seen.add(u);
      media.push({ kind: "video", url: u, mimeType: "video/mp4" });
    }
  }

  for (const m of segment.matchAll(/<img[^>]+src="([^"]+)"/gi)) {
    const tag = m[0];
    const u = decodeHtmlEntities(m[1]);
    if (!u.startsWith("http") || seen.has(u)) continue;
    // Exclure les icônes statiques (favicons, UI rsrc.php) et les avatars (-19/ ou 150x150)
    if (/static\.cdninstagram\.com|\/rsrc\.php\//i.test(u)) continue;
    const isMediaImgClass = /class="[^"]*MediaImage[^"]*"/i.test(tag);
    const isAvatarUrl = /\/t51\.\d+-19\//i.test(u) || /_s150x150/i.test(u);
    if (isAvatarUrl && !isMediaImgClass) continue;
    seen.add(u);
    if (media.some((item) => item.kind === "video")) {
      const vid = media.find((item) => item.kind === "video");
      if (vid && !vid.thumbnailUrl) vid.thumbnailUrl = u;
    } else {
      media.push({ kind: "image", url: u });
    }
  }

  return media.slice(0, 10);
}

interface ParsedEmbedBlock {
  handle?: string;
  postUrl?: string;
  text: string;
  media: ExtractedMedia[];
}

function parseEmbedBlock(segment: string): ParsedEmbedBlock {
  const authorMatch = segment.match(/class="AuthorIdentity"[\s\S]{0,600}?<span>([^<]+)<\/span>/i);
  const hrefMatch = segment.match(/class="AuthorIdentity"[^>]*>\s*<a[^>]+href="([^"]+)"/i);
  const decodedHref = hrefMatch?.[1] ? decodeHtmlEntities(hrefMatch[1]) : undefined;
  const hrefHandle = decodedHref?.match(/threads\.(?:net|com)\/@?([A-Za-z0-9_.]+)/i)?.[1];
  const handle = authorMatch?.[1]?.trim() || hrefHandle;

  const textMatch = segment.match(/<div\s+class="BodyTextContainer"[^>]*>([\s\S]*?)<\/div>/i) ??
    segment.match(
      /class="BodyTextContainer"[^>]*>([\s\S]*?)(?=<div\b|<\/div>|<span\s+class="(?:Timestamp|ActionBar)|$)/i,
    ) ??
    segment.match(/<span[^>]*dir="auto"[^>]*>([\s\S]*?)<\/span>/i);
  const text = textMatch?.[1] ? cleanEmbedText(textMatch[1]) : "";
  const media = extractMediaFromEmbedSegment(segment);

  return {
    handle,
    postUrl: decodedHref ? stripXmtParam(decodedHref) : undefined,
    text,
    media,
  };
}

function normalizeIgUrl(rawUrl: string): string | undefined {
  const m = rawUrl.match(/instagram\.com\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  if (!m) return undefined;
  const kind = m[1].toLowerCase() === "reels" ? "reel" : m[1].toLowerCase();
  return `https://www.instagram.com/${kind}/${m[2]}/`;
}

function extractEmbeddedInstagramUrl(html: string): string | undefined {
  // 1. Liens redirigés l.facebook.com/l.php?u=... ou l.threads.net/l.php?u=...
  for (
    const m of html.matchAll(
      /https?:\/\/l\.(?:facebook\.com|threads\.net)\/l\.php\?[^"'\s<>]*\bu=([^&"'\s<>]+)/gi,
    )
  ) {
    try {
      const target = decodeURIComponent(decodeHtmlEntities(m[1]));
      const normalized = normalizeIgUrl(target);
      if (normalized) return normalized;
    } catch {
      // Paramètre u malformé ignoré
    }
  }

  // 2. Lien Instagram direct dans le HTML
  for (
    const m of html.matchAll(
      /https?:\/\/(?:www\.)?instagram\.com\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/gi,
    )
  ) {
    const normalized = normalizeIgUrl(m[0]);
    if (normalized) return normalized;
  }

  return undefined;
}

function extractLinkAttachmentFallback(
  html: string,
): { title?: string; imageUrl?: string; url?: string } | undefined {
  if (!html.includes("LinkAttachment")) return undefined;

  const titleMatch = html.match(/class="LinkAttachmentTitle"[^>]*>([\s\S]*?)<\/div>/i) ??
    html.match(/class="LinkAttachmentTitle"[^>]*>([\s\S]*?)<\/span>/i);
  const title = titleMatch?.[1] ? cleanEmbedText(titleMatch[1]) : undefined;

  const bgMatch = html.match(
    /class="LinkAttachmentImage"[^>]*style="[^"]*background-image:\s*url\((?:&quot;|['"])?(https:[^)"'&]+)(?:&quot;|['"])?\)/i,
  );
  const imageUrl = bgMatch?.[1] ? decodeHtmlEntities(bgMatch[1]) : undefined;

  const hrefMatch = html.match(/class="LinkAttachment"[^>]+href="([^"]+)"/i);
  const url = hrefMatch?.[1] ? decodeHtmlEntities(hrefMatch[1]) : undefined;

  if (!title && !imageUrl) return undefined;
  return { title, imageUrl, url };
}

export function parseThreadsEmbedHtml(
  html: string,
  canonicalUrl: string,
): ExtractedSocialPost | undefined {
  if (!html) return undefined;
  const ogTitle = extractMetaContent(html, "og:title");
  if (ogTitle && /^(login|log in|se connecter)/i.test(ogTitle)) return undefined;

  const noScript = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "");

  const avatars = [
    ...noScript.matchAll(/class="Avatar[^"]*"[\s\S]{0,300}?<img[^>]+src="([^"]+)"/gi),
  ].map((m) => decodeHtmlEntities(m[1]));

  const identityMatches = [...noScript.matchAll(/<div\s+class="AuthorIdentity">/gi)];
  const blocks: ParsedEmbedBlock[] = [];

  if (identityMatches.length >= 2) {
    for (let i = 0; i < identityMatches.length; i++) {
      const start = identityMatches[i].index ?? 0;
      const end = i + 1 < identityMatches.length
        ? (identityMatches[i + 1].index ?? noScript.length)
        : noScript.length;
      blocks.push(parseEmbedBlock(noScript.slice(start, end)));
    }
  } else {
    blocks.push(parseEmbedBlock(noScript));
  }

  const urlHandleMatch = canonicalUrl.match(/threads\.(?:net|com)\/@?([A-Za-z0-9_.]+)\/post\//i);
  const urlHandle = urlHandleMatch?.[1];
  let targetIdx = blocks.length - 1;
  if (blocks.length >= 2 && urlHandle) {
    const matchedIdx = blocks.findIndex(
      (b) => b.handle?.toLowerCase() === urlHandle.toLowerCase(),
    );
    if (matchedIdx !== -1) targetIdx = matchedIdx;
  }

  const targetBlock = blocks[targetIdx];
  const parentBlock = targetIdx > 0 ? blocks[0] : (blocks.length >= 2 ? blocks[1] : undefined);

  const authorHandle = targetBlock.handle ?? urlHandle;
  const media = targetBlock.media.length > 0 ? targetBlock.media : (parentBlock?.media ?? []);

  const hasLinkAttachment = Boolean(
    extractEmbeddedInstagramUrl(noScript) || extractLinkAttachmentFallback(noScript),
  );
  if (!targetBlock.text && media.length === 0 && !parentBlock?.text && !hasLinkAttachment) {
    return undefined;
  }

  const timestamps = [...noScript.matchAll(/<span\s+class="Timestamp">([^<]+)<\/span>/gi)];
  const tsIdx = targetIdx < timestamps.length ? targetIdx : timestamps.length - 1;
  const createdAtIso = timestamps.length > 0
    ? parseEmbedTimestamp(decodeHtmlEntities(timestamps[tsIdx][1]))
    : undefined;

  const stats = parseActionBarStats(noScript, targetIdx);

  const quotedPost = parentBlock && parentBlock.text
    ? {
      authorName: parentBlock.handle ?? "Threads",
      authorHandle: parentBlock.handle,
      text: parentBlock.text,
      url: parentBlock.postUrl,
    }
    : undefined;

  const avatarIdx = targetIdx < avatars.length ? targetIdx : avatars.length - 1;

  return {
    platform: "threads",
    canonicalUrl: canonicalUrl.replace(/threads\.net/i, "www.threads.com").replace(
      "www.www.",
      "www.",
    ),
    authorName: authorHandle ?? "Threads",
    authorHandle,
    authorAvatarUrl: avatars.length > 0 ? avatars[avatarIdx] : undefined,
    text: targetBlock.text,
    quotedPost,
    stats,
    media,
    createdAtIso,
  };
}

async function resolveThreadsCanonicalUrl(
  cleanUrl: string,
  fetchFn: typeof fetch,
): Promise<string | undefined> {
  if (cleanUrl.includes("/post/")) return stripXmtParam(cleanUrl);

  for (const ua of [CURL_UA, FACEBOOK_UA, CHROME_UA]) {
    const res = await fetchFn(cleanUrl, {
      redirect: "follow",
      signal: fetchFn === fetch ? AbortSignal.timeout(8_000) : undefined,
      headers: {
        "User-Agent": ua,
        Accept: "text/html,application/xhtml+xml",
      },
    }).catch(() => undefined);
    if (!res || !res.ok) continue;

    if (res.url && res.url.includes("/post/")) {
      return stripXmtParam(res.url);
    }
    const html = await res.text().catch(() => "");
    const ogUrl = html ? extractMetaContent(html, "og:url") : undefined;
    if (ogUrl && ogUrl.includes("/post/")) {
      return stripXmtParam(ogUrl);
    }
  }
  return undefined;
}

async function extractViaThreadsOEmbed(
  cleanUrl: string,
  threadsAccessToken: string,
  fetchFn: typeof fetch,
  logger?: Logger,
): Promise<ExtractedSocialPost | undefined> {
  const endpoint = `https://graph.threads.net/v1.0/oembed?url=${
    encodeURIComponent(cleanUrl)
  }&access_token=${encodeURIComponent(threadsAccessToken)}`;
  const res = await fetchFn(endpoint, {
    signal: fetchFn === fetch ? AbortSignal.timeout(8_000) : undefined,
    headers: { Accept: "application/json" },
  }).catch(() => undefined);
  if (!res) return undefined;

  if (!res.ok) {
    const errBody = (await res.json().catch(() => undefined)) as ThreadsErrorBody | undefined;
    logger?.warn("Threads oEmbed API error", {
      status: res.status,
      code: errBody?.error?.code,
      message: errBody?.error?.message,
    });
    return undefined;
  }

  const data = (await res.json().catch(() => undefined)) as ThreadsOEmbedResponse | undefined;
  if (!data) return undefined;

  const handleMatch = data.author_url?.match(/threads\.(?:net|com)\/@?([A-Za-z0-9_.]+)/i);
  const handle = handleMatch?.[1];
  const pMatch = data.html?.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
  const cleanText = pMatch?.[1] ? cleanEmbedText(pMatch[1]) : "";

  const media: ExtractedMedia[] = [];
  if (data.thumbnail_url) {
    media.push({ kind: "image", url: data.thumbnail_url });
  }

  const hasAuthor = Boolean(data.author_name && !/^threads$/i.test(data.author_name.trim()));
  if (!cleanText && media.length === 0 && !hasAuthor) {
    return undefined;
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

async function fetchThreadsOpenGraph(
  targetUrl: string,
  normalizedBase: string,
  ua: string,
  fetchFn: typeof fetch,
): Promise<ExtractedSocialPost | undefined> {
  const res = await fetchFn(targetUrl, {
    redirect: "follow",
    signal: fetchFn === fetch ? AbortSignal.timeout(8_000) : undefined,
    headers: {
      "User-Agent": ua,
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7",
    },
  }).catch(() => undefined);

  if (!res || !res.ok) return undefined;
  if (/\/login\b/i.test(res.url ?? "")) return undefined;

  const html = await res.text().catch(() => "");
  if (!html) return undefined;

  const ogTitle = extractMetaContent(html, "og:title") ??
    extractMetaContent(html, "twitter:title");
  const ogDesc = extractMetaContent(html, "og:description") ??
    extractMetaContent(html, "description") ?? "";
  const ogImage = extractMetaContent(html, "og:image");
  const ogVideo = extractMetaContent(html, "og:video:secure_url") ??
    extractMetaContent(html, "og:video");
  const rawOgUrl = extractMetaContent(html, "og:url");

  if (rawOgUrl && /\/login\b/i.test(rawOgUrl)) return undefined;

  const resolvedUrl = stripXmtParam(rawOgUrl ?? res.url ?? normalizedBase);
  const hasMedia = Boolean(ogImage || ogVideo);

  if (!ogTitle && !ogDesc && !hasMedia) return undefined;
  if (ogTitle && GENERIC_THREADS_TITLE.test(ogTitle.trim()) && !ogDesc.trim() && !hasMedia) {
    return undefined;
  }

  const parsed = parseInstagramDescription(ogDesc);
  const titleHandleMatch = ogTitle?.match(/\(@([A-Za-z0-9_.]+)\)/i);
  const urlHandleMatch = resolvedUrl.match(/threads\.(?:net|com)\/@?([A-Za-z0-9_.]+)/i);
  const authorHandle = parsed.handle ?? titleHandleMatch?.[1] ?? urlHandleMatch?.[1];
  const authorName = ogTitle
    ?.replace(/\s*\(@[^)]+\)\s*(?:on|sur)\s*Threads[\s\S]*$/i, "")
    .replace(/\s+(?:on|sur)\s+Threads[\s\S]*$/i, "")
    .trim() || authorHandle || "Threads";

  const hasAuthorSignal = Boolean(
    authorHandle || (ogTitle && /(?:on|sur)\s+Threads/i.test(ogTitle)),
  );
  if (!parsed.caption && !hasMedia && !hasAuthorSignal) {
    return undefined;
  }

  const media: ExtractedMedia[] = [];
  if (ogVideo) {
    media.push({ kind: "video", url: ogVideo, thumbnailUrl: ogImage, mimeType: "video/mp4" });
  } else if (ogImage) {
    media.push({ kind: "image", url: ogImage });
  }

  return {
    platform: "threads",
    canonicalUrl: resolvedUrl,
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

/**
 * Extrait une publication Threads via une chaîne à 3 niveaux :
 * 1. API officielle Threads `graph.threads.net/v1.0/oembed` (si `threadsAccessToken` configuré)
 * 2. Résolution des liens courts (`/share/...`, `/t/...`) puis endpoint `/embed` sur `threads.net`
 *    (extrait texte complet, parent+réponse, vidéos/images, avatar, timestamp et stats)
 * 3. Page canonique multi-UA (`threads.com` / `threads.net`) via OpenGraph en repli.
 */
export async function extractThreadsPost(
  cleanUrl: string,
  fetchFn: typeof fetch = fetch,
  options?: { threadsAccessToken?: string; logger?: Logger },
): Promise<ExtractedSocialPost | undefined> {
  const resolvedCanonical = await resolveThreadsCanonicalUrl(cleanUrl, fetchFn);
  const effectiveUrl = resolvedCanonical ?? cleanUrl;
  const normalizedBase = effectiveUrl.replace(/threads\.com/i, "threads.net").replace(/\/+$/, "");

  if (options?.threadsAccessToken && normalizedBase.includes("/post/")) {
    const official = await extractViaThreadsOEmbed(
      normalizedBase,
      options.threadsAccessToken,
      fetchFn,
      options.logger,
    );
    if (official) return official;
  }

  // Niveau 2 : endpoint /embed (pour /post/ ou /share/ résolu)
  if (normalizedBase.includes("/post/")) {
    const embedEndpoint = `${normalizedBase}/embed`;
    const embedRes = await fetchFn(embedEndpoint, {
      redirect: "follow",
      signal: fetchFn === fetch ? AbortSignal.timeout(8_000) : undefined,
      headers: {
        "User-Agent": CHROME_UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7",
        "Sec-Fetch-Dest": "iframe",
        "Sec-Fetch-Mode": "navigate",
      },
    }).catch(() => undefined);

    if (embedRes?.ok && !/\/login\b/i.test(embedRes.url ?? "")) {
      const html = await embedRes.text().catch(() => "");
      const parsed = parseThreadsEmbedHtml(html, effectiveUrl);
      if (parsed) {
        const embeddedIgUrl = extractEmbeddedInstagramUrl(html);
        if (embeddedIgUrl) {
          const igPost = await extractMetaOpenGraphPost("instagram", embeddedIgUrl, fetchFn)
            .catch(() => undefined);
          if (igPost) {
            if (!parsed.quotedPost) {
              parsed.quotedPost = {
                authorName: igPost.authorName,
                authorHandle: igPost.authorHandle,
                text: igPost.text,
                url: igPost.canonicalUrl,
              };
            }
            if (parsed.media.length === 0 && igPost.media.length > 0) {
              parsed.media = igPost.media;
            }
            return parsed;
          }
        }

        const linkFallback = extractLinkAttachmentFallback(html);
        if (linkFallback) {
          if (!parsed.quotedPost && linkFallback.title) {
            parsed.quotedPost = {
              authorName: "Instagram",
              text: linkFallback.title,
              url: embeddedIgUrl ?? linkFallback.url,
            };
          }
          if (parsed.media.length === 0 && linkFallback.imageUrl) {
            parsed.media = [{ kind: "image", url: linkFallback.imageUrl }];
          }
        }
        return parsed;
      }
    }
  }

  // Niveau 3 : Requête OpenGraph multi-UA en repli
  const candidateUrls = cleanUrl !== normalizedBase ? [cleanUrl, normalizedBase] : [cleanUrl];
  for (const targetUrl of candidateUrls) {
    for (const ua of [FACEBOOK_UA, CURL_UA, DISCORDBOT_UA, TWITTERBOT_UA]) {
      const post = await fetchThreadsOpenGraph(targetUrl, normalizedBase, ua, fetchFn);
      if (post) return post;
    }
  }

  options?.logger?.warn("Threads extraction failed across all tiers", { url: cleanUrl });
  return undefined;
}
