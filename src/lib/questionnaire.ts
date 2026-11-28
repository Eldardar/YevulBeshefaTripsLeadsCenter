import type { Prisma } from "@prisma/client";
import { ACCOMMODATION, ANIMAL_RIDING, EFFORT_LEVELS, SEA_ACTIVITIES, TRIP_TYPES, type Option } from "./constants";
import { ageGroupFromBirthYear } from "./age";

// Map questionnaire answers (Fillout / Google Forms / WhatsApp bot) onto customer profile fields.
// Questions are matched by keyword in their text so the form wording can change freely.
const RULES: { field: string; match: RegExp; list?: Option[]; kind?: "multi" | "year" | "bool" }[] = [
  { field: "recentTrails", match: /מסלול/ },
  { field: "aerobicSport", match: /ספורט|אירובי/ },
  { field: "birthYear", match: /שנת לידה/, kind: "year" },
  { field: "hometown", match: /מאיזה ישוב|ישוב/ },
  { field: "organizedTripBefore", match: /מאורגן/ },
  { field: "tripTypes", match: /סוג טיול|סוג הטיול|איזה סוג/, list: TRIP_TYPES, kind: "multi" },
  { field: "accommodation", match: /לינה/, list: ACCOMMODATION, kind: "multi" },
  { field: "effortLevels", match: /מאמץ/, list: EFFORT_LEVELS, kind: "multi" },
  { field: "animalRiding", match: /בעלי חיים|רכיבה/, list: ANIMAL_RIDING, kind: "multi" },
  { field: "seaActivities", match: /(^|[\s,])ים([\s,?]|$)|שנורקל|צלילה/, list: SEA_ACTIVITIES, kind: "multi" },
  { field: "observant", match: /מסורת/, kind: "bool" },
  { field: "occupation", match: /עוסק|מקצוע/ },
];

function toKeys(values: unknown, list: Option[]): string[] {
  const raw = Array.isArray(values) ? values.map(String) : String(values ?? "").split(/[,;\n]/);
  const out: string[] = [];
  for (const v of raw.map((x) => x.trim()).filter(Boolean)) {
    const o = list.find((x) => x.key === v || x.label === v || x.label.includes(v) || v.includes(x.label));
    if (o) out.push(o.key);
  }
  return [...new Set(out)];
}

export type Answer = { question: string; value: unknown };

export function mapAnswers(answers: Answer[]): Prisma.CustomerUpdateInput {
  const data: Record<string, unknown> = {};
  for (const a of answers) {
    // Direct field keys are accepted as-is (e.g. {"question":"tripTypes","value":["TREKKING"]})
    const rule = RULES.find((r) => r.field === a.question) ?? RULES.find((r) => r.match.test(a.question));
    if (!rule || a.value == null || a.value === "") continue;
    if (rule.kind === "multi") data[rule.field] = toKeys(a.value, rule.list!);
    else if (rule.kind === "year") {
      const y = parseInt(String(a.value), 10);
      if (y > 1900 && y < 2030) {
        data.birthYear = y;
        data.ageGroup = ageGroupFromBirthYear(y);
      }
    } else if (rule.kind === "bool") data[rule.field] = /כן|yes|true/i.test(String(a.value));
    else data[rule.field] = Array.isArray(a.value) ? a.value.join(", ") : String(a.value);
  }
  return data as Prisma.CustomerUpdateInput;
}

// Accept Fillout's payload ({submission:{questions:[{name,value}]}}), a list of {question,value}, or a flat object
export function extractAnswers(body: Record<string, unknown>): Answer[] {
  const sub = (body.submission ?? body) as Record<string, unknown>;
  if (Array.isArray(sub.questions)) {
    return (sub.questions as { name?: string; question?: string; value?: unknown }[]).map((q) => ({ question: q.name ?? q.question ?? "", value: q.value }));
  }
  if (Array.isArray(body.answers)) return body.answers as Answer[];
  return Object.entries((body.answers as Record<string, unknown>) ?? body).map(([question, value]) => ({ question, value }));
}

export function findContact(answers: Answer[], body: Record<string, unknown>) {
  const get = (re: RegExp) => answers.find((a) => re.test(a.question))?.value;
  const params = ((body.submission as Record<string, unknown>)?.urlParameters ?? []) as { name: string; value: string }[];
  const param = (n: string) => params.find((p) => p.name === n)?.value;
  return {
    phone: String(body.phone ?? param("phone") ?? get(/טלפון|נייד|phone/i) ?? "") || null,
    email: String(body.email ?? param("email") ?? get(/מייל|email/i) ?? "") || null,
    name: String(body.name ?? param("name") ?? get(/^שם|name/i) ?? "") || null,
  };
}
