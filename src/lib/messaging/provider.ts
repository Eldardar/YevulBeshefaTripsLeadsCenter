// Messaging provider adapter. The CRM never talks to a vendor directly; it calls `getProvider(channel)`.
// "sandbox" records the send in the timeline without delivering anything.
// WhatsApp goes through the official Cloud API whenever WHATSAPP_PHONE_NUMBER_ID + WHATSAPP_ACCESS_TOKEN
// are set (see whatsapp-cloud.ts). Other channels use MESSAGING_PROVIDER (sandbox until an adapter is added).
import { whatsappCloud, whatsappCloudEnabled } from "./whatsapp-cloud";

export type SendRequest = {
  channel: "WHATSAPP" | "SMS" | "EMAIL" | string;
  to: string; // phone key (972…) or email address
  subject?: string | null;
  body: string;
  mediaUrl?: string | null;
  // WhatsApp approved template (required outside the 24h customer-service window)
  template?: { name: string; language: string; params: string[] } | null;
};

export type SendResult = { ok: true; providerId?: string } | { ok: false; error: string };

export interface MessagingProvider {
  name: string;
  send(req: SendRequest): Promise<SendResult>;
}

const sandbox: MessagingProvider = {
  name: "sandbox",
  async send() {
    return { ok: true, providerId: `sandbox-${Date.now()}` };
  },
};

export function getProvider(channel?: string): MessagingProvider {
  if (channel === "WHATSAPP" && whatsappCloudEnabled()) return whatsappCloud;
  switch (process.env.MESSAGING_PROVIDER ?? "sandbox") {
    default:
      return sandbox;
  }
}
