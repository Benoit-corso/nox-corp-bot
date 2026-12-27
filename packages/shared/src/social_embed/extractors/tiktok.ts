import type { ExtractedMedia, ExtractedSocialPost } from "../types.ts";

/**
 * Extrait une publication TikTok via l'endpoint oEmbed officiel + métadonnées publiques OpenGraph.
 */
export async function extractTikTokPost(
  cleanUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<ExtractedSocialPost | undefined> {
  // Résoudre éventuelles redirections courtes (vm.tiktok.com / vt.tiktok.com)
  let resolvedUrl = cleanUrl;
  const pageRes = await fetchFn(cleanUrl, {
    redirect: "follow",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
    },
  }).catch(() => undefined);

  if (pageRes?.url) {
    resolvedUrl = pageRes.url;
  }

  const oembedRes = await fetchFn(
    `https://www.tiktok.com/oembed?url=${encodeURIComponent(resolvedUrl)}`,
  ).catch(() => undefined);

  if (!oembedRes || !oembedRes.ok) return undefined;
  const oembed = (await oembedRes.json().catch(() => undefined)) as
    | {
      title?: string;
      author_name?: string;
      author_unique_id?: string;
      thumbnail_url?: string;
    }
    | undefined;

  if (!oembed) return undefined;

  const media: ExtractedMedia[] = [];
  if (pageRes?.ok) {
    const html = await pageRes.text().catch(() => "");
    const videoMatch = html.match(
      /<meta[^>]+property=["']og:video(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
    );
    if (videoMatch?.[1]) {
      media.push({
        kind: "video",
        url: videoMatch[1].replace(/&amp;/g, "&"),
        thumbnailUrl: oembed.thumbnail_url,
        mimeType: "video/mp4",
      });
    }
  }

  if (media.length === 0 && oembed.thumbnail_url) {
    media.push({ kind: "image", url: oembed.thumbnail_url });
  }

  return {
    platform: "tiktok",
    canonicalUrl: resolvedUrl,
    authorName: oembed.author_name ?? oembed.author_unique_id ?? "TikTok",
    authorHandle: oembed.author_unique_id,
    text: oembed.title ?? "",
    media,
  };
}
