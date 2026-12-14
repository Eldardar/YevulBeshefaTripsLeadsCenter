import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PRESENCE } from "@/lib/constants";
import { formatTime } from "@/lib/time";
import { SideNav } from "@/components/nav";
import { Icon } from "@/components/icons";
import { AutoSubmitSelect, Heartbeat, ActionButton } from "@/components/client";
import { Avatar } from "@/components/ui";
import { logout, setPresence, toggleClock } from "@/app/actions/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const isAdmin = user.role === "ADMIN";
  const [overdue, shift, unreadNotifications] = await Promise.all([
    db.task.count({ where: { assigneeId: user.id, status: "OPEN", dueAt: { lte: new Date() } } }),
    db.shift.findFirst({ where: { userId: user.id, clockOut: null }, orderBy: { clockIn: "desc" } }),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);

  const groups = [
    {
      items: [
        { href: "/", label: "הדשבורד שלי", icon: "home" },
        { href: "/tasks", label: "תזכורות ומשימות", icon: "check", badge: overdue },
        { href: "/notifications", label: "מרכז התראות", icon: "bell", badge: unreadNotifications },
        { href: "/customers", label: "לקוחות", icon: "users" },
        { href: "/pipeline", label: "פייפליין פניות", icon: "kanban" },
      ],
    },
    {
      title: "טיולים והזמנות",
      items: [
        { href: "/trips", label: "טיולים ומוצרים", icon: "map" },
        { href: "/orders", label: "הזמנות ודוחות", icon: "receipt" },
      ],
    },
    {
      title: "דיוור ומסרים",
      items: [
        { href: "/lists", label: "רשימות", icon: "list" },
        { href: "/library", label: "ספריית מסרים והערות", icon: "message" },
        { href: "/sequences", label: "סדרות מסרים", icon: "flow" },
      ],
    },
    ...(isAdmin
      ? [
          {
            title: "ניהול",
            items: [
              { href: "/control", label: "לוח בקרה", icon: "chart" },
              { href: "/website", label: "ניהול האתר", icon: "globe" },
              { href: "/duplicates", label: "מיזוג כפילויות", icon: "merge" },
              { href: "/settings", label: "הגדרות", icon: "settings" },
            ],
          },
        ]
      : []),
  ];

  return (
    <div className="flex min-h-screen">
      <Heartbeat />
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col overflow-y-auto bg-brand-900 px-3 py-4 lg:flex">
        <Link href="/" className="mb-6 flex items-center gap-2 px-2">
          <span className="flex size-9 items-center justify-center rounded-xl bg-white/15 text-lg text-white">⛰</span>
          <span className="text-lg font-extrabold text-white">טיולים בשפע</span>
        </Link>
        <SideNav groups={groups} />
        <div className="mt-auto pt-6 text-[11px] text-brand-200/60">CRM · גרסה 0.1</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3 border-b border-zinc-200 bg-white/90 px-4 py-2.5 backdrop-blur">
          <form action="/customers" role="search" className="group relative min-w-48 max-w-md flex-1">
            <Icon
              name="search"
              className="pointer-events-none absolute inset-y-0 right-3.5 my-auto size-4 text-zinc-400 transition-colors group-focus-within:text-brand-600"
            />
            <input
              type="search"
              name="q"
              aria-label="חיפוש לקוח"
              placeholder="חיפוש לקוח לפי שם, טלפון, מייל או מספר…"
              className="h-10 w-full rounded-full border border-transparent bg-zinc-100 pr-10 pl-4 text-sm text-zinc-900 outline-none transition placeholder:text-zinc-500 hover:bg-zinc-200/70 focus:border-brand-500 focus:bg-white focus:ring-4 focus:ring-brand-500/15 [&::-webkit-search-cancel-button]:hidden"
            />
          </form>
          <div className="flex items-center gap-2 lg:hidden">
            <Link href="/" className="btn-ghost btn-sm">ראשי</Link>
            <Link href="/customers" className="btn-ghost btn-sm">לקוחות</Link>
            <Link href="/tasks" className="btn-ghost btn-sm">משימות</Link>
          </div>
          <div className="ms-auto flex items-center gap-2">
            <AutoSubmitSelect
              action={setPresence}
              name="presence"
              value={user.presence}
              options={PRESENCE}
              hidden={{}}
              className="input w-auto py-1.5"
            />
            <ActionButton action={toggleClock} fields={{}} className={shift ? "btn-secondary btn-sm" : "btn-primary btn-sm"}>
              <Icon name="clock" />
              {shift ? `יציאה (נכנסת ${formatTime(shift.clockIn)})` : "כניסה למשמרת"}
            </ActionButton>
            <Link
              href="/notifications"
              className="btn-ghost btn-sm relative"
              title={unreadNotifications ? `${unreadNotifications} התראות חדשות` : "מרכז התראות"}
              aria-label="מרכז התראות"
            >
              <Icon name="bell" className="size-5" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -end-0.5 min-w-4 rounded-full bg-red-500 px-1 text-center text-[10px] font-bold leading-4 text-white">
                  {unreadNotifications > 99 ? "99+" : unreadNotifications}
                </span>
              )}
            </Link>
            <div className="flex items-center gap-2 border-s border-zinc-200 ps-3">
              <Link href="/account" className="flex items-center gap-2" title="החשבון שלי">
                <Avatar name={user.name} />
                <div className="hidden text-sm leading-tight sm:block">
                  <div className="font-medium">{user.name}</div>
                  <div className="text-xs text-zinc-500">{isAdmin ? "מנהל" : "נציג מכירות"}</div>
                </div>
              </Link>
              <form action={logout}>
                <button className="btn-ghost btn-sm" title="יציאה מהמערכת">
                  <Icon name="logout" />
                </button>
              </form>
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
