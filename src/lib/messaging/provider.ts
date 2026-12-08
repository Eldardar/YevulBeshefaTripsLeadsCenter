// Messaging provider adapter. The CRM never talks to a vendor directly; it calls `getProvider(channel)`.
// "sandbox" records the send in the timeline without delivering anything.
// WhatsApp goes through YCloud whenever YCLOUD_API_KEY + YCLOUD_WHATSAPP_FROM are set (see ycloud.ts / whatsapp.ts).
// Other channels use MESSAGING_PROVIDER (sandbox until an adapter is added).
import { whatsappProvider } from "./whatsapp";

export type SendRequest = {
  channel: "WHATSAPP" | "SMS" | "EMAIL" | string;
  to: string; // phone key (972…) or email address
  subject?: string | null;
  body: string;
  mediaUrl?: string | null;
  // WhatsApp approved template (required outside the 24h customer-service window)
  template?: { name: string; language: string; params: string[] } | null;
  // Our own reference for the message (OutboundMessage id), echoed back by providers that support it
  ref?: string | null;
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
  if (channel === "WHATSAPP") {
    const wa = whatsappProvider();
    if (wa) return wa;
  }
  switch (process.env.MESSAGING_PROVIDER ?? "sandbox") {
    default:
      return sandbox;
  }
}
