import { assert, assertEquals } from "@std/assert";
import {
  InMemoryCoordBus,
  InMemoryStore,
  Logger,
  StandaloneSocialEmbedService,
} from "@sentinel/shared";
import { MockDiscordAdapter } from "../src/discord/mock_adapter.ts";
import { SentinelBotEngine } from "../src/engine.ts";

async function setupEngine() {
  const store = new InMemoryStore();
  const bus = new InMemoryCoordBus();
  const discord = new MockDiscordAdapter();
  const logger = new Logger("test:bot", "error");

  const mockSocialFetch: typeof fetch = (input) => {
    const url = String(input);
    if (url.includes("cdn.syndication.twimg.com")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id_str: "1800000000000000000",
            text: "Deno 2.9.10 est là ! https://t.co/abc",
            favorite_count: 26,
            conversation_count: 1,
            user: {
              name: "Deno",
              screen_name: "deno_land",
              profile_image_url_https: "https://pbs.twimg.com/profile_images/1/a.jpg",
            },
            video: {
              poster: "https://pbs.twimg.com/thumb.jpg",
              variants: [
                {
                  type: "video/mp4",
                  bitrate: 832000,
                  src: "https://video.twimg.com/ext_tw_video/1/vid.mp4",
                },
              ],
            },
          }),
          { status: 200 },
        ),
      );
    }
    if (url.includes("video.twimg.com")) {
      return Promise.resolve(
        new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "content-type": "video/mp4", "content-length": "4" },
        }),
      );
    }
    if (url.includes("instagram.com")) {
      return Promise.resolve(
        new Response(
          `<html><head>
            <meta property="og:title" content="Nox on Instagram" />
            <meta property="og:description" content="Super reel !" />
            <meta property="og:image" content="https://scontent.cdninstagram.com/pic.jpg" />
          </head></html>`,
          { status: 200 },
        ),
      );
    }
    if (url.includes("scontent.cdninstagram.com")) {
      return Promise.resolve(
        new Response(new Uint8Array([5, 6, 7]), {
          status: 200,
          headers: { "content-type": "image/jpeg", "content-length": "3" },
        }),
      );
    }
    return Promise.resolve(new Response("Not found", { status: 404 }));
  };

  const socialEmbedService = new StandaloneSocialEmbedService({
    bus,
    portalBaseUrl: "https://auth.example.com",
    translator: {
      translate: (txt, lang) => Promise.resolve(`[${lang}] ${txt}`),
    },
    fetchFn: mockSocialFetch,
  });

  await store.upsertGuildConfig("guild_1", {
    minAccountAgeDays: 14,
    requireAvatar: true,
    quarantineRoleId: "role_quarantine",
    verifiedRoleId: "role_verified",
    staffRoleId: "role_staff",
    modLogChannelId: "chan_modlog",
    verificationChannelId: "chan_verify",
    ticketLogChannelId: "chan_ticketlog",
    maxOpenTicketsPerUser: 1,
    linkFixerEnabled: true,
  });

  const engine = new SentinelBotEngine({
    store,
    bus,
    discord,
    portalBaseUrl: "https://auth.example.com",
    logger,
    socialEmbedService,
  });
  await engine.initSubscriptions();

  return { store, bus, discord, engine };
}

Deno.test("bot/gatekeeper - quarantines young member, issues OAuth link, and unlocks on oauth.verified", async () => {
  const { bus, discord, engine } = await setupEngine();

  // Young Snowflake (created ~1 hour ago relative to 2026-12-27)
  const nowMs = Date.now();
  const youngSnowflake = (BigInt(nowMs - 3_600_000 - 1420070400000) << 22n).toString();

  await engine.handleMemberJoin({
    guildId: "guild_1",
    userId: youngSnowflake,
    username: "newbie",
    hasCustomAvatar: false,
    isBot: false,
  });

  assert(
    discord.addedRoles.some((r) => r.userId === youngSnowflake && r.roleId === "role_quarantine"),
  );
  assert(discord.sentMessages.some((m) => m.channelId === "chan_modlog"));

  // Click "Verify" button -> ephemeral response with /verify?token=...
  await engine.handleButtonInteraction({
    interactionId: "inter_1",
    interactionToken: "tok_1",
    guildId: "guild_1",
    channelId: "chan_verify",
    userId: youngSnowflake,
    username: "newbie",
    isStaff: false,
    customId: "gatekeeper:verify",
  });

  const reply = discord.interactionReplies[0];
  assertEquals(reply.ephemeral, true);
  assertEquals(reply.embeds?.length, 1);
  assertEquals(reply.buttons?.length, 1);
  assertEquals(reply.buttons![0].style, "link");
  assert(reply.buttons![0].url?.includes("https://auth.example.com/verify?token="));

  // Simulate Portal completing OAuth X verification
  await bus.publishEvent({
    type: "oauth.verified",
    guildId: "guild_1",
    discordUserId: youngSnowflake,
    provider: "x",
    externalUsername: "newbie_on_x",
  });

  assert(
    discord.removedRoles.some((r) => r.userId === youngSnowflake && r.roleId === "role_quarantine"),
  );
  assert(
    discord.addedRoles.some((r) => r.userId === youngSnowflake && r.roleId === "role_verified"),
  );
});

Deno.test("bot/link_fixer - extracts standalone embed + uploads binary media via transparent webhook and supports deletion & attachment fallback", async () => {
  const { discord, engine } = await setupEngine();

  // 1. Standard social link message (no file attachments) -> standalone embed + uploaded mp4 + original deleted
  await engine.handleMessageCreate({
    guildId: "guild_1",
    channelId: "chan_chat",
    isThread: false,
    messageId: "msg_orig_1",
    authorId: "user_77",
    authorDisplayName: "Nox",
    authorAvatarUrl: "https://cdn.discordapp.com/avatars/77/a.png",
    isBot: false,
    isWebhook: false,
    content: "Super thread https://x.com/deno_land/status/1800000000000000000?s=20 !",
    hasAttachments: false,
  });

  assertEquals(discord.executedWebhooks.length, 1);
  assertEquals(discord.executedWebhooks[0].content, "Super thread !");
  assertEquals(discord.executedWebhooks[0].embeds?.length, 1);
  assertEquals(discord.executedWebhooks[0].embeds![0].author?.name, "Deno (@deno_land)");
  assertEquals(
    discord.executedWebhooks[0].embeds![0].url,
    "https://x.com/deno_land/status/1800000000000000000",
  );
  assertEquals(discord.executedWebhooks[0].files?.length, 1);
  assertEquals(discord.executedWebhooks[0].files![0].name, "media_1.mp4");
  assertEquals(discord.executedWebhooks[0].username, "Nox");
  assertEquals(discord.deletedMessages.includes("msg_orig_1"), true);

  const repostMsgId = discord.executedWebhooks[0].returnedMessageId;

  // Another user cannot delete Nox's repost
  await engine.handleButtonInteraction({
    interactionId: "inter_del_bad",
    interactionToken: "tok_bad",
    guildId: "guild_1",
    channelId: "chan_chat",
    messageId: repostMsgId,
    userId: "other_user_99",
    username: "Intruder",
    isStaff: false,
    customId: "linkfixer:delete",
  });
  assertEquals(discord.deletedMessages.includes(repostMsgId), false);

  // Original author CAN delete their repost
  await engine.handleButtonInteraction({
    interactionId: "inter_del_ok",
    interactionToken: "tok_ok",
    guildId: "guild_1",
    channelId: "chan_chat",
    messageId: repostMsgId,
    userId: "user_77",
    username: "Nox",
    isStaff: false,
    customId: "linkfixer:delete",
  });
  assertEquals(discord.deletedMessages.includes(repostMsgId), true);

  // 2. Message WITH uploaded attachment -> fallback: suppresses embeds & replies with standalone embed + image without deleting user's file
  await engine.handleMessageCreate({
    guildId: "guild_1",
    channelId: "chan_chat",
    isThread: false,
    messageId: "msg_with_file",
    authorId: "user_77",
    authorDisplayName: "Nox",
    isBot: false,
    isWebhook: false,
    content: "Ma vidéo + source https://www.instagram.com/reel/C9abcDEF/?igsh=123",
    hasAttachments: true,
  });

  assertEquals(discord.deletedMessages.includes("msg_with_file"), false);
  assertEquals(discord.suppressedEmbedMessages.includes("msg_with_file"), true);
  assert(
    discord.sentMessages.some((m) =>
      m.channelId === "chan_chat" &&
      (m.embeds?.length ?? 0) === 1 &&
      m.embeds![0].author?.name === "Nox"
    ),
  );

  // 3. Private / unavailable post (404) -> NEVER deletes original user message
  await engine.handleMessageCreate({
    guildId: "guild_1",
    channelId: "chan_chat",
    isThread: false,
    messageId: "msg_private_post",
    authorId: "user_77",
    authorDisplayName: "Nox",
    isBot: false,
    isWebhook: false,
    content: "Post privé https://www.threads.net/@zuck/post/private123",
    hasAttachments: false,
  });
  assertEquals(discord.deletedMessages.includes("msg_private_post"), false);
});

