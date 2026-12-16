import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { s } from "../webhooks";
import { emailKey, phoneKey } from "../phone";
import { getSettings } from "../settings";
import { addDays, addMinutes } from "../time";
import { nextWorkingTime } from "../workhours";
import { travelersFromWooMeta } from "../travelers";
import { intakeLead } from "./leads";
import { logInteraction } from "./timeline";
import { createTask } from "./tasks";
import { findTripByName } from "./trips";
import { customerName, notify } from "./notifications";
import { handleWooOrder, parseDepartureDate, type WooOrder } from "./woocommerce";

/**
 * The website's registration ("הירשמו עכשיו" → /checkout/), step by step. WordPress sends:
 *  - { kind: "step", token, step, stepLabel, productName, departureDate, fields }  on every "המשך"
 *  - { kind: "order", token, order }                                              when the order is placed / changes status
 * The first step with a phone or email opens the lead (without the usual "new lead" call task); a registration
 * that stops for STALL_MINUTES without an order gets a follow-up task instead.
 */

export const STALL_MINUTES = 30;

// Passport details are sent only with the order, never with a step
const PASSPORT_FIELD = /^passenger_(passport_|surname_english|firstname_english|gender|dob)|^agree$/;

export function stepFields(raw: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = k.replace(/\[\]$/, "");
    if (!/^[a-z0-9_]{1,60}$/i.test(key) || PASSPORT_FIELD.test(key)) continue;
    if (Array.isArray(v)) out[key] = v.slice(0, 20).map((x) => (typeof x === "string" ? x.slice(0, 1000) : x));
    else if (typeof v === "string") out[key] = v.slice(0, 1000);
    else if (typeof v === "number" || typeof v === "boolean") out[key] = v;
  }
  return out;
}

const validToken = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_-]{8,100}$/.test(v) ? v : null);

async function findDeparture(tripId: string | undefined, date: Date | null) {
  if (!tripId || !date) return null;
  return db.departure.findFirst({ where: { tripId, startDate: { gte: date, lt: addDays(date, 1) } }, orderBy: { createdAt: "asc" } });
}

