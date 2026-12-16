"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bool, fail, int, ok, str, strs, type ActionState } from "@/lib/action";
import { getSettings, saveSettings, type Settings } from "@/lib/settings";
import { disconnectAll } from "@/lib/services/oauth";
import { customerKeys, phoneKey } from "@/lib/phone";
import { logInteraction } from "@/lib/services/timeline";
import { scheduleMessage, renderForCustomer } from "@/lib/services/outbound";
import { labelOf, DOCUMENT_KINDS, REQUIRED_DOCUMENTS } from "@/lib/constants";

export async function saveUser(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = str(fd, "id");
  const email = str(fd, "email")?.toLowerCase();
  const name = str(fd, "name");
  if (!email || !name) return fail("יש למלא שם ומייל");
  const password = str(fd, "password");
  const data = {
    name,
    email,
    phone: str(fd, "phone"),
    role: (str(fd, "role") === "ADMIN" ? "ADMIN" : "SALES") as "ADMIN" | "SALES",
    active: str(fd, "active") !== "no",
    receivesLeads: bool(fd, "receivesLeads"),
    specialties: strs(fd, "specialties"),
  };
  const clash = await db.user.findUnique({ where: { email } });
  if (clash && clash.id !== id) return fail("מייל זה כבר בשימוש");
  if (id) {
    await db.user.update({ where: { id }, data: { ...data, ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {}) } });
    if (password) await disconnectAll(id);
  } else {
    if (!password || password.length < 8) return fail("יש להגדיר סיסמה ראשונית (8 תווים לפחות)");
    await db.user.create({ data: { ...data, passwordHash: await bcrypt.hash(password, 10) } });
  }
  revalidatePath("/settings");
  return ok("נשמר");
}

export async function saveGeneralSettings(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const current = await getSettings();
  const waRaw = str(fd, "whatsappNumber");
  const whatsappNumber = waRaw ? phoneKey(waRaw) : "";
  if (whatsappNumber === null) return fail("מספר הווצאפ אינו תקין");
  const patch: Partial<Settings> = {
    companyName: str(fd, "companyName") ?? current.companyName,
    whatsappNumber,
    workHours: {
      days: strs(fd, "workDays").map(Number),
      start: str(fd, "workStart") ?? "09:00",
      end: str(fd, "workEnd") ?? "18:00",
      fridayEnd: str(fd, "fridayEnd"),
    },
    blockedDates: (str(fd, "blockedDates") ?? "").split(/[\s,]+/).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)),
    followupDelayMinutes: int(fd, "followupDelayMinutes") ?? current.followupDelayMinutes,
    missedCallFollowupMinutes: int(fd, "missedCallFollowupMinutes") ?? current.missedCallFollowupMinutes,
    inquiryActiveDays: int(fd, "inquiryActiveDays") ?? current.inquiryActiveDays,
    questionnaireUrl: str(fd, "questionnaireUrl") ?? "",
    calendlyUrl: str(fd, "calendlyUrl") ?? "",
    welcomeMessage: { enabled: bool(fd, "welcomeEnabled"), channel: str(fd, "welcomeChannel") ?? "WHATSAPP", body: str(fd, "welcomeBody") ?? "" },
    tripDetailsMessage: { enabled: bool(fd, "tdEnabled"), channel: str(fd, "tdChannel") ?? "SMS" },
    questionnaireReminder: {
      enabled: bool(fd, "qrEnabled"),
      hour: int(fd, "qrHour") ?? 17,
      channel: str(fd, "qrChannel") ?? "WHATSAPP",
      body: str(fd, "qrBody") ?? "",
    },
    missedCallAutoReply: { enabled: bool(fd, "mcEnabled"), channel: str(fd, "mcChannel") ?? "WHATSAPP", body: str(fd, "mcBody") ?? "" },
  };
  await saveSettings(patch);
  revalidatePath("/settings");
  return ok("ההגדרות נשמרו");
}

export async function saveSpend(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const source = str(fd, "source");
  const monthStr = str(fd, "month"); // YYYY-MM
  const amount = int(fd, "amount");
  if (!source || !monthStr || amount == null) return fail("יש למלא את כל השדות");
  const [y, m] = monthStr.split("-").map(Number);
  const month = new Date(Date.UTC(y, m - 1, 1));
  await db.campaignSpend.upsert({ where: { source_month: { source, month } }, create: { source, month, amount }, update: { amount } });
  revalidatePath("/control");
  return ok("נשמר");
}

