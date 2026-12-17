import { randomBytes } from "node:crypto";
import type { User } from "@prisma/client";
import { db } from "../db";
import { DOCUMENT_KINDS, REQUIRED_DOCUMENTS, labelOf } from "../constants";
import { DOCUMENT_STATUS_SELECT, MAX_DOCUMENT_BYTES, detectFileType, missingDocuments, missingLabel, travelerSlots } from "../documents";
import { whatsappEnabled } from "../messaging/whatsapp";
import { addDays } from "../time";
import { customerName, notify } from "./notifications";
import { renderForCustomer, scheduleMessage, whatsappWindowOpen } from "./outbound";
import { logInteraction } from "./timeline";

const LINK_DAYS = 30;
// Files a customer can send for one order (the link is public, so the total is limited)
const MAX_CUSTOMER_FILES = 100;
const NOTIFY_EVERY_MS = 60 * 60_000;

const appUrl = () => (process.env.APP_URL ?? "http://crm.localhost:3000").replace(/\/$/, "");
export const uploadUrl = (token: string) => `${appUrl()}/upload/${token}`;

const closed = (status: string) => status === "CANCELED" || status === "COMPLETED";

/** The order's upload link, valid for 30 days from now. The same link is renewed each time, so links already sent keep working. */
export async function ensureUploadLink(orderId: string, userId: string | null) {
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } });
  if (closed(order.status)) throw new Error("ההזמנה בוטלה או הסתיימה");
  const expiresAt = addDays(new Date(), LINK_DAYS);
  const current = await db.uploadLink.findUnique({ where: { orderId } });
  // An expired link is replaced, not revived
  const token = current && current.expiresAt > new Date() ? current.token : randomBytes(32).toString("base64url");
  return db.uploadLink.upsert({ where: { orderId }, create: { orderId, token, expiresAt, createdById: userId }, update: { token, expiresAt } });
}

/** The order behind a link, or null when the link is wrong, expired, canceled, or the order is closed. */
export async function orderByUploadToken(token: string) {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const link = await db.uploadLink.findUnique({
    where: { token },
    include: {
      order: {
        include: {
          customer: { select: { id: true, firstName: true, lastName: true, ownerId: true } },
          departure: { select: { startDate: true, trip: { select: { publicName: true, internalName: true } } } },
          ...DOCUMENT_STATUS_SELECT,
          documents: { select: { kind: true, travelerNo: true, status: true, rejectReason: true }, orderBy: { createdAt: "desc" } },
        },
      },
    },
  });
  if (!link || link.expiresAt <= new Date() || closed(link.order.status)) return null;
  return link.order;
}

/** Sends the customer the upload link on WhatsApp with what is still missing. Returns an error for the rep, or null. */
export async function sendUploadLink(orderId: string, user: User): Promise<string | null> {
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { ...DOCUMENT_STATUS_SELECT, departure: { include: { trip: true } } } });
  const missing = missingDocuments(order);
  if (!missing.length) return "כל המסמכים כבר התקבלו";
  let link;
  try {
    link = await ensureUploadLink(orderId, user.id);
  } catch (e) {
    return e instanceof Error ? e.message : "שגיאה ביצירת הקישור";
  }
  // Outside the 24h window WhatsApp accepts only approved templates
  if (whatsappEnabled() && !(await whatsappWindowOpen(order.customerId))) {
    return "חלון השיחה בווצאפ סגור (הלקוח לא כתב ב-24 השעות האחרונות). הקישור מוכן בלשונית המסמכים בכרטיס הלקוח: אפשר להעתיק ולשלוח אותו בדרך אחרת";
  }
  const trip = order.departure.trip.publicName ?? order.departure.trip.internalName;
  const body = await renderForCustomer(
    order.customerId,
    `היי {{שם_פרטי}}, לקראת ${trip} חסרים לנו עדיין: ${missing.map(missingLabel).join(", ")}.\nאפשר לצלם ולהעלות כאן, בקישור אישי ומאובטח:\n${uploadUrl(link.token)}\nהקישור בתוקף ל-${LINK_DAYS} יום. תודה 🙏`,
    user,
  );
  const msg = await scheduleMessage({ customerId: order.customerId, channel: "WHATSAPP", body, createdById: user.id, purpose: "documents-reminder" });
  const sent = await db.outboundMessage.findUnique({ where: { id: msg.id }, select: { status: true, error: true } });
  return sent?.status === "FAILED" ? `השליחה נכשלה: ${sent.error ?? "שגיאה לא ידועה"}` : null;
}

/** Saves a file sent through the upload link. Returns an error for the customer, or null. */
export async function saveCustomerDocument(input: { token: string; kind: string; travelerNo: number | null; file: File }): Promise<string | null> {
  const order = await orderByUploadToken(input.token);
  if (!order) return "הקישור כבר לא בתוקף. כתבו לנו ונשלח קישור חדש";
  if (!REQUIRED_DOCUMENTS.includes(input.kind)) return "סוג מסמך לא מוכר";
  const slots = travelerSlots(order);
  const slot = slots.find((s) => s.no === input.travelerNo);
  // One file for the whole group is fine for insurance or the form, but every traveler has their own passport
  if (!slot && (input.travelerNo != null || input.kind === "PASSPORT")) return "יש לבחור נוסע/ת";
  if (input.file.size === 0) return "הקובץ ריק";
  if (input.file.size > MAX_DOCUMENT_BYTES) return "הקובץ גדול מ-10MB";
  const data = Buffer.from(await input.file.arrayBuffer());
  const type = detectFileType(data);
  if (!type) return "אפשר להעלות רק תמונה (JPG, PNG, HEIC) או PDF";
  if ((await db.document.count({ where: { orderId: order.id, source: "CUSTOMER" } })) >= MAX_CUSTOMER_FILES) return "הועלו יותר מדי קבצים. כתבו לנו ונעזור";

  const label = labelOf(DOCUMENT_KINDS, input.kind);
  const who = slot?.name ?? "כל הנוסעים";
  await db.document.create({
    data: {
      orderId: order.id,
      kind: input.kind,
      travelerNo: slot?.no ?? null,
      // Named by us: the name on the customer's device says nothing useful and can't be trusted
      fileName: `${label} - ${who}.${type.ext}`.replace(/[\\/:*?"<>|\r\n]/g, " "),
      mimeType: type.mime,
      size: data.length,
      data,
      source: "CUSTOMER",
      status: "PENDING",
    },
  });
  await logInteraction({
    customerId: order.customerId,
    inquiryId: order.inquiryId,
    type: "DOCUMENT",
    direction: "IN",
    body: `הלקוח העלה מסמך: ${label} (${who}) להזמנה #${order.number}`,
    automatic: true,
  });

  // One notification for a batch of files
  const userId = order.customer.ownerId ?? order.createdById;
  const link = `/customers/${order.customerId}?tab=documents`;
  const recent = userId && (await db.notification.findFirst({ where: { userId, type: "CUSTOMER_DOCUMENT", link, readAt: null, createdAt: { gte: new Date(Date.now() - NOTIFY_EVERY_MS) } }, select: { id: true } }));
  if (!recent) {
    await notify({
      userId,
      type: "CUSTOMER_DOCUMENT",
      title: `מסמכים חדשים לבדיקה: ${customerName(order.customer)}`,
      body: `הזמנה #${order.number}`,
      link,
      customerId: order.customerId,
    });
  }
  return null;
}
