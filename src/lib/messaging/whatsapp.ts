// The active WhatsApp provider. YCloud is the provider; the Meta Cloud API client stays only as a
// rollback path during the switchover (used when YCloud is not configured) and is removed once
// YCloud is verified end-to-end.
import { ycloud, ycloudEnabled, listTemplates as ycloudTemplates } from "./ycloud";
import { whatsappCloud, whatsappCloudEnabled, listTemplates as metaTemplates } from "./whatsapp-cloud";
import type { MessagingProvider } from "./provider";
import type { TemplateList } from "./whatsapp-common";

export { SERVICE_WINDOW_MS, renderWaTemplate, type WaTemplate } from "./whatsapp-common";

export function whatsappProvider(): MessagingProvider | null {
  if (ycloudEnabled()) return ycloud;
  if (whatsappCloudEnabled()) return whatsappCloud;
  return null;
}

export const whatsappEnabled = () => whatsappProvider() !== null;

export function whatsappProviderLabel() {
  const p = whatsappProvider();
  return p?.name === "ycloud" ? "YCloud" : p?.name === "whatsapp-cloud" ? "WhatsApp Cloud API (Meta)" : null;
}

export function listTemplates(): Promise<TemplateList> {
  const p = whatsappProvider();
  if (p?.name === "ycloud") return ycloudTemplates();
  if (p?.name === "whatsapp-cloud") return metaTemplates();
  return Promise.resolve({ ok: false, error: "ווצאפ לא מחובר" });
}
