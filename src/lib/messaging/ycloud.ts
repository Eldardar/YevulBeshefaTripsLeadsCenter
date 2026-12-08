// YCloud WhatsApp API client (https://docs.ycloud.com). YCloud is a Meta Business Solution Provider;
// our existing WhatsApp Business number is connected to it through Coexistence, so the WhatsApp Business
// app on the phone keeps working and its messages reach the CRM as webhook echoes.
// Enabled when YCLOUD_API_KEY and YCLOUD_WHATSAPP_FROM are set. Webhooks arrive at /api/webhooks/ycloud.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { MessagingProvider, SendResult } from "./provider";
import { describeError, messageContent, toWaTemplate, type RawTemplate, type TemplateList, type WaApiError, type WaTemplate } from "./whatsapp-common";

const BASE = "https://api.ycloud.com/v2";

const env = () => ({
  apiKey: process.env.YCLOUD_API_KEY ?? "",
  // The business number in E.164 (+972…) – every send names it as "from"
  from: process.env.YCLOUD_WHATSAPP_FROM ?? "",
  wabaId: process.env.YCLOUD_WABA_ID ?? "",
  webhookSecret: process.env.YCLOUD_WEBHOOK_SECRET ?? "",
});

export const ycloudEnabled = () => Boolean(env().apiKey && env().from);

const headers = () => ({ "X-API-Key": env().apiKey, "Content-Type": "application/json", Accept: "application/json" });

/** Phone key ("972501234567") or any formatting → E.164 ("+972501234567"). */
export const e164 = (to: string) => (to.startsWith("+") ? to : `+${to.replace(/\D/g, "")}`);

type YcError = { error?: { code?: string; message?: string; whatsappApiError?: WaApiError } ; message?: string };

function ycError(json: YcError, status: number): string {
  const wa = json.error?.whatsappApiError;
  if (wa) return describeError(wa);
  if (status === 401 || status === 403) return "מפתח ה-API של YCloud לא תקין";
  if (status === 402) return "אין יתרה בחשבון YCloud לשליחה זו";
  const msg = json.error?.message ?? json.message;
  return `YCloud: ${msg || `שגיאה ${status}`}`;
}

export const ycloud: MessagingProvider = {
  name: "ycloud",
  async send(req): Promise<SendResult> {
    try {
      const res = await fetch(`${BASE}/whatsapp/messages`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ from: env().from, to: e164(req.to), ...messageContent(req), ...(req.ref ? { externalId: req.ref } : {}) }),
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; status?: string; errorCode?: string; errorMessage?: string; whatsappApiError?: WaApiError } & YcError;
      if (!res.ok || !json.id) return { ok: false, error: ycError(json, res.status) };
      if (json.status === "failed") return { ok: false, error: json.whatsappApiError ? describeError(json.whatsappApiError) : `YCloud: ${json.errorMessage ?? json.errorCode ?? "השליחה נכשלה"}` };
      return { ok: true, providerId: json.id };
    } catch (e) {
      return { ok: false, error: `YCloud לא זמין: ${e instanceof Error ? e.message : String(e)}` };
    }
  },
};

// ───────── Approved templates ─────────

let cache: { at: number; data: WaTemplate[] } | null = null;

export async function listTemplates(): Promise<TemplateList> {
  if (cache && Date.now() - cache.at < 5 * 60_000) return { ok: true, templates: cache.data };
  try {
    const all: RawTemplate[] = [];
    for (let page = 1; page <= 10; page++) {
      const q = new URLSearchParams({ page: String(page), limit: "100", "filter.status": "APPROVED" });
      if (env().wabaId) q.set("filter.wabaId", env().wabaId);
      const res = await fetch(`${BASE}/whatsapp/templates?${q}`, { headers: headers(), cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as { items?: RawTemplate[] } & YcError;
      if (!res.ok || !json.items) return { ok: false, error: ycError(json, res.status) };
      all.push(...json.items);
      if (json.items.length < 100) break;
    }
    const data = all
      .filter((t) => t.status === "APPROVED")
      .map(toWaTemplate)
      .sort((a, b) => a.name.localeCompare(b.name));
    cache = { at: Date.now(), data };
    return { ok: true, templates: data };
  } catch (e) {
    return { ok: false, error: `YCloud לא זמין: ${e instanceof Error ? e.message : String(e)}` };
  }
}

// ───────── Inbound media (fetched through our server – the API key never reaches the browser) ─────────

/** Only YCloud's own download links: the proxy must never fetch arbitrary URLs with our API key. */
export function isYcloudMediaLink(link: string) {
  try {
    const u = new URL(link);
    return u.protocol === "https:" && u.hostname === "api.ycloud.com" && u.pathname.startsWith("/v2/whatsapp/media/");
  } catch {
    return false;
  }
}

export async function downloadMedia(link: string): Promise<{ ok: true; data: ArrayBuffer; mime: string } | { ok: false; status: number }> {
  if (!isYcloudMediaLink(link)) return { ok: false, status: 404 };
  const res = await fetch(link, { headers: { "X-API-Key": env().apiKey }, cache: "no-store", redirect: "follow" });
  if (!res.ok) return { ok: false, status: res.status === 404 || res.status === 410 ? 404 : 502 };
  return { ok: true, data: await res.arrayBuffer(), mime: res.headers.get("content-type") ?? "application/octet-stream" };
}

// ───────── Webhook security ─────────

const TOLERANCE_S = 5 * 60;

/** YCloud-Signature: t=<unix seconds>,s=<hex HMAC-SHA256 of "<t>.<raw body>"> keyed with the endpoint secret. */
export function verifySignature(raw: string, header: string | null, now = Date.now()): boolean {
  const secret = env().webhookSecret;
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
  const t = parts.t;
  const s = parts.s;
  if (!t || !s || !/^\d+$/.test(t)) return false;
  if (Math.abs(now / 1000 - Number(t)) > TOLERANCE_S) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${raw}`, "utf8").digest("hex"));
  const given = Buffer.from(s);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// ───────── Account setup (used by scripts/ycloud-setup.ts) ─────────

export async function ycloudGet<T>(path: string): Promise<{ ok: boolean; status: number; json: T }> {
  const res = await fetch(`${BASE}${path}`, { headers: headers(), cache: "no-store" });
  return { ok: res.ok, status: res.status, json: (await res.json().catch(() => ({}))) as T };
}

export async function ycloudSend<T>(method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<{ ok: boolean; status: number; json: T }> {
  const res = await fetch(`${BASE}${path}`, { method, headers: headers(), body: body ? JSON.stringify(body) : undefined });
  return { ok: res.ok, status: res.status, json: (await res.json().catch(() => ({}))) as T };
}
