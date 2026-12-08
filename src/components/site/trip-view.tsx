import { getSiteSettings, SITE_URL, testimonials, tripCards, tripPath, ddmmyyyy, departureLabel, type TripPageData } from "@/lib/site/data";
import { Html, bgStyle, hasContent, shadeCss } from "@/components/site/html";
import { TripLeadForm } from "@/components/site/forms";
import { TripCard } from "@/components/site/trip-card";
import { RelatedCarousel, TripPageBehaviors } from "@/components/site/interactive";
import { TestimonialCard } from "@/components/site/sections";

function embedUrl(u: string) {
  const yt = u.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  const vm = u.match(/vimeo\.com\/(\d+)/);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`;
  return null;
}

// The trip page (single-product.php). Also rendered by landing pages (/landing-page/{slug}/).
export async function TripView({ trip }: { trip: TripPageData }) {
  const s = await getSiteSettings();
  const c = trip.page;
  const term = (tax: string) => trip.terms.find((t) => t.taxonomy === tax)?.name ?? "";
  const related = c.related.slugs.length
    ? await tripCards({ slugs: c.related.slugs, excludeId: trip.id })
    : await tripCards({ limit: 6, excludeId: trip.id });
  const url = `${SITE_URL}${tripPath(trip.slug!)}`;
  const tells = await testimonials(c.testimonials.slugs.length ? { slugs: c.testimonials.slugs } : { tripId: trip.id });
  const planWithImages = c.plan.filter((p) => p.image);
  const video = c.highlights.video ? embedUrl(c.highlights.video) : null;
  const styles = [
    shadeCss(".banner_inner::after", c.banner.shade),
    `body .degree_effort .wrap-gradient {background: linear-gradient(0deg, ${rgba(c.characteristics.shade)} 0, ${rgba(c.characteristics.shade)} 100%) !important; height: 100vh;}`,
    c.banner.mobileImage ? `@media (max-width: 767px){ body .banner_inner{ background-image:url("${encodeURI(c.banner.mobileImage)}") !important; } }` : "",
  ].join("\n");

  return (
    <div className="single-trip-page">
      <style dangerouslySetInnerHTML={{ __html: styles }} />
      <TripPageBehaviors />

      <div className="banner_inner fade_from_bottom_to_top" style={bgStyle(c.banner.image || trip.cardImage)}>
        <div className="wrapper sini_product_text_color">
          {hasContent(c.banner.tagLine) && <Html as="span" className="sini_product_text_color" html={c.banner.tagLine} />}
          <Html as="h1" className="sini_product_text_color" html={c.banner.title || `<p>${trip.publicName ?? trip.internalName}</p>`} />
          {hasContent(c.banner.subTitle) && <Html as="h2" className="sec-title sini_product_text_color" html={c.banner.subTitle} />}
          {hasContent(c.banner.content) && <Html as="h4" className="sini_product_text_color" html={c.banner.content} />}
          <ul className="trip_listk">
            {term("trip_destination") && (
              <li>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/site/images/mapk.png" alt="mapk" />
                <span><strong>יעד</strong> {term("trip_destination")} </span>
              </li>
            )}
            {trip.days != null && (
              <li>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/site/images/bag.png" alt="bag" />
                <span><strong>מספר ימים</strong> {trip.days} ימים </span>
              </li>
            )}
            {term("trip_type") && (
              <li>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/site/images/trip.png" alt="trip" />
                <span><strong>סוג הטיול</strong> {term("trip_type")} </span>
              </li>
            )}
            {term("trip_degree_effort") && (
              <li>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/site/images/level.png" alt="level" />
                <span><strong>דרגת קושי</strong> {term("trip_degree_effort")} </span>
              </li>
            )}
            {term("lodging_tag") && (
              <li>
                <span><strong>סוג לינה</strong> {term("lodging_tag")} </span>
              </li>
            )}
          </ul>
        </div>
      </div>

      <div className="the_eternal_freedom">
        <div className="wrapper">
          <div className="text_inner d-flex flex-wrap justify-content-between">
            <div className="right_col" style={{ width: `${c.highlights.contentWidth}%` }}>
              {hasContent(c.highlights.title) && <Html as="h2" html={c.highlights.title} />}
              <Html as="div" className="highlights-content" html={c.highlights.content} />
            </div>
            {(video || c.highlights.image) && (
              <div className="left_col" style={{ width: `${c.highlights.imageWidth}%` }}>
                {video ? (
                  <iframe src={video} width="100%" height="360" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen title="video" style={{ border: 0 }} />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.highlights.image} alt="" />
                )}
              </div>
            )}
          </div>
          {hasContent(c.highlights.quote) && <Html as="label" className="quata" html={c.highlights.quote} />}
          <div className="trip_contect sini_product_text_color" id="trip_lead">
            <Html as="div" html={c.leadForm.title} />
            <div className="cmn-form">
              <TripLeadForm trip={trip.slug!} consentText={s.marketingConsentText} />
            </div>
            <br />
            <br />
            <Html as="div" html={c.leadForm.textAfter} />
          </div>
        </div>
      </div>

      <div className="the_plane_trip">
        <div className="wrapper">
          <div className="top_plane_title">
            <div className="share-area">
              <a href="#" className="searchk">
                {" "}שתף{" "}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/site/images/searchk.svg" alt="searchk" />
              </a>
              <ul className="social-links unlisted">
                <li><a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/site/images/icons8-facebook-f.svg" alt="facebook" /></a></li>
                <li><a href={`mailto:?body=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/site/images/email-envelope-svgrepo-com.svg" alt="mail" /></a></li>
                <li><a href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/site/images/icons8-twitter.svg" alt="twitter" /></a></li>
                <li><a href={`https://wa.me/?text=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/site/images/icons8-whatsapp.svg" alt="whatsapp" /></a></li>
              </ul>
            </div>
            <ul>
              <li className="active"><a href="#tab_content">{c.tabs.plan}</a></li>
              <li><a href="#departure_dates">{c.tabs.dates}</a></li>
              <li><a href="#trip_characteristics">{c.tabs.characteristics}</a></li>
              {tells.length > 0 && <li><a href="#travelers_tell">{c.tabs.recommendations}</a></li>}
            </ul>
            <a href="#departure_dates">{c.tabs.register}</a>
          </div>
          <div className="top_plane_section">
            {/* Desktop: program on the right, image column on the left */}
            <div id="tab_content" className="tab_content for-desktop">
              <div className="tab_content-main">
                <div className="tab_content-right">
                  {c.plan.map((p, i) => (
                    <div className="right_col" key={i}>
                      <Html as="div" className="plan-title" html={p.title} />
                      {hasContent(p.content) && <Html as="div" className="text" html={p.content} />}
                    </div>
                  ))}
                  {hasContent(c.planBottom.yellow) && (
                    <div className="right_col">
                      <Html as="div" className="right-inner trip_tag" html={c.planBottom.yellow} />
                    </div>
                  )}
                  {hasContent(c.planBottom.white) && (
                    <div className="right_col">
                      <Html as="div" className="right-inner" html={c.planBottom.white} />
                    </div>
                  )}
                </div>
                <div className="tab_img-left">
                  {planWithImages.map((p, i) => (
                    <div className="left_col" key={i}>
                      <div className="divImg" style={bgStyle(p.image)} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
            {/* Mobile: each day followed by its image */}
            <div className="tab_content tab_content-mobile">
              {c.plan.map((p, i) => (
                <div className="tab_content_inner d-flex justify-content-between flex-wrap" key={i}>
                  <div className="right_col">
                    <Html as="div" className="plan-title" html={p.title} />
                    {hasContent(p.content) && <Html as="div" className="text" html={p.content} />}
                  </div>
                  {p.image && (
                    <div className="left_col">
                      <div className="divImg" style={bgStyle(p.image)} />
                    </div>
                  )}
                </div>
              ))}
              {hasContent(c.planBottom.yellow) && <Html as="div" className="right-inner trip_tag" html={c.planBottom.yellow} />}
              {hasContent(c.planBottom.white) && <Html as="div" className="right-inner" html={c.planBottom.white} />}
            </div>
          </div>
          {(hasContent(c.cta.content) || c.cta.button) && (
            <div className="amazing_trip sini_product_text_color">
              <Html as="div" html={c.cta.content} />
              {c.cta.button && <a className="btn" href="#departure_dates">{c.cta.button}</a>}
            </div>
          )}
        </div>
      </div>

      {c.characteristics.items.length > 0 && (
        <div id="trip_characteristics" className="degree_effort" style={bgStyle(c.characteristics.image)}>
          <div className="wrapper">
            <div className="wrap fade_simple">
              <div className="wrap-gradient" />
              <div className="degree-wrap-inner">
                {c.characteristics.items.map((it, i) => (
                  <div key={i} className="degree-item">
                    <h3>{it.title}</h3>
                    <Html as="div" html={it.content} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <div id="departure_dates" className="departure_dates">
        <div className="wrapper">
          <h4>{c.tabs.dates}</h4>
          <div className="departure_dates-table-area">
            <table className="departure_dates_table">
              <tbody>
                <tr>
                  <th>תאריך יציאה</th>
                  <th>תאריך חזרה</th>
                  <th>מדריך</th>
                  <th>מחיר למשתתף בחדר זוגי</th>
                  <th>תוספת ליחיד בחדר</th>
                  <th>סטטוס טיול</th>
                  <th>הרשמה</th>
                </tr>
                {trip.departures.map((d) => (
                  <tr key={d.id}>
                    <td data-title="תאריך יציאה">{ddmmyyyy(d.startDate)}</td>
                    <td data-title="תאריך חזרה">{d.endDate ? ddmmyyyy(d.endDate) : ""}</td>
                    <td data-title="מדריך">
                      <div className="tooltip">
                        {" "}{d.guideName ?? ""}{" "}
                        <span className="tooltiptext">{d.guideNote ?? ""}</span>
                      </div>
                    </td>
                    <td data-title="מחיר למשתתף בחדר זוגי">{d.price ? `${d.price} ${d.currency}` : ""}</td>
                    <td data-title="תוספת ליחיד בחדר">{d.singleSupplement ? `${d.singleSupplement} ${d.currency}` : ""}</td>
                    <td data-title="סטטוס טיול">{departureLabel(d)}</td>
                    <td data-title="הרשמה">
                      {d.status !== "SOLD_OUT" && (
                        <a href={d.registerUrl || `/checkout/?d=${d.id}`}>
                          {" "}הירשמו עכשיו{" "}
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src="/site/images/arrow_left.png" alt="" />
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hasContent(c.belowDates) && <Html as="div" html={c.belowDates} />}
        </div>
      </div>

      {(hasContent(c.includes.left) || hasContent(c.includes.right)) && (
        <div id="trip_includes" className="trip_includes">
          <div className="wrapper d-flex justify-content-between flex-wrap">
            <div className="col">
              <Html as="div" html={c.includes.rightTitle} />
              <Html as="div" html={c.includes.right} />
            </div>
            <div className="col">
              <Html as="div" html={c.includes.leftTitle} />
              <Html as="div" html={c.includes.left} />
            </div>
          </div>
        </div>
      )}

      {hasContent(c.cancellationPolicy) && (
        <div id="general_terms" className="cancellation_policy">
          <Html as="div" className="wrapper" html={c.cancellationPolicy} />
        </div>
      )}

      {related.length > 0 && (
        <div className="following_trips">
          <h2><span style={{ display: "block", textAlign: "center" }}>{c.related.title}</span></h2>
          <RelatedCarousel>
            {related.map((t) => (
              <TripCard key={t.id} t={t} />
            ))}
          </RelatedCarousel>
        </div>
      )}

      {tells.length > 0 && (
        <section id="travelers_tell" className="destination-filter-sec ">
          <div className="container">
            <div className="destination-filter-area">
              <h2>{c.testimonials.title}</h2>
            </div>
            {/* The live site lists every testimonial of the trip, no "load more" */}
            <div className="row recommend-box-list">
              {tells.map((t) => (
                <TestimonialCard key={t.id} t={t} />
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function rgba(s: { color: string; opacity: number }) {
  const hex = /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : "#ffffff";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${Math.min(1, Math.max(0, Number(s.opacity) || 0))})`;
}
