import { db } from "@/lib/db";
import { SITE_URL, pagePath, termPath, tripPath } from "@/lib/site/data";

// Rendered per request: the database is not reachable during the build (Railway private network)
export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const url = (path: string, lastmod?: Date) =>
  `<url><loc>${esc(SITE_URL + encodeURI(path))}</loc>${lastmod ? `<lastmod>${lastmod.toISOString()}</lastmod>` : ""}</url>`;

export async function GET() {
  const [trips, pages, terms] = await Promise.all([
    db.trip.findMany({ where: { published: true, slug: { not: null } }, select: { slug: true, updatedAt: true } }),
    db.sitePage.findMany({ where: { published: true, kind: { in: ["PAGE", "POST", "LANDING"] } }, select: { kind: true, slug: true, template: true, updatedAt: true } }),
    db.siteTerm.findMany({ where: { trips: { some: { published: true } } }, select: { taxonomy: true, slug: true } }),
  ]);
  const body = [
    url("/"),
    ...trips.map((t) => url(tripPath(t.slug!), t.updatedAt)),
    ...pages.filter((p) => p.template !== "HOME").map((p) => url(pagePath(p.kind, p.slug), p.updatedAt)),
    ...terms.map((t) => url(termPath(t.taxonomy, t.slug))),
  ].join("");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}
