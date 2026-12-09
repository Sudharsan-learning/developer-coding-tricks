import { GRAPH_VERSION, need } from "./env";
import { graph, type ContainerStatus } from "./graph";
import { getToken } from "./store";

// Two Meta setups, told apart by the token. Neither needs a Facebook Page, and the Reels requests are the same.
// - "Instagram API with Unified Login" (new apps): system-user token (EAA…) on graph.facebook.com.
// - "Instagram API with Instagram Login" (older apps only): Instagram User token (IG…) on graph.instagram.com.
const token = () => getToken("instagram", "INSTAGRAM_ACCESS_TOKEN");
const userId = () => need("INSTAGRAM_USER_ID");
const isInstagramLogin = (t: string) => t.startsWith("IG");
const base = (t: string) => `https://${isInstagramLogin(t) ? "graph.instagram.com" : "graph.facebook.com"}/${GRAPH_VERSION}`;

/** Step 1: create a Reel container. Instagram fetches video_url itself, so it must be public. */
export async function createReel(videoUrl: string, caption: string, coverUrl?: string) {
  const t = await token();
  const r = await graph<{ id: string }>(base(t), `${userId()}/media`, t, {
    media_type: "REELS",
    video_url: videoUrl,
    caption,
    share_to_feed: "true",
    ...(coverUrl ? { cover_url: coverUrl } : {}), // the Reel cover; also shown on the profile grid
  }, "POST");
  return r.id;
}

/** Step 1 for a Story: same container flow as a Reel, but Stories take no caption or cover. Videos up to 60 s. */
export async function createStory(videoUrl: string) {
  const t = await token();
  const r = await graph<{ id: string }>(base(t), `${userId()}/media`, t, { media_type: "STORIES", video_url: videoUrl }, "POST");
  return r.id;
}

export async function containerStatus(containerId: string) {
  const t = await token();
  const r = await graph<{ status_code: ContainerStatus; status?: string }>(base(t), containerId, t, {
    fields: "status_code,status",
  });
  return { status: r.status_code, error: r.status };
}

/** Step 2: publish a FINISHED container. Returns the media id and its public link. */
export async function publish(containerId: string) {
  const t = await token();
  const { id } = await graph<{ id: string }>(base(t), `${userId()}/media_publish`, t, { creation_id: containerId }, "POST");
  // Already live at this point, so a failed link lookup must not mark the post failed.
  const { permalink } = await graph<{ permalink?: string }>(base(t), id, t, { fields: "permalink" }).catch(() => ({ permalink: undefined }));
  return { media_id: id, url: permalink };
}

/**
 * Insights need instagram_manage_insights. The Facebook Page token (Facebook Login, Page linked to this account) has it,
 * so it is used when set; otherwise the Instagram token, which needs instagram_manage_insights or
 * instagram_business_manage_insights itself.
 */
async function insightsAuth() {
  const page = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
  if (page) return { t: page, b: `https://graph.facebook.com/${GRAPH_VERSION}` };
  const t = await token();
  return { t, b: base(t) };
}

export async function metrics(mediaId: string) {
  const { t, b } = await insightsAuth();
  const r = await graph<{ data: { name: string; values: { value: number }[] }[] }>(b, `${mediaId}/insights`, t, {
    metric: "views,reach,likes,comments,shares,saved,total_interactions,ig_reels_avg_watch_time",
  });
  return Object.fromEntries(r.data.map((m) => [m.name, m.values[0]?.value ?? null]));
}

/** Story insights are only kept while the Story is live (24 hours). */
export async function storyMetrics(mediaId: string) {
  const { t, b } = await insightsAuth();
  const r = await graph<{ data: { name: string; values: { value: number }[] }[] }>(b, `${mediaId}/insights`, t, {
    metric: "views,reach,replies,shares,total_interactions",
  });
  return Object.fromEntries(r.data.map((m) => [m.name, m.values[0]?.value ?? null]));
}

/**
 * Instagram Login tokens last 60 days, and refreshing returns one valid for another 60.
 * A Unified Login token's expiry is set by the app's login configuration, so there is nothing to refresh: null.
 */
export async function refreshToken(): Promise<string | null> {
  const t = await token();
  if (!isInstagramLogin(t)) return null;
  const r = await graph<{ access_token: string }>("https://graph.instagram.com", "refresh_access_token", t, {
    grant_type: "ig_refresh_token",
  });
  return r.access_token;
}
