"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { submitSiteForm } from "@/app/actions/site";

type Kind = "trip" | "register" | "contact" | "newsletter" | "popup";

// Same markup as the Contact Form 7 forms on the old site, so the theme CSS styles them unchanged.
function SiteForm({ kind, trip, children, className }: { kind: Kind; trip?: string; children: ReactNode; className?: string }) {
  const [state, action] = useActionState(submitSiteForm, null);
  const ref = useRef<HTMLFormElement>(null);
  const [t, setT] = useState("");
  useEffect(() => setT(String(Date.now())), []);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state?.at, state?.ok]);
  return (
    <div className="wpcf7" dir="rtl">
      <form ref={ref} action={action} className={`wpcf7-form ${state?.ok ? "sent" : state?.error ? "invalid" : "init"} ${className ?? ""}`} noValidate>
        <input type="hidden" name="form" value={kind} />
        <input type="hidden" name="t" value={t} />
        {trip && <input type="hidden" name="trip" value={trip} />}
        <PageField />
        <div aria-hidden="true" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" }}>
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </div>
        {children}
        {(state?.ok || state?.error) && (
          <div className={`wpcf7-response-output site-form-msg ${state?.ok ? "ok" : "err"}`} role="status">
            {state?.ok ? state.message : state?.error}
          </div>
        )}
      </form>
    </div>
  );
}

function PageField() {
  const [page, setPage] = useState("");
  useEffect(() => setPage(window.location.pathname), []);
  return <input type="hidden" name="page" value={decodeURIComponentSafe(page)} />;
}

const decodeURIComponentSafe = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

function Submit({ asButton, label = "שליחה" }: { asButton?: boolean; label?: string }) {
  const { pending } = useFormStatus();
  return asButton ? (
    <button type="submit" className="btn" disabled={pending}>{pending ? "שולח…" : label}</button>
  ) : (
    <input className="wpcf7-form-control wpcf7-submit has-spinner btn" type="submit" value={pending ? "שולח…" : label} disabled={pending} />
  );
}

const Consent = ({ text, checked }: { text: string; checked?: boolean }) => (
  <span className="wpcf7-form-control-wrap">
    <span className="wpcf7-form-control wpcf7-checkbox">
      <span className="wpcf7-list-item first last">
        <label>
          <input type="checkbox" name="consent" value="yes" defaultChecked={checked} />
          <span className="wpcf7-list-item-label">{text}</span>
        </label>
      </span>
    </span>
  </span>
);

const Input = ({ name, placeholder, type = "text", required, auto }: { name: string; placeholder: string; type?: string; required?: boolean; auto?: string }) => (
  <span className="wpcf7-form-control-wrap" data-name={name}>
    <input className="wpcf7-form-control wpcf7-text form-control" placeholder={placeholder} type={type} name={name} required={required} autoComplete={auto} maxLength={400} />
  </span>
);

// Trip page: "אפשר לקבל את הפרטים למייל?" (CF7 form 3698)
export function TripLeadForm({ trip, consentText }: { trip: string; consentText: string }) {
  return (
    <SiteForm kind="trip" trip={trip}>
      <div className="cmn-form footer-form d-flex justify-content-between flex-wrap">
        <div className="form-group w-49"><Input name="firstName" placeholder="שם פרטי" required auto="given-name" /></div>
        <div className="form-group w-49"><Input name="lastName" placeholder="שם משפחה" auto="family-name" /></div>
        <div className="form-group w-49"><Input name="phone" placeholder="טלפון נייד" type="tel" required auto="tel" /></div>
        <div className="form-group w-49"><Submit /></div>
        <div className="form-group w-100 custom-check"><Consent text={consentText} /></div>
      </div>
    </SiteForm>
  );
}

// "הישארו מעודכנים וקבלו הטבות מיוחדות" (CF7 form 268)
export function RegisterForm({ consentText }: { consentText: string }) {
  return (
    <SiteForm kind="register">
      <div className="row">
        <div className="col"><div className="form-group"><Input name="firstName" placeholder="שם פרטי" required /></div></div>
        <div className="col"><div className="form-group"><Input name="lastName" placeholder="שם משפחה" required /></div></div>
        <div className="col"><div className="form-group"><Input name="phone" placeholder="טלפון נייד" type="tel" required /></div></div>
        <div className="col"><div className="form-group"><Input name="email" placeholder="דוא”ל" type="email" /></div></div>
        <div className="col">
          <div className="form-group">
            <span className="wpcf7-form-control-wrap" data-name="message">
              <textarea cols={40} rows={10} maxLength={2000} className="wpcf7-form-control wpcf7-textarea" placeholder="תוכן ההודעה" name="message" />
            </span>
          </div>
        </div>
        <div className="col"><div className="form-group"><Submit asButton /></div></div>
        <div className="col w-100 custom-check check-white"><Consent text={consentText} checked /></div>
      </div>
    </SiteForm>
  );
}

