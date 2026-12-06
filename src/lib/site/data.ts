import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { siteSettings, tripContent, type TaxonomyKey } from "./types";

export const getSiteSettings = cache(async () => {
  const row = await db.setting.findUnique({ where: { key: "site" } });
  return siteSettings(row?.value);
});

export const getTerms = cache(async (taxonomy?: TaxonomyKey) =>
  db.siteTerm.findMany({ where: taxonomy ? { taxonomy } : undefined, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
);

export type TermLite = { taxonomy: string; slug: string; name: string };

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

const pad = (n: number) => String(n).padStart(2, "0");
export const ddmm = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
export const ddmmyyyy = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;

const cardInclude = {
  terms: { select: { taxonomy: true, slug: true, name: true, sortOrder: true }, orderBy: { sortOrder: "asc" } },
  departures: { where: { showOnSite: true, status: { not: "CANCELED" } }, select: { startDate: true }, orderBy: { startDate: "asc" } },
} satisfies Prisma.TripInclude;

type CardRow = Prisma.TripGetPayload<{ include: typeof cardInclude }>;

export type TripCard = {
  id: string;
  slug: string;
  title: string; // rich text
  text: string; // rich text
  image: string;
  days: number | null;
  effort: string;
  type: string;
  destination: string;
  dates: string[];
};

const termName = (t: CardRow["terms"], tax: string) => t.find((x) => x.taxonomy === tax)?.name ?? "";

function toCard(t: CardRow): TripCard {
  const today = startOfToday();
  return {
    id: t.id,
    slug: t.slug ?? "",
    title: t.cardTitle ?? `<p>${t.publicName ?? t.internalName}</p>`,
    text: t.cardText ?? "",
    image: t.cardImage ?? "",
    days: t.days,
    effort: termName(t.terms, "trip_degree_effort"),
    type: termName(t.terms, "trip_type"),
    destination: termName(t.terms, "trip_destination"),
    dates: t.departures.filter((d) => d.startDate >= today).map((d) => ddmm(d.startDate)),
  };
}

const LIVE = { published: true, slug: { not: null } } satisfies Prisma.TripWhereInput;

export type TripFilter = Partial<Record<TaxonomyKey, string[]>>;

function filterWhere(f: TripFilter): Prisma.TripWhereInput[] {
  return Object.entries(f)
    .filter(([, slugs]) => slugs && slugs.length > 0)
    .map(([taxonomy, slugs]) => ({ terms: { some: { taxonomy, slug: { in: slugs } } } }));
}

export async function tripCards(opts: { filter?: TripFilter; slugs?: string[]; limit?: number; excludeId?: string } = {}) {
  const rows = await db.trip.findMany({
    where: {
      ...LIVE,
      AND: filterWhere(opts.filter ?? {}),
      ...(opts.slugs ? { slug: { in: opts.slugs } } : {}),
      ...(opts.excludeId ? { id: { not: opts.excludeId } } : {}),
    },
    include: cardInclude,
    orderBy: [{ siteOrder: "asc" }, { createdAt: "desc" }],
    take: opts.limit,
  });
  const cards = rows.map(toCard);
  if (opts.slugs) cards.sort((a, b) => opts.slugs!.indexOf(a.slug) - opts.slugs!.indexOf(b.slug));
  return cards;
}

export async function getTripPage(slug: string, preview = false) {
  const trip = await db.trip.findFirst({
    where: { slug, ...(preview ? {} : { published: true }) },
    include: {
      terms: { orderBy: { sortOrder: "asc" } },
      departures: { where: { showOnSite: true }, orderBy: { startDate: "asc" } },
    },
  });
  if (!trip) return null;
  const today = startOfToday();
  return { ...trip, departures: trip.departures.filter((d) => d.startDate >= today), page: tripContent(trip.content) };
}

export type TripPageData = NonNullable<Awaited<ReturnType<typeof getTripPage>>>;

export async function scheduleRows(filter: TripFilter) {
  const deps = await db.departure.findMany({
    where: { showOnSite: true, status: { not: "CANCELED" }, startDate: { gte: startOfToday() }, trip: { ...LIVE, AND: filterWhere(filter) } },
    include: { trip: { include: { terms: true } } },
    orderBy: { startDate: "asc" },
  });
  return deps.map((d) => ({
    id: d.id,
    date: d.startDate,
    days: d.trip.days,
    destination: d.trip.terms.find((t) => t.taxonomy === "trip_destination")?.name ?? "",
    title: d.trip.cardTitle ?? d.trip.publicName ?? d.trip.internalName,
    type: d.trip.terms.find((t) => t.taxonomy === "trip_type")?.name ?? "",
    effort: d.trip.terms.find((t) => t.taxonomy === "trip_degree_effort")?.name ?? "",
    guide: d.guideName ?? "",
    status: departureLabel(d),
    slug: d.trip.slug ?? "",
  }));
}

export function departureLabel(d: { status: string; siteStatus: string | null }) {
  if (d.siteStatus) return d.siteStatus;
  return d.status === "SOLD_OUT" ? "מלא" : d.status === "CANCELED" ? "בוטל" : d.status === "COMPLETED" ? "הסתיים" : "ההרשמה החלה";
}

export const getPage = cache(async (kind: string, slug: string) => db.sitePage.findFirst({ where: { kind, slug, published: true } }));

export const getPageByTemplate = cache(async (template: string) =>
  db.sitePage.findFirst({ where: { kind: "PAGE", template, published: true }, orderBy: { publishedAt: "asc" } }),
);

export async function testimonials(opts: { home?: boolean; take?: number; skip?: number; slugs?: string[]; tripId?: string } = {}) {
  const rows = await db.testimonial.findMany({
    where: {
      published: true,
      ...(opts.home ? { showOnHome: true } : {}),
      ...(opts.slugs ? { slug: { in: opts.slugs } } : {}),
      ...(opts.tripId ? { tripId: opts.tripId } : {}),
    },
    include: { trip: { include: { terms: true } } },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    take: opts.take,
    skip: opts.skip,
  });
  if (opts.slugs) rows.sort((a, b) => opts.slugs!.indexOf(a.slug) - opts.slugs!.indexOf(b.slug));
  return rows;
}
export type TestimonialRow = Awaited<ReturnType<typeof testimonials>>[number];

export async function articles(opts: { q?: string; take?: number } = {}) {
  return db.sitePage.findMany({
    where: { kind: "POST", published: true, ...(opts.q ? { OR: [{ title: { contains: opts.q, mode: "insensitive" } }, { excerpt: { contains: opts.q, mode: "insensitive" } }] } : {}) },
    orderBy: { publishedAt: "desc" },
    take: opts.take,
  });
}

// Absolute URL of the public site (canonical links, sitemap, share links)
export const SITE_URL = (process.env.SITE_URL ?? (process.env.NODE_ENV === "production" ? "https://earth-tours.co.il" : "http://site.localhost:3000")).replace(/\/$/, "");

export const tripPath = (slug: string) => `/trip/${slug}/`;
export const termPath = (taxonomy: string, slug: string) => `/${taxonomy}/${slug}/`;
export const pagePath = (kind: string, slug: string) => (kind === "LANDING" ? `/landing-page/${slug}/` : `/${slug}/`);
