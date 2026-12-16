# טיולים בשפע – CRM

מערכת CRM בעברית (RTL) לניהול לידים, פניות, טיולים, הזמנות ודיוור עבור חברת טיולים B2C.
שני סוגי משתמשים: **מנהלים** (כל המערכת, לוח בקרה, הגדרות) ו**נציגי מכירות** (כל הלקוחות, דשבורד אישי של לידים ותזכורות).

**Stack:** Next.js 15 (App Router, Server Actions) · TypeScript · Prisma 6 · PostgreSQL · Tailwind CSS 4

## מה יש במערכת

| אזור | תוכן |
|---|---|
| **כרטיס לקוח** | פרטי קשר, אפיון ומיון מלא (כולל קבוצת גיל אוטומטית לפי שנת לידה), הרשאות דיוור, לקוחות מקושרים, ציר התקשרות מלא + ציר מצומצם (⭐), חלוניות ווצאפ / SMS / מייל, פניות עם שדות מותאמים, הזמנות ומסמכים, רשימות וסדרות |
| **פניות ופייפליין** | 4 שלבים ו-32 סטטוסים מהאפיון. תיעוד שיחה מעדכן סטטוס אוטומטית (לא ענה 1 → 2 → נסגר 3) ויוצר תזכורת לניסיון נוסף. קנבן עם גרירה. פניה "פעילה" 60 יום |
| **תזכורות פולואפ** | אוטומטיות וידניות, דשבורד אישי לכל נציג, דחייה (+שעה / מחר / עריכה) ישירות מהדשבורד, העברה לנציג אחר, ספריית הערות עם תיקיות |
| **מסרים** | ספריית מסרים עם תיקיות ותתי-תיקיות, שליחה מיידית או מתוזמנת, עריכה לפני שליחה, משתנים (`{{שם_פרטי}}`…). סדרות מסרים אוטומטיות המופעלות בהצטרפות לרשימה, ללא שבתות וחגים, בכפוף להרשאות דיוור |
| **מסע לקוח** | ליד חדש → הודעת "קיבלנו את פנייתך" עם קישור לשאלון → אם השאלון לא מולא, למחרת ב-17:00 נשלחת תזכורת עם השאלון וקישור לקלנדלי (לא בשבת/חג). מילוי השאלון מעדכן את האפיון ומבטל את התזכורת |
| **טיולים והזמנות** | טיולים ותאריכי יציאה (כל תאריך = מוצר), מקומות פנויים וסולד אאוט אוטומטי, הזמנה ידנית מכרטיס הלקוח, מסמכים נכנסים (דרכון, תיאום ציפיות, ביטוח), סיום טיול → "חזר מטיול". דוחות: כל הנרשמים / לטיול / לתאריך + ייצוא לאקסל (כולל כל שדות טופס ההרשמה) |
| **רשימות** | ידניות ואוטומטיות: מתעניינים בטיול, נרשמים לטיול, מטיילים בתאריך, חזרו מטיול, לידים חדשים. סינון לקוחות לפי יעד / סוג טיול / מאמץ / קבוצת גיל / מוצר והוספה לרשימה |
| **לוח בקרה (מנהל)** | נציגים מחוברים / בשיחה בזמן אמת, שעון נוכחות, מצב הרשמה לטיולים, דוח קמפיינים (לידים, עלות לליד, איכות, המרות, עלות ללקוח), סטטיסטיקות שיחות, מעקב מסמכים חסרים עם תזכורת בווצאפ |
| **ניהול** | משתמשים והרשאות, שעות עבודה וחגים, אוטומציות, מיזוג כפילויות, יומן webhooks |

### חלוקת לידים
לידים חדשים מחולקים בסבב (round-robin) בין נציגי המכירות הפעילים שמסומנים "מקבל לידים". ליד קיים שחוזר נשאר אצל הנציג שלו. מנהל יכול להעביר לקוח לנציג אחר מכרטיס הלקוח.

### שליחת הודעות – מצב סנדבוקס
כל השליחות עוברות דרך `src/lib/messaging/provider.ts`. במצב `MESSAGING_PROVIDER=sandbox` (ברירת המחדל) ההודעות **לא נשלחות בפועל** – הן נרשמות בציר ההתקשרות ובחלונית הצ'אט עם הסימון "סנדבוקס". כדי לשלוח באמת יש להוסיף מתאם לספק (SMS / מייל) באותו קובץ. ווצאפ מחובר ל-WhatsApp Cloud API הרשמי (ראו למטה).

