import { assert, assertEquals } from "@std/assert";
import {
  detectSocialUrls,
  downloadMediaWithLimit,
  InMemoryCoordBus,
  isSafePublicHttpsUrl,
  StandaloneSocialEmbedService,
} from "../mod.ts";
import { extractXPost } from "../src/social_embed/extractors/x.ts";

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
  assertEquals(smallRes.embed.url, "https://x.com/usrmeys/status/2137185438213493084");
  assert(smallRes.statsLine?.includes("❤️ 26"));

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

Deno.test("social_embed - X syndication sends Origin header and parses mediaDetails video_info", async () => {
  let capturedOrigin: string | null = null;
  const mockFetch: typeof fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("cdn.syndication.twimg.com")) {
      const headers = new Headers(init?.headers);
      capturedOrigin = headers.get("Origin");
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id_str: "2137185438213493084",
            text: "Test mediaDetails video https://t.co/xyz",
            user: {
              name: "M",
              screen_name: "usrmeys",
            },
            mediaDetails: [
              {
                type: "video",
                media_url_https: "https://pbs.twimg.com/thumb.jpg",
                original_info: { width: 1280, height: 720 },
                video_info: {
                  variants: [
                    {
                      content_type: "application/x-mpegURL",
                      url: "https://video.twimg.com/a.m3u8",
                    },
                    {
                      content_type: "video/mp4",
                      url: "https://video.twimg.com/low.mp4",
                      bitrate: 256000,
                    },
                    {
                      content_type: "video/mp4",
                      url: "https://video.twimg.com/high.mp4",
                      bitrate: 2176000,
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(new Response(null, { status: 404 }));
  };

  const post = await extractXPost(
    "2137185438213493084",
    "https://x.com/usrmeys/status/2137185438213493084",
    mockFetch,
  );

  assertEquals(capturedOrigin, "https://platform.twitter.com");
  assertEquals(post?.authorHandle, "usrmeys");
  assertEquals(post?.text, "Test mediaDetails video");
  assertEquals(post?.media.length, 1);
  assertEquals(post?.media[0].kind, "video");
  assertEquals(post?.media[0].url, "https://video.twimg.com/high.mp4");
  assertEquals(post?.media[0].thumbnailUrl, "https://pbs.twimg.com/thumb.jpg");
});

Deno.test("social_embed - X falls back to publish.twitter.com/oembed when syndication returns 403", async () => {
  const mockFetch: typeof fetch = (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("cdn.syndication.twimg.com")) {
      return Promise.resolve(new Response("Forbidden", { status: 403 }));
    }
    if (url.includes("publish.twitter.com/oembed")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            author_name: "M",
            author_url: "https://twitter.com/usrmeys",
            html:
              '<blockquote class="twitter-tweet"><p lang="fr" dir="ltr">Contenu du tweet &amp; test<br>ligne 2 <a href="https://t.co/abc">pic.twitter.com/abc</a></p>&mdash; M (@usrmeys)</blockquote>',
          }),
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(new Response(null, { status: 404 }));
  };

  const post = await extractXPost(
    "2137185438213493084",
    "https://x.com/usrmeys/status/2137185438213493084",
    mockFetch,
  );

  assertEquals(post?.platform, "x");
  assertEquals(post?.authorName, "M");
  assertEquals(post?.authorHandle, "usrmeys");
  assertEquals(post?.canonicalUrl, "https://x.com/usrmeys/status/2137185438213493084");
  assertEquals(post?.text, "Contenu du tweet & test\nligne 2 pic.twitter.com/abc");
});

Deno.test("social_embed - X Tier 1 API v2 parses tweet, media and impression_count when xBearerToken is configured", async () => {
  const bus = new InMemoryCoordBus();
  let capturedAuth: string | null = null;
  const mockFetch: typeof fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith("https://api.x.com/2/tweets/")) {
      const headers = new Headers(init?.headers);
      capturedAuth = headers.get("Authorization");
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: {
              id: "2137185438213493084",
              text: "API v2 tweet https://t.co/123",
              author_id: "u1",
              created_at: "2026-12-27T20:00:00.000Z",
              attachments: { media_keys: ["m1"] },
              public_metrics: {
                reply_count: 1,
                retweet_count: 5,
                like_count: 26,
                impression_count: 1300,
              },
            },
            includes: {
              users: [
                {
                  id: "u1",
                  name: "M",
                  username: "usrmeys",
                  profile_image_url: "https://pbs.twimg.com/avatar.jpg",
                },
              ],
              media: [
                {
                  media_key: "m1",
                  type: "photo",
                  url: "https://pbs.twimg.com/photo.jpg",
                  width: 800,
                  height: 600,
                },
              ],
            },
          }),
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      }),
    );
  };

  const service = new StandaloneSocialEmbedService({
    bus,
    portalBaseUrl: "https://discord.nox-corp.net",
    xBearerToken: "test-bearer-token",
    fetchFn: mockFetch,
  });

  const resolved = await service.resolveFromContent(
    "https://x.com/usrmeys/status/2137185438213493084?s=20",
  );

  assertEquals(capturedAuth, "Bearer test-bearer-token");
  assertEquals(resolved?.post.text, "API v2 tweet");
  assertEquals(resolved?.post.stats?.views, 1300);
  assertEquals(resolved?.post.stats?.reposts, 5);
  assertEquals(resolved?.uploadedFiles.length, 1);
  assert(resolved?.statsLine?.includes("👁️ 1.3K"));
  assert(!resolved?.embed.description.includes("Voir la publication originale"));
});