// Footer contact form (CF7 form 11)
export function FooterContactForm({ consentText }: { consentText: string }) {
  const subjects = ["נושא הפניה", "מתעניין/ת במידע כללי", "מתעניין/ת בטיול ספציפי", "מעוניין/ת להירשם לטיול", "שינוי ובירור הזמנה קיימת", "אחר"];
  return (
    <SiteForm kind="contact">
      <div className="cmn-form footer-form d-flex justify-content-between flex-wrap">
        <div className="form-group w-49"><Input name="firstName" placeholder="שם מלא" required /></div>
        <div className="form-group w-49"><Input name="phone" placeholder="טלפון נייד" type="tel" required /></div>
        <div className="form-group w-49"><Input name="email" placeholder="דוא”ל" type="email" /></div>
        <div className="custom-select w-49">
          <div className="form-group">
            <CustomSelect name="subject" options={subjects.map((s) => ({ value: s, label: s }))} />
          </div>
        </div>
        <div className="form-group w-100">
          <span className="wpcf7-form-control-wrap" data-name="message">
            <textarea cols={40} rows={10} maxLength={2000} className="wpcf7-form-control wpcf7-textarea form-control" placeholder="הודעה" name="message" />
          </span>
        </div>
        <div className="form-group w-100 custom-check"><Consent text={consentText} /></div>
        <div className="form-group w-100"><Submit /></div>
      </div>
    </SiteForm>
  );
}

// Footer newsletter (CF7 form 195)
export function NewsletterForm({ consentText }: { consentText: string }) {
  return (
    <SiteForm kind="newsletter">
      <div className="cmn-form bottom-form">
        <Input name="email" placeholder="דוא”ל" type="email" required />
        <div className="form-group w-100 custom-check"><Consent text={consentText} /></div>
        <Submit />
      </div>
    </SiteForm>
  );
}

export function PopupForm({ consentText }: { consentText: string }) {
  return (
    <SiteForm kind="popup">
      <div className="cmn-form">
        <div className="row">
          <div className="col"><div className="form-group"><input type="text" name="firstName" className="form-control" placeholder="שם פרטי" /></div></div>
          <div className="col"><div className="form-group"><input type="text" name="lastName" className="form-control" placeholder="שם משפחה" /></div></div>
          <div className="col"><div className="form-group"><input type="tel" name="phone" className="form-control" placeholder="טלפון נייד" /></div></div>
          <div className="col w-100 custom-check check-white">
            <input type="checkbox" id="popup-consent" name="consent" value="yes" defaultChecked />
            <label htmlFor="popup-consent">{consentText}</label>
            <br />
            <br />
          </div>
          <div className="col w-100"><Submit asButton /></div>
        </div>
      </div>
    </SiteForm>
  );
}

// The theme replaces <select> inside ".custom-select" with a div + <ul class="select-options"> (script.js);
// this renders that final markup directly.
export function CustomSelect({
  name,
  options,
  defaultValue,
  id,
  onChange,
}: {
  name: string;
  options: { value: string; label: string }[];
  defaultValue?: string;
  id?: string;
  onChange?: (v: string) => void;
}) {
  const [value, setValue] = useState(defaultValue ?? options[0]?.value ?? "");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  const label = options.find((o) => o.value === value)?.label ?? options[0]?.label ?? "";
  return (
    <div className="select" ref={ref}>
      <select name={name} id={id} className="form-control hide-select" value={value} onChange={(e) => setValue(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <div className={`form-control${open ? " active" : ""}`} onClick={() => setOpen((o) => !o)}>{label}</div>
      <ul className="select-options" style={{ display: open ? "block" : "none" }}>
        {options.map((o) => (
          <li
            key={o.value}
            data-rel={o.value}
            onClick={() => {
              setValue(o.value);
              setOpen(false);
              onChange?.(o.value);
            }}
          >
            {o.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
