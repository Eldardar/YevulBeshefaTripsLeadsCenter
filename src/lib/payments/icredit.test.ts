// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGetUrlBody, currencyCode, parseIpn } from "./icredit";

const base = {
  amount: 1500, description: "טיול לגליל · הזמנה #12", currency: 1, maxPayments: 3, firstName: "דנה", lastName: "",
  email: "a@b.c", phone: "050-123-4567", linkId: "link1", orderNumber: 12, ipnUrl: "https://crm.example.com/api/webhooks/icredit?link=link1",
};

test("GetUrl body: required fields, last name falls back to first name, phone digits only", () => {
  const b = buildGetUrlBody({ ...base, redirectUrl: "https://earth-tours.co.il" }, "tok");
  assert.equal(b.GroupPrivateToken, "tok");
  assert.deepEqual(b.Items, [{ UnitPrice: 1500, Quantity: 1, Description: base.description }]);
  assert.equal(b.CustomerLastName, "דנה");
  assert.equal(b.PhoneNumber, "0501234567");
  assert.equal(b.Custom1, "link1");
  assert.equal(b.Order, "12");
  assert.equal(b.MaxPayments, 3);
  assert.equal(b.EmailAddress, undefined); // shorter than iCredit's 6-char minimum
  assert.equal(b.RedirectURL, "https://earth-tours.co.il");
});

test("currency symbols map to iCredit codes", () => {
  assert.equal(currencyCode("₪"), 1);
  assert.equal(currencyCode("$"), 2);
  assert.equal(currencyCode("€"), 3);
});

test("IPN: approved sale", () => {
  const ipn = parseIpn({ SaleId: "s1", GroupPrivateToken: "tok", Custom1: "link1", TransactionAmount: "1500", TransactionStatus: "0", TransactionNumOfPayment: "3", TransactionCardNum: "458000XXXXXX0001", TransactionAuthNum: "0123", DocumentURL: "https://x/doc", DocumentNum: "1001" });
  assert.equal(ipn.approved, true);
  assert.equal(ipn.amount, 1500);
  assert.equal(ipn.cardLast4, "0001");
  assert.equal(ipn.numPayments, 3);
  assert.equal(ipn.linkId, "link1");
  assert.equal(ipn.documentNum, "1001");
});

test("IPN: failed attempt has no TransactionStatus", () => {
  const ipn = parseIpn({ SaleId: "s1", TransactionAmount: "1500", ErrorMessage: "declined", ErrorDescription: "כרטיס חסום" });
  assert.equal(ipn.approved, false);
  assert.equal(ipn.error, "כרטיס חסום");
});
