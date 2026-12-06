/**
 * One-time import of the WordPress site (earth-tours.co.il) into the new website tables.
 *
 *   npm run db:import-wp -- wordpress/export.xml              full import (downloads images)
 *   npm run db:import-wp -- wordpress/export.xml --skip-media keep image URLs pointing at the old site (fast)
 *   npm run db:import-wp -- wordpress/export.xml --keep-demo  don't remove the placeholder "[דוגמה]" content
 *
 * Input: WP admin → Tools → Export → All content (WXR). Safe to run again: everything is upserted by its
 * WordPress slug / URL, CRM trips are matched by slug or name (same rule as the WooCommerce webhook) and
 * departures use the webhook's externalId (woo-{productId}-{date}), so later orders attach to them.
 * WooCommerce orders in the export are ignored (they reach the CRM through the webhook).
 */
import { readFileSync } from "node:fs";
import { parseDocument } from "htmlparser2";
import { PrismaClient, type Prisma } from "@prisma/client";
import { cleanHtml, textOf } from "../src/lib/site/sanitize";
import { homeData, siteSettings, tripContent, TAXONOMIES, type TripContent } from "../src/lib/site/types";
import { israelDateKey, israelTime } from "../src/lib/time";
import { DESTINATIONS } from "../src/lib/constants";

const db = new PrismaClient();
const args = process.argv.slice(2);
const FILE = args.find((a) => !a.startsWith("--")) ?? "wordpress/export.xml";
const SKIP_MEDIA = args.includes("--skip-media");
const KEEP_DEMO = args.includes("--keep-demo");
const OLD_HOST = /^https?:\/\/(www\.)?earth-tours\.co\.il/i;

const log = (...a: unknown[]) => console.log("[wp]", ...a);
const warnings: string[] = [];
const warn = (s: string) => {
  warnings.push(s);
  console.warn("[wp] ⚠", s);
};

// ---------------------------------------------------------------------------
// WXR parsing
// ---------------------------------------------------------------------------
type Node = { type: string; name?: string; data?: string; children?: Node[]; attribs?: Record<string, string> };

const kids = (n: Node, name: string) => (n.children ?? []).filter((c) => c.name === name);
const kid = (n: Node, name: string) => kids(n, name)[0];
function textContent(n: Node | undefined): string {
  if (!n) return "";
  if (n.type === "text") return n.data ?? "";
  return (n.children ?? []).map(textContent).join("");
}
const val = (n: Node, name: string) => textContent(kid(n, name)).trim();

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

type Term = { id: string; taxonomy: string; slug: string; name: string; description: string; parent: string };
type Item = {
  id: string;
  type: string;
  status: string;
  slug: string;
  title: string;
  link: string;
  content: string;
  excerpt: string;
  date: Date;
  menuOrder: number;
  meta: Map<string, string>;
  terms: { taxonomy: string; slug: string; name: string }[];
  attachmentUrl: string;
};

function parseWxr(xml: string) {
  const doc = parseDocument(xml, { xmlMode: true }) as unknown as Node;
  const rss = kid(doc, "rss");
  const channel = kid(rss, "channel");
  const terms: Term[] = kids(channel, "wp:term").map((t) => ({
    id: val(t, "wp:term_id"),
    taxonomy: val(t, "wp:term_taxonomy"),
    slug: decode(val(t, "wp:term_slug")),
    name: val(t, "wp:term_name"),
    description: val(t, "wp:term_description"),
    parent: val(t, "wp:term_parent"),
  }));
  const items: Item[] = [];
  for (const it of kids(channel, "item")) {
    const type = val(it, "wp:post_type");
    if (type === "shop_order" || type === "shop_order_refund") continue; // customer data – not imported
    const meta = new Map<string, string>();
    for (const m of kids(it, "wp:postmeta")) meta.set(val(m, "wp:meta_key"), textContent(kid(m, "wp:meta_value")).trim());
    items.push({
      id: val(it, "wp:post_id"),
      type,
      status: val(it, "wp:status"),
      slug: decode(val(it, "wp:post_name")),
      title: val(it, "title"),
      link: val(it, "link"),
      content: textContent(kid(it, "content:encoded")),
      excerpt: textContent(kid(it, "excerpt:encoded")).trim(),
      date: new Date(val(it, "wp:post_date").replace(" ", "T") + "+02:00"),
      menuOrder: Number(val(it, "wp:menu_order")) || 0,
      meta,
      terms: kids(it, "category").map((c) => ({ taxonomy: c.attribs?.domain ?? "", slug: decode(c.attribs?.nicename ?? ""), name: textContent(c).trim() })),
      attachmentUrl: val(it, "wp:attachment_url"),
    });
  }
  return { terms, items };
}

