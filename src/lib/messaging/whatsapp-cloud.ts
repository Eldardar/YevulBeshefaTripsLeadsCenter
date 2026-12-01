// WhatsApp Business Platform (Cloud API) client – official Meta API.
// Enabled when WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN are set.
// Inbound messages, delivery statuses and Business-app echoes arrive at /api/webhooks/whatsapp.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { MessagingProvider, SendRequest, SendResult } from "./provider";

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

// Customer-service window: free-form messages are allowed only within 24h of the customer's last message.
export const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

const ERROR_HE: Record<number, string> = {
  131047: "עברו יותר מ-24 שעות מההודעה האחרונה של הלקוח – יש לשלוח תבנית מאושרת",
  131026: "לא ניתן למסור – המספר אינו בווצאפ או שהלקוח לא אישר את תנאי השימוש",
  131051: "סוג הודעה לא נתמך",
  131053: "שגיאה בהעלאת המדיה",
  132000: "מספר הפרמטרים לא תואם לתבנית",
  132001: "התבנית לא קיימת או לא אושרה בשפה זו",
  130472: "הלקוח השתתף בניסוי של Meta – ההודעה לא נמסרה",
  131049: "Meta לא מסרה את ההודעה כדי לשמור על איכות (הגבלת הודעות שיווקיות)",
  190: "טוקן הגישה של ווצאפ פג תוקף או לא תקין",
};

type GraphError = { code?: number; message?: string; title?: string; error_data?: { details?: string } };
export function describeError(e: GraphError | undefined): string {
  if (!e) return "שגיאה לא ידועה מ-WhatsApp";
  const he = e.code != null ? ERROR_HE[e.code] : undefined;
  const raw = e.error_data?.details ?? e.message ?? e.title ?? "";
  return he ? `${he} (${e.code})` : `WhatsApp: ${raw || "שגיאה"}${e.code != null ? ` (${e.code})` : ""}`;
}

function mediaType(url: string): "image" | "video" | "audio" | "document" {
  const ext = url.split("?")[0].split(".").pop()?.toLowerCase() ?? "";
  if (["jpg", "jpeg", "png", "webp"].includes(ext)) return "image";
  if (["mp4", "3gp"].includes(ext)) return "video";
  if (["mp3", "ogg", "aac", "m4a", "amr", "opus"].includes(ext)) return "audio";
  return "document";
}

function payloadFor(req: SendRequest) {
  const base = { messaging_product: "whatsapp", recipient_type: "individual", to: req.to };
  if (req.template) {
    const t = req.template;
    return {
      ...base,
      type: "template",
      template: {
        name: t.name,
        language: { code: t.language },
        ...(t.params.length ? { components: [{ type: "body", parameters: t.params.map((text) => ({ type: "text", text })) }] } : {}),
      },
    };
  }
  if (req.mediaUrl) {
    const kind = mediaType(req.mediaUrl);
    const media: Record<string, string> = { link: req.mediaUrl };
    if (kind !== "audio" && req.body) media.caption = req.body;
    if (kind === "document") media.filename = decodeURIComponent(req.mediaUrl.split("?")[0].split("/").pop() || "file");
    return { ...base, type: kind, [kind]: media };
  }
  return { ...base, type: "text", text: { preview_url: true, body: req.body } };
}

export const whatsappCloud: MessagingProvider = {
  name: "whatsapp-cloud",
  async send(req): Promise<SendResult> {
    try {
      const res = await fetch(graph(`${env().phoneNumberId}/messages`), {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(payloadFor(req)),
      });
      const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: GraphError };
      if (!res.ok || !json.messages?.[0]?.id) return { ok: false, error: describeError(json.error) };
      return { ok: true, providerId: json.messages[0].id };
    } catch (e) {
      return { ok: false, error: `WhatsApp לא זמין: ${e instanceof Error ? e.message : String(e)}` };
    }
  },
};

// ───────── Approved message templates (needed outside the 24h window) ─────────

export type WaTemplate = {
  name: string;
  language: string;
  category: string;
  body: string;
  paramCount: number;
  // Templates with media headers / dynamic buttons need extra parameters this CRM doesn't collect yet
  supported: boolean;
};

let cache: { at: number; data: WaTemplate[] } | null = null;

export async function listTemplates(): Promise<{ ok: true; templates: WaTemplate[] } | { ok: false; error: string }> {
  if (!env().wabaId) return { ok: false, error: "חסר WHATSAPP_BUSINESS_ACCOUNT_ID – לא ניתן לטעון תבניות" };
  if (cache && Date.now() - cache.at < 5 * 60_000) return { ok: true, templates: cache.data };
  try {
    const res = await fetch(graph(`${env().wabaId}/message_templates?fields=name,language,status,category,components&limit=250`), { headers: authHeaders(), cache: "no-store" });
    const json = (await res.json()) as {
      data?: { name: string; language: string; status: string; category: string; components?: { type: string; format?: string; text?: string; buttons?: { type: string; url?: string }[] }[] }[];
      error?: GraphError;
    };
    if (!res.ok || !json.data) return { ok: false, error: describeError(json.error) };
    const data = json.data
      .filter((t) => t.status === "APPROVED")
      .map((t) => {
        const comps = t.components ?? [];
        const body = comps.find((c) => c.type === "BODY")?.text ?? "";
        const header = comps.find((c) => c.type === "HEADER");
        const nums = [...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
        const named = /\{\{[^\d}][^}]*\}\}/.test(body);
        const headerNeedsParams = header && (header.format !== "TEXT" || /\{\{/.test(header.text ?? ""));
        const buttonNeedsParams = comps.some((c) => c.type === "BUTTONS" && c.buttons?.some((b) => b.type === "URL" && /\{\{/.test(b.url ?? "")));
        return {
          name: t.name,
          language: t.language,
          category: t.category,
          body,
          paramCount: nums.length ? Math.max(...nums) : 0,
          supported: !named && !headerNeedsParams && !buttonNeedsParams,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    cache = { at: Date.now(), data };
    return { ok: true, templates: data };
  } catch (e) {
    return { ok: false, error: `WhatsApp לא זמין: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export const renderWaTemplate = (body: string, params: string[]) => body.replace(/\{\{(\d+)\}\}/g, (m, n) => params[Number(n) - 1] ?? m);

// ───────── Inbound media (fetched through our server – the token never reaches the browser) ─────────

export async function downloadMedia(mediaId: string): Promise<{ ok: true; data: ArrayBuffer; mime: string } | { ok: false; status: number }> {
  const meta = await fetch(graph(mediaId), { headers: authHeaders(), cache: "no-store" });
  if (!meta.ok) return { ok: false, status: meta.status === 404 ? 404 : 502 };
  const { url, mime_type } = (await meta.json()) as { url?: string; mime_type?: string };
  if (!url) return { ok: false, status: 404 };
  const file = await fetch(url, { headers: authHeaders(), cache: "no-store" });
  if (!file.ok) return { ok: false, status: 502 };
  return { ok: true, data: await file.arrayBuffer(), mime: mime_type ?? file.headers.get("content-type") ?? "application/octet-stream" };
}

// ───────── Webhook security ─────────

export function verifySignature(raw: string, header: string | null): boolean {
  const secret = env().appSecret;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(raw, "utf8").digest("hex"));
  const given = Buffer.from(header.slice(7));
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export const verifyToken = () => env().verifyToken;
