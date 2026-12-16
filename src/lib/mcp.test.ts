// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { handleMcpMessage } from "./mcp/server";
import { cleanText, listTools } from "./mcp/tools";
import { allowedRedirectUri, OAuthError, parseAuthorizeParams, pkceMatches, safeNext } from "./services/oauth";

const ORIGIN = "https://crm.example.com";
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const rpc = (method: string, params?: unknown) => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ORIGIN);

test("only Claude's hosts and loopback may receive the code", () => {
  for (const ok of [CALLBACK, "https://claude.com/api/mcp/auth_callback", "http://localhost:53682/callback", "http://127.0.0.1:9/cb"]) assert.equal(allowedRedirectUri(ok), true, ok);
  for (const bad of ["https://evil.com/cb", "https://claude.ai.evil.com/cb", "https://x.claude.ai/cb", "http://claude.ai/cb", "https://claude.ai@evil.com/", "https://claude.ai:8443/cb", "javascript:alert(1)", "", null]) {
    assert.equal(allowedRedirectUri(bad), false, String(bad));
  }
});

test("login continues only to the approval screen", () => {
  assert.equal(safeNext("/oauth/authorize?client_id=x"), "/oauth/authorize?client_id=x");
  for (const bad of ["https://evil.com", "//evil.com", "/customers", "/oauth/authorize.evil", undefined, ["/oauth/authorize?a"]]) assert.equal(safeNext(bad), "/");
});

test("authorization request needs a registered address, PKCE S256 and the read scope", () => {
  const client = { id: "c", name: "Claude", redirectUris: [CALLBACK] };
  const good = { redirect_uri: CALLBACK, response_type: "code", code_challenge: "a".repeat(43), code_challenge_method: "S256", scope: "crm:read", state: "s" };
  const parse = (over: Record<string, string>) => parseAuthorizeParams(new URLSearchParams({ ...good, ...over }), client);
  assert.equal(parse({}).state, "s");
  for (const bad of <Record<string, string>[]>[{ redirect_uri: "https://claude.ai/other" }, { response_type: "token" }, { code_challenge_method: "plain" }, { code_challenge: "short" }, { scope: "crm:write" }]) {
    assert.throws(() => parse(bad), OAuthError);
  }
});

test("PKCE verifier must match the challenge", () => {
  const verifier = "v".repeat(50);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  assert.equal(pkceMatches(verifier, challenge), true);
  assert.equal(pkceMatches("w".repeat(50), challenge), false);
});

test("free text hides passport, ID and card numbers but keeps phones, dates and prices", () => {
  assert.equal(cleanText("דרכון 12345678 ות\"ז 012345678"), "דרכון [מספר הוסתר] ות\"ז [מספר הוסתר]");
  assert.equal(cleanText("AB1234567"), "[מספר הוסתר]");
  assert.equal(cleanText("כרטיס 4580 0000 0000 0001"), "כרטיס [מספר הוסתר]");
  for (const keep of ["050-1234567", "0501234567", "+972501234567", "2026-12-16", "₪12,500"]) assert.equal(cleanText(keep), keep);
  assert.equal(cleanText("  "), undefined);
  assert.equal(cleanText("א".repeat(700))!.length, 601);
});

test("protocol: initialize, list, notifications and errors", async () => {
  assert.equal(((await rpc("initialize", { protocolVersion: "2025-06-18" }))!.result as { protocolVersion: string }).protocolVersion, "2025-06-18");
  assert.equal(await handleMcpMessage({ jsonrpc: "2.0", method: "notifications/initialized" }, ORIGIN), undefined);
  assert.equal((await rpc("nope"))!.error!.code, -32601);
  assert.equal((await handleMcpMessage([], ORIGIN))!.error!.code, -32600);
  for (const t of listTools()) {
    assert.equal(t.annotations.readOnlyHint, true, t.name);
    assert.equal(t.inputSchema.type, "object", t.name);
  }
});

test("bad arguments are refused before any query", async () => {
  const bad: [string, unknown][] = [["nope", {}], ["list_tasks", { asignee: "x" }], ["list_leads", { createdFrom: "2026-02-30" }], ["list_orders", { limit: 5000 }], ["get_customer", {}]];
  for (const [name, args] of bad) assert.equal(((await rpc("tools/call", { name, arguments: args }))!.result as { isError: boolean }).isError, true, name);
});
