// Domain vocabulary taken from the requirements document (אפיון מערכת CRM).
// Keys are stored in the DB; labels are what users see.

export type Option = { key: string; label: string };

const opts = (pairs: [string, string][]): Option[] => pairs.map(([key, label]) => ({ key, label }));

export const labelOf = (list: Option[], key: string | null | undefined) =>
  list.find((o) => o.key === key)?.label ?? key ?? "";

// ── Customer profiling ──
export const AGE_GROUPS = opts([
  ["UNSET", "טרם נקבע"],
  ["YOUNG", "צעירים 20-50"],
  ["ADULT", "בוגרים 40-70"],
  ["SENIOR", "ותיקים 70+"],
  ["FAMILY_5", "משפחות מעל גיל 5"],
  ["FAMILY_12", "משפחות מעל גיל 12"],
  ["PARENT_TEEN", "הורה ונער"],
  ["BAR_MITZVA", "בני מצווה"],
]);

export const TRIP_TYPES = opts([
  ["ALPINE", "אלפיניזם ופסגות"],
  ["TREKKING", "מטיבי לכת וטרקים"],
  ["GEO_CULTURE", "גאוגרפי ותרבויות"],
  ["JEEPS", "ג'יפים"],
  ["BIKES", "אופניים"],
  ["CANYONING", "גלישה וקניונינג"],
  ["DIVING", "צלילה"],
  ["CONTENT", "תוכן, סדנאות והתפתחות"],
]);

export const ACCOMMODATION = opts([
  ["FIELD_SLEEPING_BAGS", "שטח - שקי שינה"],
  ["BORDERLINE_SLEEPING_BAGS", "גבולי שקי שינה"],
  ["OK_NO_SHOWER", "סבבה בלי מקלחת"],
  ["BORDERLINE_NO_SHOWER", "גבולי ללא מקלחות"],
  ["CAMPING_SHARED_SHOWERS", "אוהלים בקמפינג מסודר, מקלחות משותפות"],
  ["CABINS_SHARED", "בקתות וחדרים משותפים"],
  ["SIMPLE_HOTELS", "מלונות פשוטים / אירוח כפרי"],
  ["LUXURY_HOTELS", "מלונות מפוארים"],
]);

export const EFFORT_LEVELS = opts([
  ["00", "00 מונגש"],
  ["01", "01 קל"],
  ["02", "02 קל-בינוני"],
  ["03", "03 בינוני"],
  ["04", "04 בינוני-קשה"],
  ["05", "05 קשה"],
]);

export const ANIMAL_RIDING = opts([
  ["NO_WAY", "בשום אופן"],
  ["HESITANT", "חושש"],
  ["POSSIBLE", "אפשרי"],
]);

export const SEA_ACTIVITIES = opts([
  ["SNORKELING", "שנורקלינג"],
  ["DIVING", "צלילה"],
  ["NO_SEA", "לא נכנסים לים"],
  ["CANT_SWIM", "לא יודעים לשחות"],
]);

// ── Inquiry custom fields ──
export const HOW_HEARD = opts([
  ["FB_ORGANIC", "פייסבוק אורגני"],
  ["FB_PAID", "פייסבוק ממומן"],
  ["ARTICLE", "קידום כתבה"],
  ["GOOGLE", "חיפוש בגוגל"],
  ["FRIEND", "חבר מביא חבר"],
  ["WORD_OF_MOUTH", "המלצה - פה לאוזן"],
]);

export const FAMILY_AUDIENCE = opts([
  ["TODDLERS", "משפחות קטנטנים"],
  ["TEENS", "משפחות נוער"],
  ["BAR_MITZVA", "בני מצווה"],
]);

export const DESTINATIONS = opts([
  ["CRETE", "כרתים"],
  ["CYPRUS", "קפריסין"],
  ["ALBANIA", "אלבניה"],
  ["BULGARIA", "בולגריה"],
  ["NEPAL", "נפאל"],
  ["SINAI", "סיני"],
  ["ISRAEL", "טיולים בארץ"],
]);

