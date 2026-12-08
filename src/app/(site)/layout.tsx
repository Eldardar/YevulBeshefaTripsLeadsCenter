import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { getSiteSettings, getTerms, SITE_URL } from "@/lib/site/data";
import { isTaxonomy } from "@/lib/site/types";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { Html } from "@/components/site/html";
import { ModalClose } from "@/components/site/interactive";

// Public website (earth-tours.co.il). Its own root layout: the theme CSS of the old WordPress site,
// none of the CRM's Tailwind styles.
const CSS = ["swiper-bundle.min", "font-face", "owl", "screen", "custom", "responsive", "overrides"];

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSiteSettings();
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: s.siteName, template: `%s - ${s.siteName}` },
    icons: { icon: "/site/images/favicon.ico" },
    openGraph: { siteName: s.siteName, locale: "he_IL", type: "website" },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#000" };

async function bodyClass() {
  const h = await headers();
  const path = decodeURIComponentSafe(h.get("x-site-path") ?? "/");
  const search = h.get("x-site-search") === "1";
  const seg = path.split("/").filter(Boolean);
  if (path === "/" && search) return "rtl archive search search-results woocommerce woocommerce-page";
  if (path === "/") return "rtl home page page-template-home-page";
  if (seg[0] === "trip") return "rtl single single-product woocommerce woocommerce-page";
  if (seg[0] === "checkout") return "rtl page woocommerce-checkout woocommerce-page";
  if (seg[0] && isTaxonomy(seg[0])) return `rtl archive tax-${seg[0]} woocommerce woocommerce-page`;
  return "rtl single single-page";
}

function decodeURIComponentSafe(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [s, cls, time, type, effort, dest] = await Promise.all([
    getSiteSettings(),
    bodyClass(),
    getTerms("trip_time"),
    getTerms("trip_type"),
    getTerms("trip_degree_effort"),
    getTerms("trip_destination"),
  ]);
  const lite = (ts: { slug: string; name: string }[]) => ts.map((t) => ({ slug: t.slug, name: t.name }));
  return (
    <html lang="he-IL" dir="rtl" className="no-js">
      <head>
        {CSS.map((c) => (
          // eslint-disable-next-line @next/next/no-css-tags
          <link key={c} rel="stylesheet" href={`/site/css/${c}.css`} />
        ))}
        <Tracking pixel={s.analytics.facebookPixelId} gtag={s.analytics.googleTagId} />
      </head>
      <body className={cls}>
        <SiteHeader
          logo={s.logo}
          phone={s.phone}
          phoneHeading={s.phoneHeading}
          social={s.headerSocial}
          menu={s.headerMenu}
          searchCols={[
            { title: s.search.col1[0], sub: s.search.col1[1], name: "trip_time", terms: lite(time) },
            { title: s.search.col2[0], sub: s.search.col2[1], name: "trip_type", terms: lite(type), twoCol: true },
            { title: s.search.col3[0], sub: s.search.col3[1], name: "trip_degree_effort", terms: lite(effort) },
            { title: s.search.col4[0], sub: s.search.col4[1], name: "trip_destination", terms: lite(dest) },
          ]}
          selected={{}}
          popup={s.popup}
          consentText={s.consentText}
        />
        <main id="page_content">{children}</main>
        <SiteFooter s={s} />
        <div className="custom-modal" id="legend-effort">
          <div className="custom-modal-content">
            <ModalClose />
            <Html html={s.effortLegend} />
          </div>
        </div>
      </body>
    </html>
  );
}

// Facebook Pixel / Google tag from site settings. Only validated IDs are interpolated – no admin-supplied script.
function Tracking({ pixel, gtag }: { pixel: string; gtag: string }) {
  const fb = /^\d{5,20}$/.test(pixel) ? pixel : "";
  const g = /^(G|GT|AW|GTM)-[A-Z0-9]{4,15}$/.test(gtag) ? gtag : "";
  return (
    <>
      {fb && (
        <script
          dangerouslySetInnerHTML={{
            __html: `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${fb}');fbq('track','PageView');`,
          }}
        />
      )}
      {g && g.startsWith("GTM-") && (
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${g}');`,
          }}
        />
      )}
      {g && !g.startsWith("GTM-") && (
        <>
          <script async src={`https://www.googletagmanager.com/gtag/js?id=${g}`} />
          <script dangerouslySetInnerHTML={{ __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${g}');` }} />
        </>
      )}
    </>
  );
}
