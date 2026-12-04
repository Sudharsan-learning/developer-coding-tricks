// One-time: sign in with the YouTube channel's Google account and save YOUTUBE_REFRESH_TOKEN to .env.
// Usage: npm run connector:youtube-auth   (needs YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in .env)
import fs from "node:fs";
import http from "node:http";
import { randomBytes } from "node:crypto";

const { YOUTUBE_CLIENT_ID: id, YOUTUBE_CLIENT_SECRET: secret } = process.env;
if (!id || !secret) {
  console.error("Set YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in .env first (OAuth client type: Desktop app).");
  process.exit(1);
}

const PORT = 53682;
const redirect = `http://127.0.0.1:${PORT}`;
const state = randomBytes(16).toString("hex");
const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
auth.search = new URLSearchParams({
  client_id: id,
  redirect_uri: redirect,
  response_type: "code",
  scope: "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly",
  access_type: "offline",
  prompt: "consent", // always return a refresh token
  state,
}).toString();

const server = http.createServer(async (req, res) => {
  const q = new URL(req.url ?? "/", redirect).searchParams;
  if (q.get("state") !== state || !q.get("code")) {
    res.end("Sign-in failed or was cancelled. Close this tab and run the command again.");
    return;
  }
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ code: q.get("code"), client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: "authorization_code" }),
  });
  const json = await r.json();
  if (!json.refresh_token) {
    res.end("Google returned no refresh token. Check the terminal.");
    console.error(json);
  } else {
    const env = fs.existsSync(".env") ? fs.readFileSync(".env", "utf8") : "";
    const line = `YOUTUBE_REFRESH_TOKEN=${json.refresh_token}`;
    fs.writeFileSync(".env", /^YOUTUBE_REFRESH_TOKEN=.*$/m.test(env) ? env.replace(/^YOUTUBE_REFRESH_TOKEN=.*$/m, line) : `${env.trimEnd()}\n${line}\n`);
    res.end("Done. YOUTUBE_REFRESH_TOKEN is saved in .env. You can close this tab.");
    console.log("Saved YOUTUBE_REFRESH_TOKEN to .env. Add the same value to the Vercel env vars.");
  }
  server.close();
});

server.listen(PORT, "127.0.0.1", () => console.log(`Open this link and sign in with the channel's Google account:\n\n${auth}\n`));
