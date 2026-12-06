"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { bool, fail, int, ok, str, strs, type ActionState } from "@/lib/action";
import { cleanDeep, cleanHtml, safeUrl } from "@/lib/site/sanitize";
import { bannerData, homeData, isTaxonomy, PAGE_KINDS, PAGE_TEMPLATES, siteSettings, tripContent } from "@/lib/site/types";

// Website admin (CRM → אתר). Every rich-text value is sanitized here on save and again when rendered.

// URL slugs: Hebrew allowed (like WordPress), no slashes/spaces/URL syntax
function slugify(s: string | null) {
  return (s ?? "")
    .trim()
    .toLowerCase()
    .replace(/["'`״׳]/g, "")
    .replace(/[\s_/\\?#%&=+.,:;!*()[\]{}<>|^~]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);
}

function json(fd: FormData, k: string): unknown {
  try {
    return JSON.parse(String(fd.get(k) ?? "null"));
  } catch {
    return null;
  }
}

const html = (fd: FormData, k: string) => {
  const v = cleanHtml(str(fd, k));
  return v || null;
};
const url = (fd: FormData, k: string) => safeUrl(str(fd, k)) || null;

function touchSite() {
  revalidatePath("/website", "layout");
}

// ---------- Trips ----------

type TripPayload = {
  slug: string;
  siteOrder: number;
  cardTitle: string;
  cardText: string;
  cardImage: string;
  days: number | null;
  seoTitle: string;
  seoDescription: string;
  ogImage: string;
  termIds: string[];
  content: unknown;
};

export async function saveTripSite(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = str(fd, "id");
  const p = json(fd, "payload") as Partial<TripPayload> | null;
  if (!id || !p) return fail("נתונים חסרים");
  const slug = slugify(p.slug ?? "");
  if (!slug) return fail("יש להזין כתובת (slug) לטיול");
  const clash = await db.trip.findFirst({ where: { slug, id: { not: id } }, select: { internalName: true } });
  if (clash) return fail(`הכתובת /trip/${slug}/ כבר בשימוש בטיול "${clash.internalName}"`);
  const termIds = Array.isArray(p.termIds) ? p.termIds.filter((t): t is string => typeof t === "string") : [];
  const days = typeof p.days === "number" && Number.isFinite(p.days) && p.days > 0 ? Math.round(p.days) : null;
  await db.trip.update({
    where: { id },
    data: {
      slug,
      siteOrder: Number.isFinite(p.siteOrder) ? Math.round(p.siteOrder!) : 0,
      cardTitle: cleanHtml(p.cardTitle) || null,
      cardText: cleanHtml(p.cardText) || null,
      cardImage: safeUrl(p.cardImage) || null,
      days,
      seoTitle: (p.seoTitle ?? "").trim().slice(0, 200) || null,
      seoDescription: (p.seoDescription ?? "").trim().slice(0, 400) || null,
      ogImage: safeUrl(p.ogImage) || null,
      content: tripContent(cleanDeep(p.content)) as unknown as Prisma.InputJsonValue,
      terms: { set: termIds.map((t) => ({ id: t })) },
    },
  });
  touchSite();
  return ok("הטיול נשמר");
}

// Puts an existing CRM trip on the website (unpublished draft) and opens its editor
export async function addTripToSite(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = str(fd, "tripId");
  if (!id) return fail("יש לבחור טיול");
  const trip = await db.trip.findUnique({ where: { id } });
  if (!trip) return fail("הטיול לא נמצא");
  if (!trip.slug) {
    let slug = slugify(trip.publicName ?? trip.internalName) || `trip-${trip.id.slice(-6)}`;
    if (await db.trip.findFirst({ where: { slug } })) slug = `${slug}-${trip.id.slice(-4)}`;
    await db.trip.update({ where: { id }, data: { slug, published: false, cardTitle: trip.cardTitle ?? trip.publicName ?? trip.internalName } });
  }
  touchSite();
  redirect(`/website/trips/${id}`);
}

export async function createSiteTrip(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const internalName = str(fd, "internalName");
  if (!internalName) return fail("יש להזין שם לטיול");
  let slug = slugify(str(fd, "slug") ?? internalName);
  if (!slug) return fail("יש להזין כתובת");
  if (await db.trip.findFirst({ where: { slug } })) return fail(`הכתובת /trip/${slug}/ כבר בשימוש`);
  const trip = await db.trip.create({
    data: {
      internalName,
      publicName: internalName,
      destination: str(fd, "destination") ?? "ISRAEL",
      tripType: str(fd, "tripType") ?? "TREKKING",
      effortLevel: str(fd, "effortLevel") ?? "03",
      slug,
      published: false,
      cardTitle: internalName,
    },
  });
  touchSite();
  revalidatePath("/trips");
  redirect(`/website/trips/${trip.id}`);
}

export async function duplicateSiteTrip(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const src = await db.trip.findUnique({ where: { id: str(fd, "id") ?? "" }, include: { terms: { select: { id: true } } } });
  if (!src) return fail("הטיול לא נמצא");
  let slug = `${src.slug ?? slugify(src.internalName)}-עותק`;
  for (let i = 2; await db.trip.findFirst({ where: { slug } }); i++) slug = `${src.slug ?? "trip"}-עותק-${i}`;
  const copy = await db.trip.create({
    data: {
      internalName: `${src.internalName} (עותק)`,
      publicName: src.publicName,
      destination: src.destination,
      tripType: src.tripType,
      effortLevel: src.effortLevel,
      description: src.description,
      detailsMessage: src.detailsMessage,
      slug,
      published: false,
      siteOrder: src.siteOrder,
      cardTitle: src.cardTitle,
      cardText: src.cardText,
      cardImage: src.cardImage,
      days: src.days,
      content: src.content ?? undefined,
      seoTitle: src.seoTitle,
      seoDescription: src.seoDescription,
      ogImage: src.ogImage,
      terms: { connect: src.terms },
    },
  });
  touchSite();
  revalidatePath("/trips");
  redirect(`/website/trips/${copy.id}`);
}

export async function setTripPublished(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = str(fd, "id")!;
  const published = bool(fd, "published");
  const trip = await db.trip.findUnique({ where: { id }, select: { slug: true } });
  if (!trip?.slug) return fail("לטיול אין כתובת באתר");
  await db.trip.update({ where: { id }, data: { published } });
  touchSite();
  return ok(published ? "הטיול פורסם באתר" : "הטיול הוסתר מהאתר");
}

// Takes the trip off the website; the CRM trip, its departures and orders stay untouched.
export async function removeTripFromSite(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  await db.trip.update({ where: { id: str(fd, "id")! }, data: { published: false, slug: null } });
  touchSite();
  redirect("/website");
}

export async function saveDepartureSite(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = str(fd, "id");
  if (!id) return fail("נתונים חסרים");
  await db.departure.update({
    where: { id },
    data: {
      showOnSite: bool(fd, "showOnSite"),
      guideName: str(fd, "guideName"),
      guideNote: str(fd, "guideNote"),
      singleSupplement: int(fd, "singleSupplement"),
      currency: ["₪", "$", "€"].includes(str(fd, "currency") ?? "") ? str(fd, "currency")! : "₪",
      siteStatus: str(fd, "siteStatus"),
      registerUrl: url(fd, "registerUrl"),
    },
  });
  touchSite();
  return ok("נשמר");
}

// ---------- Taxonomy terms ----------

export async function saveTerm(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = str(fd, "id");
  const taxonomy = str(fd, "taxonomy") ?? "";
  if (!isTaxonomy(taxonomy)) return fail("סוג קטגוריה לא תקין");
  const name = str(fd, "name");
  if (!name) return fail("יש להזין שם");
  const slug = slugify(str(fd, "slug") ?? name);
  const clash = await db.siteTerm.findFirst({ where: { taxonomy, slug, ...(id ? { id: { not: id } } : {}) } });
  if (clash) return fail("כתובת זו כבר קיימת בקטגוריה");
  const data = {
    taxonomy,
    slug,
    name,
    sortOrder: int(fd, "sortOrder") ?? 0,
    image: url(fd, "image"),
    description: html(fd, "description"),
    seoTitle: str(fd, "seoTitle"),
    seoDescription: str(fd, "seoDescription"),
  };
  if (id) await db.siteTerm.update({ where: { id }, data });
  else await db.siteTerm.create({ data });
  touchSite();
  return ok("נשמר");
}

export async function deleteTerm(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  await db.siteTerm.delete({ where: { id: str(fd, "id")! } });
  touchSite();
  return ok("נמחק");
}

// ---------- Testimonials ----------

export async function saveTestimonial(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = str(fd, "id");
  const name = str(fd, "name");
  if (!name) return fail("יש להזין שם");
  let slug = slugify(str(fd, "slug") ?? name) || `testimonial-${Date.now()}`;
  if (await db.testimonial.findFirst({ where: { slug, ...(id ? { id: { not: id } } : {}) } })) slug = `${slug}-${Date.now().toString(36)}`;
  const data = {
    name,
    slug,
    quote: str(fd, "quote"),
    content: html(fd, "content"),
    image: url(fd, "image"),
    tripId: str(fd, "tripId"),
    showOnHome: bool(fd, "showOnHome"),
    published: bool(fd, "published"),
    sortOrder: int(fd, "sortOrder") ?? 0,
  };
  if (id) await db.testimonial.update({ where: { id }, data });
  else await db.testimonial.create({ data });
  touchSite();
  return ok("נשמר");
}

export async function deleteTestimonial(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  await db.testimonial.delete({ where: { id: str(fd, "id")! } });
  touchSite();
  return ok("נמחק");
}

// ---------- Pages / posts / landing pages ----------

export async function savePage(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = str(fd, "id");
  const kind = str(fd, "kind") ?? "PAGE";
  const template = str(fd, "template") ?? "DEFAULT";
  if (!PAGE_KINDS.some((k) => k.key === kind) || !PAGE_TEMPLATES.some((t) => t.key === template)) return fail("סוג עמוד לא תקין");
  const title = str(fd, "title");
  if (!title) return fail("יש להזין כותרת");
  const slug = template === "HOME" ? "home" : slugify(str(fd, "slug") ?? title);
  if (!slug) return fail("יש להזין כתובת");
  const clash = await db.sitePage.findFirst({ where: { kind, slug, ...(id ? { id: { not: id } } : {}) } });
  if (clash) return fail(`הכתובת כבר בשימוש בעמוד "${clash.title}"`);
  if (template === "HOME") {
    const other = await db.sitePage.findFirst({ where: { template: "HOME", ...(id ? { id: { not: id } } : {}) } });
    if (other) return fail("כבר קיים עמוד בית");
  }
  const raw = json(fd, "data");
  const tplData = template === "HOME" ? homeData(cleanDeep(raw)) : bannerData(cleanDeep(raw));
  const publishedAt = str(fd, "publishedAt");
  const data = {
    kind,
    template,
    slug,
    title,
    excerpt: str(fd, "excerpt"),
    image: url(fd, "image"),
    body: html(fd, "body"),
    data: tplData as unknown as Prisma.InputJsonValue,
    published: bool(fd, "published"),
    publishedAt: publishedAt ? new Date(publishedAt) : new Date(),
    seoTitle: str(fd, "seoTitle"),
    seoDescription: str(fd, "seoDescription"),
    ogImage: url(fd, "ogImage"),
  };
  if (id) {
    await db.sitePage.update({ where: { id }, data });
    touchSite();
    return ok("העמוד נשמר");
  }
  const page = await db.sitePage.create({ data });
  touchSite();
  redirect(`/website/pages/${page.id}`);
}

export async function deletePage(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const page = await db.sitePage.findUnique({ where: { id: str(fd, "id")! } });
  if (!page) return fail("העמוד לא נמצא");
  if (page.template === "HOME") return fail("לא ניתן למחוק את עמוד הבית");
  await db.sitePage.delete({ where: { id: page.id } });
  touchSite();
  redirect("/website/pages");
}

// ---------- Redirects ----------

const normPath = (s: string | null) => {
  let p = (s ?? "").trim();
  try {
    const u = new URL(p);
    p = u.pathname;
  } catch {}
  try {
    p = decodeURIComponent(p);
  } catch {}
  if (!p.startsWith("/")) p = `/${p}`;
  if (!p.endsWith("/")) p = `${p}/`;
  return p;
};

export async function saveRedirect(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const from = normPath(str(fd, "from"));
  const to = str(fd, "to");
  const target = to && /^https?:\/\//.test(to) ? safeUrl(to) : to ? normPath(to) : "";
  if (from === "/" || !target) return fail("יש למלא כתובת מקור ויעד");
  if (from === target) return fail("המקור והיעד זהים");
  await db.siteRedirect.upsert({ where: { from }, update: { to: target }, create: { from, to: target } });
  return ok("ההפניה נשמרה");
}

export async function deleteRedirect(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  await db.siteRedirect.delete({ where: { id: str(fd, "id")! } });
  return ok("נמחק");
}

// ---------- Settings & media ----------

export async function saveSiteSettings(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const raw = json(fd, "payload");
  if (!raw) return fail("נתונים חסרים");
  const s = siteSettings(cleanDeep(raw));
  // Tracking IDs only (no free-form scripts on the public site)
  s.analytics.facebookPixelId = s.analytics.facebookPixelId.replace(/\D/g, "").slice(0, 20);
  s.analytics.googleTagId = /^(G|GT|AW|GTM)-[A-Z0-9]{4,15}$/i.test(s.analytics.googleTagId.trim()) ? s.analytics.googleTagId.trim().toUpperCase() : "";
  s.popup.delaySeconds = Math.min(600, Math.max(0, Math.round(Number(s.popup.delaySeconds) || 0)));
  const value = s as unknown as Prisma.InputJsonValue;
  await db.setting.upsert({ where: { key: "site" }, update: { value }, create: { key: "site", value } });
  touchSite();
  return ok("ההגדרות נשמרו");
}

export async function updateMedia(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  await db.siteMedia.update({ where: { id: str(fd, "id")! }, data: { alt: str(fd, "alt") } });
  revalidatePath("/website/media");
  return ok("נשמר");
}

export async function deleteMedia(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  await db.siteMedia.delete({ where: { id: str(fd, "id")! } });
  revalidatePath("/website/media");
  return ok("נמחק");
}

// Bulk order of trips on the site (lower first)
export async function saveTripOrder(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const ids = strs(fd, "id");
  await db.$transaction(ids.map((id) => db.trip.update({ where: { id }, data: { siteOrder: int(fd, `order_${id}`) ?? 0 } })));
  touchSite();
  return ok("הסדר נשמר");
}
