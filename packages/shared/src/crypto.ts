const encoder = new TextEncoder();

/**
 * Encode un tableau d'octets en Base64URL sans remplissage `=`.
 */
export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/**
 * Encode un tableau d'octets en chaîne hexadécimale minuscule.
 */
export function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Convertit une chaîne hexadécimale en tableau d'octets (`undefined` si invalide).
 */
export function hexToBytes(hex: string): Uint8Array | undefined {
  const clean = hex.trim();
  if (clean.length === 0 || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    return undefined;
  }
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Vérifie la signature cryptographique `Ed25519` des requêtes entrantes Discord
 * (Interactions Endpoint URL & Webhook Events URL).
 */
export async function verifyDiscordEd25519Signature(
  publicKeyHex: string,
  signatureHex: string,
  timestamp: string,
  rawBody: string,
): Promise<boolean> {
  if (!publicKeyHex || !signatureHex || !timestamp) return false;
  const keyBytes = hexToBytes(publicKeyHex);
  const sigBytes = hexToBytes(signatureHex);
  if (!keyBytes || keyBytes.byteLength !== 32 || !sigBytes || sigBytes.byteLength !== 64) {
    return false;
  }

  try {
    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      keyBytes.buffer as ArrayBuffer,
      { name: "Ed25519" },
      false,
      ["verify"],
    );
    const payload = encoder.encode(`${timestamp}${rawBody}`);
    return await crypto.subtle.verify(
      "Ed25519",
      cryptoKey,
      sigBytes.buffer as ArrayBuffer,
      payload.buffer as ArrayBuffer,
    );
  } catch {
    return false;
  }
}

/**
 * Génère un jeton aléatoire cryptographiquement sûr encodé en Base64URL.
 */
export function generateOpaqueToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

/**
 * Génère un `code_verifier` conforme à la RFC 7636 (PKCE).
 */
export function generatePkceVerifier(): string {
  return generateOpaqueToken(32);
}

/**
 * Calcule le `code_challenge` PKCE selon la méthode `S256` (`BASE64URL(SHA256(verifier))`).
 */
export async function computePkceChallengeS256(codeVerifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(codeVerifier));
  return base64UrlEncode(new Uint8Array(digest));
}

/**
 * Calcule une signature `HMAC-SHA256` hexadécimale.
 */
export async function signHmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return bytesToHex(new Uint8Array(sig));
}

/**
 * Vérifie en temps constant une signature `HMAC-SHA256` hexadécimale (avec ou sans préfixe `sha256=`).
 */
export async function verifyHmacSha256Hex(
  secret: string,
  message: string,
  providedSignature: string,
): Promise<boolean> {
  const cleanProvided = providedSignature.startsWith("sha256=")
    ? providedSignature.slice("sha256=".length)
    : providedSignature;
  const expected = await signHmacSha256Hex(secret, message);
  if (cleanProvided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ cleanProvided.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Calcule l'empreinte anti-multicompte irréversible d'un compte social externe.
 * Séparation de domaine stricte : `sybil:v1:<provider>:<externalUserId>`.
 */
export async function computeSybilAccountHash(
  pepper: string,
  provider: string,
  externalUserId: string,
): Promise<string> {
  return await signHmacSha256Hex(
    pepper,
    `sybil:v1:${provider.toLowerCase()}:${externalUserId.trim()}`,
  );
}

/**
 * Échappe les caractères spéciaux HTML contre toute injection XSS.
 */
export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
