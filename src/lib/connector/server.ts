import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { rehostVideo } from "./blob";
import * as facebook from "./facebook";
import * as instagram from "./instagram";
import { cancelPost, schedulePost } from "./scheduler";
import { getPost, listPosts, PLATFORMS } from "./store";
import * as threads from "./threads";
import * as youtube from "./youtube";

const json = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });
const fail = (e: unknown) => ({ ...json({ error: e instanceof Error ? e.message : String(e) }), isError: true });

/** A fresh server per request: the endpoint is stateless, so nothing is shared between calls. */
export function createServer() {
  const server = new McpServer({ name: "developer-coding-tricks", version: "1.0.0" });

  server.registerTool("upload_video", {
    title: "Upload video",
    description:
      "Copy a video from a public https URL into Vercel Blob and return the Blob URL to schedule. " +
      "For a file on this computer run `npm run connector:upload -- <post_dir>/video.mp4` instead; it also uploads the thumbnail.jpg next to it and prints both URLs.",
    inputSchema: {
      source_url: z.url().describe("Public https URL of the .mp4"),
      name: z.string().regex(/^[a-z0-9-]{1,80}$/).describe("Post slug, e.g. ai-interview-coach"),
    },
  }, async ({ source_url, name }) => {
    try {
      return json({ video_url: await rehostVideo(source_url, name) });
    } catch (e) {
      return fail(e);
    }
  });

  server.registerTool("schedule_post", {
    title: "Schedule post",
    description:
      "Schedule one video at an exact time to any of: instagram (Reel, shared to feed), instagram_story, facebook_reel and facebook_story (the Facebook Page), " +
      "youtube (Short, category 28) and threads. For a reel posted everywhere use all six. Stories have no caption and must be 60 s or shorter. " +
      "Only call this after the owner has approved this specific post. QStash can delay at most 7 days ahead on the free plan. " +
      "YouTube titles should end with #shorts.",
    inputSchema: {
      video_url: z.url().describe("Public URL of the .mp4, e.g. from upload_video"),
      cover_url: z.url().optional().describe("Public URL of the post's thumbnail.jpg: Instagram Reel cover and YouTube thumbnail. Always send it when the post has a thumbnail."),
      caption: z.string().min(1).max(2200).describe("Instagram caption; also the Facebook Reel description and the Threads text"),
      publish_at: z.iso.datetime({ offset: true }).describe("When to post, with offset, e.g. 2026-12-05T19:00:00+05:30"),
      platforms: z.array(z.enum(PLATFORMS)).min(1).describe("Where to post: instagram = Reel; instagram_story, facebook_reel, facebook_story, youtube, threads"),
      youtube_title: z.string().max(100).optional(),
      youtube_description: z.string().max(5000).optional(),
    },
  }, async (input) => {
    try {
      if (input.platforms.includes("threads") && input.caption.length > 500) throw new Error("Threads text is limited to 500 characters.");
      return json(await schedulePost({ ...input, platforms: [...new Set(input.platforms)] }));
    } catch (e) {
      return fail(e);
    }
  });

  server.registerTool("list_posts", {
    title: "List posts",
    description: "List scheduled and published posts with each platform's state and link. Defaults to the last 7 days through the next 30.",
    inputSchema: {
      from: z.iso.datetime({ offset: true }).optional(),
      to: z.iso.datetime({ offset: true }).optional(),
    },
    annotations: { readOnlyHint: true },
  }, async ({ from, to }) => {
    try {
      const day = 86_400_000;
      return json(await listPosts(new Date(from ?? Date.now() - 7 * day), new Date(to ?? Date.now() + 30 * day)));
    } catch (e) {
      return fail(e);
    }
  });

  server.registerTool("get_metrics", {
    title: "Get metrics",
    description: "Views, reach, likes, comments, shares and saves for a published post on every platform it went to. Instagram includes average watch time in ms. Instagram Story insights only exist for 24 hours; Facebook Stories have none.",
    inputSchema: { id: z.string().uuid().describe("Post id from schedule_post or list_posts") },
    annotations: { readOnlyHint: true },
  }, async ({ id }) => {
    try {
      const post = await getPost(id);
      if (!post) throw new Error(`No post ${id}`);
      const out: Record<string, unknown> = {};
      for (const [p, s] of Object.entries(post.platforms)) {
        if (s.state !== "published" || !s.media_id) {
          out[p] = { state: s.state };
          continue;
        }
        const read =
          p === "instagram" ? instagram.metrics
          : p === "instagram_story" ? instagram.storyMetrics
          : p === "facebook_reel" ? facebook.metrics
          : p === "threads" ? threads.metrics
          : p === "youtube" ? youtube.metrics
          : null; // facebook_story: Facebook has no Page Story insights API
        out[p] = read ? await read(s.media_id).catch((e: Error) => ({ error: e.message })) : { state: s.state, note: "no metrics API" };
      }
      return json({ id, publish_at: post.publish_at, metrics: out });
    } catch (e) {
      return fail(e);
    }
  });

  server.registerTool("cancel_post", {
    title: "Cancel post",
    description: "Cancel a post on every platform that has not published yet. Already-published platforms are left alone.",
    inputSchema: { id: z.string().uuid() },
    annotations: { destructiveHint: true },
  }, async ({ id }) => {
    try {
      return json(await cancelPost(id));
    } catch (e) {
      return fail(e);
    }
  });

  return server;
}
