import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { loadOrders } from "@/lib/queries/orders";
import { DOCUMENT_KINDS, ORDER_CHANNELS, ORDER_STATUSES, REQUIRED_DOCUMENTS, labelOf } from "@/lib/constants";
import { formatDate, israelDateKey } from "@/lib/time";
import { formatPhone } from "@/lib/phone";
import { buildXlsx, xlsxResponse, type Column } from "@/lib/excel";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const orders = await loadOrders({
    trip: sp.get("trip") ?? undefined,
    departure: sp.get("departure") ?? undefined,
    status: sp.get("status") ?? undefined,
    channel: sp.get("channel") ?? undefined,
  });

  // Every field the customer filled in the website registration form becomes its own column
  const formKeys = new Set<string>();
  for (const o of orders) if (o.formData && typeof o.formData === "object" && !Array.isArray(o.formData)) for (const k of Object.keys(o.formData)) formKeys.add(k);

  const columns: Column[] = [
    { header: "מס' הזמנה", key: "number", width: 10 },
    { header: "מזהה לקוח", key: "customerNumber", width: 10 },
    { header: "שם פרטי", key: "firstName" },
    { header: "שם משפחה", key: "lastName" },
    { header: "נייד", key: "phone", width: 14 },
    { header: "מייל", key: "email", width: 26 },
    { header: "ישוב", key: "city" },
    { header: "טיול", key: "trip", width: 28 },
    { header: "תאריך יציאה", key: "date", width: 12 },
    { header: "משתתפים", key: "participants", width: 9 },
    { header: "שמות משתתפים", key: "names", width: 30 },
    { header: "סכום", key: "total", width: 10 },
    { header: "שולם", key: "paid", width: 10 },
    { header: "יתרה", key: "balance", width: 10 },
    { header: "ערוץ רכישה", key: "channel" },
    { header: "סטטוס", key: "status" },
    { header: "מסמכים חסרים", key: "missing", width: 30 },
    { header: "בקשות מיוחדות", key: "special", width: 30 },
    { header: "נציג", key: "rep" },
    { header: "תאריך הזמנה", key: "createdAt", width: 12 },
    ...[...formKeys].map((k) => ({ header: k, key: `form_${k}`, width: 18 })),
  ];
  const rows = orders.map((o) => {
    const form = (o.formData && typeof o.formData === "object" && !Array.isArray(o.formData) ? o.formData : {}) as Record<string, unknown>;
    return {
      number: o.number,
      customerNumber: o.customer.number,
      firstName: o.customer.firstName,
      lastName: o.customer.lastName,
      phone: formatPhone(o.customer.mobile1),
      email: o.customer.email1,
      city: o.customer.city,
      trip: o.departure.trip.internalName,
      date: formatDate(o.departure.startDate),
      participants: o.participants,
      names: o.participantNames,
      total: o.totalAmount,
      paid: o.paidAmount,
      balance: o.totalAmount - o.paidAmount,
      channel: labelOf(ORDER_CHANNELS, o.channel),
      status: labelOf(ORDER_STATUSES, o.status),
      missing: REQUIRED_DOCUMENTS.filter((k) => !o.documents.some((d) => d.kind === k)).map((k) => labelOf(DOCUMENT_KINDS, k)).join(", "),
      special: o.specialRequests,
      rep: o.createdBy?.name ?? "",
      createdAt: formatDate(o.createdAt),
      ...Object.fromEntries([...formKeys].map((k) => [`form_${k}`, form[k] == null ? "" : String(form[k])])),
    };
  });
  const buf = await buildXlsx("הזמנות", columns, rows);
  return xlsxResponse(buf, `הזמנות-${israelDateKey(new Date())}.xlsx`);
}
