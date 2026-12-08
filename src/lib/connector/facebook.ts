import { GRAPH_VERSION, need } from "./env";
import { graph } from "./graph";

// Facebook Page Reels and Page Stories (Video API). Unlike Instagram, both need a Facebook Page and a Page access token
// from Facebook Login (pages_show_list, pages_read_engagement, pages_manage_posts). A Page token taken from a long-lived
// user token, or from a system user, does not expire, so there is nothing for the cron to refresh.
const BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;
const token = () => need("FACEBOOK_PAGE_ACCESS_TOKEN");
const pageId = () => need("FACEBOOK_PAGE_ID");

export type FacebookKind = "reel" | "story";
const edge = (kind: FacebookKind) => (kind === "reel" ? "video_reels" : "video_stories");

/**
 * Step 1: open an upload session and hand Facebook the public video URL (the `file_url` header).
 * Facebook downloads it itself, so the URL must be public and allow the facebookexternalhit user agent.
 */
export async function startUpload(kind: FacebookKind, videoUrl: string) {
  const t = token();
  const { video_id, upload_url } = await graph<{ video_id: string; upload_url?: string }>(BASE, `${pageId()}/${edge(kind)}`, t, { upload_phase: "start" }, "POST");
  const res = await fetch(upload_url ?? `https://rupload.facebook.com/video-upload/${GRAPH_VERSION}/${video_id}`, {
    method: "POST",
    headers: { Authorization: `OAuth ${t}`, file_url: videoUrl },
  });
  const json = (await res.json().catch(() => ({}))) as { success?: boolean; error?: { message?: string }; debug_info?: { message?: string } };
  if (!res.ok || !json.success) throw new Error(`Facebook ${kind} upload: ${json.error?.message ?? json.debug_info?.message ?? `HTTP ${res.status}`}`);
  return video_id;
}

type VideoStatus = {
  video_status?: string; // ready, processing, uploading, upload_complete, upload_failed, error, expired
  uploading_phase?: { status?: string; errors?: { message?: string }[] };
  processing_phase?: { status?: string; error?: { message?: string } };
};

/** "done" once Facebook has the whole file, so the post can be finished. */
export async function uploadStatus(videoId: string): Promise<{ status: "done" | "waiting" | "error"; error?: string }> {
  const { status: s = {} } = await graph<{ status?: VideoStatus }>(BASE, videoId, token(), { fields: "status" });
  const error = s.uploading_phase?.errors?.[0]?.message ?? s.processing_phase?.error?.message;
  if (["error", "expired", "upload_failed"].includes(s.video_status ?? "") || s.processing_phase?.status === "error") {
    return { status: "error", error: error ?? s.video_status };
  }
  return { status: s.uploading_phase?.status === "complete" ? "done" : "waiting" };
}

/** Step 2: publish. A Reel finishes processing after this and then appears on the Page. */
export async function finish(kind: FacebookKind, videoId: string, description: string) {
  const params: Record<string, string> = { video_id: videoId, upload_phase: "finish" };
  if (kind === "reel") Object.assign(params, { video_state: "PUBLISHED", description });
  const r = await graph<{ success?: boolean; post_id?: string }>(BASE, `${pageId()}/${edge(kind)}`, token(), params, "POST");
  if (r.success === false) throw new Error(`Facebook ${kind} publish returned success: false`);
  return {
    media_id: videoId,
    url: kind === "reel" ? `https://www.facebook.com/reel/${videoId}` : undefined,
    note: r.post_id ? `post ${r.post_id}` : undefined,
  };
}

/** Reel insights (plays, reach, average watch time, reactions). Page Stories have no insights API. */
export async function metrics(videoId: string) {
  const r = await graph<{ data: { name: string; values: { value: unknown }[] }[] }>(BASE, `${videoId}/video_insights`, token());
  return Object.fromEntries(r.data.map((m) => [m.name, m.values[0]?.value ?? null]));
}
