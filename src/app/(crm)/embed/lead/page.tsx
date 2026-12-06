import type { Metadata } from "next";
import { EmbedLeadForm } from "@/components/embed-lead-form";

export const metadata: Metadata = { title: "השארת פרטים", robots: { index: false } };

/**
 * Public lead form for embedding in the website (replaces the Smoove iframe):
 *   <iframe src="https://<crm>/embed/lead?trip=<trip name>" width="900" height="244" style="max-width:100%;border:0"></iframe>
 * Params: trip (CRM trip name), page (free text for the source detail), email=1 (show email field),
 *         accent / text (hex colors without #, defaults match the site's yellow button and white text).
 * Allowed parent sites: EMBED_ALLOWED_ORIGINS (see next.config.ts).
 */
type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || null;
const color = (v: string | null, d: string) => (v && /^[0-9a-f]{3,8}$/i.test(v) ? `#${v}` : d);

export default async function EmbedLeadPage({ searchParams }: { searchParams: Promise<Search> }) {
  const q = await searchParams;
  return (
    <main className="p-1">
      <style>{`html,body{background:transparent!important;min-height:0!important}`}</style>
      <EmbedLeadForm
        trip={one(q.trip)}
        page={one(q.page)}
        showEmail={one(q.email) === "1"}
        accent={color(one(q.accent), "#fac500")}
        text={color(one(q.text), "#ffffff")}
      />
    </main>
  );
}
