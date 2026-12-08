import { NextResponse, type NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { verifySignature } from "@/lib/messaging/ycloud";
import { contentOf, describeError, type WaApiError, type WaMessageIn } from "@/lib/messaging/whatsapp-common";
import { receiveInbound } from "@/lib/services/inbound";
import { logInteraction } from "@/lib/services/timeline";
import { findCustomerByContact } from "@/lib/services/leads";
import { customerName, notify } from "@/lib/services/notifications";

/**
 * YCloud webhook (WhatsApp). Created in YCloud → Developers → Webhooks (or by scripts/ycloud-setup.ts).
 * Signed with YCloud-Signature: t=<unix>,s=<HMAC-SHA256("<t>.<raw body>", YCLOUD_WEBHOOK_SECRET)>.
 *   whatsapp.inbound_message.received – customer → us
 *   whatsapp.message.updated          – accepted / sent / delivered / read / failed for messages the CRM sent
 *   whatsapp.smb.message.echoes       – messages typed in the WhatsApp Business app on the phone (Coexistence)
 *   whatsapp.smb.history              – chat history synced when the Business-app number was onboarded
 *
 * Dedup: incoming / app messages are keyed by Meta's wamid (Interaction.externalId), the same key the
 * previous Meta integration used, so nothing is logged twice. Messages the CRM sent are keyed by YCloud's id.
 */

type YcInbound = WaMessageIn & {
  id: string;
  wamid?: string;
  from: string;
  to?: string;
  sendTime?: string;
  customerProfile?: { name?: string };
};
type YcMessage = WaMessageIn & {
  id: string;
  wamid?: string;
  from?: string;
  to: string;
  status?: string;
  externalId?: string;
  errorCode?: string;
  errorMessage?: string;
  whatsappApiError?: WaApiError;
  createTime?: string;
  sendTime?: string;
};
type YcEvent = {
  id: string;
  type: string;
  createTime?: string;
  whatsappInboundMessage?: YcInbound;
  whatsappMessage?: YcMessage;
};

const at = (t?: string) => (t ? new Date(t) : new Date());
const exists = async (externalId: string) => !!(await db.interaction.findUnique({ where: { externalId }, select: { id: true } }));
const STATUS_RANK: Record<string, number> = { accepted: 0, sent: 1, delivered: 2, read: 3, failed: 4 };

async function onInbound(m: YcInbound, source?: "history") {
  const key = m.wamid ?? m.id;
  const c = contentOf(m);
  if (!c) return;
  const meta = { ...c.meta, provider: "ycloud", ...(source ? { source } : {}) } as Prisma.InputJsonValue;
  if (source === "history") {
    // History: attach to existing customers only – don't turn the whole phone book into leads
    if (await exists(key)) return;
    const customer = await findCustomerByContact(m.from, null);
    if (!customer) return;
    await logInteraction({ customerId: customer.id, type: "WHATSAPP", direction: "IN", body: c.body, externalId: key, createdAt: at(m.sendTime), automatic: true, meta });
    return;
  }
  await receiveInbound({ channel: "WHATSAPP", from: m.from, name: m.customerProfile?.name ?? null, body: c.body, externalId: key, createdAt: at(m.sendTime), meta });
}

/** A message we sent from the WhatsApp Business app (echo or history) – attach to an existing customer only. */
async function onAppMessage(m: YcMessage, source: "business-app" | "history") {
  const key = m.wamid ?? m.id;
  if (await exists(key)) return;
  const customer = await findCustomerByContact(m.to, null);
  if (!customer) return;
  const c = contentOf(m);
  if (!c) return;
  await logInteraction({ customerId: customer.id, type: "WHATSAPP", direction: "OUT", body: c.body, externalId: key, createdAt: at(m.sendTime ?? m.createTime), meta: { ...c.meta, provider: "ycloud", source } as Prisma.InputJsonValue });
}

async function onStatus(m: YcMessage) {
  const keys = [m.id, m.wamid].filter(Boolean) as string[];
  const it = await db.interaction.findFirst({ where: { externalId: { in: keys } } });
  const status = m.status ?? "";
  const error = status === "failed" ? (m.whatsappApiError ? describeError(m.whatsappApiError) : `WhatsApp: ${m.errorMessage ?? m.errorCode ?? "ההודעה לא נמסרה"}`) : undefined;
  if (it) {
    const meta = (it.meta ?? {}) as Record<string, unknown>;
    if ((STATUS_RANK[status] ?? -1) > (STATUS_RANK[meta.waStatus as string] ?? -1)) {
      await db.interaction.update({ where: { id: it.id }, data: { meta: { ...meta, waStatus: status, ...(m.wamid ? { wamid: m.wamid } : {}), ...(error ? { waError: error } : {}) } as Prisma.InputJsonValue } });
    }
  }
  if (status !== "failed") return;
  const out = await db.outboundMessage.findFirst({ where: { providerId: m.id }, include: { customer: true } });
  const customerId = out?.customerId ?? it?.customerId;
  if (!customerId || out?.status === "FAILED") return;
  if (out) await db.outboundMessage.update({ where: { id: out.id }, data: { status: "FAILED", error } });
  await logInteraction({ customerId, type: "SYSTEM", body: `הודעת ווצאפ לא נמסרה: ${error}`, automatic: true, important: true });
  // Only a rep's own message warrants an alert – automation failures are visible in the timeline
  if (out?.createdById) {
    await notify({ userId: out.createdById, type: "INBOUND_MESSAGE", title: `הודעת ווצאפ ל${customerName(out.customer)} לא נמסרה`, body: error ?? "", link: `/customers/${customerId}?wa=1`, customerId });
  }
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get("ycloud-signature"))) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }
  let ev: YcEvent;
  try {
    ev = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }

  let error: string | null = null;
  try {
    switch (ev.type) {
      case "whatsapp.inbound_message.received":
        if (ev.whatsappInboundMessage) await onInbound(ev.whatsappInboundMessage);
        break;
      case "whatsapp.message.updated":
        if (ev.whatsappMessage) await onStatus(ev.whatsappMessage);
        break;
      case "whatsapp.smb.message.echoes":
        if (ev.whatsappMessage) await onAppMessage(ev.whatsappMessage, "business-app");
        break;
      case "whatsapp.smb.history":
        if (ev.whatsappInboundMessage) await onInbound(ev.whatsappInboundMessage, "history");
        else if (ev.whatsappMessage) await onAppMessage(ev.whatsappMessage, "history");
        break;
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  // History can be thousands of events – only log failures for it
  if (ev.type !== "whatsapp.smb.history" || error) {
    await db.webhookLog.create({ data: { endpoint: "ycloud", payload: ev as unknown as Prisma.InputJsonValue, ok: !error, error } });
  }
  // Processing errors still return 200: deliveries are idempotent (externalId), and retries won't fix a data error
  return NextResponse.json({ ok: true });
}
