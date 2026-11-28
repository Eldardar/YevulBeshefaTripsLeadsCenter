"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";
import { cx } from "./ui";

export type NavItem = { href: string; label: string; icon: string; badge?: number };

export function SideNav({ groups }: { groups: { title?: string; items: NavItem[] }[] }) {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  return (
    <nav className="space-y-5">
      {groups.map((g, i) => (
        <div key={i}>
          {g.title && <div className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wide text-brand-200/70">{g.title}</div>}
          <ul className="space-y-0.5">
            {g.items.map((it) => (
              <li key={it.href}>
                <Link
                  href={it.href}
                  className={cx(
                    "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition",
                    active(it.href) ? "bg-white/15 font-semibold text-white" : "text-brand-100 hover:bg-white/10 hover:text-white",
                  )}
                >
                  <Icon name={it.icon} />
                  <span className="flex-1">{it.label}</span>
                  {!!it.badge && <span className="rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-amber-950">{it.badge}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
