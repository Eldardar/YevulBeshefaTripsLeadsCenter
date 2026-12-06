import { SITE_URL } from "@/lib/site/data";

export function GET() {
  return new Response(`User-agent: *\nDisallow: /?s=\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`, { headers: { "Content-Type": "text/plain" } });
}
