"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CustomSelect } from "./forms";

type Opt = { value: string; label: string };

// Home page search bar (template-parts/forms/search.php): one value per taxonomy, submits to /?s=
export function SearchBar({ groups, selected }: { groups: { name: string; label: string; id: string; options: Opt[] }[]; selected: Record<string, string[]> }) {
  return (
    <div className="searchTrip-form custom-select">
      <form action="/" method="get">
        <input type="hidden" name="s" value="" />
        <div className="searchTrip-inner">
          {groups.map((g) => (
            <div className="form-group" key={g.name}>
              <label htmlFor={g.id}>{g.label}</label>
              <CustomSelect id={g.id} name={`${g.name}[]`} options={g.options} defaultValue={selected[g.name]?.[0]} />
            </div>
          ))}
          <button type="submit" className="btn">חפשו טיול</button>
        </div>
      </form>
    </div>
  );
}

// Travel schedule (לוח טיולים): filters reload the table through the URL
export function ScheduleFilters({ groups, selected }: { groups: { name: string; id: string; placeholder: string; options: Opt[] }[]; selected: Record<string, string> }) {
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form ref={ref} method="get" className="filter-form-area d-flex align-items-center">
      <span>הצג טיולים לפי</span>
      {groups.map((g) => (
        <div className="custom-select" key={g.name}>
          <div className="form-group">
            <CustomSelect
              id={g.id}
              name={g.name}
              options={[{ value: "", label: g.placeholder }, ...g.options]}
              defaultValue={selected[g.name] ?? ""}
              onChange={() => setTimeout(() => ref.current?.requestSubmit(), 0)}
            />
          </div>
        </div>
      ))}
    </form>
  );
}

// "מטיילים מספרים" (Swiper, loop, 1 per view, pagination + arrows)
export function TestimonialSlider({ children, count }: { children: ReactNode[]; count: number }) {
  const [i, setI] = useState(0);
  const go = (n: number) => setI(((n % count) + count) % count);
  useEffect(() => {
    if (count < 2) return;
    const id = setInterval(() => setI((x) => (x + 1) % count), 7000);
    return () => clearInterval(id);
  }, [count, i]);
  return (
    <div className="swiper traveltell-slider swiper-initialized swiper-horizontal swiper-rtl">
      <div className="swiper-wrapper" style={{ transform: `translate3d(${i * 100}%, 0, 0)`, transition: "transform .4s ease" }}>
        {children.map((c, n) => (
          <div className={`swiper-slide${n === i ? " swiper-slide-active" : ""}`} key={n} style={{ width: "100%" }}>{c}</div>
        ))}
      </div>
      <div className="swiper-pagination swiper-pagination-clickable swiper-pagination-bullets swiper-pagination-horizontal">
        {children.map((_, n) => (
          <span key={n} className={`swiper-pagination-bullet${n === i ? " swiper-pagination-bullet-active" : ""}`} onClick={() => go(n)} />
        ))}
      </div>
      <div className="swiper-button-prev" onClick={() => go(i - 1)} />
      <div className="swiper-button-next" onClick={() => go(i + 1)} />
    </div>
  );
}

