"use client";

import type { ReactNode } from "react";
import type { ActionState } from "@/lib/action";
import { CheckF, DocForm, DocState, ImageF, ListF, NumF, Panel, RichF, SectionTabs, ShadeF, TermsF, TextF, TripPickF } from "./website-admin";

type Action = (prev: ActionState, fd: FormData) => Promise<ActionState>;
type Doc = Record<string, unknown>;
type TripOpt = { slug: string; name: string };

const Grid = ({ children, cols = 2 }: { children: ReactNode; cols?: 2 | 3 }) => (
  <div className={cols === 3 ? "grid gap-4 md:grid-cols-3" : "grid gap-4 md:grid-cols-2"}>{children}</div>
);

// ---------------------------------------------------------------------------
// Trip page editor – the same sections as the "Trip" ACF field group in WordPress
// ---------------------------------------------------------------------------
export function TripEditor({
  action,
  id,
  initial,
  termGroups,
  trips,
  aside,
}: {
  action: Action;
  id: string;
  initial: Doc;
  termGroups: { key: string; label: string; terms: { id: string; name: string }[] }[];
  trips: TripOpt[];
  aside?: ReactNode;
}) {
  const c = (k: string) => `content.${k}`;
  return (
    <DocForm action={action} initial={initial} hidden={{ id }} aside={aside} saveLabel="שמירת הטיול">
      <SectionTabs
        tabs={[
          {
            key: "general",
            label: "כללי וכרטיס",
            content: (
              <>
                <Panel title="פרסום וכתובת">
                  <Grid cols={3}>
                    <TextF label="כתובת בעמוד (slug)" path="slug" hint="הטיול יופיע ב-/trip/{slug}/" />
                    <NumF label="סדר הופעה" path="siteOrder" hint="מספר נמוך = מופיע קודם" />
                    <NumF label="מספר ימים" path="days" min={1} />
                  </Grid>
                </Panel>
                <Panel title="כרטיס הטיול (ברשימות ובדף הבית)">
                  <Grid>
                    <RichF label="כותרת הכרטיס" path="cardTitle" small />
                    <RichF label="תיאור קצר" path="cardText" small />
                  </Grid>
                  <ImageF label="תמונת כרטיס" path="cardImage" hint="מומלץ 600×800 לרוחב/גובה" />
                </Panel>
                <Panel title="קטגוריות" hint="קובעות היכן הטיול מופיע: חיפוש, לוח טיולים, עמודי יעדים ומדריכים">
                  <TermsF path="termIds" groups={termGroups} />
                </Panel>
              </>
            ),
          },
          {
            key: "banner",
            label: "באנר עליון",
            content: (
              <Panel title="באנר">
                <Grid>
                  <ImageF label="תמונת רקע" path={c("banner.image")} />
                  <ImageF label="תמונת רקע למובייל" path={c("banner.mobileImage")} hint="ריק = אותה תמונה" />
                </Grid>
                <ShadeF label="הצללה מעל התמונה" path={c("banner.shade")} />
                <RichF label="שורת תגית (מעל הכותרת)" path={c("banner.tagLine")} small />
                <RichF label="כותרת ראשית" path={c("banner.title")} small />
                <RichF label="כותרת משנה" path={c("banner.subTitle")} small />
                <RichF label="טקסט נוסף" path={c("banner.content")} small />
              </Panel>
            ),
          },
          {
            key: "highlights",
            label: "עיקרי הטיול",
            content: (
              <>
                <Panel title="עיקרי הטיול">
                  <RichF label="כותרת" path={c("highlights.title")} small />
                  <RichF label="תוכן (נקודות)" path={c("highlights.content")} />
                  <Grid>
                    <ImageF label="תמונה" path={c("highlights.image")} />
                    <TextF label="או סרטון (YouTube / Vimeo)" path={c("highlights.video")} ltr placeholder="https://www.youtube.com/watch?v=…" />
                  </Grid>
                  <RichF label="ציטוט" path={c("highlights.quote")} small />
                  <Grid>
                    <NumF label="רוחב התוכן (%)" path={c("highlights.contentWidth")} min={20} max={80} />
                    <NumF label="רוחב התמונה (%)" path={c("highlights.imageWidth")} min={20} max={80} />
                  </Grid>
                </Panel>
                <Panel title="טופס ליד בעמוד">
                  <TextF label="כותרת הטופס" path={c("leadForm.title")} placeholder="אפשר לקבל את הפרטים למייל?" />
                  <RichF label="טקסט אחרי הטופס" path={c("leadForm.textAfter")} small />
                </Panel>
              </>
            ),
          },
          {
            key: "plan",
            label: "התוכנית",
            content: (
              <>
                <Panel title="שמות הלשוניות">
                  <Grid cols={3}>
                    <TextF label="תוכנית" path={c("tabs.plan")} />
                    <TextF label="תאריכים" path={c("tabs.dates")} />
                    <TextF label="אופי הטיול" path={c("tabs.characteristics")} />
                  </Grid>
                  <TextF label="כפתור הרשמה" path={c("tabs.register")} />
                </Panel>
                <Panel title="ימי הטיול">
                  <ListF
                    path={c("plan")}
                    addLabel="+ הוספת יום / שלב"
                    newItem={() => ({ title: "", content: "", image: "" })}
                    itemTitle={(it, i) => stripTags(String(it.title ?? "")) || `שלב ${i + 1}`}
                  >
                    {(p) => (
                      <>
                        <RichF label="כותרת (למשל: יום 1 – הגעה)" path={[...p, "title"]} small />
                        <RichF label="תיאור" path={[...p, "content"]} />
                        <ImageF label="תמונה" path={[...p, "image"]} />
                      </>
                    )}
                  </ListF>
                </Panel>
                <Panel title="מתחת לתוכנית">
                  <RichF label="פס צהוב" path={c("planBottom.yellow")} small />
                  <RichF label="טקסט לבן" path={c("planBottom.white")} small />
                </Panel>
                <Panel title="קריאה לפעולה">
                  <RichF label="תוכן" path={c("cta.content")} small />
                  <TextF label="טקסט הכפתור" path={c("cta.button")} />
                </Panel>
              </>
            ),
          },
          {
            key: "characteristics",
            label: "אופי הטיול",
            content: (
              <Panel title="אופי הטיול / דרגת מאמץ">
                <ImageF label="תמונת רקע" path={c("characteristics.image")} />
                <ShadeF label="הצללה" path={c("characteristics.shade")} />
                <ListF
                  path={c("characteristics.items")}
                  newItem={() => ({ title: "", content: "" })}
                  itemTitle={(it, i) => String(it.title || `פריט ${i + 1}`)}
                >
                  {(p) => (
                    <>
                      <TextF label="כותרת" path={[...p, "title"]} />
                      <RichF label="תוכן" path={[...p, "content"]} small />
                    </>
                  )}
                </ListF>
              </Panel>
            ),
          },
          {
            key: "includes",
            label: "מחירים ותנאים",
            content: (
              <>
                <Panel title="המחיר כולל / לא כולל">
                  <Grid>
                    <div className="space-y-3">
                      <TextF label="כותרת ימין" path={c("includes.rightTitle")} placeholder="המחיר כולל" />
                      <RichF path={c("includes.right")} />
                    </div>
                    <div className="space-y-3">
                      <TextF label="כותרת שמאל" path={c("includes.leftTitle")} placeholder="המחיר אינו כולל" />
                      <RichF path={c("includes.left")} />
                    </div>
                  </Grid>
                </Panel>
                <Panel title="טקסט מתחת לטבלת התאריכים">
                  <RichF path={c("belowDates")} small />
                </Panel>
                <Panel title="מדיניות ביטולים">
                  <RichF path={c("cancellationPolicy")} />
                </Panel>
              </>
            ),
          },
          {
            key: "related",
            label: "טיולים נוספים",
            content: (
              <Panel title="טיולים נוספים שיכולים לעניין אותך">
                <TextF label="כותרת" path={c("related.title")} />
                <TripPickF label="טיולים" path={c("related.slugs")} options={trips} hint="ריק = טיולים אחרים מאותו יעד/סוג" />
              </Panel>
            ),
          },
          {
            key: "seo",
            label: "SEO ושיתוף",
            content: (
              <Panel title="מנועי חיפוש ושיתוף ברשתות">
                <TextF label="כותרת לגוגל" path="seoTitle" hint="ריק = שם הטיול" />
                <TextF label="תיאור לגוגל" path="seoDescription" area hint="עד ~155 תווים" />
                <ImageF label="תמונת שיתוף (OG)" path="ogImage" hint="ריק = תמונת הבאנר" />
              </Panel>
            ),
          },
        ]}
      />
    </DocForm>
  );
}

