import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { db } from "@/lib/db";
import { getTripPage, pagePath, SITE_URL, termPath, tripCards } from "@/lib/site/data";
import { bannerData, isTaxonomy } from "@/lib/site/types";
import { TripView } from "@/components/site/trip-view";
import { Html, hasContent } from "@/components/site/html";
import { TripCard } from "@/components/site/trip-card";
import { InnerBanner } from "@/components/site/sections";

// /trip_destination/טיולים-לסיני/ etc.: trips in a category, same layout as the search results.
// Also /landing-page/{slug}/ (landing pages render their body for now).
type Props = { params: Promise<{ slug: string; term: string }> };

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

async function load(props: Props) {
  const p = await props.params;
  const taxonomy = decode(p.slug);
  const slug = decode(p.term);
  if (taxonomy === "landing-page") {
    const page = await db.sitePage.findFirst({ where: { kind: "LANDING", slug, published: true } });
    return page ? { kind: "landing" as const, page } : null;
  }
  if (!isTaxonomy(taxonomy)) return null;
  const term = await db.siteTerm.findUnique({ where: { taxonomy_slug: { taxonomy, slug } } });
  return term ? { kind: "term" as const, term } : null;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const r = await load(props);
  if (!r) return {};
  if (r.kind === "landing")
    return {
      title: { absolute: r.page.seoTitle || r.page.title },
      description: r.page.seoDescription ?? undefined,
      alternates: { canonical: `${SITE_URL}${pagePath("LANDING", r.page.slug)}` },
    };
  return {
    title: r.term.seoTitle || r.term.name,
    description: r.term.seoDescription ?? undefined,
    alternates: { canonical: `${SITE_URL}${termPath(r.term.taxonomy, r.term.slug)}` },
  };
}

export default async function TermPage(props: Props) {
  const r = await load(props);
  if (!r) {
    const p = await props.params;
    const redirect = await db.siteRedirect.findUnique({ where: { from: `/${decode(p.slug)}/${decode(p.term)}/` } });
    if (redirect) permanentRedirect(redirect.to);
    notFound();
  }
  if (r.kind === "landing") {
    // WordPress landing pages show a trip ("select_product") under their own URL
    const tripSlug = bannerData(r.page.data).tripSlug;
    const trip = tripSlug ? await getTripPage(tripSlug) : null;
    if (trip) return <TripView trip={trip} />;
    return (
      <div id="article_detail_page">
        <InnerBanner title={r.page.title} image={r.page.image || "/site/images/travel-calender-bg.jpg"} />
        <section className="destination-filter-sec article-detail-sec">
          <div className="container">
            <Html as="div" className="article-detail" html={r.page.body} />
          </div>
        </section>
      </div>
    );
  }
  const cards = await tripCards({ filter: { [r.term.taxonomy]: [r.term.slug] } });
  return (
    <>
      <InnerBanner title={r.term.name} image={r.term.image || "/site/images/travel-calender-bg.jpg"} />
      <section className="search-trip ourSpecial-sec">
        <div className="container">
          {hasContent(r.term.description) && <Html as="div" className="result-text" html={r.term.description} />}
          <div className="result-text">
            <p>נמצאו {cards.length} טיולים</p>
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
