import { generateOpaqueToken } from "../crypto.ts";
import type { Logger } from "../logger.ts";
import type { XTokenManager } from "../oauth/providers/x_token_manager.ts";
import type { RuntimeCoordBus } from "../redis/bus.ts";
import { extractBlueskyPost } from "./extractors/bluesky.ts";
import { extractFacebookPost } from "./extractors/facebook.ts";
import { extractMetaOpenGraphPost } from "./extractors/meta_og.ts";
import { extractRedditPost } from "./extractors/reddit.ts";
import { extractThreadsPost } from "./extractors/threads.ts";
import { extractTikTokPost } from "./extractors/tiktok.ts";
import { extractXPost } from "./extractors/x.ts";
import { downloadMediaWithLimit } from "./media_downloader.ts";
import type { TextTranslator } from "./translator.ts";
import type { ExtractedSocialPost, SocialPlatform, UploadedMediaFile } from "./types.ts";
import { detectSocialUrls } from "./url_matcher.ts";

const PLATFORM_COLORS: Record<SocialPlatform, number> = {
  x: 0x5865f2,
  instagram: 0xe1306c,
  threads: 0x101010,
  facebook: 0x1877f2,
  tiktok: 0x00f2ea,
  reddit: 0xff4500,
  bluesky: 0x0085ff,
};

const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  x: "X / Twitter",
  instagram: "Instagram",
  threads: "Threads",
  facebook: "Facebook",
  tiktok: "TikTok",
  reddit: "Reddit",
  bluesky: "Bluesky",
};

/**
 * Formate un compteur numérique de manière compacte (`1300` -> `1.3K`).
 */
export function formatCompactCount(n: number): string {
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (n >= 1_000) {
    return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  }
  return String(n);
}

export interface BuiltSocialEmbed {
  author: {
    name: string;
    url?: string;
    iconUrl?: string;
  };
  title?: string;
  description: string;
  url: string;
  color: number;
  imageUrl?: string;
  footerText: string;
  timestampIso?: string;
}

export interface SocialGalleryEmbed {
  author?: {
    name: string;
    url?: string;
    iconUrl?: string;
  };
  title?: string;
  description: string;
  url: string;
  color: number;
  imageUrl?: string;
  footerText?: string;
  timestampIso?: string;
}

/**
 * Formate la ligne compacte de statistiques sociales (`💬 1  🔁 6  ❤️ 28  👁️ 1.3K`).
 */
export function formatSocialStatsLine(stats?: ExtractedSocialPost["stats"]): string | undefined {
  if (!stats) return undefined;
  const statTokens: string[] = [];
  if (typeof stats.replies === "number") {
    statTokens.push(`💬 ${formatCompactCount(stats.replies)}`);
  }
  if (typeof stats.reposts === "number") {
    statTokens.push(`🔁 ${formatCompactCount(stats.reposts)}`);
  }
  if (typeof stats.likes === "number") {
    statTokens.push(`❤️ ${formatCompactCount(stats.likes)}`);
  }
  if (typeof stats.views === "number") {
    statTokens.push(`👁️ ${formatCompactCount(stats.views)}`);
  }
  return statTokens.length > 0 ? statTokens.join("  ") : undefined;
}

/**
 * Construit un Embed Discord fidèle au rendu riche type FixupX à partir d'un post extrait.
 */
export function buildSocialDiscordEmbed(
  post: ExtractedSocialPost,
  fallbackImageUrl?: string,
): BuiltSocialEmbed {
  const parts: string[] = [];

  if (post.text) {
    parts.push(post.text);
  }

  if (post.quotedPost) {
    const q = post.quotedPost;
    const qAuthor = q.authorHandle ? `${q.authorName} (@${q.authorHandle})` : q.authorName;
    const qHeader = q.url ? `**Citation de [${qAuthor}](${q.url})**` : `**Citation de ${qAuthor}**`;
    const quotedLines = q.text
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
    parts.push(`${qHeader}\n${quotedLines}`);
  }

  if (post.translatedText && post.translatedLang) {
    parts.push(`**Traduction (${post.translatedLang.toUpperCase()}) :**\n${post.translatedText}`);
  }

  const authorDisplay = post.authorHandle
    ? `${post.authorName} (@${post.authorHandle})`
    : post.authorName;

  return {
    author: {
      name: authorDisplay.slice(0, 256),
      url: post.canonicalUrl,
      iconUrl: post.authorAvatarUrl,
    },
    description: parts.join("\n\n").slice(0, 4000),
    url: post.canonicalUrl,
    color: PLATFORM_COLORS[post.platform],
    imageUrl: fallbackImageUrl,
    footerText: PLATFORM_LABELS[post.platform],
    timestampIso: post.createdAtIso,
  };
}

