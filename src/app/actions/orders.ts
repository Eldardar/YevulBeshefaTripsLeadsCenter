"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import { bool, fail, int, ok, str, type ActionState } from "@/lib/action";
import { cleanHtml, safeUrl } from "@/lib/site/sanitize";
import { parseAgreements, parseCheckout } from "@/lib/checkout";
import { cancelOrder, completeDeparture, createOrder, syncDepartureStatus } from "@/lib/services/orders";
import { logInteraction } from "@/lib/services/timeline";
import { labelOf, DOCUMENT_KINDS } from "@/lib/constants";
import { parseLocalInput } from "@/lib/time";
import { createPaymentLink } from "@/lib/services/payments";

const MAX_FILE = 10 * 1024 * 1024;

export async function createOrderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const customerId = str(fd, "customerId")!;
  const departureId = str(fd, "departureId");
  if (!departureId) return fail("יש לבחור תאריך טיול");
  const participants = int(fd, "participants") ?? 1;
  if (participants < 1) return fail("מספר משתתפים לא תקין");
  const dep = await db.departure.findUniqueOrThrow({ where: { id: departureId } });
  try {
    await createOrder({
      customerId,
      departureId,
      participants,
      participantNames: str(fd, "participantNames"),
      totalAmount: int(fd, "totalAmount") ?? dep.price * participants,
      paidAmount: int(fd, "paidAmount") ?? 0,
      status: str(fd, "status") ?? "CONFIRMED",
      channel: (str(fd, "channel") as "PHONE" | "WEBSITE") ?? "PHONE",
      specialRequests: str(fd, "specialRequests"),
      createdById: user.id,
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "שגיאה ביצירת הזמנה");
  }
  revalidatePath(`/customers/${customerId}`);
  revalidatePath("/orders");
  revalidatePath("/trips");
  return ok("ההזמנה נוצרה");
}

export async function updateOrderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = str(fd, "orderId")!;
  const status = str(fd, "status");
  const order = await db.order.findUniqueOrThrow({ where: { id } });
  if (status === "CANCELED" && order.status !== "CANCELED") {
    await cancelOrder(id, user.id);
  } else {
    await db.order.update({
      where: { id },
      data: {
        paidAmount: int(fd, "paidAmount") ?? order.paidAmount,
        totalAmount: int(fd, "totalAmount") ?? order.totalAmount,
        status: status ?? order.status,
        specialRequests: str(fd, "specialRequests"),
        participantNames: str(fd, "participantNames"),
      },
    });
    await logInteraction({ customerId: order.customerId, inquiryId: order.inquiryId, type: "ORDER", body: `הזמנה #${order.number} עודכנה`, authorId: user.id });
    await syncDepartureStatus(order.departureId);
  }
  revalidatePath(`/customers/${order.customerId}`);
  revalidatePath("/orders");
  return ok("ההזמנה עודכנה");
}

export async function createPaymentLinkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const orderId = str(fd, "orderId")!;
  const amount = int(fd, "amount");
  if (!amount || amount <= 0) return fail("יש להזין סכום לחיוב");
  const maxPayments = Math.min(Math.max(int(fd, "maxPayments") ?? 1, 1), 36);
  let customerId: string;
  try {
    const link = await createPaymentLink({ orderId, amount, maxPayments, description: str(fd, "description"), createdById: user.id });
    customerId = (await db.order.findUniqueOrThrow({ where: { id: link.orderId }, select: { customerId: true } })).customerId;
  } catch (e) {
    return fail(e instanceof Error ? e.message : "שגיאה ביצירת קישור תשלום");
  }
  revalidatePath(`/customers/${customerId}`);
  return ok("קישור התשלום נוצר");
}

