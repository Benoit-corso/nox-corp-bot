import type { ExtractedMedia, ExtractedSocialPost } from "../types.ts";

interface BskyThreadPost {
  author?: {
    did?: string;
    handle?: string;
    displayName?: string;
    avatar?: string;
  };
  record?: {
    text?: string;
    createdAt?: string;
  };
  embed?: {
    $type?: string;
    images?: Array<{ fullsize?: string; thumb?: string }>;
    playlist?: string;
    thumbnail?: string;
    record?: {
      author?: { displayName?: string; handle?: string };
      value?: { text?: string };
    };
  };
  replyCount?: number;
  repostCount?: number;
  likeCount?: number;
}

/**
 * Extrait un post Bluesky via l'API publique officielle ATProto (`public.api.bsky.app`).
 */
export async function extractBlueskyPost(
  handleOrDid: string,
  rkey: string,
  canonicalUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<ExtractedSocialPost | undefined> {
  let did = handleOrDid;
  if (!did.startsWith("did:")) {
    const resolveRes = await fetchFn(
      `https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=${
        encodeURIComponent(handleOrDid)
      }`,
    ).catch(() => undefined);
    if (!resolveRes || !resolveRes.ok) return undefined;
    const resolved = (await resolveRes.json().catch(() => undefined)) as
      | { did?: string }
      | undefined;
    if (!resolved?.did) return undefined;
    did = resolved.did;
  }

  const atUri = `at://${did}/app.bsky.feed.post/${rkey}`;
  const threadRes = await fetchFn(
    `https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?uri=${
      encodeURIComponent(atUri)
    }&depth=0`,
  ).catch(() => undefined);

  if (!threadRes || !threadRes.ok) return undefined;
  const json = (await threadRes.json().catch(() => undefined)) as
    | { thread?: { post?: BskyThreadPost } }
    | undefined;
  const post = json?.thread?.post;
  if (!post || !post.author) return undefined;

  const media: ExtractedMedia[] = [];
  if (post.embed?.images) {
    for (const img of post.embed.images.slice(0, 4)) {
      if (img.fullsize) {
        media.push({ kind: "image", url: img.fullsize, thumbnailUrl: img.thumb });
      }
    }
  } else if (post.embed?.thumbnail) {
    media.push({ kind: "image", url: post.embed.thumbnail });
  }

  const quoted = post.embed?.record;
  return {
    platform: "bluesky",
    canonicalUrl,
    authorName: post.author.displayName ?? post.author.handle ?? "Bluesky",
    authorHandle: post.author.handle,
    authorAvatarUrl: post.author.avatar,
    text: post.record?.text ?? "",
    quotedPost: quoted?.author && quoted.value?.text
      ? {
        authorName: quoted.author.displayName ?? quoted.author.handle ?? "Bluesky",
        authorHandle: quoted.author.handle,
        text: quoted.value.text,
      }
      : undefined,
    stats: {
      replies: post.replyCount,
      reposts: post.repostCount,
      likes: post.likeCount,
    },
    media,
    createdAtIso: post.record?.createdAt,
  };
}
