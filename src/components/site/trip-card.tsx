import type { TripCard as Card } from "@/lib/site/data";
import { tripPath } from "@/lib/site/data";
import { Html, hasContent } from "./html";

const PLACEHOLDER = "/site/images/placeholder-trip.svg";

// template-parts/trip/trip-item.php
export function TripCard({ t, col = "col-4" }: { t: Card; col?: string }) {
  return (
    <div className={col} data-post={t.id}>
      <a href={tripPath(t.slug)} className="special-item">
        <div className="special-img">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={t.image || PLACEHOLDER} alt="" loading="lazy" />
        </div>
        <div className="special-content">
          <div className="top-content">
            <div className="right-text">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/site/images/levels-icon.svg" alt="" />
              <span>{t.effort}</span>
            </div>
            <div className="left-text">{t.type}</div>
          </div>
          <div className="bottom-content">
            <div className="title-block">
              <div className="special-title">
                <Html as="h6" html={t.title} />
                {hasContent(t.text) && <Html as="div" html={t.text} />}
              </div>
              <div className="details-btn">
                {t.dates.length > 0 && (
                  <div className="date-list">
                    מועדי יציאה:{" "}
                    {t.dates.map((d, i) => (
                      <span key={i} className="date-item">{d}</span>
                    ))}
                  </div>
                )}
                <span className="btn">לפרטים נוספים</span>
              </div>
            </div>
            <div className="short-details">
              {t.days != null && (
                <div className="days">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/site/images/calc-icon.svg" alt="" /> {t.days} ימים{" "}
                </div>
              )}
              <div className="chinese">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/site/images/chinese-icon.svg" alt="" /> {t.destination}{" "}
              </div>
              <div className="detail-link"><span>לפרטים</span></div>
            </div>
          </div>
        </div>
      </a>
    </div>
  );
}
