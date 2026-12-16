"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { createSession, destroySession, requireUser } from "@/lib/auth";
import { fail, ok, str, type ActionState } from "@/lib/action";
import { disconnectAll, safeNext } from "@/lib/services/oauth";

export async function login(_: ActionState, fd: FormData): Promise<ActionState> {
  const email = str(fd, "email")?.toLowerCase();
  const password = str(fd, "password");
  if (!email || !password) return fail("יש למלא מייל וסיסמה");
  const user = await db.user.findUnique({ where: { email } });
  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) return fail("פרטי התחברות שגויים");
  await createSession(user.id);
  await db.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() } });
  redirect(safeNext(str(fd, "next")));
}

export async function logout() {
  const user = await requireUser().catch(() => null);
  if (user) await db.user.update({ where: { id: user.id }, data: { lastSeenAt: null } });
  await destroySession();
  redirect("/login");
}

export async function setPresence(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const presence = str(fd, "presence");
  if (!presence || !["AVAILABLE", "IN_CALL", "BREAK"].includes(presence)) return fail("סטטוס לא תקין");
  await db.user.update({ where: { id: user.id }, data: { presence: presence as "AVAILABLE", lastSeenAt: new Date() } });
  revalidatePath("/", "layout");
  return ok();
}

export async function toggleClock(): Promise<ActionState> {
  const user = await requireUser();
  const open = await db.shift.findFirst({ where: { userId: user.id, clockOut: null }, orderBy: { clockIn: "desc" } });
  if (open) await db.shift.update({ where: { id: open.id }, data: { clockOut: new Date() } });
  else await db.shift.create({ data: { userId: user.id } });
  revalidatePath("/", "layout");
  return ok(open ? "יציאה נרשמה" : "כניסה נרשמה");
}

export async function changePassword(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const current = str(fd, "current");
  const next = str(fd, "next");
  if (!current || !next || next.length < 8) return fail("סיסמה חדשה חייבת להכיל לפחות 8 תווים");
  if (!(await bcrypt.compare(current, user.passwordHash))) return fail("הסיסמה הנוכחית שגויה");
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(next, 10) } });
  await disconnectAll(user.id);
  return ok("הסיסמה עודכנה");
}

export async function disconnectConnector(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  await disconnectAll(user.id, str(fd, "clientId") ?? undefined);
  revalidatePath("/account");
  return ok("החיבור נותק");
}
