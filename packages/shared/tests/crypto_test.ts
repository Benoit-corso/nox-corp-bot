import { assert, assertEquals, assertNotEquals } from "@std/assert";
import {
  computePkceChallengeS256,
  computeSybilAccountHash,
  generateOpaqueToken,
  generatePkceVerifier,
  signHmacSha256Hex,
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
