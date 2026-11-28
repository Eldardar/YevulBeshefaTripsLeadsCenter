/* Demo / bootstrap data for טיולים בשפע.
 *
 * Runs on every start but only seeds an empty database (no users yet).
 *
 * Accounts (password = SEED_PASSWORD; in development it defaults to "Beshefa2026!",
 * in production a random password is generated and printed to the logs once):
 *   admin@tiyulim.local   – מנהל        (SEED_ADMIN_EMAIL overrides)
 *   dana@tiyulim.local    – נציגה       (demo data only)
 *   yossi@tiyulim.local   – נציג        (demo data only)
 *   noa@tiyulim.local     – נציגה       (demo data only)
 *
 * Demo customers / trips / orders are created when SEED_DEMO=true (default: on in development, off in production).
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";

process.env.MESSAGING_PROVIDER = "sandbox";

const db = new PrismaClient();
const PROD = process.env.NODE_ENV === "production";
const GENERATED = !process.env.SEED_PASSWORD && PROD;
const PASSWORD = process.env.SEED_PASSWORD || (PROD ? randomBytes(9).toString("base64url") : "Beshefa2026!");
const DEMO = process.env.SEED_DEMO ? process.env.SEED_DEMO === "true" : !PROD;
const ADMIN_EMAIL = (process.env.SEED_ADMIN_EMAIL || "admin@tiyulim.local").toLowerCase();

let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
const pickSome = <T,>(a: T[], max = 3) => [...new Set(Array.from({ length: 1 + Math.floor(rand() * max) }, () => pick(a)))];
const daysFromNow = (d: number, hour = 9) => {
  const x = new Date();
  x.setUTCDate(x.getUTCDate() + d);
  x.setUTCHours(hour - 2, 0, 0, 0);
  return x;
};

async function main() {
  const existing = await db.user.count();
  if (existing > 0) {
    console.log("[seed] database already initialized – skipping");
    return;
  }

  const hash = await bcrypt.hash(PASSWORD, 10);
  const admin = await db.user.create({
    data: { name: "מנהל מערכת", email: ADMIN_EMAIL, passwordHash: hash, role: "ADMIN", receivesLeads: false, phone: "0501111111" },
  });

  // ── Note & reminder library ──
  const noteLib: Record<string, Record<string, string>> = {
    "שיחת מיון": {
      "ענה ולא פנוי": "ענה ולא פנוי, ביקש שנחזור אליו בשעות הערב.",
      "עבר מיון": "עבר שיחת מיון ופרזנטציה. מתאים לטיולי מטיבי לכת, שלחתי פרטים על הטיול המתאים.",
      "לא מתאים": "לא עומד בתנאי הסף של הטיולים שלנו (רמת מאמץ / גיל).",
    },
    "פולואפ": {
      "מתלבט": "מתלבט בין שני טיולים, שלחתי השוואה. לחזור בעוד יומיים.",
      "התנגדות מחיר": "העלה התנגדות למחיר. הצעתי פריסת תשלומים, לחזור אחרי שיתייעץ עם בן/בת הזוג.",
      "שלחתי דף הרשמה": "שלחתי קישור לדף הרשמה ותשלום. לוודא שהשלים את ההרשמה.",
    },
    "נרשמים": {
      "חסרים מסמכים": "חסר צילום דרכון / טופס תיאום ציפיות. לתזכר בווצאפ.",
      "בקשות מיוחדות": "בקשות מיוחדות בתזונה/לינה – להעביר לצוות האופרציה.",
    },
  };
  let i = 0;
  for (const [folder, items] of Object.entries(noteLib)) {
    const f = await db.noteFolder.create({ data: { name: folder, sort: i++ } });
    let j = 0;
    for (const [title, body] of Object.entries(items)) await db.noteTemplate.create({ data: { folderId: f.id, title, body, sort: j++ } });
  }

  // ── Message library (folders → subfolders) ──
  const general = await db.messageFolder.create({ data: { name: "כללי", sort: 0 } });
  const trips = await db.messageFolder.create({ data: { name: "טיולים", sort: 1 } });
  const registration = await db.messageFolder.create({ data: { name: "הרשמה ותשלום", sort: 2 } });
  const returned = await db.messageFolder.create({ data: { name: "מטייל שחזר", sort: 3 } });
  const crete = await db.messageFolder.create({ data: { name: "כרתים", parentId: trips.id } });
  const nepal = await db.messageFolder.create({ data: { name: "נפאל", parentId: trips.id } });

  const tpl = (folderId: string, title: string, body: string, kind = "SHORT", channels = ["WHATSAPP", "SMS"], subject?: string) =>
    db.messageTemplate.create({ data: { folderId, title, body, kind, channels, subject } });

  const tWelcome = await tpl(general.id, "תודה על הפניה", "היי {{שם_פרטי}}, תודה שפנית ל{{חברה}}! 🌍 אני {{שם_נציג}} ואשמח לעזור לך למצוא את הטיול המושלם. מתי נוח לך לדבר?");
  await tpl(general.id, "ניסיתי להשיג אותך", "היי {{שם_פרטי}}, ניסיתי להשיג אותך בטלפון 🙂 מתי יהיה לך נוח שנדבר? {{שם_נציג}}, {{חברה}}");
  const tIntro = await tpl(general.id, "היכרות עם החברה", "שלום {{שם_פרטי}},\n\nבזכות 20 שנות ניסיון בהובלת קבוצות בארץ ובעולם, אנחנו ב{{חברה}} יודעים להתאים לכל מטייל את הטיול הנכון לו.\nמצרפים עדויות של מטיילים: https://example.com/testimonials\n\nנשמח לשמוע ממך!", "EMAIL", ["EMAIL"], "נעים להכיר – {{חברה}}");
  await tpl(general.id, "בדיקת תיבת ספאם", "נשלח אליך כרגע מייל מ{{חברה}} – מומלץ לבדוק גם בתיקיית הספאם או בקידומי מכירות 📩");
  await tpl(crete.id, "פרטים מלאים – כרתים", "היי {{שם_פרטי}}, מצרף את כל הפרטים על הטרק בכרתים: מסלול, לינה ותאריכים 👇\nhttps://example.com/trips/crete", "LINK");
  await tpl(crete.id, "סרטון מהטיול בכרתים", "תראה/י איזה יופי 🏝️ https://example.com/video/crete", "VIDEO");
  await tpl(nepal.id, "פרטים מלאים – נפאל", "היי {{שם_פרטי}}, הנה כל המידע על הטרק לבייס קמפ אנאפורנה 🏔️\nhttps://example.com/trips/nepal", "LINK");
  await tpl(registration.id, "קישור לדף הרשמה", "{{שם_פרטי}}, הנה הקישור להרשמה ותשלום מאובטח: https://example.com/register\nאני כאן לכל שאלה! {{שם_נציג}}", "LINK");
  const tDocs = await tpl(registration.id, "בקשת מסמכים", "היי {{שם_פרטי}}, כדי להשלים את ההרשמה נשמח לקבל: צילום דרכון, טופס תיאום ציפיות חתום וביטוח נסיעות. אפשר להשיב כאן עם צילום 📄");
  const tGear = await tpl(registration.id, "רשימת ציוד ומידע לנרשמים", "שלום {{שם_פרטי}},\nמצורפת רשימת הציוד והמידע החשוב לקראת הטיול.\nhttps://example.com/gear", "EMAIL", ["EMAIL"], "מידע לנרשמים ורשימת ציוד");
  const tThanks = await tpl(returned.id, "תודה על ההשתתפות", "{{שם_פרטי}}, תודה שטיילת איתנו! 🙏 היה כיף גדול. נשמח לשמוע איך היה: https://example.com/feedback");
  const tPhotos = await tpl(returned.id, "בקשה לשימוש בתמונות", "היי {{שם_פרטי}}, נשמח אם תשתף/י אותנו בתמונות מהטיול – ונשמח לאישורך לשימוש בהן 📸");
  const tMore = await tpl(returned.id, "טיולים נוספים", "{{שם_פרטי}}, חשבנו שיעניין אותך – הטיולים הקרובים שלנו: https://example.com/trips 🌄");

  // ── Settings: holidays example ──
  await db.setting.create({ data: { key: "blockedDates", value: ["2026-09-12", "2026-09-13", "2026-09-21", "2026-09-26", "2026-10-03"] } });

  if (GENERATED) {
    console.log("==============================================================");
    console.log(`[seed] admin user: ${ADMIN_EMAIL}`);
    console.log(`[seed] generated password: ${PASSWORD}`);
    console.log("[seed] log in and change it under 'החשבון שלי'. This is printed only once.");
    console.log("==============================================================");
  }

  if (!DEMO) {
    console.log("[seed] created admin + message/note libraries (no demo data)");
    return;
  }

  // ── Sales reps ──
  const reps = await Promise.all(
    [
      { name: "דנה כהן", email: "dana@tiyulim.local", phone: "0502222222", specialties: ["CRETE", "CYPRUS"] },
      { name: "יוסי לוי", email: "yossi@tiyulim.local", phone: "0503333333", specialties: ["NEPAL", "ALBANIA"] },
      { name: "נועה ברק", email: "noa@tiyulim.local", phone: "0504444444", specialties: ["ISRAEL", "SINAI"] },
    ].map((r) => db.user.create({ data: { ...r, passwordHash: hash, role: "SALES" } })),
  );

  // ── Trips & departures ──
  const tripDefs = [
    { internalName: "טרק כרתים - קניון סמריה", destination: "CRETE", tripType: "TREKKING", effortLevel: "03" },
    { internalName: "קפריסין משפחות", destination: "CYPRUS", tripType: "GEO_CULTURE", effortLevel: "01" },
    { internalName: "אלבניה - הרי הבלקן", destination: "ALBANIA", tripType: "TREKKING", effortLevel: "04" },
    { internalName: "בולגריה - ריסה ופירין", destination: "BULGARIA", tripType: "TREKKING", effortLevel: "03" },
    { internalName: "נפאל - אנאפורנה בייס קמפ", destination: "NEPAL", tripType: "ALPINE", effortLevel: "05" },
    { internalName: "סיני - הר משה וג'יפים", destination: "SINAI", tripType: "JEEPS", effortLevel: "02" },
    { internalName: "מכתשים בנגב - סופ\"ש", destination: "ISRAEL", tripType: "TREKKING", effortLevel: "02" },
    { internalName: "בר מצווה בכרתים", destination: "CRETE", tripType: "CONTENT", effortLevel: "01" },
  ];
  const { syncDepartureStatus } = await import("../src/lib/services/orders");
  const tripRows = [];
  for (const t of tripDefs) {
    const trip = await db.trip.create({ data: { ...t, publicName: t.internalName, url: "https://example.com/trips" } });
    const offsets = [-25, 30 + Math.floor(rand() * 30), 90 + Math.floor(rand() * 60)];
    const deps = [];
    for (const off of offsets) {
      deps.push(
        await db.departure.create({
          data: {
            tripId: trip.id,
            startDate: daysFromNow(off),
            endDate: daysFromNow(off + 8),
            capacity: pick([12, 16, 20, 24]),
            price: pick([4900, 6900, 8900, 12900]),
          },
        }),
      );
    }
    tripRows.push({ trip, deps });
  }

  // ── Sequences (automated message series) ──
  const { ensureAutoList, AUTO_LISTS } = await import("../src/lib/services/lists");
  const newLeadsList = await ensureAutoList(AUTO_LISTS.newLeads.key, AUTO_LISTS.newLeads.name);
  await db.sequence.create({
    data: {
      name: "חימום ליד – היכרות ומוצר",
      description: "נשלחת לכל ליד חדש (דורש אישור דיוור)",
      triggerListId: newLeadsList.id,
      steps: {
        create: [
          { position: 0, delayMinutes: 0, channel: "EMAIL", templateId: tIntro.id },
          { position: 1, delayMinutes: 60 * 24 * 2, sendHour: 10, channel: "WHATSAPP", templateId: tWelcome.id },
          { position: 2, delayMinutes: 60 * 24 * 5, sendHour: 19, channel: "WHATSAPP", body: "{{שם_פרטי}}, עדיין מתלבט/ת? הנה מה שמטיילים שלנו מספרים 👇 https://example.com/testimonials" },
        ],
      },
    },
  });
  const crt = tripRows[0];
  const regList = await ensureAutoList(...(Object.values(AUTO_LISTS.tripRegistered(crt.trip.id, crt.trip.internalName)) as [string, string]));
  await db.sequence.create({
    data: {
      name: "נרשמים – כרתים: מסמכים ומידע",
      triggerListId: regList.id,
      steps: {
        create: [
          { position: 0, delayMinutes: 5, channel: "WHATSAPP", templateId: tDocs.id },
          { position: 1, delayMinutes: 60 * 24, sendHour: 10, channel: "EMAIL", templateId: tGear.id },
        ],
      },
    },
  });
  const retList = await ensureAutoList(...(Object.values(AUTO_LISTS.tripReturned(crt.trip.id, crt.trip.internalName)) as [string, string]));
  await db.sequence.create({
    data: {
      name: "מטייל שחזר – כרתים",
      triggerListId: retList.id,
      steps: {
        create: [
          { position: 0, delayMinutes: 60 * 24, sendHour: 11, channel: "WHATSAPP", templateId: tThanks.id },
          { position: 1, delayMinutes: 60 * 24 * 3, sendHour: 11, channel: "WHATSAPP", templateId: tPhotos.id },
          { position: 2, delayMinutes: 60 * 24 * 14, sendHour: 11, channel: "WHATSAPP", templateId: tMore.id },
        ],
      },
    },
  });

  // ── Customers via the real lead-intake pipeline ──
  const { intakeLead } = await import("../src/lib/services/leads");
  const { logCall, setInquiryStatus } = await import("../src/lib/services/status");
  const { createOrder } = await import("../src/lib/services/orders");
  const { logInteraction } = await import("../src/lib/services/timeline");

  const first = ["אורי", "מיכל", "רונית", "אבי", "שירה", "דוד", "תמר", "גיל", "עדי", "יעל", "רון", "נטע", "איתי", "ליאת", "עמית", "הדס", "אלון", "שני", "משה", "רחל", "בועז", "ענבל", "צחי", "אורנה", "ניר", "קרן", "יובל", "מאיה", "אסף", "דפנה", "עומר", "סיגל", "חיים", "לימור", "אייל", "נורית", "גלעד", "טל", "ברק", "אפרת"];
  const last = ["כהן", "לוי", "מזרחי", "פרץ", "ביטון", "אברהם", "פרידמן", "שפירא", "אזולאי", "דהן", "גולן", "שרון", "רוזן", "בן דוד", "אוחיון"];
  const cities = ["תל אביב", "חיפה", "ירושלים", "רעננה", "מודיעין", "באר שבע", "כפר סבא", "הרצליה", "רחובות", "קריית טבעון", "זכרון יעקב"];
  const sources = ["WEBSITE_FORM", "WEBSITE_FORM", "FACEBOOK_FORM", "FACEBOOK_FORM", "FACEBOOK_FORM", "WEBSITE_CONTACT", "WHATSAPP_BOT", "GOOGLE", "PHONE", "REFERRAL"];

  for (let n = 0; n < first.length; n++) {
    const tr = pick(tripRows);
    const birthYear = 1950 + Math.floor(rand() * 50);
    const { customer, inquiry } = await intakeLead({
      firstName: first[n],
      lastName: pick(last),
      phone: `05${pick(["0", "2", "3", "4", "8"])}${String(1000000 + Math.floor(rand() * 8999999))}`,
      email: rand() > 0.2 ? `lead${n}@example.com` : null,
      city: pick(cities),
      birthYear,
      source: pick(sources),
      sourceDetail: rand() > 0.5 ? "קמפיין חורף 2026" : null,
      message: rand() > 0.6 ? "אשמח לפרטים נוספים על הטיול" : null,
      tripId: tr.trip.id,
      howHeard: pickSome(["FB_ORGANIC", "FB_PAID", "GOOGLE", "FRIEND", "WORD_OF_MOUTH"], 2),
      consentEmail: rand() > 0.3,
      consentSms: rand() > 0.5,
      consentWhatsapp: rand() > 0.3,
      silent: true,
    });

    // Back-date creation across the last ~5 months for the reports
    const ago = Math.floor(rand() * 150);
    const createdAt = daysFromNow(-ago, 8 + Math.floor(rand() * 10));
    await db.customer.update({
      where: { id: customer.id },
      data: {
        createdAt,
        hometown: customer.city,
        tripTypes: pickSome(["TREKKING", "GEO_CULTURE", "ALPINE", "JEEPS", "BIKES", "CONTENT"], 3),
        accommodation: pickSome(["CABINS_SHARED", "SIMPLE_HOTELS", "CAMPING_SHARED_SHOWERS", "LUXURY_HOTELS"], 2),
        effortLevels: pickSome(["01", "02", "03", "04"], 2),
        seaActivities: pickSome(["SNORKELING", "NO_SEA"], 1),
        animalRiding: [pick(["NO_WAY", "HESITANT", "POSSIBLE"])],
        observant: rand() > 0.8,
        occupation: pick(["מהנדס/ת", "מורה", "רופא/ה", "עצמאי/ת", "גמלאי/ת", "סטודנט/ית", null]),
        recentTrails: rand() > 0.5 ? "שביל ישראל קטע הגליל, לפני שנה" : null,
        aerobicSport: rand() > 0.5 ? "הליכה 3 פעמים בשבוע" : null,
      },
    });
    await db.inquiry.update({ where: { id: inquiry.id }, data: { createdAt, statusAt: createdAt } });
    await db.interaction.updateMany({ where: { customerId: customer.id }, data: { createdAt } });

    const rep = reps.find((r) => r.id === inquiry.ownerId) ?? reps[0];
    const scenario = rand();
    if (scenario < 0.2) continue; // untouched new lead
    if (scenario < 0.35) {
      await logCall({ inquiryId: inquiry.id, outcome: pick(["NO_ANSWER", "UNAVAILABLE"]), authorId: rep.id });
      continue;
    }
    if (scenario < 0.45) {
      await logCall({ inquiryId: inquiry.id, outcome: "NO_ANSWER", authorId: rep.id });
      await logCall({ inquiryId: inquiry.id, outcome: "NO_ANSWER", authorId: rep.id });
      await logCall({ inquiryId: inquiry.id, outcome: "NO_ANSWER", authorId: rep.id });
      continue;
    }
    if (scenario < 0.55) {
      await logCall({ inquiryId: inquiry.id, outcome: pick(["ANSWERED_NOT_INTERESTED", "BAD_PHONE"]), authorId: rep.id });
      continue;
    }
    await logCall({
      inquiryId: inquiry.id,
      outcome: "ANSWERED_SORTED",
      note: "שיחת מיון טובה. מטייל/ת מנוסה, מחפש/ת טרק ברמה בינונית. שלחתי פרטים.",
      authorId: rep.id,
    });
    await logInteraction({ customerId: customer.id, inquiryId: inquiry.id, type: "WHATSAPP", direction: "IN", body: "תודה! קיבלתי את הפרטים, אחזור אליך אחרי שאתייעץ 🙏" });
    if (scenario < 0.7) {
      await logCall({ inquiryId: inquiry.id, outcome: pick(["ANSWERED_OBJECTIONS", "NO_ANSWER"]), authorId: rep.id, note: "מתלבט לגבי המחיר" });
      continue;
    }
    if (scenario < 0.78) {
      await setInquiryStatus(inquiry.id, pick(["PROC_UNDECIDED", "PROC_WANTS_SPECIFIC"]), { authorId: rep.id });
      continue;
    }
    // Registered
    const dep = scenario < 0.86 ? tr.deps[0] : pick(tr.deps.slice(1));
    try {
      const participants = 1 + Math.floor(rand() * 3);
      const order = await createOrder({
        customerId: customer.id,
        departureId: dep.id,
        participants,
        totalAmount: dep.price * participants,
        paidAmount: rand() > 0.4 ? dep.price * participants : Math.round(dep.price * participants * 0.3),
        channel: rand() > 0.6 ? "WEBSITE" : "PHONE",
        createdById: rep.id,
        inquiryId: inquiry.id,
      });
      if (rand() > 0.4) {
        await db.document.create({
          data: { orderId: order.id, kind: "PASSPORT", fileName: "passport.pdf", mimeType: "application/pdf", size: 12, data: Buffer.from("demo passport") },
        });
      }
    } catch {
      /* departure full */
    }
  }

  // Past departures are completed → returned travelers
  const { completeDeparture } = await import("../src/lib/services/orders");
  for (const tr of tripRows) {
    await completeDeparture(tr.deps[0].id, admin.id);
    for (const d of tr.deps) await syncDepartureStatus(d.id);
  }

  // Link two customers as family
  const two = await db.customer.findMany({ take: 2, orderBy: { number: "asc" } });
  if (two.length === 2) await db.customerLink.create({ data: { fromId: two[0].id, toId: two[1].id, relation: "בן/בת זוג" } });

  // Campaign spend – last 6 months
  for (let m = 0; m < 6; m++) {
    const d = new Date();
    const month = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - m, 1));
    await db.campaignSpend.create({ data: { source: "FACEBOOK_FORM", month, amount: 3000 + Math.floor(rand() * 3000) } });
    await db.campaignSpend.create({ data: { source: "GOOGLE", month, amount: 1000 + Math.floor(rand() * 1500) } });
  }

  // Demo: one rep clocked in
  await db.shift.create({ data: { userId: reps[0].id, clockIn: daysFromNow(0, 9) } });
  await db.user.update({ where: { id: reps[0].id }, data: { lastSeenAt: new Date() } });

  console.log(`Seeded: ${await db.customer.count()} customers, ${await db.order.count()} orders, ${await db.task.count()} tasks.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