// "טיולים נוספים שיכולים לעניין אותך" (Owl carousel: 3 per view on desktop, 2 on mobile)
export function RelatedCarousel({ children }: { children: ReactNode[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const item = el.querySelector<HTMLElement>(".col-4");
    // RTL: positive direction moves toward the end (left)
    el.scrollBy({ left: -dir * (item?.offsetWidth ?? 300), behavior: "smooth" });
  };
  return (
    <div className="related-carousel">
      <div ref={ref} className="wrapper d-flex flex-nowrap owl-carousel owl-loaded related-track">
        {children}
      </div>
      {children.length > 3 && (
        <div className="owl-nav">
          <div role="button" className="owl-prev" onClick={() => scroll(-1)} aria-label="הקודם" />
          <div role="button" className="owl-next" onClick={() => scroll(1)} aria-label="הבא" />
        </div>
      )}
    </div>
  );
}

// Legend / custom modals (custom.js: .modal-trigger + .custom-modal)
export function ModalTrigger({ target, className, children }: { target: string; className?: string; children: ReactNode }) {
  return (
    <a
      href="#"
      className={className}
      onClick={(e) => {
        e.preventDefault();
        document.querySelectorAll(".custom-modal").forEach((m) => m.classList.remove("show-modal"));
        document.getElementById(target)?.classList.add("show-modal");
      }}
    >
      {children}
    </a>
  );
}

export function ModalClose() {
  return (
    <span
      className="close-button"
      onClick={(e) => (e.currentTarget.closest(".custom-modal") as HTMLElement | null)?.classList.remove("show-modal")}
    >
      ×
    </span>
  );
}

// Trip page behaviours from script.js / custom.js: sticky section tabs, smooth scroll with active tab,
// share toggle, CTA → departures table, parallax gradient on "אופי הטיול".
export function TripPageBehaviors() {
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>(".the_plane_trip .top_plane_title");
    const footer = document.querySelector("footer");
    const header = document.querySelector<HTMLElement>("header.header");
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.top_plane_title a[href^="#"]'));
    const offset = () => (window.innerWidth < 767 ? 60 : 80);
    let barTop = bar ? bar.getBoundingClientRect().top + window.scrollY - offset() : 0;

    const onScroll = () => {
      const y = window.scrollY;
      if (bar && footer) {
        const footTop = footer.getBoundingClientRect().top + y;
        const maxY = footTop - offset() - bar.offsetHeight;
        if (y > barTop) {
          if (y < maxY) Object.assign(bar.style, { position: "fixed", top: `${offset()}px` });
          else Object.assign(bar.style, { position: "absolute", top: `${maxY - barTop}px` });
        } else bar.removeAttribute("style");
      }
      for (const a of links) {
        const id = a.getAttribute("href")!;
        if (id.length < 2) continue;
        const el = document.querySelector<HTMLElement>(id);
        const li = a.parentElement;
        if (!el || li?.tagName !== "LI") continue;
        const top = el.getBoundingClientRect().top + y - 160;
        if (top <= y && top + el.offsetHeight > y) {
          links.forEach((l) => l.parentElement?.tagName === "LI" && l.parentElement.classList.remove("active"));
          li.classList.add("active");
        }
      }
      const deg = document.querySelector<HTMLElement>(".degree_effort");
      const grad = document.querySelector<HTMLElement>(".degree_effort .wrap-gradient");
      if (deg && grad) {
        const start = deg.getBoundingClientRect().top + y - window.innerHeight;
        if (y >= start) grad.style.transform = `translate3d(0px, ${Math.max(0, deg.offsetHeight - (y - start))}px, 0px)`;
      }
    };

    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('.top_plane_title a[href^="#"], .amazing_trip a.btn');
      if (!a) return;
      const id = a.classList.contains("btn") && a.closest(".amazing_trip") ? "#departure_dates" : a.getAttribute("href")!;
      const el = id.length > 1 ? document.querySelector<HTMLElement>(id) : null;
      if (!el) return;
      e.preventDefault();
      if (a.parentElement?.tagName === "LI") {
        links.forEach((l) => l.parentElement?.classList.remove("active"));
        a.parentElement.classList.add("active");
      }
      const top = el.getBoundingClientRect().top + window.scrollY - (header?.offsetHeight ?? 80) - (bar?.offsetHeight ?? 0);
      window.scrollTo({ top, behavior: "smooth" });
    };

    const onShare = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".searchk")) return;
      e.preventDefault();
      document.querySelector(".share-area .social-links")?.classList.toggle("show");
    };

    const onResize = () => {
      bar?.removeAttribute("style");
      barTop = bar ? bar.getBoundingClientRect().top + window.scrollY - offset() : 0;
      onScroll();
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    document.addEventListener("click", onClick);
    document.addEventListener("click", onShare);
    onScroll();
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("click", onClick);
      document.removeEventListener("click", onShare);
    };
  }, []);
  return null;
}

// "Load more" for testimonials / articles (first 9 shown, then +9 per click)
export function LoadMore({ children, step = 9, label, rowClass }: { children: ReactNode[]; step?: number; label: string; rowClass: string }) {
  const [n, setN] = useState(step);
  return (
    <>
      <div className={rowClass}>{children.slice(0, n)}</div>
      {n < children.length && (
        <div className="addMore">
          <div className="addRound-icon more-btn">
            <a href="#" onClick={(e) => { e.preventDefault(); setN((x) => x + step); }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/site/images/plus-icon.svg" alt="" />
            </a>
            <span className="icon_load_text_span">{label}</span>
          </div>
        </div>
      )}
    </>
  );
}
