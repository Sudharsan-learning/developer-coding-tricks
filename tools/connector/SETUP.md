# Connector setup: getting every value in `.env.example`

Checked against the official docs on 4–5 Dec 2026. Dashboards change labels often, so if a button has moved, look for the nearest match.

Start with `cp .env.example .env` (works in PowerShell and Git Bash). Put each value in `.env` as you get it. Never paste keys into a chat. Every section takes 5–15 minutes.

| Key | Where it comes from | Step |
|---|---|---|
| `CONNECTOR_BASE_URL` | Already filled: the live site | — |
| `MCP_TOKEN`, `CRON_SECRET` | You generate them | 1 |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Upstash Redis | 2 |
| `QSTASH_URL`, `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY` | Upstash QStash | 3 |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob | 4 |
| `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_USER_ID` | Meta app, Instagram | 5 |
| `FACEBOOK_PAGE_ID`, `FACEBOOK_PAGE_ACCESS_TOKEN` | Meta app, Facebook Page | 5b |
| `THREADS_ACCESS_TOKEN`, `THREADS_USER_ID` | Meta app, Threads | 6 |
| `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN` | Google Cloud | 7 |
| `META_GRAPH_VERSION` | Leave empty (defaults to v27.0) | — |

## 1. Generate MCP_TOKEN and CRON_SECRET

Run this twice and use one output for each:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

## 2. Upstash Redis (post records and refreshed tokens)

