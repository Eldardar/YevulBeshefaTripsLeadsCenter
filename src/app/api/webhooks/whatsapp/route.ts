import { NextResponse, type NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { verifySignature, verifyToken, describeError } from "@/lib/messaging/whatsapp-cloud";
import { receiveInbound } from "@/lib/services/inbound";
import { logInteraction } from "@/lib/services/timeline";
import { findCustomerByContact } from "@/lib/services/leads";
import { customerName, notify } from "@/lib/services/notifications";

/**
 * WhatsApp Business Platform (Cloud API) webhook – configured in the Meta app dashboard.
 * GET  = subscription handshake (hub.verify_token must equal WHATSAPP_VERIFY_TOKEN)
 * POST = signed events (X-Hub-Signature-256 with WHATSAPP_APP_SECRET):
 *   messages            – customer → us
 *   statuses            – delivery / read / failed for messages we sent
 *   smb_message_echoes  – messages typed in the WhatsApp Business app (coexistence)
 *   history             – chat history synced when the Business-app number is onboarded (coexistence)
 */

export function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const expected = verifyToken();
  if (p.get("hub.mode") === "subscribe" && expected && p.get("hub.verify_token") === expected) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("forbidden", { status: 403 });
}

type WaMessage = {
  from: string;
  to?: string;
  id: string;
  timestamp: string;
  type: string;
  text?: { body: string };
  image?: WaMedia;
  video?: WaMedia;
  audio?: WaMedia;
  voice?: WaMedia;
  document?: WaMedia & { filename?: string };
  sticker?: WaMedia;
  location?: { latitude: number; longitude: number; name?: string; address?: string };
  contacts?: { name?: { formatted_name?: string }; phones?: { phone?: string }[] }[];
  button?: { text: string };
  interactive?: { button_reply?: { title: string }; list_reply?: { title: string; description?: string } };
  reaction?: { emoji?: string };
  context?: { id?: string };
};
type WaMedia = { id: string; mime_type?: string; caption?: string };
type WaStatus = { id: string; status: string; timestamp: string; recipient_id: string; errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[] };
type WaValue = {
  contacts?: { wa_id: string; profile?: { name?: string } }[];
  messages?: WaMessage[];
  statuses?: WaStatus[];
  message_echoes?: WaMessage[];
  history?: { threads?: { id: string; messages?: WaMessage[] }[] }[];
};

const MEDIA_LABEL: Record<string, string> = { image: "📷 תמונה", video: "🎬 סרטון", audio: "🎤 הודעה קולית", voice: "🎤 הודעה קולית", document: "📎 קובץ", sticker: "מדבקה" };

/** Text for the chat bubble + meta describing attached media. */
function contentOf(m: WaMessage): { body: string; meta: Record<string, unknown> } | null {
  const meta: Record<string, unknown> = { waType: m.type };
  if (m.context?.id) meta.replyTo = m.context.id;
  switch (m.type) {
    case "text":
      return { body: m.text?.body ?? "", meta };
    case "image":
    case "video":
    case "audio":
    case "voice":
    case "document":
    case "sticker": {
      const media = m[m.type as "image"] as (WaMedia & { filename?: string }) | undefined;
      if (media) meta.waMedia = { id: media.id, mime: media.mime_type ?? null, kind: m.type, filename: media.filename ?? null };
      return { body: media?.caption ?? (m.type === "document" && media?.filename ? `📎 ${media.filename}` : MEDIA_LABEL[m.type]), meta };
    }
    case "location": {
      const l = m.location;
      return { body: `📍 ${[l?.name, l?.address].filter(Boolean).join(" – ") || "מיקום"} (${l?.latitude}, ${l?.longitude})`, meta };
    }
    case "contacts":
      return { body: `👤 ${(m.contacts ?? []).map((c) => [c.name?.formatted_name, c.phones?.[0]?.phone].filter(Boolean).join(" ")).join(", ")}`, meta };
    case "button":
      return { body: m.button?.text ?? "", meta };
    case "interactive":
      return { body: m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "", meta };
    case "reaction":
      return null; // reactions aren't worth a timeline entry
    default:
      return { body: "הודעה מסוג שאינו נתמך במערכת – יש לפתוח בווצאפ", meta };
  }
}

const at = (ts: string) => (ts ? new Date(Number(ts) * 1000) : new Date());
const STATUS_RANK: Record<string, number> = { sent: 1, delivered: 2, read: 3, failed: 4 };

