"use client";

import { useMemo, useState, useTransition, type ReactNode } from "react";
import { submitCheckout } from "@/app/actions/checkout";
import {
  FOODS,
  MAX_PAX,
  ROOM_SIZES,
  checkStep,
  emptyFlightPick,
  emptyPassenger,
  levelsFor,
  quote,
  sizesFor,
  stepsFor,
  type Agreement,
  type Buyer,
  type CheckoutConfig,
  type CheckoutInput,
  type FlightPick,
  type Passenger,
  type RoomPick,
} from "@/lib/checkout";

const ORDINAL = ["אחד", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שביעי", "שמיני", "תשיעי", "עשירי"];

type Props = {
  departureId: string;
  config: CheckoutConfig;
  agreements: Agreement[];
  tripName: string;
  price: number;
  currency: string;
  termsUrl: string;
  summaryHtml: string;
};

const money = (n: number, cur: string) => `${n.toLocaleString("he-IL")} ${cur}`;

function Input({ label, value, onChange, type = "text", optional, ltr }: { label: ReactNode; value: string; onChange: (v: string) => void; type?: string; optional?: boolean; ltr?: boolean }) {
  return (
    <div className="form-group">
      <label>
        {label} {optional ? <span className="optionl red">(אופציונלי)</span> : <span>(שדה חובה)</span>}
      </label>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} className="form-control" dir={ltr ? "ltr" : undefined} />
    </div>
  );
}

function Accordion({ title, open, onToggle, onRemove, children }: { title: string; open: boolean; onToggle: () => void; onRemove?: () => void; children: ReactNode }) {
  return (
    <li className="list-item">
      <div className={`accordion_head${open ? " active" : ""}`} onClick={onToggle} role="button">
        <span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/site/images/arrow_accordion.svg" alt="" />
        </span>
        <h3>{title}</h3>
        {onRemove && (
          <a
            href="#"
            className="remove-traveler"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onRemove();
            }}
          >
            מחק
          </a>
        )}
        <div className={`plus-minus-toggle${open ? "" : " collapsed"}`} />
      </div>
      {open && <div className="accordion_body" style={{ display: "block" }}>{children}</div>}
    </li>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <div className="form-group form-group-checkbox custom-check">
      <label>
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> <span>{children}</span>
      </label>
    </div>
  );
}

