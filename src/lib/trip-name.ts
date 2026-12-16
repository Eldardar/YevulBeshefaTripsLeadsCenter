// The website names a trip "<destination> - <trip>" ("סיני - מזרח סיני צפוני בינוני") where the CRM has only the
// trip ("מזרח סיני צפוני בינוני"): match them, so a lead or an order isn't left without its trip.
import { DESTINATIONS } from "./constants";

type Named = { internalName: string; publicName: string | null };

const clean = (v: string) => v.toLowerCase().replace(/['"`׳״]/g, "").replace(/[\s\-–—]+/g, " ").trim();

// The site also uses destinations the CRM's list doesn't have
const PREFIXES = new Set([...DESTINATIONS.map((d) => d.label), "ישראל", "יוון", "אתיופיה", "ירדן"].map(clean));

// Without the leading destination, only when a dash separates it from the rest
function bare(v: string): string {
  const m = v.trim().match(/^(.+?)\s*[-–—]\s+(.+)$/);
  return m && PREFIXES.has(clean(m[1])) ? clean(m[2]) : clean(v);
}

// The exact name wins; otherwise the one trip that fits. Two that fit → none (better unlinked than wrong)
export function matchTrip<T extends Named>(name: string, trips: T[]): T | null {
  const names = (t: T) => [t.internalName, t.publicName].filter((x): x is string => !!x?.trim());
  const wanted = name.trim();
  if (!wanted) return null;
  const exact = trips.find((t) => names(t).some((n) => n.trim() === wanted));
  if (exact) return exact;
  for (const key of [clean, bare]) {
    const fits = trips.filter((t) => names(t).some((n) => key(n) === key(wanted)));
    if (fits.length) return fits.length === 1 ? fits[0] : null;
  }
  return null;
}