Deno.test("bot/tickets - opens private thread, enforces per-user limit, claims, and closes with MD/HTML transcripts", async () => {
  const { store, discord, engine } = await setupEngine();

  // Locked tickets blocks opening modal
  await store.upsertGuildConfig("guild_1", { ticketsLocked: true });
  await engine.handleButtonInteraction({
    interactionId: "btn_locked",
    interactionToken: "btok_locked",
    guildId: "guild_1",
    channelId: "chan_support",
    userId: "user_55",
    username: "Alice",
    isStaff: false,
    customId: "ticket:open:support",
  });
  assertEquals(discord.openedModals.length, 0);
  assert(
    discord.interactionReplies.some((r) => r.content?.includes("verrouillée")),
  );
  await store.upsertGuildConfig("guild_1", { ticketsLocked: false });

  // Open ticket modal includes optional fileUpload
  await engine.handleButtonInteraction({
    interactionId: "btn_open_1",
    interactionToken: "btok_1",
    guildId: "guild_1",
    channelId: "chan_support",
    userId: "user_55",
    username: "Alice",
    isStaff: false,
    customId: "ticket:open:support",
  });
  assertEquals(discord.openedModals.length, 1);
  assertEquals(discord.openedModals[0].fileUpload?.customId, "attachments");

  // Open ticket via modal submit with attachment
  await engine.handleModalSubmit({
    interactionId: "mod_1",
    interactionToken: "mtok_1",
    guildId: "guild_1",
    channelId: "chan_support",
    userId: "user_55",
    username: "Alice",
    isStaff: false,
    customId: "ticket:open_modal:support",
    fields: {
      subject: "Besoin d'aide OAuth",
      description: "Mon compte X affiche une erreur.",
    },
    attachments: [
      {
        filename: "capture.png",
        url: "https://cdn.discordapp.com/attachments/1/2/capture.png",
        contentType: "image/png",
      },
    ],
  });

  assertEquals(discord.createdPrivateThreads.length, 1);
  const threadId = discord.createdPrivateThreads[0].threadId;
  const threadInitMsg = discord.sentMessages.find((m) => m.channelId === threadId);
  assert(threadInitMsg?.embeds?.[0].description.includes("capture.png"));
  assertEquals(
    threadInitMsg?.embeds?.[0].imageUrl,
    "https://cdn.discordapp.com/attachments/1/2/capture.png",
  );

  // Second ticket attempt while maxOpenTicketsPerUser === 1 -> rejected ephemerally
  await engine.handleModalSubmit({
    interactionId: "mod_2",
    interactionToken: "mtok_2",
    guildId: "guild_1",
    channelId: "chan_support",
    userId: "user_55",
    username: "Alice",
    isStaff: false,
    customId: "ticket:open_modal:support",
    fields: {
      subject: "Spam ticket",
      description: "Deuxième ticket simultané",
    },
  });
  assertEquals(discord.createdPrivateThreads.length, 1);

  // Staff claims ticket
  await engine.handleButtonInteraction({
    interactionId: "claim_1",
    interactionToken: "ctok_1",
    guildId: "guild_1",
    channelId: threadId,
    userId: "staff_1",
    username: "ModNox",
    isStaff: true,
    customId: "ticket:claim",
  });

  // Seed thread messages for transcript
  discord.seedThreadMessages(threadId, [
    {
      id: "m1",
      authorId: "user_55",
      authorTag: "Alice",
      content: "Bonjour le staff !",
      createdAtIso: "2026-12-27T10:10:00.000Z",
      attachments: [],
    },
  ]);

  // Staff closes ticket via modal
  await engine.handleModalSubmit({
    interactionId: "close_1",
    interactionToken: "cltok_1",
    guildId: "guild_1",
    channelId: threadId,
    userId: "staff_1",
    username: "ModNox",
    isStaff: true,
    customId: "ticket:close_modal",
    fields: {
      reason: "Problème résolu ensemble",
    },
  });

  // Verify embed-only archive summary (no .md/.html attachments) sent to #chan_ticketlog and thread archived+locked
  // Both open and close modals must defer immediately (< 3s Discord ACK)
  assertEquals(discord.deferredInteractions.length, 3);
  const logMsg = discord.sentMessages.find((m) => m.channelId === "chan_ticketlog");
  assert(logMsg !== undefined);
  assertEquals(logMsg.files, undefined);
  assertEquals(logMsg.embeds?.length, 1);
  assert(logMsg.embeds![0].description.includes(`<#${threadId}>`));
  assert(discord.archivedLockedThreads.includes(threadId));
});

Deno.test("bot/news - publishes & auto-crossposts announcements, runs scheduled news, and polls RSS feeds with deduplication", async () => {
  const { store, bus, discord, engine } = await setupEngine();
  discord.markAnnouncementChannel("chan_announce");

  // 1. Direct publication to announcement channel -> auto-published (crossposted)
  const msgId = await engine.publishNews({
    guildId: "guild_1",
    channelId: "chan_announce",
    title: "Annonce Officielle",
    body: "Bienvenue sur le nouveau serveur !",
    url: "https://example.com/welcome",
    rolePingId: "role_news",
    sourceLabel: "Staff",
  });
  assert(
    discord.crosspostedMessages.some((c) =>
      c.channelId === "chan_announce" && c.messageId === msgId
    ),
  );

  // 2. Scheduled news due now
  await store.scheduleNews({
    guildId: "guild_1",
    channelId: "chan_announce",
    authorId: "staff_1",
    title: "Maintenance Programmée",
    body: "Ce soir à 22h.",
    publishAtIso: new Date(Date.now() - 5_000).toISOString(),
  });
  const processedCount = await engine.processDueScheduledNews();
  assertEquals(processedCount, 1);

  // 3. RSS feed polling with deduplication
  await store.createNewsFeed({
    guildId: "guild_1",
    channelId: "chan_announce",
    name: "Deno Blog",
    sourceType: "rss",
    feedUrl: "https://deno.com/feed.xml",
  });

  const sampleRss = `<?xml version="1.0"?><rss version="2.0"><channel><title>Deno</title>
    <item><guid>post-1</guid><title>Deno 2.9.10</title><link>https://deno.com/v2.9.10</link><description>Fast!</description></item>
  </channel></rss>`;
  const mockRssFetch: typeof fetch = () =>
    Promise.resolve(new Response(sampleRss, { status: 200, headers: { etag: '"v1"' } }));

  const firstPollPublished = await engine.pollAllRssFeeds(mockRssFetch);
  assertEquals(firstPollPublished, 1);

  // Second poll with identical feed -> 0 new items published (deduplicated!)
  const secondPollPublished = await engine.pollAllRssFeeds(mockRssFetch);
  assertEquals(secondPollPublished, 0);

  // 4. Incoming signed webhook event via Redis Pub/Sub
  const beforeCount = discord.sentMessages.length;
  await bus.publishEvent({
    type: "news.webhook_received",
    guildId: "guild_1",
    channelId: "chan_announce",
    sourceName: "GitHub Releases",
    title: "v0.1.0 Released",
    body: "Première release stable.",
    url: "https://github.com/example/repo/releases/tag/v0.1.0",
  });
  assertEquals(discord.sentMessages.length, beforeCount + 1);
});

