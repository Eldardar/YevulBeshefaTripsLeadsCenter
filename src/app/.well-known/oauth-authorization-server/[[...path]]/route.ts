import { json, authorizationServerMetadata } from "@/lib/oauth-http";

// Clients ask with or without the resource path appended
export function GET(req: Request) {
  return json(authorizationServerMetadata(req.headers), 200, { "Access-Control-Allow-Origin": "*" });
}
