import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "../db";

// OAuth 2.1 server of the read-only Claude connector (src/app/api/mcp). Public clients only (no client secret),
// PKCE S256 required. Only admins can approve, and every request re-checks that the user is still an active admin.

export const MCP_SCOPE = "crm:read";
const ACCESS_SECONDS = 60 * 60;
const REFRESH_MS = 30 * 86400_000;
const CODE_MS = 5 * 60_000;
const MAX_CLIENTS = 500;
// Where a connector may send the admin back to: Claude's own callback, or a program on the admin's computer (Claude Code)
const REDIRECT_HOSTS = ["claude.ai", "claude.com"];
const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

type OAuthErrorCode = "invalid_request" | "invalid_client" | "invalid_grant" | "invalid_scope" | "invalid_redirect_uri" | "invalid_client_metadata";

export class OAuthError extends Error {
  constructor(readonly code: OAuthErrorCode, message: string) {
    super(message);
    this.name = "OAuthError";
  }
}

export type ClientInfo = { id: string; name: string; redirectUris: string[] };
export type AuthorizeRequest = { client: ClientInfo; redirectUri: string; state: string | null; codeChallenge: string };

const newToken = () => randomBytes(32).toString("base64url");
const hash = (v: string) => createHash("sha256").update(v).digest("hex");

export function pkceMatches(verifier: string, challenge: string) {
  const a = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** After login, the only place to continue to (other than the home page) is the connector's approval screen. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/oauth/authorize?") ? next : "/";
}

export function allowedRedirectUri(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 500) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.hash || url.username || url.password) return false;
  if (url.protocol === "http:") return LOOPBACK_HOSTS.includes(url.hostname);
  return url.protocol === "https:" && !url.port && REDIRECT_HOSTS.includes(url.hostname);
}

/** RFC 7591 dynamic client registration. */
export async function registerClient(input: unknown): Promise<ClientInfo> {
  const body = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const uris = body.redirect_uris;
  if (!Array.isArray(uris) || uris.length < 1 || uris.length > 5 || !uris.every(allowedRedirectUri)) {
    throw new OAuthError("invalid_redirect_uri", "redirect_uris missing or not allowed");
  }
  const method = body.token_endpoint_auth_method;
  if (method !== undefined && method !== "none") throw new OAuthError("invalid_client_metadata", "Only public clients (token_endpoint_auth_method=none) are supported");
  const name = (typeof body.client_name === "string" && body.client_name.trim().slice(0, 100)) || "מחבר ללא שם";
  if ((await db.oAuthClient.count()) >= MAX_CLIENTS) {
    // Registration is open to anyone, so ones that never got a token make room first
    const stale = await db.oAuthClient.findMany({ where: { tokens: { none: {} } }, orderBy: { createdAt: "asc" }, take: 50, select: { id: true } });
    if (!stale.length) throw new OAuthError("invalid_client_metadata", "Too many registered clients");
    await db.oAuthClient.deleteMany({ where: { id: { in: stale.map((c) => c.id) } } });
  }
  return db.oAuthClient.create({ data: { id: `tbc_${newToken()}`, name, redirectUris: uris } });
}

/** The parts of an authorization request that don't need the database. */
export function parseAuthorizeParams(params: URLSearchParams, client: ClientInfo): AuthorizeRequest {
  const redirectUri = params.get("redirect_uri") ?? (client.redirectUris.length === 1 ? client.redirectUris[0] : "");
  if (!client.redirectUris.includes(redirectUri)) throw new OAuthError("invalid_redirect_uri", "כתובת החזרה אינה תואמת");
  if (params.get("response_type") !== "code") throw new OAuthError("invalid_request", "response_type חייב להיות code");
  const codeChallenge = params.get("code_challenge") ?? "";
  if (params.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) throw new OAuthError("invalid_request", "נדרש PKCE עם S256");
  if ((params.get("scope") ?? "").split(" ").some((s) => s && s !== MCP_SCOPE)) throw new OAuthError("invalid_scope", "הרשאה לא נתמכת");
  return { client, redirectUri, state: params.get("state"), codeChallenge };
}

/** Errors are shown on our own page, never sent to the (unverified) redirect address. */
export async function parseAuthorize(params: URLSearchParams): Promise<AuthorizeRequest> {
  const client = await db.oAuthClient.findUnique({ where: { id: params.get("client_id") ?? "" } });
  if (!client) throw new OAuthError("invalid_client", "המחבר אינו רשום. יש להסיר אותו ב-Claude ולהוסיף מחדש.");
  return parseAuthorizeParams(params, client);
}

