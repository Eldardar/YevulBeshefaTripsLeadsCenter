import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { formatDateTime, relativeTime } from "@/lib/time";
import { EMAIL_MODES, NOTIFICATION_ICONS, NOTIFICATION_TYPES, notificationTypeLabel, readPrefs } from "@/lib/notifications";
import { Badge, Card, Empty, PageHeader, cx } from "@/components/ui";
import { Icon } from "@/components/icons";
import { ActionButton, ActionForm, SubmitButton } from "@/components/client";
import { markAllNotificationsRead, markNotificationRead, saveNotificationPrefs } from "../../actions/notifications";

export const metadata = { title: "מרכז התראות" };

const EMAIL_STATUS: Record<string, { label: string; color: string }> = {
  PENDING: { label: "מייל ממתין", color: "amber" },
  SENDING: { label: "נשלח…", color: "amber" },
  SENT: { label: "נשלח במייל", color: "emerald" },
  FAILED: { label: "שליחת מייל נכשלה", color: "red" },
};

const HOURS = Array.from({ length: 24 }, (_, h) => h);

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const user = await requireUser();
  const show = (await searchParams).show === "unread" ? "unread" : "all";
  const prefs = readPrefs(user.notificationPrefs);

  const [items, unread] = await Promise.all([
    db.notification.findMany({
      where: { userId: user.id, ...(show === "unread" ? { readAt: null } : {}) },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);

  return (
    <div>
      <PageHeader
        title="מרכז התראות"
        subtitle={unread ? `${unread} התראות שלא נקראו` : "אין התראות חדשות"}
        actions={
          unread > 0 && (
            <ActionButton action={markAllNotificationsRead} fields={{}} className="btn-secondary btn-sm">
              <Icon name="check" /> סימון הכל כנקרא
            </ActionButton>
          )
        }
      />

      <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
        <Card
          title="התראות"
          actions={
            <div className="flex gap-1">
              <Link href="/notifications" className={show === "all" ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>הכל</Link>
              <Link href="/notifications?show=unread" className={show === "unread" ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>
                לא נקראו{unread ? ` (${unread})` : ""}
              </Link>
            </div>
          }
          bodyClass="p-0"
        >
          {items.length === 0 ? (
            <div className="p-4">
              <Empty>{show === "unread" ? "כל ההתראות נקראו 🎉" : "עדיין אין התראות. כאן יופיעו לידים חדשים, הודעות מלקוחות, תזכורות והזמנות."}</Empty>
            </div>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {items.map((n) => {
                const st = EMAIL_STATUS[n.emailStatus];
                return (
                  <li key={n.id} className={cx("flex items-start gap-3 px-4 py-3", !n.readAt && "bg-brand-50/50")}>
                    <span className={cx("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full", n.readAt ? "bg-zinc-100 text-zinc-500" : "bg-brand-100 text-brand-700")}>
                      <Icon name={NOTIFICATION_ICONS[n.type] ?? "bell"} />
                    </span>
                    <a href={`/notifications/${n.id}`} className="min-w-0 flex-1 group">
                      <div className={cx("text-sm group-hover:text-brand-700", !n.readAt ? "font-semibold text-zinc-900" : "text-zinc-700")}>{n.title}</div>
                      {n.body && <div className="mt-0.5 line-clamp-2 whitespace-pre-line text-sm text-zinc-500">{n.body}</div>}
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                        <span title={formatDateTime(n.createdAt)}>{relativeTime(n.createdAt)}</span>
                        <span>· {notificationTypeLabel(n.type)}</span>
                        {st && <Badge color={st.color}>{st.label}{n.emailStatus === "PENDING" && n.emailDueAt ? ` · ${formatDateTime(n.emailDueAt)}` : ""}</Badge>}
                      </div>
                    </a>
                    {!n.readAt && (
                      <ActionButton action={markNotificationRead} fields={{ id: n.id }} className="btn-ghost btn-sm">
                        סמן כנקרא
                      </ActionButton>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title="מתי לשלוח לי מייל?">
          <ActionForm action={saveNotificationPrefs} className="space-y-4" showSuccess>
            <p className="text-sm text-zinc-500">
              כל ההתראות מופיעות כאן במערכת. בחר/י על אילו מהן לקבל גם מייל לכתובת <span dir="ltr" className="font-medium text-zinc-700">{user.email}</span>, ומתי.
            </p>

            <label className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50/50 p-3 text-sm font-medium">
              <input type="checkbox" name="emailEnabled" defaultChecked={prefs.emailEnabled} className="size-4 accent-brand-600" />
              לשלוח לי התראות במייל
            </label>

            <div className="overflow-hidden rounded-lg border border-zinc-200">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-zinc-100">
                  {NOTIFICATION_TYPES.map((t) => (
                    <tr key={t.key}>
                      <td className="px-3 py-2 align-middle">
                        <div className="font-medium text-zinc-800">{t.label}</div>
                        <div className="text-xs text-zinc-400">{t.hint}</div>
                      </td>
                      <td className="w-56 px-3 py-2">
                        <select name={`ev_${t.key}`} defaultValue={prefs.events[t.key]} className="input py-1.5 text-sm" aria-label={t.label}>
                          {EMAIL_MODES.map((m) => (
                            <option key={m.key} value={m.key}>{m.label}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="label">שעת הסיכום היומי</span>
                <select name="digestHour" defaultValue={String(prefs.digestHour)} className="input" dir="ltr">
                  {HOURS.map((h) => (
                    <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>
                  ))}
                </select>
              </label>
              <label className="flex items-end gap-2 pb-2 text-sm">
                <input type="checkbox" name="workHoursOnly" defaultChecked={prefs.workHoursOnly} className="size-4 accent-brand-600" />
                רק בשעות העבודה (לא בשבת וחגים)
              </label>
            </div>

            <ul className="space-y-1 rounded-lg bg-zinc-50 p-3 text-xs text-zinc-500">
              <li><b>מיד</b> – מייל תוך דקה מהאירוע.</li>
              <li><b>מיד, אם אני לא מחובר/ת</b> – מייל אחרי 5 דקות, אלא אם הייתי מחובר/ת למערכת או כבר ראיתי את ההתראה.</li>
              <li><b>בסיכום היומי</b> – מייל אחד בשעה שבחרת עם כל מה שעוד לא נקרא.</li>
              <li>מחוץ לשעות העבודה, מיילים מיידיים ממתינים לתחילת יום העבודה הבא.</li>
            </ul>

            <div className="flex justify-end">
              <SubmitButton>שמירת העדפות</SubmitButton>
            </div>
          </ActionForm>
        </Card>
      </div>
    </div>
  );
}
