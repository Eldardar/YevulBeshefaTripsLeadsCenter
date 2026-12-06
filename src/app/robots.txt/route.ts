import { SITE_URL } from "@/lib/site/data";

// SITE_URL comes from the runtime environment, not the build
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(`User-agent: *\nDisallow: /?s=\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`, { headers: { "Content-Type": "text/plain" } });
}
