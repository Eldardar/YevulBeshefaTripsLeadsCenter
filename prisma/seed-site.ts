/* Placeholder content for the public website (until the WordPress content import).
 *
 *   npm run db:seed-site          – only if the site has no pages yet
 *   npm run db:seed-site -- --force  – also when pages exist (adds missing items, never deletes)
 *
 * Taxonomy terms are the real ones from earth-tours.co.il; trips, testimonials and articles are
 * placeholders marked "[דוגמה]" so they are easy to find and delete in the website admin.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const FORCE = process.argv.includes("--force");

const TERMS: Record<string, string[]> = {
  trip_type: ["גיאוגרפי למטיבי לכת", "אוהבי לכת", "טרקים", "מטיבי לכת", "גיאוגרפי"],
  trip_degree_effort: ["קל", "קל-בינוני", "בינוני", "בינוני-קשה", "קשה", "קשה ומאומץ"],
  trip_destination: [
    "טיולים לחרמון", "הרי אילת", "טיולים לאתיופיה", "טיולים לאלבניה", "טיולים לבולגריה", "טיולים לנפאל", "טיולים לקפריסין",
    "טיולים לסיני", "טיולים לירדן", "טיולים ליוון", "טיולים לכרתים", "טיולים לצפון יוון", "טיולים בארץ", "טיולים למדבר יהודה", "נגב", "ים המלח",
  ],
  trip_time: [
    "ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר",
    "טיולי חגים", "טיולי ראש השנה", "טיולי סוכות", "טיולי חנוכה", "טיולי פורים", "טיולים פסח", "טיולי שבועות", "טיולי קיץ", "טיולי סתיו", "טיולי חורף", "טיולי אביב",
  ],
  lodging_tag: ["אוהלים", "אירוח כפרי", "חדרים משותפים", "חדרים צנועים", "ללא לינה", "מלונות"],
  trip_tag: ["מדריך/ה א׳", "מדריך/ה ב׳", "מדריך/ה ג׳"],
};

const slugify = (s: string) => s.trim().replace(/\s+/g, "-").replace(/[׳"']/g, "");

const P = (t: string) => `<p>${t}</p>`;
const LOREM =
  "כאן יופיע תיאור הטיול. טקסט זמני לצורך עיצוב העמוד – יוחלף בתוכן האמיתי מהאתר הקיים לאחר ייבוא התוכן. המסלול עובר בנופים מרהיבים, בין פסגות, קניונים ונאות מדבר.";

type Demo = { slug: string; name: string; tagline: string; days: number; dest: string; type: string; effort: string; lodging: string; months: string[]; crm: { destination: string; tripType: string; effortLevel: string } };

const TRIPS: Demo[] = [
  { slug: "demo-sinai-trek", name: "מסע במרומי סיני", tagline: "5 ימים של שוטטות בין פסגות, בוסתנים ומנזרים.", days: 5, dest: "טיולים לסיני", type: "מטיבי לכת", effort: "בינוני-קשה", lodging: "אירוח כפרי", months: ["נובמבר", "מרץ"], crm: { destination: "SINAI", tripType: "TREKKING", effortLevel: "04" } },
  { slug: "demo-nepal-everest", name: "אוורסט בייס קמפ", tagline: "מסע משלחת אל מחנה הבסיס של האוורסט.", days: 16, dest: "טיולים לנפאל", type: "טרקים", effort: "קשה", lodging: "חדרים משותפים", months: ["אוקטובר"], crm: { destination: "NEPAL", tripType: "TREKKING", effortLevel: "05" } },
  { slug: "demo-crete", name: "כרתים – קניונים וחופים", tagline: "8 ימים של קניונים, כפרים וחופים נסתרים.", days: 8, dest: "טיולים לכרתים", type: "אוהבי לכת", effort: "בינוני", lodging: "מלונות", months: ["אפריל", "מאי"], crm: { destination: "CRETE", tripType: "TREKKING", effortLevel: "03" } },
  { slug: "demo-albania", name: "פסגות הבלקן באלבניה", tagline: "טרק בין כפרי הרים ואגמים קרחוניים.", days: 8, dest: "טיולים לאלבניה", type: "טרקים", effort: "קשה", lodging: "אירוח כפרי", months: ["יוני"], crm: { destination: "ALBANIA", tripType: "TREKKING", effortLevel: "05" } },
  { slug: "demo-ramon", name: "מכתש רמון – פריזמות", tagline: "יום טיול גיאוגרפי בלב המכתש.", days: 1, dest: "נגב", type: "גיאוגרפי", effort: "קל-בינוני", lodging: "ללא לינה", months: ["ינואר", "פברואר"], crm: { destination: "ISRAEL", tripType: "GEO_CULTURE", effortLevel: "02" } },
  { slug: "demo-cyprus", name: "קפריסין – הרי טרודוס", tagline: "שבוע של שבילים, יקבים וכפרי הרים.", days: 7, dest: "טיולים לקפריסין", type: "אוהבי לכת", effort: "בינוני", lodging: "מלונות", months: ["אפריל"], crm: { destination: "CYPRUS", tripType: "TREKKING", effortLevel: "03" } },
];

function content(t: Demo) {
  return {
    banner: {
      image: "/site/images/travel-calender-bg.jpg",
      mobileImage: "",
      shade: { color: "#1e0200", opacity: 0.8 },
      tagLine: P("טיול לדוגמה"),
      title: P(`"${t.name}"`),
      subTitle: P(t.tagline),
      content: P("ארץ – טיולים והרפתקאות בארץ ובעולם"),
    },
    highlights: {
      title: P("<strong>הכנו לכם תוכנית מטורפת להגשמת חלום!</strong>"),
      content: `<ul><li><strong>נקודת שיא ראשונה</strong> – תיאור קצר.</li><li><strong>נקודת שיא שנייה</strong> – תיאור קצר.</li><li><strong>נקודת שיא שלישית</strong> – תיאור קצר.</li><li>מסלולי עומק בנופים שלא תשכחו.</li></ul>`,
      image: "/site/images/ragistation_popup.jpg",
      video: "",
      quote: `<h5 style="text-align: center;">"…ציטוט קצר על הטיול יופיע כאן…"</h5>`,
      contentWidth: 55,
      imageWidth: 45,
    },
    leadForm: {
      title: `<h5><span style="color: #ffffff">זה נשמע טרק אדיר!</span></h5><h5><span style="color: #ffffff">אפשר לקבל את הפרטים למייל ?</span></h5>`,
      textAfter: `<p>לאחר מילוי הטופס ישלח מכתב עם הפרטים המלאים</p><p><strong><u>חשוב לבדוק גם בספאם או בקידום מכירות</u></strong></p>`,
    },
    tabs: { plan: "התכנית המלאה", dates: "תאריכי יציאה ומחירים", characteristics: "אופי הטיול", register: "הרשמה" },
    plan: [
      { title: `<h5><strong>התכנית המלאה של הטיול:</strong></h5>`, content: "", image: "" },
      ...Array.from({ length: Math.min(t.days, 4) }, (_, i) => ({
        title: P(`<strong>יום ${i + 1}: כותרת היום</strong>`),
        content: P(LOREM) + P("<strong>אורך המסלול:</strong> 10 ק״מ, <strong>משך הליכה:</strong> 6 שעות."),
        image: i % 2 === 0 ? "/site/images/travel-bg.jpg" : "/site/images/travel-calender-bg.jpg",
      })),
    ],
    planBottom: { yellow: P("<strong>הערה חשובה:</strong> התכנית המפורסמת היא התכנית הרצויה. ייתכנו שינויים בהתאם לתנאי השטח ומזג האוויר."), white: "" },
    cta: { content: `<h5><span style="color: #ffffff;">נשמע טרק מדהים !</span></h5><h5><span style="color: #ffffff;">איך משריינים מקום ?</span></h5>`, button: "לשריון מקום לחצו כאן" },
    characteristics: {
      image: "/site/images/travel-bg.jpg",
      shade: { color: "#ffffff", opacity: 0.9 },
      items: [
        { title: "דרגת מאמץ", content: P(`<strong>הטיול הוא בדרגת מאמץ: </strong>${t.effort}. ${LOREM}`) },
        { title: "מדריך ישראלי", content: P("הטיול מלווה על ידי מדריך ישראלי בכיר מצוות המדריכים שלנו.") },
        { title: "לינה", content: P(`סוג הלינה: ${t.lodging}.`) },
        { title: "כלכלה", content: "<ul><li>ארוחות בוקר וערב.</li><li>כיבוד בדרך.</li></ul>" },
      ],
    },
    includes: {
      rightTitle: "<h4>מחיר הטיול כולל:</h4>",
      right: "<ul><li>הדרכה מקצועית.</li><li>לינה לפי התכנית.</li><li>הסעות לאורך הטיול.</li></ul>",
      leftTitle: "<h4>המחיר אינו כולל:</h4>",
      left: "<ul><li>ביטוח נסיעות.</li><li>הוצאות אישיות.</li><li>טיפים.</li></ul>",
    },
    belowDates: "",
    cancellationPolicy: `<p><u>מדיניות ביטולים</u></p><p>טקסט זמני – מדיניות הביטולים תיובא מהאתר הקיים.</p>`,
    related: { title: "טיולים נוספים שיכולים לעניין אותך", slugs: [] },
  };
}

async function main() {
  const pages = await db.sitePage.count();
  if (pages > 0 && !FORCE) {
    console.log("site already has pages – skipping (use --force to add missing items)");
    return;
  }

  // Terms
  for (const [taxonomy, names] of Object.entries(TERMS)) {
    for (const [i, name] of names.entries()) {
      const slug = slugify(name);
      await db.siteTerm.upsert({ where: { taxonomy_slug: { taxonomy, slug } }, update: {}, create: { taxonomy, slug, name, sortOrder: i } });
    }
  }
  const term = async (taxonomy: string, name: string) => (await db.siteTerm.findUniqueOrThrow({ where: { taxonomy_slug: { taxonomy, slug: slugify(name) } } })).id;

  // Trips
  const year = new Date().getFullYear() + 1;
  for (const [i, t] of TRIPS.entries()) {
    if (await db.trip.findUnique({ where: { slug: t.slug } })) continue;
    const ids = [
      await term("trip_destination", t.dest),
      await term("trip_type", t.type),
      await term("trip_degree_effort", t.effort),
      await term("lodging_tag", t.lodging),
      await term("trip_tag", TERMS.trip_tag[i % 3]),
      ...(await Promise.all(t.months.map((m) => term("trip_time", m)))),
    ];
    const start = new Date(year, (i * 2 + 1) % 12, 3 + i * 4);
    const end = new Date(start.getTime() + (t.days - 1) * 86400000);
    await db.trip.create({
      data: {
        internalName: `[דוגמה] ${t.name}`,
        publicName: t.name,
        destination: t.crm.destination,
        tripType: t.crm.tripType,
        effortLevel: t.crm.effortLevel,
        slug: t.slug,
        published: true,
        siteOrder: i,
        cardTitle: P(t.name),
        cardText: P(t.tagline),
        cardImage: "/site/images/placeholder-trip.svg",
        days: t.days,
        content: content(t),
        seoTitle: `${t.name} | ארץ – טיולים והרפתקאות`,
        seoDescription: t.tagline,
        terms: { connect: ids.map((id) => ({ id })) },
        departures: {
          create: [
            { startDate: start, endDate: end, price: 1500 + i * 900, currency: i === 1 ? "$" : "₪", singleSupplement: 450, guideName: TERMS.trip_tag[i % 3], capacity: 20 },
            { startDate: new Date(start.getTime() + 60 * 86400000), endDate: new Date(end.getTime() + 60 * 86400000), price: 1500 + i * 900, currency: i === 1 ? "$" : "₪", singleSupplement: 450, guideName: TERMS.trip_tag[(i + 1) % 3], capacity: 20, siteStatus: "מקומות אחרונים" },
          ],
        },
      },
    });
  }

  // Testimonials
  if ((await db.testimonial.count()) === 0) {
    const trips = await db.trip.findMany({ where: { slug: { startsWith: "demo-" } }, select: { id: true } });
    for (let i = 0; i < 6; i++) {
      await db.testimonial.create({
        data: {
          slug: `demo-testimonial-${i + 1}`,
          name: `[דוגמה] שם המטייל/ת ${i + 1}`,
          quote: "…ציטוט זמני של מטייל/ת מרוצה. יוחלף בעדויות האמיתיות מהאתר הקיים…",
          content: P("טקסט ההמלצה המלא יופיע כאן."),
          tripId: trips[i % trips.length]?.id,
          showOnHome: true,
          sortOrder: i,
        },
      });
    }
  }

  // Pages
  const page = async (kind: string, slug: string, title: string, template: string, extra: Record<string, unknown> = {}) => {
    await db.sitePage.upsert({ where: { kind_slug: { kind, slug } }, update: {}, create: { kind, slug, title, template, ...extra } });
  };
  await page("PAGE", "home", "דף הבית", "HOME", { seoTitle: "ארץ - טיולים והרפתקאות", data: {} });
  await page("PAGE", "לוח-טיולים", "לוח טיולים", "SCHEDULE", { data: { bannerImage: "/site/images/travel-calender-bg.jpg" } });
  await page("PAGE", "ממליצים-עלינו", "ממליצים עלינו", "TESTIMONIALS");
  await page("PAGE", "כתבות", "כתבות", "ARTICLES");
  await page("PAGE", "צור-קשר", "צור קשר", "DEFAULT", { body: P("נשמח לעמוד לשירותכם. מלאו את הטופס בתחתית העמוד או התקשרו אלינו.") });
  await page("PAGE", "תקנון-האתר-תנאי-שימוש-באתר", "תקנון האתר – תנאי שימוש באתר", "DEFAULT", { body: P("טקסט זמני – התקנון יובא מהאתר הקיים.") });
  await page("PAGE", "תנאי-הרשמה-ורכישה-באתר", "תנאי הרשמה ורכישה באתר", "DEFAULT", { body: P("טקסט זמני – תנאי ההרשמה יובאו מהאתר הקיים.") });
  for (let i = 1; i <= 3; i++) {
    await page("POST", `demo-article-${i}`, `[דוגמה] כותרת כתבה ${i}`, "DEFAULT", {
      excerpt: "תקציר קצר של הכתבה",
      image: "/site/images/travel-bg.jpg",
      body: P(LOREM) + P(LOREM),
    });
  }
  console.log("website placeholder content ready");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
