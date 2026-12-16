import Link from "next/link";
import type { OrderTraveler } from "@prisma/client";
import { GENDERS, ROOM_LEVELS, labelOf } from "@/lib/constants";
import { ROOM_SIZES } from "@/lib/travelers";
import { formatDate, addDays } from "@/lib/time";
import { Badge } from "@/components/ui";

// A passport must be valid at least 6 months after the trip starts
export function passportProblem(expires: Date | null | undefined, tripStart: Date): string | null {
  if (!expires) return null;
  if (expires < tripStart) return "פג תוקף לפני הטיול";
  if (expires < addDays(tripStart, 182)) return "בתוקף פחות מ-6 חודשים מהיציאה";
  return null;
}

const dash = (v: string | null | undefined) => v || "—";

export function TravelersTable({ travelers, tripStart, currentCustomerId }: { travelers: OrderTraveler[]; tripStart: Date; currentCustomerId?: string }) {
  if (travelers.length === 0) return null;
  const hasPassport = travelers.some((t) => t.passportNumber);
  const hasRooms = travelers.some((t) => t.roomNo != null);
  const hasFlights = travelers.some((t) => t.flightClass || t.baggage || t.flightCancellation || t.flightMeal);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-right text-xs text-zinc-500">
            <th className="p-1.5 font-medium">נוסע/ת</th>
            {hasPassport && <th className="p-1.5 font-medium">דרכון</th>}
            <th className="p-1.5 font-medium">מזון / רפואי</th>
            {hasRooms && <th className="p-1.5 font-medium">חדר</th>}
            {hasFlights && <th className="p-1.5 font-medium">טיסה</th>}
            <th className="p-1.5 font-medium">הערות</th>
          </tr>
        </thead>
        <tbody>
          {travelers.map((t) => {
            const problem = passportProblem(t.passportExpires, tripStart);
            const name = `${t.firstName} ${t.lastName}`.trim();
            return (
              <tr key={t.id} className="border-t border-zinc-100 align-top">
                <td className="p-1.5">
                  {t.customerId && t.customerId !== currentCustomerId ? <Link href={`/customers/${t.customerId}`} className="link font-medium">{name}</Link> : <span className="font-medium">{name}</span>}
                  {(t.firstNameEn || t.lastNameEn) && <div className="text-xs text-zinc-500" dir="ltr">{t.firstNameEn} {t.lastNameEn}</div>}
                  <div className="text-xs text-zinc-500">
                    {[t.gender && labelOf(GENDERS, t.gender), t.birthDate && `נולד/ה ${formatDate(t.birthDate)}`].filter(Boolean).join(" · ")}
                  </div>
                </td>
                {hasPassport && (
                  <td className="p-1.5">
                    {t.passportNumber ? (
                      <>
                        <span dir="ltr">{t.passportNumber}</span>
                        <div className="text-xs text-zinc-500">
                          {[t.citizenship, t.passportIssuePlace, t.passportIssued && `הונפק ${formatDate(t.passportIssued)}`, t.passportExpires && `בתוקף עד ${formatDate(t.passportExpires)}`].filter(Boolean).join(" · ")}
                        </div>
                        {problem && <Badge color="red">{problem}</Badge>}
                      </>
                    ) : "—"}
                  </td>
                )}
                <td className="p-1.5">
                  {dash(t.food)}
                  {t.medical && <div className="text-xs text-red-700">{t.medical}</div>}
                </td>
                {hasRooms && (
                  <td className="p-1.5">
                    {t.roomNo != null ? (
                      <>
                        חדר {t.roomNo}
                        <div className="text-xs text-zinc-500">
                          {[ROOM_SIZES.find((r) => r.key === t.roomSize)?.label, t.roomLevel && labelOf(ROOM_LEVELS, t.roomLevel), t.findRoommate && "מבקש/ת שותף/ה לחדר"].filter(Boolean).join(" · ")}
                        </div>
                      </>
                    ) : "—"}
                  </td>
                )}
                {hasFlights && (
                  <td className="p-1.5 text-xs">
                    {[t.flightClass && `${t.flightClass}${t.windowSeat ? " (חלון)" : ""}`, t.baggage, t.flightCancellation && `ביטול: ${t.flightCancellation}`, t.flightMeal && `ארוחה: ${t.flightMeal}`].filter(Boolean).join(" · ") || "—"}
                  </td>
                )}
                <td className="p-1.5 text-xs">{dash(t.note)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
