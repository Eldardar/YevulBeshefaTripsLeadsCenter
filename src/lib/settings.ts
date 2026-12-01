import { db } from "./db";

export type WorkHours = {
  // 0 = Sunday … 6 = Saturday
  days: number[];
  start: string; // "09:00"
  end: string; // "18:00"
  fridayEnd: string | null; // short Friday, null = no Friday work
};

export type Settings = {
  companyName: string;
  // The business WhatsApp number, stored as a phone key ("972…"), "" = not set
  whatsappNumber: string;
  workHours: WorkHours;
  // Dates (YYYY-MM-DD) with no automated sends or follow-ups (חגים)
  blockedDates: string[];
  // Auto follow-up after an unanswered / unavailable call
  followupDelayMinutes: number;
  missedCallFollowupMinutes: number;
  missedCallAutoReply: { enabled: boolean; channel: string; body: string };
  welcomeMessage: { enabled: boolean; channel: string; body: string };
  // Per-trip details message (text set on each trip) sent to website leads that name the trip
  tripDetailsMessage: { enabled: boolean; channel: string };
  // Customer journey: questionnaire reminder the next day at a fixed hour if not filled
  questionnaireReminder: { enabled: boolean; hour: number; channel: string; body: string };
  questionnaireUrl: string;
  calendlyUrl: string;
  // Lead considered "new / active" for N days
  inquiryActiveDays: number;
};

export const DEFAULT_SETTINGS: Settings = {
  companyName: "טיולים בשפע",
  whatsappNumber: "",
  workHours: { days: [0, 1, 2, 3, 4, 5], start: "09:00", end: "18:00", fridayEnd: "13:00" },
  blockedDates: [],
  followupDelayMinutes: 120,
  missedCallFollowupMinutes: 10,
  missedCallAutoReply: {
    enabled: true,
    channel: "WHATSAPP",
    body: "שלום, ניסית להשיג אותנו ב{{חברה}} ולא היינו פנויים כרגע 🙏 נשמח אם תשלח/י הודעה כתובה ונחזור אליך בהקדם.",
  },
  welcomeMessage: {
    enabled: true,
    channel: "WHATSAPP",
    body: "היי {{שם_פרטי}}, קיבלנו את פנייתך ל{{חברה}} 🌍 נציג/ה יחזרו אליך בהקדם. בינתיים, כדי שנתאים לך את הטיול הנכון, נשמח שתמלא/י שאלון קצר: {{קישור_שאלון}}",
  },
  tripDetailsMessage: { enabled: true, channel: "SMS" },
  questionnaireReminder: {
    enabled: true,
    hour: 17,
    channel: "WHATSAPP",
    body: "היי {{שם_פרטי}} 👋 כדי שנוכל להתאים לך את הטיול המושלם, נשמח שתענה/י על כמה שאלות קצרות: {{קישור_שאלון}}\nאפשר גם לקבוע שיחה עם נציג: {{קישור_קלנדלי}}",
  },
  questionnaireUrl: "https://forms.fillout.com/t/your-form",
  calendlyUrl: "https://calendly.com/your-team",
  inquiryActiveDays: 60,
};

export async function getSettings(): Promise<Settings> {
  const rows = await db.setting.findMany();
  const out = structuredClone(DEFAULT_SETTINGS) as Record<string, unknown>;
  for (const r of rows) if (r.key in out) out[r.key] = r.value;
  return out as Settings;
}

export async function saveSettings(patch: Partial<Settings>) {
  for (const [key, value] of Object.entries(patch)) {
    await db.setting.upsert({
      where: { key },
      create: { key, value: value as object },
      update: { value: value as object },
    });
  }
}