export async function recordCheckoutStep(body: Record<string, unknown>) {
  const token = validToken(body.token);
  if (!token) throw new Error("token is required");
  const step = Math.min(Math.max(Math.round(Number(body.step) || 1), 1), 10);
  const stepLabel = (s(body.stepLabel) ?? "").slice(0, 100);
  const tripName = (s(body.productName) ?? "").slice(0, 200);
  const departureDate = (s(body.departureDate) ?? "").slice(0, 20);
  const fields = stepFields(body.fields);
  const f = (k: string) => s(fields[k])?.slice(0, 120) ?? null;

  let existing = await db.checkoutProgress.findUnique({ where: { token } });
  if (existing?.completedAt) return { token, completed: true };

  let customerId = existing?.customerId ?? null;
  let inquiryId = existing?.inquiryId ?? null;
  const trip = await findTripByName(tripName || existing?.tripName || null);
  const dep = await findDeparture(trip?.id, parseDepartureDate(departureDate || existing?.departureDate || null));

  const phone = f("billing_phone");
  const email = f("billing_email");
  let opened = false;
  let switched = false;
  // Same browser tab, different person (a second registration, or someone booking for another): neither the
  // phone nor the email belongs to the customer this registration was tied to, so it starts afresh for them
  if (customerId && (phone || email)) {
    const tied = await db.customer.findUnique({ where: { id: customerId }, select: { phoneKeys: true, emailKeys: true } });
    const pk = phoneKey(phone);
    const ek = emailKey(email);
    const same = !tied || (pk && tied.phoneKeys.includes(pk)) || (ek && tied.emailKeys.includes(ek)) || (!pk && !ek);
    if (!same) {
      // The first person keeps their unfinished registration (and its follow-up) under a retired token
      await db.checkoutProgress.update({ where: { token }, data: { token: `${token}~${Date.now().toString(36)}` } });
      existing = null;
      customerId = null;
      inquiryId = null;
      switched = true;
    }
  }
  if (!customerId && (phone || email)) {
    const { customer, inquiry } = await intakeLead({
      firstName: f("billing_first_name") ?? "ללא שם",
      lastName: f("billing_last_name") ?? "",
      phone,
      email,
      source: "WEBSITE_FORM",
      sourceDetail: ["אתר · התחיל/ה הרשמה לטיול", tripName, departureDate].filter(Boolean).join(" · "),
      tripId: trip?.id ?? null,
      silent: true,
      deferFollowUp: true,
    });
    customerId = customer.id;
    inquiryId = inquiry.id;
    opened = true;
  }

  // The trip became known only after the lead was opened (e.g. it was added to the CRM meanwhile)
  if (!opened && inquiryId && trip && existing?.tripId !== trip.id) {
    await db.inquiry.update({ where: { id: inquiryId }, data: { trips: { connect: { id: trip.id } } } });
  }

  // The date goes on the inquiry once, when it is first reported: a rep's later edit isn't overwritten
  if (inquiryId && departureDate && (opened || existing?.departureDate !== departureDate)) {
    const inq = await db.inquiry.findUnique({ where: { id: inquiryId }, select: { specificDates: true } });
    if (inq && !inq.specificDates?.includes(departureDate)) {
      await db.inquiry.update({ where: { id: inquiryId }, data: { specificDates: [inq.specificDates?.trim(), departureDate].filter(Boolean).join(", ") } });
    }
  }

  // The buyer's own extra details (contact for emergencies, second phone / email): fill what's missing
  if (customerId) {
    const c = await db.customer.findUnique({ where: { id: customerId } });
    if (c) {
      const data: Prisma.CustomerUpdateInput = {};
      if (f("emergency_name")) data.emergencyName = f("emergency_name");
      if (f("emergency_phone")) data.emergencyPhone = f("emergency_phone");
      if (f("billing_home_phone") && !c.landline) data.landline = f("billing_home_phone");
      if (f("billing_additional_email") && !c.email2 && f("billing_additional_email")!.toLowerCase() !== c.email1?.toLowerCase()) data.email2 = f("billing_additional_email");
      // Food / medical of a traveler who is the buyer
      const w = travelersFromWooMeta(Object.entries(fields).map(([key, value]) => ({ key, value })));
      const me = w.travelers.find((t) => t.firstName === c.firstName && (!c.lastName || t.lastName === c.lastName));
      if (me?.food) data.foodPreference = me.food;
      if (me?.medical) data.medicalNotes = me.medical;
      if (Object.keys(data).length) await db.customer.update({ where: { id: c.id }, data });
    }
  }

  const reached = Math.max(existing?.step ?? 0, step);
  const progress = await db.checkoutProgress.upsert({
    where: { token },
    create: {
      token,
      customerId,
      inquiryId,
      tripId: trip?.id ?? null,
      departureId: dep?.id ?? null,
      tripName,
      departureDate,
      step,
      stepLabel,
      data: fields as Prisma.InputJsonValue,
    },
    update: {
      customerId,
      inquiryId,
      data: { ...((existing?.data as Record<string, unknown> | null) ?? {}), ...fields } as Prisma.InputJsonValue,
      tripId: trip?.id ?? existing?.tripId ?? null,
      departureId: dep?.id ?? existing?.departureId ?? null,
      ...(tripName ? { tripName } : {}),
      ...(departureDate ? { departureDate } : {}),
      step: reached,
      ...(step >= (existing?.step ?? 0) ? { stepLabel } : {}),
    },
  });

  if (customerId && (opened || switched || !existing?.customerId)) {
    const where = [tripName, departureDate].filter(Boolean).join(" ");
    await logInteraction({
      customerId,
      inquiryId,
      type: "SYSTEM",
      body: `התחיל/ה הרשמה באתר: ${where}`,
      meta: { checkoutToken: token },
      automatic: true,
    });
    // Seen at once in the notification center, for new and existing customers alike (no task until it stalls)
    const c = await db.customer.findUnique({ where: { id: customerId }, select: { id: true, firstName: true, lastName: true, ownerId: true } });
    if (c) {
      const inquiry = inquiryId ? await db.inquiry.findUnique({ where: { id: inquiryId }, select: { ownerId: true } }) : null;
      for (const userId of await registrationRecipients(inquiry?.ownerId ?? c.ownerId)) {
        await notify({
          userId,
          type: "NEW_LEAD",
          title: `${opened ? "ליד חדש התחיל" : "לקוח/ה קיים/ת התחיל/ה"} הרשמה באתר: ${customerName(c)}`,
          body: where,
          link: `/customers/${c.id}`,
          customerId: c.id,
        });
      }
    }
  }
  return { token, customerId, step: progress.step, opened };
}

