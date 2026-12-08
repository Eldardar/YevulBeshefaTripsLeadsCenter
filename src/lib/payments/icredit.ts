// Rivhit iCredit hosted payment page.
// Docs: https://rivhit-api.readme.io/reference/post_api-paymentpagerequest-svc-geturl
//       https://rivhit-api.readme.io/docs/ipn-webhook
// Flow: GetUrl → customer pays on iCredit's page → iCredit POSTs an IPN to our IPNURL →
//       we confirm it with Verify (using the amount from OUR record) before marking it paid.

const HOSTS = { test: "https://testicredit.rivhit.co.il", production: "https://icredit.rivhit.co.il" } as const;

export function icreditConfig() {
  const groupToken = process.env.ICREDIT_GROUP_TOKEN?.trim() ?? "";
  const env = process.env.ICREDIT_ENV === "production" ? "production" : "test";
  return { groupToken, env, base: `${HOSTS[env]}/API/PaymentPageRequest.svc` } as const;
}

export const icreditEnabled = () => icreditConfig().groupToken !== "";

// Departure.currency is stored as a symbol; iCredit uses 1 = NIS, 2 = USD, 3 = EUR
export function currencyCode(symbol: string | null | undefined): number {
  if (symbol === "$") return 2;
  if (symbol === "€") return 3;
  return 1;
}

const cut = (v: string | null | undefined, max: number) => (v ? v.trim().slice(0, max) : undefined);

export type PaymentPageInput = {
  amount: number;
  description: string;
  currency: number;
  maxPayments: number;
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  // Our PaymentLink id – sent as Custom1 and the order number as Order, echoed back in the IPN
  linkId: string;
  orderNumber: number;
  ipnUrl: string;
  redirectUrl?: string | null;
};

export function buildGetUrlBody(input: PaymentPageInput, groupToken: string) {
  const email = input.email?.trim();
  return {
    GroupPrivateToken: groupToken,
    Items: [{ UnitPrice: input.amount, Quantity: 1, Description: cut(input.description, 100) }],
    Currency: input.currency,
    MaxPayments: Math.min(Math.max(input.maxPayments, 1), 100),
    CustomerFirstName: cut(input.firstName, 20),
    // Required by iCredit
    CustomerLastName: cut(input.lastName || input.firstName, 30) || "לקוח",
    EmailAddress: email && email.length >= 6 && email.length <= 50 ? email : undefined,
    PhoneNumber: cut(input.phone?.replace(/[^\d+]/g, ""), 15),
    Order: String(input.orderNumber).slice(0, 15),
    Custom1: input.linkId,
    IPNURL: input.ipnUrl,
    IPNMethod: 1,
    RedirectURL: input.redirectUrl && input.redirectUrl.length >= 15 ? input.redirectUrl : undefined,
    DocumentLanguage: "he",
  };
}

async function call<T>(method: string, body: unknown): Promise<T> {
  const res = await fetch(`${icreditConfig().base}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`iCredit ${method}: HTTP ${res.status} ${text.slice(0, 200)}`);
  }
  if (!res.ok) throw new Error(`iCredit ${method}: HTTP ${res.status} ${(json as { error?: string }).error ?? text.slice(0, 200)}`);
  return json as T;
}

export async function createPaymentPage(input: PaymentPageInput) {
  const { groupToken } = icreditConfig();
  if (!groupToken) throw new Error("iCredit לא מוגדר (ICREDIT_GROUP_TOKEN)");
  const r = await call<{ URL?: string; PrivateSaleToken?: string; PublicSaleToken?: string; Status?: number; DebugMessage?: string | null }>(
    "GetUrl",
    buildGetUrlBody(input, groupToken),
  );
  if (r.Status !== 0 || !r.URL || !r.PrivateSaleToken) throw new Error(`iCredit GetUrl נכשל: ${r.DebugMessage ?? `Status ${r.Status}`}`);
  return { url: r.URL, privateToken: r.PrivateSaleToken, publicToken: r.PublicSaleToken ?? null };
}

// Confirms with iCredit that the sale really happened for this amount. Never trust the IPN alone.
export async function verifySale(saleId: string, amount: number): Promise<boolean> {
  const { groupToken } = icreditConfig();
  const r = await call<{ Status?: string }>("Verify", { GroupPrivateToken: groupToken, SaleId: saleId, TotalAmount: amount });
  return String(r.Status ?? "").toUpperCase() === "VERIFIED";
}

export type Ipn = {
  saleId: string | null;
  groupToken: string | null;
  linkId: string | null;
  amount: number | null;
  // TransactionStatus 0 = approved; failed-attempt IPNs carry no TransactionStatus
  approved: boolean;
  numPayments: number | null;
  cardLast4: string | null;
  authNumber: string | null;
  documentUrl: string | null;
  documentNum: string | null;
  error: string | null;
};

export function parseIpn(body: Record<string, unknown>): Ipn {
  const s = (k: string) => {
    const v = body[k];
    return v == null || v === "" ? null : String(v).trim();
  };
  const n = (k: string) => {
    const v = s(k);
    const x = v == null ? NaN : Number(v);
    return Number.isFinite(x) ? x : null;
  };
  const card = s("TransactionCardNum");
  return {
    saleId: s("SaleId"),
    groupToken: s("GroupPrivateToken"),
    linkId: s("Custom1"),
    amount: n("TransactionAmount"),
    approved: s("TransactionStatus") === "0",
    numPayments: n("TransactionNumOfPayment"),
    cardLast4: card ? card.slice(-4) : null,
    authNumber: s("TransactionAuthNum"),
    documentUrl: s("DocumentURL") ?? s("ReceiptURL"),
    documentNum: s("DocumentNum") ?? s("ReceiptNum"),
    error: s("ErrorDescription") ?? s("ErrorMessage"),
  };
}
