import { db } from "@/lib/db";
import { webhookHandler, s, b } from "@/lib/webhooks";
import { intakeLead } from "@/lib/services/leads";
import { createOrder, seatsTaken } from "@/lib/services/orders";

/**
 * Website order / payment (self-service purchase).
 * Body: { externalId, firstName, lastName, phone, email, departureId? | departureExternalId?,
 *         participants, totalAmount, paidAmount?, status?, specialRequests?, participantNames?, consent?, formData? }
 * Returns the thank-you URL to redirect to.
 */
export const POST = webhookHandler("order", async (body) => {
  const externalId = s(body.externalId);
  if (externalId) {
    const existing = await db.order.findUnique({ where: { externalId } });
    if (existing) {
      await db.order.update({ where: { id: existing.id }, data: { paidAmount: Number(body.paidAmount ?? existing.paidAmount), status: s(body.status) ?? existing.status } });
      return { orderId: existing.id, updated: true };
    }
  }
  const dep = s(body.departureId)
    ? await db.departure.findUnique({ where: { id: s(body.departureId)! } })
    : s(body.departureExternalId)
      ? await db.departure.findUnique({ where: { externalId: s(body.departureExternalId)! } })
      : null;
  if (!dep) throw new Error("departure not found");
  const requested = Number(body.participants ?? 1) || 1;
  if ((await seatsTaken(dep.id)) + requested > dep.capacity) throw new Error("אין מספיק מקומות פנויים");

  const { customer, inquiry } = await intakeLead({
    firstName: s(body.firstName) ?? "ללא שם",
    lastName: s(body.lastName) ?? "",
    phone: s(body.phone),
    email: s(body.email),
    source: "WEBSITE_FORM",
    sourceDetail: "הזמנה באתר",
    tripId: dep.tripId,
    consentEmail: b(body.consent),
    consentWhatsapp: b(body.consent),
    silent: true,
  });
  const participants = Number(body.participants ?? 1) || 1;
  const order = await createOrder({
    customerId: customer.id,
    departureId: dep.id,
    inquiryId: inquiry.id,
    participants,
    totalAmount: Number(body.totalAmount ?? dep.price * participants),
    paidAmount: Number(body.paidAmount ?? body.totalAmount ?? 0),
    status: s(body.status) ?? "CONFIRMED",
    channel: "WEBSITE",
    specialRequests: s(body.specialRequests),
    participantNames: s(body.participantNames),
    formData: (body.formData ?? undefined) as object | undefined,
    externalId,
  });
  return { orderId: order.id, orderNumber: order.number, customerId: customer.id, thankYouUrl: s(body.thankYouUrl) };
});