export async function recordCheckoutOrder(body: Record<string, unknown>) {
  const order = body.order as WooOrder | undefined;
  if (!order || typeof order !== "object" || !order.id || !order.status) throw new Error("order is required");
  const token = validToken(body.token);
  const result = (await handleWooOrder(order)) as { customerId?: string; results?: { orderId?: string }[]; skipped?: string };

  if (token && result.customerId) {
    const crmOrderId = result.results?.find((r) => r.orderId)?.orderId ?? null;
    const progress = await db.checkoutProgress.findUnique({ where: { token } });
    const reachedPayment = { step: 10, stepLabel: `הזמנה #${order.number ?? order.id} נוצרה באתר, ממתינה לתשלום` };
    if (progress && !progress.completedAt) {
      if (crmOrderId) {
        await db.checkoutProgress.update({ where: { token }, data: { customerId: result.customerId, orderId: crmOrderId, completedAt: new Date(), stepLabel: "ההזמנה הושלמה" } });
        if (progress.taskId) await db.task.updateMany({ where: { id: progress.taskId, status: "OPEN" }, data: { status: "DONE", doneAt: new Date() } });
      } else if (order.status === "pending") {
        await db.checkoutProgress.update({ where: { token }, data: { customerId: result.customerId, ...reachedPayment } });
      }
    } else if (!progress && !crmOrderId && order.status === "pending") {
      // The order arrived without its steps (e.g. JavaScript blocked): still follow it up if it is never paid
      await db.checkoutProgress.create({
        data: { token, customerId: result.customerId, tripName: order.line_items?.[0]?.name ?? "", ...reachedPayment },
      });
    }
  }
  return result;
}

// The rep in charge, or every active admin when nobody is
async function registrationRecipients(repId: string | null | undefined): Promise<string[]> {
  if (repId) return [repId];
  const admins = await db.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } });
  return admins.map((a) => a.id);
}

// Registrations that stopped: one follow-up task each, for the inquiry's (or customer's) rep
export async function processStalledCheckouts(now = new Date()) {
  const stalled = await db.checkoutProgress.findMany({
    where: {
      completedAt: null,
      followUpAt: null,
      customerId: { not: null },
      updatedAt: { lt: addMinutes(now, -STALL_MINUTES), gt: addDays(now, -7) },
    },
    include: { customer: true },
    take: 50,
  });
  if (stalled.length === 0) return 0;
  const settings = await getSettings();
  let created = 0;
  for (const p of stalled) {
    const c = p.customer!;
    // Registered some other way meanwhile (phone, a second try on the site)
    const ordered = p.departureId
      ? await db.order.findFirst({ where: { customerId: c.id, departureId: p.departureId, status: { not: "CANCELED" } }, select: { id: true } })
      : null;
    if (ordered) {
      await db.checkoutProgress.update({ where: { id: p.id }, data: { followUpAt: now } });
      continue;
    }
    const inquiry = p.inquiryId ? await db.inquiry.findUnique({ where: { id: p.inquiryId } }) : null;
    const assigneeId = inquiry?.ownerId ?? c.ownerId;
    const where = [p.tripName, p.departureDate].filter(Boolean).join(" ");
    const note = `הרשמה באתר שלא הושלמה${where ? `: ${where}` : ""} – נעצר/ה ב"${p.stepLabel || `שלב ${p.step}`}"`;
    const task = await createTask({
      customerId: c.id,
      inquiryId: inquiry?.id ?? null,
      assigneeId,
      dueAt: nextWorkingTime(now, settings),
      note,
      automatic: true,
    });
    await logInteraction({ customerId: c.id, inquiryId: inquiry?.id, type: "SYSTEM", body: note, important: true, automatic: true, meta: { checkoutToken: p.token } });
    for (const userId of await registrationRecipients(assigneeId)) {
      await notify({
        userId,
        type: "NEW_LEAD",
        title: `הרשמה באתר שלא הושלמה: ${customerName(c)}`,
        body: note,
        link: `/customers/${c.id}`,
        customerId: c.id,
      });
    }
    await db.checkoutProgress.update({ where: { id: p.id }, data: { followUpAt: now, taskId: task.id } });
    created++;
  }
  return created;
}
