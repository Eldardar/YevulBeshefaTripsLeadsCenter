import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { db } from "@/lib/db";
import { articles, getSiteSettings, getTerms, pagePath, scheduleRows, SITE_URL, testimonials, ddmmyyyy, type TripFilter } from "@/lib/site/data";
import { bannerData } from "@/lib/site/types";
import { isValidPreview } from "@/lib/site/preview";
import { textOf } from "@/lib/site/sanitize";
import { Html } from "@/components/site/html";
import { LoadMore, ScheduleFilters } from "@/components/site/interactive";
import { Breadcrumb, InnerBanner, RegisterSection, TestimonialCard } from "@/components/site/sections";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

async function load({ params, searchParams }: Props) {
  const slug = decode((await params).slug);
  const sp = await searchParams;
  const page = await db.sitePage.findFirst({ where: { slug, kind: { in: ["PAGE", "POST", "THANKYOU"] } }, orderBy: { kind: "asc" } });
  if (!page) return { slug, page: null };
  if (!page.published && !isValidPreview(`page:${page.id}`, sp.preview)) return { slug, page: null };
  return { slug, page };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { page } = await load(props);
  if (!page) return {};
  const title = page.seoTitle || page.title;
  const description = page.seoDescription || textOf(page.excerpt ?? page.body).slice(0, 160) || undefined;
  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}${pagePath(page.kind, page.slug)}` },
    openGraph: { title, description, images: page.ogImage || page.image ? [page.ogImage || page.image!] : undefined },
    robots: page.published && page.kind !== "THANKYOU" ? undefined : { index: false },
  };
}

export default async function SitePageRoute(props: Props) {
  const { slug, page } = await load(props);
  if (!page) {
    const redirect = await db.siteRedirect.findUnique({ where: { from: `/${slug}/` } });
    if (redirect) permanentRedirect(redirect.to);
    notFound();
  }
  const sp = await props.searchParams;
  switch (page.template) {
    case "SCHEDULE":
      return <Schedule title={page.title} image={bannerData(page.data).bannerImage} sp={sp} />;
    case "TESTIMONIALS":
      return <Testimonials title={page.title} />;
    case "ARTICLES":
      return <Articles title={page.title} q={typeof sp.q === "string" ? sp.q : ""} />;
    default:
      return <ContentPage title={page.title} body={page.body} image={page.kind === "POST" ? page.image : null} date={page.kind === "POST" ? page.publishedAt : null} />;
  }
}

// page.php / single.php
function ContentPage({ title, body, image, date }: { title: string; body: string | null; image: string | null; date: Date | null }) {
  return (
    <div id="article_detail_page">
      <Breadcrumb title={title} />
      <section className="destination-filter-sec article-detail-sec">
        <div className="container">
          <h2 className="article-title">{title}</h2>
          {date && <span className="article-publish-date">{date.toLocaleDateString("he-IL", { day: "numeric", month: "long", year: "numeric" })}</span>}
          {image && (
            <div className="article-img">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt="" />
            </div>
          )}
          <Html as="div" className="article-detail" html={body} />
        </div>
      </section>
    </div>
  );
}

// page-templates/travel-schedule-page.php
async function Schedule({ title, image, sp }: { title: string; image: string; sp: Record<string, string | string[] | undefined> }) {
  const keys = ["trip_type", "trip_degree_effort", "trip_destination", "trip_time"] as const;
  const selected: Record<string, string> = {};
  const filter: TripFilter = {};
  for (const k of keys) {
    const v = sp[k];
    if (typeof v === "string" && v) {
      selected[k] = v;
      filter[k] = [v];
    }
  }
  const [rows, ...terms] = await Promise.all([scheduleRows(filter), ...keys.map((k) => getTerms(k))]);
  const placeholders = { trip_type: "סוג הטיול", trip_degree_effort: "דרגת מאמץ", trip_destination: "יעד/מדינה", trip_time: "מתי" };
  const ids = { trip_type: "type_trip", trip_degree_effort: "degree_effort", trip_destination: "country", trip_time: "trip_time" };
  const groups = keys.map((k, i) => ({ name: k, id: ids[k], placeholder: placeholders[k], options: terms[i].map((t) => ({ value: t.slug, label: t.name })) }));
  return (
    <div id="travel_Calender_page">
      <InnerBanner title={title} image={image} />
      <section className="calender-sec">
        <div className="container">
          <ScheduleFilters groups={groups} selected={selected} />
          <div className="calender-table-area">
            <table id="trip_list" className="display" cellSpacing={0} width="100%">
              <thead>
                <tr>
                  <th>תאריך יציאה</th>
                  <th>ימים</th>
                  <th>יעד</th>
                  <th>שם הטיול</th>
                  <th>סוג הטיול</th>
                  <th>דרגת מאמץ</th>
                  <th>מדריך</th>
                  <th>סטטוס הרשמה</th>
                  <th>לטיול</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td data-sort={Math.floor(r.date.getTime() / 1000)}>{ddmmyyyy(r.date)}</td>
                    <td>{r.days ?? ""}</td>
                    <td>{r.destination}</td>
                    <td><Html as="div" html={r.title} /></td>
                    <td>{r.type}</td>
                    <td>{r.effort}</td>
                    <td>{r.guide}</td>
                    <td>{r.status}</td>
                    <td><a href={`/trip/${r.slug}/`} className="btn">לטיול</a></td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr><td colSpan={9} style={{ textAlign: "center" }}>לא נמצאו טיולים</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

// page-templates/testimonials.php
async function Testimonials({ title }: { title: string }) {
  const [s, items] = await Promise.all([getSiteSettings(), testimonials()]);
  return (
    <div id="recommend_page">
      <Breadcrumb title={title} />
      <section className="destination-filter-sec">
        <div className="container">
          <div className="destination-filter-area">
            <h2>{title}</h2>
          </div>
          <LoadMore rowClass="row recommend-box-list" label="עוד עדות">
            {items.map((t) => (
              <TestimonialCard key={t.id} t={t} />
            ))}
          </LoadMore>
        </div>
      </section>
      <RegisterSection s={s} />
    </div>
  );
}

// page-templates/article-list.php
async function Articles({ title, q }: { title: string; q: string }) {
  const [s, list] = await Promise.all([getSiteSettings(), articles({ q })]);
  return (
    <>
      <Breadcrumb title={title} />
      <section className="destination-filter-sec">
        <div className="container">
          <div className="row destination-filter-area align-items-center">
            <div className="col-6"><h2>{title}</h2></div>
            <div className="col-6 search-form">
              <form className="post-search" method="get">
                <div className="form-group">
                  <input type="text" name="q" defaultValue={q} className="form-control" placeholder="חיפוש כתבה" />
                  <button type="submit">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/site/images/search-icon.svg" alt="search" />
                  </button>
                </div>
              </form>
            </div>
          </div>
          <LoadMore rowClass="row article-list" label="כתבות נוספות">
            {list.map((a) => (
              <div className="col-4 article-item" key={a.id}>
                <div className="article-box">
                  <a href={pagePath(a.kind, a.slug)} className="article-img">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {a.image && <img src={a.image} alt="" loading="lazy" />}
                  </a>
                  <a href={pagePath(a.kind, a.slug)} className="article-title">{a.title}</a>
                  {a.excerpt && <h6 className="article-short-dt">{a.excerpt}</h6>}
                  <span className="article-publish-date">{a.publishedAt.toLocaleDateString("he-IL", { day: "numeric", month: "long", year: "numeric" })}</span>
                </div>
              </div>
            ))}
          </LoadMore>
        </div>
      </section>
      <RegisterSection s={s} />
    </>
  );
}
