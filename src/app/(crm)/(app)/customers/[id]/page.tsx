import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import {
  ACCOMMODATION, AGE_GROUPS, ANIMAL_RIDING, CALL_OUTCOMES, DESTINATIONS, EFFORT_LEVELS, FAMILY_AUDIENCE, FLIGHT_BOOKING,
  FOOD_PREFERENCES, GENDERS, HOW_HEARD, LEAD_SOURCES, ORDER_CHANNELS, ORDER_STATUSES, SEA_ACTIVITIES, STAGES, STATUSES, TRIP_TYPES, labelOf,
} from "@/lib/constants";
import { formatDate, formatDateTime, toDateInput, addDays } from "@/lib/time";
import { formatPhone, telLink, whatsappLink } from "@/lib/phone";
import { ageFromBirthYear } from "@/lib/age";
import { Badge, Card, CheckGroup, Empty, Field, Select, TabLinks } from "@/components/ui";
import { ActionButton, ActionForm, AutoSubmitSelect, CopyButton, Modal, ModalForm, SubmitButton } from "@/components/client";
import { StatusBadge, FreshnessBadge } from "@/components/status";
import { Timeline, ChatPane } from "@/components/customer/timeline";
import { MessageComposer, NoteForm, type NoteOption, type TemplateOption } from "@/components/customer/forms";
import { TaskRow } from "@/components/tasks";
import { ChatScroll, WaCollapse, WaPanelProvider, WaTemplateSender } from "@/components/customer/whatsapp";
import { listTemplates, SERVICE_WINDOW_MS, whatsappEnabled } from "@/lib/messaging/whatsapp";
import { Icon } from "@/components/icons";
import {
  addCustomerToList, addNote, cancelOutbound, changeStatus, createTaskAction, deleteCustomer, linkCustomer, logCallAction, logInbound,
  openInquiry, reassign, removeCustomerFromList, sendMessageAction, sendWhatsappTemplateAction, unlinkCustomer, updateConsent, updateContact, updateInquiryFields, updateProfile,
  updateTravelerDetails,
} from "@/app/actions/customers";
import { RegistrationDetails, registrationDates } from "@/components/customer/registration";
import { ORDER_DOCUMENT_SELECT, OrderDocuments } from "@/components/customer/documents";
import { TravelersTable, passportProblem } from "@/components/customer/travelers";
import { createOrderAction, createPaymentLinkAction, updateOrderAction } from "@/app/actions/orders";
import { icreditEnabled } from "@/lib/payments/icredit";

