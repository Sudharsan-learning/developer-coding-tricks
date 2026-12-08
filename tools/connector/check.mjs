// Checks every connector key in .env with read-only calls. Posts nothing and never prints a secret.
// Usage: npm run connector:check   (add -- --live to also test the deployed site's env vars)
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
  const t = env.INSTAGRAM_ACCESS_TOKEN;
  let id, username, note;
  if (t.startsWith("IG")) {
    // Instagram Login (older apps): the token is the Instagram account's own.
    const r = await getJson(`https://graph.instagram.com/${ver}/me?${new URLSearchParams({ fields: "user_id,username", access_token: t })}`);
    if (!r.ok) return bad("Instagram", metaError(r.body));
    ({ user_id: id, username } = r.body);
    note = "Instagram Login";
  } else {
    // Unified Login (new apps): the token belongs to a system user with the account assigned to it.
    const fb = `https://graph.facebook.com/${ver}`;
    const r = await getJson(`${fb}/me/assigned_instagram_accounts?${new URLSearchParams({ fields: "id,username", access_token: t })}`);
    if (!r.ok) return bad("Instagram", metaError(r.body));
    const acct = r.body.data?.find((a) => a.id === env.INSTAGRAM_USER_ID) ?? r.body.data?.[0];
    if (!acct) return bad("Instagram", "the token works, but no Instagram account is assigned to it");
    ({ id, username } = acct);
    const p = await getJson(`${fb}/me/permissions?${new URLSearchParams({ access_token: t })}`);
    const granted = new Set((p.body.data ?? []).filter((x) => x.status === "granted").map((x) => x.permission));
    if (!granted.has("instagram_content_publish")) return bad("Instagram", `@${username} found, but the token lacks instagram_content_publish`);
    note = granted.has("instagram_manage_insights") ? "Unified Login" : "Unified Login; add instagram_manage_insights for get_metrics";
  }
  const idNote = !env.INSTAGRAM_USER_ID ? ` → set INSTAGRAM_USER_ID=${id}` : env.INSTAGRAM_USER_ID === String(id) ? "" : ` → INSTAGRAM_USER_ID should be ${id}`;
  ok("Instagram", `@${username} (${note}), id ${id}${idNote}`);
});

await check("Facebook Page", ["FACEBOOK_PAGE_ACCESS_TOKEN"], async () => {
  const fb = `https://graph.facebook.com/${ver}`;
  const t = env.FACEBOOK_PAGE_ACCESS_TOKEN;
  const r = await getJson(`${fb}/me?${new URLSearchParams({ fields: "id,name", access_token: t })}`);
  if (!r.ok) return bad("Facebook Page", metaError(r.body));
  const { id, name } = r.body;
  // A Page token's /me is the Page. A user token's /me is a person, and posting needs the Page's own token.
  const d = await getJson(`${fb}/debug_token?${new URLSearchParams({ input_token: t, access_token: t })}`);
  const info = d.body.data ?? {};
  if (info.type && info.type !== "PAGE") return bad("Facebook Page", `this is a ${info.type} token for ${name}; use the Page access token from /me/accounts`);
  const scopes = new Set(info.scopes ?? []);
  const missing = ["pages_show_list", "pages_read_engagement", "pages_manage_posts"].filter((s) => info.scopes && !scopes.has(s));
  const expires = info.expires_at === 0 ? "never expires" : info.expires_at ? `expires ${new Date(info.expires_at * 1000).toISOString().slice(0, 10)}` : "expiry unknown";
  const idNote = !env.FACEBOOK_PAGE_ID ? ` → set FACEBOOK_PAGE_ID=${id}` : env.FACEBOOK_PAGE_ID === String(id) ? "" : ` → FACEBOOK_PAGE_ID should be ${id}`;
  if (missing.length) return bad("Facebook Page", `"${name}" found, but the token lacks ${missing.join(", ")}`);
  ok("Facebook Page", `"${name}", id ${id}, ${expires}${idNote}`);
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

// --live: read-only calls to the deployed site, to confirm the Vercel env vars and the deployed code.
if (process.argv.includes("--live")) {
  const site = (env.CONNECTOR_BASE_URL || "").replace(/\/$/, "");
  const PROTOCOL = "2025-06-18";
  const redeploy = "set it in Vercel to the same value as .env, then redeploy";
  const rpc = async (method, params = {}) => {
    const res = await fetch(`${site}/api/mcp`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.MCP_TOKEN}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "mcp-protocol-version": PROTOCOL,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };

  await check("Live MCP", ["CONNECTOR_BASE_URL", "MCP_TOKEN"], async () => {
    const init = await rpc("initialize", { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "connector-check", version: "1.0.0" } });
    if (init.status === 401) return bad("Live MCP", `401: MCP_TOKEN doesn't match; ${redeploy}`);
    if (init.status !== 200) return bad("Live MCP", `HTTP ${init.status}`);
    const names = (await rpc("tools/list")).body.result?.tools?.map((t) => t.name) ?? [];
    const list = (await rpc("tools/call", { name: "list_posts", arguments: {} })).body;
    const err = list.error?.message ?? (list.result?.isError ? list.result.content?.[0]?.text : undefined);
    if (err) return bad("Live MCP", `MCP_TOKEN works, but list_posts failed (Redis env vars?): ${err}`);
    ok("Live MCP", `MCP_TOKEN works; tools: ${names.join(", ")}; list_posts reads Redis`);
  });

  await check("Live cron", ["CONNECTOR_BASE_URL", "CRON_SECRET"], async () => {
    const r = await getJson(`${site}/api/connector/refresh`, { headers: { Authorization: `Bearer ${env.CRON_SECRET}` } });
    if (r.status === 401) return bad("Live cron", `401: CRON_SECRET doesn't match; ${redeploy}`);
    if (!r.ok) return bad("Live cron", `HTTP ${r.status}`);
    const ig = String(r.body.instagram);
    ["no refresh needed", "refreshed"].includes(ig)
      ? ok("Live cron", `CRON_SECRET works; Instagram token found: ${ig}`)
      : bad("Live cron", `CRON_SECRET works, but Instagram: ${ig.slice(0, 160)}`);
  });

  await check("Live QStash callback", ["CONNECTOR_BASE_URL"], async () => {
    const res = await fetch(`${site}/api/connector/publish`, { method: "POST", body: "{}" });
    res.status === 401
      ? ok("Live QStash callback", "rejects unsigned calls, so the QStash signing keys are set")
      : bad("Live QStash callback", `HTTP ${res.status}, expected 401. A 500 usually means a QSTASH_ key or CONNECTOR_BASE_URL is missing in Vercel`);
  });
}