const stripTags = (s: string) => s.replace(/<[^>]*>/g, "").trim();

// ---------------------------------------------------------------------------
// Site settings (WordPress "Theme Setting" options page)
// ---------------------------------------------------------------------------
const MenuList = ({ path, label }: { path: string; label: string }) => (
  <ListF label={label} path={path} newItem={() => ({ title: "", url: "" })} itemTitle={(it, i) => String(it.title || `קישור ${i + 1}`)} addLabel="+ קישור">
    {(p) => (
      <Grid>
        <TextF label="טקסט" path={[...p, "title"]} />
        <TextF label="קישור" path={[...p, "url"]} ltr placeholder="/עמוד/ או https://…" />
      </Grid>
    )}
  </ListF>
);

const IconList = ({ path, label, withTitle }: { path: string; label: string; withTitle?: boolean }) => (
  <ListF label={label} path={path} newItem={() => (withTitle ? { icon: "", title: "", url: "" } : { icon: "", url: "" })} itemTitle={(it, i) => String(it.title || it.url || `#${i + 1}`)} addLabel="+ הוספה">
    {(p) => (
      <>
        <ImageF label="אייקון" path={[...p, "icon"]} />
        <Grid>
          {withTitle && <TextF label="טקסט" path={[...p, "title"]} />}
          <TextF label="קישור" path={[...p, "url"]} ltr placeholder="https://… / tel:… / mailto:…" />
        </Grid>
      </>
    )}
  </ListF>
);

