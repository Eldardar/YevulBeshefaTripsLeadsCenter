import type { CheckoutProgress } from "@prisma/client";
import { FLIGHT_BOOKING, ROOM_LEVELS, labelOf } from "@/lib/constants";
import { ROOM_SIZES, travelersFromWooMeta } from "@/lib/travelers";
import { formatDate, relativeTime } from "@/lib/time";

// The website's steps. A step's fields are filled in once the visitor has moved past it; until then the
// form only holds its defaults (first food, single room…), which would read as the customer's choices.
const TRAVELERS_STEP = 2;
const ROOMS_STEP = 3;
const FLIGHTS_STEP = 4;

// The date the visitor chose on the website, with the return date when the CRM has that departure
export const registrationDates = (departureDate: string, endDate?: Date | null) => `יציאה ${departureDate.replace(/\//g, ".")}${endDate ? ` · חזרה ${formatDate(endDate)}` : ""}`;

// An unfinished website registration: the trip, where it stopped and what was filled in on the way
export function RegistrationDetails({ progress: p, endDate }: { progress: CheckoutProgress; endDate?: Date | null }) {
  const data = p.data && typeof p.data === "object" && !Array.isArray(p.data) ? (p.data as Record<string, unknown>) : {};
  const w = travelersFromWooMeta([
    ...Object.entries(data).map(([key, value]) => ({ key, value })),
    // The form's own name for what the order saves as passengers_in_room
    ...(data.passengers_in_room ? [] : [{ key: "passengers_in_room", value: data.select_passenger_room }]),
  ]);
  const past = (step: number) => p.step > step;
  return (
    <li className="rounded-lg border border-amber-200 bg-amber-50 p-2">
      <div className="font-medium">{p.tripName || "טיול"}</div>
      {p.departureDate && <div className="text-sm">{registrationDates(p.departureDate, endDate)}</div>}
      <div className="text-xs text-zinc-600">
        נעצר/ה ב: {p.stepLabel || `שלב ${p.step}`} · עודכן {relativeTime(p.updatedAt)}
        {p.followUpAt && " · נפתחה תזכורת פולואפ"}
      </div>
      {(w.emergencyName || w.emergencyPhone) && (
        <div className="mt-2 text-xs">
          <span className="text-zinc-500">איש קשר לחירום: </span>
          {w.emergencyName} <span dir="ltr">{w.emergencyPhone}</span>
        </div>
      )}
      {past(TRAVELERS_STEP) ? (
        <ul className="mt-2 space-y-2 border-t border-amber-200 pt-2 text-xs">
          {w.travelers.map((t, i) => (
            <li key={i}>
              <div className="font-medium">נוסע/ת {i + 1}: {t.firstName} {t.lastName}</div>
              <div><span className="text-zinc-500">מזון: </span>{t.food ?? "—"}</div>
              <div><span className="text-zinc-500">רפואי: </span>{t.medical ?? "—"}</div>
              {t.note && <div><span className="text-zinc-500">הערה: </span>{t.note}</div>}
              {past(ROOMS_STEP) && t.roomNo != null && (
                <div>
                  <span className="text-zinc-500">חדר {t.roomNo}: </span>
                  {[ROOM_SIZES.find((r) => r.key === t.roomSize)?.label, t.roomLevel && labelOf(ROOM_LEVELS, t.roomLevel)].filter(Boolean).join(" · ")}
                </div>
              )}
              {past(FLIGHTS_STEP) && (t.flightClass || t.baggage || t.flightMeal || t.flightCancellation) && (
                <div>
                  <span className="text-zinc-500">טיסה: </span>
                  {[t.flightClass && `${t.flightClass}${t.windowSeat ? " (חלון)" : ""}`, t.baggage, t.flightCancellation && `ביטול: ${t.flightCancellation}`, t.flightMeal && `ארוחה: ${t.flightMeal}`].filter(Boolean).join(" · ")}
                </div>
              )}
            </li>
          ))}
          {past(FLIGHTS_STEP) && w.flightBooking && <li><span className="text-zinc-500">הזמנת טיסות: </span>{labelOf(FLIGHT_BOOKING, w.flightBooking)}</li>}
          <li className="text-zinc-500">פרטי הדרכון מגיעים רק עם ההזמנה.</li>
        </ul>
      ) : (
        <div className="mt-2 text-xs text-zinc-500">פרטי המטיילים, החדרים והטיסות עוד לא נשלחו.</div>
      )}
    </li>
  );
}
