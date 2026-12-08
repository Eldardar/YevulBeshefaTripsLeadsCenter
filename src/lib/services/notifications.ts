import type { Notification, User } from "@prisma/client";
import { db } from "../db";
import { getProvider } from "../messaging/provider";
import { getSettings, type Settings } from "../settings";
import { readPrefs, type EmailMode, type NotificationType } from "../notifications";
import { addDays, addMinutes, formatDateTime, formatTime, israelParts, israelTime } from "../time";
import { isWorkingDay, isWorkingTime, nextWorkingTime } from "../workhours";

// "Only when I'm away": wait a bit so the rep can see it in the CRM first
const AWAY_DELAY_MINUTES = 5;
// A rep whose heartbeat is newer than this counts as online
const ONLINE_WINDOW_MS = 2 * 60_000;

export type NotifyInput = {
  userId: string | null | undefined;
  type: NotificationType;
  title: string;
  body?: string | null;
  link?: string | null;
  customerId?: string | null;
  // Whoever caused the event; reps are not notified about their own actions
  actorId?: string | null;
};

export function nextDigestAt(from: Date, hour: number, workHoursOnly: boolean, s: Settings): Date {
  for (let i = 0; i < 21; i++) {
    const p = israelParts(addDays(from, i));
    const at = israelTime(p.year, p.month, p.day, hour, 0);
    if (at <= from) continue;
    if (workHoursOnly && !isWorkingDay(at, s)) continue;
    return at;
  }
  return addDays(from, 1);
}

function emailDueAt(mode: EmailMode, prefs: ReturnType<typeof readPrefs>, now: Date, s: Settings): Date | null {
  if (mode === "OFF") return null;
  if (mode === "DIGEST") return nextDigestAt(now, prefs.digestHour, prefs.workHoursOnly, s);
  const at = mode === "AWAY" ? addMinutes(now, AWAY_DELAY_MINUTES) : now;
  return prefs.workHoursOnly && !isWorkingTime(at, s) ? nextWorkingTime(at, s) : at;
}

// Create an in-app notification and schedule its email according to the user's preferences.
// Never throws: a notification problem must not break the business flow that triggered it.
export async function notify(input: NotifyInput) {
  try {
    if (!input.userId || input.userId === input.actorId) return null;
    const user = await db.user.findUnique({ where: { id: input.userId } });
    if (!user || !user.active) return null;
    const prefs = readPrefs(user.notificationPrefs);
    const mode = prefs.emailEnabled ? prefs.events[input.type] : "OFF";
    const due = emailDueAt(mode, prefs, new Date(), await getSettings());
    return await db.notification.create({
      data: {
        userId: user.id,
        type: input.type,
        title: input.title,
        body: input.body ?? "",
        link: input.link ?? null,
        customerId: input.customerId ?? null,
        emailStatus: due ? "PENDING" : "NONE",
        emailMode: due ? mode : null,
        emailDueAt: due,
      },
    });
  } catch (e) {
    console.error("[notify]", e);
    return null;
  }
}

export function customerName(c: { firstName: string; lastName: string }) {
  return `${c.firstName} ${c.lastName}`.trim();
}

// ───────────────────────── Email delivery ─────────────────────────

const appUrl = () => (process.env.APP_URL ?? "http://crm.localhost:3000").replace(/\/$/, "");
const absLink = (link: string | null) => (link ? `${appUrl()}${link.startsWith("/") ? link : `/${link}`}` : null);

function instantEmail(n: Notification, s: Settings) {
  return {
    subject: `${s.companyName} CRM · ${n.title}`,
    body: [
      n.title,
      n.body,
      absLink(n.link) ? `לפתיחה: ${absLink(n.link)}` : null,
      "",
      `להגדרות ההתראות: ${appUrl()}/notifications`,
    ]
      .filter((x) => x != null)
      .join("\n"),
  };
}

function digestEmail(user: User, items: Notification[], s: Settings) {
  const lines = items.map((n) => {
    const link = absLink(n.link);
    return `• ${formatTime(n.createdAt)} · ${n.title}${n.body ? ` – ${n.body.split("\n")[0].slice(0, 140)}` : ""}${link ? `\n  ${link}` : ""}`;
  });
  return {
    subject: `${s.companyName} CRM · סיכום יומי: ${items.length} עדכונים`,
    body: [
      `שלום ${user.name},`,
      `אלה העדכונים שלא ראית מאז הסיכום הקודם:`,
      "",
      ...lines,
      "",
      `לכל ההתראות: ${appUrl()}/notifications`,
    ].join("\n"),
  };
}

