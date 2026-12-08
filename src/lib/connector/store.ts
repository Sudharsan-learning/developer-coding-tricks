import { Redis } from "@upstash/redis";
import { need } from "./env";

// "instagram" is the Reel (kept as the name so earlier posts still read); the rest are extra places for the same video.
export const PLATFORMS = ["instagram", "instagram_story", "facebook_reel", "facebook_story", "youtube", "threads"] as const;
export type Platform = (typeof PLATFORMS)[number];

export type PlatformState = {
  state: "scheduled" | "processing" | "published" | "failed" | "cancelled";
  container_id?: string; // Meta media container (or Facebook video id), kept between retries while it processes
  media_id?: string;
  url?: string;
  error?: string;
  note?: string; // e.g. YouTube forced the upload to private
};

export type ScheduledPost = {
  id: string;
  video_url: string;
  cover_url?: string; // Instagram Reel cover and YouTube thumbnail (the post's thumbnail.jpg)
  caption: string; // Instagram caption, Facebook Reel description and Threads text (Stories have none)
  youtube_title?: string;
  youtube_description?: string;
  publish_at: string; // ISO time
  platforms: Partial<Record<Platform, PlatformState>>;
  message_id?: string; // QStash message for the next publish step
  attempts: number;
  created_at: string;
};

let client: Redis | null = null;
export const redis = () =>
  (client ??= new Redis({ url: need("UPSTASH_REDIS_REST_URL"), token: need("UPSTASH_REDIS_REST_TOKEN") }));

const key = (id: string) => `connector:post:${id}`;
const INDEX = "connector:posts"; // sorted set, score = publish time in ms

export async function savePost(p: ScheduledPost) {
  await redis().set(key(p.id), p);
  await redis().zadd(INDEX, { score: Date.parse(p.publish_at), member: p.id });
}

export const getPost = (id: string) => redis().get<ScheduledPost>(key(id));

export async function listPosts(from: Date, to: Date) {
  const ids = await redis().zrange<string[]>(INDEX, from.getTime(), to.getTime(), { byScore: true });
  if (!ids.length) return [];
  const posts = await redis().mget<(ScheduledPost | null)[]>(...ids.map(key));
  return posts.filter((p): p is ScheduledPost => !!p);
}

/** One publish step at a time per post, so a QStash retry can never publish twice. */
export async function withLock<T>(id: string, fn: () => Promise<T>): Promise<T | null> {
  const lock = `connector:lock:${id}`;
  if (!(await redis().set(lock, 1, { nx: true, ex: 300 }))) return null;
  try {
    return await fn();
  } finally {
    await redis().del(lock);
  }
}

/** Long-lived Meta tokens are refreshed by cron and kept here; the env var is only the first seed. */
export async function getToken(name: "instagram" | "threads", envName: string) {
  return (await redis().get<string>(`connector:token:${name}`)) ?? need(envName);
}
export const setToken = (name: "instagram" | "threads", token: string) => redis().set(`connector:token:${name}`, token);
