// Shapes of the website content stored as JSON (Trip.content, SitePage.data, Setting "site").
// They mirror the ACF field groups of the old WordPress theme ("Sini") so pages render the same way.

// Always linked from the footer menu (appended there if the saved menu lacks it).
export const PRIVACY_URL = "/privacy/";

export type Link = { title: string; url: string; newTab?: boolean };

// Dark overlay on top of a background image (ACF "Choose A Shade")
export type Shade = { color: string; opacity: number };

export const TAXONOMIES = [
  { key: "trip_type", label: "סוג הטיול", plural: "סוגי טיול" },
  { key: "trip_destination", label: "יעד / מדינה", plural: "יעדים" },
  { key: "trip_degree_effort", label: "דרגת מאמץ", plural: "דרגות מאמץ" },
  { key: "trip_time", label: "מתי", plural: "עונות / חודשים" },
  { key: "trip_day", label: "מספר ימים", plural: "מספרי ימים" },
  { key: "trip_tag", label: "מדריך", plural: "מדריכים" },
  { key: "lodging_tag", label: "סוג לינה", plural: "סוגי לינה" },
] as const;
export type TaxonomyKey = (typeof TAXONOMIES)[number]["key"];
export const isTaxonomy = (k: string): k is TaxonomyKey => TAXONOMIES.some((t) => t.key === k);

export type TripContent = {
  banner: {
    image: string;
    mobileImage: string;
    shade: Shade;
    tagLine: string; // rich text above the title
    title: string; // rich text (h1)
    subTitle: string; // rich text (h2)
    content: string; // rich text (h4)
  };
  highlights: {
    title: string; // rich text
    content: string; // rich text (bullets)
    image: string;
    video: string; // YouTube/Vimeo URL instead of the image
    quote: string; // rich text
    contentWidth: number; // %
    imageWidth: number; // %
  };
  // Lead form block in the highlights section
  leadForm: { title: string; textAfter: string };
  tabs: { plan: string; dates: string; characteristics: string; recommendations: string; register: string };
  plan: { title: string; content: string; image: string }[];
  planBottom: { yellow: string; white: string };
  cta: { content: string; button: string };
  characteristics: { image: string; shade: Shade; items: { title: string; content: string }[] };
  includes: { leftTitle: string; left: string; rightTitle: string; right: string };
  belowDates: string;
  cancellationPolicy: string;
  related: { title: string; slugs: string[] };
  // "מטיילים מספרים" section: testimonial slugs in order (empty = testimonials linked to this trip)
  testimonials: { title: string; slugs: string[] };
};

export const EMPTY_SHADE: Shade = { color: "#1e0200", opacity: 0.8 };

export const EMPTY_TRIP_CONTENT: TripContent = {
  banner: { image: "", mobileImage: "", shade: EMPTY_SHADE, tagLine: "", title: "", subTitle: "", content: "" },
  highlights: { title: "", content: "", image: "", video: "", quote: "", contentWidth: 55, imageWidth: 45 },
  leadForm: { title: "", textAfter: "" },
  tabs: { plan: "התכנית המלאה", dates: "תאריכי יציאה ומחירים", characteristics: "אופי הטיול", recommendations: "המלצות", register: "הרשמה" },
  plan: [],
  planBottom: { yellow: "", white: "" },
  cta: { content: "", button: "לשריון מקום לחצו כאן" },
  characteristics: { image: "", shade: { color: "#ffffff", opacity: 0.9 }, items: [] },
  includes: { leftTitle: "", left: "", rightTitle: "", right: "" },
  belowDates: "",
  cancellationPolicy: "",
  related: { title: "טיולים נוספים שיכולים לעניין אותך", slugs: [] },
  testimonials: { title: "מטיילים מספרים", slugs: [] },
};

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

// Deep-merge stored JSON over the defaults so older/partial records always render
function merge<T>(base: T, v: unknown): T {
  if (Array.isArray(base)) return (Array.isArray(v) ? v : base) as T;
  if (isObj(base)) {
    const out: Record<string, unknown> = { ...base };
    if (isObj(v)) for (const k of Object.keys(base)) out[k] = merge((base as Record<string, unknown>)[k], v[k]);
    return out as T;
  }
  if (v === undefined || v === null) return base;
  return (typeof v === typeof base ? v : base) as T;
}

// Arrays have no defaults to merge against, so their items are normalized explicitly
const items = <T>(list: unknown, template: T): T[] => (Array.isArray(list) ? list.filter(isObj).map((x) => merge(template, x)) : []);
const strings = (list: unknown): string[] => (Array.isArray(list) ? list.filter((x): x is string => typeof x === "string" && x !== "") : []);