Deno.test("social_embed - X Tier 2 Guest GraphQL parses tweet, quoted post, views and inherits quoted video media", async () => {
  let guestTokenHeader: string | null = null;
  const mockFetch: typeof fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/1.1/guest/activate.json")) {
      return Promise.resolve(
        new Response(JSON.stringify({ guest_token: "guest-tok-999" }), { status: 200 }),
      );
    }
    if (url.includes("/graphql/") && url.includes("TweetResultByRestId")) {
      const headers = new Headers(init?.headers);
      guestTokenHeader = headers.get("x-guest-token");
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: {
              tweetResult: {
                result: {
                  __typename: "Tweet",
                  rest_id: "2137185438213493084",
                  core: {
                    user_results: {
                      result: {
                        legacy: {
                          name: "M🖤🔻",
                          screen_name: "usrmeys",
                          profile_image_url_https: "https://pbs.twimg.com/avatar.jpg",
                        },
                      },
                    },
                  },
                  legacy: {
                    full_text: "mais wsh ???????? c’est une dinguerie ce qui ce passe",
                    created_at: "Sun Dec 27 13:54:50 +0000 2026",
                    reply_count: 1,
                    retweet_count: 6,
                    favorite_count: 28,
                  },
                  views: { count: "1297" },
                  quoted_status_result: {
                    result: {
                      __typename: "Tweet",
                      rest_id: "2136873884968264054",
                      core: {
                        user_results: {
                          result: {
                            legacy: {
                              name: "Mx_nc3",
                              screen_name: "cK111ceo",
                            },
                          },
                        },
                      },
                      legacy: {
                        full_text: "Citation texte https://t.co/6NzaDsfOQL",
                        extended_entities: {
                          media: [
                            {
                              type: "video",
                              media_url_https: "https://pbs.twimg.com/thumb.jpg",
                              original_info: { width: 720, height: 1280 },
                              video_info: {
                                variants: [
                                  {
                                    content_type: "video/mp4",
                                    url: "https://video.twimg.com/quoted_low.mp4",
                                    bitrate: 632000,
                                  },
                                  {
                                    content_type: "video/mp4",
                                    url: "https://video.twimg.com/quoted_high.mp4",
                                    bitrate: 2176000,
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    },
                  },
                },
              },
            },
          }),
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(new Response(null, { status: 404 }));
  };

  const post = await extractXPost(
    "2137185438213493084",
    "https://x.com/usrmeys/status/2137185438213493084",
    mockFetch,
  );

  assertEquals(guestTokenHeader, "guest-tok-999");
  assertEquals(post?.authorName, "M🖤🔻");
  assertEquals(post?.authorHandle, "usrmeys");
  assertEquals(post?.stats?.views, 1297);
  assertEquals(post?.quotedPost?.authorHandle, "cK111ceo");
  assertEquals(post?.quotedPost?.text, "Citation texte");
  assertEquals(post?.media.length, 1);
  assertEquals(post?.media[0].kind, "video");
  assertEquals(post?.media[0].url, "https://video.twimg.com/quoted_high.mp4");
  assertEquals(post?.media[0].alternativeUrls, ["https://video.twimg.com/quoted_low.mp4"]);
});

Deno.test("social_embed - multi-bitrate video fallback uploads smaller MP4 when highest bitrate exceeds maxUploadBytes", async () => {
  const bus = new InMemoryCoordBus();
  const mockFetch: typeof fetch = (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/1.1/guest/activate.json")) {
      return Promise.resolve(
        new Response(JSON.stringify({ guest_token: "guest-tok-999" }), { status: 200 }),
      );
    }
    if (url.includes("/graphql/") && url.includes("TweetResultByRestId")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: {
              tweetResult: {
                result: {
                  __typename: "Tweet",
                  rest_id: "2137185438213493084",
                  core: {
                    user_results: {
                      result: {
                        legacy: { name: "M", screen_name: "usrmeys" },
                      },
                    },
                  },
                  legacy: {
                    full_text: "Video post",
                    reply_count: 1,
                    retweet_count: 5,
                    favorite_count: 26,
                    extended_entities: {
                      media: [
                        {
                          type: "video",
                          media_url_https: "https://pbs.twimg.com/thumb.jpg",
                          video_info: {
                            variants: [
                              {
                                content_type: "video/mp4",
                                url: "https://video.twimg.com/720p.mp4",
                                bitrate: 2176000,
                              },
                              {
                                content_type: "video/mp4",
                                url: "https://video.twimg.com/480p.mp4",
                                bitrate: 950000,
                              },
                            ],
                          },
                        },
                      ],
                    },
                  },
                  views: { count: "1300" },
                },
              },
            },
          }),
          { status: 200 },
        ),
      );
    }
    if (url === "https://video.twimg.com/720p.mp4") {
      return Promise.resolve(
        new Response(null, {
          status: 200,
          headers: {
            "content-type": "video/mp4",
            "content-length": String(16 * 1024 * 1024),
          },
        }),
      );
    }
    if (url === "https://video.twimg.com/480p.mp4") {
      return Promise.resolve(
        new Response(new Uint8Array([0, 1, 2, 3, 4]), {
          status: 200,
          headers: {
            "content-type": "video/mp4",
            "content-length": "5",
          },
        }),
      );
    }
    return Promise.resolve(new Response(null, { status: 404 }));
  };

  const service = new StandaloneSocialEmbedService({
    bus,
    portalBaseUrl: "https://discord.nox-corp.net",
    maxUploadBytes: 10 * 1024 * 1024,
    fetchFn: mockFetch,
  });

  const resolved = await service.resolveFromContent(
    "https://x.com/usrmeys/status/2137185438213493084?s=20",
  );

  assertEquals(resolved?.uploadedFiles.length, 1);
  assertEquals(resolved?.uploadedFiles[0].contentType, "video/mp4");
  assertEquals(resolved?.largeVideoCardUrl, undefined);
  assert(resolved?.statsLine?.includes("👁️ 1.3K"));
});