export async function uploadDocument(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const orderId = str(fd, "orderId")!;
  const kind = str(fd, "kind") ?? "OTHER";
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("יש לבחור קובץ");
  if (file.size > MAX_FILE) return fail("הקובץ גדול מ-10MB");
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
  await db.document.create({
    data: {
      orderId,
      kind,
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      size: file.size,
      data: Buffer.from(await file.arrayBuffer()),
      uploadedById: user.id,
    },
  });
  await logInteraction({ customerId: order.customerId, inquiryId: order.inquiryId, type: "DOCUMENT", direction: "IN", body: `התקבל מסמך: ${labelOf(DOCUMENT_KINDS, kind)} (${file.name}) להזמנה #${order.number}`, authorId: user.id });
  revalidatePath(`/customers/${order.customerId}`);
  revalidatePath("/control");
  return ok("המסמך הועלה");
}

export async function deleteDocument(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const doc = await db.document.delete({ where: { id: str(fd, "id")! }, include: { order: true } });
  revalidatePath(`/customers/${doc.order.customerId}`);
  return ok();
}

// ── Trips & departures (admin) ──

export async function saveTrip(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = str(fd, "id");
  const data = {
    internalName: str(fd, "internalName") ?? "",
    publicName: str(fd, "publicName"),
    destination: str(fd, "destination") ?? "ISRAEL",
    tripType: str(fd, "tripType") ?? "TREKKING",
    effortLevel: str(fd, "effortLevel") ?? "03",
    description: str(fd, "description"),
    url: str(fd, "url"),
    detailsMessage: str(fd, "detailsMessage"),
    active: str(fd, "active") !== "no",
    // Only sent by the edit form (TripTermsFields)
    ...(fd.has("checkoutTerms") ? { checkoutTerms: parseAgreements((parseJson(str(fd, "checkoutTerms")) as { list?: unknown } | null)?.list) as unknown as Prisma.InputJsonValue } : {}),
  };
  if (!data.internalName) return fail("יש להזין שם פנימי");
  if (id) await db.trip.update({ where: { id }, data });
  else await db.trip.create({ data });
  revalidatePath("/trips");
  return ok("הטיול נשמר");
}

export async function saveDeparture(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = str(fd, "id");
  const startDate = parseLocalInput(str(fd, "startDate"));
  if (!startDate) return fail("יש לבחור תאריך יציאה");
  const checkout = parseCheckout(parseJson(str(fd, "checkout")));
  checkout.thankYouUrl = safeUrl(checkout.thankYouUrl);
  checkout.payments.summaryText = cleanHtml(checkout.payments.summaryText);
  for (const f of [checkout.outbound, checkout.inbound]) f.image = safeUrl(f.image);
  const data = {
    tripId: str(fd, "tripId")!,
    startDate,
    endDate: parseLocalInput(str(fd, "endDate")),
    capacity: int(fd, "capacity") ?? 20,
    price: int(fd, "price") ?? 0,
    // What the website's dates table shows
    showOnSite: bool(fd, "showOnSite"),
    guideName: str(fd, "guideName"),
    guideNote: str(fd, "guideNote"),
    // Only priced when the date offers lodging choices (as in WordPress)
    singleSupplement: checkout.hotel ? checkout.singleSupplement : null,
    currency: ["₪", "$", "€"].includes(str(fd, "currency") ?? "") ? str(fd, "currency")! : "₪",
    siteStatus: str(fd, "siteStatus"),
    registerUrl: safeUrl(str(fd, "registerUrl")) || null,
    checkout: checkout as unknown as Prisma.InputJsonValue,
  };
  const dep = id ? await db.departure.update({ where: { id }, data }) : await db.departure.create({ data });
  const status = str(fd, "status");
  if (status === "CANCELED") await db.departure.update({ where: { id: dep.id }, data: { status } });
  else if (status === "OPEN" || status === "SOLD_OUT") {
    await db.departure.update({ where: { id: dep.id }, data: { status: "OPEN" } });
    await syncDepartureStatus(dep.id);
  }
  revalidatePath("/trips");
  revalidatePath(`/trips/${data.tripId}`);
  revalidatePath("/website", "layout");
  return ok("התאריך נשמר");
}

export async function completeDepartureAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = str(fd, "departureId")!;
  const n = await completeDeparture(id, user.id);
  revalidatePath("/trips");
  return ok(`${n} הזמנות סומנו כ"חזר מטיול"`);
}

function parseJson(v: string | null | undefined): unknown {
  try {
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}