// ── Lead sources ──
export const LEAD_SOURCES = opts([
  ["WEBSITE_FORM", "טופס לידים באתר"],
  ["FACEBOOK_FORM", "טופס לידים פייסבוק"],
  ["WEBSITE_CONTACT", "טופס פניה באתר"],
  ["WEBSITE_BOT", "בוט נציג באתר"],
  ["WHATSAPP_BOT", "בוט ווצאפ"],
  ["MESSENGER_BOT", "בוט מסנג'ר"],
  ["GOOGLE", "גוגל"],
  ["PHONE", "שיחה טלפונית"],
  ["MISSED_CALL", "שיחה שלא נענתה"],
  ["EMAIL", "מייל"],
  ["WHATSAPP", "ווצאפ"],
  ["AI_BOT", "בוט נציג מכירות AI"],
  ["REFERRAL", "חבר מביא חבר"],
  ["COMPANION", "מטייל/ת בהזמנה של לקוח אחר"],
  ["MANUAL", "הזנה ידנית"],
  ["OTHER", "אחר"],
]);

// Website "new message" topic (הודעה חדשה שהתקבלה מהאתר)
export const WEBSITE_TOPICS = opts([
  ["GENERAL", "מתעניין/ת במידע כללי"],
  ["SPECIFIC_TRIP", "מתעניין/ת בטיול ספציפי"],
  ["REGISTER", "מעוניין/ת להירשם לטיול"],
  ["EXISTING_ORDER", "בירור/שינוי הזמנה קיימת"],
  ["OTHER", "אחר"],
]);

// ── Inquiry pipeline ──
export type StageKey = "NEW" | "PROCESS" | "REGISTERED" | "CLOSED";

export const STAGES: { key: StageKey; label: string; hint: string; color: string }[] = [
  { key: "NEW", label: "פניה חדשה", hint: "שיחת מיון", color: "sky" },
  { key: "PROCESS", label: "ליד בתהליך", hint: "שיחת פולואפ", color: "amber" },
  { key: "REGISTERED", label: "ליד נרשם", hint: "הרשמה וטיול", color: "emerald" },
  { key: "CLOSED", label: "פניה נסגרה", hint: "יצא מהפייפליין", color: "zinc" },
];

export type StatusDef = { key: string; label: string; stage: StageKey };

