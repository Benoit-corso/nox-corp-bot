import type { Logger } from "../../logger.ts";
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
  return /\/c\d+\.\d+\.\d+\.\d+\/|\/[sp](?:150|240|320|480)x(?:150|240|320|480)\/|stp=[^&]*_[sp](?:150|240|320|480)x(?:150|240|320|480)/i
    .test(url);
}

function unescapeJsonUrl(raw: string): string {
  return raw
    .replace(/\\+u0026/gi, "&")
    .replace(/\\+\//g, "/")
    .replace(/\\+$/, "");
}

interface IgCarouselMediaItem {
  video_versions?: Array<{ url?: string }>;
  image_versions2?: { candidates?: Array<{ url?: string }> };
}

interface IgGraphqlNode {
  is_video?: boolean;
  video_url?: string;
  display_url?: string;
  edge_sidecar_to_children?: {
    edges?: Array<{ node?: IgGraphqlNode }>;
  };
  carousel_media?: IgCarouselMediaItem[];
  edge_media_to_caption?: {
    edges?: Array<{ node?: { text?: string } }>;
  };
  edge_media_preview_like?: { count?: number };
  edge_media_to_comment?: { count?: number };
  owner?: {
    username?: string;
    full_name?: string;
    profile_pic_url?: string;
  };
  taken_at_timestamp?: number;
}

function extractMediaFromGraphqlNode(node: IgGraphqlNode): ExtractedMedia[] {
  const sidecar = node.edge_sidecar_to_children?.edges;
  if (sidecar && sidecar.length > 0) {
    const items: ExtractedMedia[] = [];
    for (const edge of sidecar.slice(0, 20)) {
      const child = edge.node;
      if (!child) continue;
      if (child.is_video && child.video_url) {
        items.push({
          kind: "video",
          url: child.video_url,
          thumbnailUrl: child.display_url,
          mimeType: "video/mp4",
        });
      } else if (child.display_url) {
        items.push({ kind: "image", url: child.display_url });
      }
    }
    if (items.length > 0) return items;
  }

  if (node.carousel_media && node.carousel_media.length > 0) {
    const items: ExtractedMedia[] = [];
    for (const item of node.carousel_media.slice(0, 20)) {
      const videoUrl = item.video_versions?.[0]?.url;
      const imageUrl = item.image_versions2?.candidates?.[0]?.url;
      if (videoUrl) {
        items.push({
          kind: "video",
          url: videoUrl,
          thumbnailUrl: imageUrl,
          mimeType: "video/mp4",
        });
      } else if (imageUrl) {
        items.push({ kind: "image", url: imageUrl });
      }
    }
    if (items.length > 0) return items;
  }

  if (node.is_video && node.video_url) {
    return [{
      kind: "video",
      url: node.video_url,
      thumbnailUrl: node.display_url,
      mimeType: "video/mp4",
    }];
  }
  if (node.display_url) {
    return [{ kind: "image", url: node.display_url }];
  }
  return [];
}

async function tryInstagramGraphql(
  shortcode: string,
  cleanUrl: string,
  fetchFn: typeof fetch,
): Promise<ExtractedSocialPost | undefined> {
  const body = new URLSearchParams({
    lsd: "AVqbxe3J_YA",
    variables: JSON.stringify({
      shortcode,
      fetch_comment_count: 0,
      fetch_related_profile_media_count: 0,
      parent_comment_count: 0,
      child_comment_count: 0,
      fetch_like_count: 10,
      fetch_tagged_user_count: null,
      fetch_preview_comment_count: 0,
      has_threaded_comments: false,
      hoisted_comment_id: null,
      hoisted_reply_id: null,
    }),
    doc_id: "8845758582119845",
  });

  const res = await fetchFn("https://www.instagram.com/api/graphql", {
    method: "POST",
    signal: fetchFn === fetch ? AbortSignal.timeout(8_000) : undefined,
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Content-Type": "application/x-www-form-urlencoded",
      "X-IG-App-ID": "936619743392459",
      "X-FB-LSD": "AVqbxe3J_YA",
      "Sec-Fetch-Site": "same-origin",
    },
    body: body.toString(),
  }).catch(() => undefined);

  if (!res?.ok) return undefined;
  const json = (await res.json().catch(() => undefined)) as {
    data?: { xdt_shortcode_media?: IgGraphqlNode };
  } | undefined;
  const node = json?.data?.xdt_shortcode_media;
  if (!node) return undefined;

  const media = extractMediaFromGraphqlNode(node);
  if (media.length === 0) return undefined;

  const handle = node.owner?.username;
  const authorName = node.owner?.full_name || handle || "Instagram";
  const caption = node.edge_media_to_caption?.edges?.[0]?.node?.text?.trim() ?? "";

  return {
    platform: "instagram",
    canonicalUrl: cleanUrl,
    authorName,
    authorHandle: handle,
    authorAvatarUrl: node.owner?.profile_pic_url,
    text: caption,
    stats: {
      likes: node.edge_media_preview_like?.count,
      replies: node.edge_media_to_comment?.count,
    },
    media,
    createdAtIso: node.taken_at_timestamp
      ? new Date(node.taken_at_timestamp * 1000).toISOString()
      : undefined,
  };
}