async function send(user: User, ids: string[], mail: { subject: string; body: string }) {
  const res = await getProvider("EMAIL")
    .send({ channel: "EMAIL", to: user.email, subject: mail.subject, body: mail.body })
    .catch((e) => ({ ok: false as const, error: String(e) }));
  if (getProvider("EMAIL").name === "sandbox") console.info(`[notify:sandbox] email to ${user.email}: ${mail.subject}`);
  await db.notification.updateMany({
    where: { id: { in: ids } },
    data: res.ok ? { emailStatus: "SENT", emailedAt: new Date() } : { emailStatus: "FAILED", emailError: res.error },
  });
}

const skip = (ids: string[], reason: string) =>
  ids.length ? db.notification.updateMany({ where: { id: { in: ids } }, data: { emailStatus: "SKIPPED", emailError: reason } }) : null;

export async function processNotificationEmails(limit = 500) {
  const now = new Date();
  const due = await db.notification.findMany({
    where: { emailStatus: "PENDING", emailDueAt: { lte: now } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  if (!due.length) return 0;
  // Claim them so two ticks (in-process scheduler + external cron) never send twice
  const claimed = await db.notification.updateMany({
    where: { id: { in: due.map((n) => n.id) }, emailStatus: "PENDING" },
    data: { emailStatus: "SENDING" },
  });
  if (!claimed.count) return 0;

  const s = await getSettings();
  const users = await db.user.findMany({ where: { id: { in: [...new Set(due.map((n) => n.userId))] } } });
  for (const user of users) {
    const mine = due.filter((n) => n.userId === user.id);
    const prefs = readPrefs(user.notificationPrefs);
    if (!user.active || !prefs.emailEnabled) {
      await skip(mine.map((n) => n.id), "מיילים כבויים");
      continue;
    }
    const online = !!user.lastSeenAt && now.getTime() - user.lastSeenAt.getTime() < ONLINE_WINDOW_MS;

    // Preferences changed since the notification was created → follow the current choice
    const wanted = mine.filter((n) => prefs.events[n.type as NotificationType] !== "OFF");
    await skip(mine.filter((n) => !wanted.includes(n)).map((n) => n.id), "כובה בהגדרות");

    const read = wanted.filter((n) => n.readAt);
    await skip(read.map((n) => n.id), "נקרא במערכת");
    const unread = wanted.filter((n) => !n.readAt);

    const digest = unread.filter((n) => n.emailMode === "DIGEST");
    const away = unread.filter((n) => n.emailMode === "AWAY");
    const instant = unread.filter((n) => n.emailMode !== "DIGEST" && n.emailMode !== "AWAY");

    if (online) await skip(away.map((n) => n.id), "הנציג היה מחובר");
    for (const n of online ? instant : [...instant, ...away]) {
      try {
        await send(user, [n.id], instantEmail(n, s));
      } catch (e) {
        await db.notification.update({ where: { id: n.id }, data: { emailStatus: "FAILED", emailError: String(e) } });
      }
    }
    if (digest.length) {
      try {
        await send(user, digest.map((n) => n.id), digestEmail(user, digest, s));
      } catch (e) {
        await db.notification.updateMany({ where: { id: { in: digest.map((n) => n.id) } }, data: { emailStatus: "FAILED", emailError: String(e) } });
      }
    }
  }
  return claimed.count;
}

// ───────────────────────── Due tasks ─────────────────────────

// Notify assignees once when a follow-up reaches its due time (snoozing / rescheduling resets this).
export async function notifyDueTasks(limit = 200) {
  const now = new Date();
  const tasks = await db.task.findMany({
    where: { status: "OPEN", dueNotifiedAt: null, assigneeId: { not: null }, dueAt: { lte: now, gte: addDays(now, -1) } },
    include: { customer: { select: { id: true, firstName: true, lastName: true } } },
    orderBy: { dueAt: "asc" },
    take: limit,
  });
  for (const t of tasks) {
    const claimed = await db.task.updateMany({ where: { id: t.id, dueNotifiedAt: null }, data: { dueNotifiedAt: now } });
    if (!claimed.count) continue;
    await notify({
      userId: t.assigneeId,
      type: "TASK_DUE",
      title: `הגיע מועד תזכורת: ${customerName(t.customer)}`,
      body: `${t.note} (${formatDateTime(t.dueAt)})`,
      link: `/customers/${t.customerId}`,
      customerId: t.customerId,
    });
  }
  return tasks.length;
}
