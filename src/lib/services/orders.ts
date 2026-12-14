import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { formatDate } from "../time";
import { logInteraction } from "./timeline";
import { setInquiryStatus } from "./status";
import { addToAutoList, removeFromAutoList, AUTO_LISTS } from "./lists";
import { customerName, notify } from "./notifications";

export async function seatsTaken(departureId: string) {
  const agg = await db.order.aggregate({
    where: { departureId, status: { not: "CANCELED" } },
    _sum: { participants: true },
  });
  return agg._sum.participants ?? 0;
}

async function refreshDepartureStatus(departureId: string) {
  const dep = await db.departure.findUniqueOrThrow({ where: { id: departureId } });
  if (dep.status !== "OPEN" && dep.status !== "SOLD_OUT") return;
  const taken = await seatsTaken(departureId);
  const status = taken >= dep.capacity ? "SOLD_OUT" : "OPEN";
  if (status !== dep.status) await db.departure.update({ where: { id: departureId }, data: { status } });
}

export async function createOrder(input: {
  customerId: string;
  departureId: string;
  participants: number;
  participantNames?: string | null;
  totalAmount: number;
  paidAmount?: number;
  status?: string;
  channel: "PHONE" | "WEBSITE";
  specialRequests?: string | null;
  inquiryId?: string | null;
  formData?: Prisma.InputJsonValue;
  flightBooking?: string | null;
  externalId?: string | null;
  createdById?: string | null;
  // Already paid elsewhere (e.g. WooCommerce): record it even if the date is full / closed
  force?: boolean;
}) {
  const dep = await db.departure.findUniqueOrThrow({ where: { id: input.departureId }, include: { trip: true } });
  if (!input.force && (dep.status === "CANCELED" || dep.status === "COMPLETED")) throw new Error("לא ניתן להירשם לתאריך זה");
  const taken = await seatsTaken(dep.id);
  if (!input.force && taken + input.participants > dep.capacity) {
    throw new Error(`אין מספיק מקומות פנויים (נותרו ${Math.max(0, dep.capacity - taken)})`);
  }

  // Attach to the given inquiry, or the customer's latest open one
  const inquiry = input.inquiryId
    ? await db.inquiry.findUnique({ where: { id: input.inquiryId } })
    : await db.inquiry.findFirst({
        where: { customerId: input.customerId, closedAt: null },
        orderBy: { createdAt: "desc" },
      });

  const order = await db.order.create({
    data: {
      customerId: input.customerId,
      departureId: dep.id,
      inquiryId: inquiry?.id ?? null,
      participants: input.participants,
      participantNames: input.participantNames ?? null,
      totalAmount: input.totalAmount,
      paidAmount: input.paidAmount ?? 0,
      status: input.status ?? "CONFIRMED",
      channel: input.channel,
      specialRequests: input.specialRequests ?? null,
      formData: input.formData,
      flightBooking: input.flightBooking ?? null,
      externalId: input.externalId ?? null,
      createdById: input.createdById ?? null,
    },
  });

  await refreshDepartureStatus(dep.id);
  const label = `${dep.trip.internalName} ${formatDate(dep.startDate)}`;
  await logInteraction({
    customerId: input.customerId,
    inquiryId: inquiry?.id,
    type: "ORDER",
    body: `הזמנה #${order.number}: ${label} · ${input.participants} משתתפים · ₪${input.totalAmount.toLocaleString("he-IL")} (${input.channel === "WEBSITE" ? "רכישה עצמאית באתר" : "רכישה טלפונית"})`,
    important: true,
    automatic: !input.createdById,
    authorId: input.createdById,
  });

  if (inquiry) {
    await db.inquiry.update({ where: { id: inquiry.id }, data: { trips: { connect: { id: dep.tripId } } } });
    await setInquiryStatus(inquiry.id, "REG_NEW", { authorId: input.createdById, automatic: true, reason: "הזמנה חדשה" });
  }

  const customer = await db.customer.findUnique({ where: { id: input.customerId }, select: { firstName: true, lastName: true, ownerId: true } });
  if (customer) {
    await notify({
      userId: customer.ownerId,
      type: "NEW_ORDER",
      title: `הזמנה חדשה #${order.number}: ${customerName(customer)}`,
      body: `${label} · ${input.participants} משתתפים · ₪${input.totalAmount.toLocaleString("he-IL")}${input.channel === "WEBSITE" ? " · באתר" : ""}`,
      link: `/customers/${input.customerId}`,
      customerId: input.customerId,
      actorId: input.createdById,
    });
  }

  const reg = AUTO_LISTS.tripRegistered(dep.tripId, dep.trip.internalName);
  const trav = AUTO_LISTS.departureTravelers(dep.id, label);
  await addToAutoList(reg.key, reg.name, input.customerId);
  await addToAutoList(trav.key, trav.name, input.customerId);
  await removeFromAutoList(AUTO_LISTS.tripInterest(dep.tripId, "").key, input.customerId);
  await removeFromAutoList(AUTO_LISTS.newLeads.key, input.customerId);

  return order;
}

export async function cancelOrder(orderId: string, authorId: string | null) {
  const order = await db.order.update({
    where: { id: orderId },
    data: { status: "CANCELED" },
    include: { departure: { include: { trip: true } } },
  });
  await refreshDepartureStatus(order.departureId);
  await logInteraction({
    customerId: order.customerId,
    inquiryId: order.inquiryId,
    type: "ORDER",
    body: `הזמנה #${order.number} בוטלה`,
    important: true,
    authorId,
  });
  await removeFromAutoList(`departure:${order.departureId}`, order.customerId, authorId);
  if (order.inquiryId) await setInquiryStatus(order.inquiryId, "CLOSED_CANCELED", { authorId, automatic: true });
}

// Trip date finished → travelers become "returned travelers" (מטייל שחזר)
export async function completeDeparture(departureId: string, authorId: string | null) {
  const dep = await db.departure.update({
    where: { id: departureId },
    data: { status: "COMPLETED" },
    include: { trip: true, orders: { where: { status: { in: ["CONFIRMED", "PENDING"] } } } },
  });
  const ret = AUTO_LISTS.tripReturned(dep.tripId, dep.trip.internalName);
  for (const o of dep.orders) {
    await db.order.update({ where: { id: o.id }, data: { status: "COMPLETED" } });
    if (o.inquiryId) await setInquiryStatus(o.inquiryId, "REG_RETURNED", { authorId, automatic: true });
    await addToAutoList(ret.key, ret.name, o.customerId);
  }
  return dep.orders.length;
}

export async function syncDepartureStatus(departureId: string) {
  await refreshDepartureStatus(departureId);
}
