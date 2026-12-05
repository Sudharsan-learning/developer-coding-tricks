import { hasBearer } from "@/lib/connector/auth";
import * as instagram from "@/lib/connector/instagram";
import { setToken } from "@/lib/connector/store";
import * as threads from "@/lib/connector/threads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Daily Vercel cron: Meta long-lived tokens expire after 60 days unless refreshed. */
export async function GET(req: Request) {
  if (!hasBearer(req, process.env.CRON_SECRET)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const result: Record<string, string> = {};
  for (const [name, api] of [["instagram", instagram], ["threads", threads]] as const) {
    try {
      const fresh = await api.refreshToken();
      if (fresh) await setToken(name, fresh);
      result[name] = fresh ? "refreshed" : "no refresh needed";
    } catch (e) {
      result[name] = e instanceof Error ? e.message : String(e);
    }
  }
  return Response.json(result);
}
