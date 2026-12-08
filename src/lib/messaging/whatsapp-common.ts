// Provider-neutral WhatsApp helpers. YCloud and Meta's Cloud API use the same message,
// template and error shapes (YCloud is a Meta Business Solution Provider), so both share these.

// Customer-service window: free-form messages are allowed only within 24h of the customer's last message.
export const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

const ERROR_HE: Record<number, string> = {
  131047: "עברו יותר מ-24 שעות מההודעה האחרונה של הלקוח – יש לשלוח תבנית מאושרת",
  131026: "לא ניתן למסור – המספר אינו בווצאפ או שהלקוח לא אישר את תנאי השימוש",
  131051: "סוג הודעה לא נתמך",
  131053: "שגיאה בהעלאת המדיה",
  132000: "מספר הפרמטרים לא תואם לתבנית",
  132001: "התבנית לא קיימת או לא אושרה בשפה זו",
  130472: "הלקוח השתתף בניסוי של Meta – ההודעה לא נמסרה",
  131049: "Meta לא מסרה את ההודעה כדי לשמור על איכות (הגבלת הודעות שיווקיות)",
  190: "טוקן הגישה של ווצאפ פג תוקף או לא תקין",
};

export type WaApiError = { code?: number | string; message?: string; title?: string; error_data?: { details?: string } };

export function describeError(e: WaApiError | undefined): string {
  if (!e) return "שגיאה לא ידועה מ-WhatsApp";
  const code = e.code != null && e.code !== "" ? Number(e.code) : undefined;
  const he = code != null && !Number.isNaN(code) ? ERROR_HE[code] : undefined;
  const raw = e.error_data?.details ?? e.message ?? e.title ?? "";
  return he ? `${he} (${e.code})` : `WhatsApp: ${raw || "שגיאה"}${e.code != null && e.code !== "" ? ` (${e.code})` : ""}`;
}

export function mediaType(url: string): "image" | "video" | "audio" | "document" {
  const ext = url.split("?")[0].split(".").pop()?.toLowerCase() ?? "";
  if (["jpg", "jpeg", "png", "webp"].includes(ext)) return "image";
  if (["mp4", "3gp"].includes(ext)) return "video";
  if (["mp3", "ogg", "aac", "m4a", "amr", "opus"].includes(ext)) return "audio";
  return "document";
}

/** The type-specific part of a send request (text / media by link / approved template). */
export function messageContent(req: { body: string; mediaUrl?: string | null; template?: { name: string; language: string; params: string[] } | null }) {
  if (req.template) {
    const t = req.template;
    return {
      type: "template",
      template: {
        name: t.name,
        language: { code: t.language },
        ...(t.params.length ? { components: [{ type: "body", parameters: t.params.map((text) => ({ type: "text", text })) }] } : {}),
      },
    };
  }
  if (req.mediaUrl) {
    const kind = mediaType(req.mediaUrl);
    const media: Record<string, string> = { link: req.mediaUrl };
    if (kind !== "audio" && req.body) media.caption = req.body;
    if (kind === "document") media.filename = decodeURIComponent(req.mediaUrl.split("?")[0].split("/").pop() || "file");
    return { type: kind, [kind]: media };
  }
  return { type: "text", text: { preview_url: true, body: req.body } };
}

// ───────── Approved message templates ─────────

export type WaTemplate = {
  name: string;
  language: string;
  category: string;
  body: string;
  paramCount: number;
  // Templates with media headers / dynamic buttons / named variables need parameters this CRM doesn't collect yet
  supported: boolean;
};

export type RawTemplate = {
  name: string;
  language: string;
  status: string;
  category: string;
  components?: { type: string; format?: string; text?: string; buttons?: { type: string; url?: string }[] }[];
};

