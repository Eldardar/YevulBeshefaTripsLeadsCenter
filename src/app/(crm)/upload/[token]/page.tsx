import type { Metadata } from "next";
import { UploadRow } from "@/components/upload-row";
import { DOCUMENT_KINDS, REQUIRED_DOCUMENTS, labelOf } from "@/lib/constants";
import { isReceived, publicSlots, travelerSlots } from "@/lib/documents";
import { orderByUploadToken } from "@/lib/services/documents";
import { getSettings } from "@/lib/settings";
import { formatDate } from "@/lib/time";

// The title shows in WhatsApp's link preview: nothing personal in it
export const metadata: Metadata = { title: "העלאת מסמכים לטיול", description: "קישור אישי להעלאת מסמכים", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const HINTS: Record<string, string> = {
  PASSPORT: "צילום ברור של העמוד עם התמונה, כולל שתי השורות בתחתית. בלי סנוור ובלי אצבעות על הפרטים.",
  EXPECTATIONS_FORM: "הטופס שקיבלתם מאיתנו, מלא וחתום.",
  TRAVEL_INSURANCE: "אישור הפוליסה עם השמות ותאריכי הכיסוי.",
};

export default async function UploadPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [order, settings] = await Promise.all([orderByUploadToken(token), getSettings()]);
  if (!order) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center p-6 text-center">
        <h1 className="text-2xl font-bold">הקישור לא בתוקף</h1>
        <p className="mt-2 text-zinc-600">כתבו לנו בווצאפ ונשלח לכם קישור חדש.</p>
      </main>
    );
  }

  const slots = publicSlots(travelerSlots(order));
  const rejection = (kind: string, no: number | null) => order.documents.find((d) => d.kind === kind && d.travelerNo === no && d.status === "REJECTED")?.rejectReason ?? null;
  const done = REQUIRED_DOCUMENTS.every((k) => slots.every((s) => isReceived(order.documents, k, s.no)));

  return (
    <main className="mx-auto max-w-xl space-y-4 p-4 pb-12">
      <header className="pt-4">
        <p className="text-sm font-semibold text-brand-700">{settings.companyName}</p>
        <h1 className="mt-1 text-2xl font-extrabold text-brand-900">העלאת מסמכים לטיול</h1>
        <p className="mt-1 text-zinc-600">
          {order.departure.trip.publicName ?? order.departure.trip.internalName} · יציאה {formatDate(order.departure.startDate)}
        </p>
      </header>

      {done && (
        <p className="rounded-xl bg-brand-50 px-4 py-3 font-medium text-brand-800 ring-1 ring-brand-200" role="status">
          קיבלנו את כל המסמכים, תודה! אם משהו לא יהיה ברור ניצור קשר.
        </p>
      )}

      {REQUIRED_DOCUMENTS.map((kind) => {
        const groupFile = order.documents.some((d) => d.kind === kind && d.travelerNo == null && d.status !== "REJECTED");
        return (
          <section key={kind} className="card p-4">
            <h2 className="text-lg font-bold">{labelOf(DOCUMENT_KINDS, kind)}</h2>
            <p className="mt-0.5 text-sm text-zinc-600">{HINTS[kind]}</p>
            <div className="mt-3 divide-y divide-zinc-100">
              {groupFile ? (
                <UploadRow token={token} kind={kind} traveler={kind === "PASSPORT" ? slots[0].no : null} name="כל הנוסעים" received rejected={null} allowMore={kind !== "PASSPORT"} />
              ) : (
                <>
                  {slots.map((s) => {
                    const received = isReceived(order.documents, kind, s.no);
                    return <UploadRow key={s.no} token={token} kind={kind} traveler={s.no} name={s.name} received={received} rejected={received ? null : rejection(kind, s.no)} allowMore />;
                  })}
                  {slots.length > 1 && kind !== "PASSPORT" && !slots.every((s) => isReceived(order.documents, kind, s.no)) && (
                    <UploadRow token={token} kind={kind} traveler={null} name="קובץ אחד לכל הנוסעים" received={false} rejected={rejection(kind, null)} allowMore />
                  )}
                </>
              )}
            </div>
          </section>
        );
      })}

      <p className="px-1 text-sm text-zinc-600">
        תמונה (JPG, PNG) או PDF, עד 10MB לקובץ. הקבצים מגיעים רק לצוות {settings.companyName} ולא מוצגים בקישור הזה. הקישור אישי, אין להעביר אותו לאחרים.
      </p>
    </main>
  );
}
