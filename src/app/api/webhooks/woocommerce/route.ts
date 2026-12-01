import { NextResponse, type NextRequest } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { s } from "@/lib/webhooks";
import { intakeLead } from "@/lib/services/leads";
import { cancelOrder, createOrder, syncDepartureStatus } from "@/lib/services/orders";
import { logInteraction } from "@/lib/services/timeline";
import { DESTINATIONS } from "@/lib/constants";
import { addDays, israelDateKey, israelTime } from "@/lib/time";

/**
 * WooCommerce "Order created" / "Order updated" webhook (WooCommerce → Settings → Advanced → Webhooks).
 * Auth: WooCommerce signs the raw body with the webhook secret (header x-wc-webhook-signature),
 * which must equal WOOCOMMERCE_WEBHOOK_SECRET.
 *
 * Each product is a trip; the trip date comes from the line item meta `departure_date` (DD/MM/YYYY).
 *  - pending                         → lead only (started checkout, not paid yet)
 *  - processing / completed / part-paid* → confirmed order, paid in full
 *  - on-hold / j5                     → pending order (seat held, not paid)
 *  - cancelled / refunded / failed    → cancels the CRM order, if one exists
 *
 * Always answers 200 once the signature is valid: WooCommerce disables a webhook after repeated failures,
 * so processing problems are recorded in the webhook log instead.
 */

const PAID = ["processing", "completed", "part-paid", "part-paid-auto"];
const HOLD = ["on-hold", "j5"];
const CANCEL = ["cancelled", "refunded", "failed"];

type Meta = { key?: string; value?: unknown; display_key?: string; display_value?: unknown };
type LineItem = { id: number; name: string; product_id: number; quantity: number; total?: string; total_tax?: string; price?: number | string; meta_data?: Meta[] };
type WooOrder = {
  id: number;
  number?: string;
  status: string;
  currency?: string;
  customer_note?: string;
  payment_method_title?: string;
  billing?: { first_name?: string; last_name?: string; phone?: string; email?: string; city?: string };
  line_items?: LineItem[];
};

function validSignature(raw: string, given: string | null) {
  const secret = process.env.WOOCOMMERCE_WEBHOOK_SECRET;
  if (!secret || !given) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(raw, "utf8").digest("base64"));
  const got = Buffer.from(given);
  return expected.length === got.length && timingSafeEqual(expected, got);
}

// WooCommerce fires "created" and "updated" almost together; handle one order at a time (single replica).
const locks = new Map<number, Promise<unknown>>();
function serialized<T>(key: number, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  locks.set(key, next);
  next.finally(() => locks.get(key) === next && locks.delete(key)).catch(() => {});
  return next;
}

function metaValue(item: LineItem, key: string) {
  const m = item.meta_data?.find((x) => x.key === key || x.display_key === key);
  return m ? s(m.value ?? m.display_value) : null;
}

// "03/11/2026" (DD/MM/YYYY) or "2026-11-03" → Israel midnight
function parseDepartureDate(v: string | null): Date | null {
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

async function resolveTrip(item: LineItem) {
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
      externalId,
      force: true,
    });
    results.push({ orderId: created.id, orderNumber: created.number });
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

export async function POST(req: NextRequest) {
  const raw = await req.text();
  // Delivery test WooCommerce sends when the webhook is saved
  if (/^webhook_id=\d+$/.test(raw.trim())) return NextResponse.json({ ok: true, ping: true });
  if (!validSignature(raw, req.headers.get("x-wc-webhook-signature"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let order: WooOrder;
  try {
    order = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false, error: "invalid body" });
  }
  if (!order?.id || !order.status) return NextResponse.json({ ok: true, skipped: "not an order" });

  try {
    const result = await serialized(order.id, () => handle(order));
    await db.webhookLog.create({ data: { endpoint: "woocommerce", payload: order as object, ok: true } });
    return NextResponse.json({ ok: true, ...(result as object) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db.webhookLog.create({ data: { endpoint: "woocommerce", payload: order as object, ok: false, error: msg } });
    return NextResponse.json({ ok: false, error: msg });
  }
}