export function CheckoutForm({ departureId, config: c, agreements, tripName, price, currency, termsUrl, summaryHtml }: Props) {
  const steps = useMemo(() => stepsFor(c), [c]);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [startedAt] = useState(() => Date.now());
  const [website, setWebsite] = useState("");
  const [pending, start] = useTransition();
  const [done, setDone] = useState<{ orderNumber: number } | null>(null);

  const [buyer, setBuyer] = useState<Buyer>({ firstName: "", lastName: "", phone: "", email: "", homePhone: "", email2: "", emergencyName: "", emergencyPhone: "" });
  const [passengers, setPassengers] = useState<Passenger[]>([emptyPassenger()]);
  const [openPax, setOpenPax] = useState(0);
  const [rooms, setRooms] = useState<RoomPick[]>([]);
  const [openRoom, setOpenRoom] = useState(0);
  const [flights, setFlights] = useState<FlightPick[]>([emptyFlightPick()]);
  const [agreed, setAgreed] = useState<boolean[]>(() => agreements.map((a) => a.checked));
  const [terms, setTerms] = useState(false);
  const [flightBooking, setFlightBooking] = useState("SELF");

  const input: CheckoutInput = { buyer, passengers, rooms, flights, flightBooking, agreements: agreed, terms };
  const q = quote(c, price, tripName, passengers.length, c.hotel ? rooms : [], flights.slice(0, passengers.length));
  const name = (i: number) => `${passengers[i]?.firstName ?? ""} ${passengers[i]?.lastName ?? ""}`.trim() || `נוסע ${ORDINAL[i] ?? i + 1}`;
  const cur = steps[step]?.key;

  const setPaxCount = (n: number) => {
    const count = Math.min(Math.max(n, 1), MAX_PAX);
    setPassengers((ps) => (count > ps.length ? [...ps, ...Array.from({ length: count - ps.length }, emptyPassenger)] : ps.slice(0, count)));
    setFlights((fs) => (count > fs.length ? [...fs, ...Array.from({ length: count - fs.length }, emptyFlightPick)] : fs.slice(0, count)));
    // Room assignment depends on the travelers: start it over
    setRooms([]);
    setOpenPax(Math.min(openPax, count - 1));
  };
  const removePax = (i: number) => {
    setPassengers((ps) => ps.filter((_, k) => k !== i));
    setFlights((fs) => fs.filter((_, k) => k !== i));
    setRooms([]);
    setOpenPax(0);
  };
  const patchPax = (i: number, patch: Partial<Passenger>) => setPassengers((ps) => ps.map((p, k) => (k === i ? { ...p, ...patch } : p)));
  const patchRoom = (i: number, patch: Partial<RoomPick>) =>
    setRooms((rs) =>
      rs.map((r, k) => {
        if (k !== i) return r;
        const next = { ...r, ...patch };
        // Keep size and level valid for the people in the room
        const sizes = sizesFor(next.passengers.length || 1);
        if (!sizes.includes(next.size)) next.size = sizes[0];
        if (next.size !== "single") next.findRoommate = false;
        const levels = levelsFor(c, next.size, next.findRoommate);
        if (!levels.some((l) => l.key === next.level)) next.level = levels[0]?.key ?? "standard";
        return next;
      }),
    );
  const patchFlight = (i: number, patch: Partial<FlightPick>) => setFlights((fs) => fs.map((f, k) => (k === i ? { ...f, ...patch } : f)));

  const next = () => {
    const err = cur ? checkStep(c, cur, input, agreements) : null;
    setError(err);
    if (err) return;
    const following = steps[step + 1]?.key;
    if (following === "rooms" && rooms.length === 0) {
      // Start with everyone in one room (or alone, for a solo traveler)
      const first: RoomPick = { passengers: passengers.length <= 3 ? passengers.map((_, i) => i) : [], size: sizesFor(Math.min(passengers.length, 3))[0], level: "standard", findRoommate: false };
      const levels = levelsFor(c, first.size, false);
      first.level = levels[0]?.key ?? "standard";
      setRooms([first]);
      setOpenRoom(0);
    }
    setStep(step + 1);
  };
  const back = () => {
    setError(null);
    setStep(Math.max(0, step - 1));
  };
  const submit = () => {
    const err = checkStep(c, "payment", input, agreements);
    setError(err);
    if (err) return;
    start(async () => {
      const res = await submitCheckout(departureId, JSON.stringify(input), { website, startedAt });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (res.payUrl) window.location.href = res.payUrl;
      else if (res.thankYouUrl) window.location.href = res.thankYouUrl;
      else setDone({ orderNumber: res.orderNumber });
    });
  };

  const tabs = (
    <div className="tab_head">
      <div className="title-row">
        <ul className="list-unstyled">
          {steps.map((s, i) => (
            <li key={s.key} className={i <= step ? "active" : undefined}>
              {s.label}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );

  if (done) {
    return (
      <div className="booking-from" style={{ display: "block" }}>
        <div className="from-box">
          <div className="inner-from">
            <div className="from-title">תודה! ההרשמה התקבלה</div>
            <p>
              מספר הזמנה: <strong>{done.orderNumber}</strong>
            </p>
            <p>נציגנו ייצרו אתכם קשר במידת הצורך, להשלמת תהליך הרישום ואישורו הסופי.</p>
          </div>
        </div>
      </div>
    );
  }

  const assigned = new Set(rooms.flatMap((r) => r.passengers));

  return (
    <div className="booking-from" style={{ display: "block" }}>
      {tabs}
      <div className="from-box">
        <div className="inner-from">
          {/* Honeypot: bots fill every field */}
          <input type="text" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" style={{ position: "absolute", left: "-9999px" }} aria-hidden="true" />

          {cur === "buyer" && (
            <>
              <div className="from-title">פרטי מזמין</div>
              <div className="from-row-block first-step-block">
                <div className="from-row-title">פרטי קשר</div>
                <div className="row">
                  <div className="col-3"><Input label="שם פרטי" value={buyer.firstName} onChange={(v) => setBuyer({ ...buyer, firstName: v })} /></div>
                  <div className="col-3"><Input label="שם משפחה" value={buyer.lastName} onChange={(v) => setBuyer({ ...buyer, lastName: v })} /></div>
                </div>
                <div className="row">
                  <div className="col-3"><Input label="טל. נייד" type="tel" value={buyer.phone} onChange={(v) => setBuyer({ ...buyer, phone: v })} ltr /></div>
                  <div className="col-3"><Input label="דוא”ל" type="email" value={buyer.email} onChange={(v) => setBuyer({ ...buyer, email: v })} ltr /></div>
                </div>
              </div>
              <div className="from-row-block">
                <div className="row">
                  <div className="col-3"><Input label="טל. בבית" type="tel" optional value={buyer.homePhone} onChange={(v) => setBuyer({ ...buyer, homePhone: v })} ltr /></div>
                  <div className="col-3"><Input label="דוא”ל נוסף" type="email" optional value={buyer.email2} onChange={(v) => setBuyer({ ...buyer, email2: v })} ltr /></div>
                </div>
              </div>
              <div className="from-row-block">
                <div className="from-row-title">שם איש קשר בארץ למקרה חירום</div>
                <div className="row">
                  <div className="col-3"><Input label="שם מלא" value={buyer.emergencyName} onChange={(v) => setBuyer({ ...buyer, emergencyName: v })} /></div>
                  <div className="col-3"><Input label="טל. נייד" type="tel" value={buyer.emergencyPhone} onChange={(v) => setBuyer({ ...buyer, emergencyPhone: v })} ltr /></div>
                </div>
              </div>
            </>
          )}

          {cur === "passengers" && (
            <>
              <div className="from-title">{steps[step].label}</div>
              <div className="from-row-block">
                <div className="row">
                  <div className="col-6">
                    <div className="form-group">
                      <label className="lable_text"><strong>מספר מטיילים שברצונך לרשום</strong></label>
                      <select className="form-control select_medium" value={passengers.length} onChange={(e) => setPaxCount(Number(e.target.value))}>
                        {Array.from({ length: MAX_PAX }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
                <div className="row">
                  <div className="col-12">
                    <ul className="accordion-list">
                      {passengers.map((p, i) => (
                        <Accordion key={i} title={`נוסע ${ORDINAL[i] ?? i + 1}`} open={openPax === i} onToggle={() => setOpenPax(openPax === i ? -1 : i)} onRemove={i > 0 ? () => removePax(i) : undefined}>
                          <div className="row">
                            <div className="col-43"><Input label="שם פרטי בעברית" value={p.firstName} onChange={(v) => patchPax(i, { firstName: v })} /></div>
                            <div className="col-43"><Input label="שם משפחה בעברית" value={p.lastName} onChange={(v) => patchPax(i, { lastName: v })} /></div>
                          </div>
                          {!c.hidePassport && (
                            <>
                              <div className="row">
                                <div className="col-43"><Input label="שם פרטי באנגלית (כמו בדרכון)" value={p.firstNameEn} onChange={(v) => patchPax(i, { firstNameEn: v })} ltr /></div>
                                <div className="col-43"><Input label="שם משפחה באנגלית (כמו בדרכון)" value={p.lastNameEn} onChange={(v) => patchPax(i, { lastNameEn: v })} ltr /></div>
                              </div>
                              <div className="row">
                                <div className="col-43">
                                  <div className="form-group">
                                    <label>מין <span>(שדה חובה)</span></label>
                                    <select className="form-control" value={p.gender} onChange={(e) => patchPax(i, { gender: e.target.value })}>
                                      <option value="" />
                                      <option value="זכר">זכר</option>
                                      <option value="נקבה">נקבה</option>
                                    </select>
                                  </div>
                                </div>
                                <div className="col-43"><Input label="תאריך לידה" type="date" value={p.birthDate} onChange={(v) => patchPax(i, { birthDate: v })} /></div>
                              </div>
                              <div className="row">
                                <div className="col-43"><Input label="מספר דרכון" value={p.passportNumber} onChange={(v) => patchPax(i, { passportNumber: v })} ltr /></div>
                                <div className="col-43"><Input label="אזרחות" optional value={p.citizenship} onChange={(v) => patchPax(i, { citizenship: v })} /></div>
                              </div>
                              <div className="row">
                                <div className="col-43"><Input label="תאריך הנפקה" type="date" optional value={p.passportIssued} onChange={(v) => patchPax(i, { passportIssued: v })} /></div>
                                <div className="col-43"><Input label="תוקף הדרכון" type="date" value={p.passportExpires} onChange={(v) => patchPax(i, { passportExpires: v })} /></div>
                              </div>
                              <div className="row">
                                <div className="col-43"><Input label="מקום הנפקה" optional value={p.issuePlace} onChange={(v) => patchPax(i, { issuePlace: v })} /></div>
                              </div>
                            </>
                          )}
                          <div className="row">
                            <div className="col-43"><Input label="רגישות לתרופות" optional value={p.medical} onChange={(v) => patchPax(i, { medical: v })} /></div>
                            <div className="col-43">
                              <div className="form-group">
                                <label>העדפות מזון בטיול</label>
                                <select className="form-control" value={p.food} onChange={(e) => patchPax(i, { food: e.target.value })}>
                                  <option value="" />
                                  {FOODS.map((f) => (
                                    <option key={f} value={f}>{f}</option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </div>
                          <div className="row">
                            <div className="col-6">
                              <div className="form-group text-area">
                                <label>
                                  <strong>בקשות כלליות ודברים שחשוב שנדע כמו</strong>
                                  <br /> רגישות רפואית למזון
                                </label>
                                <textarea value={p.note} onChange={(e) => patchPax(i, { note: e.target.value })} cols={30} rows={4} />
                              </div>
                            </div>
                          </div>
                        </Accordion>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </>
          )}

          {cur === "rooms" && (
            <>
              <div className="from-title">הרכב החדרים</div>
              <div className="from-row-block">
                <div className="row">
                  <div className="col-12">
                    <ul className="accordion-list">
                      {rooms.map((r, i) => {
                        const levels = levelsFor(c, r.size, r.findRoommate);
                        return (
                          <Accordion key={i} title={`חדר ${ORDINAL[i] ?? i + 1}`} open={openRoom === i} onToggle={() => setOpenRoom(openRoom === i ? -1 : i)} onRemove={rooms.length > 1 ? () => setRooms(rooms.filter((_, k) => k !== i)) : undefined}>
                            <div className="row">
                              <div className="col-4">
                                <div className="form-group">
                                  <label>בחר נוסע</label>
                                  {passengers.map((_, pi) => {
                                    const mine = r.passengers.includes(pi);
                                    const taken = !mine && assigned.has(pi);
                                    return (
                                      <label key={pi} style={{ display: "block", opacity: taken ? 0.45 : 1 }}>
                                        <input
                                          type="checkbox"
                                          checked={mine}
                                          disabled={taken || (!mine && r.passengers.length >= 3)}
                                          onChange={(e) => patchRoom(i, { passengers: e.target.checked ? [...r.passengers, pi] : r.passengers.filter((x) => x !== pi) })}
                                        />{" "}
                                        {name(pi)}
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>
                              <div className="col-4 room-size-field">
                                <div className="form-group">
                                  <label>סוג חדר</label>
                                  <select className="room_size form-control" value={r.size} onChange={(e) => patchRoom(i, { size: e.target.value as RoomPick["size"] })}>
                                    {ROOM_SIZES.filter((z) => sizesFor(r.passengers.length || 1).includes(z.key)).map((z) => (
                                      <option key={z.key} value={z.key}>{z.label}</option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                              <div className="col-4 room-type-field">
                                <div className="form-group">
                                  <label>רמת החדר</label>
                                  <select className="room_type form-control" value={r.level} onChange={(e) => patchRoom(i, { level: e.target.value as RoomPick["level"] })}>
                                    {levels.map((l) => (
                                      <option key={l.key} value={l.key}>{l.key === "single" ? `${l.label} ${currency}` : l.label}</option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            </div>
                            {r.size === "single" && (
                              <div className="checkbox-container find-room-mate">
                                <div className="row">
                                  <div className="col-6">
                                    <Check checked={r.findRoommate} onChange={(v) => patchRoom(i, { findRoommate: v })}>
                                      במידת האפשר, מצאו לי שותף/ה לחדר
                                    </Check>
                                  </div>
                                </div>
                                {r.findRoommate && (
                                  <div className="row">
                                    <div className="col-6">
                                      <p>צירוף שותפים לחדר הוא בהתאם לאותו מין וקבוצת הגיל.</p>
                                      <p>ידוע לי שבמידה ולא ימצא שותף/ה לחדר מכל סיבה שהיא, יתווסף למחיר תשלום בעבור חדר ליחיד.</p>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </Accordion>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              </div>
            </>
          )}

          {cur === "flights" && (
            <>
              <div className="from-title">טיסות</div>
              <div className="from-row-block">
                <div className="row">
                  {[{ t: "טיסת הלוך", f: c.outbound }, { t: "טיסת חזור", f: c.inbound }].map(({ t, f }) =>
                    f.name || f.number ? (
                      <div key={t} className="col-43">
                        <div className="from-row-title">{t}</div>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {f.image && <img src={f.image} alt="" style={{ maxHeight: 40 }} />}
                        <p>
                          {f.name} {f.number && <span dir="ltr">{f.number}</span>}
                          <br />
                          {f.time && <>המראה: <span dir="ltr">{f.time}</span></>} {f.landing && <>· נחיתה: <span dir="ltr">{f.landing}</span></>}
                        </p>
                      </div>
                    ) : null,
                  )}
                </div>
                <div className="form-group">
                  <h6>מי מזמין את הטיסה?</h6>
                  {[
                    { v: "US", t: "אני מבקש/ת שאתם (ארץ) תזמינו לי את הטיסות" },
                    { v: "SELF", t: "אין צורך בהזמנה, אני אזמין בעצמי" },
                  ].map((o) => (
                    <label key={o.v} style={{ display: "block" }}>
                      <input type="radio" name="flightBooking" value={o.v} checked={flightBooking === o.v} onChange={() => setFlightBooking(o.v)} /> <span>{o.t}</span>
                    </label>
                  ))}
                </div>
                <ul className="accordion-list">
                  {passengers.map((_, i) => {
                    const f = flights[i] ?? emptyFlightPick();
                    return (
                      <Accordion key={i} title={name(i)} open onToggle={() => {}}>
                        <div className="row">
                          {c.seatPrices.length > 0 && (
                            <div className="col-43">
                              <div className="form-group">
                                <label>סוג מושב <span>(שדה חובה)</span></label>
                                <select className="form-control" value={f.seat} onChange={(e) => patchFlight(i, { seat: e.target.value })}>
                                  <option value="" />
                                  {c.seatPrices.map((s) => (
                                    <option key={s.seatType} value={s.seatType}>{s.seatType}{s.normal ? ` - ${money(s.normal, currency)}` : ""}</option>
                                  ))}
                                </select>
                              </div>
                              {c.seatPrices.find((s) => s.seatType === f.seat)?.window != null && (
                                <Check checked={f.window} onChange={(v) => patchFlight(i, { window: v })}>
                                  מושב חלון ({money(c.seatPrices.find((s) => s.seatType === f.seat)?.window ?? 0, currency)})
                                </Check>
                              )}
                            </div>
                          )}
                          {c.baggage.length > 0 && (
                            <div className="col-43">
                              <div className="form-group">
                                <label>כבודה</label>
                                <select className="form-control" value={f.baggage} onChange={(e) => patchFlight(i, { baggage: e.target.value })}>
                                  <option value="">ללא תוספת</option>
                                  {c.baggage.map((x) => (
                                    <option key={x.label} value={x.label}>{x.label}{x.price ? ` - ${money(x.price, currency)}` : ""}</option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="row">
                          {c.cancellation.length > 0 && (
                            <div className="col-43">
                              <div className="form-group">
                                <label>ביטוח ביטול טיסה</label>
                                <select className="form-control" value={f.cancellation} onChange={(e) => patchFlight(i, { cancellation: e.target.value })}>
                                  <option value="">ללא</option>
                                  {c.cancellation.map((x) => (
                                    <option key={x.label} value={x.label}>{x.label}{x.price ? ` - ${money(x.price, currency)}` : ""}</option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          )}
                          {c.meals.length > 0 && (
                            <div className="col-43">
                              <div className="form-group">
                                <label>ארוחה בטיסה</label>
                                <select className="form-control" value={f.meal} onChange={(e) => patchFlight(i, { meal: e.target.value })}>
                                  <option value="" />
                                  {c.meals.map((x) => (
                                    <option key={x.label} value={x.label}>{x.label}</option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          )}
                        </div>
                      </Accordion>
                    );
                  })}
                </ul>
              </div>
            </>
          )}

          {cur === "payment" && (
            <>
              <div className="from-title">סיכום הזמנה</div>
              <div className="from-row-block">
                <table className="table" id="sini_order_sumary">
                  <thead>
                    <tr>
                      <th>המוצר</th>
                      <th>מחיר</th>
                      <th>כמות</th>
                      <th>סה”כ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {q.lines.map((l, i) => (
                      <tr key={i}>
                        <td>{l.label}</td>
                        <td>{money(l.unit, currency)}</td>
                        <td>{l.qty}</td>
                        <td>{money(l.total, currency)}</td>
                      </tr>
                    ))}
                    <tr>
                      <td colSpan={3}><strong>סה”כ לטיול</strong></td>
                      <td><strong>{money(q.total, currency)}</strong></td>
                    </tr>
                    {c.payments.active && (
                      <>
                        <tr>
                          <td colSpan={3}><strong>לתשלום עכשיו</strong></td>
                          <td><strong>{money(q.now, currency)}</strong></td>
                        </tr>
                        {q.later.map((l, i) => (
                          <tr key={i}>
                            <td colSpan={3}>{l.title}</td>
                            <td>{money(l.amount, currency)}</td>
                          </tr>
                        ))}
                        {q.balance > 0 && (
                          <tr>
                            <td colSpan={3}>{q.balanceTitle}</td>
                            <td>{money(q.balance, currency)}</td>
                          </tr>
                        )}
                      </>
                    )}
                  </tbody>
                </table>
                {(c.payments.summaryTitle || summaryHtml) && (
                  <div className="success_msg" style={{ display: "block" }}>
                    {c.payments.summaryTitle && <div className="from-row-title">{c.payments.summaryTitle}</div>}
                    {summaryHtml && <div dangerouslySetInnerHTML={{ __html: summaryHtml }} />}
                  </div>
                )}
              </div>
              <div className="from-row-block condition-list">
                <div className="from-row-title">אישור קריאה והסכמה לתנאים כללים</div>
                {agreements.map((a, i) => (
                  <Check key={i} checked={!!agreed[i]} onChange={(v) => setAgreed(agreed.map((x, k) => (k === i ? v : x)))}>
                    {a.text} {a.required && <span className="red">*</span>}
                  </Check>
                ))}
                <Check checked={terms} onChange={setTerms}>
                  קראתי ואני מסכים/ה ל
                  <a href={termsUrl} target="_blank" rel="noopener noreferrer">
                    תנאי ההרשמה וההשתתפות
                  </a>{" "}
                  <span className="red">*</span>
                </Check>
                <p>לאחר שליחת ההזמנה, נציגנו יצרו אתכם קשר במידת הצורך, להשלמת תהליך הרישום ואישורו הסופי.</p>
              </div>
            </>
          )}

          <div className="book-btn-group btn-group">
            {error && <p className="error error-text" role="alert">{error}</p>}
            <div className="top-btn-group">
              {cur === "passengers" && passengers.length < MAX_PAX && (
                <button type="button" className="add_passenger_btn add_btn btn" onClick={() => { setPaxCount(passengers.length + 1); setOpenPax(passengers.length); }}>
                  הוסף נוסע
                </button>
              )}
              {cur === "rooms" && rooms.length < passengers.length && (
                <button
                  type="button"
                  className="add_room_btn add_btn btn"
                  onClick={() => {
                    setRooms([...rooms, { passengers: [], size: "single", level: levelsFor(c, "single", false)[0]?.key ?? "standard", findRoommate: false }]);
                    setOpenRoom(rooms.length);
                  }}
                >
                  הוסף חדר
                </button>
              )}
            </div>
            <div className="bottom-btn-group">
              {step > 0 && (
                <button type="button" className="btn next_btn previous" onClick={back} disabled={pending}>
                  חזרה
                </button>
              )}
              {cur === "payment" ? (
                <button type="button" className="btn next" onClick={submit} disabled={pending}>
                  {pending ? "שולח…" : q.now > 0 ? `המשך לתשלום (${money(q.now, currency)})` : "שליחת ההרשמה"}
                </button>
              ) : (
                <button type="button" className="btn next" onClick={next}>
                  המשך
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