1. Sign in at https://console.upstash.com (GitHub or Google login is fine).
2. **Redis → Create database**. Name it `dct-connector`, pick region **US-East-1** (closest to Vercel's default function region, Washington D.C.), free plan.
3. On the database page, open the **REST API** section and copy the **Endpoint** URL into `UPSTASH_REDIS_REST_URL` and the **Token** (not the read-only one) into `UPSTASH_REDIS_REST_TOKEN`.

Create it here, not through Vercel's Storage marketplace: that route can name the variables differently, and the connector expects the `UPSTASH_` names. The free plan (500K commands a month) is far more than this needs. Adding a payment method moves every free Upstash resource to a paid plan.

## 3. Upstash QStash (calls the site at the exact post time)

1. Same console → **QStash**.
2. Copy `QSTASH_URL`, `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY` and `QSTASH_NEXT_SIGNING_KEY` from its quickstart / environment section.

Copy `QSTASH_URL` too: QStash has EU and US regions, each with its own URL and token, and a token fails against the other region's URL.

## 4. Vercel Blob (public video URLs)

In the Vercel account that owns `developer-coding-tricks` (not the `sudharsanarbaan` one the CLI uses):

1. Project → **Storage → Create Storage → Blob → Continue**.
2. Access: **Public**. Instagram and Threads download the video from its URL, and this can't be changed later.
3. Name it `dct-videos`, tick **Add a read-write token env var to this connection**, then **Create**. That adds `BLOB_READ_WRITE_TOKEN` to the project for Production and Preview.
4. For `.env`, copy the token itself: a long string starting with `vercel_blob_rw_`, not the store name. It's on the store's **.env.local** tab (**Show secret**) and under Project → **Settings → Environment Variables → BLOB_READ_WRITE_TOKEN**. If it's hidden, run `vercel env pull` with the Vercel CLI signed in to that account.

## 5. Meta app: Instagram

Needs: @developer_coding_tricks is a **public professional account** (Creator or Business), and you can log in at https://developers.facebook.com as a Meta developer.

New Meta apps get the **Instagram API with Unified login**. Meta's migration guide says new apps can't set up the older "Instagram login" version. Unified login needs no Facebook Page.

1. **My Apps → Create app**. Name `DCT Connector`, your email. Use case: **Other** → app type **Business**. The app must belong to a business portfolio, or the Unified login page doesn't appear.
2. In the app dashboard, open **Instagram → API setup with Unified login**. If it isn't in the left menu, it's under **Use cases → Manage messaging & content on Instagram → Customize**.
3. **1. Configure your app**: keep the **Instagram API (unified login)** configuration, or create one. Under **Edit permissions**, check it has `instagram_basic` and `instagram_content_publish`, plus `instagram_manage_insights` for `get_metrics`. Open **Preview** to see when its token expires, and pick no expiry if you're offered the choice. Register `https://developer-coding-tricks.vercel.app/` as the redirect URL and **Save**.
4. **Generate access tokens**, further down the same page: **Add account** invites the Instagram account as an **Instagram Tester**. Accept it on Instagram on the web under **Settings → Website permissions → Apps and websites → Tester invites**, then click **Generate token**.
5. Copy the token into `INSTAGRAM_ACCESS_TOKEN` straight away, because it's shown only once. It starts with `EAA`. Don't use the app secret.
6. `INSTAGRAM_USER_ID`: run `npm run connector:check`, and it prints the ID.
7. In **App settings → Basic**, set the Privacy Policy URL to https://developer-coding-tricks.vercel.app/privacy.

Keep the app in Development mode. Standard Access covers posting to your own account, so no App Review is needed. Limits: 100 API posts per 24 hours; Reels must be 3 s–15 min, at most 300 MB, MP4 with H.264 video and AAC audio, ideally 9:16.

Apps created before the change may still show **API setup with Instagram login**. Its tokens start with `IGAA` and last 60 days. The connector accepts them too, and its daily cron renews them.

Instagram Stories (`instagram_story`) use the same token and permissions as Reels; nothing else to set up. Story videos must be 60 s or shorter.

## 5b. Meta app: Facebook Page (Reels and Stories)

Only needed for `facebook_reel` and `facebook_story`. Unlike Instagram, these need a Facebook **Page**.

1. Have a Facebook Page for the channel, in the same business portfolio as the Instagram account, with you as admin (full control, or at least "Create content"). In Meta Business Suite → **Settings → Accounts → Pages** you can create one or add an existing one; linking it to @developer_coding_tricks under **Instagram accounts** is recommended.
2. In the `DCT Connector` app: **Use cases → Add use case → Manage everything on your Page** (Pages API, Facebook Login for Business). Add the permissions `pages_show_list`, `pages_read_engagement` and `pages_manage_posts`. Add `read_insights` too if you want Facebook Reel numbers in `get_metrics`.
3. Get a Page token that never expires. Either:
   - **System user (simplest if the Instagram token came from one):** Business Settings → **Users → System users** → your system user → **Assign assets** → the Page, with **Create content**. Then **Generate new token** for `DCT Connector` with the permissions above and no expiry. Call `https://graph.facebook.com/v27.0/me/accounts?access_token=THAT_TOKEN` and copy the Page's `access_token`.
   - **Your own login:** in [Graph API Explorer](https://developers.facebook.com/tools/explorer/) pick the app, **Get User Access Token** with the permissions above, swap it for a long-lived one (`/oauth/access_token?grant_type=fb_exchange_token&client_id=APP_ID&client_secret=APP_SECRET&fb_exchange_token=SHORT_TOKEN`), then call `/me/accounts` with the long-lived token. A Page token taken from a long-lived user token never expires.
4. Put the Page's `access_token` into `FACEBOOK_PAGE_ACCESS_TOKEN` and its `id` into `FACEBOOK_PAGE_ID`. `npm run connector:check` confirms it is a Page token, lists missing permissions and prints the expiry.

Keep the app in Development mode: as an app admin posting to your own Page, no App Review is needed. Limits: 30 API Reels per Page per 24 hours; videos 3–90 s (Stories at most 60 s), 9:16, at least 540×960. Facebook downloads the video from its Blob URL, so the store must stay Public.

## 6. Meta app: Threads

1. In the same app, try **Use cases → Add use case → Access the Threads API**. If it isn't offered, create a second app with that use case. The connector only needs the two Threads values, so either works.
2. Permissions: `threads_basic`, `threads_content_publish`, `threads_manage_insights`.
3. **App roles → Roles → Add People → Threads Tester**, add your Threads account. Accept the invite at https://www.threads.com/settings/account → **Website permissions**.
4. In the Threads use case settings, add `https://developer-coding-tricks.vercel.app/` as a redirect callback URL. Note the **Threads App ID** and **Threads App Secret** from **App settings → Basic**. These are different from the Meta app ID, and you only need them for this step.
5. Open this link in the browser where you're signed in to Threads (put your Threads App ID in):

   `https://threads.com/oauth/authorize?client_id=THREADS_APP_ID&redirect_uri=https://developer-coding-tricks.vercel.app/&scope=threads_basic,threads_content_publish,threads_manage_insights&response_type=code`

6. After you allow it, you land on the site with `?code=...` in the address bar. Copy the code, without a trailing `#_`. It works once and expires in an hour. Exchange it for a token (in PowerShell, type `curl.exe` instead of `curl`):

   ```bash
   curl -X POST https://graph.threads.com/oauth/access_token -d client_id=THREADS_APP_ID -d client_secret=THREADS_APP_SECRET -d grant_type=authorization_code --data-urlencode redirect_uri=https://developer-coding-tricks.vercel.app/ -d code=THE_CODE
   ```

   Put the `user_id` from the reply into `THREADS_USER_ID`. The `access_token` there lasts 1 hour; swap it for a 60-day one:

   ```bash
   curl "https://graph.threads.com/access_token?grant_type=th_exchange_token&client_secret=THREADS_APP_SECRET&access_token=SHORT_TOKEN"
   ```

   Put that `access_token` into `THREADS_ACCESS_TOKEN`. If your dashboard has a **Generate access token** button next to the tester, you can use it instead; if its token is short-lived, run the second command on it.

Limits: 250 posts per 24 hours, 500 characters of text, videos up to 5 minutes and 1 GB.

## 7. Google Cloud: YouTube

1. Sign in at https://console.cloud.google.com and create a project `dct-connector`. Any Google account can own the project, because the channel is chosen by who signs in at step 5. If it isn't the channel's own account, choose **External** in step 3 (not Personal or Internal).
2. **APIs & Services → Library → YouTube Data API v3 → Enable**.
3. **Google Auth Platform** (the OAuth consent screen): fill **Branding** (app name `DCT Connector`, your email). Under **Audience**:
   - If **Personal** is offered, choose it. It's made for a single creator: no 7-day expiry and no "unverified app" screen. You can't change it later.
   - Otherwise choose **External** and click **Publish app** so the status is **In production**. In **Testing**, the YouTube sign-in dies after 7 days. You'll see a "Google hasn't verified this app" screen once; continue through **Advanced**.
4. **Clients → Create client → Desktop app**. Copy the **Client ID** and **Client secret** into `YOUTUBE_CLIENT_ID` and `YOUTUBE_CLIENT_SECRET`. Download the JSON as well, because the secret may not be shown again.
5. Run the sign-in and follow the link it prints. Choose the @developer_coding_tricks channel if Google asks which account or channel. It writes `YOUTUBE_REFRESH_TOKEN` into `.env` for you:

   ```bash
   npm run connector:youtube-auth
   ```

Uploads have their own quota (100 a day by default). Google's upload guide now says unverified projects can upload public videos.

## 8. Add the keys to Vercel and redeploy

1. Project → **Settings → Environment Variables**: add every key from `.env` (`BLOB_READ_WRITE_TOKEN` is already there) for **Production**. Paste raw values, with no quotes or spaces.
2. **Deployments → latest production → ⋯ → Redeploy**. New env vars only reach new deployments.

## 9. Test

`npm run connector:check` tests every key in `.env` with read-only calls. It posts nothing and prints no secrets.

Tell me when `.env` is filled. I'll check every key without posting anything, fill in `INSTAGRAM_USER_ID`, connect the MCP server to Claude Code, and then send one test post only after you approve that exact post.