// Values ACF stores as PHP-serialized arrays: a:3:{i:0;s:3:"837";i:1;i:2026;}
function phpList(s: string | undefined): string[] {
  if (!s?.startsWith("a:")) return s ? [s] : [];
  return [...s.matchAll(/i:\d+;(?:s:\d+:"([^"]*)"|i:(\d+));/g)].map((m) => m[1] ?? m[2]);
}
function phpLink(s: string | undefined): { title: string; url: string } | null {
  if (!s?.startsWith("a:")) return null;
  const get = (k: string) => s.match(new RegExp(`s:\\d+:"${k}";s:\\d+:"([^"]*)"`))?.[1] ?? "";
  return { title: get("title"), url: get("url") };
}

// ---------------------------------------------------------------------------
// HTML clean-up: WordPress' wpautop, old-site links, uploads → media library
// ---------------------------------------------------------------------------
const BLOCK = /^<(p|ul|ol|li|h[1-6]|div|table|blockquote|iframe|figure|hr|center)\b/i;

function wpautop(html: string): string {
  const s = html.replace(/\r\n?/g, "\n").trim();
  if (!s) return "";
  return s
    .split(/\n\s*\n/)
    .map((chunk) => {
      const c = chunk.trim();
      if (!c) return "";
      if (BLOCK.test(c)) return c.replace(/\n(?!\s*<\/?(li|ul|ol|p|h\d|div|table|tr|td|th|tbody|thead)\b)/g, "<br />\n");
      return `<p>${c.replace(/\n/g, "<br />\n")}</p>`;
    })
    .join("\n");
}

// WordPress' wptexturize renders " - " as an en dash; store it the way the old site showed it
const dash = (t: string) => t.replace(/(\s|&nbsp;|\u00a0)-(?=\s|&nbsp;|\u00a0)/g, "$1–");
const texturize = (html: string) => html.replace(/(^|>)([^<]*)/g, (_m, a: string, t: string) => a + dash(t));

async function richText(raw: string | undefined): Promise<string> {
  if (!raw) return "";
  let s = raw
    // Google Translate browser-extension leftovers pasted into the editor
    .replace(/<div id="gtx-trans"[\s\S]*?<\/div>\s*<\/div>/g, "")
    .replace(/<p>(\s|&nbsp;)*<\/p>/g, "");
  s = texturize(wpautop(s));
  s = await rewriteUrls(s);
  const clean = cleanHtml(s);
  return textOf(clean) || /<(img|iframe)/.test(clean) ? clean : "";
}

const plain = (raw: string | undefined) => dash(textOf(raw ?? "").replace(/\u00a0/g, " ")).trim();

async function rewriteUrls(html: string): Promise<string> {
  const uploads = [...new Set(html.match(/https?:\/\/(?:www\.)?earth-tours\.co\.il\/wp-content\/uploads\/[^"'\s)<>]+/gi) ?? [])];
  for (const u of uploads) html = html.split(u).join(await mediaUrl(u));
  // Images that could not be copied (missing or empty on the old site too) are dropped, not left blank
  html = html.replace(/<img\b[^>]*\ssrc=(["'])\1[^>]*>/gi, "");
  // Links to the old site become site-relative (same paths on the new site)
  return html.replace(/(href=["'])https?:\/\/(?:www\.)?earth-tours\.co\.il(\/[^"']*)?/gi, (_, a, p) => `${a}${p || "/"}`);
}

// ---------------------------------------------------------------------------
// Media: download, shrink, store in SiteMedia (deduplicated by source URL)
// ---------------------------------------------------------------------------
const attachments = new Map<string, Item>();
const mediaCache = new Map<string, string>();
let downloaded = 0;
let sharpMod: typeof import("sharp").default | null | undefined;

async function getSharp() {
  if (sharpMod === undefined) {
    try {
      sharpMod = (await import("sharp")).default;
    } catch {
      sharpMod = null;
      warn("sharp לא זמין – תמונות יישמרו בגודל המקורי");
    }
  }
  return sharpMod;
}

const toUrl = (id: string, name: string) => `/media/${id}/${encodeURIComponent(name)}`;

async function mediaUrl(source: string): Promise<string> {
  const src = source.trim();
  if (!src) return "";
  if (SKIP_MEDIA || !OLD_HOST.test(src)) return src;
  const cached = mediaCache.get(src);
  if (cached !== undefined) return cached;
  const existing = await db.siteMedia.findUnique({ where: { sourceUrl: src }, select: { id: true, fileName: true } });
  if (existing) {
    const u = toUrl(existing.id, existing.fileName);
    mediaCache.set(src, u);
    return u;
  }
  let result = "";
  try {
    const res = await fetch(src, { headers: { "User-Agent": "Mozilla/5.0 (compatible; site-migration)" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = (res.headers.get("content-type") ?? "").split(";")[0];
    let bytes: Buffer = Buffer.from(await res.arrayBuffer());
    if (!bytes.length) throw new Error("הקובץ ריק גם באתר הישן");
    let mime = type;
    const base = decode(src.split("/").pop() ?? "image").replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 60) || "image";
    let ext = (src.match(/\.([a-z0-9]+)(?:\?|$)/i)?.[1] ?? "").toLowerCase();
    if (type === "image/svg+xml") {
      // Served with a sandbox CSP anyway; refuse anything scriptable
      if (/<script|\son\w+\s*=|javascript:/i.test(bytes.toString("utf8"))) throw new Error("SVG with script");
    } else if (/^image\/(jpeg|png|webp)$/.test(type)) {
      const sharp = await getSharp();
      if (sharp) {
        const img = sharp(bytes, { failOn: "none" }).rotate();
        const meta = await img.metadata();
        const resized = (meta.width ?? 0) > 2000 ? img.resize({ width: 2000, withoutEnlargement: true }) : img;
        if (type === "image/png" && meta.hasAlpha) {
          bytes = await resized.png({ compressionLevel: 9, palette: true }).toBuffer();
        } else {
          bytes = await resized.jpeg({ quality: 82, mozjpeg: true }).toBuffer();
          mime = "image/jpeg";
          ext = "jpg";
        }
      }
    } else if (!/^image\/(gif|avif)$/.test(type) && type !== "application/pdf") {
      throw new Error(`unsupported type ${type || "?"}`);
    }
    const fileName = `${base}.${ext || mime.split("/")[1]}`;
    const m = await db.siteMedia.create({ data: { fileName, mimeType: mime, size: bytes.length, data: new Uint8Array(bytes), sourceUrl: src }, select: { id: true } });
    downloaded++;
    if (downloaded % 25 === 0) log(`  ${downloaded} קבצי מדיה הורדו…`);
    result = toUrl(m.id, fileName);
  } catch (e) {
    warn(`מדיה לא הורדה: ${src} (${(e as Error).message})`);
    result = "";
  }
  mediaCache.set(src, result);
  return result;
}

// ACF image fields hold an attachment id
async function image(id: string | undefined): Promise<string> {
  if (!id || !/^\d+$/.test(id)) return id && /^https?:/.test(id) ? mediaUrl(id) : "";
  const a = attachments.get(id);
  if (!a) return "";
  const url = await mediaUrl(a.attachmentUrl);
  const alt = a.meta.get("_wp_attachment_image_alt");
  if (alt && url.startsWith("/media/")) await db.siteMedia.updateMany({ where: { id: url.split("/")[2], alt: null }, data: { alt } });
  return url;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const num = (s: string | undefined) => {
  const n = Number((s ?? "").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) && (s ?? "").trim() !== "" ? n : null;
};
const repeater = (meta: Map<string, string>, key: string) => Array.from({ length: Number(meta.get(key)) || 0 }, (_, i) => i);
const yoast = (s: string | undefined, title: string) =>
  (s ?? "")
    .replace(/%%title%%/g, title)
    .replace(/%%sitename%%/g, "ארץ - טיולים והרפתקאות")
    .replace(/%%sep%%/g, "|")
    .replace(/%%[a-z_]+%%/g, "")
    .replace(/\s+/g, " ")
    .trim();
const shade = (color: string | undefined, opacity: string | undefined, enabled: string | undefined, fallback: { color: string; opacity: number }) =>
  enabled === "0" ? { color: fallback.color, opacity: 0 } : { color: /^#[0-9a-f]{6}$/i.test(color ?? "") ? color! : fallback.color, opacity: num(opacity) ?? fallback.opacity };
const ymd = (s: string | undefined) => {
  const m = (s ?? "").match(/^(\d{4})(\d{2})(\d{2})$/);
  return m ? israelTime(+m[1], +m[2], +m[3]) : null;
};
const CURRENCY: Record<string, string> = { nis: "₪", dollar: "$", euro: "€" };

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------
async function main() {
  log(`קורא ${FILE}…`);
  const { terms, items } = parseWxr(readFileSync(FILE, "utf8"));
  for (const a of items) if (a.type === "attachment") attachments.set(a.id, a);
  const byType = (t: string) => items.filter((i) => i.type === t);
  const byId = new Map(items.map((i) => [i.id, i]));
  log(`נמצאו ${items.length} פריטים (ללא הזמנות), ${terms.length} מונחים${SKIP_MEDIA ? " · ללא הורדת מדיה" : ""}`);

  // ---- 1. Taxonomy terms ----
  const taxKeys = TAXONOMIES.map((t) => t.key as string);
  const termIds = new Map<string, string>(); // wp term id → our id
  const termByKey = new Map<string, string>(); // taxonomy:slug → our id
  const wpTerms = terms.filter((t) => taxKeys.includes(t.taxonomy));
  for (const [i, t] of wpTerms.entries()) {
    const existing = await db.siteTerm.findUnique({ where: { taxonomy_slug: { taxonomy: t.taxonomy, slug: t.slug } } });
    const data = { name: t.name, description: (await richText(t.description)) || existing?.description || null };
    const row = existing
      ? await db.siteTerm.update({ where: { id: existing.id }, data })
      : await db.siteTerm.create({ data: { ...data, taxonomy: t.taxonomy, slug: t.slug, sortOrder: 100 + i } });
    termIds.set(t.id, row.id);
    termByKey.set(`${t.taxonomy}:${t.slug}`, row.id);
  }
  log(`קטגוריות: ${wpTerms.length}`);

  // ---- 2. Testimonials ----
  const testimonialSlug = new Map<string, string>(); // wp id → slug
  for (const t of byType("testimonial")) {
    const slug = t.slug || `testimonial-${t.id}`;
    const cat = (tax: string) => t.terms.filter((x) => x.taxonomy === tax).map((x) => x.name);
    const data = {
      name: plain(t.title) || "מטייל/ת",
      // The card adds the quotation marks itself
      quote: plain(t.meta.get("title")).replace(/^["״“”\s]+|["״“”\s]+$/g, "") || null,
      tripName: plain(t.meta.get("trip_text")).replace(/^Trip Text$/, "") || cat("testimonial_trip_name")[0] || null,
      guide: cat("testimonial_tour_guide").join(", ") || null,
      tags: [...new Set([...cat("testimonial_destination"), ...cat("testimonial_trip_type")])],
      content: (await richText(t.meta.get("testimonial_post_content") || t.content)) || null,
      image: (await image(t.meta.get("_thumbnail_id"))) || null,
      published: t.status === "publish",
      sortOrder: t.menuOrder,
      createdAt: t.date,
    };
    await db.testimonial.upsert({ where: { slug }, update: data, create: { ...data, slug } });
    testimonialSlug.set(t.id, slug);
  }
  log(`המלצות: ${testimonialSlug.size}`);

  // ---- 3. Trips (WooCommerce products) ----
  const products = byType("product");
  const productSlug = new Map(products.map((p) => [p.id, p.slug]));
  const guideName = new Map(terms.filter((t) => t.taxonomy === "trip_tag").map((t) => [t.id, t.name]));
  let depCount = 0;
  for (const [index, p] of products.entries()) {
    const m = p.meta;
    const g = (k: string) => m.get(k) ?? "";
    const title = plain(p.title);

    const plan: TripContent["plan"] = [];
    for (const i of repeater(m, "add_trip_plan")) {
      const k = (f: string) => g(`add_trip_plan_${i}_${f}`);
      const sub = plain(k("trip_plan_sub_title"));
      const t = (await richText(k("trip_plan_title"))) || (sub ? `<p>${sub}</p>` : "");
      const content = (await richText(k("trip_plan_content"))) || (await richText(k("trip_plan_content_with_background")));
      const img = await image(k("trip_plan_content_image"));
      if (t || content || img) plan.push({ title: t, content, image: img });
    }
    const characteristics: TripContent["characteristics"]["items"] = [];
    for (const i of repeater(m, "degree_effort")) {
      const t = plain(g(`degree_effort_${i}_add_degree_title`));
      const c = await richText(g(`degree_effort_${i}_add_degree_content`));
      if (t || c) characteristics.push({ title: t, content: c });
    }
    // The live theme renders only trip_highlights_*; eternal_freedom_* are leftovers it ignores
    const hl = (k: string) => g(`trip_highlights_${k}`);
    const isVideo = g("trip_highlights_image_or_video") === "0";
    const relatedSlugs = phpList(m.get("related_trips")).map((id) => productSlug.get(id)).filter((s): s is string => !!s && s !== p.slug);
    const testimonialSlugs = phpList(m.get("add_testimonials")).map((id) => testimonialSlug.get(id)).filter((s): s is string => !!s);

    const content: TripContent = tripContent({
      banner: {
        image: await image(g("banner_image")),
        mobileImage: "",
        shade: shade(g("choose_a_color"), g("opacity_banner_image"), g("enable_banner_image_transparency"), { color: "#1e0200", opacity: 0.5 }),
        tagLine: await richText(g("banner_tag_line")),
        title: await richText(g("name_of_trip") || g("the_name_of_the_trip") || title),
        subTitle: await richText(g("banner_sub_title")),
        content: await richText(g("trip_tag_line") || g("banner_content")),
      },
      highlights: {
        title: await richText(hl("title")),
        content: await richText(hl("content")),
        image: await image(hl("image")),
        video: isVideo ? "" : hl("video"),
        quote: await richText(hl("quote")),
        contentWidth: num(g("eternal_freedom_content_width")) ?? 55,
        imageWidth: num(g("eternal_freedom_video__image_width")) ?? 45,
      },
      leadForm: { title: plain(g("email_subscriptions_title")), textAfter: await richText(g("email_subscriptions_text_after_form")) },
      tabs: {
        plan: plain(g("the_trip_plan")) || "התכנית המלאה",
        dates: plain(g("departure_dates_and_prices")) || "תאריכי יציאה ומחירים",
        characteristics: plain(g("general_terms")) || "אופי הטיול",
        recommendations: plain(g("recommendations")) || "המלצות",
        register: plain(g("register")) || "הרשמה",
      },
      plan,
      planBottom: { yellow: await richText(g("trip_plan_bottom_text_block")), white: await richText(g("trip_plan_bottom_text_block_2")) },
      cta: { content: await richText(g("amazing_trip")), button: plain(g("amazing_trip_button")) || "לשריון מקום לחצו כאן" },
      characteristics: {
        image: await image(g("characteristics_background_image")),
        shade: shade(g("characteristics_content_background_color"), g("characteristic_banner_image_opacity"), g("enable_characteristic_banner_image_opacity"), { color: "#ffffff", opacity: 0.9 }),
        items: characteristics,
      },
      includes: {
        leftTitle: plain(g("trip_includes_left_content_title")),
        left: await richText(g("trip_includes_left_content")),
        rightTitle: plain(g("trip_includes_right_content_title")),
        right: await richText(g("trip_includes_right_content")),
      },
      belowDates: await richText(g("content_below_trip_date_table")),
      cancellationPolicy: await richText(g("cancellation_policy")),
      related: { title: plain(g("related_trips_title")) || "טיולים נוספים שיכולים לעניין אותך", slugs: relatedSlugs },
      testimonials: { title: plain(g("testimonial_title")) || "מטיילים מספרים", slugs: testimonialSlugs },
    });

    const tripTerms = p.terms.map((t) => termByKey.get(`${t.taxonomy}:${t.slug}`)).filter((x): x is string => !!x);
    const dayTerm = p.terms.find((t) => t.taxonomy === "trip_day");
    const site = {
      slug: p.slug,
      published: p.status === "publish",
      siteOrder: p.menuOrder || index,
      cardTitle: (await richText(g("name_of_trip") || title)) || null,
      cardText: (await richText(p.excerpt)) || null,
      cardImage: (await image(g("listing_image"))) || null,
      days: num(g("several_days")) ?? num(dayTerm?.name) ?? null,
      content: content as unknown as Prisma.InputJsonValue,
      seoTitle: yoast(g("_yoast_wpseo_title"), title) || null,
      seoDescription: yoast(g("_yoast_wpseo_metadesc"), title) || null,
      ogImage: (await mediaUrl(g("_yoast_wpseo_opengraph-image"))) || null,
      terms: { set: [...new Set(tripTerms)].map((id) => ({ id })) },
    };

    // Same matching rule as the WooCommerce webhook (product name = CRM trip name)
    let trip = (await db.trip.findUnique({ where: { slug: p.slug } })) ?? (await db.trip.findFirst({ where: { OR: [{ internalName: title }, { publicName: title }] } }));
    if (trip) trip = await db.trip.update({ where: { id: trip.id }, data: site });
    else
      trip = await db.trip.create({
        data: {
          ...site,
          terms: { connect: site.terms.set },
          internalName: title,
          publicName: plain(g("name_of_trip")).replace(/^"|"$/g, "") || title,
          destination: DESTINATIONS.find((d) => title.includes(d.label))?.key ?? "ISRAEL",
          tripType: "TREKKING",
          effortLevel: "03",
          active: p.status === "publish",
        },
      });

    // Departures (ACF "dates_list")
    const currency = CURRENCY[g("trip_in_currency_symbol")] ?? "₪";
    for (const i of repeater(m, "dates_list")) {
      const k = (f: string) => g(`dates_list_${i}_${f}`);
      const start = ymd(k("departure_date"));
      if (!start) continue; // rows without a date are leftovers in WordPress
      const status = [k("custom_status"), k("status"), k("trip_status")].map(plain).find((s) => s && s !== "null") ?? null;
      const single = num(k("single_person_price"));
      const externalId = `woo-${p.id}-${israelDateKey(start)}`;
      const siteFields = {
        showOnSite: true,
        guideName: guideName.get(k("tour_guide")) ?? (plain(k("trip_instruction")) || null),
        singleSupplement: single && single > 1 ? single : null,
        currency,
        siteStatus: status,
      };
      await db.departure.upsert({
        where: { externalId },
        update: { ...siteFields, endDate: ymd(k("return_date")) ?? undefined },
        create: {
          ...siteFields,
          externalId,
          tripId: trip.id,
          startDate: start,
          endDate: ymd(k("return_date")),
          price: num(k("registration_fee")) ?? num(k("price_per_person")) ?? 0,
          capacity: num(k("stock")) ?? 20,
          status: status === "הטיול מלא" ? "SOLD_OUT" : "OPEN",
        },
      });
      depCount++;
    }

    // Testimonials listed on a trip belong to it (first trip wins)
    if (testimonialSlugs.length) await db.testimonial.updateMany({ where: { slug: { in: testimonialSlugs }, tripId: null }, data: { tripId: trip.id } });
  }
  log(`טיולים: ${products.length} · תאריכי יציאה: ${depCount}`);

  // ---- 4. Pages ----
  const settingsRow = await db.setting.findUnique({ where: { key: "site" } });
  const settings = siteSettings(settingsRow?.value);
  const upsertPage = async (kind: string, slug: string, data: Omit<Prisma.SitePageUncheckedCreateInput, "kind" | "slug">) =>
    db.sitePage.upsert({ where: { kind_slug: { kind, slug } }, update: data, create: { ...data, kind, slug } });
  const seo = (i: Item) => ({
    seoTitle: yoast(i.meta.get("_yoast_wpseo_title"), plain(i.title)) || null,
    seoDescription: yoast(i.meta.get("_yoast_wpseo_metadesc"), plain(i.title)) || null,
  });
  let pages = 0;

  for (const pg of byType("page")) {
    const m = pg.meta;
    const tpl = m.get("_wp_page_template") ?? "";
    const title = plain(pg.title);
    const published = pg.status === "publish";
    if (tpl.includes("home-page")) {
      const prev = await db.sitePage.findFirst({ where: { template: "HOME" } });
      const data = homeData({
        ...(prev?.data as object),
        bannerImage: (await image(m.get("banner_image"))) || homeData(prev?.data).bannerImage,
        bannerLogo: (await image(m.get("banner_logo"))) || homeData(prev?.data).bannerLogo,
        bannerTitle: plain(m.get("banner_text")) || homeData(prev?.data).bannerTitle,
        specialTitle: plain(m.get("trips_section_title")) || homeData(prev?.data).specialTitle,
        featuredSlugs: phpList(m.get("trips")).map((id) => productSlug.get(id)).filter(Boolean),
        testimonialsTitle: plain(m.get("testimonials_title")) || homeData(prev?.data).testimonialsTitle,
        testimonialsBackground: (await image(m.get("testimonials_background_image"))) || homeData(prev?.data).testimonialsBackground,
      });
      const fields = { title: prev?.title ?? "דף הבית", template: "HOME", published: true, data: data as unknown as Prisma.InputJsonValue, ...seo(pg) };
      if (prev) await db.sitePage.update({ where: { id: prev.id }, data: fields });
      else await upsertPage("PAGE", "home", fields);
      const legend = await richText(m.get("trip_type_popup_content"));
      if (legend) settings.effortLegend = legend;
      // Home slider ("מטיילים מספרים") has its own short quotes
      const homeSlugs: string[] = [];
      for (const i of repeater(m, "testimonials")) {
        const quote = plain(m.get(`testimonials_${i}_testimonial_text`)).replace(/^["״“”\s]+|["״“”\s]+$/g, "");
        if (!quote) continue;
        const slug = `home-${i + 1}`;
        homeSlugs.push(slug);
        const d = { name: plain(m.get(`testimonials_${i}_testimonialer_name`)) || "מטייל/ת", quote, showOnHome: true, published: true, sortOrder: i };
        await db.testimonial.upsert({ where: { slug }, update: d, create: { ...d, slug } });
      }
      if (homeSlugs.length) await db.testimonial.updateMany({ where: { showOnHome: true, slug: { notIn: homeSlugs } }, data: { showOnHome: false } });
      pages++;
      continue;
    }
    const template = tpl.includes("travel-schedule")
      ? "SCHEDULE"
      : tpl.includes("testimonials")
        ? "TESTIMONIALS"
        : tpl.includes("article-list")
          ? "ARTICLES"
          : tpl.includes("thank-you")
            ? "THANKYOU"
            : "DEFAULT";
    if (pg.slug === "checkout") continue; // checkout comes in a later phase
    const kind = template === "THANKYOU" ? "THANKYOU" : "PAGE";
    let body = await richText(pg.content);
    if (template === "THANKYOU") {
      const share = phpLink(m.get("share_link"));
      body = await richText(
        [
          m.get("thank_you_heading") && `<h2>${m.get("thank_you_heading")}</h2>`,
          m.get("thank_you_tagline") && `<h4>${m.get("thank_you_tagline")}</h4>`,
          m.get("discount_detail"),
          share?.url && share.url !== "#" ? `<p>${m.get("share_link_heading") ?? ""} <a href="${share.url}">${share.title || share.url}</a></p>` : "",
        ]
          .filter(Boolean)
          .join("\n\n"),
      );
    }
    const existing = await db.sitePage.findUnique({ where: { kind_slug: { kind, slug: pg.slug } } });
    await upsertPage(kind, pg.slug, {
      title,
      template,
      body: body || existing?.body || null,
      image: (await image(m.get("thank_you_page_bg") || m.get("_thumbnail_id"))) || existing?.image || null,
      data: { bannerImage: (await image(m.get("banner_image"))) || "/site/images/travel-calender-bg.jpg", tripSlug: "" },
      published,
      publishedAt: pg.date,
      ...seo(pg),
    });
    pages++;
  }

  // "thankyou_page" post type: terms, registration-info pages (flexible content "page_content")
  for (const pg of byType("thankyou_page")) {
    const m = pg.meta;
    const parts: string[] = [];
    for (const i of repeater(m, "page_content")) {
      const k = (f: string) => m.get(`page_content_${i}_${f}`) ?? "";
      if (k("text_content")) parts.push(k("text_content"));
      for (const n of ["image_1", "image_2"]) {
        const src = await image(k(n));
        if (src) parts.push(`<p><img src="${src}" alt="" /></p>`);
      }
      const btn = phpLink(k("button"));
      const href = k("button_content_button_link") || btn?.url;
      const label = k("button_content_button_text") || btn?.title;
      if (href && href !== "#" && label) parts.push(`<p><a href="${await mediaOrLink(href)}" target="_blank">${label}</a></p>`);
    }
    await upsertPage("PAGE", pg.slug, {
      title: plain(pg.title),
      template: "DEFAULT",
      body: (await richText(parts.join("\n\n"))) || null,
      image: (await image(m.get("page_banner"))) || null,
      published: pg.status === "publish",
      publishedAt: pg.date,
      ...seo(pg),
    });
    pages++;
  }

  // ---- 5. Posts (articles) ----
  let posts = 0;
  for (const p of byType("post")) {
    if (!p.slug) continue;
    const m = p.meta;
    const parts = [p.content];
    for (const k of [...m.keys()].filter((k) => /^content_before_\d+_images_box$/.test(k)).sort()) parts.push(m.get(k)!);
    for (const n of ["image_1", "image_2", "image_3"]) {
      const src = await image(m.get(n));
      if (src) parts.push(`<p><img src="${src}" alt="" /></p>`);
    }
    if (m.get("right_side_text")) parts.push(m.get("right_side_text")!);
    for (const k of [...m.keys()].filter((k) => /^content_after_\d+_images_box$/.test(k)).sort()) parts.push(m.get(k)!);
    for (const i of repeater(m, "gallery_after_main_content")) {
      const src = await image(m.get(`gallery_after_main_content_${i}_image`));
      if (src) parts.push(`<p><img src="${src}" alt="" /></p>`);
    }
    if (m.get("content_after_gallery")) parts.push(m.get("content_after_gallery")!);
    // Test copies ("…-test-2") were published on the old site by mistake – import them as drafts
    const isTest = /test/i.test(p.slug);
    await upsertPage("POST", p.slug, {
      title: plain(p.title),
      template: "DEFAULT",
      excerpt: plain(p.excerpt) || null,
      body: (await richText(parts.filter(Boolean).join("\n\n"))) || null,
      image: (await image(m.get("_thumbnail_id") || m.get("big_image"))) || null,
      published: p.status === "publish" && !isTest,
      publishedAt: p.date,
      ...seo(p),
    });
    posts++;
  }

  // ---- 6. Landing pages (a trip page under /landing-page/{slug}/) ----
  let landings = 0;
  for (const l of byType("landing_page")) {
    const productId = phpList(l.meta.get("select_product"))[0];
    const tripSlug = productId ? productSlug.get(productId) : undefined;
    if (!tripSlug || !l.slug || l.slug.startsWith("auto-draft")) {
      warn(`דף נחיתה דולג (הטיול לא נמצא בייצוא): ${l.slug || l.id} → מוצר ${productId ?? "?"}`);
      continue;
    }
    await upsertPage("LANDING", l.slug, {
      title: plain(l.title),
      template: "DEFAULT",
      data: { bannerImage: "", tripSlug },
      published: l.status === "publish",
      publishedAt: l.date,
      ...seo(l),
    });
    landings++;
  }

  // ---- 7. Redirects for URLs that no longer exist ----
  let redirects = 0;
  for (const t of byType("testimonial")) {
    const from = decode(new URL(t.link).pathname);
    if (from.startsWith("/testimonial/")) {
      await db.siteRedirect.upsert({ where: { from }, update: { to: "/ממליצים-עלינו/" }, create: { from, to: "/ממליצים-עלינו/" } });
      redirects++;
    }
  }
  await db.siteRedirect.upsert({ where: { from: "/checkout/" }, update: {}, create: { from: "/checkout/", to: "/" } });

  const settingsValue = settings as unknown as Prisma.InputJsonValue;
  await db.setting.upsert({ where: { key: "site" }, update: { value: settingsValue }, create: { key: "site", value: settingsValue } });

  // ---- 8. Remove the "[דוגמה]" placeholder content ----
  if (!KEEP_DEMO) {
    const demo = await db.trip.findMany({ where: { slug: { startsWith: "demo-" } }, select: { id: true, _count: { select: { departures: { where: { orders: { some: {} } } } } } } });
    for (const d of demo) {
      if (d._count.departures) await db.trip.update({ where: { id: d.id }, data: { slug: null, published: false } });
      else await db.trip.delete({ where: { id: d.id } });
    }
    const t = await db.testimonial.deleteMany({ where: { slug: { startsWith: "demo-testimonial-" } } });
    const a = await db.sitePage.deleteMany({ where: { kind: "POST", slug: { startsWith: "demo-article-" } } });
    // Terms only the placeholder content used
    const orphan = await db.siteTerm.deleteMany({ where: { id: { notIn: [...termIds.values()] }, trips: { none: {} } } });
    log(`הוסר תוכן דוגמה: ${demo.length} טיולים, ${t.count} המלצות, ${a.count} כתבות, ${orphan.count} קטגוריות`);
  }

  log(`עמודים: ${pages} · כתבות: ${posts} · דפי נחיתה: ${landings} · הפניות: ${redirects} · מדיה שהורדה: ${downloaded}`);
  if (warnings.length) log(`${warnings.length} אזהרות (למעלה)`);
}

// Links to uploaded files (PDF forms etc.) are copied too; other links stay as they are
async function mediaOrLink(href: string) {
  if (/\/wp-content\/uploads\//.test(href)) return (await mediaUrl(href)) || href;
  return href.replace(OLD_HOST, "") || "/";
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
