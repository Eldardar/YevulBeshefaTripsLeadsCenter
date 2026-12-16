"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import { fail, int, ok, str, type ActionState } from "@/lib/action";
import { cancelOrder, completeDeparture, createOrder, syncDepartureStatus } from "@/lib/services/orders";
import { logInteraction } from "@/lib/services/timeline";
import { labelOf, DOCUMENT_KINDS } from "@/lib/constants";
import { parseLocalInput } from "@/lib/time";
import { createPaymentLink } from "@/lib/services/payments";
import { MAX_DOCUMENT_BYTES, detectFileType, travelerSlots } from "@/lib/documents";
import { ensureUploadLink, sendUploadLink } from "@/lib/services/documents";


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
  if (file.size > MAX_DOCUMENT_BYTES) return fail("הקובץ גדול מ-10MB");
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { travelers: { orderBy: { position: "asc" } } } });
  const slots = travelerSlots(order);
  const who = str(fd, "traveler");
  const slot = slots.length === 1 ? slots[0] : slots.find((s) => String(s.no) === who);
  if (!slot && who !== "ALL") return fail("יש לבחור של מי המסמך");
  const data = Buffer.from(await file.arrayBuffer());
  await db.document.create({
    data: {
      orderId,
      kind,
      fileName: file.name,
      mimeType: detectFileType(data)?.mime ?? "application/octet-stream",
      size: file.size,
      data,
      travelerNo: slot?.no ?? null,
      uploadedById: user.id,
    },
  });
  await logInteraction({ customerId: order.customerId, inquiryId: order.inquiryId, type: "DOCUMENT", direction: "IN", body: `התקבל מסמך: ${labelOf(DOCUMENT_KINDS, kind)} (${slot ? slot.name : "כל הנוסעים"} · ${file.name}) להזמנה #${order.number}`, authorId: user.id });
  revalidatePath(`/customers/${order.customerId}`);
  revalidatePath("/control");
  return ok("המסמך הועלה");
}

export async function deleteDocument(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const doc = await db.document.delete({ where: { id: str(fd, "id")! }, select: { kind: true, fileName: true, order: true } });
  await logInteraction({ customerId: doc.order.customerId, inquiryId: doc.order.inquiryId, type: "DOCUMENT", body: `נמחק מסמך: ${labelOf(DOCUMENT_KINDS, doc.kind)} (${doc.fileName}) מהזמנה #${doc.order.number}`, authorId: user.id });
  revalidatePath(`/customers/${doc.order.customerId}`);
  revalidatePath("/control");
  return ok();
}

/** A rep checked a file the customer sent: approve it, or ask for it again with a reason the customer will see. */
export async function reviewDocument(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const approve = str(fd, "decision") === "APPROVED";
  const reason = str(fd, "reason")?.slice(0, 300) ?? null;
  if (!approve && !reason) return fail("יש לכתוב ללקוח מה לתקן");
  const doc = await db.document.update({
    where: { id: str(fd, "id")! },
    data: { status: approve ? "APPROVED" : "REJECTED", rejectReason: approve ? null : reason },
    select: { fileName: true, order: true },
  });
  await logInteraction({ customerId: doc.order.customerId, inquiryId: doc.order.inquiryId, type: "DOCUMENT", body: approve ? `אושר מסמך: ${doc.fileName}` : `נדחה מסמך: ${doc.fileName}. ${reason}`, authorId: user.id });
  revalidatePath(`/customers/${doc.order.customerId}`);
  revalidatePath("/control");
  return ok();
}

// ── Personal upload link ──

export async function createUploadLinkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const orderId = str(fd, "orderId")!;
  try {
    await ensureUploadLink(orderId, user.id);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "שגיאה ביצירת הקישור");
  }
  const { customerId } = await db.order.findUniqueOrThrow({ where: { id: orderId }, select: { customerId: true } });
  revalidatePath(`/customers/${customerId}`);
  return ok();
}

export async function sendUploadLinkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const orderId = str(fd, "orderId")!;
  const error = await sendUploadLink(orderId, user);
  const { customerId } = await db.order.findUniqueOrThrow({ where: { id: orderId }, select: { customerId: true } });
  revalidatePath(`/customers/${customerId}`);
  return error ? fail(error) : ok("הקישור נשלח בווצאפ");
}

export async function cancelUploadLinkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireUser();
  const link = await db.uploadLink.delete({ where: { orderId: str(fd, "orderId")! }, select: { order: { select: { customerId: true } } } });
  revalidatePath(`/customers/${link.order.customerId}`);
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
  const data = {
    tripId: str(fd, "tripId")!,
    startDate,
    endDate: parseLocalInput(str(fd, "endDate")),
    capacity: int(fd, "capacity") ?? 20,
    price: int(fd, "price") ?? 0,
    guideName: str(fd, "guideName"),
    guideNote: str(fd, "guideNote"),
    currency: ["₪", "$", "€"].includes(str(fd, "currency") ?? "") ? str(fd, "currency")! : "₪",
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
  return ok("התאריך נשמר");
}

export async function completeDepartureAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = str(fd, "departureId")!;
  const n = await completeDeparture(id, user.id);
  revalidatePath("/trips");
  return ok(`${n} הזמנות סומנו כ"חזר מטיול"`);
}
