import type { Prisma } from "@prisma/client";
import { cancelUploadLinkAction, createUploadLinkAction, deleteDocument, reviewDocument, sendUploadLinkAction, uploadDocument } from "@/app/actions/orders";
import { ActionButton, ActionForm, CopyButton, ModalForm, SubmitButton } from "@/components/client";
import { Badge, Field } from "@/components/ui";
import { DOCUMENT_KINDS, labelOf } from "@/lib/constants";
import { missingDocuments, missingLabel, travelerSlots } from "@/lib/documents";
import { uploadUrl } from "@/lib/services/documents";
import { formatDate, formatDateTime } from "@/lib/time";

// Everything but the file itself
export const ORDER_DOCUMENT_SELECT = {
  id: true, kind: true, fileName: true, size: true, createdAt: true, travelerNo: true, source: true, status: true, rejectReason: true,
  accesses: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true, user: { select: { name: true } } } },
} satisfies Prisma.DocumentSelect;

type OrderWithDocuments = Prisma.OrderGetPayload<{ include: { documents: { select: typeof ORDER_DOCUMENT_SELECT }; travelers: true; uploadLink: true } }>;

export function OrderDocuments({ order: o }: { order: OrderWithDocuments }) {
  const slots = travelerSlots(o);
  const missing = missingDocuments(o);
  const open = o.status !== "CANCELED" && o.status !== "COMPLETED";
  const link = open && o.uploadLink && o.uploadLink.expiresAt > new Date() ? o.uploadLink : null;
  const whose = (no: number | null) => (no == null ? "כל הנוסעים" : slots.find((s) => s.no === no)?.name ?? `נוסע/ת ${no}`);
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold">
        מסמכים
        {missing.length > 0 && o.status !== "CANCELED" ? (
          <span title={missing.map((m) => `${m.label}: ${m.who.map((s) => s.name).join(", ")}`).join("\n")}>
            <Badge color="red">חסרים: {missing.map(missingLabel).join(", ")}</Badge>
          </span>
        ) : (
          <Badge color="emerald">כל המסמכים התקבלו</Badge>
        )}
      </div>

      <ul className="mb-3 space-y-1 text-sm">
        {o.documents.map((d) => (
          <li key={d.id} className="rounded-md bg-zinc-50 px-2 py-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{labelOf(DOCUMENT_KINDS, d.kind)}</Badge>
              {slots.length > 1 && <span className="text-xs font-medium">{whose(d.travelerNo)}</span>}
              <a
                href={`/api/documents/${d.id}`}
                className="min-w-0 truncate link"
                target="_blank"
                rel="noreferrer"
                title={d.accesses[0] ? `נפתח לאחרונה: ${d.accesses[0].user?.name ?? "משתמש שנמחק"}, ${formatDateTime(d.accesses[0].createdAt)}` : "עוד לא נפתח"}
              >
                {d.fileName}
              </a>
              <span className="text-xs text-zinc-500">{Math.ceil(d.size / 1024)}KB · {formatDate(d.createdAt)}</span>
              {d.status === "PENDING" && <Badge color="amber">ממתין לבדיקה</Badge>}
              {d.status === "REJECTED" && <Badge color="red">נדחה</Badge>}
              <span className="ms-auto flex items-center gap-1">
                {d.status === "PENDING" && (
                  <>
                    <ActionButton action={reviewDocument} fields={{ id: d.id, decision: "APPROVED" }}>אישור</ActionButton>
                    <ModalForm trigger="בקשת קובץ חדש" triggerClass="btn-ghost btn-sm" title="בקשת קובץ חדש מהלקוח" action={reviewDocument} submitText="שמירה">
                      <input type="hidden" name="id" value={d.id} />
                      <input type="hidden" name="decision" value="REJECTED" />
                      <Field label="מה לתקן" hint="הלקוח יראה את זה בקישור ההעלאה. כדי להודיע לו, שלחו את הקישור שוב.">
                        <textarea name="reason" required maxLength={300} className="input" defaultValue="התמונה לא ברורה, נא לצלם שוב" />
                      </Field>
                    </ModalForm>
                  </>
                )}
                <ActionButton action={deleteDocument} fields={{ id: d.id }} className="btn-ghost btn-sm text-zinc-500" confirm="למחוק את המסמך?">×</ActionButton>
              </span>
            </div>
            {d.status === "REJECTED" && d.rejectReason && <div className="mt-0.5 text-xs text-red-700">{d.rejectReason}</div>}
          </li>
        ))}
      </ul>

      {open && (
        <div className="mb-3 rounded-lg border border-zinc-200 px-3 py-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">קישור העלאה ללקוח</span>
            {link ? (
              <>
                <span className="text-xs text-zinc-500">בתוקף עד {formatDate(link.expiresAt)}</span>
                <CopyButton text={uploadUrl(link.token)} label="העתקת הקישור" />
              </>
            ) : (
              <ActionButton action={createUploadLinkAction} fields={{ orderId: o.id }}>יצירת קישור</ActionButton>
            )}
            {link && <ActionButton action={cancelUploadLinkAction} fields={{ orderId: o.id }} className="btn-ghost btn-sm" confirm="לבטל את הקישור? מי שקיבל אותו לא יוכל להעלות קבצים.">ביטול</ActionButton>}
          </div>
          {missing.length > 0 && (
            <ActionForm action={sendUploadLinkAction} className="mt-2" showSuccess>
              <input type="hidden" name="orderId" value={o.id} />
              <SubmitButton className="btn-primary btn-sm" pendingText="שולח…">שליחת הקישור בווצאפ</SubmitButton>
            </ActionForm>
          )}
        </div>
      )}

      <ActionForm action={uploadDocument} className="flex flex-wrap items-end gap-2" resetOnSuccess>
        <input type="hidden" name="orderId" value={o.id} />
        <select name="kind" className="input w-auto" aria-label="סוג המסמך">{DOCUMENT_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select>
        {slots.length > 1 && (
          <select name="traveler" required defaultValue="" className="input w-auto" aria-label="של מי המסמך">
            <option value="" disabled>של מי?</option>
            {slots.map((s) => <option key={s.no} value={s.no}>{s.name}</option>)}
            <option value="ALL">כל הנוסעים</option>
          </select>
        )}
        <input type="file" name="file" className="text-sm" required aria-label="קובץ" />
        <SubmitButton className="btn-secondary btn-sm" pendingText="מעלה…">העלאה</SubmitButton>
      </ActionForm>
    </div>
  );
}
