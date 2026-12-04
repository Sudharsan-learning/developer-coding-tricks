# connector — MCP posting server for @developer_coding_tricks (replaces Buffer)
Endpoint: `https://developer-coding-tricks.vercel.app/api/mcp` (header `Authorization: Bearer $MCP_TOKEN`). Code: `src/lib/connector/`.
Tools: `upload_video`, `schedule_post`, `list_posts`, `get_metrics`, `cancel_post`. Keys: see `.env.example` (local `.env` + Vercel env vars).
Local video → Blob URL: `npm run connector:upload -- <post_dir>/video.mp4`. YouTube sign-in (once): `npm run connector:youtube-auth`.
Flow: schedule_post → QStash calls `/api/connector/publish` at publish_at → Meta containers are re-checked every 30 s until live. Daily cron `/api/connector/refresh` renews the 60-day Meta tokens.
Add to Claude Code: `claude mcp add --transport http dct https://developer-coding-tricks.vercel.app/api/mcp --header "Authorization: Bearer <MCP_TOKEN>"`
Gotchas: set the Google OAuth consent screen to "In production" (Testing refresh tokens die after 7 days); YouTube uploads stay private until Google's API audit passes; QStash free plan delays ≤ 7 days.
