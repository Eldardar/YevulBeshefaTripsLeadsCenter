import { handleMcpMessage, rpcError } from "@/lib/mcp/server";
import { json, MCP_PATH, originOf, readText } from "@/lib/oauth-http";
import { authenticateToken } from "@/lib/services/oauth";

/** Read-only MCP endpoint for Claude (Streamable HTTP, stateless). Needs an OAuth access token of an active admin. */
export async function POST(req: Request) {
  const origin = originOf(req.headers);
  // Browsers send Origin; a page on another site must not reach this endpoint. Claude's servers send none.
  const from = req.headers.get("origin");
  if (from && from !== origin) return json({ error: "forbidden" }, 403);
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!(await authenticateToken(token))) {
    const challenge = `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource${MCP_PATH}"${token ? ', error="invalid_token"' : ""}`;
    return json({ error: "unauthorized" }, 401, { "WWW-Authenticate": challenge });
  }
  const text = await readText(req, 64_000);
  if (text === null) return json(rpcError(null, -32600, "Request too large"), 413);
  let message: unknown;
  try {
    message = JSON.parse(text);
  } catch {
    return json(rpcError(null, -32700, "Parse error"), 400);
  }
  const reply = await handleMcpMessage(message, origin);
  return reply ? json(reply) : new Response(null, { status: 202 });
}

// No server-initiated stream and no sessions
const notAllowed = () => new Response(null, { status: 405, headers: { Allow: "POST" } });
export { notAllowed as GET, notAllowed as DELETE };
