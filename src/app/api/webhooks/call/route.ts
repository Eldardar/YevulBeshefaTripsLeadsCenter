import { db } from "@/lib/db";
import { webhookHandler, s } from "@/lib/webhooks";
import { findCustomerByContact, intakeLead } from "@/lib/services/leads";
import { logInteraction } from "@/lib/services/timeline";
import { createTask } from "@/lib/services/tasks";
import { scheduleMessage, templateVars } from "@/lib/services/outbound";
import { getSettings } from "@/lib/settings";
import { renderTemplate } from "@/lib/templates";
import { addMinutes } from "@/lib/time";
import { nextWorkingTime } from "@/lib/workhours";
import { customerName, notify } from "@/lib/services/notifications";

/**
 * Telephony / call-center events.
 * Body: { event: "missed" | "completed", phone, direction?: "IN"|"OUT", agentEmail?, durationSec?, recordingUrl?, note? }
 * - missed: auto WhatsApp/SMS reply, new lead if unknown, follow-up task in 10 minutes (or next working morning)
 * - completed: call logged on the timeline with a link to the recording
 */
export const POST = webhookHandler("call", async (body) => {
  const event = s(body.event) ?? "completed";
  const phone = s(body.phone);
  if (!phone) throw new Error("phone is required");
  const agent = s(body.agentEmail) ? await db.user.findUnique({ where: { email: s(body.agentEmail)!.toLowerCase() } }) : null;

  let customer = await findCustomerByContact(phone, null);
  if (!customer) {
    customer = (await intakeLead({ firstName: "מתקשר/ת", lastName: phone, phone, source: event === "missed" ? "MISSED_CALL" : "PHONE", silent: true })).customer;
  }
  const inquiry = await db.inquiry.findFirst({ where: { customerId: customer.id, closedAt: null }, orderBy: { createdAt: "desc" } });

  if (event === "missed") {
    const st = await getSettings();
    await logInteraction({ customerId: customer.id, inquiryId: inquiry?.id, type: "CALL", direction: "IN", callOutcome: "MISSED_INBOUND", body: "שיחה נכנסת שלא נענתה", automatic: true, important: true });
    if (st.missedCallAutoReply.enabled && !customer.blocked) {
      await scheduleMessage({ customerId: customer.id, channel: st.missedCallAutoReply.channel, body: renderTemplate(st.missedCallAutoReply.body, await templateVars(customer)), purpose: "missed-call" });
    }
    await createTask({
      customerId: customer.id,
      inquiryId: inquiry?.id,
      assigneeId: inquiry?.ownerId ?? customer.ownerId,
      dueAt: nextWorkingTime(addMinutes(new Date(), st.missedCallFollowupMinutes), st),
      note: "לחזור ללקוח – שיחה נכנסת שלא נענתה",
      automatic: true,
    });
    await notify({ userId: inquiry?.ownerId ?? customer.ownerId, type: "MISSED_CALL", title: `שיחה שלא נענתה מ${customerName(customer)}`, body: phone, link: `/customers/${customer.id}`, customerId: customer.id });
    return { customerId: customer.id };
  }

  await logInteraction({
    customerId: customer.id,
    inquiryId: inquiry?.id,
    type: "CALL",
    direction: (s(body.direction) as "IN" | "OUT") ?? "IN",
    callOutcome: s(body.direction) === "OUT" ? null : "INBOUND",
    body: s(body.note) ?? "",
    meta: { durationSec: Number(body.durationSec ?? 0) || undefined, recordingUrl: s(body.recordingUrl) ?? undefined },
    authorId: agent?.id,
    automatic: true,
  });
  return { customerId: customer.id };
});
