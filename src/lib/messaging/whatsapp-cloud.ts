// DEPRECATED – replaced by YCloud (ycloud.ts). Kept only as a rollback path during the switchover:
// it is used only while YCLOUD_* is not configured, and is removed once YCloud is verified end-to-end.
// WhatsApp Business Platform (Cloud API) client – official Meta API.
// Enabled when WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN are set.
// Inbound messages, delivery statuses and Business-app echoes arrive at /api/webhooks/whatsapp.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { MessagingProvider, SendRequest, SendResult } from "./provider";
import { describeError, messageContent, toWaTemplate, type RawTemplate, type TemplateList, type WaApiError, type WaTemplate } from "./whatsapp-common";

const env = () => ({
  phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? "",
  token: process.env.WHATSAPP_ACCESS_TOKEN ?? "",
  wabaId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID ?? "",
  appSecret: process.env.WHATSAPP_APP_SECRET ?? "",
  verifyToken: process.env.WHATSAPP_VERIFY_TOKEN ?? "",
  version: process.env.WHATSAPP_GRAPH_VERSION ?? "v24.0",
});

export const whatsappCloudEnabled = () => Boolean(env().phoneNumberId && env().token);

const graph = (path: string) => `https://graph.facebook.com/${env().version}/${path}`;
const authHeaders = () => ({ Authorization: `Bearer ${env().token}` });

const payloadFor = (req: SendRequest) => ({ messaging_product: "whatsapp", recipient_type: "individual", to: req.to, ...messageContent(req) });

export const whatsappCloud: MessagingProvider = {
  name: "whatsapp-cloud",
  async send(req): Promise<SendResult> {
    try {
      const res = await fetch(graph(`${env().phoneNumberId}/messages`), {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(payloadFor(req)),
      });
      const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: WaApiError };
      if (!res.ok || !json.messages?.[0]?.id) return { ok: false, error: describeError(json.error) };
      return { ok: true, providerId: json.messages[0].id };
    } catch (e) {
      return { ok: false, error: `WhatsApp לא זמין: ${e instanceof Error ? e.message : String(e)}` };
    }
  },
};

let cache: { at: number; data: WaTemplate[] } | null = null;

export async function listTemplates(): Promise<TemplateList> {
  if (!env().wabaId) return { ok: false, error: "חסר WHATSAPP_BUSINESS_ACCOUNT_ID – לא ניתן לטעון תבניות" };
  if (cache && Date.now() - cache.at < 5 * 60_000) return { ok: true, templates: cache.data };
  try {
    const res = await fetch(graph(`${env().wabaId}/message_templates?fields=name,language,status,category,components&limit=250`), { headers: authHeaders(), cache: "no-store" });
    const json = (await res.json()) as { data?: RawTemplate[]; error?: WaApiError };
    if (!res.ok || !json.data) return { ok: false, error: describeError(json.error) };
    const data = json.data
      .filter((t) => t.status === "APPROVED")
      .map(toWaTemplate)
      .sort((a, b) => a.name.localeCompare(b.name));
    cache = { at: Date.now(), data };
    return { ok: true, templates: data };
  } catch (e) {
    return { ok: false, error: `WhatsApp לא זמין: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export async function downloadMedia(mediaId: string): Promise<{ ok: true; data: ArrayBuffer; mime: string } | { ok: false; status: number }> {
  if (!whatsappCloudEnabled()) return { ok: false, status: 404 };
  const meta = await fetch(graph(mediaId), { headers: authHeaders(), cache: "no-store" });
  if (!meta.ok) return { ok: false, status: meta.status === 404 ? 404 : 502 };
  const { url, mime_type } = (await meta.json()) as { url?: string; mime_type?: string };
  if (!url) return { ok: false, status: 404 };
  const file = await fetch(url, { headers: authHeaders(), cache: "no-store" });
  if (!file.ok) return { ok: false, status: 502 };
  return { ok: true, data: await file.arrayBuffer(), mime: mime_type ?? file.headers.get("content-type") ?? "application/octet-stream" };
}

export function verifySignature(raw: string, header: string | null): boolean {
  const secret = env().appSecret;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(raw, "utf8").digest("hex"));
  const given = Buffer.from(header.slice(7));
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export const verifyToken = () => env().verifyToken;
