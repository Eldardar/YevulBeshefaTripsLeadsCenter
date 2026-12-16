import { json, protectedResourceMetadata } from "@/lib/oauth-http";

// Clients ask with or without the resource path appended
export function GET(req: Request) {
  return json(protectedResourceMetadata(req.headers), 200, { "Access-Control-Allow-Origin": "*" });
}
