import assert from "node:assert/strict";
import { test } from "node:test";
import { detectFileType, missingDocuments, missingLabel, publicSlots, travelerSlots } from "./documents";

const traveler = (position: number, firstName: string, lastName = "כהן") => ({ position, firstName, lastName });
const doc = (kind: string, travelerNo: number | null, status = "APPROVED") => ({ kind, travelerNo, status });
const passport = (o: Parameters<typeof missingDocuments>[0]) => missingDocuments(o).find((m) => m.kind === "PASSPORT");

test("one passport does not cover the whole family", () => {
  const o = { participants: 3, travelers: [traveler(0, "דנה"), traveler(1, "אבי"), traveler(2, "נועה")], documents: [doc("PASSPORT", 2)] };
  const m = passport(o)!;
  assert.deepEqual(m.who.map((s) => s.firstName), ["דנה", "נועה"]);
  assert.equal(missingLabel(m), "צילום דרכון (2 מתוך 3)");
});

test("a document without a traveler covers everyone; a rejected one covers no one", () => {
  const o = { participants: 2, travelers: [traveler(0, "דנה"), traveler(1, "אבי")] };
  assert.equal(passport({ ...o, documents: [doc("PASSPORT", null)] }), undefined);
  assert.equal(passport({ ...o, documents: [doc("PASSPORT", null, "REJECTED")] })!.who.length, 2);
  assert.equal(passport({ ...o, documents: [doc("PASSPORT", 1, "PENDING"), doc("PASSPORT", 2)] }), undefined);
});

test("traveler numbers follow the position, also when a row was skipped", () => {
  assert.deepEqual(travelerSlots({ participants: 2, travelers: [traveler(0, "דנה"), traveler(2, "אבי")] }).map((s) => s.no), [1, 3]);
});

test("phone orders get one slot per participant", () => {
  assert.deepEqual(travelerSlots({ participants: 2, participantNames: "דנה כהן, אבי לוי", travelers: [] }).map((s) => s.name), ["דנה כהן", "אבי לוי"]);
  assert.deepEqual(travelerSlots({ participants: 2, participantNames: "משפחת כהן", travelers: [] }).map((s) => s.name), ["נוסע/ת 1", "נוסע/ת 2"]);
});

test("the public page shows first names only", () => {
  const slots = travelerSlots({ participants: 3, travelers: [traveler(0, "דנה"), traveler(1, "דנה", "לוי"), traveler(2, "אבי")] });
  assert.deepEqual(publicSlots(slots).map((s) => s.name), ["דנה (1)", "דנה (2)", "אבי"]);
});

test("file types come from the content", () => {
  const bytes = (s: string) => Uint8Array.from(Buffer.from(s, "latin1"));
  assert.equal(detectFileType(bytes("\xff\xd8\xff\xe0abcdef"))?.mime, "image/jpeg");
  assert.equal(detectFileType(bytes("\x89PNG\r\n\x1a\n0000"))?.mime, "image/png");
  assert.equal(detectFileType(bytes("%PDF-1.7"))?.mime, "application/pdf");
  assert.equal(detectFileType(bytes("\0\0\0\x18ftypheic"))?.inline, false);
  assert.equal(detectFileType(bytes("\0\0\0\x18ftypisom")), null);
  for (const bad of ["<html><script>", "<svg xmlns=", "MZ\x90\0", "PK\x03\x04", ""]) assert.equal(detectFileType(bytes(bad)), null);
});