export const tripContent = (v: unknown): TripContent => {
  const c = merge(EMPTY_TRIP_CONTENT, v);
  c.plan = items(c.plan, { title: "", content: "", image: "" });
  c.characteristics.items = items(c.characteristics.items, { title: "", content: "" });
  c.related.slugs = strings(c.related.slugs);
  c.testimonials.slugs = strings(c.testimonials.slugs);
  return c;
};

// ---- Global site settings (ACF options page "Theme Setting") ----
export type MenuItem = { title: string; url: string };

export type SiteSettings = {
  siteName: string;
  logo: string;
  phoneHeading: string;
  phone: Link;
  headerSocial: { icon: string; url: string }[];
  headerMenu: MenuItem[];
  search: { col1: [string, string]; col2: [string, string]; col3: [string, string]; col4: [string, string] };
  footer: {
    background: string;
    formHeading: string;
    helpHeading: string;
    helpSubHeading: string;
    helpContacts: { icon: string; title: string; url: string }[];
    hoursHeading: string;
    hours: string; // rich text
    about: string; // rich text
    menu1Heading: string;
    menu1: MenuItem[];
    menu2Heading: string;
    menu2: MenuItem[];
    newsletterHeading: string;
    socialHeading: string;
    social: { icon: string; url: string }[];
    copyright: string;
    creditText: string;
    creditUrl: string;
  };
  register: { background: string; title: string; subTitle: string };
  popup: { enabled: boolean; delaySeconds: number; title: string; footer: string };
  effortLegend: string; // rich text shown in the "מקרא דרגות מאמץ" modal
  consentText: string;
  marketingConsentText: string;
  whatsappGroup: { text: string; url: string };
  analytics: { facebookPixelId: string; googleTagId: string };
};

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteName: "ארץ - טיולים והרפתקאות",
  logo: "/site/images/logo.svg",
  phoneHeading: "להזמנות התקשרו",
  phone: { title: "053-2211206", url: "tel:+053-2211206", newTab: true },
  headerSocial: [
    { icon: "/site/images/whatsapp-icon.svg", url: "https://api.whatsapp.com/send?phone=+972532211206&text=Hello" },
    { icon: "/site/images/mail-icon.svg", url: "mailto:earth.tours.co.il@gmail.com" },
  ],
  headerMenu: [
    { title: "לוח טיולים", url: "/לוח-טיולים/" },
    { title: "טיולים קרובים", url: "/?s" },
    { title: "ממליצים עלינו", url: "/ממליצים-עלינו/" },
    { title: "צור קשר", url: "/צור-קשר/" },
  ],
  search: {
    col1: ["מתי?", "עונה / חודש"],
    col2: ["מה / למי?", "סוג הטיול / קהל ספציפי / קבוצת גיל"],
    col3: ["איזה?", "דרגת מאמץ"],
    col4: ["לאן?", "יעד / מדינה"],
  },
  footer: {
    background: "/site/images/travel-bg.jpg",
    formHeading: "נשמח לעזור לכם ולעמוד לשירותכם בכל נושא",
    helpHeading: "צריכים עזרה?",
    helpSubHeading: "דברו עם היועצים שלנו:",
    helpContacts: [
      { icon: "/site/images/logos_whatsapp.svg", title: "053-2211206", url: "https://api.whatsapp.com/send?phone=+972532211206&text=Hello" },
      { icon: "/site/images/black-call.svg", title: "053-2211206", url: "tel:+053-2211206" },
      { icon: "/site/images/black-mail.svg", title: "earth.tours.co.il@gmail.com", url: "mailto:earth.tours.co.il@gmail.com" },
    ],
    hoursHeading: "ארץ - טיולים והרפתקאות",
    hours: "<p><strong>שעות פעילות:</strong> ימים א-ה 09:00-17:00</p>",
    about:
      "<p>אנו מתמחים בבניית מסלולים ובארגון<br /> טיולי איכות למגוון יעדים בעולם.<br /> אנו ניצור עבורכם חוויות חדשות, מרגשות<br /> ובלתי נשכחות.</p>",
    menu1Heading: "קישורים",
    menu1: [
      { title: "ממליצים עלינו", url: "/ממליצים-עלינו/" },
      { title: "תקנון אתר", url: "/תקנון-האתר-תנאי-שימוש-באתר/" },
      { title: "תנאי הרשמה ורכישה באתר", url: "/תנאי-הרשמה-ורכישה-באתר/" },
      { title: "מדיניות פרטיות", url: PRIVACY_URL },
      { title: "צרו קשר", url: "/צור-קשר/" },
    ],
    menu2Heading: "הטיולים שלנו",
    menu2: [
      { title: "טרקים", url: "/trip_type/טרקים/" },
      { title: "טיולים למטיבי לכת", url: "/trip_type/מטיבי-לכת/" },
      { title: "אוהבי לכת", url: "/trip_type/אוהבי-לכת/" },
    ],
    newsletterHeading: "הרשמה לעדכונים",
    socialHeading: "עקבו אחרינו",
    social: [
      { icon: "/site/images/youtube.svg", url: "#" },
      { icon: "/site/images/TikTok.svg", url: "#" },
      { icon: "/site/images/instagram.svg", url: "https://www.instagram.com/eretz_tours/" },
      { icon: "/site/images/facebook.svg", url: "#" },
    ],
    copyright: "כל הזכויות שמורות לארץ - טיולים והרפתקאות",
    creditText: "",
    creditUrl: "",
  },
  register: { background: "/site/images/travel-calender-bg.jpg", title: "הישארו מעודכנים וקבלו והטבות מיוחדות", subTitle: "להרשמה מלאו את הפרטים:" },
  popup: { enabled: false, delaySeconds: 30, title: "הי, רגע, לפני שאתם יוצאים <br> אנחנו מזמינים אתכם להישאר מעודכנים בטיולים הכי יפים", footer: "ללא שום התחייבות" },
  effortLegend: "<h3>מקרא דרגות מאמץ</h3><p><strong>קל</strong> – הליכה של עד 3 שעות ביום.</p><p><strong>בינוני</strong> – הליכה של 4-6 שעות ביום.</p><p><strong>קשה</strong> – הליכה ארוכה ומאומצת.</p>",
  consentText: 'אני מאשר/ת קבלת מידע מ"ארץ טיולים והרפתקאות"',
  marketingConsentText: 'אני מאשר/ת קבלת מידע פרסומי מ"ארץ טיולים והרפתקאות"',
  whatsappGroup: { text: "הצטרפו לקבוצה השקטה בווצאפ כאן", url: "" },
  analytics: { facebookPixelId: "", googleTagId: "" },
};

