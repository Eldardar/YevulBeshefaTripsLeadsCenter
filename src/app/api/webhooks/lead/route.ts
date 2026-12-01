import { db } from "@/lib/db";
import { webhookHandler, s, b, arr } from "@/lib/webhooks";
import { intakeLead } from "@/lib/services/leads";
import { LEAD_SOURCES, WEBSITE_TOPICS, labelOf } from "@/lib/constants";

/**
 * New lead from any source: website lead form, Facebook lead ads (via Make/Zapier), website contact form,
 * website / WhatsApp / Messenger bots.
 * Body: { firstName | fullName, lastName?, phone?, email?, city?, source?, sourceDetail?, message?, topic?,
 *         tripId? | tripName?, destination?, consentEmail?, consentSms?, consentWhatsapp?, howHeard? }
 */
export const POST = webhookHandler("lead", async (body) => {
  let firstName = s(body.firstName);
  let lastName = s(body.lastName) ?? "";
  if (!firstName && s(body.fullName)) {
    const parts = s(body.fullName)!.split(/\s+/);
    firstName = parts[0];
    lastName = parts.slice(1).join(" ");
  }
  const phone = s(body.phone);
  const email = s(body.email);
  if (!phone && !email) throw new Error("phone or email is required");

  let tripId = s(body.tripId);
  if (!tripId && s(body.tripName)) {
    const name = s(body.tripName)!;
    const trip = await db.trip.findFirst({ where: { OR: [{ internalName: name }, { publicName: name }] } });
    tripId = trip?.id ?? null;
  }
  const source = LEAD_SOURCES.some((o) => o.key === body.source) ? String(body.source) : "WEBSITE_FORM";
  const topic = s(body.topic);
  const consentAll = b(body.consent);

  const { customer, inquiry, isNewCustomer, isNewInquiry } = await intakeLead({
    firstName: firstName ?? "ללא שם",
    lastName,
    phone,
    email,
    city: s(body.city),
    source,
    sourceDetail: [s(body.sourceDetail), topic ? labelOf(WEBSITE_TOPICS, topic) : null].filter(Boolean).join(" · ") || null,
    message: s(body.message),
    tripId,
    destinations: arr(body.destination),
    howHeard: arr(body.howHeard),
    consentEmail: consentAll || b(body.consentEmail),
    consentSms: consentAll || b(body.consentSms),
    consentWhatsapp: consentAll || b(body.consentWhatsapp),
    // Website trip-page form → send the trip's details message (replaces the Smoove automation)
    sendTripDetails: b(body.sendTripDetails) || (source === "WEBSITE_FORM" && !!tripId),
  });
  return { customerId: customer.id, customerNumber: customer.number, inquiryId: inquiry.id, isNewCustomer, isNewInquiry };
});
