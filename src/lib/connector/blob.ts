import { put } from "@vercel/blob";
import { need } from "./env";

/** Copies a video from any public URL into Vercel Blob and returns its public URL. */
export async function rehostVideo(sourceUrl: string, name: string) {
  const src = new URL(sourceUrl);
  if (src.protocol !== "https:") throw new Error("source_url must be https");
  const res = await fetch(src);
  if (!res.ok || !res.body) throw new Error(`Could not fetch ${src.host}: HTTP ${res.status}`);
  const blob = await put(`videos/${name}.mp4`, res.body, {
    access: "public",
    contentType: "video/mp4",
    addRandomSuffix: true,
    multipart: true,
    token: need("BLOB_READ_WRITE_TOKEN"),
  });
  return blob.url;
}
