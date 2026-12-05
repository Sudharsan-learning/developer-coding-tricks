import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { hasBearer, hasKey } from "@/lib/connector/auth";
import { createServer } from "@/lib/connector/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// This endpoint can post to the brand's accounts, so every request needs MCP_TOKEN: as a bearer header, or ?key= for claude.ai.
async function handle(req: Request) {
  if (!hasBearer(req, process.env.MCP_TOKEN) && !hasKey(req, process.env.MCP_TOKEN)) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  }
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await createServer().connect(transport);
  return transport.handleRequest(req);
}

export { handle as GET, handle as POST, handle as DELETE };