Deno.test("bot/commands - enforces staff permissions and executes /raid, /panel, and /social", async () => {
  const { store, discord, engine } = await setupEngine();

  // Non-staff blocked on /raid
  await engine.handleSlashCommand({
    interactionId: "cmd_unauth",
    interactionToken: "tok_unauth",
    guildId: "guild_1",
    channelId: "chan_admin",
    userId: "regular_user",
    username: "Bob",
    isAdminOrStaff: false,
    commandName: "raid",
    options: { active: true },
  });
  assertEquals((await store.getGuildConfig("guild_1")).raidModeActive, false);

  // Staff toggles /raid + deploys /panel verify and /panel ticket
  await engine.handleSlashCommand({
    interactionId: "cmd_raid",
    interactionToken: "tok_raid",
    guildId: "guild_1",
    channelId: "chan_verify",
    userId: "admin_1",
    username: "Nox",
    isAdminOrStaff: true,
    commandName: "raid",
    options: { active: true },
  });
  assertEquals((await store.getGuildConfig("guild_1")).raidModeActive, true);

  await engine.handleSlashCommand({
    interactionId: "cmd_panel_verify",
    interactionToken: "tok_panel_verify",
    guildId: "guild_1",
    channelId: "chan_verify",
    userId: "admin_1",
    username: "Nox",
    isAdminOrStaff: true,
    commandName: "panel",
    subcommand: "verify",
    options: {},
  });
  assert(
    discord.sentMessages.some((m) => m.channelId === "chan_verify" && (m.buttons?.length ?? 0) > 0),
  );

  await engine.handleSlashCommand({
    interactionId: "cmd_panel_ticket",
    interactionToken: "tok_panel_ticket",
    guildId: "guild_1",
    channelId: "chan_support",
    userId: "admin_1",
    username: "Nox",
    isAdminOrStaff: true,
    commandName: "panel",
    subcommand: "ticket",
    options: {},
  });
  assert(
    discord.sentMessages.some((m) => m.channelId === "chan_support" && m.selectMenu !== undefined),
  );

  // /social is usable by any regular member (non-staff) with standalone embed, media upload, and translation
  await engine.handleSlashCommand({
    interactionId: "cmd_social_x",
    interactionToken: "tok_social_x",
    guildId: "guild_1",
    channelId: "chan_chat",
    userId: "regular_user",
    username: "Bob",
    isAdminOrStaff: false,
    commandName: "social",
    options: {
      link: "https://x.com/deno_land/status/1800000000000000000?s=20",
      langue: "fr",
    },
  });
  const socialXReply = discord.interactionReplies[discord.interactionReplies.length - 1];
  assertEquals(socialXReply.ephemeral, false);
  assertEquals(socialXReply.embeds?.length, 1);
  assert(socialXReply.embeds![0].description.includes("Traduction (FR)"));
  assertEquals(socialXReply.files?.length, 1);

  await engine.handleSlashCommand({
    interactionId: "cmd_social_ig",
    interactionToken: "tok_social_ig",
    guildId: "guild_1",
    channelId: "chan_chat",
    userId: "regular_user",
    username: "Bob",
    isAdminOrStaff: false,
    commandName: "social",
    options: {
      link: "https://www.instagram.com/reel/C9abcDEF/?igsh=123",
      langue: "fr",
    },
  });
  const socialIgReply = discord.interactionReplies[discord.interactionReplies.length - 1];
  assertEquals(socialIgReply.ephemeral, false);
  assertEquals(socialIgReply.embeds?.length, 1);
  assert(socialIgReply.embeds![0].description.includes("Traduction (FR)"));
  assertEquals(socialIgReply.files?.length, 1);

  // /social with 12-image carousel batches 10 files in interaction reply + 2 in follow-up sendMessage
  const batchBus = new InMemoryCoordBus();
  const batchDiscord = new MockDiscordAdapter();
  const batchStore = new InMemoryStore();
  const batchLogger = new Logger("test:bot:batch", "error");
  const edges12 = Array.from({ length: 12 }, (_, idx) => ({
    node: {
      is_video: false,
      display_url: `https://scontent.cdninstagram.com/v/t51.82787-15/item_${idx + 1}.jpg`,
    },
  }));
  const batchEngine = new SentinelBotEngine({
    store: batchStore,
    bus: batchBus,
    discord: batchDiscord,
    portalBaseUrl: "https://auth.example.com",
    logger: batchLogger,
    socialEmbedService: new StandaloneSocialEmbedService({
      bus: batchBus,
      portalBaseUrl: "https://auth.example.com",
      fetchFn: (input) => {
        const url = String(input);
        if (url === "https://www.instagram.com/api/graphql") {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                data: {
                  xdt_shortcode_media: {
                    owner: { username: "c.pgrn", full_name: "Cyril Podgorny" },
                    edge_sidecar_to_children: { edges: edges12 },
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
      },
    }),
  });

  await batchEngine.handleSlashCommand({
    interactionId: "cmd_social_batch",
    interactionToken: "tok_social_batch",
    guildId: "guild_1",
    channelId: "chan_chat",
    userId: "regular_user",
    username: "Bob",
    isAdminOrStaff: false,
    commandName: "social",
    options: { link: "https://www.instagram.com/p/DhQTtcKCpr5/" },
  });

  assertEquals(batchDiscord.interactionReplies[0].files?.length, 10);
  assertEquals(batchDiscord.sentMessages.length, 1);
  assertEquals(batchDiscord.sentMessages[0].channelId, "chan_chat");
  assertEquals(batchDiscord.sentMessages[0].files?.length, 2);
  assertEquals(batchDiscord.sentMessages[0].files?.[0].name, "media_11.jpg");
  assertEquals(batchDiscord.sentMessages[0].files?.[1].name, "media_12.jpg");
});

Deno.test("bot/antispam - deletes burst spam, applies timeout_5m action, and exempts staff", async () => {
  const { store, discord, engine } = await setupEngine();
  await store.upsertGuildConfig("guild_1", {
    antiSpamEnabled: true,
    antiSpamMaxMessages: 2,
    antiSpamWindowSeconds: 10,
    antiSpamAction: "timeout_5m",
  });

  // 2 messages allowed
  for (let i = 1; i <= 2; i++) {
    await engine.handleMessageCreate({
      guildId: "guild_1",
      channelId: "chan_chat",
      isThread: false,
      messageId: `spam_${i}`,
      authorId: "spammer_1",
      authorDisplayName: "Spammer",
      isBot: false,
      isWebhook: false,
      isStaff: false,
      content: `hello ${i}`,
      hasAttachments: false,
    });
  }
  assertEquals(discord.deletedMessages.length, 0);

  // 3rd message triggers anti-spam deletion + 5m timeout
  await engine.handleMessageCreate({
    guildId: "guild_1",
    channelId: "chan_chat",
    isThread: false,
    messageId: "spam_3",
    authorId: "spammer_1",
    authorDisplayName: "Spammer",
    isBot: false,
    isWebhook: false,
    isStaff: false,
    content: "spam burst!",
    hasAttachments: false,
  });
  assert(discord.deletedMessages.includes("spam_3"));
  assertEquals(discord.timedOutMembers.length, 1);
  assertEquals(discord.timedOutMembers[0].userId, "spammer_1");

  // Staff member is exempt
  for (let i = 1; i <= 4; i++) {
    await engine.handleMessageCreate({
      guildId: "guild_1",
      channelId: "chan_chat",
      isThread: false,
      messageId: `staff_msg_${i}`,
      authorId: "staff_user",
      authorDisplayName: "Mod",
      isBot: false,
      isWebhook: false,
      isStaff: true,
      content: `mod ${i}`,
      hasAttachments: false,
    });
  }
  assertEquals(discord.deletedMessages.includes("staff_msg_4"), false);
});

Deno.test("bot/dynamic_voice - creates temporary voice channel on lobby join and deletes when empty", async () => {
  const { store, discord, engine } = await setupEngine();
  await store.upsertGuildConfig("guild_1", {
    dynamicVoiceEnabled: false,
    dynamicVoiceLobbyChannelId: "vc_lobby",
    dynamicVoiceCategoryId: "cat_voice",
    dynamicVoiceNameTemplate: "🔊 Vocal de {user}",
  });

  // When disabled, joining lobby does nothing
  await engine.handleVoiceStateUpdate({
    guildId: "guild_1",
    userId: "user_10",
    username: "Nox",
    oldChannelId: undefined,
    newChannelId: "vc_lobby",
  });
  assertEquals(discord.createdVoiceChannels.length, 0);

  await store.upsertGuildConfig("guild_1", { dynamicVoiceEnabled: true });

  // User joins lobby -> creates channel and moves user
  await engine.handleVoiceStateUpdate({
    guildId: "guild_1",
    userId: "user_10",
    username: "Nox",
    oldChannelId: undefined,
    newChannelId: "vc_lobby",
  });

  assertEquals(discord.createdVoiceChannels.length, 1);
  const createdId = discord.createdVoiceChannels[0].channelId;
  assertEquals(discord.createdVoiceChannels[0].name, "🔊 Vocal de Nox");
  assertEquals(discord.createdVoiceChannels[0].parentCategoryId, "cat_voice");
  assertEquals(discord.movedVoiceMembers[0].channelId, createdId);

  // Move event completes to new channel
  await engine.handleVoiceStateUpdate({
    guildId: "guild_1",
    userId: "user_10",
    username: "Nox",
    oldChannelId: "vc_lobby",
    newChannelId: createdId,
  });

  // User leaves -> channel is now empty -> auto-deleted
  await engine.handleVoiceStateUpdate({
    guildId: "guild_1",
    userId: "user_10",
    username: "Nox",
    oldChannelId: createdId,
    newChannelId: undefined,
  });

  assert(discord.deletedChannels.includes(createdId));
});

Deno.test("bot/lifecycle - posts dashboard link on new guild join (once) and purges all DB & Redis data on guild leave", async () => {
  const { store, bus, discord, engine } = await setupEngine();

  // 1. First join on a brand new guild -> posts embed with direct dashboard URL
  await engine.handleGuildJoin({
    guildId: "guild_new",
    guildName: "Serveur Test",
    systemChannelId: "chan_sys_1",
  });

  const welcomeMsg = discord.sentMessages.find((m) => m.channelId === "chan_sys_1");
  assert(welcomeMsg !== undefined);
  assertEquals(welcomeMsg.embeds?.length, 1);
  assert(
    welcomeMsg.embeds![0].description.includes("https://auth.example.com/dashboard/guild_new"),
  );
  assertEquals(await store.hasGuildConfig("guild_new"), true);

  // 2. Subsequent guildCreate (e.g. bot restart) does NOT duplicate the welcome message
  const countBefore = discord.sentMessages.length;
  await engine.handleGuildJoin({
    guildId: "guild_new",
    guildName: "Serveur Test",
    systemChannelId: "chan_sys_1",
  });
  assertEquals(discord.sentMessages.length, countBefore);

  // 3. Seed guild data across all tables & Redis cache
  await store.recordOAuthIdentity({
    guildId: "guild_new",
    discordUserId: "u_1",
    provider: "x",
    accountHash: "hash_purge_test",
  });
  await store.createTicket({
    guildId: "guild_new",
    threadId: "thread_purge_1",
    parentChannelId: "chan_sys_1",
    authorId: "u_1",
    category: "support",
    subject: "Test",
  });
  await store.createNewsFeed({
    guildId: "guild_new",
    channelId: "chan_sys_1",
    name: "Feed",
    sourceType: "rss",
    feedUrl: "https://example.com/rss.xml",
  });
  await store.scheduleNews({
    guildId: "guild_new",
    channelId: "chan_sys_1",
    authorId: "u_1",
    title: "News",
    body: "Body",
    publishAtIso: new Date(Date.now() + 60_000).toISOString(),
  });
  await bus.registerDynamicVoiceChannel("vc_tmp_99", "guild_new", "u_1");
  await bus.recordSpamMessageAndCount("guild_new", "u_1", 10);

  // 4. Bot leaves guild -> ALL DB rows & Redis cache keys for guild_new are purged
  await engine.handleGuildLeave("guild_new");

  assertEquals(await store.hasGuildConfig("guild_new"), false);
  assertEquals((await store.listNewsFeeds("guild_new")).length, 0);
  assertEquals(await store.getTicketByThreadId("thread_purge_1"), undefined);
  assertEquals(await bus.isDynamicVoiceChannel("vc_tmp_99"), false);

  // Re-using the same OAuth hash under a different user succeeds because old identity was wiped
  const afterPurgeIdentity = await store.recordOAuthIdentity({
    guildId: "guild_new",
    discordUserId: "u_2",
    provider: "x",
    accountHash: "hash_purge_test",
  });
  assertEquals(afterPurgeIdentity.ok, true);
});

Deno.test("bot/clear - enforces staff permissions, defers ephemerally, and purges channel messages", async () => {
  const { discord, engine } = await setupEngine();

  // Regular user cannot use /clear
  await engine.handleSlashCommand({
    interactionId: "clr_unauth",
    interactionToken: "tok_clr_unauth",
    guildId: "guild_1",
    channelId: "chan_chat",
    userId: "regular_user",
    username: "Bob",
    isAdminOrStaff: false,
    commandName: "clear",
    options: { amount: 10 },
  });
  assertEquals(discord.purgedChannels.length, 0);

  // Staff clears specific amount (15)
  await engine.handleSlashCommand({
    interactionId: "clr_15",
    interactionToken: "tok_clr_15",
    guildId: "guild_1",
    channelId: "chan_chat",
    userId: "staff_1",
    username: "ModNox",
    isAdminOrStaff: true,
    commandName: "clear",
    options: { amount: 15 },
  });
  assertEquals(discord.purgedChannels.length, 1);
  assertEquals(discord.purgedChannels[0], {
    channelId: "chan_chat",
    limit: 15,
    includePinned: false,
  });
  assert(
    discord.interactionReplies[discord.interactionReplies.length - 1].content.includes(
      "15",
    ),
  );

  // Staff clears entire target channel including pinned
  await engine.handleSlashCommand({
    interactionId: "clr_all",
    interactionToken: "tok_clr_all",
    guildId: "guild_1",
    channelId: "chan_chat",
    userId: "staff_1",
    username: "ModNox",
    isAdminOrStaff: true,
    commandName: "clear",
    options: { channel: "chan_other", include_pinned: true },
  });
  assertEquals(discord.purgedChannels[1], {
    channelId: "chan_other",
    limit: undefined,
    includePinned: true,
  });
});

Deno.test("bot/automation - chains L1 -> L2 Trigger->Action&Value rules and renders template variables", async () => {
  const { store, discord, engine } = await setupEngine();

  await store.upsertGuildConfig("guild_1", {
    antiSpamEnabled: true,
    automationRules: [
      {
        id: "spam_l1",
        name: "Rafale L1",
        enabled: true,
        trigger: { type: "spam_messages", threshold: 2, windowSeconds: 10 },
        action: {
          type: "delete_warn",
          value: 0,
          messageTemplate: "Stop {{user}} dans {{channel}} ({{rule}})",
        },
      },
      {
        id: "spam_l2",
        name: "Escalade L2",
        enabled: true,
        trigger: {
          type: "spam_repeat_strikes",
          threshold: 2,
          windowSeconds: 600,
          parentRuleId: "spam_l1",
        },
        action: {
          type: "timeout",
          value: 120,
          messageTemplate: "Mute {{user}} ({{duration}}) après {{count}} alertes",
        },
      },
    ],
  });

  // Trigger L1 twice (threshold 2 -> triggers on 3rd message, then 4th message)
  for (let i = 1; i <= 4; i++) {
    await engine.handleMessageCreate({
      guildId: "guild_1",
      channelId: "chan_chat",
      isThread: false,
      messageId: `msg_sp_${i}`,
      authorId: "spammer_1",
      authorDisplayName: "Spammer",
      isBot: false,
      isWebhook: false,
      content: `spam ${i}`,
      hasAttachments: false,
    });
  }

  assertEquals(discord.timedOutMembers.length, 1);
  assertEquals(discord.timedOutMembers[0].durationMs, 120_000);
  const sentContents = discord.sentMessages.map((m) => m.content ?? "");
  assert(sentContents.some((c) => c.includes("Stop <@spammer_1> dans <#chan_chat> (Rafale L1)")));
  assert(sentContents.some((c) => c.includes("Mute <@spammer_1> (2m) après 2 alertes")));
});

Deno.test("bot/polls - dev owner /poll submit broadcasts to opted-in guilds and updates on vote with demographic modal", async () => {
  const store = new InMemoryStore();
  const bus = new InMemoryCoordBus();
  const discord = new MockDiscordAdapter();
  const logger = new Logger("test:polls", "error");

  const engine = new SentinelBotEngine({
    store,
    bus,
    discord,
    portalBaseUrl: "https://discord.nox-corp.net",
    logger,
    botOwnerDiscordId: "dev_owner_1",
    oauthSybilPepper: "test-pepper-at-least-32-characters-long-1234",
  });

  await store.upsertGuildConfig("guild_a", {
    distributedPollsEnabled: true,
    distributedPollsChannelId: "chan_polls_a",
  });
  await store.upsertGuildConfig("guild_b", {
    distributedPollsEnabled: true,
    distributedPollsChannelId: "chan_polls_b",
  });

  await engine.handleSlashCommand({
    interactionId: "poll_1",
    interactionToken: "tok_poll_1",
    guildId: "guild_a",
    channelId: "chan_polls_a",
    userId: "dev_owner_1",
    username: "NoxDev",
    isAdminOrStaff: true,
    commandName: "poll",
    subcommand: "submit",
    options: {
      title: "Vote global ?",
      options: "Pour | Contre",
      target_locale: "all",
    },
  });

  const pollMsgs = discord.sentMessages.filter((m) =>
    m.channelId === "chan_polls_a" || m.channelId === "chan_polls_b"
  );
  assertEquals(pollMsgs.length, 2);

  const polls = await store.listPolls();
  assertEquals(polls.length, 1);
  assertEquals(polls[0].status, "active");
  assertEquals(polls[0].scope, "distributed");
  assertEquals(polls[0].guildCount, 2);

  // First-time voter triggers demographic profile modal
  await engine.handleButtonInteraction({
    interactionId: "vote_1",
    interactionToken: "tok_vote_1",
    guildId: "guild_b",
    channelId: "chan_polls_b",
    userId: "voter_99",
    username: "Voter",
    isStaff: false,
    customId: `poll:vote:${polls[0].id}:0`,
  });
  assertEquals(discord.openedModals.length, 1);
  assert(discord.openedModals[0].customId.startsWith(`poll:profile_modal:${polls[0].id}:0`));

  // Submitting the demographic modal saves anonymous profile and casts vote -> updates both guilds
  await engine.handleModalSubmit({
    interactionId: "vote_modal_1",
    interactionToken: "tok_vote_modal_1",
    guildId: "guild_b",
    channelId: "chan_polls_b",
    userId: "voter_99",
    username: "Voter",
    isStaff: false,
    customId: discord.openedModals[0].customId,
    fields: {
      gender: "H",
      birth_date: "14/05/1998",
      nationality: "FR",
    },
  });

  assertEquals(discord.editedMessages.length, 2);
  assert(discord.editedMessages[0].embeds?.[0].description.includes("100%"));
});

Deno.test("bot/polls - local /poll create, distribution vote, locale filter, lifecycle publish & close with stats", async () => {
  const store = new InMemoryStore();
  const bus = new InMemoryCoordBus();
  const discord = new MockDiscordAdapter();
  const logger = new Logger("test:polls:v2", "error");

  const engine = new SentinelBotEngine({
    store,
    bus,
    discord,
    portalBaseUrl: "https://discord.nox-corp.net",
    logger,
    botOwnerDiscordId: "dev_owner_1",
    oauthSybilPepper: "test-pepper-at-least-32-characters-long-1234",
  });

  await store.upsertGuildConfig("guild_fr", {
    locale: "fr",
    distributedPollsEnabled: true,
    distributedPollsChannelId: "chan_fr",
  });
  await store.upsertGuildConfig("guild_fr_reject", {
    locale: "fr",
    distributedPollsEnabled: true,
    distributedPollsChannelId: "chan_fr_reject",
  });
  await store.upsertGuildConfig("guild_en", {
    locale: "en",
    distributedPollsEnabled: true,
    distributedPollsChannelId: "chan_en",
  });

  // 1. Local poll stays strictly in guild_fr
  await engine.handleSlashCommand({
    interactionId: "local_1",
    interactionToken: "tok_local_1",
    guildId: "guild_fr",
    channelId: "chan_fr",
    userId: "admin_fr",
    username: "AdminFR",
    isAdminOrStaff: true,
    commandName: "poll",
    subcommand: "create",
    options: {
      title: "Sondage interne FR",
      options: "Option A | Option B",
    },
  });
  const localPolls = await store.listPolls({ scope: "local" });
  assertEquals(localPolls.length, 1);
  assertEquals(localPolls[0].isPublic, false);
  assertEquals(localPolls[0].sourceGuildId, "guild_fr");
  assertEquals(discord.sentMessages.filter((m) => m.channelId === "chan_fr").length, 1);
  assertEquals(discord.sentMessages.filter((m) => m.channelId === "chan_en").length, 0);

  // 2. Community submits a distributed poll with target_locale=fr and future publish_at
  const futurePublish = new Date(Date.now() + 3_600_000).toISOString();
  await engine.handleSlashCommand({
    interactionId: "sub_1",
    interactionToken: "tok_sub_1",
    guildId: "guild_fr",
    channelId: "chan_fr",
    userId: "admin_fr",
    username: "AdminFR",
    isAdminOrStaff: true,
    commandName: "poll",
    subcommand: "submit",
    options: {
      title: "Sondage communautaire FR",
      options: "Oui | Non",
      target_locale: "fr",
      duration_hours: 2,
      publish_at: futurePublish,
    },
  });

  const distPolls = await store.listPolls({ scope: "distributed" });
  assertEquals(distPolls.length, 1);
  const distPoll = distPolls[0];
  assertEquals(distPoll.status, "pending_approval");
  assertEquals(distPoll.targetLocale, "fr");

  // 3. Nox Corp approves -> status voting_distribution & notification sent to FR guilds only
  await store.updatePollStatus(distPoll.id, "voting_distribution");
  await engine.notifyDistributionVoteForPoll(distPoll.id);

  assertEquals(discord.sentMessages.filter((m) => m.channelId === "chan_fr").length, 2);
  assertEquals(discord.sentMessages.filter((m) => m.channelId === "chan_fr_reject").length, 1);
  assertEquals(discord.sentMessages.filter((m) => m.channelId === "chan_en").length, 0);

  // 4. Scheduled poll ready to publish: guild_fr accepts, guild_fr_reject rejects
  const readyPoll = await store.createPoll({
    id: "poll_ready_1",
    slug: "poll-ready-1",
    title: "Sondage prêt FR",
    description: "",
    options: ["Oui", "Non"],
    createdByUserId: "admin_fr",
    createdByUsername: "AdminFR",
    isPublic: true,
    scope: "distributed",
    targetLocale: "fr",
    durationSeconds: 3600,
    publishAtIso: new Date(Date.now() - 1_000).toISOString(),
    status: "voting_distribution",
  });
  await engine.handleButtonInteraction({
    interactionId: "dv_1",
    interactionToken: "tok_dv_1",
    guildId: "guild_fr",
    channelId: "chan_fr",
    userId: "member_fr_1",
    username: "MemberFR",
    isStaff: false,
    customId: `poll:dist_vote:${readyPoll.id}:yes`,
  });
  await engine.handleButtonInteraction({
    interactionId: "dv_2",
    interactionToken: "tok_dv_2",
    guildId: "guild_fr_reject",
    channelId: "chan_fr_reject",
    userId: "member_fr_2",
    username: "MemberFR2",
    isStaff: false,
    customId: `poll:dist_vote:${readyPoll.id}:no`,
  });

  await engine.processPollLifecycle();

  const afterPublish = await store.getPollById(readyPoll.id);
  assertEquals(afterPublish?.status, "active");
  const deployments = await store.listPollDeployments(readyPoll.id);
  assertEquals(deployments.length, 1);
  assertEquals(deployments[0].guildId, "guild_fr");

  // 5. Cast a vote via /poll profile + button
  await engine.handleSlashCommand({
    interactionId: "prof_1",
    interactionToken: "tok_prof_1",
    guildId: "guild_fr",
    channelId: "chan_fr",
    userId: "member_fr_1",
    username: "MemberFR",
    isAdminOrStaff: false,
    commandName: "poll",
    subcommand: "profile",
    options: {},
  });
  const profModal = discord.openedModals.find((m) => m.customId === "poll:profile_modal:only:0");
  assert(profModal);
  await engine.handleModalSubmit({
    interactionId: "prof_m_1",
    interactionToken: "tok_prof_m_1",
    guildId: "guild_fr",
    channelId: "chan_fr",
    userId: "member_fr_1",
    username: "MemberFR",
    isStaff: false,
    customId: "poll:profile_modal:only:0",
    fields: {
      gender: "F",
      birth_date: "2000-03-10",
      nationality: "FR",
    },
  });

  await engine.handleButtonInteraction({
    interactionId: "v_fr_1",
    interactionToken: "tok_v_fr_1",
    guildId: "guild_fr",
    channelId: "chan_fr",
    userId: "member_fr_1",
    username: "MemberFR",
    isStaff: false,
    customId: `poll:vote:${readyPoll.id}:0`,
  });

  // 6. Expired active poll is auto-closed by processPollLifecycle() with final stats & no buttons
  const expiredPoll = await store.createPoll({
    id: "poll_exp_1",
    slug: "poll-exp-1",
    title: "Sondage expiré",
    description: "",
    options: ["Alpha", "Beta"],
    createdByUserId: "admin_fr",
    createdByUsername: "AdminFR",
    isPublic: true,
    scope: "distributed",
    targetLocale: "fr",
    durationSeconds: 3600,
    endsAtIso: new Date(Date.now() - 1_000).toISOString(),
    status: "active",
  });
  await store.recordPollDeployment({
    pollId: expiredPoll.id,
    guildId: "guild_fr",
    channelId: "chan_fr",
    messageId: "msg_exp_1",
  });
  await store.castPollVote({
    pollId: expiredPoll.id,
    discordUserId: "member_exp_1",
    optionIndex: 0,
    sourceGuildId: "guild_fr",
    voterGender: "female",
    voterAgeBucket: "25-34",
    voterNationality: "FR",
  });

  await engine.processPollLifecycle();

  const closedPoll = await store.getPollById(expiredPoll.id);
  assertEquals(closedPoll?.status, "closed");
  const lastEdit = discord.editedMessages.at(-1);
  assert(lastEdit);
  assertEquals(lastEdit.buttons?.filter((b) => b.style !== "link").length ?? 0, 0);
  const lastEmbed = lastEdit.embeds?.[0];
  assert(lastEmbed);
  assert(lastEmbed.title?.includes("[RÉSULTATS FINAUX]"));
  assert(lastEmbed.description.includes("Statistiques anonymes"));
});

Deno.test("bot/voice - dynamic voice owner can rename, lock, limit, kick and ban from /voice", async () => {
  const { store, discord, engine } = await setupEngine();

  await store.upsertGuildConfig("guild_1", {
    dynamicVoiceLobbyChannelId: "vc_lobby",
    dynamicVoiceCategoryId: "cat_voice",
  });

  // Owner joins lobby -> creates dynamic channel
  await engine.handleVoiceStateUpdate({
    guildId: "guild_1",
    userId: "owner_1",
    username: "NoxOwner",
    newChannelId: "vc_lobby",
  });

  const createdChannelId = discord.createdVoiceChannels[0].channelId;

  // Non-owner cannot manage owner_1's channel
  await engine.handleSlashCommand({
    interactionId: "v_denied",
    interactionToken: "tok_v_denied",
    guildId: "guild_1",
    channelId: createdChannelId,
    userId: "stranger_2",
    username: "Stranger",
    isAdminOrStaff: false,
    commandName: "voice",
    subcommand: "rename",
    options: { name: "Hijack" },
  });
  assert(
    discord.interactionReplies[discord.interactionReplies.length - 1].content.includes(
      "propriétaire",
    ),
  );

  // Owner executes rename, lock, limit, kick, ban
  await engine.handleSlashCommand({
    interactionId: "v_ren",
    interactionToken: "tok_v_ren",
    guildId: "guild_1",
    channelId: createdChannelId,
    userId: "owner_1",
    username: "NoxOwner",
    isAdminOrStaff: false,
    commandName: "voice",
    options: { action: "rename", valeur: "Salon Chill" },
  });
  await engine.handleSlashCommand({
    interactionId: "v_status",
    interactionToken: "tok_v_status",
    guildId: "guild_1",
    channelId: createdChannelId,
    userId: "owner_1",
    username: "NoxOwner",
    isAdminOrStaff: false,
    commandName: "voice",
    options: { action: "status", valeur: "En session dev" },
  });
  await engine.handleSlashCommand({
    interactionId: "v_lock",
    interactionToken: "tok_v_lock",
    guildId: "guild_1",
    channelId: createdChannelId,
    userId: "owner_1",
    username: "NoxOwner",
    isAdminOrStaff: false,
    commandName: "voice",
    options: { action: "lock", valeur: "on" },
  });
  await engine.handleSlashCommand({
    interactionId: "v_lim",
    interactionToken: "tok_v_lim",
    guildId: "guild_1",
    channelId: createdChannelId,
    userId: "owner_1",
    username: "NoxOwner",
    isAdminOrStaff: false,
    commandName: "voice",
    options: { action: "limit", valeur: "5" },
  });
  await engine.handleSlashCommand({
    interactionId: "v_kick",
    interactionToken: "tok_v_kick",
    guildId: "guild_1",
    channelId: createdChannelId,
    userId: "owner_1",
    username: "NoxOwner",
    isAdminOrStaff: false,
    commandName: "voice",
    options: { action: "kick", membre: "troll_3" },
  });
  await engine.handleSlashCommand({
    interactionId: "v_ban",
    interactionToken: "tok_v_ban",
    guildId: "guild_1",
    channelId: createdChannelId,
    userId: "owner_1",
    username: "NoxOwner",
    isAdminOrStaff: false,
    commandName: "voice",
    options: { action: "ban", membre: "troll_3" },
  });

  assertEquals(discord.voiceUpdates.length, 6);
  assertEquals(discord.voiceUpdates[0], {
    kind: "rename",
    channelId: createdChannelId,
    name: "Salon Chill",
  });
  assertEquals(discord.voiceUpdates[1], {
    kind: "status",
    channelId: createdChannelId,
    status: "En session dev",
  });
  assertEquals(discord.voiceUpdates[2], {
    kind: "lock",
    guildId: "guild_1",
    channelId: createdChannelId,
    locked: true,
  });
  assertEquals(discord.voiceUpdates[3], {
    kind: "limit",
    channelId: createdChannelId,
    userLimit: 5,
  });
  assertEquals(discord.voiceUpdates[4], {
    kind: "kick",
    guildId: "guild_1",
    userId: "troll_3",
  });
  assertEquals(discord.voiceUpdates[5], {
    kind: "ban",
    guildId: "guild_1",
    channelId: createdChannelId,
    userId: "troll_3",
  });
});

Deno.test("bot/moderation - /warn escalates on warn_threshold and /kick /ban /history record cases", async () => {
  const store = new InMemoryStore();
  const bus = new InMemoryCoordBus();
  const discord = new MockDiscordAdapter();
  const logger = new Logger("test:bot:mod", "error");
  const engine = new SentinelBotEngine({
    store,
    bus,
    discord,
    portalBaseUrl: "https://auth.example.com",
    logger,
  });

  await store.upsertGuildConfig("guild_1", {
    modLogChannelId: "chan_mod",
    automationRules: [
      {
        id: "warn_esc",
        name: "Escalade 2 warns",
        enabled: true,
        trigger: { type: "warn_threshold", threshold: 2, windowSeconds: 60 },
        action: { type: "timeout", value: 600 },
      },
    ],
  });

  // 1st warn
  await engine.handleSlashCommand({
    interactionId: "i_w1",
    interactionToken: "t_w1",
    guildId: "guild_1",
    channelId: "chan_general",
    userId: "mod_1",
    username: "ModOne",
    isAdminOrStaff: true,
    commandName: "warn",
    options: { membre: "bad_user", raison: "Langage inapproprié" },
  });
  assertEquals(await store.countActiveWarnings("guild_1", "bad_user"), 1);
  assertEquals(discord.timedOutMembers.length, 0);

  // 2nd warn -> triggers warn_threshold timeout (600s)
  await engine.handleSlashCommand({
    interactionId: "i_w2",
    interactionToken: "t_w2",
    guildId: "guild_1",
    channelId: "chan_general",
    userId: "mod_1",
    username: "ModOne",
    isAdminOrStaff: true,
    commandName: "warn",
    options: { membre: "bad_user", raison: "Récidive" },
  });
  assertEquals(await store.countActiveWarnings("guild_1", "bad_user"), 2);
  assertEquals(discord.timedOutMembers.length, 1);
  assertEquals(discord.timedOutMembers[0].durationMs, 600_000);

  // /kick and /ban
  await engine.handleSlashCommand({
    interactionId: "i_k1",
    interactionToken: "t_k1",
    guildId: "guild_1",
    channelId: "chan_general",
    userId: "mod_1",
    username: "ModOne",
    isAdminOrStaff: true,
    commandName: "kick",
    options: { membre: "bad_user", raison: "Comportement toxique" },
  });
  assertEquals(discord.kickedMembers.length, 1);

  await engine.handleSlashCommand({
    interactionId: "i_b1",
    interactionToken: "t_b1",
    guildId: "guild_1",
    channelId: "chan_general",
    userId: "mod_1",
    username: "ModOne",
    isAdminOrStaff: true,
    commandName: "ban",
    options: { membre: "bad_user", raison: "Raid avéré", jours_suppression: 1 },
  });
  assertEquals(discord.bannedMembers.length, 1);

  // /history lists all cases
  await engine.handleSlashCommand({
    interactionId: "i_h1",
    interactionToken: "t_h1",
    guildId: "guild_1",
    channelId: "chan_general",
    userId: "mod_1",
    username: "ModOne",
    isAdminOrStaff: true,
    commandName: "history",
    options: { membre: "bad_user" },
  });
  const histReply = discord.interactionReplies[discord.interactionReplies.length - 1];
  assertEquals(histReply.ephemeral, true);
  assert(histReply.embeds?.[0].description.includes("Avertissements actifs : **2**"));

  // Ticket modal has short title "Nouveau Ticket"
  await engine.handleButtonInteraction({
    interactionId: "i_tm",
    interactionToken: "t_tm",
    guildId: "guild_1",
    channelId: "chan_panel",
    userId: "user_99",
    username: "Alice",
    isStaff: false,
    customId: "ticket:category_select",
    selectedValues: ["support"],
  });
  const modal = discord.openedModals[discord.openedModals.length - 1];
  assertEquals(modal.title, "Nouveau Ticket");
});

Deno.test("bot/automation - executes multiple independent chains across member_join, voice_join, and invite_link", async () => {
  const store = new InMemoryStore();
  const bus = new InMemoryCoordBus();
  const discord = new MockDiscordAdapter();
  const logger = new Logger("test:bot:multichain", "error");
  const engine = new SentinelBotEngine({
    store,
    bus,
    discord,
    portalBaseUrl: "https://auth.example.com",
    logger,
  });

  await store.upsertGuildConfig("guild_mc", {
    antiSpamEnabled: true,
    minAccountAgeDays: 0,
    requireAvatar: false,
    automationRules: [
      {
        id: "chain_join_1",
        name: "Chaîne Arrivée",
        enabled: true,
        trigger: { type: "member_join", threshold: 1, windowSeconds: 10 },
        action: { type: "add_role", targetRoleId: "role_welcome" },
      },
      {
        id: "chain_join_2",
        name: "Log Arrivée",
        enabled: true,
        trigger: {
          type: "member_join",
          threshold: 1,
          windowSeconds: 10,
          parentRuleId: "chain_join_1",
        },
        action: {
          type: "log_channel",
          targetChannelId: "chan_welcome_logs",
          messageTemplate: "👋 {{user}} a rejoint !",
        },
      },
      {
        id: "chain_voice_1",
        name: "Chaîne Vocal",
        enabled: true,
        trigger: { type: "voice_join", threshold: 1, windowSeconds: 10 },
        action: {
          type: "log_channel",
          targetChannelId: "chan_voice_logs",
          messageTemplate: "🔊 {{user}} en vocal dans {{channel}}",
        },
      },
      {
        id: "chain_invite_1",
        name: "Chaîne Invites",
        enabled: true,
        trigger: { type: "invite_link", threshold: 0, windowSeconds: 60 },
        action: { type: "delete_warn", messageTemplate: "🚫 Pas d'invitations {{user}}" },
      },
    ],
  });

  // 1. Member join chain -> add_role + chained log_channel
  const joinUserId = "175928847299117063";
  await engine.handleMemberJoin({
    guildId: "guild_mc",
    userId: joinUserId,
    username: "Newbie",
    hasCustomAvatar: true,
    isBot: false,
  });
  assert(discord.addedRoles.some((r) => r.userId === joinUserId && r.roleId === "role_welcome"));
  assert(
    discord.sentMessages.some((m) =>
      m.channelId === "chan_welcome_logs" && m.content?.includes(`<@${joinUserId}>`)
    ),
  );

  // 2. Voice join chain -> log_channel
  await engine.handleVoiceStateUpdate({
    guildId: "guild_mc",
    userId: joinUserId,
    username: "Newbie",
    newChannelId: "vc_123",
  });
  assert(
    discord.sentMessages.some((m) =>
      m.channelId === "chan_voice_logs" && m.content?.includes("<#vc_123>")
    ),
  );

  // 3. Invite link chain -> delete_warn
  await engine.handleMessageCreate({
    guildId: "guild_mc",
    channelId: "chan_gen",
    messageId: "msg_inv_1",
    authorId: joinUserId,
    authorDisplayName: "Newbie",
    content: "Rejoignez discord.gg/abc123",
    hasAttachments: false,
    isThread: false,
    isBot: false,
    isWebhook: false,
    isStaff: false,
  });
  assert(discord.deletedMessages.some((d) => d === "msg_inv_1"));
});

Deno.test("bot/voice - claim when owner left, transfer to present member, delete when empty, and no emoji in title", async () => {
  const store = new InMemoryStore();
  const bus = new InMemoryCoordBus();
  const discord = new MockDiscordAdapter();
  const logger = new Logger("test:bot:voice_owner", "error");
  const engine = new SentinelBotEngine({
    store,
    bus,
    discord,
    portalBaseUrl: "https://auth.example.com",
    logger,
  });

  await store.upsertGuildConfig("guild_v", {
    dynamicVoiceEnabled: true,
    dynamicVoiceLobbyChannelId: "lobby_v",
  });

  // 1. Owner joins lobby -> channel created without emoji
  await engine.handleVoiceStateUpdate({
    guildId: "guild_v",
    userId: "owner_1",
    username: "OwnerOne",
    newChannelId: "lobby_v",
  });
  assertEquals(discord.createdVoiceChannels.length, 1);
  const vcId = discord.createdVoiceChannels[0].channelId;
  assertEquals(discord.createdVoiceChannels[0].name, "Salon de OwnerOne");

  // 2. Guest joins dynamic channel
  await engine.handleVoiceStateUpdate({
    guildId: "guild_v",
    userId: "guest_1",
    username: "GuestOne",
    newChannelId: vcId,
  });

  // 3. Guest tries /voice claim while owner is still present -> refused
  await engine.handleSlashCommand({
    interactionId: "i_c1",
    interactionToken: "t_c1",
    guildId: "guild_v",
    channelId: "chan_gen",
    userId: "guest_1",
    username: "GuestOne",
    isAdminOrStaff: false,
    commandName: "voice",
    options: { action: "claim" },
  });
  assert(
    discord.interactionReplies[discord.interactionReplies.length - 1].content.includes(
      "toujours présent",
    ),
  );
  assertEquals(await bus.getDynamicVoiceOwner(vcId), "owner_1");

  // 4. Owner transfers to absent user -> refused
  await engine.handleSlashCommand({
    interactionId: "i_t1",
    interactionToken: "t_t1",
    guildId: "guild_v",
    channelId: "chan_gen",
    userId: "owner_1",
    username: "OwnerOne",
    isAdminOrStaff: false,
    commandName: "voice",
    options: { action: "transfer", membre: "absent_1" },
  });
  assert(
    discord.interactionReplies[discord.interactionReplies.length - 1].content.includes(
      "doit être présent",
    ),
  );

  // 5. Owner leaves -> guest can now /voice claim
  await engine.handleVoiceStateUpdate({
    guildId: "guild_v",
    userId: "owner_1",
    username: "OwnerOne",
    oldChannelId: vcId,
  });
  assertEquals(discord.deletedChannels.length, 0);

  await engine.handleSlashCommand({
    interactionId: "i_c2",
    interactionToken: "t_c2",
    guildId: "guild_v",
    channelId: "chan_gen",
    userId: "guest_1",
    username: "GuestOne",
    isAdminOrStaff: false,
    commandName: "voice",
    options: { action: "claim" },
  });
  assertEquals(await bus.getDynamicVoiceOwner(vcId), "guest_1");

  // 6. Guest_2 joins -> Guest_1 transfers ownership to Guest_2
  await engine.handleVoiceStateUpdate({
    guildId: "guild_v",
    userId: "guest_2",
    username: "GuestTwo",
    newChannelId: vcId,
  });
  await engine.handleSlashCommand({
    interactionId: "i_t2",
    interactionToken: "t_t2",
    guildId: "guild_v",
    channelId: "chan_gen",
    userId: "guest_1",
    username: "GuestOne",
    isAdminOrStaff: false,
    commandName: "voice",
    options: { action: "transfer", membre: "guest_2" },
  });
  assertEquals(await bus.getDynamicVoiceOwner(vcId), "guest_2");

  // 7. Everyone leaves -> channel is deleted
  await engine.handleVoiceStateUpdate({
    guildId: "guild_v",
    userId: "guest_1",
    username: "GuestOne",
    oldChannelId: vcId,
  });
  assertEquals(discord.deletedChannels.length, 0);
  await engine.handleVoiceStateUpdate({
    guildId: "guild_v",
    userId: "guest_2",
    username: "GuestTwo",
    oldChannelId: vcId,
  });
  assertEquals(discord.deletedChannels.length, 1);
});

Deno.test("bot/automation - handles member_leave, voice_leave, caps_flood, and attachment_flood", async () => {
  const { store, bus, discord, engine } = await setupEngine();

  await store.upsertGuildConfig("guild_ev2", {
    antiSpamEnabled: true,
    modLogChannelId: "chan_logs",
    automationRules: [
      {
        id: "r_leave",
        name: "Log départ",
        enabled: true,
        trigger: { type: "member_leave", threshold: 1, windowSeconds: 1 },
        action: {
          type: "log_channel",
          targetChannelId: "chan_logs",
          messageTemplate: "Bye {{username}}",
        },
      },
      {
        id: "r_vleave",
        name: "Log sortie vocal",
        enabled: true,
        trigger: { type: "voice_leave", threshold: 1, windowSeconds: 1 },
        action: {
          type: "log_channel",
          targetChannelId: "chan_logs",
          messageTemplate: "Left {{channel}}",
        },
      },
      {
        id: "r_caps",
        name: "Anti-Caps",
        enabled: true,
        trigger: { type: "caps_flood", threshold: 70, windowSeconds: 10 },
        action: { type: "delete_warn", messageTemplate: "No caps {{user}}" },
      },
      {
        id: "r_att",
        name: "Anti-Att",
        enabled: true,
        trigger: { type: "attachment_flood", threshold: 1, windowSeconds: 10 },
        action: { type: "delete_warn", messageTemplate: "Too many files {{user}}" },
      },
    ],
  });

  await engine.handleMemberLeave({ guildId: "guild_ev2", userId: "u_1", username: "Alice" });
  assertEquals(discord.sentMessages.some((m) => m.content === "Bye Alice"), true);

  await engine.handleVoiceStateUpdate({
    guildId: "guild_ev2",
    userId: "u_1",
    username: "Alice",
    oldChannelId: "vc_99",
  });
  assertEquals(discord.sentMessages.some((m) => m.content === "Left <#vc_99>"), true);

  await engine.handleMessageCreate({
    guildId: "guild_ev2",
    channelId: "chan_gen",
    isThread: false,
    messageId: "m_caps",
    authorId: "u_1",
    authorDisplayName: "Alice",
    isBot: false,
    isWebhook: false,
    isStaff: false,
    content: "CECI EST UN MESSAGE EN MAJUSCULES",
    hasAttachments: false,
  });
  assertEquals(discord.deletedMessages.includes("m_caps"), true);

  for (let i = 1; i <= 2; i++) {
    await engine.handleMessageCreate({
      guildId: "guild_ev2",
      channelId: "chan_gen",
      isThread: false,
      messageId: `m_att_${i}`,
      authorId: "u_2",
      authorDisplayName: "Bob",
      isBot: false,
      isWebhook: false,
      isStaff: false,
      content: "file",
      hasAttachments: true,
    });
  }
  assertEquals(discord.deletedMessages.includes("m_att_2"), true);
  await bus.close();
});

Deno.test("bot/voice_panel & messageFormat - sends control panel in dynamic voice channel, handles buttons/modals, and supports embed format", async () => {
  const { store, bus, discord, engine } = await setupEngine();

  await store.upsertGuildConfig("guild_vp", {
    dynamicVoiceEnabled: true,
    dynamicVoiceControlPanelEnabled: true,
    dynamicVoiceLobbyChannelId: "vc_lobby",
    dynamicVoiceNameTemplate: "Salon de {{username}}",
    modLogChannelId: "ch_logs",
    automationRules: [
      {
        id: "join_emb",
        name: "Bienvenue Embed",
        enabled: true,
        trigger: { type: "member_join", threshold: 1, windowSeconds: 1 },
        action: {
          type: "log_channel",
          targetChannelId: "ch_logs",
          messageTemplate: "Bienvenue {{username}}",
          messageFormat: "embed",
        },
      },
    ],
  });

  // 1. Trigger member_join with embed format
  await engine.handleMemberJoin({
    guildId: "guild_vp",
    userId: "175928847299117063",
    username: "Nox",
    hasCustomAvatar: true,
    isBot: false,
  });
  const joinEmbedMsg = discord.sentMessages.find((m) => m.channelId === "ch_logs");
  assertEquals(joinEmbedMsg?.embeds?.[0]?.description, "Bienvenue Nox");

  // 2. Join dynamic voice lobby -> creates channel + posts control panel inside it
  await engine.handleVoiceStateUpdate({
    guildId: "guild_vp",
    userId: "u_1",
    username: "Nox",
    newChannelId: "vc_lobby",
  });
  const createdVcId = discord.createdVoiceChannels[0].channelId;
  const panelMsg = discord.sentMessages.find((m) => m.channelId === createdVcId);
  assertEquals(panelMsg?.embeds?.[0]?.title, "Panneau du salon vocal");
  assertEquals(panelMsg?.buttons?.length, 5);

  // 3. Click Rename button -> opens modal -> submit modal
  await engine.handleButtonInteraction({
    interactionId: "i_ren",
    interactionToken: "t_ren",
    guildId: "guild_vp",
    channelId: createdVcId,
    userId: "u_1",
    username: "Nox",
    isStaff: false,
    customId: "dvoice:rename",
  });
  assertEquals(discord.openedModals.at(-1)?.customId, "dvoice:rename_modal");

  await engine.handleModalSubmit({
    interactionId: "i_ren_sub",
    interactionToken: "t_ren_sub",
    guildId: "guild_vp",
    channelId: createdVcId,
    userId: "u_1",
    username: "Nox",
    isStaff: false,
    customId: "dvoice:rename_modal",
    fields: { name: "Lounge Privé" },
  });
  assert(
    discord.interactionReplies.at(-1)?.content.includes("Lounge Privé"),
  );

  // 4. Click Toggle Lock button
  await engine.handleButtonInteraction({
    interactionId: "i_lock",
    interactionToken: "t_lock",
    guildId: "guild_vp",
    channelId: createdVcId,
    userId: "u_1",
    username: "Nox",
    isStaff: false,
    customId: "dvoice:toggle_lock",
  });
  assert(discord.interactionReplies.at(-1)?.content.includes("verrouillé"));

  // 5. If deleteChannel fails permanently while empty, channel stays registered so rejoin + panel still work
  const origDelete = discord.deleteChannel.bind(discord);
  let failDelete = true;
  discord.deleteChannel = (chId: string) => {
    if (failDelete) return Promise.reject(new Error("Missing Access"));
    return origDelete(chId);
  };

  await engine.handleVoiceStateUpdate({
    guildId: "guild_vp",
    userId: "u_1",
    username: "Nox",
    oldChannelId: createdVcId,
  });
  assertEquals(await bus.isDynamicVoiceChannel(createdVcId), true);

  // Rejoin and click toggle_lock -> panel still works
  await engine.handleVoiceStateUpdate({
    guildId: "guild_vp",
    userId: "u_1",
    username: "Nox",
    newChannelId: createdVcId,
  });
  await engine.handleButtonInteraction({
    interactionId: "i_unlock",
    interactionToken: "t_unlock",
    guildId: "guild_vp",
    channelId: createdVcId,
    userId: "u_1",
    username: "Nox",
    isStaff: false,
    customId: "dvoice:toggle_lock",
  });
  assert(discord.interactionReplies.at(-1)?.content.includes("ouvert"));

  // 6. Now allow deleteChannel on retry (fail once, succeed on unlock retry) -> channel deleted & unregistered
  let attempts = 0;
  discord.deleteChannel = (chId: string) => {
    attempts++;
    if (attempts === 1) return Promise.reject(new Error("Locked"));
    failDelete = false;
    return origDelete(chId);
  };
  await engine.handleVoiceStateUpdate({
    guildId: "guild_vp",
    userId: "u_1",
    username: "Nox",
    oldChannelId: createdVcId,
  });
  assertEquals(attempts, 2);
  assertEquals(discord.deletedChannels.includes(createdVcId), true);
  assertEquals(await bus.isDynamicVoiceChannel(createdVcId), false);

  await bus.close();
});