export interface StandaloneSocialEmbedServiceOptions {
  bus: RuntimeCoordBus;
  portalBaseUrl: string;
  maxUploadBytes?: number;
  xBearerToken?: string;
  xTokenManager?: XTokenManager;
  metaAppToken?: string;
  metaAccessToken?: string;
  threadsAccessToken?: string;
  logger?: Logger;
  translator?: TextTranslator;
  fetchFn?: typeof fetch;
}

export interface ResolvedSocialEmbed {
  matchedRawUrl: string;
  post: ExtractedSocialPost;
  embed: BuiltSocialEmbed;
  embeds: SocialGalleryEmbed[];
  statsLine?: string;
  uploadedFiles: UploadedMediaFile[];
  largeVideoCardUrl?: string;
}

/**
 * Service standalone d'extraction, de traduction et d'upload média des publications sociales
 * (sans aucun recours à des domaines proxy tiers).
 */
export class StandaloneSocialEmbedService {
  readonly #bus: RuntimeCoordBus;
  readonly #portalBaseUrl: string;
  readonly #maxUploadBytes: number;
  readonly #xBearerToken?: string;
  readonly #xTokenManager?: XTokenManager;
  readonly #metaAppToken?: string;
  readonly #metaAccessToken?: string;
  readonly #threadsAccessToken?: string;
  readonly #logger?: Logger;
  readonly #translator?: TextTranslator;
  readonly #fetchFn: typeof fetch;

  constructor(options: StandaloneSocialEmbedServiceOptions) {
    this.#bus = options.bus;
    this.#portalBaseUrl = options.portalBaseUrl.replace(/\/+$/, "");
    this.#maxUploadBytes = options.maxUploadBytes ?? 10 * 1024 * 1024;
    this.#xBearerToken = options.xBearerToken;
    this.#xTokenManager = options.xTokenManager;
    this.#metaAppToken = options.metaAppToken;
    this.#metaAccessToken = options.metaAccessToken;
    this.#threadsAccessToken = options.threadsAccessToken;
    this.#logger = options.logger;
    this.#translator = options.translator;
    this.#fetchFn = options.fetchFn ?? fetch;
  }

