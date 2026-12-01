import { webhookHandler, s } from "@/lib/webhooks";
import { receiveInbound } from "@/lib/services/inbound";

/**
 * Inbound message: WhatsApp (unofficial/official), SMS, email, or a voicemail-center message.
 * Body: { channel: "WHATSAPP"|"SMS"|"EMAIL"|"VOICEMAIL", from, name?, subject?, body }
 * Unknown senders become new leads. "הסר" / STOP removes mailing consent for that channel.
 * (The official WhatsApp Cloud API posts to /api/webhooks/whatsapp instead.)
 */
export const POST = webhookHandler("message", async (body) => {
  const from = s(body.from);
  if (!from) throw new Error("from is required");
  const res = await receiveInbound({ channel: s(body.channel) ?? "WHATSAPP", from, name: s(body.name), subject: s(body.subject), body: s(body.body) ?? "" });
  return res ?? {};
});
