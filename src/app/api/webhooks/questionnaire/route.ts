import { db } from "@/lib/db";
import { webhookHandler } from "@/lib/webhooks";
import { extractAnswers, findContact, mapAnswers } from "@/lib/questionnaire";
import { findCustomerByContact, intakeLead } from "@/lib/services/leads";
import { logInteraction } from "@/lib/services/timeline";
import { cancelScheduledByPurpose } from "@/lib/services/outbound";
import { customerName, notify } from "@/lib/services/notifications";

/**
 * Sorting questionnaire (Fillout on the thank-you page / Google Form / WhatsApp bot).
 * Answers are written into the customer's profile; the next-day questionnaire reminder is cancelled.
 */
export const POST = webhookHandler("questionnaire", async (body) => {
  const answers = extractAnswers(body);
  const contact = findContact(answers, body);
  let customer = await findCustomerByContact(contact.phone, contact.email);
  if (!customer) {
    if (!contact.phone && !contact.email) throw new Error("could not identify the customer (phone / email missing)");
    const parts = (contact.name ?? "ללא שם").split(/\s+/);
    customer = (await intakeLead({ firstName: parts[0], lastName: parts.slice(1).join(" "), phone: contact.phone, email: contact.email, source: "WEBSITE_FORM", sourceDetail: "שאלון מיון" })).customer;
  }
  const data = mapAnswers(answers);
  await db.customer.update({ where: { id: customer.id }, data: { ...data, questionnaireAt: new Date() } });
  await cancelScheduledByPurpose(customer.id, "questionnaire-reminder");
  await logInteraction({
    customerId: customer.id,
    type: "FORM",
    direction: "IN",
    subject: "מילוי שאלון אבחון ומיון",
    body: answers
      .filter((a) => a.value != null && a.value !== "")
      .map((a) => `${a.question}: ${Array.isArray(a.value) ? a.value.join(", ") : String(a.value)}`)
      .join("\n"),
    important: true,
    automatic: true,
  });
  await notify({ userId: customer.ownerId, type: "CUSTOMER_FORM", title: `${customerName(customer)} מילא/ה את שאלון המיון`, link: `/customers/${customer.id}`, customerId: customer.id });
  return { customerId: customer.id, fieldsUpdated: Object.keys(data) };
});
