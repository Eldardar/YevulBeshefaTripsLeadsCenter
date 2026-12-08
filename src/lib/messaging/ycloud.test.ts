// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

import { verifySignature, isYcloudMediaLink, e164 } from "./ycloud";
import { contentOf, describeError, messageContent, toWaTemplate } from "./whatsapp-common";

process.env.YCLOUD_WEBHOOK_SECRET = "whsec_test"; // read lazily by verifySignature

const sign = (t: number, body: string, secret = "whsec_test") => `t=${t},s=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;

test("signature: valid header passes", () => {
  const now = Date.now();
  const t = Math.floor(now / 1000);
  assert.equal(verifySignature('{"a":1}', sign(t, '{"a":1}'), now), true);
});

test("signature: tampered body, wrong secret, stale or missing header fail", () => {
  const now = Date.now();
  const t = Math.floor(now / 1000);
  assert.equal(verifySignature('{"a":2}', sign(t, '{"a":1}'), now), false);
  assert.equal(verifySignature('{"a":1}', sign(t, '{"a":1}', "other"), now), false);
  assert.equal(verifySignature('{"a":1}', sign(t - 600, '{"a":1}'), now), false);
  assert.equal(verifySignature('{"a":1}', null, now), false);
  assert.equal(verifySignature('{"a":1}', "garbage", now), false);
});

test("media proxy only fetches YCloud download links", () => {
  assert.equal(isYcloudMediaLink("https://api.ycloud.com/v2/whatsapp/media/download/abc?sig=1"), true);
  assert.equal(isYcloudMediaLink("https://evil.example/v2/whatsapp/media/download/abc"), false);
  assert.equal(isYcloudMediaLink("http://api.ycloud.com/v2/whatsapp/media/download/abc"), false);
  assert.equal(isYcloudMediaLink("https://api.ycloud.com/v2/balance"), false);
});

test("phone keys become E.164", () => {
  assert.equal(e164("972501234567"), "+972501234567");
  assert.equal(e164("+972501234567"), "+972501234567");
});

test("inbound content: text, media with link, reactions skipped", () => {
  assert.deepEqual(contentOf({ type: "text", text: { body: "שלום" } }), { body: "שלום", meta: { waType: "text" } });
  const img = contentOf({ type: "image", image: { id: "m1", link: "https://api.ycloud.com/v2/whatsapp/media/download/m1", mime_type: "image/jpeg", caption: "תמונה" } });
  assert.equal(img?.body, "תמונה");
  assert.deepEqual(img?.meta.waMedia, { id: "m1", mime: "image/jpeg", kind: "image", filename: null, link: "https://api.ycloud.com/v2/whatsapp/media/download/m1" });
  assert.equal(contentOf({ type: "reaction", reaction: { emoji: "👍" } }), null);
});

test("outbound content: text, media link, template", () => {
  assert.deepEqual(messageContent({ body: "hi" }), { type: "text", text: { preview_url: true, body: "hi" } });
  assert.deepEqual(messageContent({ body: "cap", mediaUrl: "https://x/a.pdf" }), { type: "document", document: { link: "https://x/a.pdf", caption: "cap", filename: "a.pdf" } });
  assert.deepEqual(messageContent({ body: "", template: { name: "t", language: "he", params: ["דנה"] } }), {
    type: "template",
    template: { name: "t", language: { code: "he" }, components: [{ type: "body", parameters: [{ type: "text", text: "דנה" }] }] },
  });
});

test("templates: params counted, media headers unsupported", () => {
  const t = toWaTemplate({ name: "a", language: "he", status: "APPROVED", category: "UTILITY", components: [{ type: "BODY", text: "שלום {{1}}, {{2}}" }] });
  assert.equal(t.paramCount, 2);
  assert.equal(t.supported, true);
  const m = toWaTemplate({ name: "b", language: "he", status: "APPROVED", category: "MARKETING", components: [{ type: "HEADER", format: "IMAGE" }, { type: "BODY", text: "x" }] });
  assert.equal(m.supported, false);
});

test("errors: Meta codes translated, string codes accepted", () => {
  assert.match(describeError({ code: "131047" }), /24 שעות/);
  assert.match(describeError({ message: "boom" }), /boom/);
});