/** A one-time code, once the admin approved. The caller has already checked that the user is an admin. */
export async function issueCode(userId: string, req: AuthorizeRequest): Promise<string> {
  const code = newToken();
  await db.oAuthCode.deleteMany({ where: { expiresAt: { lte: new Date() } } });
  await db.oAuthCode.create({
    data: { codeHash: hash(code), clientId: req.client.id, userId, redirectUri: req.redirectUri, codeChallenge: req.codeChallenge, expiresAt: new Date(Date.now() + CODE_MS) },
  });
  return code;
}

const isActiveAdmin = async (userId: string) => (await db.user.count({ where: { id: userId, active: true, role: "ADMIN" } })) > 0;

async function issueTokens(clientId: string, userId: string) {
  const now = Date.now();
  const access = newToken();
  const refresh = newToken();
  await db.oAuthToken.deleteMany({ where: { expiresAt: { lte: new Date(now) } } });
  await db.oAuthToken.createMany({
    data: [
      { tokenHash: hash(access), kind: "ACCESS", clientId, userId, expiresAt: new Date(now + ACCESS_SECONDS * 1000) },
      { tokenHash: hash(refresh), kind: "REFRESH", clientId, userId, expiresAt: new Date(now + REFRESH_MS) },
    ],
  });
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: refresh, scope: MCP_SCOPE };
}

export async function exchangeCode(params: URLSearchParams) {
  const code = params.get("code") ?? "";
  const verifier = params.get("code_verifier") ?? "";
  if (!code || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) throw new OAuthError("invalid_request", "code or code_verifier missing");
  const codeHash = hash(code);
  const row = await db.oAuthCode.findUnique({ where: { codeHash } });
  // Works once, whether or not the checks below pass; of two simultaneous tries only one deletes the row
  const { count } = await db.oAuthCode.deleteMany({ where: { codeHash } });
  if (!row || count !== 1 || row.expiresAt <= new Date()) throw new OAuthError("invalid_grant", "Code invalid or expired");
  if (params.get("client_id") !== row.clientId) throw new OAuthError("invalid_grant", "Code belongs to another client");
  const redirect = params.get("redirect_uri");
  if (redirect !== null && redirect !== row.redirectUri) throw new OAuthError("invalid_grant", "redirect_uri mismatch");
  if (!pkceMatches(verifier, row.codeChallenge)) throw new OAuthError("invalid_grant", "PKCE check failed");
  if (!(await isActiveAdmin(row.userId))) throw new OAuthError("invalid_grant", "User is not an active admin");
  return issueTokens(row.clientId, row.userId);
}

/** Refresh tokens rotate: each works once and is replaced. */
export async function refreshTokens(params: URLSearchParams) {
  const token = params.get("refresh_token") ?? "";
  if (!token) throw new OAuthError("invalid_request", "refresh_token missing");
  const row = await db.oAuthToken.findUnique({ where: { tokenHash: hash(token) } });
  if (!row || row.kind !== "REFRESH" || row.expiresAt <= new Date() || params.get("client_id") !== row.clientId) throw new OAuthError("invalid_grant", "Refresh token invalid");
  const { count } = await db.oAuthToken.deleteMany({ where: { id: row.id } });
  if (count !== 1 || !(await isActiveAdmin(row.userId))) throw new OAuthError("invalid_grant", "Refresh token invalid");
  return issueTokens(row.clientId, row.userId);
}

/** The admin behind an access token, or null if it is unknown, expired, or the user is no longer an active admin. */
export async function authenticateToken(token: string | undefined) {
  if (!token) return null;
  const row = await db.oAuthToken.findUnique({ where: { tokenHash: hash(token) }, include: { user: true } });
  if (!row || row.kind !== "ACCESS" || row.expiresAt <= new Date()) return null;
  return row.user.active && row.user.role === "ADMIN" ? row.user : null;
}

/** Disconnects one connector of a user, or all of them (password change). */
export async function disconnectAll(userId: string, clientId?: string) {
  await db.$transaction([db.oAuthToken.deleteMany({ where: { userId, clientId } }), db.oAuthCode.deleteMany({ where: { userId, clientId } })]);
}

export async function listConnections(userId: string) {
  const rows = await db.oAuthToken.findMany({
    where: { userId, kind: "REFRESH", expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    distinct: ["clientId"],
    include: { client: true },
  });
  return rows.map((r) => ({ clientId: r.clientId, name: r.client.name, lastAt: r.createdAt }));
}