export const STATUSES: StatusDef[] = [
  { key: "NEW", label: "ליד חדש - טרם טופל", stage: "NEW" },
  { key: "NEW_UNAVAILABLE_1", label: "לא זמין ניסיון 1", stage: "NEW" },
  { key: "NEW_UNAVAILABLE_2", label: "לא זמין ניסיון 2", stage: "NEW" },
  { key: "NEW_NO_ANSWER_1", label: "לא ענה ניסיון 1", stage: "NEW" },
  { key: "NEW_NO_ANSWER_2", label: "לא ענה ניסיון 2", stage: "NEW" },
  { key: "NEW_ANSWERED_BUSY", label: "ענה ולא פנוי", stage: "NEW" },
  { key: "NEW_WHATSAPP_AFTER_3", label: "ענה בווצאפ לאחר ניסיון 3", stage: "NEW" },
  { key: "NEW_SORTED", label: "ענה ועבר אבחון, מיון ופרזנטציה", stage: "NEW" },

  { key: "PROC_UNAVAILABLE_1", label: "לא זמין ניסיון 1", stage: "PROCESS" },
  { key: "PROC_UNAVAILABLE_2", label: "לא זמין ניסיון 2", stage: "PROCESS" },
  { key: "PROC_NO_ANSWER_1", label: "לא ענה ניסיון 1", stage: "PROCESS" },
  { key: "PROC_NO_ANSWER_2", label: "לא ענה ניסיון 2", stage: "PROCESS" },
  { key: "PROC_ANSWERED_BUSY", label: "ענה ולא פנוי", stage: "PROCESS" },
  { key: "PROC_OBJECTIONS", label: "ענה והעלה התנגדויות", stage: "PROCESS" },
  { key: "PROC_PURCHASED", label: "ענה ורכש", stage: "PROCESS" },
  { key: "PROC_UNDECIDED", label: "מתלבט בין טיולים שונים", stage: "PROCESS" },
  { key: "PROC_WANTS_SPECIFIC", label: "מעוניין להירשם לטיול ספציפי", stage: "PROCESS" },

  { key: "REG_NEW", label: "נרשם חדש", stage: "REGISTERED" },
  { key: "REG_DONE", label: "סיים הרשמה", stage: "REGISTERED" },
  { key: "REG_RETURNED", label: "חזר מטיול", stage: "REGISTERED" },

  { key: "CLOSED_BAD_PHONE", label: "מספר טלפון לא תקין", stage: "CLOSED" },
  { key: "CLOSED_UNAVAILABLE_3", label: "לא זמין ניסיון 3", stage: "CLOSED" },
  { key: "CLOSED_NO_ANSWER_3", label: "לא ענה ניסיון 3", stage: "CLOSED" },
  { key: "CLOSED_NOT_INTERESTED", label: "ענה ולא מעוניין", stage: "CLOSED" },
  { key: "CLOSED_CANCELED", label: "סגר וביטל השתתפות", stage: "CLOSED" },
  { key: "CLOSED_FUTURE", label: "לחזור בעתיד", stage: "CLOSED" },
  { key: "CLOSED_NOT_RELEVANT", label: "לא רלוונטי", stage: "CLOSED" },
  { key: "CLOSED_NOT_QUALIFIED", label: "לא עומד בתנאי סף", stage: "CLOSED" },
  { key: "CLOSED_NOT_CONVINCED", label: "לא השתכנע", stage: "CLOSED" },
  { key: "CLOSED_NO_RESPONSE", label: "אין מענה כלל", stage: "CLOSED" },
  { key: "CLOSED_DUPLICATE", label: "ליד כפול", stage: "CLOSED" },
  { key: "CLOSED_FAULTY", label: "ליד תקול", stage: "CLOSED" },
];

export const statusDef = (key: string) => STATUSES.find((s) => s.key === key);
export const statusLabel = (key: string) => statusDef(key)?.label ?? key;
export const stageOf = (key: string): StageKey => statusDef(key)?.stage ?? "NEW";
export const stageDef = (key: StageKey) => STAGES.find((s) => s.key === key)!;
export const statusesOfStage = (stage: StageKey) => STATUSES.filter((s) => s.stage === stage);

// Closed statuses that make a lead "barren" (ליד עקר) for the lead-quality metric
export const BARREN_STATUSES = [
  "CLOSED_BAD_PHONE",
  "CLOSED_NOT_RELEVANT",
  "CLOSED_NOT_QUALIFIED",
  "CLOSED_DUPLICATE",
  "CLOSED_FAULTY",
];

// An inquiry is "active" for 60 days after it was opened (פניה חדשה-פעילה / ישנה)
export const INQUIRY_ACTIVE_DAYS = 60;

// ── Calls ──
export const CALL_OUTCOMES = opts([
  ["UNAVAILABLE", "לא זמין"],
  ["NO_ANSWER", "לא ענה"],
  ["BAD_PHONE", "מספר לא תקין"],
  ["ANSWERED_BUSY", "ענה ולא פנוי"],
  ["ANSWERED_NOT_INTERESTED", "ענה ולא מעוניין"],
  ["ANSWERED_SORTED", "ענה ועבר מיון ופרזנטציה"],
  ["ANSWERED_FIT", "ענה ונמצא מתאים לטיולים שלנו"],
  ["ANSWERED_OBJECTIONS", "ענה והעלה התנגדויות"],
  ["ANSWERED_FOLLOWUP", "ענה לשיחת פולואפ"],
  ["ANSWERED_PURCHASED", "ענה ורכש"],
  ["INBOUND", "שיחה נכנסת"],
  ["MISSED_INBOUND", "שיחה נכנסת שלא נענתה"],
]);

