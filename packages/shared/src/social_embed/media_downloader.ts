import type { UploadedMediaFile } from "./types.ts";

/**
 * Vérifie qu'une URL est strictement HTTPS et publique (protection anti-SSRF contre réseaux internes/loopback).
 */
export function isSafePublicHttpsUrl(urlStr: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || !host.includes(".")) return false; // bloque localhost, redis, postgres_replica, etc.

  if (
    host === "::1" ||
    host.startsWith("fe80:") ||
    host.startsWith("fc00:") ||
    host.startsWith("fd")
  ) {
    return false;
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 127 || a === 10 || a === 0) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
  }

  return true;
}

export type MediaDownloadResult =
  | { ok: true; file: UploadedMediaFile }
  | { ok: false; reason: "too_large" | "unsafe_url" | "fetch_error" };

function inferExtension(contentType: string, urlStr: string): string {
  const ct = contentType.toLowerCase();
  if (ct.includes("video/mp4")) return "mp4";
  if (ct.includes("video/webm")) return "webm";
  if (ct.includes("image/png")) return "png";
  if (ct.includes("image/webp")) return "webp";
  if (ct.includes("image/gif")) return "gif";
  if (ct.includes("image/jpeg") || ct.includes("image/jpg")) return "jpg";
  if (urlStr.includes(".mp4")) return "mp4";
  if (urlStr.includes(".png")) return "png";
  if (urlStr.includes(".webp")) return "webp";
  return "jpg";
}

/**
 * Télécharge en streaming un média distant tout en avortant immédiatement s'il dépasse `maxBytes`.
 */
export async function downloadMediaWithLimit(
  url: string,
  maxBytes: number,
  fetchFn: typeof fetch = fetch,
  index = 1,
): Promise<MediaDownloadResult> {
  if (!isSafePublicHttpsUrl(url)) {
    return { ok: false, reason: "unsafe_url" };
  }

  let res: Response;
  try {
    res = await fetchFn(url, {
      signal: fetchFn === fetch ? AbortSignal.timeout(15_000) : undefined,
      headers: { "User-Agent": "SentinelDiscordBot/1.0" },
    });
  } catch {
    return { ok: false, reason: "fetch_error" };
  }

  if (!res.ok) {
    return { ok: false, reason: "fetch_error" };
  }

  const contentLengthHeader = res.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredSize = Number(contentLengthHeader);
    if (!Number.isNaN(declaredSize) && declaredSize > maxBytes) {
      await res.body?.cancel().catch(() => {});
      return { ok: false, reason: "too_large" };
    }
  }

  const contentType = res.headers.get("content-type")?.split(";")[0].trim() ||
    (url.includes(".mp4") ? "video/mp4" : "image/jpeg");

  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) return { ok: false, reason: "too_large" };
    const ext = inferExtension(contentType, url);
    return {
      ok: true,
      file: { name: `media_${index}.${ext}`, data: buf, contentType },
    };
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;

    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel().catch(() => {});
      return { ok: false, reason: "too_large" };
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const ext = inferExtension(contentType, url);
  return {
    ok: true,
    file: {
      name: `media_${index}.${ext}`,
      data: merged,
      contentType,
    },
  };
}
