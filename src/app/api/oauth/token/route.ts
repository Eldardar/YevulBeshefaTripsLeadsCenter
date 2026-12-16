import { json, oauthErrorResponse, readText } from "@/lib/oauth-http";
import { exchangeCode, OAuthError, refreshTokens } from "@/lib/services/oauth";

export async function POST(req: Request) {
  try {
    const text = await readText(req, 8_192);
    if (text === null) throw new OAuthError("invalid_request", "Request too large");
    const params = new URLSearchParams(text);
    const grant = params.get("grant_type");
    if (grant === "authorization_code") return json(await exchangeCode(params));
    if (grant === "refresh_token") return json(await refreshTokens(params));
    return json({ error: "unsupported_grant_type" }, 400);
  } catch (e) {
    return oauthErrorResponse(e);
  }
}
