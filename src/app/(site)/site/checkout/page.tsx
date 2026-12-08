import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getSiteSettings, ddmmyyyy, tripPath } from "@/lib/site/data";
import { cleanHtml } from "@/lib/site/sanitize";
import { parseAgreements, parseCheckout } from "@/lib/checkout";
import { CheckoutForm } from "@/components/site/checkout";

// Registration for one trip date ("הירשמו עכשיו" → /checkout/?d=<departure id>), like the WordPress checkout
export const metadata: Metadata = { title: "הרשמה לטיול", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function CheckoutPage({ searchParams }: Props) {
  const d = (await searchParams).d;
  const id = typeof d === "string" ? d : "";
  const [s, dep] = await Promise.all([
    getSiteSettings(),
    id ? db.departure.findUnique({ where: { id }, include: { trip: { include: { terms: true } } } }) : null,
  ]);
  const open = !!dep && dep.showOnSite && dep.trip.published && dep.status === "OPEN" && dep.startDate >= new Date();

  const whatsapp = s.headerSocial.find((x) => /whatsapp|wa\.me/.test(x.url))?.url;
  const termsUrl = [...s.footer.menu1, ...s.footer.menu2].find((m) => m.title.includes("תנאי הרשמה"))?.url ?? "/תנאי-הרשמה-ורכישה-באתר/";

  const help = (
    <div className="left-col">
      <div className="enquiry-block">
        <h6>
          מתקשה עם מילוי הטפסים?
          <br />
          להלן אפשרויות נוספות להרשמה:
        </h6>
        <div className="enquiry-contact">
          <ul className="list-unstyled">
            <li>
              <span className="title">שיחה עם נציג והרשמה טלפונית</span>
              <a href={s.phone.url} className="btn phone-btn">
                {s.phone.title}{" "}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/site/images/phone-icon2.svg" alt="phone" />
              </a>
            </li>
            {whatsapp && (
              <li>
                <span className="title">שיחה עם נציג והרשמה ב- WhatsApp</span>
                <a target="_blank" rel="noopener noreferrer" href={whatsapp} className="btn wapp-btn">
                  שלחו הודעה{" "}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/site/images/whatsapp-icon.svg" alt="whatsapp" />
                </a>
              </li>
            )}
          </ul>
        </div>
      </div>
    </div>
  );

  if (!dep || !open) {
    return (
      <div className="woocommerce">
        <div className="enrollment-page">
          <section>
            <div className="container">
              <div className="cus-row">
                <div className="right-col">
                  <div className="registration-trip">
                    <div className="trip-details">
                      <div className="text-center">
                        <h5>ההרשמה לתאריך זה אינה פתוחה באתר</h5>
                        <p>{dep?.trip.slug ? <a href={tripPath(dep.trip.slug)}>חזרה לעמוד הטיול</a> : <a href="/">לדף הבית</a>} · נשמח לעזור בטלפון</p>
                      </div>
                    </div>
                  </div>
                </div>
                {help}
              </div>
            </div>
          </section>
        </div>
      </div>
    );
  }

  const config = parseCheckout(dep.checkout, dep.singleSupplement);
  const tripName = dep.trip.publicName || dep.trip.internalName;
  const term = (tax: string) => dep.trip.terms.filter((t) => t.taxonomy === tax).map((t) => t.name).join(", ");
  const guide = dep.guideName ?? term("trip_tag");
  const cols: [string, string][] = [
    ["סוג הטיול", term("trip_type")],
    ["דרגת מאמץ", term("trip_degree_effort")],
    ["מספר ימים", dep.trip.days ? String(dep.trip.days) : ""],
    ["שם המדריך", guide],
    ["תאריך יציאה", ddmmyyyy(dep.startDate)],
    [config.hotel ? "מחיר למשתתף בחדר זוגי" : "מחיר למשתתף", dep.price ? `${dep.price} ${dep.currency}` : ""],
    ...(config.hotel && config.singleSupplement ? [["תוספת חדר ליחיד", `${config.singleSupplement} ${dep.currency}`] as [string, string]] : []),
  ];

  return (
    <div className="woocommerce">
      <div className="enrollment-page">
        <section>
          <div className="container">
            <div className="cus-row">
              <div className="right-col">
                <div className="checkout woocommerce-checkout">
                  <div className="registration-trip">
                    <div className="trip-details">
                      <div className="text-center">
                        <h5>
                          הרשמה לטיול :<p>&quot;{tripName}&quot;</p>
                        </h5>
                      </div>
                      <div className="trip-listing">
                        <table className="table">
                          <thead>
                            <tr>
                              {cols.map(([h]) => (
                                <th key={h}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              {cols.map(([h, v]) => (
                                <td key={h} data-label={h}>{v}</td>
                              ))}
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                    <div className="wrap_tab">
                      <div className="tab_body">
                        <CheckoutForm
                          departureId={dep.id}
                          config={config}
                          agreements={parseAgreements(dep.trip.checkoutTerms)}
                          tripName={tripName}
                          price={dep.price}
                          currency={dep.currency}
                          termsUrl={termsUrl}
                          summaryHtml={cleanHtml(config.payments.summaryText)}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              {help}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
