import { requireAdmin } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { WebsiteNav } from "@/components/website-nav";
import { SettingsEditor } from "@/components/website-editors";
import { saveSiteSettings } from "@/app/actions/website";
import { getSiteSettings } from "@/lib/site/data";

export const metadata = { title: "הגדרות אתר" };

export default async function SiteSettingsAdmin() {
  await requireAdmin();
  const s = await getSiteSettings();
  return (
    <div>
      <PageHeader title="הגדרות אתר" subtitle="לוגו, תפריטים, פוטר, טפסים, פופאפ וקודי מעקב" />
      <WebsiteNav active="settings" />
      <SettingsEditor action={saveSiteSettings} initial={s as unknown as Record<string, unknown>} />
    </div>
  );
}
