import { db } from "../db";
import { logInteraction } from "./timeline";
import { createPaymentPage, currencyCode, icreditConfig, parseIpn, verifySale } from "../payments/icredit";

const appUrl = () => (process.env.APP_URL ?? "http://crm.localhost:3000").replace(/\/$/, "");

export async function createPaymentLink(input: { orderId: string; amount: number; maxPayments: number; description?: string | null; createdById?: string | null; redirectUrl?: string | null }) {
  const order = await db.order.findUniqueOrThrow({ where: { id: input.orderId }, include: { customer: true, departure: { include: { trip: true } } } });
  if (input.amount <= 0) throw new Error("סכום לא תקין");
  const description = input.description?.trim() || `${order.departure.trip.publicName || order.departure.trip.internalName} · הזמנה #${order.number}`;

  // The id is needed inside the IPN URL before iCredit returns its tokens, so create the row first
  const id = crypto.randomUUID().replace(/-/g, "");
  const page = await createPaymentPage({
    amount: input.amount,
    description,
    currency: currencyCode(order.departure.currency),
    maxPayments: input.maxPayments,
    firstName: order.customer.firstName,
    lastName: order.customer.lastName,
    email: order.customer.email1,
    phone: order.customer.mobile1 ?? order.customer.mobile2,
    linkId: id,
    orderNumber: order.number,
    ipnUrl: `${appUrl()}/api/webhooks/icredit?link=${id}`,
    redirectUrl: input.redirectUrl || process.env.ICREDIT_REDIRECT_URL || process.env.SITE_URL,
  });
  const link = await db.paymentLink.create({
    data: {
      id,
      orderId: order.id,
      amount: input.amount,
      description,
      maxPayments: input.maxPayments,
      url: page.url,
      privateToken: page.privateToken,
      publicToken: page.publicToken,
      createdById: input.createdById ?? null,
    },
  });
  await logInteraction({
    customerId: order.customerId,
    inquiryId: order.inquiryId,
    type: "ORDER",
    direction: "OUT",
    body: `נוצר קישור תשלום באשראי ₪${input.amount.toLocaleString("he-IL")} להזמנה #${order.number}`,
    authorId: input.createdById ?? null,
  });
  return link;
}

/**
 * Handles an iCredit IPN. Idempotent: iCredit resends when it doesn't get a fast 200,
 * and a sale is credited to the order only once (status guard + unique saleId).
 */
export async function handleIcreditIpn(body: Record<string, unknown>, linkParam: string | null) {
  const ipn = parseIpn(body);
  if (ipn.groupToken && ipn.groupToken !== icreditConfig().groupToken) throw new Error("GroupPrivateToken mismatch");
  const linkId = ipn.linkId ?? linkParam;
  const link =
    (linkId ? await db.paymentLink.findUnique({ where: { id: linkId }, include: { order: true } }) : null) ??
    (ipn.saleId ? await db.paymentLink.findUnique({ where: { saleId: ipn.saleId }, include: { order: true } }) : null);
  if (!link) throw new Error(`payment link not found (${linkId ?? ipn.saleId ?? "-"})`);
  if (link.status === "PAID") return { linkId: link.id, duplicate: true };

  if (!ipn.approved) {
    await db.paymentLink.update({ where: { id: link.id }, data: { lastError: ipn.error ?? "ניסיון חיוב נכשל" } });
    return { linkId: link.id, failed: true };
  }
  if (!ipn.saleId) throw new Error("IPN without SaleId");
  // Verify against OUR amount, never the one in the IPN
  if (!(await verifySale(ipn.saleId, link.amount))) throw new Error(`Verify failed for sale ${ipn.saleId}`);

  const credited = await db.$transaction(async (tx) => {
    const { count } = await tx.paymentLink.updateMany({
      where: { id: link.id, status: "PENDING" },
      data: {
        status: "PAID",
        saleId: ipn.saleId,
        paidAt: new Date(),
        numPayments: ipn.numPayments,
        cardLast4: ipn.cardLast4,
        authNumber: ipn.authNumber,
        documentUrl: ipn.documentUrl,
        documentNum: ipn.documentNum,
        lastError: null,
      },
    });
    if (count === 0) return false;
    await tx.order.update({
      where: { id: link.orderId },
      data: { paidAmount: { increment: link.amount }, ...(link.order.status === "PENDING" ? { status: "CONFIRMED" } : {}) },
    });
    return true;
  });
  if (!credited) return { linkId: link.id, duplicate: true };

  const details = [ipn.cardLast4 && `כרטיס ****${ipn.cardLast4}`, ipn.numPayments && ipn.numPayments > 1 && `${ipn.numPayments} תשלומים`, ipn.documentNum && `מסמך ${ipn.documentNum}`]
    .filter(Boolean)
    .join(" · ");
  await logInteraction({
    customerId: link.order.customerId,
    inquiryId: link.order.inquiryId,
    type: "ORDER",
    direction: "IN",
    body: `התקבל תשלום באשראי ₪${link.amount.toLocaleString("he-IL")} להזמנה #${link.order.number}${details ? ` (${details})` : ""}`,
    meta: ipn.documentUrl ? { documentUrl: ipn.documentUrl } : undefined,
    important: true,
    automatic: true,
  });
  return { linkId: link.id, paid: true };
}
