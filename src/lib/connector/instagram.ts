import { GRAPH_VERSION, need } from "./env";
import { graph, type ContainerStatus } from "./graph";
import { getToken } from "./store";

// "Instagram API with Instagram Login": no Facebook Page needed.
const BASE = `https://graph.instagram.com/${GRAPH_VERSION}`;
const token = () => getToken("instagram", "INSTAGRAM_ACCESS_TOKEN");
const userId = () => need("INSTAGRAM_USER_ID");

/** Step 1: create a Reel container. Instagram fetches video_url itself, so it must be public. */
export async function createReel(videoUrl: string, caption: string) {
  const r = await graph<{ id: string }>(BASE, `${userId()}/media`, await token(), {
    media_type: "REELS",
    video_url: videoUrl,
    caption,
    share_to_feed: "true",
  }, "POST");
  return r.id;
}

export async function containerStatus(containerId: string) {
  const r = await graph<{ status_code: ContainerStatus; status?: string }>(BASE, containerId, await token(), {
    fields: "status_code,status",
  });
  return { status: r.status_code, error: r.status };
}

/** Step 2: publish a FINISHED container. Returns the media id and its public link. */
export async function publish(containerId: string) {
  const t = await token();
  const { id } = await graph<{ id: string }>(BASE, `${userId()}/media_publish`, t, { creation_id: containerId }, "POST");
  // Already live at this point, so a failed link lookup must not mark the post failed.
  const { permalink } = await graph<{ permalink?: string }>(BASE, id, t, { fields: "permalink" }).catch(() => ({ permalink: undefined }));
  return { media_id: id, url: permalink };
}

export async function metrics(mediaId: string) {
  const r = await graph<{ data: { name: string; values: { value: number }[] }[] }>(BASE, `${mediaId}/insights`, await token(), {
    metric: "views,reach,likes,comments,shares,saved,total_interactions,ig_reels_avg_watch_time",
  });
  return Object.fromEntries(r.data.map((m) => [m.name, m.values[0]?.value ?? null]));
}

/** Long-lived tokens last 60 days; refreshing returns a new one valid for another 60. */
export async function refreshToken() {
  const r = await graph<{ access_token: string }>("https://graph.instagram.com", "refresh_access_token", await token(), {
    grant_type: "ig_refresh_token",
  });
  return r.access_token;
}
