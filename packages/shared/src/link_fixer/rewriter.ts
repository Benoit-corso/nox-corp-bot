export type LinkFixRuleId =
  | "x"
  | "instagram"
  | "threads"
  | "facebook"
  | "tiktok"
  | "reddit"
  | "bluesky";

export interface LinkRewriteOptions {
  disabledRules?: LinkFixRuleId[];
  translateLang?: string;
}

export interface LinkReplacement {
  ruleId: LinkFixRuleId;
  original: string;
  rewritten: string;
  translated: boolean;
}

export interface LinkRewriteResult {
  modified: boolean;
  content: string;
  replacements: LinkReplacement[];
}

interface DomainRule {
  id: LinkFixRuleId;
  hosts: Set<string>;
  translationHosts?: Set<string>;
  targetHost: string;
  pathPattern: RegExp;
  supportsTranslation?: boolean;
}

const DOMAIN_RULES: DomainRule[] = [
  {
    id: "x",
    hosts: new Set(["x.com", "www.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com"]),
    translationHosts: new Set([
      "fixupx.com",
      "www.fixupx.com",
      "fxtwitter.com",
      "www.fxtwitter.com",
      "vxtwitter.com",
    ]),
    targetHost: "fixupx.com",
    pathPattern: /^\/(?:i\/web\/status|[A-Za-z0-9_]+\/status)\/\d+/i,
    supportsTranslation: true,
  },
  {
    id: "instagram",
    hosts: new Set(["instagram.com", "www.instagram.com"]),
    targetHost: "kkinstagram.com",
    pathPattern: /^\/(?:p|reel|reels|tv|stories)\/[A-Za-z0-9_-]+/i,
  },
  {
    id: "threads",
    hosts: new Set(["threads.net", "www.threads.net", "threads.com", "www.threads.com"]),
    targetHost: "threads.moe",
    pathPattern: /^\/@?[A-Za-z0-9_.]+\/post\/[A-Za-z0-9_-]+/i,
  },
  {
    id: "facebook",
    hosts: new Set([
      "facebook.com",
      "www.facebook.com",
      "m.facebook.com",
      "web.facebook.com",
      "fb.watch",
    ]),
    targetHost: "facebookez.com",
    pathPattern:
      /^\/(?:share\/(?:p|r|v)\/[A-Za-z0-9_-]+|(?:reel|reels)\/[A-Za-z0-9_-]+|watch|photo|[^/]+\/(?:posts|videos)\/[^/?]+|[A-Za-z0-9_-]+)/i,
  },
  {
    id: "tiktok",
    hosts: new Set(["tiktok.com", "www.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"]),
    targetHost: "vxtiktok.com",
    pathPattern: /^\/(?:@[A-Za-z0-9_.]+\/video\/\d+|t\/[A-Za-z0-9_-]+|[A-Za-z0-9_-]{6,})/i,
  },
  {
    id: "reddit",
    hosts: new Set(["reddit.com", "www.reddit.com", "old.reddit.com"]),
    targetHost: "rxddit.com",
    pathPattern: /^\/r\/[A-Za-z0-9_]+\/(?:comments|s)\/[A-Za-z0-9_]+/i,
  },
  {
    id: "bluesky",
    hosts: new Set(["bsky.app", "www.bsky.app"]),
    targetHost: "bskx.app",
    pathPattern: /^\/profile\/[A-Za-z0-9_.:-]+\/post\/[A-Za-z0-9]+/i,
  },
];

const TRACKING_PARAMS = new Set([
  "s",
  "t",
  "igsh",
  "igshid",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "fbclid",
  "ref_src",
  "ref_url",
]);

/**
 * Découpe le message en préservant intacts les blocs de code Markdown et les URLs entre `<...>`.
 */
const PROTECTED_OR_URL_REGEX =
  /(```[\s\S]*?```|`[^`\n]+`|<https?:\/\/[^>\s]+>|https?:\/\/[^\s<>()]+)/g;

/**
 * Réécrit les liens sociaux d'un message Discord vers leurs proxys d'embeds (`fixupx`, `kkinstagram`, `threads.moe`, etc.).
 */
export function rewriteSocialLinks(
  content: string,
  options: LinkRewriteOptions = {},
): LinkRewriteResult {
  const disabled = new Set<LinkFixRuleId>(options.disabledRules ?? []);
  const rawLang = options.translateLang?.trim().toLowerCase();
  const normalizedLang = rawLang && /^[a-z]{2}$/.test(rawLang) ? rawLang : undefined;
  const replacements: LinkReplacement[] = [];

  const rewrittenContent = content.replace(PROTECTED_OR_URL_REGEX, (token) => {
    // Blocs de code ou liens explicitement échappés `<https://...>` -> conserver tels quels
    if (token.startsWith("`") || token.startsWith("<")) {
      return token;
    }

    // Gérer la ponctuation finale fréquente en prose (ex: `.`, `,`, `!`, `?`)
    let cleanToken = token;
    let trailingPunctuation = "";
    const trailingMatch = cleanToken.match(/([.,!?;:]+)$/);
    if (trailingMatch) {
      trailingPunctuation = trailingMatch[1];
      cleanToken = cleanToken.slice(0, -trailingPunctuation.length);
    }

    let parsed: URL;
    try {
      parsed = new URL(cleanToken);
    } catch {
      return token;
    }

    const hostname = parsed.hostname.toLowerCase();
    const rule = DOMAIN_RULES.find((r) =>
      r.hosts.has(hostname) || (normalizedLang !== undefined && r.translationHosts?.has(hostname))
    );
    if (!rule || disabled.has(rule.id)) {
      return token;
    }

    if (!rule.pathPattern.test(parsed.pathname)) {
      return token;
    }

    parsed.hostname = rule.targetHost;
    parsed.protocol = "https:";
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith("utm_")) {
        parsed.searchParams.delete(key);
      }
    }

    let translated = false;
    if (normalizedLang && rule.supportsTranslation) {
      const cleanPath = parsed.pathname.replace(/\/[a-z]{2}\/?$/i, "").replace(/\/+$/, "");
      parsed.pathname = `${cleanPath}/${normalizedLang}`;
      translated = true;
    }

    const rewritten = parsed.toString();
    replacements.push({
      ruleId: rule.id,
      original: cleanToken,
      rewritten,
      translated,
    });
    return `${rewritten}${trailingPunctuation}`;
  });

  return {
    modified: replacements.length > 0,
    content: rewrittenContent,
    replacements,
  };
}