async function onStatus(st: WaStatus) {
  const it = await db.interaction.findUnique({ where: { externalId: st.id } });
  if (it) {
    const meta = (it.meta ?? {}) as Record<string, unknown>;
    if ((STATUS_RANK[st.status] ?? 0) > (STATUS_RANK[meta.waStatus as string] ?? 0)) {
      const error = st.status === "failed" ? describeError(st.errors?.[0]) : undefined;
      await db.interaction.update({ where: { id: it.id }, data: { meta: { ...meta, waStatus: st.status, ...(error ? { waError: error } : {}) } as Prisma.InputJsonValue } });
    }
  }
  if (st.status !== "failed") return;
  const error = describeError(st.errors?.[0]);
  const out = await db.outboundMessage.findFirst({ where: { providerId: st.id }, include: { customer: true } });
  const customerId = out?.customerId ?? it?.customerId;
  if (!customerId) return;
  if (out) await db.outboundMessage.update({ where: { id: out.id }, data: { status: "FAILED", error } });
  await logInteraction({ customerId, type: "SYSTEM", body: `הודעת ווצאפ לא נמסרה: ${error}`, automatic: true, important: true });
  // Only a rep's own message warrants an alert – automation failures are visible in the timeline
  if (out?.createdById) {
    await notify({ userId: out.createdById, type: "INBOUND_MESSAGE", title: `הודעת ווצאפ ל${customerName(out.customer)} לא נמסרה`, body: error, link: `/customers/${customerId}?wa=1`, customerId });
  }
}

/** A message we sent from the WhatsApp Business app (or history) – attach to an existing customer only. */
async function logOutgoingFromApp(m: WaMessage, customerPhone: string, source: string) {
  if (await db.interaction.findUnique({ where: { externalId: m.id }, select: { id: true } })) return;
  const customer = await findCustomerByContact(customerPhone, null);
  if (!customer) return;
  const c = contentOf(m);
  if (!c) return;
  await logInteraction({ customerId: customer.id, type: "WHATSAPP", direction: "OUT", body: c.body, externalId: m.id, createdAt: at(m.timestamp), meta: { ...c.meta, provider: "whatsapp-cloud", source } as Prisma.InputJsonValue });
}

async function onHistoryMessage(m: WaMessage, threadId: string) {
  if (m.from !== threadId) return logOutgoingFromApp(m, threadId, "history");
  if (await db.interaction.findUnique({ where: { externalId: m.id }, select: { id: true } })) return;
  const customer = await findCustomerByContact(threadId, null);
  if (!customer) return; // don't turn the whole phone book into leads
  const c = contentOf(m);
  if (!c) return;
  await logInteraction({ customerId: customer.id, type: "WHATSAPP", direction: "IN", body: c.body, externalId: m.id, createdAt: at(m.timestamp), automatic: true, meta: { ...c.meta, source: "history" } as Prisma.InputJsonValue });
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }
  let payload: { entry?: { changes?: { field: string; value: WaValue }[] }[] };
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }

  const errors: string[] = [];
  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  };

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};
      for (const m of v.messages ?? []) {
        await run(async () => {
          const c = contentOf(m);
          if (!c) return;
          const name = v.contacts?.find((x) => x.wa_id === m.from)?.profile?.name ?? null;
          await receiveInbound({ channel: "WHATSAPP", from: m.from, name, body: c.body, externalId: m.id, createdAt: at(m.timestamp), meta: c.meta as Prisma.InputJsonValue });
        });
      }
      for (const st of v.statuses ?? []) await run(() => onStatus(st));
      for (const m of v.message_echoes ?? []) await run(() => logOutgoingFromApp(m, m.to ?? "", "business-app"));
      for (const h of v.history ?? []) for (const t of h.threads ?? []) for (const m of t.messages ?? []) await run(() => onHistoryMessage(m, t.id));
    }
  }

  const fields = [...new Set((payload.entry ?? []).flatMap((e) => (e.changes ?? []).map((c) => c.field)))];
  // History batches can be huge – keep the log readable
  const logged = fields.includes("history") ? { fields, note: "history sync batch" } : payload;
  await db.webhookLog.create({ data: { endpoint: "whatsapp", payload: logged as Prisma.InputJsonValue, ok: errors.length === 0, error: errors.length ? errors.slice(0, 5).join(" | ") : null } });
  // Always 200 after a valid signature: deliveries are idempotent (externalId), and non-200 makes Meta retry for days
  return NextResponse.json({ ok: true });
}
