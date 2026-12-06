"use client";

import { useEffect, useRef, useState } from "react";
import type { MenuItem } from "@/lib/site/types";
import { PopupForm } from "./forms";

type Term = { slug: string; name: string };
type Col = { title: string; sub: string; name: string; terms: Term[]; twoCol?: boolean };

export type HeaderProps = {
  logo: string;
  phone: { title: string; url: string; newTab?: boolean };
  phoneHeading: string;
  social: { icon: string; url: string }[];
  menu: MenuItem[];
  searchCols: Col[];
  selected: Record<string, string[]>;
  popup: { enabled: boolean; delaySeconds: number; title: string; footer: string };
  consentText: string;
};

const isExternal = (u: string) => /^https?:\/\//.test(u);

function Menu({ items, id }: { items: MenuItem[]; id: string }) {
  return (
    <div className="menu-primary-menu-container">
      <ul id={id} className="menu">
        {items.map((m, i) => (
          <li key={i} className="menu-item">
            <a href={m.url}>{m.title}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Social({ items }: { items: { icon: string; url: string }[] }) {
  return (
    <ul className="list-unstyled">
      {items.map((s, i) => (
        <li key={i}>
          <a href={s.url} target={isExternal(s.url) ? "_blank" : undefined} rel={isExternal(s.url) ? "noopener noreferrer" : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.icon} alt="" />
          </a>
        </li>
      ))}
    </ul>
  );
}

export function SiteHeader(p: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [popupOpen, setPopupOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  // script.js: main gets padding-top = header height
  useEffect(() => {
    const fit = () => {
      const main = document.querySelector("main");
      if (main && headerRef.current) main.style.paddingTop = `${headerRef.current.offsetHeight}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  useEffect(() => {
    document.body.classList.toggle("overflow-hidden", menuOpen);
    document.body.classList.toggle("overlay", menuOpen);
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest("#mobile-menu, .hamburger")) setMenuOpen(false);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menuOpen]);

  // Timed "before you leave" popup (Theme Setting → trip_pop_up_*), once per session
  useEffect(() => {
    if (!p.popup.enabled) return;
    try {
      if (sessionStorage.getItem("site-popup")) return;
    } catch {}
    const id = setTimeout(() => {
      setPopupOpen(true);
      try {
        sessionStorage.setItem("site-popup", "1");
      } catch {}
    }, Math.max(1, p.popup.delaySeconds) * 1000);
    return () => clearTimeout(id);
  }, [p.popup.enabled, p.popup.delaySeconds]);

  return (
    <>
      <a className="skip-link screen-reader-text" href="#page_content">דלג לתוכן</a>
      <header className="header common-soical" ref={headerRef}>
        <div className="top-header">
          <div className="header-inner">
            <div className="right-block">
              <a href="/" className="logo-col">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.logo} alt="ארץ - טיולים והרפתקאות" />
              </a>
              <div className="topMenu-col">
                <div className="top-menu">
                  <Menu items={p.menu} id="menu-primary-menu" />
                </div>
              </div>
            </div>
            <div className="left-block">
              <div className="enquiry-col d-flex">
                <div className="search-btn">
                  <a
                    href="#"
                    onClick={(e) => {
                      e.preventDefault();
                      setSearchOpen(true);
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/site/images/search-icon.svg" alt="חיפוש" />
                  </a>
                </div>
                <div className="call-btn">
                  <a href={p.phone.url} className="btnCall" target={p.phone.newTab ? "_blank" : undefined}>
                    <div className="call-num">
                      <span>{p.phoneHeading}</span> {p.phone.title}
                    </div>
                    <div className="call-icon">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/site/images/phone-icon.svg" alt="" />
                    </div>
                  </a>
                </div>
              </div>
              <div className="social-col">
                <Social items={p.social} />
              </div>
              <a
                href="#"
                className="hamburger"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setMenuOpen((o) => !o);
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/site/images/menu.svg" alt="menu" />
              </a>
            </div>
          </div>
        </div>
      </header>

      <div id="mobile-menu" className={`common-soical${menuOpen ? " open-menu" : ""}`}>
        <a href="#" className="menu-close" onClick={(e) => { e.preventDefault(); setMenuOpen(false); }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/site/images/close-menu-icon.svg" alt="menu" />
        </a>
        <div className="social-col"><Social items={p.social} /></div>
        <div className="top-menu"><Menu items={p.menu} id="menu-primary-menu-mobile" /></div>
        <div className="bottom-menu" />
      </div>

      <div className={`search_popup${searchOpen ? " active" : ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/site/images/close.png" className="close" alt="close" onClick={() => setSearchOpen(false)} />
        <form action="/" method="get">
          <input type="hidden" name="s" value="" />
          <div className="inner">
            {p.searchCols.map((c) => (
              <div className="col" key={c.name}>
                <h3>{c.title}</h3>
                <h4>{c.sub}</h4>
                <div className={`check_sectopn${c.twoCol ? " d-flex" : ""}`}>
                  <ul className={c.twoCol ? "two_col" : undefined}>
                    {c.terms.map((t) => (
                      <SearchCheck key={t.slug} name={c.name} term={t} checked={p.selected[c.name]?.includes(t.slug) ?? false} />
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
          <div className="bottom_col">
            <a href="#" onClick={(e) => { e.preventDefault(); (e.currentTarget.closest("form") as HTMLFormElement).submit(); }}>מצאו טיול</a>
          </div>
        </form>
      </div>

      <div className={`ragistation_popup${popupOpen ? " active" : ""}`}>
        <div className="bg" onClick={() => setPopupOpen(false)} />
        <div className="inner">
          <span className="close" onClick={() => setPopupOpen(false)}>x</span>
          <h2 dangerouslySetInnerHTML={{ __html: escapeAllowBr(p.popup.title) }} />
          <PopupForm consentText={p.consentText} />
          <h3>{p.popup.footer}</h3>
        </div>
      </div>
    </>
  );
}

// Popup title is plain text from settings; only <br> is kept
function escapeAllowBr(s: string) {
  return s
    .split(/<br\s*\/?>/i)
    .map((part) => part.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`))
    .join("<br>");
}

function SearchCheck({ name, term, checked }: { name: string; term: Term; checked: boolean }) {
  const [on, setOn] = useState(checked);
  const id = `check-${name}-${term.slug}`;
  return (
    <li>
      <label htmlFor={id} className={on ? "active" : undefined}>
        <input type="checkbox" id={id} name={`${name}[]`} value={term.slug} checked={on} onChange={(e) => setOn(e.target.checked)} /> {term.name}
      </label>
    </li>
  );
}
