import { db } from "@/lib/db";
import { webhookHandler } from "@/lib/webhooks";
import { findCustomerByContact, intakeLead } from "@/lib/services/leads";
import { createTask } from "@/lib/services/tasks";
import { logInteraction } from "@/lib/services/timeline";
import { formatDateTime } from "@/lib/time";
import { customerName, notify } from "@/lib/services/notifications";

/** Calendly webhook (invitee.created / invitee.canceled): a call with a rep was booked. */
export const POST = webhookHandler("calendly", async (body) => {
  const event = String(body.event ?? "");
  const p = (body.payload ?? {}) as Record<string, unknown>;
  const qa = (p.questions_and_answers ?? []) as { question: string; answer: string }[];
  const phone = (p.text_reminder_number as string) || qa.find((q) => /טלפון|phone/i.test(q.question))?.answer || null;
  const email = (p.email as string) || null;
  const start = new Date(String((p.scheduled_event as Record<string, unknown>)?.start_time ?? p.start_time ?? ""));
  const eventUri = String(p.uri ?? p.event ?? "");

  let customer = await findCustomerByContact(phone, email);
  if (!customer) {
    if (event === "invitee.canceled") return { ignored: true };
    const parts = String(p.name ?? "ללא שם").split(/\s+/);
    customer = (await intakeLead({ firstName: parts[0], lastName: parts.slice(1).join(" "), phone, email, source: "WEBSITE_BOT", sourceDetail: "קביעת שיחה בקלנדלי", silent: true })).customer;
  }

  if (event === "invitee.canceled") {
    const tasks = await db.task.findMany({ where: { customerId: customer.id, status: "OPEN", note: { contains: "קלנדלי" } } });
    for (const t of tasks) await db.task.update({ where: { id: t.id }, data: { status: "CANCELED" } });
    await logInteraction({ customerId: customer.id, type: "SYSTEM", direction: "IN", body: "הלקוח ביטל את השיחה שנקבעה בקלנדלי", important: true, automatic: true });
    await notify({ userId: customer.ownerId, type: "CUSTOMER_FORM", title: `${customerName(customer)} ביטל/ה שיחה שנקבעה בקלנדלי`, link: `/customers/${customer.id}`, customerId: customer.id });
    return { canceled: tasks.length };
  }

  if (isNaN(start.getTime())) throw new Error("missing scheduled start_time");
  const inquiry = await db.inquiry.findFirst({ where: { customerId: customer.id, closedAt: null }, orderBy: { createdAt: "desc" } });
  await createTask({
    customerId: customer.id,
    inquiryId: inquiry?.id,
    assigneeId: inquiry?.ownerId ?? customer.ownerId,
    dueAt: start,
    note: "שיחה שנקבעה ע\"י הלקוח בקלנדלי",
    automatic: true,
  });
  await logInteraction({ customerId: customer.id, inquiryId: inquiry?.id, type: "FORM", direction: "IN", body: `הלקוח קבע שיחה עם נציג לתאריך ${formatDateTime(start)}`, important: true, automatic: true, meta: { eventUri } });
  await notify({ userId: inquiry?.ownerId ?? customer.ownerId, type: "CUSTOMER_FORM", title: `${customerName(customer)} קבע/ה שיחה בקלנדלי`, body: formatDateTime(start), link: `/customers/${customer.id}`, customerId: customer.id });
  return { customerId: customer.id };
});
