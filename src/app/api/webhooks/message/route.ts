import { db } from "@/lib/db";
import { webhookHandler, s } from "@/lib/webhooks";
import { findCustomerByContact, intakeLead } from "@/lib/services/leads";
import { logInteraction } from "@/lib/services/timeline";
import { createTask } from "@/lib/services/tasks";
import { getSettings } from "@/lib/settings";
import { nextWorkingTime } from "@/lib/workhours";
import { customerName, notify } from "@/lib/services/notifications";

/**
 * Inbound message: WhatsApp (unofficial/official), SMS, email, or a voicemail-center message.
 * Body: { channel: "WHATSAPP"|"SMS"|"EMAIL"|"VOICEMAIL", from, name?, subject?, body }
 * Unknown senders become new leads. "הסר" / STOP removes mailing consent for that channel.
 */
export const POST = webhookHandler("message", async (body) => {
  const channel = (s(body.channel) ?? "WHATSAPP").toUpperCase();
  const from = s(body.from);
  const text = s(body.body) ?? "";
  if (!from) throw new Error("from is required");
  const isEmail = channel === "EMAIL";

  let customer = await findCustomerByContact(isEmail ? null : from, isEmail ? from : null);
  if (!customer) {
    const parts = (s(body.name) ?? "ללא שם").split(/\s+/);
    customer = (
      await intakeLead({
        firstName: parts[0],
        lastName: parts.slice(1).join(" "),
        phone: isEmail ? null : from,
        email: isEmail ? from : null,
        source: isEmail ? "EMAIL" : channel === "VOICEMAIL" ? "MISSED_CALL" : "WHATSAPP",
        message: text,
        silent: true,
      })
    ).customer;
  }
  const inquiry = await db.inquiry.findFirst({ where: { customerId: customer.id, closedAt: null }, orderBy: { createdAt: "desc" } });

  if (channel === "VOICEMAIL") {
    await logInteraction({ customerId: customer.id, inquiryId: inquiry?.id, type: "CALL", direction: "IN", callOutcome: "MISSED_INBOUND", subject: "הודעה במוקד", body: text, important: true, automatic: true });
    const st = await getSettings();
    await createTask({ customerId: customer.id, inquiryId: inquiry?.id, assigneeId: inquiry?.ownerId ?? customer.ownerId, dueAt: nextWorkingTime(new Date(), st), note: "הודעה מהמוקד – לחזור ללקוח", automatic: true });
    await notify({ userId: inquiry?.ownerId ?? customer.ownerId, type: "MISSED_CALL", title: `הודעה במוקד מ${customerName(customer)}`, body: text, link: `/customers/${customer.id}`, customerId: customer.id });
    return { customerId: customer.id };
  }

  await logInteraction({ customerId: customer.id, inquiryId: inquiry?.id, type: channel, direction: "IN", subject: s(body.subject), body: text, automatic: true });
  await notify({
    userId: inquiry?.ownerId ?? customer.ownerId,
    type: "INBOUND_MESSAGE",
    title: `${channel === "SMS" ? "SMS" : isEmail ? "מייל" : "ווצאפ"} חדש מ${customerName(customer)}`,
    body: [s(body.subject), text].filter(Boolean).join(" – "),
    link: `/customers/${customer.id}`,
    customerId: customer.id,
  });

  if (/^\s*(הסר|הסרה|stop|unsubscribe)\s*$/i.test(text)) {
    const field = channel === "SMS" ? "consentSms" : isEmail ? "consentEmail" : "consentWhatsapp";
    await db.customer.update({ where: { id: customer.id }, data: { [field]: false } });
    await logInteraction({ customerId: customer.id, type: "LIST", body: "הלקוח ביקש הסרה מדיוור", automatic: true, important: true });
  }
  return { customerId: customer.id };
});
