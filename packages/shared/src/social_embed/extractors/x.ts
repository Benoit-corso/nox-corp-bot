import type { ExtractedMedia, ExtractedSocialPost } from "../types.ts";

function computeSyndicationToken(tweetId: string): string {
  return ((Number(tweetId) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");
}

interface SyndicationTweet {
  id_str?: string;
  text?: string;
  created_at?: string;
  favorite_count?: number;
  conversation_count?: number;
  user?: {
    name?: string;
    screen_name?: string;
    profile_image_url_https?: string;
  };
  photos?: Array<{ url?: string; width?: number; height?: number }>;
  video?: {
    poster?: string;
    variants?: Array<{ type?: string; src?: string; bitrate?: number }>;
  };
  quoted_tweet?: SyndicationTweet;
}

/**
 * Extrait un post X / Twitter directement via le CDN officiel de syndication (sans proxy tiers).
 */
export async function extractXPost(
  tweetId: string,
  canonicalUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<ExtractedSocialPost | undefined> {
  const token = computeSyndicationToken(tweetId);
  const endpoint =
    `https://cdn.syndication.twimg.com/tweet-result?id=${tweetId}&lang=fr&token=${token}`;

  const res = await fetchFn(endpoint, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; SentinelBot/1.0)",
      Accept: "application/json",
    },
  }).catch(() => undefined);

  if (!res || !res.ok) return undefined;

  const data = (await res.json().catch(() => undefined)) as SyndicationTweet | undefined;
  if (!data || !data.user) return undefined;

  const media: ExtractedMedia[] = [];

  if (data.video?.variants && data.video.variants.length > 0) {
    const mp4Variants = data.video.variants
      .filter((v) => v.type?.includes("mp4") && v.src)
      .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
    const best = mp4Variants[0];
    if (best?.src) {
      media.push({
        kind: "video",
        url: best.src,
        thumbnailUrl: data.video.poster,
        mimeType: "video/mp4",
      });
    }
  } else if (data.photos && data.photos.length > 0) {
    for (const photo of data.photos.slice(0, 4)) {
      if (photo.url) {
        media.push({
          kind: "image",
          url: photo.url,
          width: photo.width,
          height: photo.height,
        });
      }
    }
  }

  // Nettoyer le lien t.co final souvent ajouté par X pour les médias
  const cleanText = (data.text ?? "").replace(/\s*https:\/\/t\.co\/[A-Za-z0-9]+$/g, "").trim();

  const handle = data.user.screen_name;
  const normalizedUrl = handle ? `https://x.com/${handle}/status/${tweetId}` : canonicalUrl;

  return {
    platform: "x",
    canonicalUrl: normalizedUrl,
    authorName: data.user.name ?? handle ?? "X User",
    authorHandle: handle,
    authorAvatarUrl: data.user.profile_image_url_https,
    text: cleanText,
    quotedPost: data.quoted_tweet?.user
      ? {
        authorName: data.quoted_tweet.user.name ?? data.quoted_tweet.user.screen_name ?? "X User",
        authorHandle: data.quoted_tweet.user.screen_name,
        url: data.quoted_tweet.id_str && data.quoted_tweet.user.screen_name
          ? `https://x.com/${data.quoted_tweet.user.screen_name}/status/${data.quoted_tweet.id_str}`
          : undefined,
        text: (data.quoted_tweet.text ?? "").replace(/\s*https:\/\/t\.co\/[A-Za-z0-9]+$/g, "")
          .trim(),
      }
      : undefined,
    stats: {
      replies: data.conversation_count,
      likes: data.favorite_count,
    },
    media,
    createdAtIso: data.created_at ? new Date(data.created_at).toISOString() : undefined,
  };
}
