// Israeli phone normalization: every number is stored as a key like "972501234567".
export function phoneKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("972")) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  if (d.length < 8) return null;
  return "972" + d;
}

export function emailKey(raw: string | null | undefined): string | null {
  const e = raw?.trim().toLowerCase();
  return e && e.includes("@") ? e : null;
}

// "972501234567" / "0501234567" → "050-1234567"
export function formatPhone(raw: string | null | undefined): string {
  if (!raw) return "";
  const k = phoneKey(raw);
  if (!k) return raw;
  const local = "0" + k.slice(3);
  if (local.length === 10) return `${local.slice(0, 3)}-${local.slice(3)}`;
  if (local.length === 9) return `${local.slice(0, 2)}-${local.slice(2)}`;
  return local;
}

export function whatsappLink(raw: string | null | undefined): string | null {
  const k = phoneKey(raw);
  return k ? `https://wa.me/${k}` : null;
}

export function telLink(raw: string | null | undefined): string | null {
  const k = phoneKey(raw);
  return k ? `tel:+${k}` : null;
}

export function customerKeys(c: {
  mobile1?: string | null;
  mobile2?: string | null;
  landline?: string | null;
  email1?: string | null;
  email2?: string | null;
}) {
  const phoneKeys = [c.mobile1, c.mobile2, c.landline].map(phoneKey).filter(Boolean) as string[];
  const emailKeys = [c.email1, c.email2].map(emailKey).filter(Boolean) as string[];
  return { phoneKeys: [...new Set(phoneKeys)], emailKeys: [...new Set(emailKeys)] };
}
