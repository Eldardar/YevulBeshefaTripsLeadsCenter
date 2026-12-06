import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/embed", "/api/webhooks", "/api/cron", "/api/health", "/media/"];

// One deployment, two front doors:
//   earth-tours.co.il (+ www)  → the public website
//   crm.earth-tours.co.il      → the CRM (and any other host, e.g. the Railway *.up.railway.app domain
//                                 used by the health check)
// Locally: http://site.localhost:3000 is the website, http://localhost:3000 / http://crm.localhost:3000 the CRM.
const SITE_HOSTS = (process.env.SITE_HOSTS ?? "earth-tours.co.il,www.earth-tours.co.il,site.localhost")
  .split(",")
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);

const hostOf = (req: NextRequest) => (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(":")[0].toLowerCase();

function isSiteHost(req: NextRequest) {
  return SITE_HOSTS.includes(hostOf(req));
}

// Canonical website origin (www.earth-tours.co.il → earth-tours.co.il, like the WordPress site)
const SITE_ORIGIN = (() => {
  try {
    return process.env.SITE_URL ? new URL(process.env.SITE_URL) : null;
  } catch {
    return null;
  }
})();

// Public files the site serves from /public or app routes as-is
const SITE_PASSTHROUGH = /^\/(site\/(css|fonts|images|js)\/|media\/|_next\/|favicon\.ico|robots\.txt|sitemap\.xml|api\/site\/)/;

function site(req: NextRequest) {
  const url = req.nextUrl.clone();
  const { pathname } = url;
  const host = hostOf(req);
  if (SITE_ORIGIN && host.startsWith("www.") && host.slice(4) === SITE_ORIGIN.hostname) {
    return new NextResponse(null, { status: 301, headers: { Location: `${SITE_ORIGIN.origin}${pathname}${url.search}` } });
  }
  if (SITE_PASSTHROUGH.test(pathname)) return NextResponse.next();
  // The CRM is never reachable on the website host
  if (pathname.startsWith("/api/") || pathname.startsWith("/site")) return new NextResponse("Not found", { status: 404 });
  // WordPress URLs end with "/": keep that canonical form
  const last = pathname.split("/").pop() ?? "";
  if (pathname !== "/" && !pathname.endsWith("/") && !last.includes(".")) {
    // Location is built by hand: NextURL drops a trailing slash when it serializes
    return new NextResponse(null, { status: 301, headers: { Location: `${url.origin}${pathname}/${url.search}` } });
  }
  url.pathname = "/site" + (pathname === "/" ? "" : pathname.replace(/\/$/, ""));
  // The site layout reads the public path to set WordPress-style <body> classes
  const headers = new Headers(req.headers);
  headers.set("x-site-path", pathname);
  headers.set("x-site-search", req.nextUrl.searchParams.has("s") ? "1" : "");
  return NextResponse.rewrite(url, { request: { headers } });
}

// The CRM must never show up in search results
function crm(req: NextRequest) {
  const res = crmRoute(req);
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

function crmRoute(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/robots.txt") return new NextResponse("User-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain" } });
  if (pathname === "/sitemap.xml") return new NextResponse("Not found", { status: 404 });
  // Same behaviour as Next's default trailing-slash redirect (disabled globally for the website)
  if (pathname.length > 1 && pathname.endsWith("/") && !pathname.startsWith("/api/")) {
    const { origin, search } = req.nextUrl;
    return new NextResponse(null, { status: 308, headers: { Location: `${origin}${pathname.replace(/\/+$/, "")}${search}` } });
  }
  // /site/* is the website's internal path; only the website host may render it
  if (pathname === "/site" || pathname.startsWith("/site/")) {
    if (pathname.startsWith("/site/css/") || pathname.startsWith("/site/fonts/") || pathname.startsWith("/site/images/")) return NextResponse.next();
    return new NextResponse("Not found", { status: 404 });
  }
  if (PUBLIC.some((p) => pathname.startsWith(p))) return NextResponse.next();
  if (!req.cookies.get("tb_session")) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export function middleware(req: NextRequest) {
  return isSiteHost(req) ? site(req) : crm(req);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
