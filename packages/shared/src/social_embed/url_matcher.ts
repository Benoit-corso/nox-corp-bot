import type { SocialPlatform } from "./types.ts";

export interface DetectedSocialUrl {
  platform: SocialPlatform;
  rawUrl: string;
  cleanUrl: string;
  ids: Record<string, string>;
}

interface PlatformPattern {
  platform: SocialPlatform;
  hosts: Set<string>;
  matchPath: (pathname: string) => Record<string, string> | undefined;
}

const PLATFORM_PATTERNS: PlatformPattern[] = [
  {
    platform: "x",
    hosts: new Set(["x.com", "www.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com"]),
    matchPath: (pathname) => {
      const m = pathname.match(/^\/(?:i\/web\/status|([A-Za-z0-9_]+)\/status)\/(\d+)/i);
      if (!m) return undefined;
      return {
        ...(m[1] ? { handle: m[1] } : {}),
        tweetId: m[2],
      };
    },
  },
  {
    platform: "instagram",
    hosts: new Set(["instagram.com", "www.instagram.com"]),
    matchPath: (pathname) => {
      const m = pathname.match(/^\/(p|reel|reels|tv|stories)\/([A-Za-z0-9_-]+)/i);
      if (!m) return undefined;
      return { kind: m[1].toLowerCase(), shortcode: m[2] };
    },
  },
  {
    platform: "threads",
    hosts: new Set(["threads.net", "www.threads.net", "threads.com", "www.threads.com"]),
    matchPath: (pathname): Record<string, string> | undefined => {
      const m = pathname.match(/^\/@?([A-Za-z0-9_.]+)\/post\/([A-Za-z0-9_-]+)/i);
      if (m) return { handle: m[1], postId: m[2] };
      const share = pathname.match(/^\/(?:share|t)\/([A-Za-z0-9_-]+)/i);
      if (share) return { shareId: share[1] };
      return undefined;
    },
  },
  {
    platform: "facebook",
    hosts: new Set([
      "facebook.com",
      "www.facebook.com",
      "m.facebook.com",
      "web.facebook.com",
      "fb.watch",
    ]),
    matchPath: (pathname): Record<string, string> | undefined => {
      const share = pathname.match(/^\/share\/(p|r|v)\/([A-Za-z0-9_-]+)/i);
      if (share) return { kind: share[1].toLowerCase(), postId: share[2] };
      const reel = pathname.match(/^\/(?:reel|reels)\/([A-Za-z0-9_-]+)/i);
      if (reel) return { kind: "reel", postId: reel[1] };
      const post = pathname.match(/^\/([^/]+)\/(posts|videos)\/([^/?]+)/i);
      if (post) return { author: post[1], kind: post[2].toLowerCase(), postId: post[3] };
      if (/^\/(?:watch|photo)\/?$/i.test(pathname)) return { kind: "watch" };
      const fbWatch = pathname.match(/^\/([A-Za-z0-9_-]{5,})\/?$/i);
      if (fbWatch) return { kind: "watch", postId: fbWatch[1] };
      return undefined;
    },
  },
  {
    platform: "tiktok",
    hosts: new Set(["tiktok.com", "www.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"]),
    matchPath: (pathname): Record<string, string> | undefined => {
      const full = pathname.match(/^\/@([A-Za-z0-9_.]+)\/video\/(\d+)/i);
      if (full) return { handle: full[1], videoId: full[2] };
      const shortMatch = pathname.match(/^\/(?:t\/)?([A-Za-z0-9_-]{6,})/i);
      if (shortMatch) return { shortCode: shortMatch[1] };
      return undefined;
    },
  },
  {
    platform: "reddit",
    hosts: new Set(["reddit.com", "www.reddit.com", "old.reddit.com"]),
    matchPath: (pathname) => {
      const m = pathname.match(/^\/r\/([A-Za-z0-9_]+)\/(?:comments|s)\/([A-Za-z0-9_]+)/i);
      if (!m) return undefined;
      return { subreddit: m[1], postId: m[2] };
    },
  },
  {
    platform: "bluesky",
    hosts: new Set(["bsky.app", "www.bsky.app"]),
    matchPath: (pathname) => {
      const m = pathname.match(/^\/profile\/([A-Za-z0-9_.:-]+)\/post\/([A-Za-z0-9]+)/i);
      if (!m) return undefined;
      return { handleOrDid: m[1], rkey: m[2] };
    },
  },
];

const TRACKING_PARAMS = new Set([
  "s",
  "t",
  "igsh",
  "igshid",
  "fbclid",
  "ref_src",
  "ref_url",
]);

const PROTECTED_OR_URL_REGEX =
  /(```[\s\S]*?```|`[^`\n]+`|<https?:\/\/[^>\s]+>|https?:\/\/[^\s<>()]+)/g;

/**
 * Détecte les URLs sociales supportées dans un message tout en ignorant les blocs de code et `<liens>`.
 */
export function detectSocialUrls(
  content: string,
  disabledPlatforms: SocialPlatform[] = [],
): DetectedSocialUrl[] {
  const disabled = new Set(disabledPlatforms);
  const found: DetectedSocialUrl[] = [];
  const matches = content.matchAll(PROTECTED_OR_URL_REGEX);

  for (const match of matches) {
    const token = match[0];
    if (token.startsWith("`") || token.startsWith("<")) continue;

    let cleanToken = token;
    const trailingMatch = cleanToken.match(/([.,!?;:]+)$/);
    if (trailingMatch) {
      cleanToken = cleanToken.slice(0, -trailingMatch[1].length);
    }

    let parsed: URL;
    try {
      parsed = new URL(cleanToken);
    } catch {
      continue;
    }

    const hostname = parsed.hostname.toLowerCase();
    const pattern = PLATFORM_PATTERNS.find((p) => p.hosts.has(hostname));
    if (!pattern || disabled.has(pattern.platform)) continue;

    const ids = pattern.matchPath(parsed.pathname);
    if (!ids) continue;

    parsed.protocol = "https:";
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith("utm_")) {
        parsed.searchParams.delete(key);
      }
    }

    found.push({
      platform: pattern.platform,
      rawUrl: cleanToken,
      cleanUrl: parsed.toString(),
      ids,
    });
  }

  return found;
}
