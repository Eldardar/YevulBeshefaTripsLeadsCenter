// All business logic runs in Israel time regardless of where the server (or rep) is.
export const TZ = "Asia/Jerusalem";

type Parts = { year: number; month: number; day: number; hour: number; minute: number; weekday: number };

const dtf = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  hourCycle: "h23",
  weekday: "short",
});

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function israelParts(date: Date): Parts {
  const p: Record<string, string> = {};
  for (const { type, value } of dtf.formatToParts(date)) p[type] = value;
  return {
    year: +p.year,
    month: +p.month,
    day: +p.day,
    hour: +p.hour,
    minute: +p.minute,
    weekday: WEEKDAYS[p.weekday],
  };
}

// Build the UTC instant for a wall-clock time in Israel.
function offsetAt(instant: Date): number {
  const p = israelParts(instant);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(instant.getTime() / 60000) * 60000;
}

export function israelTime(year: number, month: number, day: number, hour = 0, minute = 0): Date {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const first = new Date(wall - offsetAt(new Date(wall)));
  // Second pass handles the case where the offset differs at the target instant (DST)
  return new Date(wall - offsetAt(first));
}

export function israelDateKey(date: Date): string {
  const p = israelParts(date);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function startOfIsraelDay(date: Date): Date {
  const p = israelParts(date);
  return israelTime(p.year, p.month, p.day, 0, 0);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86400000);
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60000);
}

// "2026-11-28T17:00" (datetime-local value, Israel wall clock) → Date
export function parseLocalInput(v: string | null | undefined): Date | null {
  if (!v) return null;
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!m) return null;
  return israelTime(+m[1], +m[2], +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
}

// Date → "2026-11-28T17:00" in Israel time (for datetime-local inputs)
export function toLocalInput(date: Date | null | undefined): string {
  if (!date) return "";
  const p = israelParts(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

export function toDateInput(date: Date | null | undefined): string {
  return date ? toLocalInput(date).slice(0, 10) : "";
}

const fmtDate = new Intl.DateTimeFormat("he-IL", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" });
const fmtDateTime = new Intl.DateTimeFormat("he-IL", {
  timeZone: TZ,
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const fmtTime = new Intl.DateTimeFormat("he-IL", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

export const formatDate = (d: Date | null | undefined) => (d ? fmtDate.format(d) : "");
export const formatDateTime = (d: Date | null | undefined) => (d ? fmtDateTime.format(d) : "");
export const formatTime = (d: Date | null | undefined) => (d ? fmtTime.format(d) : "");

export function relativeTime(d: Date, now = new Date()): string {
  const diff = Math.round((d.getTime() - now.getTime()) / 60000);
  const abs = Math.abs(diff);
  const fut = diff > 0;
  let s: string;
  if (abs < 1) return "עכשיו";
  if (abs < 60) s = `${abs} דק'`;
  else if (abs < 60 * 24) s = `${Math.round(abs / 60)} שע'`;
  else s = `${Math.round(abs / 1440)} ימים`;
  return fut ? `בעוד ${s}` : `לפני ${s}`;
}

export function daysSince(d: Date, now = new Date()) {
  return Math.floor((now.getTime() - d.getTime()) / 86400000);
}

export function monthStart(date: Date): Date {
  const p = israelParts(date);
  return israelTime(p.year, p.month, 1);
}
