// Notification types and per-user email preferences. Pure module (no DB) so client components can use it.

export const NOTIFICATION_TYPES = [
  { key: "NEW_LEAD", label: "ליד חדש שהוקצה לי", hint: "פניה חדשה מהאתר, פייסבוק, ווצאפ או טלפון" },
  { key: "CUSTOMER_ASSIGNED", label: "לקוח הועבר אליי", hint: "נציג או מנהל העביר אליי לקוח" },
  { key: "TASK_ASSIGNED", label: "תזכורת חדשה עבורי", hint: "מישהו אחר יצר או העביר אליי תזכורת" },
  { key: "TASK_DUE", label: "הגיע מועד תזכורת", hint: "תזכורת פולואפ שלי הגיעה למועד שלה" },
  { key: "INBOUND_MESSAGE", label: "הודעה נכנסת מלקוח שלי", hint: "ווצאפ, SMS או מייל" },
  { key: "MISSED_CALL", label: "שיחה שלא נענתה / הודעה במוקד", hint: "לקוח שלי ניסה להשיג אותנו" },
  { key: "CUSTOMER_FORM", label: "לקוח מילא שאלון / קבע שיחה", hint: "שאלון מיון, קביעה או ביטול בקלנדלי" },
  { key: "CUSTOMER_DOCUMENT", label: "לקוח העלה מסמכים", hint: "דרכון, ביטוח או טופס שנשלחו בקישור האישי" },
  { key: "NEW_ORDER", label: "הזמנה חדשה של לקוח שלי", hint: "רכישה באתר או הזמנה שנרשמה ע\"י אחר" },
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number]["key"];

// INSTANT: right away · AWAY: right away, unless I'm online in the CRM / already saw it · DIGEST: daily summary · OFF
export const EMAIL_MODES = [
  { key: "INSTANT", label: "מיד" },
  { key: "AWAY", label: "מיד, אם אני לא מחובר/ת" },
  { key: "DIGEST", label: "בסיכום היומי" },
  { key: "OFF", label: "לא לשלוח מייל" },
] as const;

export type EmailMode = (typeof EMAIL_MODES)[number]["key"];

export type NotificationPrefs = {
  // Master switch for all notification emails
  emailEnabled: boolean;
  // Hour (0-23, Israel time) of the daily digest email
  digestHour: number;
  // Hold emails outside company working hours / Shabbat / holidays until the next working time
  workHoursOnly: boolean;
  events: Record<NotificationType, EmailMode>;
};

export const DEFAULT_PREFS: NotificationPrefs = {
  emailEnabled: true,
  digestHour: 8,
  workHoursOnly: true,
  events: {
    NEW_LEAD: "AWAY",
    CUSTOMER_ASSIGNED: "AWAY",
    TASK_ASSIGNED: "AWAY",
    TASK_DUE: "OFF",
    INBOUND_MESSAGE: "AWAY",
    MISSED_CALL: "AWAY",
    CUSTOMER_FORM: "DIGEST",
    CUSTOMER_DOCUMENT: "DIGEST",
    NEW_ORDER: "INSTANT",
  },
};

const isMode = (v: unknown): v is EmailMode => EMAIL_MODES.some((m) => m.key === v);

// Merge stored JSON over the defaults so new notification types get a sensible value.
export function readPrefs(raw: unknown): NotificationPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<NotificationPrefs>;
  const events = { ...DEFAULT_PREFS.events };
  for (const t of NOTIFICATION_TYPES) {
    const v = (r.events as Record<string, unknown> | undefined)?.[t.key];
    if (isMode(v)) events[t.key] = v;
  }
  const hour = Number(r.digestHour);
  return {
    emailEnabled: typeof r.emailEnabled === "boolean" ? r.emailEnabled : DEFAULT_PREFS.emailEnabled,
    digestHour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : DEFAULT_PREFS.digestHour,
    workHoursOnly: typeof r.workHoursOnly === "boolean" ? r.workHoursOnly : DEFAULT_PREFS.workHoursOnly,
    events,
  };
}

export function notificationTypeLabel(type: string) {
  return NOTIFICATION_TYPES.find((t) => t.key === type)?.label ?? type;
}

export const NOTIFICATION_ICONS: Record<string, string> = {
  NEW_LEAD: "users",
  CUSTOMER_ASSIGNED: "users",
  TASK_ASSIGNED: "check",
  TASK_DUE: "clock",
  INBOUND_MESSAGE: "message",
  MISSED_CALL: "phone",
  CUSTOMER_FORM: "note",
  CUSTOMER_DOCUMENT: "note",
  NEW_ORDER: "receipt",
};
