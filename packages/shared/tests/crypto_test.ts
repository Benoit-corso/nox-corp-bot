import { assert, assertEquals, assertNotEquals } from "@std/assert";
import {
  bytesToHex,
  computePkceChallengeS256,
  computeSybilAccountHash,
  generateOpaqueToken,
  generatePkceVerifier,
  signHmacSha256Hex,
  verifyDiscordEd25519Signature,
  verifyHmacSha256Hex,
} from "../src/crypto.ts";

Deno.test("crypto - generateOpaqueToken produces URL-safe high-entropy unique tokens", () => {
  const t1 = generateOpaqueToken(32);
  const t2 = generateOpaqueToken(32);
  assertNotEquals(t1, t2);
  assert(t1.length >= 43);
  assert(/^[A-Za-z0-9_-]+$/.test(t1));
});

Deno.test("crypto - RFC 7636 Appendix B PKCE S256 test vector", async () => {
  const rfcVerifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  const challenge = await computePkceChallengeS256(rfcVerifier);
  assertEquals(challenge, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");

  const generatedVerifier = generatePkceVerifier();
  assert(generatedVerifier.length >= 43 && generatedVerifier.length <= 128);
});

Deno.test("crypto - computeSybilAccountHash is deterministic and domain-separated", async () => {
  const pepper = "super_secret_pepper_at_least_32_characters_long";
  const h1 = await computeSybilAccountHash(pepper, "x", "123456789");
  const h2 = await computeSybilAccountHash(pepper, "x", "123456789");
  const hDifferentProvider = await computeSybilAccountHash(pepper, "twitch", "123456789");
  const hDifferentPepper = await computeSybilAccountHash(
    "another_secret_pepper_at_least_32_characters_long",
    "x",
    "123456789",
  );

  assertEquals(h1, h2);
  assertEquals(h1.length, 64);
  assertNotEquals(h1, hDifferentProvider);
  assertNotEquals(h1, hDifferentPepper);
});

Deno.test("crypto - HMAC-SHA256 webhook signature generation and constant-time check", async () => {
  const secret = "webhook_signing_secret_1234567890";
  const payload = JSON.stringify({ title: "Breaking News", url: "https://example.com" });
  const sig = await signHmacSha256Hex(secret, payload);

  assertEquals(await verifyHmacSha256Hex(secret, payload, sig), true);
  assertEquals(await verifyHmacSha256Hex(secret, payload, `sha256=${sig}`), true);
  assertEquals(await verifyHmacSha256Hex(secret, payload + "tampered", sig), false);
  assertEquals(await verifyHmacSha256Hex("wrong_secret", payload, sig), false);
});

Deno.test("crypto - verifyDiscordEd25519Signature validates Ed25519 Discord Interactions/Webhooks signatures", async () => {
  const kp = (await crypto.subtle.generateKey(
    { name: "Ed25519" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const rawPub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const pubHex = bytesToHex(rawPub);

  const timestamp = "1735390000";
  const body = JSON.stringify({ type: 1 });
  const msgBytes = new TextEncoder().encode(`${timestamp}${body}`);
  const sig = new Uint8Array(
    await crypto.subtle.sign("Ed25519", kp.privateKey, msgBytes.buffer as ArrayBuffer),
  );
  const sigHex = bytesToHex(sig);

  assertEquals(await verifyDiscordEd25519Signature(pubHex, sigHex, timestamp, body), true);
  assertEquals(
    await verifyDiscordEd25519Signature(pubHex, sigHex, timestamp, body + " "),
    false,
  );
  assertEquals(
    await verifyDiscordEd25519Signature(pubHex, "00".repeat(64), timestamp, body),
    false,
  );
  assertEquals(await verifyDiscordEd25519Signature("invalid", sigHex, timestamp, body), false);
});