### ווצאפ – WhatsApp Business Platform (Cloud API)
כפתור **ווצאפ** בכרטיס הלקוח פותח חלונית שיחה מתקפלת בתוך הכרטיס: כל ההודעות הנכנסות והיוצאות, סימוני נשלח / נמסר / נקרא, תמונות וקבצים מהלקוח, ושליחה ישירות מה-CRM. החלונית מתרעננת אוטומטית כל כמה שניות כשהיא פתוחה.

- **חלון 24 שעות:** WhatsApp מאפשר הודעה חופשית רק תוך 24 שעות מההודעה האחרונה של הלקוח. מחוץ לחלון החלונית מציגה רק **תבניות מאושרות** (מנוהלות ב-WhatsApp Manager), עם שדות למשתנים `{{1}}`, `{{2}}`…. גם הודעות אוטומטיות (ברוכים הבאים, תזכורות, סדרות) נכשלות מחוץ לחלון ונרשמות כשגיאה בציר.
- **מספר שכבר פעיל באפליקציית WhatsApp Business:** יש לחבר אותו ב-Cloud API במצב **coexistence** (אונבורדינג דרך Embedded Signup של שותף / Meta). כך האפליקציה בטלפון ממשיכה לעבוד, הודעות שנשלחות מהאפליקציה מופיעות גם ב-CRM (`smb_message_echoes`), והיסטוריית השיחות מסונכרנת ללקוחות קיימים (`history`).
- **הגדרה:**
  1. ב-[Meta for Developers](https://developers.facebook.com) – אפליקציה מסוג Business עם מוצר WhatsApp, מחוברת לחשבון ה-WhatsApp Business.
  2. משתני סביבה: `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN` (טוקן קבוע של System User עם `whatsapp_business_messaging` + `whatsapp_business_management`), `WHATSAPP_BUSINESS_ACCOUNT_ID` (לטעינת תבניות), `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` (מחרוזת אקראית).
  3. WhatsApp → Configuration → Webhook: כתובת `https://<הדומיין>/api/webhooks/whatsapp`, Verify token = `WHATSAPP_VERIFY_TOKEN`, ולהירשם לשדות `messages`, ובמצב coexistence גם `smb_message_echoes` ו-`history`.

## פיתוח מקומי

```bash
cp .env.example .env    # ולמלא DATABASE_URL ו-AUTH_SECRET
npm install
npx prisma migrate dev
npm run db:seed         # נתוני דמו: 40 לקוחות, 8 טיולים, הזמנות, סדרות
npm run dev
```

משתמשי הדמו ופרטי הכניסה מתועדים בראש `prisma/seed.ts`.
`npm run db:reset` מאפס את מסד הנתונים.

## פריסה ל-Railway

1. דוחפים את הריפו ל-GitHub.
2. ב-Railway: **New Project → Deploy from GitHub repo**, ואז **+ New → Database → PostgreSQL**.
3. בשירות האפליקציה → **Variables**:

   | משתנה | ערך |
   |---|---|
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
   | `AUTH_SECRET` | מחרוזת אקראית ארוכה (`openssl rand -hex 32`) |
   | `WEBHOOK_API_KEY` | מחרוזת אקראית – המפתח שהאתר / Make / המרכזיה שולחים |
   | `CRON_SECRET` | מחרוזת אקראית (רק אם משתמשים בקרון חיצוני) |
   | `APP_URL` | כתובת ה-CRM: `https://crm.earth-tours.co.il` |
   | `SITE_URL` | הכתובת הקנונית של האתר: `https://earth-tours.co.il` (www מופנה אליה) |
   | `SEED_ADMIN_EMAIL` | (אופציונלי) מייל המנהל הראשון |
   | `SEED_PASSWORD` | (אופציונלי) סיסמת המנהל הראשון. אם לא מוגדר – נוצרת סיסמה אקראית ומודפסת פעם אחת בלוג הפריסה |
   | `SEED_DEMO` | (אופציונלי) `true` כדי לטעון נתוני דמו בסביבת staging |

4. **Settings → Networking → Generate Domain**.
5. Deploy. `railway.json` מגדיר את הבנייה וההפעלה: בכל עלייה רצות המיגרציות (`prisma migrate deploy`), ובעלייה הראשונה נוצר משתמש המנהל וספריות המסרים. בדיקת בריאות: `/api/health`.

### דומיינים: אתר + CRM על אותו שירות

אותה אפליקציה מגישה שני דברים לפי הדומיין (`src/middleware.ts`): כל דומיין שמתחיל ב-`crm.` הוא ה-CRM, והדומיין הראשי (ו-`www.`) הוא האתר.

| דומיין | מה מוצג |
|---|---|
| `earth-tours.co.il`, `www.earth-tours.co.il` | האתר הציבורי (www מופנה ב-301 לכתובת בלי www) |
| `crm.earth-tours.co.il` (וגם הדומיינים של Railway, `*.railway.app`) | ה-CRM – כניסה, ניהול, ניהול האתר, Webhooks |

הגדרה:
1. בשירות ב-Railway → **Settings → Networking → Custom Domain**: מוסיפים `crm.earth-tours.co.il`, ובזמן המעבר מוורדפרס גם `earth-tours.co.il` ו-`www.earth-tours.co.il`.
2. אצל ספק ה-DNS יוצרים את הרשומות ש-Railway מציג (CNAME ל-`crm` ול-`www`; לדומיין הראשי – CNAME flattening / ALIAS אם הספק תומך, אחרת לפי ההנחיות של Railway).
3. `crm.` אפשר לחבר כבר עכשיו – זה לא משפיע על אתר הוורדפרס. הפניית הדומיין הראשי היא רגע המעבר בפועל, ועושים אותה רק אחרי ייבוא התוכן.

על ה-CRM: עוגיית ההתחברות שייכת רק ל-`crm.` (לא נשלחת לאתר), כל התשובות מסומנות `noindex` ו-`robots.txt` חוסם סריקה. על האתר: `/api/*` וכל עמודי ה-CRM מחזירים 404, ולכן Webhooks (ווקומרס, ווטסאפ, טפסים) מוגדרים תמיד מול `https://crm.earth-tours.co.il/api/...`.

**האתר כבוי כרגע:** כל עוד לא מוגדר `WEBSITE_ENABLED=1`, כל הדומיינים (כולל הדומיין הראשי) מגישים את ה-CRM, והאתר הציבורי לא נגיש. כדי להחזיר את האתר – מגדירים `WEBSITE_ENABLED=1` ב-Railway.

מקומית: האתר ב-`http://localhost:3000` וה-CRM ב-`http://crm.localhost:3000`. אם צריך דומיין נוסף ל-CRM – `CRM_HOSTS`.

הערות:
- המתזמן (שליחת הודעות מתוזמנות וסדרות) רץ בתוך השרת כל 60 שניות, ולכן השירות מוגדר ל-**replica אחת**. אם רוצים כמה replicas – להגדיר `SCHEDULER_ENABLED=false` ולהוסיף Cron Service ב-Railway שקורא כל דקה ל-`POST /api/cron` עם הכותרת `x-cron-secret`.
- מסמכים שהועלו (דרכונים וכו') נשמרים בתוך Postgres (עד 10MB לקובץ), כך שאין צורך ב-Volume.

## Webhooks (חיבורים נכנסים)

כל הנתיבים מקבלים `POST` עם JSON, ודורשים כותרת `x-api-key: <WEBHOOK_API_KEY>` (או `?key=` ב-URL). הכתובות המלאות מופיעות ב**הגדרות → חיבורים**, כולל יומן קריאות.

| נתיב | גוף הבקשה (שדות עיקריים) |
|---|---|
| `/api/webhooks/lead` | `firstName`/`fullName`, `lastName`, `phone`, `email`, `city`, `source` (`WEBSITE_FORM`, `FACEBOOK_FORM`, `WEBSITE_CONTACT`, `WHATSAPP_BOT`…), `sourceDetail`, `message`, `topic`, `tripId`/`tripName`, `destination`, `consent` או `consentEmail`/`consentSms`/`consentWhatsapp`, `howHeard` |
| `/api/webhooks/questionnaire` | פורמט Fillout (`submission.questions[{name,value}]`) או `answers[{question,value}]`. השאלות מזוהות לפי מילות מפתח בנוסח (סוג טיולים, לינה, מאמץ, שנת לידה…) והתשובות לפי הטקסט בעברית. הלקוח מזוהה לפי טלפון / מייל |
| `/api/webhooks/calendly` | Webhook של Calendly (`invitee.created` / `invitee.canceled`) – יוצר / מבטל תזכורת לשיחה |
| `/api/webhooks/order` | `externalId`, `departureId` או `departureExternalId`, `firstName`, `lastName`, `phone`, `email`, `participants`, `totalAmount`, `paidAmount`, `status`, `specialRequests`, `participantNames`, `formData{…}` |
| `/api/webhooks/woocommerce` | Webhook של ווקומרס (נושאים Order created + Order updated, גרסת API v3). מאומת בחתימה `x-wc-webhook-signature` מול `WOOCOMMERCE_WEBHOOK_SECRET` (לא צריך `x-api-key`). כל מוצר = טיול (לפי שם), התאריך מ-`departure_date` בפריט. `pending` → ליד בלבד, `processing`/`completed`/`part-paid*` → הזמנה מאושרת ושולמה, `on-hold`/`j5` → הזמנה ממתינה, `cancelled`/`refunded`/`failed` → ביטול ההזמנה |
| `/api/webhooks/product` | `externalId`, `tripName`, `destination`, `tripType`, `effortLevel`, `startDate`, `endDate`, `capacity`, `price` |
| `/api/webhooks/call` | `event` (`missed`/`completed`), `phone`, `direction`, `agentEmail`, `durationSec`, `recordingUrl`, `note` |
| `/api/webhooks/whatsapp` | Webhook של Meta (WhatsApp Cloud API). לא משתמש ב-`x-api-key` – מאומת בחתימת `X-Hub-Signature-256` עם `WHATSAPP_APP_SECRET` |
| `/api/webhooks/message` | `channel` (`WHATSAPP`/`SMS`/`EMAIL`/`VOICEMAIL`), `from`, `name`, `subject`, `body`. הודעת "הסר" מבטלת הרשאת דיוור בערוץ |

### טופס השארת פרטים להטמעה באתר

במקום טופס חיצוני (Smoove), מטמיעים בעמוד הטיול:

```html
<iframe src="https://crm.example.com/embed/lead?trip=סיני – מסע במרומי סיני 5 ימים" width="900" height="244" style="max-width:100%;border:0"></iframe>
```

פרמטרים: `trip` (שם הטיול כפי שמופיע ב-CRM), `page` (טקסט חופשי לפירוט המקור), `email=1` (מציג שדה דוא״ל), `accent` / `text` (צבעים בהקס בלי #). האתרים שמותר להם להטמיע מוגדרים ב-`EMBED_ALLOWED_ORIGINS`. הטופס ציבורי ומוגן במלכודת בוטים, זמן מילוי מינימלי והגבלת קצב לכל IP.

דוגמה:

```bash
curl -X POST https://crm.example.com/api/webhooks/lead \
  -H "x-api-key: $WEBHOOK_API_KEY" -H "content-type: application/json" \
  -d '{"fullName":"ישראל ישראלי","phone":"050-1234567","source":"FACEBOOK_FORM","tripName":"טרק כרתים - קניון סמריה","consent":true}'
```

## חיבור ל-Claude (קריאה בלבד)

המערכת כוללת מחבר MCP (`/api/mcp`) שמאפשר ל-Claude לקרוא נתונים מה-CRM: תמונת מצב, לקוחות, לידים, תזכורות, הזמנות ויתרות, תאריכי טיול, הודעות נכנסות, הרשמות שלא הושלמו וצוות. הכלים מוגדרים ב-`src/lib/mcp/tools.ts`, וכולם לקריאה בלבד.

1. ב-Claude: **Connectors → Add custom connector**, עם כתובת ה-CRM בתוספת `/api/mcp` (הכתובת המלאה מופיעה ב**החשבון שלי**).
2. נכנסים ל-CRM עם משתמש **מנהל** ומאשרים. אין צורך במשתני סביבה.

- ניתוק: **החשבון שלי → חיבור ל-Claude**. שינוי או איפוס סיסמה מנתקים את החיבורים, ומשתמש שהושבת או שאינו מנהל מאבד גישה מיד.
- פרטי דרכון, מידע רפואי ומסמכים לא נשלפים. טקסט חופשי (הערות, הודעות) כן נמסר, אחרי הסתרת רצפי ספרות שנראים כמו דרכון, ת"ז או כרטיס אשראי.

## מה עדיין לא מחובר (שלב הבא)

- ספקי שליחה אמיתיים: SMS, תיבת מייל עסקית עם סנכרון דו-כיווני
- מרכזיה / טלפוניה: חיוג מהכרטיס כרגע דרך `tel:`, תיעוד אוטומטי והקלטות דרך `/api/webhooks/call`; ניתוב שיחות לפי התמחות טרם מומש (שדה ההתמחות כבר קיים במשתמש)
- תמלול וסיכום שיחות ב-AI
- מסוף סליקה, רווחית, קהלי Meta, אנשי קשר גוגל, אירוע ביומן גוגל ללקוח
- עורך ויזואלי לזרימות אוטומציה (כרגע: סדרות לינאריות עם השהיות ושעת שליחה)
