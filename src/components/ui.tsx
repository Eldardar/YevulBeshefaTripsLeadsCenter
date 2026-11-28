import Link from "next/link";
import { isValidElement, type ReactNode } from "react";
import type { Option } from "@/lib/constants";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-zinc-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-zinc-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className, bodyClass }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cx("card", className)}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-2 border-b border-zinc-100 px-4 py-3">
          {title && <h2 className="text-sm font-semibold text-zinc-800">{title}</h2>}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cx("p-4", bodyClass)}>{children}</div>
    </section>
  );
}

const BADGE_COLORS: Record<string, string> = {
  zinc: "bg-zinc-100 text-zinc-700 ring-zinc-200",
  sky: "bg-sky-50 text-sky-800 ring-sky-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  emerald: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  violet: "bg-violet-50 text-violet-800 ring-violet-200",
  brand: "bg-brand-50 text-brand-800 ring-brand-200",
};

export function Badge({ children, color = "zinc", className }: { children: ReactNode; color?: string; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap", BADGE_COLORS[color] ?? BADGE_COLORS.zinc, className)}>
      {children}
    </span>
  );
}

export function Field({ label, children, className, hint }: { label: string; children: ReactNode; className?: string; hint?: string }) {
  // Wrap a single control in <label> so it is associated with its caption; checkbox groups keep their own labels
  const group = isValidElement(children) && children.type === CheckGroup;
  const caption = <span className="label">{label}</span>;
  return group ? (
    <div className={className} role="group" aria-label={label}>
      {caption}
      {children}
      {hint && <p className="mt-1 text-xs text-zinc-400">{hint}</p>}
    </div>
  ) : (
    <div className={className}>
      <label className="block">
        {caption}
        {children}
      </label>
      {hint && <p className="mt-1 text-xs text-zinc-400">{hint}</p>}
    </div>
  );
}

export function Select({ name, options, defaultValue, placeholder, className, required }: { name: string; options: Option[]; defaultValue?: string | null; placeholder?: string; className?: string; required?: boolean }) {
  return (
    <select name={name} defaultValue={defaultValue ?? ""} className={cx("input", className)} required={required}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.key} value={o.key}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function CheckGroup({ name, options, values, columns = 2 }: { name: string; options: Option[]; values?: string[] | null; columns?: number }) {
  return (
    <div className={cx("grid gap-x-4 gap-y-1.5 rounded-lg border border-zinc-200 bg-zinc-50/50 p-2.5", columns === 3 ? "sm:grid-cols-3" : columns === 1 ? "" : "sm:grid-cols-2")}>
      {options.map((o) => (
        <label key={o.key} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name={name} value={o.key} defaultChecked={values?.includes(o.key)} className="size-4 accent-brand-600" />
          {o.label}
        </label>
      ))}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500">{children}</div>;
}

export function Stat({ label, value, hint, href, tone }: { label: string; value: ReactNode; hint?: ReactNode; href?: string; tone?: "red" | "amber" | "brand" }) {
  const inner = (
    <div className={cx("card h-full p-4 transition", href && "hover:border-brand-300 hover:shadow-sm")}>
      <div className="text-xs font-medium text-zinc-500">{label}</div>
      <div className={cx("mt-1 text-2xl font-bold", tone === "red" ? "text-red-600" : tone === "amber" ? "text-amber-600" : tone === "brand" ? "text-brand-700" : "text-zinc-900")}>{value}</div>
      {hint && <div className="mt-1 text-xs text-zinc-500">{hint}</div>}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

export function TabLinks({ tabs, active }: { tabs: { key: string; label: ReactNode; href: string }[]; active: string }) {
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-zinc-200">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          scroll={false}
          className={cx(
            "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition",
            active === t.key ? "border-brand-600 text-brand-700" : "border-transparent text-zinc-500 hover:text-zinc-800",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("");
  return <span className={cx("inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-800", className)}>{initials}</span>;
}
