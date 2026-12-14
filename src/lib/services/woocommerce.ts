import { db } from "../db";
import { s } from "../webhooks";
import { intakeLead } from "./leads";
import { cancelOrder, createOrder, syncDepartureStatus } from "./orders";
import { logInteraction } from "./timeline";
import { saveOrderTravelers } from "./travelers";
import { DESTINATIONS } from "../constants";
import { addDays, israelDateKey, israelTime } from "../time";
import { travelersFromWooMeta } from "../travelers";

/**
 * A WooCommerce order, as the REST API / webhooks shape it, into the CRM. Used by the WooCommerce webhook
 * and by the website's own forwarding (/api/webhooks/checkout).
 * Each product is a trip; the trip date comes from the line item meta `departure_date` (DD/MM/YYYY).
 *  - pending                         → lead only (started checkout, not paid yet)
 *  - processing / completed / part-paid* → confirmed order, paid in full
 *  - on-hold / j5                     → pending order (seat held, not paid)
 *  - cancelled / refunded / failed    → cancels the CRM order, if one exists
 * The travelers (passport, food, room, flight choices) come from the order meta and are saved on the
 * order's first trip, each linked to a customer card.
 */

const PAID = ["processing", "completed", "part-paid", "part-paid-auto"];
const HOLD = ["on-hold", "j5"];
const CANCEL = ["cancelled", "refunded", "failed"];

type Meta = { key?: string; value?: unknown; display_key?: string; display_value?: unknown };
type LineItem = { id: number; name: string; product_id: number; quantity: number; total?: string; total_tax?: string; price?: number | string; meta_data?: Meta[] };
export type WooOrder = {
  id: number;
  number?: string;
  status: string;
  currency?: string;
  customer_note?: string;
  payment_method_title?: string;
  billing?: { first_name?: string; last_name?: string; phone?: string; email?: string; city?: string };
  line_items?: LineItem[];
  // Order meta: the checkout's traveler / room / flight fields (passenger_first_name[], room_size[], …)
  meta_data?: Meta[];
};

function metaValue(item: LineItem, key: string) {
  const m = item.meta_data?.find((x) => x.key === key || x.display_key === key);
  return m ? s(m.value ?? m.display_value) : null;
}

// "03/11/2026" (DD/MM/YYYY) or "2026-11-03" → Israel midnight
export function parseDepartureDate(v: string | null): Date | null {
  if (!v) return null;
  let m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (m) return israelTime(+m[3], +m[2], +m[1]);
  m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return israelTime(+m[1], +m[2], +m[3]);
  return null;
}

function guessDestination(name: string) {
  if (/ישראל/.test(name)) return "ISRAEL";
  return DESTINATIONS.find((d) => name.includes(d.label))?.key ?? "ISRAEL";
}

export async function resolveTrip(item: LineItem) {
  const name = item.name.trim();
  const found = await db.trip.findFirst({ where: { OR: [{ internalName: name }, { publicName: name }] } });
  if (found) return found;
  return db.trip.create({
    data: { internalName: name, publicName: name, destination: guessDestination(name), tripType: "TREKKING", effortLevel: "03" },
  });
}

async function resolveDeparture(tripId: string, item: LineItem, startDate: Date) {
  const existing = await db.departure.findFirst({
    where: { tripId, startDate: { gte: startDate, lt: addDays(startDate, 1) } },
    orderBy: { createdAt: "asc" },
  });
  if (existing) return existing;
  const externalId = `woo-${item.product_id}-${israelDateKey(startDate)}`;
  const price = Math.round(Number(item.price ?? 0)) || 0;
  const dep = await db.departure.upsert({ where: { externalId }, create: { tripId, startDate, price, externalId }, update: {} });
  await syncDepartureStatus(dep.id);
  return dep;
}

const lineTotal = (item: LineItem) => Math.round(Number(item.total ?? 0) + Number(item.total_tax ?? 0));

