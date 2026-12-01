"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { bool, int, ok, str, type ActionState } from "@/lib/action";
import { EMAIL_MODES, NOTIFICATION_TYPES, readPrefs, type EmailMode, type NotificationPrefs } from "@/lib/notifications";

const rv = () => revalidatePath("/", "layout");

export async function markNotificationRead(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = str(fd, "id");
  if (id) await db.notification.updateMany({ where: { id, userId: user.id, readAt: null }, data: { readAt: new Date() } });
  rv();
  return ok();
}

export async function markAllNotificationsRead(): Promise<ActionState> {
  const user = await requireUser();
  const r = await db.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
  rv();
  return ok(r.count ? `${r.count} התראות סומנו כנקראו` : undefined);
}

export async function saveNotificationPrefs(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const current = readPrefs(user.notificationPrefs);
  const events = { ...current.events };
  for (const t of NOTIFICATION_TYPES) {
    const v = str(fd, `ev_${t.key}`);
    if (v && EMAIL_MODES.some((m) => m.key === v)) events[t.key] = v as EmailMode;
  }
  const hour = int(fd, "digestHour");
  const prefs: NotificationPrefs = {
    emailEnabled: bool(fd, "emailEnabled"),
    digestHour: hour != null && hour >= 0 && hour <= 23 ? hour : current.digestHour,
    workHoursOnly: bool(fd, "workHoursOnly"),
    events,
  };
  await db.user.update({ where: { id: user.id }, data: { notificationPrefs: prefs } });
  revalidatePath("/notifications");
  return ok("ההגדרות נשמרו");
}
