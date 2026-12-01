import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { findCustomerByContact, intakeLead } from "./leads";
import { logInteraction } from "./timeline";
import { createTask } from "./tasks";
import { getSettings } from "../settings";
import { nextWorkingTime } from "../workhours";
import { customerName, notify } from "./notifications";

export type InboundMessage = {
  channel: string; // WHATSAPP / SMS / EMAIL / VOICEMAIL
  from: string;
  name?: string | null;
  subject?: string | null;
  body: string;
  externalId?: string | null;
  meta?: Prisma.InputJsonValue;
  createdAt?: Date;
};

/**
 * Inbound customer message from any channel. Unknown senders become new leads.
 * "הסר" / STOP removes mailing consent for that channel. Returns null for a duplicate delivery.
 */
export async function receiveInbound(m: InboundMessage) {
  const channel = m.channel.toUpperCase();
  const isEmail = channel === "EMAIL";
  if (m.externalId && (await db.interaction.findUnique({ where: { externalId: m.externalId }, select: { id: true } }))) return null;

  let customer = await findCustomerByContact(isEmail ? null : m.from, isEmail ? m.from : null);
  if (!customer) {
    const parts = (m.name ?? "ללא שם").split(/\s+/);
    customer = (
      await intakeLead({
        firstName: parts[0],
        lastName: parts.slice(1).join(" "),
        phone: isEmail ? null : m.from,
        email: isEmail ? m.from : null,
        source: isEmail ? "EMAIL" : channel === "VOICEMAIL" ? "MISSED_CALL" : "WHATSAPP",
        message: m.body,
        silent: true,
      })
    ).customer;
  }
  const inquiry = await db.inquiry.findFirst({ where: { customerId: customer.id, closedAt: null }, orderBy: { createdAt: "desc" } });
  const ownerId = inquiry?.ownerId ?? customer.ownerId;

  if (channel === "VOICEMAIL") {
    await logInteraction({ customerId: customer.id, inquiryId: inquiry?.id, type: "CALL", direction: "IN", callOutcome: "MISSED_INBOUND", subject: "הודעה במוקד", body: m.body, important: true, automatic: true, externalId: m.externalId });
    const st = await getSettings();
    await createTask({ customerId: customer.id, inquiryId: inquiry?.id, assigneeId: ownerId, dueAt: nextWorkingTime(new Date(), st), note: "הודעה מהמוקד – לחזור ללקוח", automatic: true });
    await notify({ userId: ownerId, type: "MISSED_CALL", title: `הודעה במוקד מ${customerName(customer)}`, body: m.body, link: `/customers/${customer.id}`, customerId: customer.id });
    return { customerId: customer.id };
  }

  await logInteraction({
    customerId: customer.id,
    inquiryId: inquiry?.id,
    type: channel,
    direction: "IN",
    subject: m.subject,
    body: m.body,
    automatic: true,
    externalId: m.externalId,
    meta: m.meta,
    createdAt: m.createdAt,
  });
  await notify({
    userId: ownerId,
    type: "INBOUND_MESSAGE",
    title: `${channel === "SMS" ? "SMS" : isEmail ? "מייל" : "ווצאפ"} חדש מ${customerName(customer)}`,
    body: [m.subject, m.body].filter(Boolean).join(" – "),
    link: channel === "WHATSAPP" ? `/customers/${customer.id}?wa=1` : `/customers/${customer.id}`,
    customerId: customer.id,
  });

  if (/^\s*(הסר|הסרה|stop|unsubscribe)\s*$/i.test(m.body)) {
    const field = channel === "SMS" ? "consentSms" : isEmail ? "consentEmail" : "consentWhatsapp";
    await db.customer.update({ where: { id: customer.id }, data: { [field]: false } });
    await logInteraction({ customerId: customer.id, type: "LIST", body: "הלקוח ביקש הסרה מדיוור", automatic: true, important: true });
  }
  return { customerId: customer.id };
}