// ── Messaging ──
export const CHANNELS = opts([
  ["WHATSAPP", "ווצאפ"],
  ["SMS", "SMS"],
  ["EMAIL", "מייל"],
]);

export const TEMPLATE_KINDS = opts([
  ["SHORT", "מסר קצר"],
  ["LONG", "מסר ארוך"],
  ["LINK", "קישור (טיול / הרשמה / תשלום)"],
  ["VIDEO", "וידאו"],
  ["IMAGE", "תמונה"],
  ["NEWSLETTER", "ניוזלטר"],
  ["EMAIL", "מייל מעוצב"],
]);

export const INTERACTION_TYPES = opts([
  ["NOTE", "הערה / סיכום שיחה"],
  ["CALL", "שיחה טלפונית"],
  ["WHATSAPP", "ווצאפ"],
  ["SMS", "SMS"],
  ["EMAIL", "מייל"],
  ["STATUS", "שינוי סטטוס"],
  ["FORM", "מילוי טופס"],
  ["LIST", "רשימות"],
  ["ORDER", "הזמנה"],
  ["TASK", "תזכורת"],
  ["DOCUMENT", "מסמך"],
  ["SYSTEM", "מערכת"],
]);

// ── Trips & orders ──
export const DEPARTURE_STATUSES = opts([
  ["OPEN", "פתוח להרשמה"],
  ["SOLD_OUT", "סולד אאוט"],
  ["CANCELED", "בוטל"],
  ["COMPLETED", "הסתיים"],
]);

export const ORDER_STATUSES = opts([
  ["PENDING", "ממתין לתשלום"],
  ["CONFIRMED", "מאושר"],
  ["CANCELED", "בוטל"],
  ["COMPLETED", "חזר מהטיול"],
]);

export const ORDER_CHANNELS = opts([
  ["PHONE", "רכישה טלפונית"],
  ["WEBSITE", "רכישה עצמאית באתר"],
]);

// ── Traveler details ──
export const GENDERS = opts([
  ["MALE", "זכר"],
  ["FEMALE", "נקבה"],
  ["OTHER", "אחר"],
]);

export const FOOD_PREFERENCES = opts([
  ["רגיל", "רגיל"],
  ["צמחוני", "צמחוני"],
  ["טבעוני", "טבעוני"],
]);

export const FLIGHT_BOOKING = opts([
  ["US", "אנחנו מזמינים את הטיסות"],
  ["SELF", "המטייל מזמין בעצמו"],
]);

export const ROOM_LEVELS = opts([
  ["single", "חדר ליחיד"],
  ["standard", "סטנדרט"],
  ["premium", "פרימיום"],
]);

export const DOCUMENT_KINDS = opts([
  ["PASSPORT", "צילום דרכון"],
  ["EXPECTATIONS_FORM", "טופס תיאום ציפיות"],
  ["TRAVEL_INSURANCE", "ביטוח נסיעות"],
  ["INVOICE", "חשבונית"],
  ["FLIGHT_TICKET", "כרטיס טיסה"],
  ["FEEDBACK", "משוב"],
  ["PHOTOS", "תמונות"],
  ["OTHER", "אחר"],
]);

// Documents every registered traveler must send in
export const REQUIRED_DOCUMENTS = ["PASSPORT", "EXPECTATIONS_FORM", "TRAVEL_INSURANCE"];

export const PRESENCE = opts([
  ["AVAILABLE", "זמין"],
  ["IN_CALL", "בשיחה"],
  ["BREAK", "בהפסקה"],
]);

export const ROLES = opts([
  ["ADMIN", "מנהל"],
  ["SALES", "נציג מכירות"],
]);
