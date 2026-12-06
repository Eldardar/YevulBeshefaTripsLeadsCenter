import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/time";
import { formatPhone } from "@/lib/phone";
import { Card, Empty, PageHeader } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { mergeCustomers } from "@/app/actions/admin";

export const metadata = { title: "מיזוג כפילויות" };

type C = { id: string; number: number; firstName: string; lastName: string; mobile1: string | null; email1: string | null; createdAt: Date; phoneKeys: string[]; emailKeys: string[] };

// Groups customers sharing a phone, an email, or an identical full name
function findGroups(cs: C[]) {
  const parent = new Map(cs.map((c) => [c.id, c.id]));
  const find = (x: string): string => (parent.get(x) === x ? x : find(parent.get(x)!));
  const union = (a: string, b: string) => parent.set(find(a), find(b));
  const reasons = new Map<string, Set<string>>();
  const index = (key: string, c: C, reason: string) => {
    const k = `${reason}:${key}`;
    if (!seen.has(k)) seen.set(k, c.id);
    else {
      union(seen.get(k)!, c.id);
      for (const id of [seen.get(k)!, c.id]) (reasons.get(id) ?? reasons.set(id, new Set()).get(id)!).add(reason);
    }
  };
  const seen = new Map<string, string>();
  for (const c of cs) {
    c.phoneKeys.forEach((p) => index(p, c, "טלפון זהה"));
    c.emailKeys.forEach((e) => index(e, c, "מייל זהה"));
    if (c.lastName) index(`${c.firstName.trim()} ${c.lastName.trim()}`, c, "שם זהה");
  }
  const groups = new Map<string, C[]>();
  for (const c of cs) {
    const r = find(c.id);
    groups.set(r, [...(groups.get(r) ?? []), c]);
  }
  return [...groups.values()].filter((g) => g.length > 1).map((g) => ({ members: g.sort((a, b) => a.number - b.number), reasons: [...new Set(g.flatMap((c) => [...(reasons.get(c.id) ?? [])]))] }));
}

export default async function DuplicatesPage() {
  await requireAdmin();
  const cs = await db.customer.findMany({ select: { id: true, number: true, firstName: true, lastName: true, mobile1: true, email1: true, createdAt: true, phoneKeys: true, emailKeys: true } });
  const groups = findGroups(cs);
  return (
    <div>
      <PageHeader title="מיזוג כפילויות" subtitle="המערכת מאתרת אנשי קשר דומים (טלפון, מייל או שם זהים) ומציעה למזג ביניהם. המיזוג מעביר פניות, היסטוריה, הזמנות ורשימות אל הכרטיס הוותיק." />
      {groups.length === 0 ? <Empty>לא נמצאו כפילויות 🎉</Empty> : (
        <div className="space-y-3">
          {groups.map((g, i) => {
            const target = g.members[0];
            return (
              <Card key={i} title={`קבוצה ${i + 1} · ${g.reasons.join(", ")}`}>
                <table className="table">
                  <tbody>
                    {g.members.map((c) => (
                      <tr key={c.id}>
                        <td className="text-zinc-400">#{c.number}</td>
                        <td><Link href={`/customers/${c.id}`} className="link">{c.firstName} {c.lastName}</Link></td>
                        <td dir="ltr" className="text-right">{formatPhone(c.mobile1)}</td>
                        <td className="text-xs">{c.email1}</td>
                        <td className="text-xs text-zinc-500">{formatDate(c.createdAt)}</td>
                        <td>
                          {c.id === target.id ? <span className="text-xs text-brand-700">כרטיס יעד</span> : (
                            <ActionButton action={mergeCustomers} fields={{ targetId: target.id, sourceId: c.id }} confirm={`למזג את #${c.number} לתוך #${target.number}? לא ניתן לבטל.`}>מיזוג לתוך #{target.number}</ActionButton>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
