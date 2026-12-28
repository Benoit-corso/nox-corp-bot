import type { Logger } from "../../logger.ts";
import type { ExtractedMedia, ExtractedSocialPost } from "../types.ts";

function computeSyndicationToken(tweetId: string): string {
  return ((Number(tweetId) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");
}

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const X_PUBLIC_WEB_BEARER =
  "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";

const GQL_QUERY_IDS = [
  "zAz9764BcLZOJ0JU2wrd1A",
  "U8lc5aomF5krJzZ9vJ9wxg",
  "0hWvDhmW8YQ-S_ib3azIrw",
] as const;

const GQL_FEATURES = {
  creator_subscriptions_tweet_preview_api_enabled: true,
  communities_web_enable_tweet_community_results_fetch: true,
  c9s_tweet_anatomy_moderator_badge_enabled: true,
  articles_preview_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  view_counts_everywhere_api_enabled: true,
  longform_notetweets_consumption_enabled: true,
  responsive_web_twitter_article_tweet_consumption_enabled: true,
  tweet_awards_web_tipping_enabled: false,
  creator_subscriptions_quote_tweet_preview_enabled: false,
  freedom_of_speech_not_reach_fetch_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  rweb_video_timestamps_enabled: true,
  longform_notetweets_rich_text_read_enabled: true,
  longform_notetweets_inline_media_enabled: true,
  responsive_web_enhance_cards_enabled: false,
  responsive_web_graphql_exclude_directive_enabled: true,
  verified_phone_label_enabled: false,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  responsive_web_graphql_timeline_navigation_enabled: true,
  tweetypie_unmention_optimization_enabled: true,
  responsive_web_media_download_video_enabled: true,
};

const GUEST_TOKEN_TTL_MS = 15 * 60 * 1000;
let cachedGuestToken: { token: string; expiresAt: number } | undefined;

export interface ExtractXPostOptions {
  bearerToken?: string;
  getAccessToken?: (forceRefresh?: boolean) => Promise<string | undefined>;
  logger?: Logger;
}

interface SyndicationMediaDetail {
  type?: string;
  media_url_https?: string;
  original_info?: { width?: number; height?: number };
  video_info?: {
    variants?: Array<{ content_type?: string; url?: string; bitrate?: number }>;
  };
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
  mediaDetails?: SyndicationMediaDetail[];
  photos?: Array<{ url?: string; width?: number; height?: number }>;
  video?: {
    poster?: string;
    variants?: Array<{ type?: string; src?: string; bitrate?: number }>;
  };
  quoted_tweet?: SyndicationTweet;
}

interface XApiV2Response {
  data?: {
    id?: string;
    text?: string;
    created_at?: string;
    author_id?: string;
    attachments?: { media_keys?: string[] };
    referenced_tweets?: Array<{ type?: string; id?: string }>;
    public_metrics?: {
      retweet_count?: number;
      reply_count?: number;
      like_count?: number;
      impression_count?: number;
    };
  };
  includes?: {
    users?: Array<{
      id?: string;
      name?: string;
      username?: string;
      profile_image_url?: string;
    }>;
    media?: Array<{
      media_key?: string;
      type?: string;
      url?: string;
      preview_image_url?: string;
      width?: number;
      height?: number;
      variants?: Array<{ bit_rate?: number; content_type?: string; url?: string }>;
    }>;
    tweets?: Array<{
      id?: string;
      text?: string;
      author_id?: string;
    }>;
  };
}

interface XOEmbedResponse {
  author_name?: string;
  author_url?: string;
  html?: string;
  url?: string;
}

function cleanTcoTrailingLink(text: string): string {
  return text.replace(/\s*https:\/\/t\.co\/[A-Za-z0-9]+$/g, "").trim();
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCodePoint(Number(code)));
}

async function extractViaXApiV2(
  tweetId: string,
  canonicalUrl: string,
  initialToken: string,
  fetchFn: typeof fetch,
  logger?: Logger,
  getAccessToken?: (forceRefresh?: boolean) => Promise<string | undefined>,
): Promise<ExtractedSocialPost | undefined> {
  const params = new URLSearchParams({
    expansions:
      "author_id,attachments.media_keys,referenced_tweets.id,referenced_tweets.id.author_id",
    "tweet.fields": "created_at,public_metrics,text",
    "user.fields": "name,username,profile_image_url",
    "media.fields": "url,preview_image_url,variants,type,width,height",
  });
  const endpoint = `https://api.x.com/2/tweets/${tweetId}?${params.toString()}`;

  const doRequest = (tok: string) =>
    fetchFn(endpoint, {
      headers: {
        Authorization: `Bearer ${tok}`,
        Accept: "application/json",
      },
    }).catch(() => undefined);

  let res = await doRequest(initialToken);
  if (res?.status === 401 && getAccessToken) {
    const refreshed = await getAccessToken(true);
    if (refreshed) {
      res = await doRequest(refreshed);
    }
  }

  if (!res || !res.ok) {
    logger?.warn("X API v2 extraction failed", { tweetId, status: res?.status ?? "network_error" });
    return undefined;
  }

  const payload = (await res.json().catch(() => undefined)) as XApiV2Response | undefined;
  const tweet = payload?.data;
  if (!tweet) return undefined;

  const users = payload?.includes?.users ?? [];
  const author = users.find((u) => u.id === tweet.author_id);
  const handle = author?.username;
  const normalizedUrl = handle ? `https://x.com/${handle}/status/${tweetId}` : canonicalUrl;

  const mediaMap = new Map(
    (payload?.includes?.media ?? [])
      .filter((m) => m.media_key)
      .map((m) => [m.media_key!, m]),
  );

  const media: ExtractedMedia[] = [];
  for (const key of (tweet.attachments?.media_keys ?? []).slice(0, 4)) {
    const item = mediaMap.get(key);
    if (!item) continue;
    if ((item.type === "video" || item.type === "animated_gif") && item.variants) {
      const sorted = item.variants
        .filter((v): v is { bit_rate?: number; content_type?: string; url: string } =>
          Boolean(v.content_type?.includes("mp4") && v.url)
        )
        .sort((a, b) => (b.bit_rate ?? 0) - (a.bit_rate ?? 0));
      if (sorted[0]) {
        media.push({
          kind: "video",
          url: sorted[0].url,
          alternativeUrls: sorted.slice(1).map((v) => v.url),
          thumbnailUrl: item.preview_image_url,
          width: item.width,
          height: item.height,
          mimeType: "video/mp4",
        });
      }
    } else if (item.type === "photo" && item.url) {
      media.push({
        kind: "image",
        url: item.url,
        width: item.width,
        height: item.height,
      });
    }
  }

  const quotedRef = tweet.referenced_tweets?.find((r) => r.type === "quoted" && r.id);
  const quotedTweet = quotedRef
    ? (payload?.includes?.tweets ?? []).find((t) => t.id === quotedRef.id)
    : undefined;
  const quotedAuthor = quotedTweet ? users.find((u) => u.id === quotedTweet.author_id) : undefined;

  return {
    platform: "x",
    canonicalUrl: normalizedUrl,
    authorName: author?.name ?? handle ?? "X User",
    authorHandle: handle,
    authorAvatarUrl: author?.profile_image_url,
    text: cleanTcoTrailingLink(tweet.text ?? ""),
    quotedPost: quotedTweet
      ? {
        authorName: quotedAuthor?.name ?? quotedAuthor?.username ?? "X User",
        authorHandle: quotedAuthor?.username,
        url: quotedTweet.id && quotedAuthor?.username
          ? `https://x.com/${quotedAuthor.username}/status/${quotedTweet.id}`
          : undefined,
        text: cleanTcoTrailingLink(quotedTweet.text ?? ""),
      }
      : undefined,
    stats: {
      replies: tweet.public_metrics?.reply_count,
      reposts: tweet.public_metrics?.retweet_count,
      likes: tweet.public_metrics?.like_count,
      views: tweet.public_metrics?.impression_count,
    },
    media,
    createdAtIso: tweet.created_at ? new Date(tweet.created_at).toISOString() : undefined,
  };
}

async function extractViaSyndication(
  tweetId: string,
  canonicalUrl: string,
  fetchFn: typeof fetch,
  logger?: Logger,
): Promise<ExtractedSocialPost | undefined> {
  const token = computeSyndicationToken(tweetId);
  const endpoint =
    `https://cdn.syndication.twimg.com/tweet-result?id=${tweetId}&lang=fr&token=${token}`;

  const res = await fetchFn(endpoint, {
    headers: {
      "User-Agent": BROWSER_USER_AGENT,
      Accept: "application/json, */*",
      Origin: "https://platform.twitter.com",
      Referer: "https://platform.twitter.com/",
    },
  }).catch(() => undefined);

  if (!res || !res.ok) {
    logger?.warn("X syndication extraction failed", {
      tweetId,
      status: res?.status ?? "network_error",
    });
    return undefined;
  }

  const data = (await res.json().catch(() => undefined)) as SyndicationTweet | undefined;
  if (!data || !data.user) return undefined;

  const media: ExtractedMedia[] = [];

  if (data.mediaDetails && data.mediaDetails.length > 0) {
    for (const detail of data.mediaDetails.slice(0, 4)) {
      if (
        (detail.type === "video" || detail.type === "animated_gif") &&
        detail.video_info?.variants
      ) {
        const sorted = detail.video_info.variants
          .filter((v): v is { content_type?: string; url: string; bitrate?: number } =>
            Boolean(v.content_type?.includes("mp4") && v.url)
          )
          .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
        if (sorted[0]) {
          media.push({
            kind: "video",
            url: sorted[0].url,
            alternativeUrls: sorted.slice(1).map((v) => v.url),
            thumbnailUrl: detail.media_url_https,
            width: detail.original_info?.width,
            height: detail.original_info?.height,
            mimeType: "video/mp4",
          });
        }
      } else if (detail.type === "photo" && detail.media_url_https) {
        media.push({
          kind: "image",
          url: detail.media_url_https,
          width: detail.original_info?.width,
          height: detail.original_info?.height,
        });
      }
    }
  } else if (data.video?.variants && data.video.variants.length > 0) {
    const sorted = data.video.variants
      .filter((v): v is { type?: string; src: string; bitrate?: number } =>
        Boolean(v.type?.includes("mp4") && v.src)
      )
      .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
    if (sorted[0]) {
      media.push({
        kind: "video",
        url: sorted[0].src,
        alternativeUrls: sorted.slice(1).map((v) => v.src),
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

  const cleanText = cleanTcoTrailingLink(data.text ?? "");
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
        text: cleanTcoTrailingLink(data.quoted_tweet.text ?? ""),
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

async function extractViaOEmbed(
  tweetId: string,
  canonicalUrl: string,
  fetchFn: typeof fetch,
  logger?: Logger,
): Promise<ExtractedSocialPost | undefined> {
  const targetUrl = `https://twitter.com/i/status/${tweetId}`;
  const endpoint = `https://publish.twitter.com/oembed?url=${
    encodeURIComponent(targetUrl)
  }&omit_script=true`;

  const res = await fetchFn(endpoint, {
    headers: {
      "User-Agent": BROWSER_USER_AGENT,
      Accept: "application/json",
    },
  }).catch(() => undefined);

  if (!res || !res.ok) {
    logger?.warn("X oEmbed extraction failed", {
      tweetId,
      status: res?.status ?? "network_error",
    });
    return undefined;
  }

  const data = (await res.json().catch(() => undefined)) as XOEmbedResponse | undefined;
  if (!data) return undefined;

  const handleMatch = data.author_url?.match(/(?:twitter\.com|x\.com)\/([A-Za-z0-9_]+)/i);
  const handle = handleMatch?.[1];
  const normalizedUrl = handle ? `https://x.com/${handle}/status/${tweetId}` : canonicalUrl;

  const pMatch = data.html?.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
  const rawHtmlText = pMatch?.[1] ?? "";
  const stripped = rawHtmlText
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  const cleanText = cleanTcoTrailingLink(decodeHtmlEntities(stripped));

  return {
    platform: "x",
    canonicalUrl: normalizedUrl,
    authorName: data.author_name ?? handle ?? "X User",
    authorHandle: handle,
    text: cleanText,
    media: [],
  };
}

/**
 * Extrait un post X / Twitter via une chaîne à 4 niveaux :
 * 1. API officielle X v2 (si `bearerToken` est configuré)
 * 2. API GraphQL publique X avec Guest Token (`TweetResultByRestId`)
 * 3. CDN officiel de syndication X (avec en-têtes `Origin`/`Referer` requis)
 * 4. Endpoint officiel oEmbed (`publish.twitter.com/oembed`) en repli.
 */
interface GraphqlMediaEntity {
  type?: string;
  media_url_https?: string;
  original_info?: { width?: number; height?: number };
  video_info?: {
    variants?: Array<{ content_type?: string; url?: string; bitrate?: number }>;
  };
}

interface GraphqlUserResult {
  legacy?: {
    name?: string;
    screen_name?: string;
    profile_image_url_https?: string;
  };
  core?: {
    name?: string;
    screen_name?: string;
  };
  avatar?: {
    image_url?: string;
  };
}

interface GraphqlTweetNode {
  __typename?: string;
  rest_id?: string;
  tweet?: GraphqlTweetNode;
  core?: {
    user_results?: {
      result?: GraphqlUserResult;
    };
  };
  note_tweet?: {
    note_tweet_results?: {
      result?: {
        text?: string;
      };
    };
  };
  legacy?: {
    full_text?: string;
    created_at?: string;
    favorite_count?: number;
    retweet_count?: number;
    reply_count?: number;
    entities?: { media?: GraphqlMediaEntity[] };
    extended_entities?: { media?: GraphqlMediaEntity[] };
  };
  views?: {
    count?: string;
  };
  quoted_status_result?: {
    result?: GraphqlTweetNode;
  };
}

async function getGuestToken(
  fetchFn: typeof fetch,
  forceRefresh = false,
): Promise<string | undefined> {
  const useCache = fetchFn === fetch;
  if (useCache && !forceRefresh && cachedGuestToken && Date.now() < cachedGuestToken.expiresAt) {
    return cachedGuestToken.token;
  }

  const res = await fetchFn("https://api.x.com/1.1/guest/activate.json", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${X_PUBLIC_WEB_BEARER}`,
      "User-Agent": BROWSER_USER_AGENT,
    },
  }).catch(() => undefined);

  if (!res || !res.ok) return undefined;

  const data = (await res.json().catch(() => undefined)) as { guest_token?: string } | undefined;
  if (!data?.guest_token) return undefined;

  if (useCache) {
    cachedGuestToken = {
      token: data.guest_token,
      expiresAt: Date.now() + GUEST_TOKEN_TTL_MS,
    };
  }
  return data.guest_token;
}

function unwrapGraphqlTweet(node?: GraphqlTweetNode): GraphqlTweetNode | undefined {
  if (!node) return undefined;
  if (node.__typename === "TweetWithVisibilityResults" && node.tweet) {
    return node.tweet;
  }
  return node;
}

function extractGraphqlMedia(node?: GraphqlTweetNode): ExtractedMedia[] {
  const entities = node?.legacy?.extended_entities?.media ?? node?.legacy?.entities?.media ?? [];
  const media: ExtractedMedia[] = [];
  for (const item of entities.slice(0, 4)) {
    if ((item.type === "video" || item.type === "animated_gif") && item.video_info?.variants) {
      const sorted = item.video_info.variants
        .filter((v): v is { content_type?: string; url: string; bitrate?: number } =>
          Boolean(v.content_type?.includes("mp4") && v.url)
        )
        .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
      if (sorted[0]) {
        media.push({
          kind: "video",
          url: sorted[0].url,
          alternativeUrls: sorted.slice(1).map((v) => v.url),
          thumbnailUrl: item.media_url_https,
          width: item.original_info?.width,
          height: item.original_info?.height,
          mimeType: "video/mp4",
        });
      }
    } else if (item.type === "photo" && item.media_url_https) {
      media.push({
        kind: "image",
        url: item.media_url_https,
        width: item.original_info?.width,
        height: item.original_info?.height,
      });
    }
  }
  return media;
}

async function extractViaGuestGraphql(
  tweetId: string,
  canonicalUrl: string,
  fetchFn: typeof fetch,
  logger?: Logger,
): Promise<ExtractedSocialPost | undefined> {
  let guestToken = await getGuestToken(fetchFn, false);
  if (!guestToken) {
    logger?.warn("X Guest token activation failed", { tweetId });
    return undefined;
  }

  const variables = JSON.stringify({
    tweetId,
    withCommunity: false,
    includePromotedContent: false,
    withVoice: false,
  });
  const encodedVars = encodeURIComponent(variables);
  const encodedFeatures = encodeURIComponent(JSON.stringify(GQL_FEATURES));

  let retriedToken = false;
  for (const qid of GQL_QUERY_IDS) {
    const endpoint =
      `https://api.x.com/graphql/${qid}/TweetResultByRestId?variables=${encodedVars}&features=${encodedFeatures}`;

    const doFetch = (token: string) =>
      fetchFn(endpoint, {
        headers: {
          Authorization: `Bearer ${X_PUBLIC_WEB_BEARER}`,
          "x-guest-token": token,
          "User-Agent": BROWSER_USER_AGENT,
          Accept: "application/json",
        },
      }).catch(() => undefined);

    let res = await doFetch(guestToken);
    if (res && (res.status === 401 || res.status === 403 || res.status === 429) && !retriedToken) {
      retriedToken = true;
      const freshToken = await getGuestToken(fetchFn, true);
      if (freshToken) {
        guestToken = freshToken;
        res = await doFetch(guestToken);
      }
    }

    if (!res || !res.ok) {
      logger?.warn("X Guest GraphQL query failed", {
        tweetId,
        queryId: qid,
        status: res?.status ?? "network_error",
      });
      continue;
    }

    const json = (await res.json().catch(() => undefined)) as {
      data?: { tweetResult?: { result?: GraphqlTweetNode } };
    } | undefined;
    const tweet = unwrapGraphqlTweet(json?.data?.tweetResult?.result);
    if (!tweet || !tweet.legacy) continue;

    const userResult = tweet.core?.user_results?.result;
    const handle = userResult?.legacy?.screen_name ?? userResult?.core?.screen_name;
    const authorName = userResult?.legacy?.name ?? userResult?.core?.name ?? handle ?? "X User";
    const avatarUrl = userResult?.legacy?.profile_image_url_https ?? userResult?.avatar?.image_url;
    const normalizedUrl = handle ? `https://x.com/${handle}/status/${tweetId}` : canonicalUrl;

    const rawText = tweet.note_tweet?.note_tweet_results?.result?.text ?? tweet.legacy.full_text ??
      "";
    const cleanText = cleanTcoTrailingLink(rawText);

    const quotedNode = unwrapGraphqlTweet(tweet.quoted_status_result?.result);
    const quotedUser = quotedNode?.core?.user_results?.result;
    const quotedHandle = quotedUser?.legacy?.screen_name ?? quotedUser?.core?.screen_name;
    const quotedName = quotedUser?.legacy?.name ?? quotedUser?.core?.name ?? quotedHandle ??
      "X User";
    const quotedRawText = quotedNode?.note_tweet?.note_tweet_results?.result?.text ??
      quotedNode?.legacy?.full_text ?? "";

    let media = extractGraphqlMedia(tweet);
    if (media.length === 0 && quotedNode) {
      media = extractGraphqlMedia(quotedNode);
    }

    const parsedViews = tweet.views?.count ? Number(tweet.views.count) : undefined;

    return {
      platform: "x",
      canonicalUrl: normalizedUrl,
      authorName,
      authorHandle: handle,
      authorAvatarUrl: avatarUrl,
      text: cleanText,
      quotedPost: quotedNode?.legacy
        ? {
          authorName: quotedName,
          authorHandle: quotedHandle,
          url: quotedNode.rest_id && quotedHandle
            ? `https://x.com/${quotedHandle}/status/${quotedNode.rest_id}`
            : undefined,
          text: cleanTcoTrailingLink(quotedRawText),
        }
        : undefined,
      stats: {
        replies: tweet.legacy.reply_count,
        reposts: tweet.legacy.retweet_count,
        likes: tweet.legacy.favorite_count,
        views: Number.isFinite(parsedViews) ? parsedViews : undefined,
      },
      media,
      createdAtIso: tweet.legacy.created_at
        ? new Date(tweet.legacy.created_at).toISOString()
        : undefined,
    };
  }

  return undefined;
}

export async function extractXPost(
  tweetId: string,
  canonicalUrl: string,
  fetchFn: typeof fetch = fetch,
  options?: ExtractXPostOptions,
): Promise<ExtractedSocialPost | undefined> {
  const apiToken = options?.getAccessToken
    ? await options.getAccessToken(false)
    : options?.bearerToken;

  if (apiToken) {
    const apiPost = await extractViaXApiV2(
      tweetId,
      canonicalUrl,
      apiToken,
      fetchFn,
      options?.logger,
      options?.getAccessToken,
    );
    if (apiPost) return apiPost;
  }

  const graphqlPost = await extractViaGuestGraphql(
    tweetId,
    canonicalUrl,
    fetchFn,
    options?.logger,
  );
  if (graphqlPost) return graphqlPost;

  const syndicationPost = await extractViaSyndication(
    tweetId,
    canonicalUrl,
    fetchFn,
    options?.logger,
  );
  if (syndicationPost) return syndicationPost;

  return await extractViaOEmbed(tweetId, canonicalUrl, fetchFn, options?.logger);
}