  async resolveFromContent(
    content: string,
    options: { disabledPlatforms?: SocialPlatform[]; translateLang?: string } = {},
  ): Promise<ResolvedSocialEmbed | undefined> {
    const detected = detectSocialUrls(content, options.disabledPlatforms);
    if (detected.length === 0) return undefined;

    const first = detected[0];
    let post: ExtractedSocialPost | undefined;

    if (first.platform === "x" && first.ids.tweetId) {
      post = await extractXPost(first.ids.tweetId, first.cleanUrl, this.#fetchFn, {
        bearerToken: this.#xBearerToken,
        getAccessToken: this.#xTokenManager
          ? (force) => this.#xTokenManager!.getValidAccessToken(force)
          : undefined,
        logger: this.#logger,
      });
    } else if (first.platform === "bluesky" && first.ids.handleOrDid && first.ids.rkey) {
      post = await extractBlueskyPost(
        first.ids.handleOrDid,
        first.ids.rkey,
        first.cleanUrl,
        this.#fetchFn,
      );
    } else if (first.platform === "reddit") {
      post = await extractRedditPost(first.cleanUrl, this.#fetchFn);
    } else if (first.platform === "tiktok") {
      post = await extractTikTokPost(first.cleanUrl, this.#fetchFn);
    } else if (first.platform === "instagram") {
      post = await extractMetaOpenGraphPost("instagram", first.cleanUrl, this.#fetchFn, {
        metaAppToken: this.#metaAppToken,
        metaAccessToken: this.#metaAccessToken,
        logger: this.#logger,
      });
    } else if (first.platform === "threads") {
      post = await extractThreadsPost(first.cleanUrl, this.#fetchFn, {
        threadsAccessToken: this.#threadsAccessToken,
        logger: this.#logger,
      });
    } else if (first.platform === "facebook") {
      post = await extractFacebookPost(first.cleanUrl, this.#fetchFn, {
        metaAppToken: this.#metaAppToken,
        metaAccessToken: this.#metaAccessToken,
        logger: this.#logger,
      });
    }

    if (!post) {
      this.#logger?.warn("Social post extraction returned empty", {
        platform: first.platform,
        url: first.cleanUrl,
      });
      return undefined;
    }

    if (options.translateLang && post.text && this.#translator) {
      const translated = await this.#translator.translate(post.text, options.translateLang);
      if (translated) {
        post.translatedText = translated;
        post.translatedLang = options.translateLang;
      }
    }

    const uploadedFiles: UploadedMediaFile[] = [];
    const fallbackImageUrls: string[] = [];
    let largeVideoCardUrl: string | undefined;

    const mediaSlice = post.media.slice(0, 20);
    const downloadedSlots: Array<UploadedMediaFile | undefined> = new Array(mediaSlice.length);

    for (let batchStart = 0; batchStart < mediaSlice.length; batchStart += 5) {
      const batch = mediaSlice.slice(batchStart, batchStart + 5);
      await Promise.all(
        batch.map(async (media, offset) => {
          const mediaIndex = batchStart + offset + 1;
          const candidates = [media.url, ...(media.alternativeUrls ?? [])];
          for (const candidateUrl of candidates) {
            const dl = await downloadMediaWithLimit(
              candidateUrl,
              this.#maxUploadBytes,
              this.#fetchFn,
              mediaIndex,
            );
            if (dl.ok) {
              downloadedSlots[batchStart + offset] = dl.file;
              return;
            }
          }
        }),
      );
    }

    for (let i = 0; i < mediaSlice.length; i++) {
      const file = downloadedSlots[i];
      if (file) {
        uploadedFiles.push(file);
        continue;
      }

      const media = mediaSlice[i];
      // Média > limite Discord ou téléchargement refusé : on utilise le média hébergé par la plateforme
      if (media.kind === "image" && fallbackImageUrls.length < 4) {
        fallbackImageUrls.push(media.url);
      } else if (media.kind === "video" && !largeVideoCardUrl) {
        const cardId = generateOpaqueToken(12);
        await this.#bus.saveSocialMediaCard(cardId, {
          id: cardId,
          platform: post.platform,
          canonicalUrl: post.canonicalUrl,
          authorName: post.authorHandle
            ? `${post.authorName} (@${post.authorHandle})`
            : post.authorName,
          authorHandle: post.authorHandle,
          text: post.text.slice(0, 280),
          videoUrl: media.url,
          thumbnailUrl: media.thumbnailUrl,
        });
        largeVideoCardUrl = `${this.#portalBaseUrl}/m/${cardId}`;
        if (fallbackImageUrls.length === 0 && media.thumbnailUrl) {
          fallbackImageUrls.push(media.thumbnailUrl);
        }
      }
    }

    const primaryEmbed = buildSocialDiscordEmbed(post, fallbackImageUrls[0]);
    const embeds: SocialGalleryEmbed[] = [primaryEmbed];
    for (const extraImageUrl of fallbackImageUrls.slice(1)) {
      embeds.push({
        description: "",
        url: post.canonicalUrl,
        color: primaryEmbed.color,
        imageUrl: extraImageUrl,
      });
    }

    return {
      matchedRawUrl: first.rawUrl,
      post,
      embed: primaryEmbed,
      embeds,
      statsLine: formatSocialStatsLine(post.stats),
      uploadedFiles,
      largeVideoCardUrl,
    };
  }
}
