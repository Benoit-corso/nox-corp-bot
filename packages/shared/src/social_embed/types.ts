export type SocialPlatform =
  | "x"
  | "instagram"
  | "threads"
  | "facebook"
  | "tiktok"
  | "reddit"
  | "bluesky";

export interface ExtractedMedia {
  kind: "image" | "video";
  url: string;
  alternativeUrls?: string[];
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  mimeType?: string;
}

export interface QuotedSocialPost {
  authorName: string;
  authorHandle?: string;
  url?: string;
  text: string;
}

export interface ExtractedSocialPost {
  platform: SocialPlatform;
  canonicalUrl: string;
  authorName: string;
  authorHandle?: string;
  authorAvatarUrl?: string;
  title?: string;
  text: string;
  translatedText?: string;
  translatedLang?: string;
  quotedPost?: QuotedSocialPost;
  stats?: {
    replies?: number;
    reposts?: number;
    likes?: number;
    views?: number;
  };
  media: ExtractedMedia[];
  createdAtIso?: string;
}

export interface UploadedMediaFile {
  name: string;
  data: Uint8Array;
  contentType: string;
}

export interface SocialCardPayload {
  id: string;
  platform: SocialPlatform;
  canonicalUrl: string;
  authorName: string;
  authorHandle?: string;
  text: string;
  videoUrl: string;
  thumbnailUrl?: string;
}
