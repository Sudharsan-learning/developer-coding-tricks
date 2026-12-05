// Checks every connector key in .env with read-only calls. Posts nothing and never prints a secret.
// Usage: npm run connector:check
import "./load-env.mjs";

const env = process.env;
const ok = (name, detail) => console.log(`✓ ${name}${detail ? `: ${detail}` : ""}`);
const bad = (name, detail) => console.log(`✗ ${name}: ${detail}`);
const skip = (name, keys) => console.log(`- ${name}: skipped, ${keys} not set`);

async function getJson(url, init) {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, body };
}
const metaError = (b) => b?.error?.message ?? b?.error_description ?? JSON.stringify(b).slice(0, 160);

async function check(name, keys, fn) {
  const missing = keys.filter((k) => !env[k]);
  if (missing.length) return skip(name, missing.join(", "));
  try {
    await fn();
  } catch (e) {
    bad(name, e instanceof Error ? e.message : String(e));
  }
}

await check("Secrets", ["MCP_TOKEN", "CRON_SECRET", "CONNECTOR_BASE_URL"], async () => {
  const short = ["MCP_TOKEN", "CRON_SECRET"].filter((k) => env[k].length < 32);
  if (short.length) return bad("Secrets", `${short.join(", ")} shorter than 32 characters`);
  if (!env.CONNECTOR_BASE_URL.startsWith("https://")) return bad("Secrets", "CONNECTOR_BASE_URL must start with https://");
  ok("Secrets", `MCP_TOKEN and CRON_SECRET set, base URL ${env.CONNECTOR_BASE_URL}`);
});

await check("Upstash Redis", ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"], async () => {
  const r = await getJson(`${env.UPSTASH_REDIS_REST_URL.replace(/\/$/, "")}/ping`, {
    headers: { Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}` },
  });
  r.body?.result === "PONG" ? ok("Upstash Redis", "PONG") : bad("Upstash Redis", `HTTP ${r.status} ${r.body?.error ?? ""}`);
});

await check("Upstash QStash", ["QSTASH_TOKEN", "QSTASH_CURRENT_SIGNING_KEY", "QSTASH_NEXT_SIGNING_KEY"], async () => {
  const base = (env.QSTASH_URL || "https://qstash.upstash.io").replace(/\/$/, "");
  const r = await getJson(`${base}/v2/schedules`, { headers: { Authorization: `Bearer ${env.QSTASH_TOKEN}` } });
  if (!r.ok) return bad("Upstash QStash", `HTTP ${r.status} from ${base}${r.status === 401 ? " (token wrong, or QSTASH_URL is the other region)" : ""}`);
  const keysLookRight = [env.QSTASH_CURRENT_SIGNING_KEY, env.QSTASH_NEXT_SIGNING_KEY].every((k) => k.startsWith("sig_"));
  keysLookRight ? ok("Upstash QStash", `token works with ${base}`) : bad("Upstash QStash", "token works, but the signing keys should start with sig_");
});

await check("Vercel Blob", ["BLOB_READ_WRITE_TOKEN"], async () => {
  const { list } = await import("@vercel/blob");
  await list({ limit: 1, token: env.BLOB_READ_WRITE_TOKEN });
  ok("Vercel Blob", "token can list the store");
});

const ver = env.META_GRAPH_VERSION || "v27.0";
await check("Instagram", ["INSTAGRAM_ACCESS_TOKEN"], async () => {
  if (env.INSTAGRAM_ACCESS_TOKEN.startsWith("EAA"))
    return bad("Instagram", "this is a Facebook token (starts EAA). Use the one from API setup with Instagram login → Generate token (starts IGAA)");
  const q =new URLSearchParams({ fields: "user_id,username,account_type", access_token: env.INSTAGRAM_ACCESS_TOKEN });
  const r = await getJson(`https://graph.instagram.com/${ver}/me?${q}`);
  if (!r.ok) return bad("Instagram", metaError(r.body));
  const { user_id, username, account_type } = r.body;
  const idNote = !env.INSTAGRAM_USER_ID ? ` → set INSTAGRAM_USER_ID=${user_id}` : env.INSTAGRAM_USER_ID === String(user_id) ? "" : ` → INSTAGRAM_USER_ID should be ${user_id}`;
  ok("Instagram", `@${username} (${account_type ?? "type unknown"}), user_id ${user_id}${idNote}`);
});

await check("Threads", ["THREADS_ACCESS_TOKEN"], async () => {
  const q = new URLSearchParams({ fields: "id,username", access_token: env.THREADS_ACCESS_TOKEN });
  const r = await getJson(`https://graph.threads.net/v1.0/me?${q}`);
  if (!r.ok) return bad("Threads", metaError(r.body));
  const idNote = !env.THREADS_USER_ID ? ` → set THREADS_USER_ID=${r.body.id}` : env.THREADS_USER_ID === String(r.body.id) ? "" : ` → THREADS_USER_ID should be ${r.body.id}`;
  ok("Threads", `@${r.body.username}, id ${r.body.id}${idNote}`);
});

await check("YouTube client", ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET"], async () => {
  // A dummy code: Google answers invalid_grant when the ID and secret match, invalid_client when they don't.
  const r = await getJson("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: "dummy",
      redirect_uri: "http://127.0.0.1:53682",
      client_id: env.YOUTUBE_CLIENT_ID,
      client_secret: env.YOUTUBE_CLIENT_SECRET,
    }),
  });
  r.body.error === "invalid_grant"
    ? ok("YouTube client", "client ID and secret match")
    : bad("YouTube client", [r.body.error ?? `HTTP ${r.status}`, r.body.error_description].filter(Boolean).join(": "));
});

await check("YouTube", ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN"], async () => {
  const t = await getJson("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: env.YOUTUBE_CLIENT_ID,
      client_secret: env.YOUTUBE_CLIENT_SECRET,
      refresh_token: env.YOUTUBE_REFRESH_TOKEN,
    }),
  });
  if (!t.body.access_token) return bad("YouTube", `token refresh failed: ${metaError(t.body)}`);
  const c = await getJson("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", {
    headers: { Authorization: `Bearer ${t.body.access_token}` },
  });
  const ch = c.body.items?.[0];
  ch ? ok("YouTube", `channel "${ch.snippet.title}" (${ch.id}), scopes: ${t.body.scope ?? "?"}`) : bad("YouTube", `signed in, but no channel found: ${metaError(c.body)}`);
});
