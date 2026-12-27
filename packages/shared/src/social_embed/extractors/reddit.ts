import type { ExtractedMedia, ExtractedSocialPost } from "../types.ts";

interface RedditPostData {
  title?: string;
  selftext?: string;
  author?: string;
  subreddit_name_prefixed?: string;
  permalink?: string;
  ups?: number;
  num_comments?: number;
  created_utc?: number;
  url?: string;
  is_video?: boolean;
  post_hint?: string;
  secure_media?: {
    reddit_video?: {
      fallback_url?: string;
    };
  };
  media_metadata?: Record<string, { s?: { u?: string } }>;
}

/**
 * Extrait une publication Reddit via l'endpoint JSON public officiel (`.json?raw_json=1`).
 */
export async function extractRedditPost(
  cleanUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<ExtractedSocialPost | undefined> {
  let parsed: URL;
  try {
    parsed = new URL(cleanUrl);
  } catch {
    return undefined;
  }

  const jsonPath = parsed.pathname.replace(/\/+$/, "") + ".json";
  const endpoint = `https://www.reddit.com${jsonPath}?raw_json=1`;

  const res = await fetchFn(endpoint, {
    headers: {
      "User-Agent": "SentinelDiscordBot/1.0 (+https://discord.nox-corp.net)",
      Accept: "application/json",
    },
  }).catch(() => undefined);

  if (!res || !res.ok) return undefined;

  const listings = (await res.json().catch(() => undefined)) as
    | Array<{ data?: { children?: Array<{ data?: RedditPostData }> } }>
    | undefined;
  const post = listings?.[0]?.data?.children?.[0]?.data;
  if (!post) return undefined;

  const media: ExtractedMedia[] = [];
  if (post.secure_media?.reddit_video?.fallback_url) {
    media.push({
      kind: "video",
      url: post.secure_media.reddit_video.fallback_url,
      mimeType: "video/mp4",
    });
  } else if (post.media_metadata) {
    for (const item of Object.values(post.media_metadata).slice(0, 4)) {
      if (item.s?.u) {
        media.push({ kind: "image", url: item.s.u });
      }
    }
  } else if (
    post.url &&
    (post.post_hint === "image" || /\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(post.url))
  ) {
    media.push({ kind: "image", url: post.url });
  }

  const canonicalUrl = post.permalink ? `https://www.reddit.com${post.permalink}` : cleanUrl;
  const bodyParts = [post.title, post.selftext].filter((s) => Boolean(s && s.trim()));

  return {
    platform: "reddit",
    canonicalUrl,
    authorName: post.subreddit_name_prefixed ?? "Reddit",
    authorHandle: post.author ? `u/${post.author}` : undefined,
    title: post.title,
    text: bodyParts.join("\n\n").slice(0, 1800),
    stats: {
      likes: post.ups,
      replies: post.num_comments,
    },
    media,
    createdAtIso: post.created_utc ? new Date(post.created_utc * 1000).toISOString() : undefined,
  };
}