export async function remindDocuments(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const orderId = str(fd, "orderId")!;
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { documents: true, departure: { include: { trip: true } } } });
  const missing = REQUIRED_DOCUMENTS.filter((k) => !order.documents.some((d) => d.kind === k)).map((k) => labelOf(DOCUMENT_KINDS, k));
  if (!missing.length) return ok("כל המסמכים התקבלו");
  const body = await renderForCustomer(order.customerId, `היי {{שם_פרטי}}, לקראת ${order.departure.trip.publicName ?? order.departure.trip.internalName} חסרים לנו עדיין: ${missing.join(", ")}. אפשר לשלוח כאן בהודעה 🙏`, user);
  await scheduleMessage({ customerId: order.customerId, channel: "WHATSAPP", body, createdById: user.id, purpose: "documents-reminder" });
  revalidatePath("/control");
  return ok("נשלחה תזכורת");
}

// Merge `sourceId` into `targetId`: move everything, fill blank fields, delete the source
export async function mergeCustomers(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const targetId = str(fd, "targetId")!;
  const sourceId = str(fd, "sourceId")!;
  if (targetId === sourceId) return fail("אותו לקוח");
  const [t, src] = await Promise.all([db.customer.findUniqueOrThrow({ where: { id: targetId } }), db.customer.findUniqueOrThrow({ where: { id: sourceId } })]);
  const fill: Record<string, unknown> = {};
  const fields = ["lastName", "mobile1", "mobile2", "landline", "email1", "email2", "birthDate", "birthYear", "address", "city", "zip", "recentTrails", "aerobicSport", "hometown", "organizedTripBefore", "occupation", "ownerId", "firstNameEn", "lastNameEn", "gender", "citizenship", "foodPreference", "medicalNotes", "emergencyName", "emergencyPhone"] as const;
  for (const f of fields) if (!t[f] && src[f]) fill[f] = src[f];
  // Passport: the one that expires later
  if (src.passportKey && (!t.passportKey || (src.passportExpires && (!t.passportExpires || src.passportExpires > t.passportExpires)))) {
    for (const f of ["passportNumber", "passportKey", "passportIssued", "passportExpires", "passportIssuePlace"] as const) fill[f] = src[f];
  }
  if (t.mobile1 && src.mobile1 && !t.mobile2 && src.mobile1 !== t.mobile1) fill.mobile2 = src.mobile1;
  if (t.email1 && src.email1 && !t.email2 && src.email1 !== t.email1) fill.email2 = src.email1;
  for (const f of ["tripTypes", "accommodation", "effortLevels", "animalRiding", "seaActivities"] as const) fill[f] = [...new Set([...t[f], ...src[f]])];
  fill.consentEmail = t.consentEmail || src.consentEmail;
  fill.consentSms = t.consentSms || src.consentSms;
  fill.consentWhatsapp = t.consentWhatsapp || src.consentWhatsapp;
  fill.blocked = t.blocked || src.blocked;
  fill.sorted = t.sorted || src.sorted;
  const merged = { ...t, ...fill } as typeof t;

  await db.$transaction(async (tx) => {
    for (const model of ["inquiry", "interaction", "task", "order", "outboundMessage", "orderTraveler", "checkoutProgress"] as const) {
      // @ts-expect-error – same field on each model
      await tx[model].updateMany({ where: { customerId: sourceId }, data: { customerId: targetId } });
    }
    const members = await tx.listMember.findMany({ where: { customerId: sourceId } });
    for (const m of members) {
      const exists = await tx.listMember.findUnique({ where: { listId_customerId: { listId: m.listId, customerId: targetId } } });
      if (!exists) await tx.listMember.update({ where: { id: m.id }, data: { customerId: targetId } });
    }
    const enr = await tx.sequenceEnrollment.findMany({ where: { customerId: sourceId } });
    for (const e of enr) {
      const exists = await tx.sequenceEnrollment.findUnique({ where: { sequenceId_customerId: { sequenceId: e.sequenceId, customerId: targetId } } });
      if (!exists) await tx.sequenceEnrollment.update({ where: { id: e.id }, data: { customerId: targetId } });
    }
    await tx.customerLink.deleteMany({ where: { OR: [{ fromId: sourceId }, { toId: sourceId }] } });
    await tx.customer.delete({ where: { id: sourceId } });
    await tx.customer.update({ where: { id: targetId }, data: { ...fill, ...customerKeys(merged) } });
  });
  await logInteraction({ customerId: targetId, type: "SYSTEM", body: `מוזג עם לקוח כפול #${src.number} (${src.firstName} ${src.lastName})`, authorId: user.id, important: true });
  revalidatePath("/duplicates");
  return ok("הלקוחות מוזגו");
}
