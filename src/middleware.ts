import { NextResponse, type NextRequest } from "next/server";

// /upload/<token> is the customers' personal upload link; the token is the access check.
// The Claude connector (/api/mcp) and its OAuth endpoints check access themselves
const PUBLIC = ["/login", "/embed", "/upload/", "/api/webhooks", "/api/cron", "/api/health", "/api/mcp", "/api/oauth/", "/oauth/authorize", "/.well-known/oauth-"];

// The CRM must never show up in search results
export function middleware(req: NextRequest) {
  const res = route(req);
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

function route(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/robots.txt") return new NextResponse("User-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain" } });
  // Same behaviour as Next's default trailing-slash redirect (disabled in next.config.ts), except for /api: webhook senders may not follow redirects
  if (pathname.length > 1 && pathname.endsWith("/") && !pathname.startsWith("/api/")) {
    const { origin, search } = req.nextUrl;
    return new NextResponse(null, { status: 308, headers: { Location: `${origin}${pathname.replace(/\/+$/, "")}${search}` } });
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

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