export function SettingsEditor({ action, initial }: { action: Action; initial: Doc }) {
  return (
    <DocForm action={action} initial={initial} saveLabel="שמירת ההגדרות">
      <SectionTabs
        tabs={[
          {
            key: "header",
            label: "כותרת עליונה",
            content: (
              <>
                <Panel title="כללי">
                  <TextF label="שם האתר" path="siteName" />
                  <ImageF label="לוגו" path="logo" />
                  <Grid cols={3}>
                    <TextF label="כותרת טלפון" path="phoneHeading" />
                    <TextF label="טלפון (טקסט)" path="phone.title" ltr />
                    <TextF label="קישור טלפון" path="phone.url" ltr placeholder="tel:+972…" />
                  </Grid>
                </Panel>
                <Panel title="תפריט ראשי">
                  <MenuList path="headerMenu" label="" />
                </Panel>
                <Panel title="אייקונים בכותרת">
                  <IconList path="headerSocial" label="" />
                </Panel>
                <Panel title="חלון חיפוש – כותרות עמודות">
                  {(["col1", "col2", "col3", "col4"] as const).map((k, i) => (
                    <Grid key={k}>
                      <TextF label={`עמודה ${i + 1} – כותרת`} path={["search", k, 0]} />
                      <TextF label="תת כותרת" path={["search", k, 1]} />
                    </Grid>
                  ))}
                </Panel>
              </>
            ),
          },
          {
            key: "footer",
            label: "פוטר",
            content: (
              <>
                <Panel title="טופס ויצירת קשר">
                  <ImageF label="תמונת רקע" path="footer.background" />
                  <TextF label="כותרת טופס" path="footer.formHeading" />
                  <Grid>
                    <TextF label="כותרת עזרה" path="footer.helpHeading" />
                    <TextF label="תת כותרת עזרה" path="footer.helpSubHeading" />
                  </Grid>
                  <IconList path="footer.helpContacts" label="אמצעי קשר" withTitle />
                  <TextF label="כותרת שעות פעילות" path="footer.hoursHeading" />
                  <RichF label="שעות פעילות" path="footer.hours" small />
                </Panel>
                <Panel title="אודות ותפריטים">
                  <RichF label="טקסט אודות" path="footer.about" small />
                  <Grid>
                    <div className="space-y-3">
                      <TextF label="כותרת תפריט 1" path="footer.menu1Heading" />
                      <MenuList path="footer.menu1" label="" />
                    </div>
                    <div className="space-y-3">
                      <TextF label="כותרת תפריט 2" path="footer.menu2Heading" />
                      <MenuList path="footer.menu2" label="" />
                    </div>
                  </Grid>
                </Panel>
                <Panel title="ניוזלטר ורשתות">
                  <TextF label="כותרת הרשמה לעדכונים" path="footer.newsletterHeading" />
                  <TextF label="כותרת רשתות חברתיות" path="footer.socialHeading" />
                  <IconList path="footer.social" label="רשתות חברתיות" />
                </Panel>
                <Panel title="שורה תחתונה">
                  <TextF label="זכויות יוצרים" path="footer.copyright" />
                  <Grid>
                    <TextF label="קרדיט – טקסט" path="footer.creditText" />
                    <TextF label="קרדיט – קישור" path="footer.creditUrl" ltr />
                  </Grid>
                </Panel>
              </>
            ),
          },
          {
            key: "forms",
            label: "טפסים ופופאפ",
            content: (
              <>
                <Panel title="אזור 'הישארו מעודכנים'">
                  <ImageF label="תמונת רקע" path="register.background" />
                  <TextF label="כותרת" path="register.title" />
                  <TextF label="תת כותרת" path="register.subTitle" />
                </Panel>
                <Panel title="פופאפ הרשמה">
                  <CheckF label="פופאפ פעיל" path="popup.enabled" />
                  <NumF label="מופיע אחרי (שניות)" path="popup.delaySeconds" min={0} max={600} />
                  <RichF label="כותרת" path="popup.title" small />
                  <TextF label="טקסט תחתון" path="popup.footer" />
                </Panel>
                <Panel title="טקסטי הסכמה">
                  <TextF label="הסכמה לקבלת מידע" path="consentText" />
                  <TextF label="הסכמה לדיוור פרסומי" path="marketingConsentText" />
                </Panel>
                <Panel title="קבוצת ווטסאפ">
                  <Grid>
                    <TextF label="טקסט" path="whatsappGroup.text" />
                    <TextF label="קישור" path="whatsappGroup.url" ltr placeholder="https://chat.whatsapp.com/…" />
                  </Grid>
                </Panel>
                <Panel title="מקרא דרגות מאמץ">
                  <RichF path="effortLegend" />
                </Panel>
              </>
            ),
          },
          {
            key: "analytics",
            label: "מעקב ואנליטיקס",
            content: (
              <Panel title="קודי מעקב" hint="מטעמי אבטחה האתר לא מריץ קוד חופשי – רק מזהים של שירותים מוכרים">
                <TextF label="Facebook Pixel ID" path="analytics.facebookPixelId" ltr placeholder="123456789012345" />
                <TextF label="Google Analytics / Tag Manager ID" path="analytics.googleTagId" ltr placeholder="G-XXXXXXX או GTM-XXXXXX" />
              </Panel>
            ),
          },
        ]}
      />
    </DocForm>
  );
}

