import { assertEquals } from "@std/assert";
import { rewriteSocialLinks } from "../src/link_fixer/rewriter.ts";

Deno.test("link_fixer - rewrites X, Twitter, Instagram, Threads, TikTok, Reddit and Bluesky URLs", () => {
  const input = [
    "Regarde ce post X https://x.com/deno_land/status/1800000000000000000?s=20&t=abc",
    "et Twitter https://twitter.com/user/status/12345?utm_source=share",
    "et Insta https://www.instagram.com/reel/C9abcDEF/?igsh=MzRlODBiNWFlZA==",
    "et Threads https://www.threads.net/@zuck/post/C8xyz123",
    "et Threads.com https://threads.com/@zuck/post/C8xyz456",
    "et TikTok https://www.tiktok.com/@creator/video/7300000000000000000",
    "et Reddit https://www.reddit.com/r/deno/comments/1abcde/deno_2_release/",
    "et Bluesky https://bsky.app/profile/deno.land/post/3kxyz",
  ].join("\n");

  const result = rewriteSocialLinks(input);
  assertEquals(result.modified, true);
  assertEquals(result.replacements.length, 8);
  assertEquals(
    result.content,
    [
      "Regarde ce post X https://fixupx.com/deno_land/status/1800000000000000000",
      "et Twitter https://fixupx.com/user/status/12345",
      "et Insta https://kkinstagram.com/reel/C9abcDEF/",
      "et Threads https://threads.moe/@zuck/post/C8xyz123",
      "et Threads.com https://threads.moe/@zuck/post/C8xyz456",
      "et TikTok https://vxtiktok.com/@creator/video/7300000000000000000",
      "et Reddit https://rxddit.com/r/deno/comments/1abcde/deno_2_release/",
      "et Bluesky https://bskx.app/profile/deno.land/post/3kxyz",
    ].join("\n"),
  );
});

Deno.test("link_fixer - ignores suppressed <links>, inline code and fenced code blocks", () => {
  const input = [
    "Pas d'embed: <https://x.com/user/status/111>",
    "Code inline: `https://instagram.com/p/ABC123/`",
    "```md\nhttps://threads.net/@dev/post/999\n```",
  ].join("\n");

  const result = rewriteSocialLinks(input);
  assertEquals(result.modified, false);
  assertEquals(result.content, input);
});

Deno.test("link_fixer - ignores profile root URLs that are not posts when required and respects disabled rules", () => {
  const rootOnly = "Mon profil: https://x.com/deno_land";
  assertEquals(rewriteSocialLinks(rootOnly).modified, false);

  const disabledX = rewriteSocialLinks("https://x.com/user/status/12345", {
    disabledRules: ["x"],
  });
  assertEquals(disabledX.modified, false);
});
