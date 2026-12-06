import { createHmac, timingSafeEqual } from "node:crypto";

// Signed preview links let admins open an unpublished trip/page on the website host
// (which does not share the CRM's login cookie).
const secret = () => process.env.AUTH_SECRET ?? "dev-secret";

export function previewToken(key: string) {
  return createHmac("sha256", secret()).update(`site-preview:${key}`).digest("base64url").slice(0, 32);
}

export function isValidPreview(key: string, token: string | string[] | undefined) {
  if (typeof token !== "string" || token.length !== 32) return false;
  const a = Buffer.from(previewToken(key));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