// ---------------------------------------------------------------------------
// Page template data (home page fields / banner image for the other templates)
// ---------------------------------------------------------------------------
export function PageDataFields({ template, initial, trips }: { template: string; initial: Doc; trips: TripOpt[] }) {
  if (template === "HOME")
    return (
      <DocState name="data" initial={initial}>
        <Panel title="דף הבית">
          <Grid>
            <ImageF label="תמונת באנר" path="bannerImage" />
            <ImageF label="לוגו בבאנר" path="bannerLogo" />
          </Grid>
          <TextF label="כותרת הבאנר" path="bannerTitle" />
          <TextF label="כותרת הטיולים המובילים" path="specialTitle" />
          <TripPickF label="טיולים מובילים" path="featuredSlugs" options={trips} hint="ריק = הטיולים האחרונים שפורסמו" />
          <Grid>
            <TextF label="כותרת ההמלצות" path="testimonialsTitle" />
            <ImageF label="רקע ההמלצות" path="testimonialsBackground" />
          </Grid>
        </Panel>
      </DocState>
    );
  return (
    <DocState name="data" initial={initial}>
      <Panel title="באנר העמוד">
        <ImageF label="תמונת באנר" path="bannerImage" hint="בשימוש בלוח הטיולים ובדפי נחיתה" />
      </Panel>
    </DocState>
  );
}
