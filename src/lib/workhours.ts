import { israelParts, israelTime, israelDateKey, addDays } from "./time";
import type { Settings } from "./settings";

const hm = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return { h, m };
};

function dayWindow(date: Date, s: Settings): { start: Date; end: Date } | null {
  const p = israelParts(date);
  const wh = s.workHours;
  if (!wh.days.includes(p.weekday)) return null;
  if (s.blockedDates.includes(israelDateKey(date))) return null;
  const endStr = p.weekday === 5 ? wh.fridayEnd : wh.end;
  if (!endStr) return null;
  const st = hm(wh.start);
  const en = hm(endStr);
  return {
    start: israelTime(p.year, p.month, p.day, st.h, st.m),
    end: israelTime(p.year, p.month, p.day, en.h, en.m),
  };
}

// A working day (per company work hours) that is not a blocked date (חג)
export function isWorkingDay(date: Date, s: Settings): boolean {
  return !!dayWindow(date, s);
}

export function isWorkingTime(date: Date, s: Settings): boolean {
  const w = dayWindow(date, s);
  return !!w && date >= w.start && date < w.end;
}

// If `date` falls inside working hours return it, otherwise the start of the next working window.
export function nextWorkingTime(date: Date, s: Settings): Date {
  for (let i = 0; i < 21; i++) {
    const day = addDays(date, i);
    const w = dayWindow(day, s);
    if (!w) continue;
    if (i === 0) {
      if (date < w.start) return w.start;
      if (date < w.end) return date;
      continue;
    }
    return w.start;
  }
  return date;
}

// Next day (from `from`) at a fixed hour, skipping Shabbat, Friday afternoon and blocked dates (חגים).
export function nextDayAtHour(from: Date, hour: number, s: Settings): Date {
  for (let i = 1; i < 21; i++) {
    const day = addDays(from, i);
    const p = israelParts(day);
    if (p.weekday === 6) continue; // Shabbat
    if (p.weekday === 5 && hour >= 13) continue; // Friday afternoon
    if (s.blockedDates.includes(israelDateKey(day))) continue;
    return israelTime(p.year, p.month, p.day, hour, 0);
  }
  return addDays(from, 1);
}
