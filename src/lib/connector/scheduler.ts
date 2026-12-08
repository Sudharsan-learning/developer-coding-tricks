import { Client } from "@upstash/qstash";
import { randomUUID } from "node:crypto";
import { baseUrl, need } from "./env";
import * as facebook from "./facebook";
import * as instagram from "./instagram";
import * as threads from "./threads";
import * as youtube from "./youtube";
import { getPost, savePost, withLock, type Platform, type PlatformState, type ScheduledPost } from "./store";

export const PUBLISH_PATH = "/api/connector/publish";
const RETRY_SECONDS = 30; // how often to check a Meta container that is still processing
const MAX_ATTEMPTS = 20; // ~10 minutes of checks before giving up
const MAX_DELAY_SECONDS = 7 * 24 * 60 * 60; // QStash free plan: maxDelay is 7 days

let client: Client | null = null;
// QStash has EU and US regions, and a token only works with its own region's URL.
// Passed explicitly because an empty QSTASH_URL= line in .env would otherwise become the base URL.
const qstash = () =>
  (client ??= new Client({ token: need("QSTASH_TOKEN"), baseUrl: process.env.QSTASH_URL || "https://qstash.upstash.io" }));

// Vercel Hobby cron runs once a day (±1 h), so QStash delivers the exact-time call instead.
async function enqueue(id: string, when: { notBefore: number } | { delay: number }) {
  const r = await qstash().publishJSON({ url: baseUrl() + PUBLISH_PATH, body: { id }, retries: 3, ...when });
  return r.messageId;
}

export type NewPost = Pick<ScheduledPost, "video_url" | "cover_url" | "caption" | "publish_at" | "youtube_title" | "youtube_description"> & {
  platforms: Platform[];
};

export async function schedulePost(input: NewPost) {
  const at = Math.floor(Date.parse(input.publish_at) / 1000);
  const ahead = at - Date.now() / 1000;
  // Checked before saving, so a time QStash would refuse never leaves a post that looks scheduled but has no timer.
  if (ahead > MAX_DELAY_SECONDS) {
    const from = new Date((at - MAX_DELAY_SECONDS) * 1000).toISOString();
    throw new Error(`publish_at is more than 7 days ahead (the QStash limit). Schedule it after ${from}.`);
  }
  const post: ScheduledPost = {
    ...input,
    id: randomUUID(),
    platforms: Object.fromEntries(input.platforms.map((p) => [p, { state: "scheduled" } satisfies PlatformState])),
    attempts: 0,
    created_at: new Date().toISOString(),
  };
  await savePost(post); // saved before enqueueing, so an immediate delivery finds it
  try {
    post.message_id = await enqueue(post.id, ahead > 0 ? { notBefore: at } : { delay: 0 });
  } catch (e) {
    // No timer means it would never publish: record that instead of leaving it "scheduled".
    const error = `Not scheduled: ${e instanceof Error ? e.message : String(e)}`;
    for (const s of Object.values(post.platforms)) Object.assign(s, { state: "failed", error });
    await savePost(post);
    throw new Error(error);
  }
  await savePost(post);
  return post;
}

export async function cancelPost(id: string) {
  const post = await getPost(id);
  if (!post) throw new Error(`No post ${id}`);
  const pending = Object.values(post.platforms).filter((s) => s.state === "scheduled" || s.state === "processing");
  if (!pending.length) throw new Error("Nothing left to cancel: every platform is already published or failed.");
  if (post.message_id) await qstash().messages.cancel(post.message_id).catch(() => {}); // already delivered is fine
  for (const s of pending) s.state = "cancelled";
  await savePost(post);
  return post;
}

/** Advances one platform by one step. Meta platforms go container → processing → published. */
async function step(p: Platform, s: PlatformState, post: ScheduledPost): Promise<PlatformState> {
  if (p === "youtube") {
    const title = post.youtube_title ?? post.caption.split("\n")[0].slice(0, 100);
    const r = await youtube.uploadShort(post.video_url, title, post.youtube_description ?? post.caption);
    const notes = r.privacy === "public" ? [] : [`uploaded as ${r.privacy}`];
    // The video is already live, so a thumbnail failure is only a note.
    if (post.cover_url) await youtube.setThumbnail(r.media_id, post.cover_url).catch((e: Error) => notes.push(e.message));
    return { state: "published", media_id: r.media_id, url: r.url, note: notes.join("; ") || undefined };
  }
  if (p === "facebook_reel" || p === "facebook_story") {
    const kind = p === "facebook_reel" ? "reel" : "story";
    if (!s.container_id) return { state: "processing", container_id: await facebook.startUpload(kind, post.video_url) };
    const { status, error } = await facebook.uploadStatus(s.container_id);
    if (status === "waiting") return { ...s, state: "processing" };
    if (status === "error") return { ...s, state: "failed", error: `Facebook ${kind}: ${error ?? "upload failed"}` };
    return { ...s, state: "published", ...(await facebook.finish(kind, s.container_id, post.caption)) };
  }
  const api = p === "threads" ? threads : instagram;
  if (!s.container_id) {
    const id =
      p === "instagram" ? await instagram.createReel(post.video_url, post.caption, post.cover_url)
      : p === "instagram_story" ? await instagram.createStory(post.video_url)
      : await threads.createVideo(post.video_url, post.caption);
    return { state: "processing", container_id: id };
  }
  const { status, error } = await api.containerStatus(s.container_id);
  if (status === "FINISHED") return { ...s, state: "published", ...(await api.publish(s.container_id)) };
  if (status === "IN_PROGRESS") return { ...s, state: "processing" };
  return { ...s, state: "failed", error: `Container ${status}${error ? `: ${error}` : ""}` };
}

/**
 * Called by QStash. Safe to call twice: the lock and per-platform state make every step idempotent.
 * Returns null while another step holds the lock, so the caller can ask QStash to retry.
 */
export async function runStep(id: string) {
  return withLock(id, async () => {
    const post = await getPost(id);
    if (!post) return "missing" as const;
    for (const [p, s] of Object.entries(post.platforms) as [Platform, PlatformState][]) {
      if (s.state !== "scheduled" && s.state !== "processing") continue;
      try {
        post.platforms[p] = await step(p, s, post);
      } catch (e) {
        post.platforms[p] = { ...s, state: "failed", error: e instanceof Error ? e.message : String(e) };
      }
    }
    const waiting = Object.values(post.platforms).filter((s) => s.state === "processing");
    if (waiting.length && ++post.attempts > MAX_ATTEMPTS) {
      for (const s of waiting) Object.assign(s, { state: "failed", error: "Still processing after 10 minutes" });
    } else if (waiting.length) {
      post.message_id = await enqueue(id, { delay: RETRY_SECONDS });
    }
    await savePost(post);
    return post;
  });
}
