import { Receiver } from "@upstash/qstash";
import { baseUrl, need } from "@/lib/connector/env";
import { PUBLISH_PATH, runStep } from "@/lib/connector/scheduler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // a YouTube upload downloads and re-sends the whole video

/** QStash calls this at the scheduled time and again every 30 s while a Meta container processes. */
export async function POST(req: Request) {
  const body = await req.text();
  const receiver = new Receiver({ currentSigningKey: need("QSTASH_CURRENT_SIGNING_KEY"), nextSigningKey: need("QSTASH_NEXT_SIGNING_KEY") });
  const valid = await receiver
    .verify({ signature: req.headers.get("upstash-signature") ?? "", body, url: baseUrl() + PUBLISH_PATH })
    .catch(() => false);
  if (!valid) return Response.json({ error: "bad signature" }, { status: 401 });

  const { id } = JSON.parse(body) as { id: string };
  const post = await runStep(id);
  // 503 makes QStash retry later when another step still holds this post's lock.
  if (post === null) return Response.json({ busy: true }, { status: 503 });
  return Response.json(post === "missing" ? { missing: id } : { id, platforms: post.platforms });
}
