import type { SiteSettings } from "@/lib/site/types";
import type { TestimonialRow } from "@/lib/site/data";
import { textOf } from "@/lib/site/sanitize";
import { Html, bgStyle } from "./html";
import { RegisterForm } from "./forms";
import { TestimonialSlider } from "./interactive";

// "הישארו מעודכנים וקבלו הטבות מיוחדות" band (home, testimonials, articles)
export function RegisterSection({ s }: { s: SiteSettings }) {
  return (
    <section className="trip-register" style={bgStyle(s.register.background)}>
      <div className="container">
        <div className="register-inner">
          <div className="text-center">
            <h2>{s.register.title}</h2>
            <h5>{s.register.subTitle}</h5>
          </div>
          <div className="cmn-form">
            <RegisterForm consentText={s.consentText} />
          </div>
          <br />
          <br />
        </div>
      </div>
    </section>
  );
}

export function TestimonialsSection({ title, background, items }: { title: string; background: string; items: { quote: string | null; name: string }[] }) {
  if (items.length === 0) return null;
  return (
    <section className="traveltell-sec" style={bgStyle(background)}>
      <div className="container">
        <div className="traveltell-area">
          <h2 className="t-heading">{title}</h2>
          <TestimonialSlider count={items.length}>
            {items.map((t, i) => (
              <div className="travel-detail" key={i}>
                <div className="travel-info"><p>{t.quote}</p></div>
                <div className="leader-name">{t.name}</div>
              </div>
            ))}
          </TestimonialSlider>
        </div>
      </div>
    </section>
  );
}

export function InnerBanner({ title, image }: { title: string; image: string }) {
  return (
    <section className="inner-banner" style={bgStyle(image)}>
      <div className="container">
        <div className="text-center inner-banner-detail">
          <h2>{title}</h2>
        </div>
      </div>
    </section>
  );
}

export function Breadcrumb({ title }: { title: string }) {
  return (
    <div className="breadcrumb-area">
      <div className="container">
        <div className="bradecomes">
          <a href="/">דף הבית</a>
          <span>&gt;</span>
          <p>{title}</p>
        </div>
      </div>
    </div>
  );
}

export function WhatsappGroup({ s, as = "h3" }: { s: SiteSettings; as?: "h3" | "h5" }) {
  if (!s.whatsappGroup.url) return null;
  const H = as;
  return (
    <>
      <h4 style={{ textAlign: "center" }}><strong>מעוניינים בעדכונים על טיולים חדשים ?</strong></h4>
      <H style={{ textAlign: "center" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="alignnone" src="/site/images/whatsapp-icon.svg" alt="" width={22} height={22} />
        <span style={{ color: "#00d757" }}>
          <a style={{ color: "#00d757" }} href={s.whatsappGroup.url} target="_blank" rel="noopener noreferrer">{s.whatsappGroup.text}</a>
        </span>
      </H>
    </>
  );
}

// One testimonial (page-templates/testimonials.php and the trip page "מטיילים מספרים")
export function TestimonialCard({ t }: { t: TestimonialRow }) {
  const terms = t.trip?.terms ?? [];
  const own = [...new Set(t.tags ?? [])];
  const tags = own.length ? own : terms.filter((x) => x.taxonomy === "trip_destination" || x.taxonomy === "trip_type").map((x) => x.name);
  const guide = t.guide || terms.find((x) => x.taxonomy === "trip_tag")?.name;
  const tripName = t.tripName || (t.trip ? textOf(t.trip.cardTitle ?? t.trip.publicName ?? t.trip.internalName) : t.name);
  return (
    <div className="col-4 testimonial-item">
      <div className="recommend-box">
        <div className="heading-box">
          {t.quote && <h5>&quot;{t.quote}&quot;</h5>}
          {tags.length > 0 && (
            <div className="category-list flex-wrap d-flex align-items-center">
              {tags.map((x) => <a key={x} href="#">{x}</a>)}
            </div>
          )}
          <div className="trip-date d-flex align-items-center">
            <span className="date-heading">{tripName}</span>
            <span className="divider">/</span>
            <span className="dt">{t.createdAt.toLocaleDateString("he-IL", { day: "numeric", month: "long", year: "numeric" })}</span>
          </div>
          {guide && (
            <div className="tour-guide-detail flex-wrap d-flex align-items-center">
              <span>מדריך הטיול:</span>
              <a href="#">{guide}</a>
            </div>
          )}
        </div>
        {t.content && <Html as="div" className="trip-detail" html={t.content} />}
        {t.image && (
          <div className="destination-img">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={t.image} alt={t.name} loading="lazy" />
          </div>
        )}
      </div>
    </div>
  );
}

export { Html };