function folderPaths(folders: { id: string; name: string; parentId: string | null }[]) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const path = (id: string): string => {
    const f = byId.get(id);
    if (!f) return "";
    return f.parentId ? `${path(f.parentId)} / ${f.name}` : f.name;
  };
  return path;
}

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; view?: string; merged?: string; wa?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const tab = sp.tab ?? "overview";
  const payEnabled = icreditEnabled();

  const customer = await db.customer.findUnique({
    where: { id },
    include: {
      owner: true,
      inquiries: { orderBy: { createdAt: "desc" }, include: { trips: true, owner: true } },
      interactions: { orderBy: { createdAt: "desc" }, include: { author: true }, take: 500 },
      tasks: { where: { status: "OPEN" }, orderBy: { dueAt: "asc" }, include: { assignee: true } },
      orders: {
        orderBy: { createdAt: "desc" },
        include: {
          departure: { include: { trip: true } },
          documents: { select: ORDER_DOCUMENT_SELECT, orderBy: { createdAt: "asc" } },
          uploadLink: true,
          payments: { orderBy: { createdAt: "desc" } },
          travelers: { orderBy: { position: "asc" } },
        },
      },
      // Trips this customer travels on in someone else's order
      travels: {
        where: { order: { customerId: { not: id } } },
        orderBy: { createdAt: "desc" },
        include: { order: { include: { customer: true, departure: { include: { trip: true } }, travelers: { orderBy: { position: "asc" } } } } },
      },
      listMembers: { include: { list: true }, orderBy: { addedAt: "desc" } },
      enrollments: { include: { sequence: true } },
      linksFrom: { include: { to: true } },
      linksTo: { include: { from: true } },
      outbound: { where: { status: { in: ["SCHEDULED", "FAILED"] } }, orderBy: { scheduledAt: "asc" } },
      // Website registrations not finished (yet)
      checkouts: { where: { completedAt: null }, orderBy: { updatedAt: "desc" }, take: 5 },
    },
  });
  if (!customer) notFound();

  const [reps, trips, departures, lists, msgFolders, msgTemplates, noteFolders, noteTemplates] = await Promise.all([
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    db.trip.findMany({ orderBy: { internalName: "asc" } }),
    db.departure.findMany({ where: { status: { in: ["OPEN"] }, startDate: { gte: addDays(new Date(), -1) } }, orderBy: { startDate: "asc" }, include: { trip: true, orders: { where: { status: { not: "CANCELED" } }, select: { participants: true } } } }),
    db.list.findMany({ orderBy: { name: "asc" } }),
    db.messageFolder.findMany(),
    db.messageTemplate.findMany({ orderBy: { title: "asc" } }),
    db.noteFolder.findMany(),
    db.noteTemplate.findMany({ orderBy: { sort: "asc" } }),
  ]);
  const mPath = folderPaths(msgFolders);
  const nPath = folderPaths(noteFolders);
  const templates: TemplateOption[] = msgTemplates.map((t) => ({ id: t.id, title: t.title, path: mPath(t.folderId), channels: t.channels, kind: t.kind, body: t.body, subject: t.subject, mediaUrl: t.mediaUrl }));
  const notes: NoteOption[] = noteTemplates.map((n) => ({ id: n.id, title: n.title, path: nPath(n.folderId), body: n.body }));
  const repOpts = reps.map((r) => ({ id: r.id, name: r.name }));

  const current = customer.inquiries.find((i) => !i.closedAt) ?? customer.inquiries[0];
  // Unfinished website registrations, the latest try for each trip and date
  const registrations = customer.checkouts.filter((p, i, all) => (p.tripName || p.departureDate) && all.findIndex((x) => x.tripName === p.tripName && x.departureDate === p.departureDate) === i);
  const regDepartureIds = customer.checkouts.flatMap((p) => (p.departureId ? [p.departureId] : []));
  const regEnds = new Map((regDepartureIds.length ? await db.departure.findMany({ where: { id: { in: regDepartureIds } }, select: { id: true, endDate: true } }) : []).map((d) => [d.id, d.endDate]));
  const openTasks = customer.tasks.filter((t) => t.status === "OPEN");
  const base = `/customers/${id}`;
  const age = ageFromBirthYear(customer.birthYear);
  const links = [
    ...customer.linksFrom.map((l) => ({ id: l.id, c: l.to, relation: l.relation })),
    ...customer.linksTo.map((l) => ({ id: l.id, c: l.from, relation: l.relation })),
  ];
  const countType = (t: string) => customer.interactions.filter((i) => i.type === t).length;
  const statusOptions = STATUSES.map((s) => ({ key: s.key, label: s.label, group: STAGES.find((x) => x.key === s.stage)!.label }));
  // WhatsApp: Meta only allows free-form messages within 24h of the customer's last message
  const waCloud = whatsappEnabled();
  const lastWaIn = customer.interactions.find((i) => i.type === "WHATSAPP" && i.direction === "IN");
  const lastWaOut = customer.interactions.find((i) => i.type === "WHATSAPP" && i.direction === "OUT");
  const waWindowEndsAt = lastWaIn ? new Date(lastWaIn.createdAt.getTime() + SERVICE_WINDOW_MS) : null;
  const waWindowOpen = !waCloud || (!!waWindowEndsAt && waWindowEndsAt > new Date());
  const waUnread = customer.interactions.filter((i) => i.type === "WHATSAPP" && i.direction === "IN" && (!lastWaOut || i.createdAt > lastWaOut.createdAt)).length;
  const waTemplates = waCloud && !waWindowOpen ? await listTemplates() : null;
  const waLink = whatsappLink(customer.mobile1 ?? customer.phoneKeys[0]);
  const whatsappConversation = (
    <>
      <ChatScroll className="max-h-[55vh] overflow-y-auto rounded-xl bg-[#efeae2]/50 p-3">
        <ChatPane items={customer.interactions} channel="WHATSAPP" />
      </ChatScroll>
      <div className="mt-3 border-t border-zinc-100 pt-3">
        {!waCloud && <p className="mb-2 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800 ring-1 ring-amber-200">ווצאפ לא מחובר (מצב סנדבוקס) – הודעות נרשמות במערכת אך לא נשלחות. יש להגדיר את משתני YCLOUD_* בשרת.</p>}
        {waWindowOpen ? (
          <>
            {waCloud && waWindowEndsAt && <p className="mb-2 text-[11px] text-zinc-500">חלון השיחה פתוח עד {formatDateTime(waWindowEndsAt)}</p>}
            <MessageComposer action={sendMessageAction} customerId={customer.id} templates={templates} defaultChannel="WHATSAPP" fixedChannel compact />
            {!waCloud && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-xs text-zinc-500">רישום ידני של הודעה נכנסת מהלקוח</summary>
                <ActionForm action={logInbound} className="mt-2 flex gap-2" resetOnSuccess>
                  <input type="hidden" name="customerId" value={customer.id} />
                  <input type="hidden" name="channel" value="WHATSAPP" />
                  <input name="body" className="input" placeholder="תוכן ההודעה שהתקבלה…" />
                  <SubmitButton className="btn-secondary">רישום</SubmitButton>
                </ActionForm>
              </details>
            )}
          </>
        ) : (
          <div className="space-y-2">
            <p className="rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800 ring-1 ring-amber-200">
              {lastWaIn ? "עברו יותר מ-24 שעות מההודעה האחרונה של הלקוח" : "הלקוח עוד לא כתב לנו בווצאפ"} – לפי כללי WhatsApp אפשר לשלוח רק תבנית מאושרת. כשהלקוח יענה, תיפתח שליחה חופשית ל-24 שעות.
            </p>
            {waTemplates && !waTemplates.ok && <p className="text-xs text-red-600">{waTemplates.error}</p>}
            {waTemplates?.ok && waTemplates.templates.length === 0 && <p className="text-xs text-zinc-500">אין תבניות מאושרות בחשבון WhatsApp Business.</p>}
            {waTemplates?.ok && waTemplates.templates.length > 0 && (
              <WaTemplateSender action={sendWhatsappTemplateAction} customerId={customer.id} templates={waTemplates.templates} firstName={customer.firstName} />
            )}
            {waLink && (
              <p className="text-xs text-zinc-500">
                או לכתוב ללקוח ידנית מאפליקציית WhatsApp Business (ללא הגבלת 24 שעות, ההודעה תסונכרן לכאן):{" "}
                <a href={waLink} target="_blank" rel="noreferrer" className="link">פתיחת שיחה בווצאפ</a>
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );
  const timelineItems = sp.view === "important" ? customer.interactions.filter((i) => i.important) : sp.view && sp.view !== "all" ? customer.interactions.filter((i) => i.type === sp.view) : customer.interactions;

  const newOrderForm = (
    <ModalForm trigger="+ הזמנה ידנית" triggerClass="btn-primary" title="יצירת הזמנה ידנית" action={createOrderAction} submitText="יצירת הזמנה" wide>
      <input type="hidden" name="customerId" value={customer.id} />
      <Field label="טיול ותאריך">
        <select name="departureId" className="input" required defaultValue="">
          <option value="" disabled>בחירה…</option>
          {departures.map((d) => {
            const taken = d.orders.reduce((s, o) => s + o.participants, 0);
            return <option key={d.id} value={d.id}>{d.trip.internalName} · {formatDate(d.startDate)} · ₪{d.price.toLocaleString("he-IL")} · נותרו {d.capacity - taken}</option>;
          })}
        </select>
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="משתתפים"><input type="number" name="participants" defaultValue={1} min={1} className="input" /></Field>
        <Field label="סכום כולל (₪)" hint="ריק = מחיר × משתתפים"><input name="totalAmount" className="input" inputMode="numeric" /></Field>
        <Field label="שולם (₪)"><input name="paidAmount" className="input" inputMode="numeric" defaultValue={0} /></Field>
        <Field label="ערוץ"><Select name="channel" options={ORDER_CHANNELS} defaultValue="PHONE" /></Field>
        <Field label="סטטוס"><Select name="status" options={ORDER_STATUSES.filter((s) => s.key !== "COMPLETED")} defaultValue="CONFIRMED" /></Field>
      </div>
      <Field label="שמות המשתתפים"><textarea name="participantNames" className="input" /></Field>
      <Field label="בקשות מיוחדות (לינה, מזון, הגעה…)"><textarea name="specialRequests" className="input" /></Field>
    </ModalForm>
  );
  const pendingDocuments = customer.orders.reduce((n, o) => n + o.documents.filter((d) => d.status === "PENDING").length, 0);

  return (
    <WaPanelProvider initialOpen={sp.wa === "1" && !!customer.mobile1}>
    <div className="space-y-4">
      {sp.merged && <div className="rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-800 ring-1 ring-amber-200">נמצא לקוח קיים עם אותו טלפון/מייל – הפרטים עודכנו בכרטיס הקיים.</div>}

      {/* ── Header ── */}
      <div className="card p-4">
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold">{customer.firstName} {customer.lastName}</h1>
              <span className="text-sm text-zinc-400">#{customer.number}</span>
              {customer.sorted ? <Badge color="emerald">ממוין</Badge> : <Badge>לא ממוין</Badge>}
              {customer.blocked && <Badge color="red">חסום לדיוור</Badge>}
              {customer.ageGroup !== "UNSET" && <Badge color="violet">{labelOf(AGE_GROUPS, customer.ageGroup)}</Badge>}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-zinc-600">
              {customer.mobile1 && (
                <a href={telLink(customer.mobile1)!} className="flex items-center gap-1 link" dir="ltr"><Icon name="phone" className="size-3.5" />{formatPhone(customer.mobile1)}</a>
              )}
              {customer.mobile2 && <a href={telLink(customer.mobile2)!} className="link" dir="ltr">{formatPhone(customer.mobile2)}</a>}
              {customer.email1 && <a href={`mailto:${customer.email1}`} className="flex items-center gap-1 link"><Icon name="mail" className="size-3.5" />{customer.email1}</a>}
              {customer.city && <span>{customer.city}</span>}
              {age != null && <span>גיל {age}</span>}
              <span className="text-xs">מקור: {labelOf(LEAD_SOURCES, customer.source)}</span>
              <span className="text-xs">נוצר {formatDate(customer.createdAt)}</span>
            </div>
            {registrations.length > 0 && (
              <div className="mt-2 space-y-0.5 text-sm">
                {registrations.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center gap-x-2">
                    <span className="text-zinc-500">התחיל/ה הרשמה לטיול:</span>
                    <span className="font-medium">{p.tripName || "לא ידוע"}</span>
                    {p.departureDate && <Badge color="amber">{registrationDates(p.departureDate, regEnds.get(p.departureId ?? ""))}</Badge>}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="w-56">
            <label className="label">נציג מטפל</label>
            <AutoSubmitSelect
              action={reassign}
              name="ownerId"
              value={customer.ownerId ?? ""}
              options={[{ key: "", label: "ללא נציג" }, ...reps.map((r) => ({ key: r.id, label: r.name }))]}
              hidden={{ customerId: customer.id }}
            />
          </div>
        </div>

        {/* Inquiry status – central place in the card */}
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-zinc-50 p-3 ring-1 ring-zinc-200">
          {current ? (
            <>
              <div>
                <div className="text-xs text-zinc-500">סטטוס פניה</div>
                <div className="mt-0.5 flex items-center gap-2"><StatusBadge status={current.status} withStage /><FreshnessBadge createdAt={current.createdAt} /></div>
              </div>
              <div className="w-72">
                <AutoSubmitSelect action={changeStatus} name="status" value={current.status} options={statusOptions} hidden={{ inquiryId: current.id }} />
              </div>
              {current.trips.length > 0 && <div className="text-sm text-zinc-600">טיולים: {current.trips.map((t) => t.internalName).join(", ")}</div>}
            </>
          ) : (
            <span className="text-sm text-zinc-500">אין פניות ללקוח</span>
          )}
          <div className="ms-auto flex flex-wrap gap-2">
            {waLink && (
              <a href={waLink} target="_blank" rel="noreferrer" className="btn-secondary" title="פתיחת השיחה עם הלקוח בווצאפ">
                <Icon name="message" /> ווצאפ
                {!!waUnread && <span className="rounded-full bg-emerald-600 px-1.5 text-[10px] leading-4 text-white">{waUnread}</span>}
                <span className="text-xs">↗</span>
              </a>
            )}
            <ModalForm trigger={<><Icon name="phone" /> תיעוד שיחה</>} triggerClass="btn-primary" title="תיעוד שיחה טלפונית" action={logCallAction} submitText="שמירת שיחה">
              <input type="hidden" name="inquiryId" value={current?.id ?? ""} />
              <p className="text-xs text-zinc-500">הסטטוס יתעדכן אוטומטית לפי תוצאת השיחה, ובשיחה שלא נענתה תיווצר תזכורת לניסיון נוסף.</p>
              <Field label="כיוון">
                <select name="direction" className="input" defaultValue="OUT"><option value="OUT">שיחה יוצאת</option><option value="IN">שיחה נכנסת</option></select>
              </Field>
              <Field label="תוצאת השיחה"><Select name="outcome" options={CALL_OUTCOMES.filter((o) => !["MISSED_INBOUND", "INBOUND"].includes(o.key))} placeholder="בחירה…" required /></Field>
              <Field label="סיכום שיחה"><textarea name="note" className="input min-h-28" /></Field>
            </ModalForm>
            <Modal trigger={<><Icon name="note" /> הערה / סיכום</>} title="סיכום שיחה / הערה" wide>
              <NoteForm action={addNote} customerId={customer.id} inquiryId={current?.id} notes={notes} reps={repOpts} currentUserId={user.id} />
            </Modal>
            <ModalForm trigger={<><Icon name="clock" /> תזכורת פולואפ</>} title="תזכורת פולואפ – המשך טיפול" action={createTaskAction}>
              <input type="hidden" name="customerId" value={customer.id} />
              <input type="hidden" name="inquiryId" value={current?.id ?? ""} />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="תאריך ושעה"><input type="datetime-local" name="dueAt" className="input" required /></Field>
                <Field label="להעביר לנציג">
                  <select name="assigneeId" className="input" defaultValue={customer.ownerId ?? user.id}>{reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
                </Field>
              </div>
              <Field label="הערה מתוך הספריה">
                <select name="templateNote" className="input" defaultValue="">
                  <option value="">—</option>
                  {[...new Set(notes.map((n) => n.path))].map((p) => (
                    <optgroup key={p} label={p}>{notes.filter((n) => n.path === p).map((n) => <option key={n.id} value={n.body}>{n.title}</option>)}</optgroup>
                  ))}
                </select>
              </Field>
              <Field label="הערה חופשית"><textarea name="note" className="input" /></Field>
            </ModalForm>
            <Modal trigger={<><Icon name="message" /> שליחת מסר</>} title="שליחת מסר מיידית / מתוזמנת" wide>
              <MessageComposer action={sendMessageAction} customerId={customer.id} templates={templates} />
            </Modal>
          </div>
        </div>
      </div>

      {customer.mobile1 && <WaCollapse>{whatsappConversation}</WaCollapse>}

      <TabLinks
        active={tab}
        tabs={[
          { key: "overview", label: "ציר התקשרות", href: base },
          { key: "profile", label: "פרטים ואפיון", href: `${base}?tab=profile` },
          {
            key: "documents",
            label: <>מסמכים ({customer.orders.reduce((n, o) => n + o.documents.length, 0)}){pendingDocuments > 0 && <span className="ms-1"><Badge color="amber">{pendingDocuments} לבדיקה</Badge></span>}</>,
            href: `${base}?tab=documents`,
          },
          { key: "inquiries", label: `פניות (${customer.inquiries.length})`, href: `${base}?tab=inquiries` },
          { key: "WHATSAPP", label: `ווצאפ (${countType("WHATSAPP")})`, href: `${base}?tab=WHATSAPP` },
          { key: "SMS", label: `SMS (${countType("SMS")})`, href: `${base}?tab=SMS` },
          { key: "EMAIL", label: `מיילים (${countType("EMAIL")})`, href: `${base}?tab=EMAIL` },
          { key: "orders", label: `הזמנות (${customer.orders.length + customer.travels.length})`, href: `${base}?tab=orders` },
          { key: "lists", label: "רשימות ודיוור", href: `${base}?tab=lists` },
        ]}
      />

      {/* ── Overview / timeline ── */}
      {tab === "overview" && (
        <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
          <Card
            title="ציר התקשרות"
            actions={
              <div className="flex flex-wrap gap-1 text-xs">
                {[
                  ["all", "הכל"],
                  ["important", "⭐ מצומצם"],
                  ["CALL", "שיחות"],
                  ["NOTE", "הערות"],
                  ["WHATSAPP", "ווצאפ"],
                  ["EMAIL", "מייל"],
                  ["STATUS", "סטטוסים"],
                ].map(([k, l]) => (
                  <Link key={k} scroll={false} href={`${base}?view=${k}`} className={(sp.view ?? "all") === k ? "btn-primary btn-sm" : "btn-ghost btn-sm"}>{l}</Link>
                ))}
              </div>
            }
          >
            <Timeline items={timelineItems} />
          </Card>
          <div className="space-y-4">
            {customer.checkouts.length > 0 && (
              <Card title="הרשמה באתר שלא הושלמה">
                <ul className="space-y-2 text-sm">
                  {customer.checkouts.map((p) => <RegistrationDetails key={p.id} progress={p} endDate={regEnds.get(p.departureId ?? "")} />)}
                </ul>
              </Card>
            )}
            <Card title={`תזכורות פתוחות (${openTasks.length})`}>
              <div className="space-y-2">
                {openTasks.length === 0 && <Empty>אין תזכורות פתוחות</Empty>}
                {openTasks.map((t) => <TaskRow key={t.id} task={t} reps={repOpts} showCustomer={false} showAssignee />)}
              </div>
            </Card>
            {customer.outbound.length > 0 && (
              <Card title="הודעות מתוזמנות / שנכשלו">
                <ul className="space-y-2 text-sm">
                  {customer.outbound.map((m) => (
                    <li key={m.id} className="rounded-lg border border-zinc-200 p-2">
                      <div className="flex items-center gap-2 text-xs text-zinc-500">
                        <Badge color={m.status === "FAILED" ? "red" : "sky"}>{m.status === "FAILED" ? "נכשל" : "מתוזמן"}</Badge>
                        {labelOf([{ key: "WHATSAPP", label: "ווצאפ" }, { key: "SMS", label: "SMS" }, { key: "EMAIL", label: "מייל" }], m.channel)} · {formatDateTime(m.scheduledAt)}
                        {m.status === "SCHEDULED" && <span className="ms-auto"><ActionButton action={cancelOutbound} fields={{ id: m.id }} className="btn-ghost btn-sm" confirm="לבטל את השליחה?">ביטול</ActionButton></span>}
                      </div>
                      <div className="mt-1 line-clamp-3 whitespace-pre-wrap text-zinc-700">{m.body}</div>
                      {m.error && <div className="mt-1 text-xs text-red-600">{m.error}</div>}
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            <Card title="אפיון בקצרה" actions={<Link href={`${base}?tab=profile`} className="text-xs link">עריכה</Link>}>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-zinc-500">סוגי טיולים</dt><dd>{customer.tripTypes.map((t) => labelOf(TRIP_TYPES, t)).join(", ") || "—"}</dd>
                <dt className="text-zinc-500">דרגת מאמץ</dt><dd>{customer.effortLevels.map((t) => labelOf(EFFORT_LEVELS, t)).join(", ") || "—"}</dd>
                <dt className="text-zinc-500">לינה</dt><dd>{customer.accommodation.map((t) => labelOf(ACCOMMODATION, t)).join(", ") || "—"}</dd>
                <dt className="text-zinc-500">ספורט</dt><dd>{customer.aerobicSport || "—"}</dd>
                <dt className="text-zinc-500">שומר מסורת</dt><dd>{customer.observant == null ? "—" : customer.observant ? "כן" : "לא"}</dd>
                <dt className="text-zinc-500">עיסוק</dt><dd>{customer.occupation || "—"}</dd>
              </dl>
            </Card>
            <Card title="דיוור">
              <div className="flex flex-wrap gap-1.5">
                <Badge color={customer.consentWhatsapp ? "emerald" : "zinc"}>ווצאפ {customer.consentWhatsapp ? "✓" : "✗"}</Badge>
                <Badge color={customer.consentSms ? "emerald" : "zinc"}>SMS {customer.consentSms ? "✓" : "✗"}</Badge>
                <Badge color={customer.consentEmail ? "emerald" : "zinc"}>מייל {customer.consentEmail ? "✓" : "✗"}</Badge>
                {customer.blocked && <Badge color="red">חסום</Badge>}
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {customer.listMembers.map((m) => <Badge key={m.id} color="brand">{m.list.name}</Badge>)}
              </div>
            </Card>
            <Card title="לקוחות מקושרים (חברים / משפחה)">
              <ul className="space-y-1 text-sm">
                {links.length === 0 && <li className="text-zinc-500">אין</li>}
                {links.map((l) => (
                  <li key={l.id} className="flex items-center gap-2">
                    <Link href={`/customers/${l.c.id}`} className="link">{l.c.firstName} {l.c.lastName}</Link>
                    {l.relation && <span className="text-xs text-zinc-500">({l.relation})</span>}
                    <span className="ms-auto"><ActionButton action={unlinkCustomer} fields={{ linkId: l.id }} className="btn-ghost btn-sm text-zinc-400">×</ActionButton></span>
                  </li>
                ))}
              </ul>
              <div className="mt-2">
                <ModalForm trigger="+ קישור לקוח" triggerClass="btn-ghost btn-sm" title="קישור ללקוח אחר" action={linkCustomer} submitText="קישור">
                  <input type="hidden" name="customerId" value={customer.id} />
                  <Field label="מספר לקוח או טלפון"><input name="target" className="input" required /></Field>
                  <Field label="קשר (חבר, בן זוג, הורה…)"><input name="relation" className="input" /></Field>
                </ModalForm>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* ── Profile ── */}
      {tab === "profile" && (
        <div className="grid gap-4 xl:grid-cols-[1fr_1.4fr]">
          <div className="space-y-4">
            <Card title="פרטי איש קשר">
              <ActionForm action={updateContact} className="grid gap-3 sm:grid-cols-2" showSuccess>
                <input type="hidden" name="id" value={customer.id} />
                <Field label="מזהה לקוח"><input disabled value={customer.number} className="input" /></Field>
                <div />
                <Field label="שם פרטי"><input name="firstName" defaultValue={customer.firstName} className="input" required /></Field>
                <Field label="שם משפחה"><input name="lastName" defaultValue={customer.lastName} className="input" /></Field>
                <Field label="טלפון נייד 1"><input name="mobile1" defaultValue={customer.mobile1 ?? ""} className="input" dir="ltr" /></Field>
                <Field label="טלפון נייד 2"><input name="mobile2" defaultValue={customer.mobile2 ?? ""} className="input" dir="ltr" /></Field>
                <Field label="טלפון קווי"><input name="landline" defaultValue={customer.landline ?? ""} className="input" dir="ltr" /></Field>
                <Field label="תאריך לידה"><input type="date" name="birthDate" defaultValue={toDateInput(customer.birthDate)} className="input" /></Field>
                <Field label="מייל 1"><input name="email1" type="email" defaultValue={customer.email1 ?? ""} className="input" dir="ltr" /></Field>
                <Field label="מייל 2"><input name="email2" type="email" defaultValue={customer.email2 ?? ""} className="input" dir="ltr" /></Field>
                <Field label="כתובת" className="sm:col-span-2"><input name="address" defaultValue={customer.address ?? ""} className="input" /></Field>
                <Field label="ישוב"><input name="city" defaultValue={customer.city ?? ""} className="input" /></Field>
                <Field label="מיקוד"><input name="zip" defaultValue={customer.zip ?? ""} className="input" /></Field>
                <div className="sm:col-span-2 flex justify-end"><SubmitButton>שמירת פרטים</SubmitButton></div>
              </ActionForm>
            </Card>
            <Card title="פרטי נוסע ודרכון">
              <ActionForm action={updateTravelerDetails} className="grid gap-3 sm:grid-cols-2" showSuccess>
                <input type="hidden" name="id" value={customer.id} />
                <Field label="שם פרטי באנגלית (כמו בדרכון)"><input name="firstNameEn" defaultValue={customer.firstNameEn ?? ""} className="input" dir="ltr" /></Field>
                <Field label="שם משפחה באנגלית (כמו בדרכון)"><input name="lastNameEn" defaultValue={customer.lastNameEn ?? ""} className="input" dir="ltr" /></Field>
                <Field label="מין">
                  <select name="gender" defaultValue={customer.gender ?? ""} className="input"><option value="">—</option>{GENDERS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}</select>
                </Field>
                <Field label="אזרחות"><input name="citizenship" defaultValue={customer.citizenship ?? ""} className="input" list="citizenships" /></Field>
                <datalist id="citizenships"><option value="ישראלי" /><option value="אחר" /></datalist>
                <Field label="מספר דרכון"><input name="passportNumber" defaultValue={customer.passportNumber ?? ""} className="input" dir="ltr" /></Field>
                <Field label="מקום הנפקה"><input name="passportIssuePlace" defaultValue={customer.passportIssuePlace ?? ""} className="input" /></Field>
                <Field label="תאריך הנפקה"><input type="date" name="passportIssued" defaultValue={toDateInput(customer.passportIssued)} className="input" /></Field>
                <Field label="תוקף הדרכון" hint={customer.passportExpires && customer.passportExpires < new Date() ? "הדרכון פג תוקף" : undefined}>
                  <input type="date" name="passportExpires" defaultValue={toDateInput(customer.passportExpires)} className="input" />
                </Field>
                <Field label="העדפות מזון">
                  <select name="foodPreference" defaultValue={customer.foodPreference ?? ""} className="input">
                    <option value="">—</option>
                    {FOOD_PREFERENCES.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                    {customer.foodPreference && !FOOD_PREFERENCES.some((f) => f.key === customer.foodPreference) && <option value={customer.foodPreference}>{customer.foodPreference}</option>}
                  </select>
                </Field>
                <div />
                <Field label="רגישויות / מידע רפואי" className="sm:col-span-2"><textarea name="medicalNotes" defaultValue={customer.medicalNotes ?? ""} className="input" /></Field>
                <Field label="איש קשר לחירום – שם"><input name="emergencyName" defaultValue={customer.emergencyName ?? ""} className="input" /></Field>
                <Field label="איש קשר לחירום – טלפון"><input name="emergencyPhone" defaultValue={customer.emergencyPhone ?? ""} className="input" dir="ltr" /></Field>
                <p className="sm:col-span-2 text-xs text-zinc-400">מתעדכן אוטומטית מכל הרשמה לטיול שבה הלקוח/ה נוסע/ת. תאריך הלידה נמצא בפרטי איש הקשר.</p>
                <div className="sm:col-span-2 flex justify-end"><SubmitButton>שמירת פרטי נוסע</SubmitButton></div>
              </ActionForm>
            </Card>
            <Card title="מורשה דיוור בתפוצה רחבה">
              <ActionForm action={updateConsent} className="space-y-2" showSuccess>
                <input type="hidden" name="id" value={customer.id} />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="consentEmail" defaultChecked={customer.consentEmail} className="size-4 accent-brand-600" /> מורשה דיוור במייל</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="consentSms" defaultChecked={customer.consentSms} className="size-4 accent-brand-600" /> מורשה דיוור ב-SMS</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="consentWhatsapp" defaultChecked={customer.consentWhatsapp} className="size-4 accent-brand-600" /> מורשה דיוור בווצאפ רשמי</label>
                <label className="flex items-center gap-2 text-sm text-red-700"><input type="checkbox" name="blocked" defaultChecked={customer.blocked} className="size-4 accent-red-600" /> חסום (לא יישלחו אליו הודעות כלל)</label>
                <p className="text-xs text-zinc-400">השדות מתעדכנים אוטומטית מטפסי לידים ובוטים.</p>
                <div className="flex justify-end"><SubmitButton>שמירה</SubmitButton></div>
              </ActionForm>
            </Card>
            {user.role === "ADMIN" && (
              <Card title="ניהול">
                <ActionForm action={deleteCustomer}>
                  <input type="hidden" name="id" value={customer.id} />
                  <SubmitButton className="btn-danger" confirm="מחיקת הלקוח תמחק את כל ההיסטוריה שלו לצמיתות. להמשיך?">מחיקת לקוח</SubmitButton>
                </ActionForm>
              </Card>
            )}
          </div>
          <Card title="אפיון ומיון">
            <ActionForm action={updateProfile} className="grid gap-4 sm:grid-cols-2" showSuccess>
              <input type="hidden" name="id" value={customer.id} />
              <Field label="מיון">
                <select name="sorted" defaultValue={customer.sorted ? "yes" : "no"} className="input"><option value="yes">ממוינים</option><option value="no">לא ממוינים</option></select>
              </Field>
              <Field label="מאיזה ישוב בארץ?"><input name="hometown" defaultValue={customer.hometown ?? ""} className="input" /></Field>
              <Field label="שנת לידה" hint={age != null ? `גיל: ${age}` : undefined}>
                <select name="birthYear" defaultValue={customer.birthYear ?? ""} className="input">
                  <option value="">—</option>
                  {Array.from({ length: 90 }, (_, i) => new Date().getFullYear() - 5 - i).map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </Field>
              <Field label="קבוצת גיל" hint="נקבעת אוטומטית לפי שנת הלידה, אלא אם נבחרה ידנית">
                <select name="ageGroup" defaultValue={customer.ageGroupManual ? customer.ageGroup : "AUTO"} className="input">
                  <option value="AUTO">אוטומטי ({labelOf(AGE_GROUPS, customer.ageGroupManual ? "UNSET" : customer.ageGroup)})</option>
                  {AGE_GROUPS.filter((a) => a.key !== "UNSET").map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
                </select>
              </Field>
              <Field label="באיזה מסלולים משמעותיים טיילת לאחרונה ומתי?" className="sm:col-span-2"><textarea name="recentTrails" defaultValue={customer.recentTrails ?? ""} className="input" /></Field>
              <Field label="אתה עושה ספורט אירובי? מה, באיזו תדירות?" className="sm:col-span-2"><textarea name="aerobicSport" defaultValue={customer.aerobicSport ?? ""} className="input" /></Field>
              <Field label="היית בטיול מאורגן עם קבוצה?" className="sm:col-span-2"><textarea name="organizedTripBefore" defaultValue={customer.organizedTripBefore ?? ""} className="input" /></Field>
              <Field label="איזה סוג טיולים אתה אוהב / מתאים?" className="sm:col-span-2"><CheckGroup name="tripTypes" options={TRIP_TYPES} values={customer.tripTypes} /></Field>
              <Field label="תנאי לינה – מה הכי מתאים לך?" className="sm:col-span-2"><CheckGroup name="accommodation" options={ACCOMMODATION} values={customer.accommodation} /></Field>
              <Field label="דרגת מאמץ" className="sm:col-span-2"><CheckGroup name="effortLevels" options={EFFORT_LEVELS} values={customer.effortLevels} columns={3} /></Field>
              <Field label="רכיבה על בעלי חיים"><CheckGroup name="animalRiding" options={ANIMAL_RIDING} values={customer.animalRiding} columns={1} /></Field>
              <Field label="ים, שנורקלינג וצלילה"><CheckGroup name="seaActivities" options={SEA_ACTIVITIES} values={customer.seaActivities} columns={1} /></Field>
              <Field label="שומר מסורת?">
                <select name="observant" defaultValue={customer.observant == null ? "" : customer.observant ? "yes" : "no"} className="input"><option value="">—</option><option value="yes">כן</option><option value="no">לא</option></select>
              </Field>
              <Field label="במה עוסק?"><input name="occupation" defaultValue={customer.occupation ?? ""} className="input" /></Field>
              <div className="sm:col-span-2 flex justify-end"><SubmitButton>שמירת אפיון</SubmitButton></div>
            </ActionForm>
          </Card>
        </div>
      )}

      {/* ── Inquiries ── */}
      {tab === "inquiries" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <ModalForm trigger="+ פניה חדשה" triggerClass="btn-primary" title="פתיחת פניה חדשה" action={openInquiry}>
              <input type="hidden" name="customerId" value={customer.id} />
              <Field label="מקור"><Select name="source" options={LEAD_SOURCES} defaultValue="PHONE" /></Field>
              <Field label="טיול">
                <select name="tripId" className="input" defaultValue=""><option value="">—</option>{trips.map((t) => <option key={t.id} value={t.id}>{t.internalName}</option>)}</select>
              </Field>
              <Field label="הערה"><textarea name="message" className="input" /></Field>
            </ModalForm>
          </div>
          {customer.inquiries.map((inq) => (
            <Card
              key={inq.id}
              title={<span className="flex flex-wrap items-center gap-2">פניה מ-{formatDate(inq.createdAt)} <StatusBadge status={inq.status} withStage /> <FreshnessBadge createdAt={inq.createdAt} /></span>}
              actions={<span className="text-xs text-zinc-500">{labelOf(LEAD_SOURCES, inq.source)}{inq.sourceDetail ? ` · ${inq.sourceDetail}` : ""} · {inq.owner?.name ?? "ללא נציג"}</span>}
            >
              {inq.message && <p className="mb-3 rounded-lg bg-zinc-50 p-2 text-sm">{inq.message}</p>}
              <ActionForm action={updateInquiryFields} className="grid gap-4 md:grid-cols-2" showSuccess>
                <input type="hidden" name="inquiryId" value={inq.id} />
                <Field label="מתעניין ומתאים למוצרים / טיולים" className="md:col-span-2">
                  <CheckGroup name="tripIds" options={trips.map((t) => ({ key: t.id, label: t.internalName }))} values={inq.trips.map((t) => t.id)} columns={3} />
                </Field>
                <Field label="מתעניינים ביעדים" className="md:col-span-2"><CheckGroup name="destinations" options={DESTINATIONS} values={inq.destinations} columns={3} /></Field>
                <Field label="איך שמעת עלינו?" className="md:col-span-2"><CheckGroup name="howHeard" options={HOW_HEARD} values={inq.howHeard} columns={3} /></Field>
                <Field label="המחיר אפשרי לך?"><textarea name="priceOk" defaultValue={inq.priceOk ?? ""} className="input" /></Field>
                <Field label="למתי מכוון?"><textarea name="targetTime" defaultValue={inq.targetTime ?? ""} className="input" /></Field>
                <Field label="מתעניינים נוספים? חברים / משפחה / חוג"><textarea name="moreInterested" defaultValue={inq.moreInterested ?? ""} className="input" /></Field>
                <Field label="היית ביעד? איפה? מתי?"><textarea name="beenToDestination" defaultValue={inq.beenToDestination ?? ""} className="input" /></Field>
                <Field label="בטיולי משפחות: מספר ילדים"><input name="kidsCount" defaultValue={inq.kidsCount ?? ""} className="input" /></Field>
                <Field label="טווח גילאי ילדים"><input name="kidsAges" defaultValue={inq.kidsAges ?? ""} className="input" /></Field>
                <Field label="קהל משפחתי" className="md:col-span-2"><CheckGroup name="familyAudience" options={FAMILY_AUDIENCE} values={inq.familyAudience} columns={3} /></Field>
                <Field label="תאריכים מתאימים – חודשים"><input name="suitableMonths" defaultValue={inq.suitableMonths ?? ""} className="input" /></Field>
                <Field label="חגים וכדומה"><input name="holidays" defaultValue={inq.holidays ?? ""} className="input" /></Field>
                <Field label="תאריכי טיולים ספציפיים" className="md:col-span-2"><input name="specificDates" defaultValue={inq.specificDates ?? ""} className="input" /></Field>
                <div className="md:col-span-2 flex justify-end"><SubmitButton>שמירת פרטי פניה</SubmitButton></div>
              </ActionForm>
            </Card>
          ))}
          {customer.inquiries.length === 0 && <Empty>אין פניות</Empty>}
        </div>
      )}

      {/* ── Channel panes ── */}
      {tab === "WHATSAPP" && <Card title="חלונית ווצאפ">{whatsappConversation}</Card>}
      {(tab === "SMS" || tab === "EMAIL") && (
        <Card title={tab === "SMS" ? "חלונית SMS" : "תיבת מייל מסונכרנת"}>
          <div className="max-h-[55vh] overflow-y-auto rounded-xl bg-[#efeae2]/50 p-3">
            <ChatPane items={customer.interactions} channel={tab} />
          </div>
          <div className="mt-3 border-t border-zinc-100 pt-3">
            <MessageComposer action={sendMessageAction} customerId={customer.id} templates={templates} defaultChannel={tab} fixedChannel compact />
          </div>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-xs text-zinc-500">רישום ידני של הודעה נכנסת מהלקוח</summary>
            <ActionForm action={logInbound} className="mt-2 flex gap-2" resetOnSuccess>
              <input type="hidden" name="customerId" value={customer.id} />
              <input type="hidden" name="channel" value={tab} />
              <input name="body" className="input" placeholder="תוכן ההודעה שהתקבלה…" />
              <SubmitButton className="btn-secondary">רישום</SubmitButton>
            </ActionForm>
          </details>
        </Card>
      )}

      {/* ── Documents ── */}
      {tab === "documents" && (
        <div className="space-y-4">
          {customer.orders.length === 0 && (
            <Card title="מסמכים">
              <p className="mb-3 text-sm text-zinc-600">כדי לקבל מהלקוח צילום דרכון, טופס תיאום ציפיות וביטוח נסיעות צריך קודם הזמנה לטיול. אחרי שתיווצר הזמנה יופיעו כאן קישור ההעלאה והקבצים.</p>
              {newOrderForm}
            </Card>
          )}
          {customer.orders.map((o) => (
            <Card key={o.id} title={<span className="flex flex-wrap items-center gap-2">{o.departure.trip.internalName} · {formatDate(o.departure.startDate)} · הזמנה #{o.number} <Badge color={o.status === "CANCELED" ? "red" : o.status === "COMPLETED" ? "violet" : o.status === "PENDING" ? "amber" : "emerald"}>{labelOf(ORDER_STATUSES, o.status)}</Badge></span>}>
              <OrderDocuments order={o} />
            </Card>
          ))}
          {customer.travels.length > 0 && (
            <Card title="נוסע/ת בהזמנות של לקוחות אחרים">
              <p className="mb-2 text-sm text-zinc-600">המסמכים של הטיולים האלה נמצאים בכרטיס של מי שהזמין:</p>
              <ul className="space-y-1 text-sm">
                {customer.travels.map((t) => (
                  <li key={t.id}>
                    {t.order.departure.trip.internalName} · {formatDate(t.order.departure.startDate)} · <Link href={`/customers/${t.order.customerId}?tab=documents`} className="link">{t.order.customer.firstName} {t.order.customer.lastName}</Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      {/* ── Orders ── */}
      {tab === "orders" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            {newOrderForm}
          </div>
          {customer.orders.length === 0 && customer.travels.length === 0 && <Empty>אין הזמנות ללקוח</Empty>}
          {customer.travels.length > 0 && (
            <Card title={`נוסע/ת בהזמנות של לקוחות אחרים (${customer.travels.length})`}>
              <ul className="space-y-2 text-sm">
                {customer.travels.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-2 rounded-md bg-zinc-50 px-2 py-1.5">
                    <span className="font-medium">{t.order.departure.trip.internalName} · {formatDate(t.order.departure.startDate)}</span>
                    <Badge color={t.order.status === "CANCELED" ? "red" : t.order.status === "PENDING" ? "amber" : "emerald"}>{labelOf(ORDER_STATUSES, t.order.status)}</Badge>
                    <span className="text-zinc-500">
                      הזמנה #{t.order.number} של <Link href={`/customers/${t.order.customerId}?tab=orders`} className="link">{t.order.customer.firstName} {t.order.customer.lastName}</Link>
                    </span>
                    {t.roomNo != null && <span className="text-xs text-zinc-500">חדר {t.roomNo}</span>}
                    {t.order.status !== "CANCELED" && passportProblem(t.passportExpires, t.order.departure.startDate) && <Badge color="red">{passportProblem(t.passportExpires, t.order.departure.startDate)}</Badge>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {customer.orders.map((o) => {
            return (
              <Card
                key={o.id}
                title={<span className="flex flex-wrap items-center gap-2">הזמנה #{o.number} · {o.departure.trip.internalName} · {formatDate(o.departure.startDate)} <Badge color={o.status === "CANCELED" ? "red" : o.status === "COMPLETED" ? "violet" : o.status === "PENDING" ? "amber" : "emerald"}>{labelOf(ORDER_STATUSES, o.status)}</Badge></span>}
                actions={<span className="text-xs text-zinc-500">{labelOf(ORDER_CHANNELS, o.channel)} · {formatDate(o.createdAt)}</span>}
              >
                <div>
                  <ActionForm action={updateOrderAction} className="grid gap-3 sm:grid-cols-3" showSuccess>
                    <input type="hidden" name="orderId" value={o.id} />
                    <Field label="משתתפים"><input disabled value={o.participants} className="input" /></Field>
                    <Field label="סכום (₪)"><input name="totalAmount" defaultValue={o.totalAmount} className="input" /></Field>
                    <Field label="שולם (₪)" hint={o.paidAmount < o.totalAmount ? `יתרה: ₪${(o.totalAmount - o.paidAmount).toLocaleString("he-IL")}` : "שולם במלואו"}><input name="paidAmount" defaultValue={o.paidAmount} className="input" /></Field>
                    <Field label="סטטוס" className="sm:col-span-3"><Select name="status" options={ORDER_STATUSES} defaultValue={o.status} /></Field>
                    <Field label="שמות המשתתפים" className="sm:col-span-3"><textarea name="participantNames" defaultValue={o.participantNames ?? ""} className="input" /></Field>
                    <Field label="בקשות מיוחדות" className="sm:col-span-3"><textarea name="specialRequests" defaultValue={o.specialRequests ?? ""} className="input" /></Field>
                    <div className="sm:col-span-3 flex justify-end"><SubmitButton className="btn-secondary">עדכון הזמנה</SubmitButton></div>
                  </ActionForm>
                  <Link href={`${base}?tab=documents`} className="link text-sm">מסמכים וקישור העלאה ללקוח ({o.documents.length})</Link>
                </div>
                {o.travelers.length > 0 && (
                  <div className="mt-4 border-t border-zinc-100 pt-3">
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold">
                      נוסעים ({o.travelers.length})
                      {o.flightBooking && <Badge color={o.flightBooking === "US" ? "amber" : undefined}>{labelOf(FLIGHT_BOOKING, o.flightBooking)}</Badge>}
                      {o.status !== "CANCELED" && o.travelers.some((t) => passportProblem(t.passportExpires, o.departure.startDate)) && <Badge color="red">בעיית תוקף דרכון</Badge>}
                    </div>
                    <TravelersTable travelers={o.travelers} tripStart={o.departure.startDate} currentCustomerId={customer.id} />
                  </div>
                )}
                {(o.payments.length > 0 || (payEnabled && o.status !== "CANCELED")) && (
                  <div className="mt-4 border-t border-zinc-100 pt-3">
                    <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                      תשלום באשראי
                      {payEnabled && o.status !== "CANCELED" && (
                        <span className="ms-auto">
                          <ModalForm trigger="+ קישור תשלום" triggerClass="btn-secondary btn-sm" title={`קישור תשלום להזמנה #${o.number}`} action={createPaymentLinkAction} submitText="יצירת קישור">
                            <input type="hidden" name="orderId" value={o.id} />
                            <div className="grid gap-3 sm:grid-cols-2">
                              <Field label={`סכום לחיוב (${o.departure.currency})`}><input name="amount" className="input" inputMode="numeric" required defaultValue={Math.max(o.totalAmount - o.paidAmount, 0) || ""} /></Field>
                              <Field label="מקסימום תשלומים"><input type="number" name="maxPayments" className="input" min={1} max={36} defaultValue={1} /></Field>
                            </div>
                            <Field label="תיאור בעמוד התשלום ובחשבונית" hint="ריק = שם הטיול ומספר ההזמנה"><input name="description" className="input" maxLength={100} /></Field>
                          </ModalForm>
                        </span>
                      )}
                    </div>
                    <ul className="space-y-1 text-sm">
                      {o.payments.map((p) => {
                        const wa = whatsappLink(customer.mobile1 ?? customer.mobile2);
                        const msg = `שלום ${customer.firstName}, לתשלום עבור ${p.description} (${o.departure.currency}${p.amount.toLocaleString("he-IL")}): ${p.url}`;
                        return (
                          <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-md bg-zinc-50 px-2 py-1">
                            <Badge color={p.status === "PAID" ? "emerald" : "amber"}>{p.status === "PAID" ? "שולם" : "ממתין לתשלום"}</Badge>
                            <span className="font-medium">{o.departure.currency}{p.amount.toLocaleString("he-IL")}</span>
                            {p.maxPayments > 1 && <span className="text-xs text-zinc-500">עד {p.maxPayments} תשלומים</span>}
                            {p.status === "PAID" ? (
                              <span className="text-xs text-zinc-500">
                                {p.paidAt && formatDateTime(p.paidAt)}
                                {p.cardLast4 && ` · ****${p.cardLast4}`}
                                {p.numPayments && p.numPayments > 1 ? ` · ${p.numPayments} תשלומים` : ""}
                              </span>
                            ) : (
                              <span className="text-xs text-zinc-400">נוצר {formatDate(p.createdAt)}{p.lastError && <span className="text-red-600"> · ניסיון אחרון נכשל: {p.lastError}</span>}</span>
                            )}
                            <span className="ms-auto flex items-center gap-1">
                              {p.documentUrl && <a href={p.documentUrl} target="_blank" rel="noreferrer" className="btn-ghost btn-sm">קבלה{p.documentNum ? ` ${p.documentNum}` : ""}</a>}
                              {p.status !== "PAID" && (
                                <>
                                  <CopyButton text={p.url} label="העתקת קישור" />
                                  {wa && <a href={`${wa}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">וואטסאפ</a>}
                                </>
                              )}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* ── Lists ── */}
      {tab === "lists" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="רשימות">
            <ul className="mb-3 space-y-1">
              {customer.listMembers.length === 0 && <li className="text-sm text-zinc-500">הלקוח אינו רשום לאף רשימה</li>}
              {customer.listMembers.map((m) => (
                <li key={m.id} className="flex items-center gap-2 text-sm">
                  <Link href={`/lists/${m.listId}`} className="link">{m.list.name}</Link>
                  {m.list.autoKey && <Badge color="violet">אוטומטית</Badge>}
                  <span className="text-xs text-zinc-400">{formatDate(m.addedAt)}</span>
                  <span className="ms-auto"><ActionButton action={removeCustomerFromList} fields={{ customerId: customer.id, listId: m.listId }} className="btn-ghost btn-sm">הסרה</ActionButton></span>
                </li>
              ))}
            </ul>
            <ActionForm action={addCustomerToList} className="flex gap-2">
              <input type="hidden" name="customerId" value={customer.id} />
              <select name="listId" className="input" defaultValue="">
                <option value="">הוספה לרשימה…</option>
                {lists.filter((l) => !customer.listMembers.some((m) => m.listId === l.id)).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <SubmitButton className="btn-secondary">הוספה</SubmitButton>
            </ActionForm>
          </Card>
          <Card title="סדרות מסרים אוטומטיות">
            <ul className="space-y-1 text-sm">
              {customer.enrollments.length === 0 && <li className="text-zinc-500">לא רשום לסדרות</li>}
              {customer.enrollments.map((e) => (
                <li key={e.id} className="flex items-center gap-2">
                  <Link href={`/sequences/${e.sequenceId}`} className="link">{e.sequence.name}</Link>
                  <Badge color={e.status === "ACTIVE" ? "emerald" : e.status === "COMPLETED" ? "violet" : "zinc"}>{e.status === "ACTIVE" ? "פעיל" : e.status === "COMPLETED" ? "הושלם" : "נעצר"}</Badge>
                  {e.status === "ACTIVE" && e.nextRunAt && <span className="text-xs text-zinc-500">שלב {e.nextPosition + 1} · {formatDateTime(e.nextRunAt)}</span>}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

    </div>
    </WaPanelProvider>
  );
}
