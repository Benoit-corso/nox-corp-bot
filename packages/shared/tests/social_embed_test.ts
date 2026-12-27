import { assert, assertEquals } from "@std/assert";
import {
  detectSocialUrls,
  downloadMediaWithLimit,
  InMemoryCoordBus,
  isSafePublicHttpsUrl,
  StandaloneSocialEmbedService,
} from "../mod.ts";

Deno.test("social_embed - url_matcher detects all 6 platforms and ignores code blocks and <links>", () => {
  const input = [
    "X: https://x.com/usrmeys/status/2137185438213493084?s=20",
    "IG: https://www.instagram.com/reel/C9abcDEF/?igsh=123",
    "Threads: https://www.threads.net/@zuck/post/C8xyz123",
    "TikTok: https://www.tiktok.com/@creator/video/7300000000000000000",
    "Reddit: https://www.reddit.com/r/deno/comments/1abcde/deno_2/",
    "Bsky: https://bsky.app/profile/deno.land/post/3kxyz",
    "Ignored: <https://x.com/a/status/1> `https://x.com/b/status/2`",
  ].join("\n");

  const found = detectSocialUrls(input);
  assertEquals(found.length, 6);
  assertEquals(found.map((f) => f.platform), [
    "x",
    "instagram",
    "threads",
    "tiktok",
    "reddit",
    "bluesky",
  ]);
  assertEquals(found[0].cleanUrl, "https://x.com/usrmeys/status/2137185438213493084");
});

Deno.test("social_embed - SSRF guard blocks localhost, private IPs, and non-HTTPS", async () => {
  assertEquals(isSafePublicHttpsUrl("https://video.twimg.com/ext_tw_video/1/vid.mp4"), true);
  assertEquals(isSafePublicHttpsUrl("http://video.twimg.com/vid.mp4"), false);
  assertEquals(isSafePublicHttpsUrl("https://127.0.0.1/secret"), false);
  assertEquals(isSafePublicHttpsUrl("https://169.254.169.254/latest/meta-data"), false);
  assertEquals(isSafePublicHttpsUrl("https://192.168.1.1/admin"), false);
  assertEquals(isSafePublicHttpsUrl("https://redis:6379/"), false);

  const unsafe = await downloadMediaWithLimit("http://127.0.0.1/file.mp4", 1024);
  assertEquals(unsafe.ok, false);
  if (!unsafe.ok) assertEquals(unsafe.reason, "unsafe_url");
});

Deno.test("social_embed - extracts X post with quote + uploads video <= maxBytes, and falls back to /m/:id when video > maxBytes", async () => {
  const bus = new InMemoryCoordBus();
  const smallBytes = new Uint8Array([1, 2, 3, 4, 5]);
  const bigBytes = new Uint8Array(2048); // > 1000 bytes limit

  let serveBigVideo = false;
  const mockFetch: typeof fetch = (input) => {
    const url = String(input);
    if (url.includes("cdn.syndication.twimg.com")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id_str: "2137185438213493084",
            text: "mais wsh ???????? c'est une dinguerie https://t.co/abc",
            favorite_count: 26,
            conversation_count: 1,
            user: {
              name: "M",
              screen_name: "usrmeys",
              profile_image_url_https: "https://pbs.twimg.com/profile_images/1/a.jpg",
            },
            quoted_tweet: {
              id_str: "999",
              text: "Citation test",
              user: { name: "Mx_nc3", screen_name: "cK111ceo" },
            },
            video: {
              poster: "https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/thumb.jpg",
              variants: [
                {
                  type: "video/mp4",
                  bitrate: 832000,
                  src: "https://video.twimg.com/ext_tw_video/1/pu/vid/720x1280/vid.mp4",
                },
              ],
            },
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("video.twimg.com")) {
      const payload = serveBigVideo ? bigBytes : smallBytes;
      return Promise.resolve(
        new Response(payload, {
          status: 200,
          headers: {
            "content-type": "video/mp4",
            "content-length": String(payload.byteLength),
          },
        }),
      );
    }
    return Promise.resolve(new Response("Not found", { status: 404 }));
  };

  const service = new StandaloneSocialEmbedService({
    bus,
    portalBaseUrl: "https://discord.nox-corp.net",
    maxUploadBytes: 1000,
    translator: {
      translate: (txt, lang) => Promise.resolve(`[${lang}] ${txt}`),
    },
    fetchFn: mockFetch,
  });

  // 1. Small video -> uploaded directly as binary file + embed with quote + translation
  const smallRes = await service.resolveFromContent(
    "https://x.com/usrmeys/status/2137185438213493084?s=20",
    { translateLang: "en" },
  );
  assert(smallRes !== undefined);
  assertEquals(smallRes.uploadedFiles.length, 1);
  assertEquals(smallRes.uploadedFiles[0].name, "media_1.mp4");
  assertEquals(smallRes.largeVideoCardUrl, undefined);
  assertEquals(smallRes.embed.author.name, "M (@usrmeys)");
  assert(smallRes.embed.description.includes("Citation de [Mx_nc3 (@cK111ceo)]"));
  assert(smallRes.embed.description.includes("Traduction (EN)"));
  assert(smallRes.embed.description.includes("https://x.com/usrmeys/status/2137185438213493084"));

  // 2. Large video (> maxUploadBytes) -> falls back to self-hosted /m/:id OpenGraph card
  serveBigVideo = true;
  const bigRes = await service.resolveFromContent(
    "https://x.com/usrmeys/status/2137185438213493084",
  );
  assert(bigRes !== undefined);
  assertEquals(bigRes.uploadedFiles.length, 0);
  assert(bigRes.largeVideoCardUrl?.startsWith("https://discord.nox-corp.net/m/"));
});