async function handle(order: WooOrder) {
  const status = order.status;
  const items = order.line_items ?? [];
  const label = `הזמנה באתר #${order.number ?? order.id}`;
  if (status === "checkout-draft") return { skipped: "draft" };

  // Idempotency: one timeline entry per (Woo order, status)
  const seen = await db.interaction.findMany({
    where: { meta: { path: ["wooOrderId"], equals: order.id } },
    select: { customerId: true, meta: true },
    orderBy: { createdAt: "asc" },
  });
  if (seen.some((i) => (i.meta as { wooStatus?: string } | null)?.wooStatus === status)) return { skipped: "already processed" };

  let customerId = seen[0]?.customerId;
  let inquiryId: string | undefined;
  const firstTrip = items[0] ? await resolveTrip(items[0]) : null;

  if (!customerId) {
    const b = order.billing ?? {};
    if (!s(b.phone) && !s(b.email)) throw new Error("no phone or email on the order");
    const { customer, inquiry } = await intakeLead({
      firstName: s(b.first_name) ?? "ללא שם",
      lastName: s(b.last_name) ?? "",
      phone: s(b.phone),
      email: s(b.email),
      city: s(b.city),
      source: "WEBSITE_FORM",
      sourceDetail: label,
      message: s(order.customer_note),
      tripId: firstTrip?.id ?? null,
      silent: true,
    });
    customerId = customer.id;
    inquiryId = inquiry.id;
  }

  const results: unknown[] = [];
  const woo = travelersFromWooMeta(order.meta_data);
  let travelersSaved = false;
  for (const item of items) {
    const externalId = `woo-${order.id}-${item.id}`;
    const existing = await db.order.findUnique({ where: { externalId } });

    if (CANCEL.includes(status)) {
      if (existing && existing.status !== "CANCELED") {
        await cancelOrder(existing.id, null);
        results.push({ orderId: existing.id, canceled: true });
      }
      if (existing && status === "refunded" && existing.paidAmount !== 0) {
        await db.order.update({ where: { id: existing.id }, data: { paidAmount: 0 } });
      }
      continue;
    }
    if (!PAID.includes(status) && !HOLD.includes(status)) continue; // pending: lead only

    const crmStatus = PAID.includes(status) ? "CONFIRMED" : "PENDING";
    const total = lineTotal(item);
    const paidAmount = PAID.includes(status) ? total : 0;

    if (existing) {
      if (existing.status !== "COMPLETED" && (existing.status !== crmStatus || existing.paidAmount !== paidAmount)) {
        await db.order.update({ where: { id: existing.id }, data: { status: crmStatus, paidAmount } });
        await syncDepartureStatus(existing.departureId);
        results.push({ orderId: existing.id, updated: crmStatus });
      }
      continue;
    }

    const startDate = parseDepartureDate(metaValue(item, "departure_date"));
    if (!startDate) {
      await logInteraction({
        customerId,
        inquiryId,
        type: "SYSTEM",
        body: `${label}: לא נמצא תאריך יציאה עבור "${item.name}" – יש לשבץ ידנית`,
        important: true,
        automatic: true,
      });
      results.push({ item: item.id, error: "missing departure_date" });
      continue;
    }
    const trip = items[0] === item && firstTrip ? firstTrip : await resolveTrip(item);
    const dep = await resolveDeparture(trip.id, item, startDate);
    const created = await createOrder({
      customerId,
      departureId: dep.id,
      inquiryId,
      participants: Number(item.quantity) || 1,
      totalAmount: total,
      paidAmount,
      status: crmStatus,
      channel: "WEBSITE",
      specialRequests: s(order.customer_note),
      formData: { wooOrderId: order.id, wooOrderNumber: order.number ?? null, wooStatus: status, payment: order.payment_method_title ?? null, currency: order.currency ?? null },
      flightBooking: woo.flightBooking,
      externalId,
      force: true,
    });
    results.push({ orderId: created.id, orderNumber: created.number });
    if (!travelersSaved && woo.travelers.length) {
      travelersSaved = true;
      try {
        const n = await saveOrderTravelers({
          orderId: created.id,
          buyerId: customerId,
          travelers: woo.travelers,
          emergencyName: woo.emergencyName,
          emergencyPhone: woo.emergencyPhone,
        });
        results.push({ orderId: created.id, travelers: n });
      } catch (e) {
        results.push({ orderId: created.id, travelersError: e instanceof Error ? e.message : String(e) });
      }
    }
  }

  await logInteraction({
    customerId,
    inquiryId,
    type: "SYSTEM",
    body: `${label} (ווקומרס): סטטוס ${status}`,
    meta: { wooOrderId: order.id, wooStatus: status },
    automatic: true,
  });
  return { customerId, results };
}

// WooCommerce fires "created" and "updated" almost together, and the website forwards the same order:
// handle one order at a time (single replica).
const locks = new Map<number, Promise<unknown>>();
function serialized<T>(key: number, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  locks.set(key, next);
  next.finally(() => locks.get(key) === next && locks.delete(key)).catch(() => {});
  return next;
}

export function handleWooOrder(order: WooOrder) {
  return serialized(order.id, () => handle(order));
}
