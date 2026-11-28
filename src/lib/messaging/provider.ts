// Messaging provider adapter. The CRM never talks to a vendor directly; it calls `getProvider()`.
// "sandbox" records the send in the timeline without delivering anything. To go live, add an
// adapter (e.g. Green API / 360dialog for WhatsApp, an SMS gateway, SMTP/Resend for email) and
// select it with MESSAGING_PROVIDER.

export type SendRequest = {
  channel: "WHATSAPP" | "SMS" | "EMAIL" | string;
  to: string; // phone key (972…) or email address
  subject?: string | null;
  body: string;
  mediaUrl?: string | null;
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

export function getProvider(): MessagingProvider {
  switch (process.env.MESSAGING_PROVIDER ?? "sandbox") {
    default:
      return sandbox;
  }
}
