# connector — MCP posting server for @developer_coding_tricks (replaces Buffer)
Endpoint: `https://developer-coding-tricks.vercel.app/api/mcp` (header `Authorization: Bearer $MCP_TOKEN`). Code: `src/lib/connector/`.
Tools: `upload_video`, `schedule_post`, `list_posts`, `get_metrics`, `cancel_post`. Keys: see `.env.example` (local `.env` + Vercel env vars).
Local video → Blob URL: `npm run connector:upload -- <post_dir>/video.mp4`. YouTube sign-in (once): `npm run connector:youtube-auth`. Check every key (read-only): `npm run connector:check`.
Flow: schedule_post → QStash calls `/api/connector/publish` at publish_at → Meta containers are re-checked every 30 s until live. Daily cron `/api/connector/refresh` renews the 60-day Threads token, and Instagram's when it's an older Instagram-login (`IGAA`) token.
Add to Claude Code: `claude mcp add --transport http dct https://developer-coding-tricks.vercel.app/api/mcp --header "Authorization: Bearer <MCP_TOKEN>"`
Setup (every key, step by step): `SETUP.md`.
Gotchas: new Meta apps only get Instagram's Unified login (system-user `EAA` token, graph.facebook.com), and the connector picks the API from the token; the Google consent screen must not stay in Testing (the YouTube sign-in dies after 7 days); the Blob store must be Public; copy QSTASH_URL with the token (EU and US regions differ); QStash's free plan schedules at most 7 days ahead.
