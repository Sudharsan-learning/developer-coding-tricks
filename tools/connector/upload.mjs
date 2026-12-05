// Uploads a local .mp4 (and the thumbnail.jpg next to it) to Vercel Blob and prints the URLs for schedule_post.
// Usage: npm run connector:upload -- <post_dir>/video.mp4 [slug]
import "./load-env.mjs";
import fs from "node:fs";
import path from "node:path";
import { put } from "@vercel/blob";

const [file, slugArg] = process.argv.slice(2);
if (!file || !fs.existsSync(file)) {
  console.error("Usage: npm run connector:upload -- <file.mp4> [slug]");
  process.exit(1);
}
if (!process.env.BLOB_READ_WRITE_TOKEN) {
  console.error("BLOB_READ_WRITE_TOKEN is not set in .env");
  process.exit(1);
}

const slug = (slugArg ?? path.basename(path.dirname(path.resolve(file))).replace(/^\d{4}-\d{2}-\d{2}_/, ""))
  .toLowerCase()
  .replace(/[^a-z0-9-]+/g, "-");
const mb = (fs.statSync(file).size / 1e6).toFixed(1);
console.error(`Uploading ${mb} MB as videos/${slug}.mp4 ...`);

const blob = await put(`videos/${slug}.mp4`, fs.createReadStream(file), {
  access: "public",
  contentType: "video/mp4",
  addRandomSuffix: true,
  multipart: true,
});
const thumb = path.join(path.dirname(path.resolve(file)), "thumbnail.jpg");
let cover_url;
if (fs.existsSync(thumb)) {
  console.error("Uploading thumbnail.jpg as the cover ...");
  cover_url = (await put(`covers/${slug}.jpg`, fs.createReadStream(thumb), { access: "public", contentType: "image/jpeg", addRandomSuffix: true })).url;
} else console.error("No thumbnail.jpg next to the video: the post will have no custom cover.");
console.log(JSON.stringify({ video_url: blob.url, cover_url }, null, 2));
