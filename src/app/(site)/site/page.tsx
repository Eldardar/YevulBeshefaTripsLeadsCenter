import type { Metadata } from "next";
import { getPageByTemplate, getSiteSettings, getTerms, testimonials, tripCards, type TripFilter } from "@/lib/site/data";
import { homeData } from "@/lib/site/types";
import { bgStyle } from "@/components/site/html";
import { TripCard } from "@/components/site/trip-card";
import { ModalTrigger, SearchBar } from "@/components/site/interactive";
import { InnerBanner, RegisterSection, TestimonialsSection } from "@/components/site/sections";

type SP = Promise<Record<string, string | string[] | undefined>>;

const FILTER_KEYS = ["trip_type", "trip_degree_effort", "trip_destination", "trip_time"] as const;

function readFilter(sp: Record<string, string | string[] | undefined>): TripFilter {
  const f: TripFilter = {};
  for (const k of FILTER_KEYS) {
    const v = sp[`${k}[]`] ?? sp[k];
    const arr = (Array.isArray(v) ? v : v ? [v] : []).filter(Boolean);
    if (arr.length) f[k] = arr;
  }
  return f;
}

export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const sp = await searchParams;
  if (sp.s !== undefined) return { title: "חיפוש טיול", robots: { index: false } };
  const home = await getPageByTemplate("HOME");
  return {
    title: { absolute: home?.seoTitle || "ארץ - טיולים והרפתקאות" },
    description: home?.seoDescription ?? undefined,
    alternates: { canonical: "/" },
    openGraph: home?.ogImage ? { images: [home.ogImage] } : undefined,
  };
}

async function searchGroups() {
  const [type, effort, dest, time] = await Promise.all(FILTER_KEYS.map((k) => getTerms(k)));
  const o = (ts: { slug: string; name: string }[]) => ts.map((t) => ({ value: t.slug, label: t.name }));
  return [
    { name: "trip_type", label: "סוג הטיול", id: "type_trip", options: o(type) },
    { name: "trip_degree_effort", label: "דרגת מאמץ", id: "degree_effort", options: o(effort) },
    { name: "trip_destination", label: "יעד/מדינה", id: "country", options: o(dest) },
    { name: "trip_time", label: "מתי", id: "trip_time", options: o(time) },
  ];
}

export default async function Home({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  if (sp.s !== undefined) return <SearchResults sp={sp} />;

  const [s, page, groups] = await Promise.all([getSiteSettings(), getPageByTemplate("HOME"), searchGroups()]);
  const h = homeData(page?.data);
  const [cards, quotes] = await Promise.all([
    h.featuredSlugs.length ? tripCards({ slugs: h.featuredSlugs }) : tripCards({ limit: 6 }),
    testimonials({ home: true, take: 12 }),
  ]);

  return (
    <div className="home-page">
      <section className="banner-sec" style={bgStyle(h.bannerImage)}>
        <div className="container">
          <div className="banner-content">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {h.bannerLogo && <img src={h.bannerLogo} alt="" />}
            <h1>{h.bannerTitle}</h1>
          </div>
        </div>
      </section>
      <section className="search-trip">
        <div className="container">
          <SearchBar groups={groups} selected={{}} />
        </div>
      </section>
      <section className="ourSpecial-sec">
        <div className="container">
          <div className="text-center">
            <h3 className="sec-title">{h.specialTitle}</h3>
          </div>
          <ModalTrigger target="legend-effort" className="legend-effort d-flex align-items-center modal-trigger">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/site/images/legend-effort.svg" alt="legend" />
            <span>מקרא דרגות מאמץ</span>
          </ModalTrigger>
          <div className="ourSpecial-listing">
            <div className="row">
              {cards.map((t) => (
                <TripCard key={t.id} t={t} />
              ))}
            </div>
          </div>
        </div>
      </section>
      <RegisterSection s={s} />
      <TestimonialsSection title={h.testimonialsTitle} background={h.testimonialsBackground} items={quotes} />
    </div>
  );
}

// search.php: "/?s=&trip_destination[]=…"
async function SearchResults({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const filter = readFilter(sp);
  const [groups, cards] = await Promise.all([searchGroups(), tripCards({ filter })]);
  const selected = Object.fromEntries(Object.entries(filter)) as Record<string, string[]>;
  return (
    <>
      <InnerBanner title="חיפוש טיול" image="/site/images/travel-calender-bg.jpg" />
      <section className="search-trip ourSpecial-sec">
        <div className="container">
          <SearchBar groups={groups} selected={selected} />
          <div className="result-text">
            <p>נמצאו {cards.length} נסיעות</p>
          </div>
          <div className="ourSpecial-listing">
            <div className="row trip-list search-result">
              {cards.map((t) => (
                <TripCard key={t.id} t={t} />
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
