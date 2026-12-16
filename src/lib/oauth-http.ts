import { MCP_SCOPE, OAuthError } from "./services/oauth";

// HTTP side of the Claude connector: addresses, discovery documents and JSON responses.

export const MCP_PATH = "/api/mcp";

/** Public origin of this deployment as the caller sees it (Railway terminates TLS in front of the app). */
export function originOf(headers: Headers): string {
  const first = (name: string) => headers.get(name)?.split(",")[0].trim();
  const host = first("x-forwarded-host") || first("host") || "localhost";
  const proto = first("x-forwarded-proto") || "http";
  return `${proto}://${host}`;
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export function oauthErrorResponse(e: unknown): Response {
  if (e instanceof OAuthError) return json({ error: e.code, error_description: e.message }, e.code === "invalid_client" ? 401 : 400);
  console.error("[oauth]", e);
  return json({ error: "server_error" }, 500);
}

/** RFC 8414 */
export function authorizationServerMetadata(headers: Headers) {
  const origin = originOf(headers);
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [MCP_SCOPE],
  };
}

/** RFC 9728 */
export function protectedResourceMetadata(headers: Headers) {
  const origin = originOf(headers);
  return {
    resource: `${origin}${MCP_PATH}`,
    authorization_servers: [origin],
    scopes_supported: [MCP_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "טיולים בשפע – CRM",
  };
}

/** Request body as text, or null when it is over the limit. */
export async function readText(req: Request, maxBytes: number): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return null;
  const text = await req.text();
  return Buffer.byteLength(text) > maxBytes ? null : text;
}