async function fetchCaptionedEmbedHtml(
  embedUrl: string,
  fetchFn: typeof fetch,
): Promise<string | undefined> {
  const attempts: Array<Record<string, string>> = [
    {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
      "Sec-Fetch-Dest": "iframe",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": "cross-site",
    },
    {
      "User-Agent": "curl/8.5.0",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
    },
  ];

  let fallbackHtml: string | undefined;
  for (const headers of attempts) {
    const res = await fetchFn(embedUrl, {
      redirect: "follow",
      signal: fetchFn === fetch ? AbortSignal.timeout(8_000) : undefined,
      headers,
    }).catch(() => undefined);
    if (!res || !res.ok) continue;

    const html = await res.text().catch(() => "");
    if (!html) continue;
    if (html.includes("contextJSON") || html.includes("EmbeddedMediaImage")) {
      return html;
    }
    fallbackHtml ??= html;
  }
  return fallbackHtml;
}

function parseContextJsonNode(html: string): IgGraphqlNode | undefined {
  const ctxMatch = html.match(/"contextJSON"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (!ctxMatch?.[1]) return undefined;
  try {
    const unescaped = JSON.parse(`"${ctxMatch[1]}"`) as string;
    const ctx = JSON.parse(unescaped) as {
      gql_data?: { shortcode_media?: IgGraphqlNode };
    };
    return ctx?.gql_data?.shortcode_media;
  } catch {
    return undefined;
  }
}

async function tryInstagramCaptionedEmbed(
  cleanUrl: string,
  fetchFn: typeof fetch,
): Promise<{ media: ExtractedMedia[]; avatarUrl?: string } | undefined> {
  const match = cleanUrl.match(/instagram\.com\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  if (!match) return undefined;
  const kind = match[1].toLowerCase() === "reels" ? "reel" : match[1].toLowerCase();
  const shortcode = match[2];
  const embedUrl = `https://www.instagram.com/${kind}/${shortcode}/embed/captioned/`;

  const html = await fetchCaptionedEmbedHtml(embedUrl, fetchFn);
  if (!html) return undefined;

  const avatarMatch = html.match(/class="Avatar[^"]*"[^>]*>\s*<img[^>]+src="([^"]+)"/i);
  const htmlAvatarUrl = avatarMatch?.[1] ? decodeHtmlEntities(avatarMatch[1]) : undefined;

  const ctxNode = parseContextJsonNode(html);
  if (ctxNode) {
    const ctxMedia = extractMediaFromGraphqlNode(ctxNode);
    if (ctxMedia.length > 0) {
      return {
        media: ctxMedia.slice(0, 20),
        avatarUrl: ctxNode.owner?.profile_pic_url ?? htmlAvatarUrl,
      };
    }
  }

  const normalizedHtml = html
    .replace(/\\"/g, '"')
    .replace(/\\\\\//g, "\\/")
    .replace(/\\\\u0026/gi, "\\u0026");

  const media: ExtractedMedia[] = [];
  const seen = new Set<string>();

  const collectDisplayAndVideo = (source: string) => {
    for (const m of source.matchAll(/"video_url"\s*:\s*"(https:[^"]+)"/g)) {
      const u = unescapeJsonUrl(m[1]);
      if (!seen.has(u)) {
        seen.add(u);
        media.push({ kind: "video", url: u, mimeType: "video/mp4" });
      }
    }
    for (const m of source.matchAll(/"display_url"\s*:\s*"(https:[^"]+)"/g)) {
      const u = unescapeJsonUrl(m[1]);
      if (!seen.has(u) && !isCroppedInstagramUrl(u)) {
        seen.add(u);
        media.push({ kind: "image", url: u });
      }
    }
  };

  const sidecarIdx = normalizedHtml.indexOf('"edge_sidecar_to_children"');
  if (sidecarIdx !== -1) {
    collectDisplayAndVideo(normalizedHtml.slice(sidecarIdx));
  }

  if (media.length === 0) {
    const carouselIdx = normalizedHtml.indexOf('"carousel_media"');
    if (carouselIdx !== -1) {
      const slice = normalizedHtml.slice(carouselIdx);
      for (
        const m of slice.matchAll(
          /"video_versions"\s*:\s*\[\s*\{[^}]*?"url"\s*:\s*"(https:[^"]+)"/g,
        )
      ) {
        const u = unescapeJsonUrl(m[1]);
        if (!seen.has(u)) {
          seen.add(u);
          media.push({ kind: "video", url: u, mimeType: "video/mp4" });
        }
      }
      for (
        const m of slice.matchAll(
          /"image_versions2"\s*:\s*\{\s*"candidates"\s*:\s*\[\s*\{[^}]*?"url"\s*:\s*"(https:[^"]+)"/g,
        )
      ) {
        const u = unescapeJsonUrl(m[1]);
        if (!seen.has(u) && !isCroppedInstagramUrl(u)) {
          seen.add(u);
          media.push({ kind: "image", url: u });
        }
      }
    }
  }

  if (media.length === 0) {
    collectDisplayAndVideo(normalizedHtml);
  }

  if (media.length === 0) {
    const imgMatch = html.match(/class="EmbeddedMediaImage"[^>]+src="([^"]+)"/i);
    if (imgMatch?.[1]) {
      media.push({ kind: "image", url: decodeHtmlEntities(imgMatch[1]) });
    }
  }

  if (media.length === 0 && !htmlAvatarUrl) return undefined;
  return { media: media.slice(0, 20), avatarUrl: htmlAvatarUrl };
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
    signal: fetchFn === fetch ? AbortSignal.timeout(8_000) : undefined,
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
  token: string,
  fetchFn: typeof fetch,
  logger?: Logger,
): Promise<ExtractedSocialPost | undefined> {
  const endpoint = `https://graph.facebook.com/v22.0/instagram_oembed?url=${
    encodeURIComponent(cleanUrl)
  }&access_token=${encodeURIComponent(token)}`;
  const res = await fetchFn(endpoint, {
    signal: fetchFn === fetch ? AbortSignal.timeout(8_000) : undefined,
    headers: { Accept: "application/json" },
  }).catch(() => undefined);
  if (!res) return undefined;
  if (!res.ok) {
    const errBody = (await res.json().catch(() => undefined)) as {
      error?: { message?: string; code?: number };
    } | undefined;
    logger?.warn("Instagram oEmbed API error", {
      status: res.status,
      code: errBody?.error?.code,
      message: errBody?.error?.message,
    });
    return undefined;
  }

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
 * Extrait une publication publique Instagram avec support carrousel complet (jusqu'à 10 médias),
 * images non recadrées d'origine et stats en barre inférieure.
 */
export async function extractMetaOpenGraphPost(
  platform: "instagram" | "threads",
  cleanUrl: string,
  fetchFn: typeof fetch = fetch,
  options?: { metaAppToken?: string; metaAccessToken?: string; logger?: Logger },
): Promise<ExtractedSocialPost | undefined> {
  const igOEmbedToken = options?.metaAccessToken ?? options?.metaAppToken;
  const igMatch = platform === "instagram"
    ? cleanUrl.match(/instagram\.com\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i)
    : null;

  if (igMatch?.[2]) {
    const gqlPost = await tryInstagramGraphql(igMatch[2], cleanUrl, fetchFn);
    if (gqlPost) return gqlPost;
  }

  const [res, igEmbed] = await Promise.all([
    fetchFn(cleanUrl, {
      redirect: "follow",
      signal: fetchFn === fetch ? AbortSignal.timeout(8_000) : undefined,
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
    if (platform === "instagram" && igOEmbedToken) {
      return await tryInstagramOEmbed(cleanUrl, igOEmbedToken, fetchFn, options?.logger);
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
    if (platform === "instagram" && igOEmbedToken) {
      return await tryInstagramOEmbed(cleanUrl, igOEmbedToken, fetchFn, options?.logger);
    }
    return undefined;
  }

  if (ogTitle && /^(login|log in|se connecter)/i.test(ogTitle)) {
    if (platform === "instagram" && igOEmbedToken) {
      return await tryInstagramOEmbed(cleanUrl, igOEmbedToken, fetchFn, options?.logger);
    }
    return undefined;
  }

  const parsed = parseInstagramDescription(ogDesc);

  let media: ExtractedMedia[] = igEmbed?.media ? [...igEmbed.media] : [];
  if (media.length === 0) {
    if (ogVideo) {
      media = [{ kind: "video", url: ogVideo, thumbnailUrl: ogImage, mimeType: "video/mp4" }];
    } else if (ogImage) {
      const uncropped = platform === "instagram" && isCroppedInstagramUrl(ogImage)
        ? (await tryInstagramMediaEndpoint(cleanUrl, fetchFn)) ?? ogImage
        : ogImage;
      media = [{ kind: "image", url: uncropped }];
    }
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
