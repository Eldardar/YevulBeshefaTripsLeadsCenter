import { DOCUMENT_KINDS, REQUIRED_DOCUMENTS, labelOf } from "./constants";

// Which documents an order still needs, per traveler, and which files are safe to accept. Pure module (no DB).

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

/** What every query that shows missing documents has to load. */
export const DOCUMENT_STATUS_SELECT = {
  documents: { select: { kind: true, travelerNo: true, status: true } },
  travelers: { select: { position: true, firstName: true, lastName: true }, orderBy: { position: "asc" } },
} as const;

type DocRef = { kind: string; travelerNo: number | null; status: string };
type TravelersRef = { participants: number; participantNames?: string | null; travelers: { position: number; firstName: string; lastName: string }[] };

// `no` is Document.travelerNo
export type Slot = { no: number; name: string; firstName: string };

const MAX_SLOTS = 60;

/** The travelers of an order: its traveler rows, or (phone orders) as many as there are participants. */
export function travelerSlots(o: TravelersRef): Slot[] {
  if (o.travelers.length) {
    return o.travelers.map((t) => ({ no: t.position + 1, name: `${t.firstName} ${t.lastName}`.trim() || `נוסע/ת ${t.position + 1}`, firstName: t.firstName.trim() || `נוסע/ת ${t.position + 1}` }));
  }
  const count = Math.min(Math.max(o.participants, 1), MAX_SLOTS);
  const names = (o.participantNames ?? "").split(/[\n,;]+/).map((n) => n.trim()).filter(Boolean);
  // Free text: use it only when it is clearly one name per participant
  const named = names.length === count;
  return Array.from({ length: count }, (_, i) => {
    const fallback = `נוסע/ת ${i + 1}`;
    return { no: i + 1, name: named ? names[i] : fallback, firstName: named ? names[i].split(/\s+/)[0] : fallback };
  });
}

/** Names for the public upload page: first names only, numbered when two travelers share one. */
export function publicSlots(slots: Slot[]): { no: number; name: string }[] {
  return slots.map((s, i) => {
    const same = slots.filter((x) => x.firstName === s.firstName);
    return { no: s.no, name: same.length > 1 ? `${s.firstName} (${slots.slice(0, i + 1).filter((x) => x.firstName === s.firstName).length})` : s.firstName };
  });
}

const covers = (d: DocRef, kind: string, no: number) => d.kind === kind && d.status !== "REJECTED" && (d.travelerNo == null || d.travelerNo === no);

export const isReceived = (docs: DocRef[], kind: string, no: number) => docs.some((d) => covers(d, kind, no));

export type MissingDocument = { kind: string; label: string; who: Slot[]; total: number };

export function missingDocuments(o: TravelersRef & { documents: DocRef[] }): MissingDocument[] {
  const slots = travelerSlots(o);
  return REQUIRED_DOCUMENTS.map((kind) => ({ kind, label: labelOf(DOCUMENT_KINDS, kind), who: slots.filter((s) => !isReceived(o.documents, kind, s.no)), total: slots.length })).filter((m) => m.who.length > 0);
}

/** "צילום דרכון", or "צילום דרכון (2 מתוך 4)" when only some of the travelers' are missing. */
export const missingLabel = (m: MissingDocument) => (m.who.length < m.total ? `${m.label} (${m.who.length} מתוך ${m.total})` : m.label);

// ───────── File types ─────────

export type FileType = { mime: string; ext: string; inline: boolean };

const HEIC_BRANDS = ["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1"];

/**
 * The real type of a file by its first bytes: the name and type a browser reports can't be trusted.
 * Only images and PDF are recognized. `inline`: safe to show in the browser (the others download).
 */
export function detectFileType(b: Uint8Array): FileType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg", inline: true };
  if (b[0] === 0x89 && ascii(1, 8) === "PNG\r\n\x1a\n") return { mime: "image/png", ext: "png", inline: true };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { mime: "image/webp", ext: "webp", inline: true };
  if (ascii(0, 5) === "%PDF-") return { mime: "application/pdf", ext: "pdf", inline: true };
  if (ascii(4, 8) === "ftyp" && HEIC_BRANDS.includes(ascii(8, 12))) return { mime: "image/heic", ext: "heic", inline: false };
  return null;
}