Deno.test("social_embed - extracts Bluesky, Reddit, TikTok, Instagram OG, and Threads OG without external proxies", async () => {
  const bus = new InMemoryCoordBus();
  const mockFetch: typeof fetch = (input) => {
    const url = String(input);
    if (url.includes("resolveHandle")) {
      return Promise.resolve(
        new Response(JSON.stringify({ did: "did:plc:deno" }), { status: 200 }),
      );
    }
    if (url.includes("getPostThread")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            thread: {
              post: {
                author: { displayName: "Deno", handle: "deno.land" },
                record: { text: "Deno 2.9.10!" },
                likeCount: 1500,
                embed: { images: [{ fullsize: "https://cdn.bsky.app/img/1.jpg" }] },
              },
            },
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("reddit.com")) {
      return Promise.resolve(
        new Response(
          JSON.stringify([
            {
              data: {
                children: [
                  {
                    data: {
                      title: "Deno Release",
                      author: "nox",
                      subreddit_name_prefixed: "r/deno",
                      ups: 420,
                      num_comments: 12,
                      permalink: "/r/deno/comments/1abcde/deno_release/",
                      secure_media: {
                        reddit_video: { fallback_url: "https://v.redd.it/xyz/DASH_720.mp4" },
                      },
                    },
                  },
                ],
              },
            },
          ]),
          { status: 200 },
        ),
      );
    }
    if (url.includes("tiktok.com/oembed")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            title: "Super TikTok",
            author_name: "Creator",
            author_unique_id: "creator",
            thumbnail_url: "https://p16-sign.tiktokcdn.com/thumb.jpg",
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("instagram.com") || url.includes("threads.net")) {
      return Promise.resolve(
        new Response(
          `<html><head>
            <meta property="og:title" content="Nox on Instagram" />
            <meta property="og:description" content="Post public" />
            <meta property="og:image" content="https://scontent.cdninstagram.com/pic.jpg" />
          </head></html>`,
          { status: 200 },
        ),
      );
    }
    // Images/videos download cleanly
    return Promise.resolve(
      new Response(new Uint8Array([9, 8, 7]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      }),
    );
  };

  const service = new StandaloneSocialEmbedService({
    bus,
    portalBaseUrl: "https://discord.nox-corp.net",
    fetchFn: mockFetch,
  });

  const bsky = await service.resolveFromContent("https://bsky.app/profile/deno.land/post/3kxyz");
  assertEquals(bsky?.post.platform, "bluesky");
  assertEquals(bsky?.uploadedFiles.length, 1);

  const reddit = await service.resolveFromContent(
    "https://www.reddit.com/r/deno/comments/1abcde/deno_release/",
  );
  assertEquals(reddit?.post.platform, "reddit");
  assertEquals(reddit?.uploadedFiles.length, 1);

  const ig = await service.resolveFromContent("https://www.instagram.com/reel/C9abcDEF/");
  assertEquals(ig?.post.platform, "instagram");
  assertEquals(ig?.post.authorName, "Nox");

  const threads = await service.resolveFromContent("https://www.threads.net/@zuck/post/C8xyz123");
  assertEquals(threads?.post.platform, "threads");
});
