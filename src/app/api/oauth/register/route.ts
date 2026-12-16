import { json, oauthErrorResponse, readText } from "@/lib/oauth-http";
import { OAuthError, registerClient } from "@/lib/services/oauth";

export async function POST(req: Request) {
  try {
    const text = await readText(req, 8_192);
    let body: unknown;
    try {
      body = JSON.parse(text ?? "");
    } catch {
      throw new OAuthError("invalid_client_metadata", "Invalid JSON body");
    }
    const client = await registerClient(body);
    return json(
      {
        client_id: client.id,
        client_name: client.name,
        redirect_uris: client.redirectUris,
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
      },
      201,
    );
  } catch (e) {
    return oauthErrorResponse(e);
  }
}