export function toWaTemplate(t: RawTemplate): WaTemplate {
  const comps = t.components ?? [];
  const body = comps.find((c) => c.type === "BODY")?.text ?? "";
  const header = comps.find((c) => c.type === "HEADER");
  const nums = [...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
  const named = /\{\{[^\d}][^}]*\}\}/.test(body);
  const headerNeedsParams = header && (header.format !== "TEXT" || /\{\{/.test(header.text ?? ""));
  const buttonNeedsParams = comps.some((c) => c.type === "BUTTONS" && c.buttons?.some((b) => b.type === "URL" && /\{\{/.test(b.url ?? "")));
  return {
    name: t.name,
    language: t.language,
    category: t.category,
    body,
    paramCount: nums.length ? Math.max(...nums) : 0,
    supported: !named && !headerNeedsParams && !buttonNeedsParams,
  };
}

export const renderWaTemplate = (body: string, params: string[]) => body.replace(/\{\{(\d+)\}\}/g, (m, n) => params[Number(n) - 1] ?? m);

export type TemplateList = { ok: true; templates: WaTemplate[] } | { ok: false; error: string };

// ───────── Incoming message content (same shape from Meta and YCloud) ─────────

export type WaMediaIn = { id: string; link?: string; mime_type?: string; caption?: string; filename?: string };
export type WaMessageIn = {
  type: string;
  text?: { body: string };
  image?: WaMediaIn;
  video?: WaMediaIn;
  audio?: WaMediaIn;
  voice?: WaMediaIn;
  document?: WaMediaIn;
  sticker?: WaMediaIn;
  location?: { latitude: number; longitude: number; name?: string; address?: string };
  contacts?: { name?: { formatted_name?: string }; phones?: { phone?: string }[] }[];
  button?: { text: string };
  interactive?: { type?: string; button_reply?: { title: string }; list_reply?: { title: string; description?: string } };
  reaction?: { emoji?: string };
  context?: { id?: string };
  template?: { name?: string };
};

const MEDIA_LABEL: Record<string, string> = { image: "📷 תמונה", video: "🎬 סרטון", audio: "🎤 הודעה קולית", voice: "🎤 הודעה קולית", document: "📎 קובץ", sticker: "מדבקה" };

/** Text for the chat bubble + meta describing attached media. Null for messages not worth a timeline entry. */
export function contentOf(m: WaMessageIn): { body: string; meta: Record<string, unknown> } | null {
  const meta: Record<string, unknown> = { waType: m.type };
  if (m.context?.id) meta.replyTo = m.context.id;
  switch (m.type) {
    case "text":
      return { body: m.text?.body ?? "", meta };
    case "image":
    case "video":
    case "audio":
    case "voice":
    case "document":
    case "sticker": {
      const media = m[m.type as "image"];
      if (media) meta.waMedia = { id: media.id, mime: media.mime_type ?? null, kind: m.type, filename: media.filename ?? null, ...(media.link ? { link: media.link } : {}) };
      return { body: media?.caption ?? (m.type === "document" && media?.filename ? `📎 ${media.filename}` : MEDIA_LABEL[m.type]), meta };
    }
    case "location": {
      const l = m.location;
      return { body: `📍 ${[l?.name, l?.address].filter(Boolean).join(" – ") || "מיקום"} (${l?.latitude}, ${l?.longitude})`, meta };
    }
    case "contacts":
      return { body: `👤 ${(m.contacts ?? []).map((c) => [c.name?.formatted_name, c.phones?.[0]?.phone].filter(Boolean).join(" ")).join(", ")}`, meta };
    case "button":
      return { body: m.button?.text ?? "", meta };
    case "interactive":
      return { body: m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "", meta };
    case "template":
      return { body: m.template?.name ? `תבנית: ${m.template.name}` : "תבנית", meta };
    case "reaction":
    case "request_welcome":
    case "system":
      return null;
    default:
      return { body: "הודעה מסוג שאינו נתמך במערכת – יש לפתוח בווצאפ", meta };
  }
}
