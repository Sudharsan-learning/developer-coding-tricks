import { need } from "./env";

async function accessToken() {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: need("YOUTUBE_CLIENT_ID"),
      client_secret: need("YOUTUBE_CLIENT_SECRET"),
      refresh_token: need("YOUTUBE_REFRESH_TOKEN"),
    }),
  });
  const json = (await res.json()) as { access_token?: string; error_description?: string; error?: string };
  if (!json.access_token) throw new Error(`YouTube token: ${json.error_description ?? json.error ?? res.status}`);
  return json.access_token;
}

/**
 * Uploads a Short with a resumable upload. Uploads have their own quota: 100 a day by default.
 * Google's upload guide (Dec 2026) says unverified projects can upload public videos;
 * the returned privacy shows what YouTube actually applied.
 */
export async function uploadShort(videoUrl: string, title: string, description: string) {
  const video = await fetch(videoUrl);
  if (!video.ok) throw new Error(`Could not fetch video: HTTP ${video.status}`);
  const bytes = await video.arrayBuffer();
  const token = await accessToken();

  const init = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": "video/mp4",
      "X-Upload-Content-Length": String(bytes.byteLength),
    },
    body: JSON.stringify({
      snippet: { title, description, categoryId: "28" }, // 28 = Science & Technology
      status: { privacyStatus: "public", selfDeclaredMadeForKids: false },
    }),
  });
  const location = init.headers.get("location");
  if (!init.ok || !location) throw new Error(`YouTube upload init: HTTP ${init.status} ${await init.text()}`);

  const up = await fetch(location, { method: "PUT", headers: { "Content-Type": "video/mp4" }, body: bytes });
  const json = (await up.json()) as { id?: string; status?: { privacyStatus?: string }; error?: { message?: string } };
  if (!up.ok || !json.id) throw new Error(`YouTube upload: ${json.error?.message ?? `HTTP ${up.status}`}`);
  return { media_id: json.id, url: `https://youtube.com/shorts/${json.id}`, privacy: json.status?.privacyStatus };
}

/** Sets the custom thumbnail. Needs a verified channel (phone verification); the caller treats a failure as a note. */
export async function setThumbnail(videoId: string, imageUrl: string) {
  const img = await fetch(imageUrl);
  if (!img.ok) throw new Error(`Could not fetch thumbnail: HTTP ${img.status}`);
  const res = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": img.headers.get("content-type") ?? "image/jpeg" },
    body: await img.arrayBuffer(),
  });
  if (!res.ok) throw new Error(`YouTube thumbnail: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
}

export async function metrics(videoId: string) {
  const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(videoId)}`, {
    headers: { Authorization: `Bearer ${await accessToken()}` },
  });
  const json = (await res.json()) as { items?: { statistics: Record<string, string> }[] };
  const s = json.items?.[0]?.statistics;
  if (!s) throw new Error(`YouTube video ${videoId} not found`);
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, Number(v)]));
}
