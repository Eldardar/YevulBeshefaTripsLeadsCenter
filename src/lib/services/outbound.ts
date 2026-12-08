import type { Customer, Prisma, User } from "@prisma/client";
import { db } from "../db";
import { getProvider } from "../messaging/provider";
import { renderTemplate } from "../templates";
import { getSettings } from "../settings";
import { formatPhone, whatsappLink } from "../phone";
import { logInteraction } from "./timeline";
import { SERVICE_WINDOW_MS } from "../messaging/whatsapp-common";

/** Last time the customer wrote to us on WhatsApp (opens Meta's 24h free-form window). */
export async function lastWhatsappInbound(customerId: string) {
  const last = await db.interaction.findFirst({
    where: { customerId, type: "WHATSAPP", direction: "IN" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return last?.createdAt ?? null;
}

export async function whatsappWindowOpen(customerId: string) {
  const last = await lastWhatsappInbound(customerId);
  return !!last && Date.now() - last.getTime() < SERVICE_WINDOW_MS;
}

export async function templateVars(
  customer: Pick<Customer, "firstName" | "lastName" | "ownerId">,
  extra: Record<string, string | null | undefined> = {},
  rep?: Pick<User, "name" | "phone"> | null,
) {
  const s = await getSettings();
  const owner = rep ?? (customer.ownerId ? await db.user.findUnique({ where: { id: customer.ownerId } }) : null);
  return {
    שם_פרטי: customer.firstName,
    שם_מלא: `${customer.firstName} ${customer.lastName}`.trim(),
    שם_נציג: owner?.name ?? "",
    טלפון_נציג: formatPhone(owner?.phone),
    חברה: s.companyName,
    ווצאפ_חברה: formatPhone(s.whatsappNumber),
    קישור_ווצאפ: whatsappLink(s.whatsappNumber) ?? "",
    קישור_שאלון: s.questionnaireUrl,
    קישור_קלנדלי: s.calendlyUrl,
    ...extra,
  };
}

export type WaTemplateRef = { name: string; language: string; params: string[] };

export async function scheduleMessage(input: {
  customerId: string;
  channel: string;
  body: string;
  subject?: string | null;
  mediaUrl?: string | null;
  scheduledAt?: Date;
  templateId?: string | null;
  createdById?: string | null;
  purpose?: string | null;
  bulk?: boolean;
  enrollmentId?: string | null;
  waTemplate?: WaTemplateRef | null;
}) {
  const msg = await db.outboundMessage.create({
    data: {
      customerId: input.customerId,
      channel: input.channel,
      body: input.body,
      subject: input.subject ?? null,
      mediaUrl: input.mediaUrl ?? null,
      scheduledAt: input.scheduledAt ?? new Date(),
      templateId: input.templateId ?? null,
      createdById: input.createdById ?? null,
      purpose: input.purpose ?? null,
      bulk: input.bulk ?? false,
      enrollmentId: input.enrollmentId ?? null,
      waTemplate: (input.waTemplate ?? undefined) as Prisma.InputJsonValue | undefined,
    },
  });
  if (msg.scheduledAt.getTime() <= Date.now() + 1000) await deliverMessage(msg.id);
  return msg;
}

function consentFor(c: Customer, channel: string) {
  if (channel === "EMAIL") return c.consentEmail;
  if (channel === "SMS") return c.consentSms;
  return c.consentWhatsapp;
}

export async function deliverMessage(id: string) {
  // Claim the message so two scheduler ticks never send it twice
  const claimed = await db.outboundMessage.updateMany({
    where: { id, status: "SCHEDULED" },
    data: { status: "SENDING" },
  });
  if (claimed.count === 0) return;
  const msg = await db.outboundMessage.findUniqueOrThrow({ where: { id }, include: { customer: true } });
  const c = msg.customer;

  const fail = async (error: string) => {
    await db.outboundMessage.update({ where: { id }, data: { status: "FAILED", error } });
    await logInteraction({
      customerId: c.id,
      type: "SYSTEM",
      body: `שליחת ${channelName(msg.channel)} נכשלה: ${error}`,
      automatic: true,
    });
  };

  if (c.blocked) return fail("הלקוח חסום לדיוור");
  if (msg.bulk && !consentFor(c, msg.channel)) return fail("אין אישור דיוור בערוץ זה");
  const to = msg.channel === "EMAIL" ? c.email1 ?? c.email2 : c.phoneKeys[0];
  if (!to) return fail(msg.channel === "EMAIL" ? "אין כתובת מייל" : "אין מספר טלפון");

  const provider = getProvider(msg.channel);
  const template = (msg.waTemplate as WaTemplateRef | null) ?? null;
  if (msg.channel === "WHATSAPP" && provider.name !== "sandbox" && !template && !(await whatsappWindowOpen(c.id))) {
    return fail("עברו יותר מ-24 שעות מההודעה האחרונה של הלקוח בווצאפ – ניתן לשלוח רק תבנית מאושרת");
  }
  const res = await provider.send({
    channel: msg.channel,
    to,
    subject: msg.subject,
    body: msg.body,
    mediaUrl: msg.mediaUrl,
    template,
    ref: msg.id,
  });
  if (!res.ok) return fail(res.error);

  // Sandbox ids aren't unique enough to key on; real provider ids link later delivery-status webhooks
  const externalId = provider.name !== "sandbox" ? res.providerId ?? null : null;
  await db.outboundMessage.update({ where: { id }, data: { status: "SENT", sentAt: new Date(), providerId: res.providerId ?? null } });
  await logInteraction({
    customerId: c.id,
    type: msg.channel,
    direction: "OUT",
    subject: msg.subject,
    body: msg.body,
    externalId,
    meta: {
      outboundId: msg.id,
      provider: provider.name,
      purpose: msg.purpose,
      ...(externalId && msg.channel === "WHATSAPP" ? { waStatus: provider.name === "ycloud" ? "accepted" : "sent" } : {}),
      ...(template ? { waTemplate: template.name } : {}),
      ...(msg.mediaUrl ? { mediaUrl: msg.mediaUrl } : {}),
    },
    automatic: !msg.createdById,
    authorId: msg.createdById,
  });
}

export async function processDueMessages(limit = 50) {
  const due = await db.outboundMessage.findMany({
    where: { status: "SCHEDULED", scheduledAt: { lte: new Date() } },
    orderBy: { scheduledAt: "asc" },
    take: limit,
    select: { id: true },
  });
  for (const m of due) {
    try {
      await deliverMessage(m.id);
    } catch (e) {
      await db.outboundMessage.update({ where: { id: m.id }, data: { status: "FAILED", error: String(e) } });
    }
  }
  return due.length;
}

export async function cancelScheduledByPurpose(customerId: string, purpose: string) {
  await db.outboundMessage.updateMany({
    where: { customerId, purpose, status: "SCHEDULED" },
    data: { status: "CANCELED" },
  });
}

export function channelName(ch: string) {
  return ch === "EMAIL" ? "מייל" : ch === "SMS" ? "SMS" : "ווצאפ";
}

export async function renderForCustomer(customerId: string, body: string, rep?: User | null, extra: Record<string, string> = {}) {
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId } });
  return renderTemplate(body, await templateVars(c, extra, rep));
}