Deno.test("social_embed - Instagram extracts stats into statsLine and cleans author & caption", async () => {
  const bus = new InMemoryCoordBus();
  const mockFetch: typeof fetch = (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/api/graphql") || url.includes("/embed/captioned/")) {
      if (url.includes("/api/graphql")) return Promise.resolve(new Response(null, { status: 404 }));
      return Promise.resolve(new Response(null, { status: 404 }));
    }
    if (url.includes("instagram.com/p/")) {
      return Promise.resolve(
        new Response(
          `<html><head>
            <meta property="og:title" content="La Provence on Instagram: &quot;Catastrophe naturelle&quot;" />
            <meta property="og:description" content="3,454 likes, 25 comments - laprovence on December 26, 2026: &quot;La préfecture annonce la reconnaissance.&quot;" />
            <meta property="og:image" content="https://scontent.cdninstagram.com/pic.jpg" />
          </head></html>`,
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(
      new Response(new Uint8Array([1, 2, 3]), {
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

  const ig = await service.resolveFromContent("https://www.instagram.com/p/C9abcDEF/");
  assertEquals(ig?.post.authorName, "La Provence");
  assertEquals(ig?.post.authorHandle, "laprovence");
  assertEquals(ig?.post.text, "La préfecture annonce la reconnaissance.");
  assertEquals(ig?.embed.author.name, "La Provence (@laprovence)");
  assert(!ig?.embed.description.includes("3,454 likes"));
  assert(ig?.statsLine?.includes("💬 25"));
  assert(ig?.statsLine?.includes("❤️ 3.5K"));
});

Deno.test("social_embed - Threads /embed and Facebook OpenGraph extract clean posts and stats", async () => {
  const bus = new InMemoryCoordBus();
  const mockFetch: typeof fetch = (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("threads.net/@zuck/post/C8xyz123/embed")) {
      return Promise.resolve(
        new Response(
          `<html><body>
            <div class="BodyTextContainer">Bonjour Threads!<br>Nouvelle mise à jour</div>
            <img class="MediaImage" src="https://scontent.cdninstagram.com/th.jpg" />
            <span>42 likes · 7 replies</span>
          </body></html>`,
          { status: 200 },
        ),
      );
    }
    if (url.includes("fb.watch") || url.includes("facebook.com")) {
      return Promise.resolve(
        new Response(
          `<html><head>
            <meta property="og:title" content="Nox Corp | Facebook" />
            <meta property="og:description" content="1.2K reactions · 45 comments · 12 shares | Publication Facebook publique" />
            <meta property="og:image" content="https://scontent.xx.fbcdn.net/fb.jpg" />
          </head></html>`,
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(
      new Response(new Uint8Array([4, 5, 6]), {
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

  const threads = await service.resolveFromContent("https://www.threads.com/@zuck/post/C8xyz123");
  assertEquals(threads?.post.platform, "threads");
  assertEquals(threads?.post.text, "Bonjour Threads!\nNouvelle mise à jour");
  assert(threads?.statsLine?.includes("❤️ 42"));

  const fb = await service.resolveFromContent("https://fb.watch/abc123XYZ/");
  assertEquals(fb?.post.platform, "facebook");
  assertEquals(fb?.post.authorName, "Nox Corp");
  assertEquals(fb?.post.text, "Publication Facebook publique");
  assert(fb?.statsLine?.includes("❤️ 1.2K"));
  assert(fb?.statsLine?.includes("💬 45"));
  assert(fb?.statsLine?.includes("🔁 12"));
});

Deno.test("social_embed - captionless Instagram extracts statsLine and prefers uncropped display_url", async () => {
  const bus = new InMemoryCoordBus();
  const downloadedUrls: string[] = [];
  const mockFetch: typeof fetch = (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/api/graphql") || url.includes("/embed/captioned/")) {
      if (url.includes("/api/graphql")) return Promise.resolve(new Response(null, { status: 404 }));
      return Promise.resolve(
        new Response(
          `<script>{"display_url":"https://scontent.cdninstagram.com/original_uncropped.jpg"}</script>`,
          { status: 200 },
        ),
      );
    }
    if (url.includes("instagram.com/p/")) {
      return Promise.resolve(
        new Response(
          `<html><head>
            <meta property="og:title" content="Jean-Luc Mélenchon" />
            <meta property="og:description" content="22K likes, 566 comments - jlmelenchon on December 26, 2026" />
            <meta property="og:image" content="https://scontent.cdninstagram.com/c0.120.720.720a/cropped.jpg" />
          </head></html>`,
          { status: 200 },
        ),
      );
    }
    downloadedUrls.push(url);
    return Promise.resolve(
      new Response(new Uint8Array([1, 2, 3]), {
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

  const ig = await service.resolveFromContent("https://www.instagram.com/p/C9noCaption/");
  assertEquals(ig?.post.authorHandle, "jlmelenchon");
  assertEquals(ig?.post.text, "");
  assertEquals(ig?.embed.description, "");
  assert(ig?.statsLine?.includes("💬 566"));
  assert(ig?.statsLine?.includes("❤️ 22K"));
  assertEquals(downloadedUrls[0], "https://scontent.cdninstagram.com/original_uncropped.jpg");
});

Deno.test("social_embed - Facebook rejects login walls and uses Meta Graph v22.0 oembed_post when metaAccessToken is set", async () => {
  const bus = new InMemoryCoordBus();

  // 1. Login wall without Meta token -> undefined
  const loginWallFetch: typeof fetch = () =>
    Promise.resolve(
      new Response(
        `<html><head>
          <meta property="og:title" content="Se connecter à Facebook" />
          <meta property="og:description" content="Connectez-vous à Facebook pour voir les publications." />
        </head></html>`,
        { status: 200 },
      ),
    );
  const serviceNoToken = new StandaloneSocialEmbedService({
    bus,
    portalBaseUrl: "https://discord.nox-corp.net",
    fetchFn: loginWallFetch,
  });
  const blocked = await serviceNoToken.resolveFromContent(
    "https://www.facebook.com/user/posts/12345",
  );
  assertEquals(blocked, undefined);

  // 2. With metaAppToken & threadsAppToken -> uses official Graph oEmbed endpoints
  const graphFetch: typeof fetch = (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith("https://graph.facebook.com/v22.0/oembed_post")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            author_name: "Nox Corp",
            html: "<blockquote><p>Post officiel Meta Graph</p></blockquote>",
            thumbnail_url: "https://scontent.xx.fbcdn.net/meta.jpg",
          }),
          { status: 200 },
        ),
      );
    }
    if (url.startsWith("https://graph.threads.net/v1.0/oembed")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            author_name: "Nox Threads",
            author_url: "https://www.threads.net/@nox",
            html: "<blockquote><p>Post officiel Threads API</p></blockquote>",
          }),
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      }),
    );
  };

  const serviceWithMeta = new StandaloneSocialEmbedService({
    bus,
    portalBaseUrl: "https://discord.nox-corp.net",
    metaAccessToken: "meta_user_token",
    threadsAccessToken: "th_user_token",
    fetchFn: graphFetch,
  });

  const fb = await serviceWithMeta.resolveFromContent("https://www.facebook.com/user/posts/12345");
  assertEquals(fb?.post.authorName, "Nox Corp");
  assertEquals(fb?.post.text, "Post officiel Meta Graph");

  const th = await serviceWithMeta.resolveFromContent("https://www.threads.net/@nox/post/C8abc");
  assertEquals(th?.post.authorName, "Nox Threads");
  assertEquals(th?.post.authorHandle, "nox");
  assertEquals(th?.post.text, "Post officiel Threads API");
});

Deno.test("social_embed - Threads /share/ URLs and Instagram carousel (edge_sidecar_to_children) extract all slides", async () => {
  const bus = new InMemoryCoordBus();

  const mockFetch: typeof fetch = (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === "https://www.threads.com/share/BpuhVMNqgH") {
      return Promise.resolve(
        new Response(
          `<html><head>
            <meta property="og:title" content="LES 99% (@nous_sommes_les_99) on Threads" />
            <meta property="og:description" content="Iciiii 👋" />
            <meta property="og:url" content="https://www.threads.com/@nous_sommes_les_99/post/Dhd7fsilda_?xmt=AQG0" />
            <meta property="og:image" content="https://scontent.xx.fbcdn.net/threads_img.jpg" />
          </head></html>`,
          { status: 200 },
        ),
      );
    }
    if (url === "https://www.instagram.com/api/graphql") {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: {
              xdt_shortcode_media: {
                owner: { username: "jlmelenchon", full_name: "Jean-Luc Mélenchon" },
                edge_media_preview_like: { count: 22000 },
                edge_media_to_comment: { count: 566 },
                edge_media_to_caption: { edges: [{ node: { text: "Carrousel complet" } }] },
                edge_sidecar_to_children: {
                  edges: [
                    {
                      node: {
                        is_video: false,
                        display_url: "https://scontent.cdninstagram.com/slide1.jpg",
                      },
                    },
                    {
                      node: {
                        is_video: false,
                        display_url: "https://scontent.cdninstagram.com/slide2.jpg",
                      },
                    },
                    {
                      node: {
                        is_video: false,
                        display_url: "https://scontent.cdninstagram.com/slide3.jpg",
                      },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(
      new Response(new Uint8Array([1, 2, 3]), {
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

  const threadsShare = await service.resolveFromContent("https://www.threads.com/share/BpuhVMNqgH");
  assertEquals(threadsShare?.post.platform, "threads");
  assertEquals(threadsShare?.post.authorHandle, "nous_sommes_les_99");
  assertEquals(threadsShare?.post.text, "Iciiii 👋");
  assertEquals(
    threadsShare?.post.canonicalUrl,
    "https://www.threads.com/@nous_sommes_les_99/post/Dhd7fsilda_",
  );

  const igCarousel = await service.resolveFromContent("https://www.instagram.com/p/C9carousel/");
  assertEquals(igCarousel?.post.authorName, "Jean-Luc Mélenchon");
  assertEquals(igCarousel?.uploadedFiles.length, 3);
  assert(igCarousel?.statsLine?.includes("❤️ 22K"));
});

Deno.test("social_embed - Facebook pfbid post extracts multiple og:image carousel slides", async () => {
  const bus = new InMemoryCoordBus();
  const mockFetch: typeof fetch = (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("facebook.com/LesRepliquesOfficiel/posts/pfbid")) {
      return Promise.resolve(
        new Response(
          `<html><head>
            <meta property="og:title" content="Les Répliques" />
            <meta property="og:description" content="Publication multi-images" />
            <meta property="og:image" content="https://scontent.xx.fbcdn.net/img1.jpg" />
            <meta property="og:image" content="https://scontent.xx.fbcdn.net/img2.jpg" />
            <meta property="og:image" content="https://scontent.xx.fbcdn.net/img3.jpg" />
          </head></html>`,
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(
      new Response(new Uint8Array([1, 2, 3]), {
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

  const fb = await service.resolveFromContent(
    "https://www.facebook.com/LesRepliquesOfficiel/posts/pfbid0wk62CUdWFs739Tkyhk7rggM7Yzp4JshxWSCStHEyiwwUdvUJxJQsEar82mm27VWnl",
  );
  assertEquals(fb?.post.platform, "facebook");
  assertEquals(fb?.post.authorName, "Les Répliques");
  assertEquals(fb?.uploadedFiles.length, 3);
});

Deno.test("social_embed - Facebook strictly rejects generic Facebook+rsrc.php, Log into Facebook, /login redirects, and empty Graph oEmbed", async () => {
  const bus = new InMemoryCoordBus();

  // 1. Generic "Facebook" title + static rsrc.php logo -> rejected
  const genericLogoService = new StandaloneSocialEmbedService({
    bus,
    portalBaseUrl: "https://discord.nox-corp.net",
    fetchFn: () =>
      Promise.resolve(
        new Response(
          `<html><head>
            <meta property="og:title" content="Facebook" />
            <meta property="og:image" content="https://static.xx.fbcdn.net/rsrc.php/v3/y_/r/fb_icon_325x325.png" />
          </head></html>`,
          { status: 200 },
        ),
      ),
  });
  assertEquals(
    await genericLogoService.resolveFromContent(
      "https://www.facebook.com/photo?fbid=1596321462520954",
    ),
    undefined,
  );

  // 2. "Log into Facebook" -> rejected
  const logIntoService = new StandaloneSocialEmbedService({
    bus,
    portalBaseUrl: "https://discord.nox-corp.net",
    fetchFn: () =>
      Promise.resolve(
        new Response(
          `<html><head>
            <meta property="og:title" content="Log into Facebook" />
            <meta property="og:description" content="Explore the things you love." />
          </head></html>`,
          { status: 200 },
        ),
      ),
  });
  assertEquals(
    await logIntoService.resolveFromContent(
      "https://www.facebook.com/20531316728/posts/10154009990506729/",
    ),
    undefined,
  );

  // 3. Redirect to /login -> rejected
  const loginRedirectService = new StandaloneSocialEmbedService({
    bus,
    portalBaseUrl: "https://discord.nox-corp.net",
    fetchFn: () => {
      const resp = new Response(
        `<html><head><meta property="og:title" content="Some Post" /></head></html>`,
        {
          status: 200,
        },
      );
      Object.defineProperty(resp, "url", { value: "https://www.facebook.com/login/?next=..." });
      return Promise.resolve(resp);
    },
  });
  assertEquals(
    await loginRedirectService.resolveFromContent("https://www.facebook.com/user/posts/999"),
    undefined,
  );

  // 4. Empty Graph API oEmbed (<div class="fb-post"></div> without author/text/media) -> rejected
  const emptyOembedService = new StandaloneSocialEmbedService({
    bus,
    portalBaseUrl: "https://discord.nox-corp.net",
    metaAccessToken: "meta_user_token",
    fetchFn: (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith("https://graph.facebook.com/v22.0/oembed_post")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              provider_name: "Facebook",
              html: '<div class="fb-post" data-href="https://www.facebook.com/x"></div>',
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response("", { status: 404 }));
    },
  });
  assertEquals(
    await emptyOembedService.resolveFromContent("https://www.facebook.com/user/posts/999"),
    undefined,
  );
});

Deno.test("social_embed - Threads skips graph.threads.net without threadsAccessToken and handles captionless OG posts", async () => {
  const bus = new InMemoryCoordBus();
  let calledThreadsGraph = false;

  const mockFetch: typeof fetch = (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith("https://graph.threads.net/")) {
      calledThreadsGraph = true;
      return Promise.resolve(new Response("Unauthorized", { status: 400 }));
    }
    if (url.endsWith("/embed")) {
      return Promise.resolve(new Response("Not found", { status: 404 }));
    }
    if (url.includes("threads.com/@bayet.nadine/post/DhaO3sqpTNA")) {
      return Promise.resolve(
        new Response(
          `<html><head>
            <meta property="og:title" content="Nadine Bayet (@bayet.nadine) on Threads" />
            <meta property="og:image" content="https://scontent.xx.fbcdn.net/threads_pic.jpg" />
            <meta property="og:url" content="https://www.threads.com/@bayet.nadine/post/DhaO3sqpTNA" />
          </head></html>`,
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(
      new Response(new Uint8Array([1, 2, 3]), {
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

  const th = await service.resolveFromContent(
    "https://www.threads.com/@bayet.nadine/post/DhaO3sqpTNA",
  );
  assertEquals(calledThreadsGraph, false);
  assertEquals(th?.post.platform, "threads");
  assertEquals(th?.post.authorName, "Nadine Bayet");
  assertEquals(th?.post.authorHandle, "bayet.nadine");
  assertEquals(th?.post.text, "");
  assertEquals(th?.uploadedFiles.length, 1);
});

Deno.test("social_embed - Instagram /embed/captioned/ double-escaped sidecar extracts all slides and builds multi-embed gallery on CDN fallback", async () => {
  const bus = new InMemoryCoordBus();
  let rejectImageDownloads = false;

  const escapedJsonPayload = JSON.stringify({
    edge_sidecar_to_children: {
      edges: [
        {
          node: {
            display_url:
              "https://scontent.cdninstagram.com/v/t51.2885-15/slide1_s1080x1080.jpg?stp=dst-jpg_e35_s1080x1080&_nc_ht=1&a=b",
          },
        },
        { node: { display_url: "https://scontent.cdninstagram.com/v/t51.2885-15/slide2.jpg" } },
        { node: { display_url: "https://scontent.cdninstagram.com/v/t51.2885-15/slide3.jpg" } },
      ],
    },
  }).replace(/"/g, '\\"').replace(/\//g, "\\\\/");

  const mockFetch: typeof fetch = (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === "https://www.instagram.com/api/graphql") {
      return Promise.resolve(new Response("Forbidden", { status: 403 }));
    }
    if (url.includes("/embed/captioned/")) {
      return Promise.resolve(
        new Response(
          `<html><body><script>window.__data="${escapedJsonPayload}";</script>
           <img class="EmbeddedMediaImage" src="https://scontent.cdninstagram.com/fallback_only_first.jpg" />
          </body></html>`,
          { status: 200 },
        ),
      );
    }
    if (url.includes("instagram.com/p/C9doubleEscaped/")) {
      return Promise.resolve(
        new Response(
          `<html><head>
            <meta property="og:title" content="Nox on Instagram" />
            <meta property="og:description" content="120 likes, 4 comments - nox on December 28, 2026: &quot;Carrousel test&quot;" />
            <meta property="og:image" content="https://scontent.cdninstagram.com/fallback_only_first.jpg" />
          </head></html>`,
          { status: 200 },
        ),
      );
    }
    if (rejectImageDownloads) {
      return Promise.resolve(new Response("Forbidden", { status: 403 }));
    }
    return Promise.resolve(
      new Response(new Uint8Array([1, 2, 3]), {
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

  // 1. All 3 slides extracted and uploaded as files (even though /api/graphql returned 403 and slide 1 has s1080x1080)
  const uploaded = await service.resolveFromContent("https://www.instagram.com/p/C9doubleEscaped/");
  assertEquals(uploaded?.post.media.length, 3);
  assertEquals(uploaded?.uploadedFiles.length, 3);
  assertEquals(uploaded?.embeds.length, 1);

  // 2. When CDN download fails, falls back to 3 gallery embeds sharing the same canonical URL
  rejectImageDownloads = true;
  const gallery = await service.resolveFromContent("https://www.instagram.com/p/C9doubleEscaped/");
  assertEquals(gallery?.uploadedFiles.length, 0);
  assertEquals(gallery?.embeds.length, 3);
  assertEquals(gallery?.embeds[0].url, "https://www.instagram.com/p/C9doubleEscaped/");
  assertEquals(gallery?.embeds[1].url, "https://www.instagram.com/p/C9doubleEscaped/");
  assertEquals(gallery?.embeds[2].url, "https://www.instagram.com/p/C9doubleEscaped/");
  assert(gallery?.embeds[0].imageUrl?.includes("slide1_s1080x1080.jpg"));
  assert(gallery?.embeds[1].imageUrl?.includes("slide2.jpg"));
  assert(gallery?.embeds[2].imageUrl?.includes("slide3.jpg"));
});

Deno.test("social_embed - Instagram embed/captioned parses contextJSON up to 20 slides when /api/graphql is rate-limited", async () => {
  const bus = new InMemoryCoordBus();

  const edges = Array.from({ length: 15 }, (_, idx) => ({
    node: {
      is_video: false,
      display_url: `https://scontent.cdninstagram.com/v/t51.82787-15/slide_${idx + 1}.jpg`,
    },
  }));
  const ctxPayload = JSON.stringify({
    context: {},
    gql_data: {
      shortcode_media: {
        owner: {
          username: "c.pgrn",
          profile_pic_url: "https://scontent.cdninstagram.com/avatar.jpg",
        },
        edge_sidecar_to_children: { edges },
      },
    },
  });
  // Double-escaped as Instagram embeds contextJSON inside a JS string literal
  const serializedCtx = JSON.stringify(ctxPayload).slice(1, -1);

  const mockFetch: typeof fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === "https://www.instagram.com/api/graphql") {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            errors: [{ message: "Rate limit exceeded", severity: "CRITICAL", code: 1675004 }],
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("/embed/captioned/")) {
      const headers = new Headers(init?.headers);
      if (headers.get("Sec-Fetch-Dest") !== "iframe") {
        return Promise.resolve(
          new Response("<html><body>Empty shell</body></html>", { status: 200 }),
        );
      }
      return Promise.resolve(
        new Response(
          `<html><head><title>Instagram</title></head><body><script>{"contextJSON":"${serializedCtx}"}</script></body></html>`,
          { status: 200 },
        ),
      );
    }
    if (url.includes("instagram.com/p/DhQTtcKCpr5/")) {
      return Promise.resolve(
        new Response(
          `<html><head>
            <meta property="og:title" content="Cyril Podgorny on Instagram" />
            <meta property="og:description" content="751 likes, 24 comments - c.pgrn on December 22, 2026: &quot;Street View&quot;" />
            <meta property="og:image" content="https://scontent.cdninstagram.com/v/t51.82787-15/slide_1.jpg" />
          </head></html>`,
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(
      new Response(new Uint8Array([1, 2, 3]), {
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

  const res = await service.resolveFromContent(
    "https://www.instagram.com/p/DhQTtcKCpr5/?utm_source=ig_web_copy_link",
  );
  assertEquals(res?.post.media.length, 15);
  assertEquals(res?.uploadedFiles.length, 15);
  assertEquals(res?.uploadedFiles[0].name, "media_1.jpg");
  assertEquals(res?.uploadedFiles[14].name, "media_15.jpg");
  assertEquals(res?.post.authorAvatarUrl, "https://scontent.cdninstagram.com/avatar.jpg");
});

Deno.test("social_embed - Threads /share/ resolves post video with stats and comment with parent post context", async () => {
  const bus = new InMemoryCoordBus();

  const mockFetch: typeof fetch = (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === "https://www.threads.com/share/FYUDJwAEy") {
      const resp = new Response("<html></html>", { status: 200 });
      Object.defineProperty(resp, "url", {
        value: "https://www.threads.com/@franceinfo/post/DhfMY27RbFA?xmt=AQG0",
      });
      return Promise.resolve(resp);
    }
    if (url === "https://www.threads.net/@franceinfo/post/DhfMY27RbFA/embed") {
      return Promise.resolve(
        new Response(
          `<html><body>
            <div class="Avatar"><img src="https://scontent.cdninstagram.com/v/t51.2885-19/franceinfo_s150x150.jpg" /></div>
            <div class="AuthorIdentity"><a href="https://www.threads.com/@franceinfo"><span>franceinfo</span></a></div>
            <span class="BodyTextContainer"><span>Les États-Unis ont lancé une série de frappes sur La Havane.</span></span>
            <div class="SoloMediaContainer"><video><source src="https://scontent.cdninstagram.com/o1/v/t16/f2/m84/video.mp4" /></video></div>
            <span class="Timestamp">1:35 AM · Dec 28, 2026</span>
            <div class="ActionBarContainer">
              <span class="ActionBarIcon"><span class="ActionBarCount">195</span></span>
              <span class="ActionBarIcon"><span class="ActionBarCount">56</span></span>
              <span class="ActionBarIcon"><span class="ActionBarCount">33</span></span>
            </div>
          </body></html>`,
          { status: 200 },
        ),
      );
    }
    if (url === "https://www.threads.com/share/N32GYcgQ6") {
      const resp = new Response("<html></html>", { status: 200 });
      Object.defineProperty(resp, "url", {
        value: "https://www.threads.com/@henricartierbaston/post/DhfO90PEWL-?xmt=AQG0",
      });
      return Promise.resolve(resp);
    }
    if (url === "https://www.threads.net/@henricartierbaston/post/DhfO90PEWL-/embed") {
      return Promise.resolve(
        new Response(
          `<html><body>
            <div class="Avatar"><img src="https://scontent.cdninstagram.com/v/t51.2885-19/franceinfo_s150x150.jpg" /></div>
            <div class="AuthorIdentity"><a href="https://www.threads.com/@franceinfo?xmt=1"><span>franceinfo</span></a></div>
            <span class="BodyTextContainer"><span>Message du post parent franceinfo.</span></span>
            <div class="ActionBarContainerParent ActionBarContainer">
              <span class="ActionBarIcon"><span class="ActionBarCount">195</span></span>
            </div>
            <div class="Avatar"><img src="https://scontent.cdninstagram.com/v/t51.82787-19/baston_s150x150.jpg" /></div>
            <div class="AuthorIdentity"><a href="https://www.threads.com/@henricartierbaston?xmt=2"><span>henricartierbaston</span></a></div>
            <span class="BodyTextContainer"><span>Réponse de henricartierbaston.</span></span>
            <span class="Timestamp">2:10 AM · Dec 28, 2026</span>
            <div class="ActionBarContainer">
              <span class="ActionBarIcon"><span class="ActionBarCount">12</span></span>
              <span class="ActionBarIcon"><span class="ActionBarCount">3</span></span>
              <span class="ActionBarIcon"><span class="ActionBarCount">1</span></span>
            </div>
          </body></html>`,
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "content-type": "video/mp4", "content-length": "3" },
      }),
    );
  };

  const service = new StandaloneSocialEmbedService({
    bus,
    portalBaseUrl: "https://discord.nox-corp.net",
    fetchFn: mockFetch,
  });

  const post = await service.resolveFromContent("https://www.threads.com/share/FYUDJwAEy");
  assertEquals(post?.post.platform, "threads");
  assertEquals(post?.post.authorHandle, "franceinfo");
  assertEquals(post?.post.text, "Les États-Unis ont lancé une série de frappes sur La Havane.");
  assertEquals(post?.uploadedFiles.length, 1);
  assertEquals(post?.uploadedFiles[0].name, "media_1.mp4");
  assertEquals(post?.post.stats, { likes: 195, replies: 56, reposts: 33 });
  assert(post?.statsLine?.includes("❤️ 195"));
  assert(post?.statsLine?.includes("💬 56"));
  assert(post?.statsLine?.includes("🔁 33"));

  const comment = await service.resolveFromContent("https://www.threads.com/share/N32GYcgQ6");
  assertEquals(comment?.post.authorHandle, "henricartierbaston");
  assertEquals(comment?.post.text, "Réponse de henricartierbaston.");
  assertEquals(comment?.post.quotedPost?.authorHandle, "franceinfo");
  assertEquals(comment?.post.quotedPost?.text, "Message du post parent franceinfo.");
  assert(comment?.embed.description.includes("Réponse de henricartierbaston."));
  assert(comment?.embed.description.includes("Message du post parent franceinfo."));
  assert(comment?.statsLine?.includes("❤️ 12"));
  assert(comment?.statsLine?.includes("💬 3"));
  assert(comment?.statsLine?.includes("🔁 1"));
});

Deno.test("social_embed - Threads post embedding an Instagram post integrates Instagram content & media and ignores rsrc.php favicons", async () => {
  const bus = new InMemoryCoordBus();

  const mockFetch: typeof fetch = (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === "https://www.threads.com/share/GKg5ex1o_") {
      const resp = new Response("<html></html>", { status: 200 });
      Object.defineProperty(resp, "url", {
        value: "https://www.threads.com/@pocontont/post/DhfcrKKiJDB?xmt=AQG0",
      });
      return Promise.resolve(resp);
    }
    if (url === "https://www.threads.net/@pocontont/post/DhfcrKKiJDB/embed") {
      return Promise.resolve(
        new Response(
          `<html><body>
            <div class="Avatar"><img src="https://scontent.cdninstagram.com/v/t51.82787-19/poco_s150x150.jpg" /></div>
            <div class="AuthorIdentity"><a href="https://www.threads.com/@pocontont"><span>pocontont</span></a></div>
            <div class="LinkAttachmentOuterContainer">
              <a class="LinkAttachment" href="https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.instagram.com%2Fp%2FDhfPMLsjDW_%2F&amp;h=ABC">
                <img class="LinkAttachmentFaviconIcon" src="https://static.cdninstagram.com/rsrc.php/yD/r/9sZTe5RApDR.webp" />
                <div class="LinkAttachmentTitle">Solidarité avec le peuple cubain</div>
              </a>
            </div>
            <span class="Timestamp">3:57 AM · Dec 28, 2026</span>
            <div class="ActionBarContainer">
              <span class="ActionBarIcon"><span class="ActionBarCount">6</span></span>
              <span class="ActionBarIcon"><span class="ActionBarCount">0</span></span>
              <span class="ActionBarIcon"><span class="ActionBarCount">2</span></span>
            </div>
          </body></html>`,
          { status: 200 },
        ),
      );
    }
    if (url === "https://www.instagram.com/api/graphql") {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: {
              xdt_shortcode_media: {
                owner: { username: "cuba_info", full_name: "Cuba Info" },
                edge_media_to_caption: {
                  edges: [{ node: { text: "Solidarité avec le peuple cubain" } }],
                },
                edge_sidecar_to_children: {
                  edges: [
                    {
                      node: {
                        is_video: false,
                        display_url: "https://scontent.cdninstagram.com/ig1.jpg",
                      },
                    },
                    {
                      node: {
                        is_video: false,
                        display_url: "https://scontent.cdninstagram.com/ig2.jpg",
                      },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "content-type": "image/jpeg", "content-length": "3" },
      }),
    );
  };

  const service = new StandaloneSocialEmbedService({
    bus,
    portalBaseUrl: "https://discord.nox-corp.net",
    fetchFn: mockFetch,
  });

  const res = await service.resolveFromContent("https://www.threads.com/share/GKg5ex1o_");
  assertEquals(res?.post.platform, "threads");
  assertEquals(res?.post.authorHandle, "pocontont");
  assertEquals(res?.post.quotedPost?.authorHandle, "cuba_info");
  assertEquals(res?.post.quotedPost?.text, "Solidarité avec le peuple cubain");
  assertEquals(res?.post.quotedPost?.url, "https://www.instagram.com/p/DhfPMLsjDW_/");
  assertEquals(res?.uploadedFiles.length, 2);
  assertEquals(res?.post.media.some((m) => m.url.includes("rsrc.php")), false);
  assertEquals(res?.post.stats, { likes: 6, replies: 0, reposts: 2 });
  assert(
    res?.embed.description.includes(
      "Citation de [Cuba Info (@cuba_info)](https://www.instagram.com/p/DhfPMLsjDW_/)",
    ),
  );
  assert(res?.statsLine?.includes("❤️ 6"));
  assert(res?.statsLine?.includes("🔁 2"));
});