export const siteSettings = (v: unknown): SiteSettings => {
  const s = merge(DEFAULT_SITE_SETTINGS, v);
  const menu = { title: "", url: "" };
  const icon = { icon: "", url: "" };
  s.headerMenu = items(s.headerMenu, menu);
  s.headerSocial = items(s.headerSocial, icon);
  s.footer.menu1 = items(s.footer.menu1, menu);
  s.footer.menu2 = items(s.footer.menu2, menu);
  s.footer.social = items(s.footer.social, icon);
  s.footer.helpContacts = items(s.footer.helpContacts, { icon: "", title: "", url: "" });
  for (const k of ["col1", "col2", "col3", "col4"] as const) {
    const col = s.search[k];
    s.search[k] = [String(col?.[0] ?? ""), String(col?.[1] ?? "")];
  }
  return s;
};

// ---- Page template data ----
export type HomeData = {
  bannerImage: string;
  bannerLogo: string;
  bannerTitle: string;
  specialTitle: string;
  featuredSlugs: string[]; // empty = newest published trips
  testimonialsTitle: string;
  testimonialsBackground: string;
};

export const DEFAULT_HOME: HomeData = {
  bannerImage: "/site/images/travel-calender-bg.jpg",
  bannerLogo: "/site/images/banner-logo.svg",
  bannerTitle: "טיולים והרפתקאות בארץ ובעולם",
  specialTitle: "כאן ההרפתקה מתחילה",
  featuredSlugs: [],
  testimonialsTitle: "מטיילים מספרים",
  testimonialsBackground: "/site/images/travel-bg.jpg",
};

export const homeData = (v: unknown): HomeData => {
  const h = merge(DEFAULT_HOME, v);
  h.featuredSlugs = strings(h.featuredSlugs);
  return h;
};

export type BannerData = { bannerImage: string; tripSlug: string };
// tripSlug: landing pages show that trip's page (WordPress "select_product")
export const bannerData = (v: unknown): BannerData => merge({ bannerImage: "/site/images/travel-calender-bg.jpg", tripSlug: "" }, v);

export const PAGE_KINDS = [
  { key: "PAGE", label: "עמוד", plural: "עמודים" },
  { key: "POST", label: "כתבה", plural: "כתבות" },
  { key: "LANDING", label: "דף נחיתה", plural: "דפי נחיתה" },
  { key: "THANKYOU", label: "דף תודה", plural: "דפי תודה" },
] as const;

export const PAGE_TEMPLATES = [
  { key: "DEFAULT", label: "עמוד תוכן רגיל" },
  { key: "HOME", label: "דף הבית" },
  { key: "SCHEDULE", label: "לוח טיולים" },
  { key: "TESTIMONIALS", label: "ממליצים עלינו" },
  { key: "ARTICLES", label: "רשימת כתבות" },
  { key: "THANKYOU", label: "דף תודה" },
] as const;
