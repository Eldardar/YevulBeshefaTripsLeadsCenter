import { TabLinks } from "./ui";
import { SITE_URL } from "@/lib/site/data";

const TABS = [
  { key: "trips", label: "טיולים", href: "/website" },
  { key: "pages", label: "עמודים וכתבות", href: "/website/pages" },
  { key: "testimonials", label: "המלצות", href: "/website/testimonials" },
  { key: "terms", label: "קטגוריות", href: "/website/terms" },
  { key: "media", label: "מדיה", href: "/website/media" },
  { key: "redirects", label: "הפניות", href: "/website/redirects" },
  { key: "settings", label: "הגדרות אתר", href: "/website/settings" },
];

export function WebsiteNav({ active }: { active: string }) {
  return (
    <div className="mb-5 flex items-end gap-3">
      <div className="min-w-0 flex-1">
        <TabLinks tabs={TABS} active={active} />
      </div>
      <a href={`${SITE_URL}/`} target="_blank" rel="noreferrer" className="btn-ghost btn-sm mb-1 shrink-0">
        פתיחת האתר ↗
      </a>
    </div>
  );
}
