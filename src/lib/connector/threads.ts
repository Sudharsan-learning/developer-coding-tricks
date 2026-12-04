import { need } from "./env";
import { graph, type ContainerStatus } from "./graph";
import { getToken } from "./store";

// Threads uses its own token and user id from the same Meta app.
const BASE = "https://graph.threads.net/v1.0";
const token = () => getToken("threads", "THREADS_ACCESS_TOKEN");
const userId = () => need("THREADS_USER_ID");

export async function createVideo(videoUrl: string, text: string) {
  const r = await graph<{ id: string }>(BASE, `${userId()}/threads`, await token(), {
    media_type: "VIDEO",
    video_url: videoUrl,
    text,
  }, "POST");
  return r.id;
}

export async function containerStatus(containerId: string) {
  const r = await graph<{ status: ContainerStatus; error_message?: string }>(BASE, containerId, await token(), {
    fields: "status,error_message",
  });
  return { status: r.status, error: r.error_message };
}

export async function publish(containerId: string) {
  const t = await token();
  const { id } = await graph<{ id: string }>(BASE, `${userId()}/threads_publish`, t, { creation_id: containerId }, "POST");
  // Already live at this point, so a failed link lookup must not mark the post failed.
  const { permalink } = await graph<{ permalink?: string }>(BASE, id, t, { fields: "permalink" }).catch(() => ({ permalink: undefined }));
  return { media_id: id, url: permalink };
}

export async function metrics(mediaId: string) {
  const r = await graph<{ data: { name: string; values: { value: number }[] }[] }>(BASE, `${mediaId}/insights`, await token(), {
    metric: "views,likes,replies,reposts,quotes,shares",
  });
  return Object.fromEntries(r.data.map((m) => [m.name, m.values[0]?.value ?? null]));
}

export async function refreshToken() {
  const r = await graph<{ access_token: string }>("https://graph.threads.net", "refresh_access_token", await token(), {
    grant_type: "th_refresh_token",
  });
  return r.access_token;
}
