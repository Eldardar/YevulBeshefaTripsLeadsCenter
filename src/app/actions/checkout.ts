"use server";

import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { emailKey, phoneKey } from "@/lib/phone";
import { intakeLead } from "@/lib/services/leads";
import { createOrder } from "@/lib/services/orders";
import { createPaymentLink } from "@/lib/services/payments";
import { icreditEnabled } from "@/lib/payments/icredit";
import { clientIp, looksLikeBot, rateLimited } from "@/lib/rate-limit";
import { checkStep, parseAgreements, parseCheckout, parseInput, quote, stepsFor, travelersFromCheckout, ROOM_SIZES } from "@/lib/checkout";
import { saveOrderTravelers } from "@/lib/services/travelers";
import { ddmmyyyy } from "@/lib/site/data";

export type CheckoutResult = { ok: true; orderNumber: number; payUrl: string | null; thankYouUrl: string | null } | { ok: false; error: string };

// The website's registration form ("הירשמו עכשיו") for one trip date: opens / updates the customer,
// creates a pending order with every answer, and returns the card payment page for what is due now.
export async function submitCheckout(departureId: string, payload: string, bot: { website: string; startedAt: number }): Promise<CheckoutResult> {
  const fd = new FormData();
  fd.set("website", bot.website);
  fd.set("t", String(bot.startedAt));
  if (looksLikeBot(fd)) return { ok: false, error: "אירעה שגיאה, נסו שוב" };
  if (rateLimited(await clientIp())) return { ok: false, error: "נשלחו יותר מדי פניות, נסו שוב מאוחר יותר" };

  const dep = await db.departure.findUnique({ where: { id: departureId }, include: { trip: true } });
  if (!dep || !dep.showOnSite || !dep.trip.published || dep.status !== "OPEN" || dep.startDate < new Date()) {
    return { ok: false, error: "ההרשמה לתאריך זה אינה פתוחה. נשמח לעזור בטלפון" };
  }
  const c = parseCheckout(dep.checkout, dep.singleSupplement);
  const agreements = parseAgreements(dep.trip.checkoutTerms);

  let raw: unknown;
  try {
    raw = JSON.parse(payload);
  } catch {
    return { ok: false, error: "אירעה שגיאה, נסו שוב" };
  }
  const v = parseInput(raw);
  for (const step of stepsFor(c)) {
    const err = checkStep(c, step.key, v, agreements);
    if (err) return { ok: false, error: err };
  }
  if (!phoneKey(v.buyer.phone)) return { ok: false, error: "מספר הטלפון אינו תקין" };
  if (!emailKey(v.buyer.email)) return { ok: false, error: "כתובת הדוא״ל אינה תקינה" };

  const tripName = dep.trip.publicName || dep.trip.internalName;
  const pax = v.passengers.length;
  const q = quote(c, dep.price, tripName, pax, c.hotel ? v.rooms : [], v.flights.slice(0, pax));
  const names = (i: number) => `${v.passengers[i]?.firstName ?? ""} ${v.passengers[i]?.lastName ?? ""}`.trim();

  // Everything the traveler filled in, readable in the order card and the orders export
  const formData = {
    source: "website-checkout",
    buyer: v.buyer,
    passengers: v.passengers.map((p) =>
      c.hidePassport ? { firstName: p.firstName, lastName: p.lastName, medical: p.medical, food: p.food, note: p.note } : p,
    ),
    rooms: c.hotel
      ? v.rooms.map((r) => ({
          passengers: r.passengers.map(names),
          size: ROOM_SIZES.find((z) => z.key === r.size)?.label ?? r.size,
          level: r.level,
          findRoommate: r.findRoommate,
        }))
      : undefined,
    flightBooking: c.flights ? v.flightBooking : undefined,
    flights: c.flights && !c.hideFlightPrefs ? v.flights.slice(0, pax).map((f, i) => ({ passenger: names(i), ...f })) : undefined,
    agreements: agreements.map((a, i) => ({ text: a.text, accepted: !!v.agreements[i] })),
    lines: q.lines,
    total: q.total,
    dueNow: q.now,
    scheduled: q.later,
    balance: q.balance,
    currency: dep.currency,
  };

  try {
    const { customer } = await intakeLead({
      firstName: v.buyer.firstName,
      lastName: v.buyer.lastName,
      phone: v.buyer.phone,
      email: v.buyer.email,
      source: "WEBSITE_FORM",
      sourceDetail: `אתר · הרשמה לטיול · ${tripName} ${ddmmyyyy(dep.startDate)}`,
      message: `הרשמה באתר: ${pax} מטיילים`,
      tripId: dep.tripId,
      silent: true,
    });
    const order = await createOrder({
      customerId: customer.id,
      departureId: dep.id,
      participants: pax,
      participantNames: v.passengers.map((_, i) => names(i)).join(", "),
      totalAmount: q.total,
      status: "PENDING",
      channel: "WEBSITE",
      specialRequests: v.passengers.map((p, i) => (p.note.trim() ? `${names(i)}: ${p.note.trim()}` : "")).filter(Boolean).join("\n") || null,
      formData: formData as unknown as Prisma.InputJsonValue,
      flightBooking: c.flights ? v.flightBooking : null,
    });
    try {
      await saveOrderTravelers({
        orderId: order.id,
        buyerId: customer.id,
        travelers: travelersFromCheckout(c, v),
        emergencyName: v.buyer.emergencyName || null,
        emergencyPhone: v.buyer.emergencyPhone || null,
        landline: v.buyer.homePhone || null,
        email2: v.buyer.email2 || null,
      });
    } catch (e) {
      // The order and its answers (formData) are saved: don't fail the registration over the traveler cards
      console.error("saving travelers failed", e);
    }

    let payUrl: string | null = null;
    if (q.now > 0 && icreditEnabled()) {
      const link = await createPaymentLink({
        orderId: order.id,
        amount: q.now,
        maxPayments: 1,
        description: c.payments.active ? `מקדמה · ${tripName} ${ddmmyyyy(dep.startDate)}` : `${tripName} ${ddmmyyyy(dep.startDate)}`,
        redirectUrl: c.thankYouUrl || null,
      });
      payUrl = link.url;
    }
    return { ok: true, orderNumber: order.number, payUrl, thankYouUrl: c.thankYouUrl || null };
  } catch (e) {
    console.error("checkout failed", e);
    const msg = e instanceof Error && /מקומות|להירשם/.test(e.message) ? e.message : "אירעה שגיאה בשליחת ההרשמה, נסו שוב או התקשרו אלינו";
    return { ok: false, error: msg };
  }
}
