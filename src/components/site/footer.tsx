import { PRIVACY_URL, type SiteSettings } from "@/lib/site/types";
import { Html, bgStyle } from "./html";
import { FooterContactForm, NewsletterForm } from "./forms";

const ext = (u: string) => (/^https?:\/\//.test(u) ? { target: "_blank", rel: "noopener noreferrer" } : {});

export function SiteFooter({ s }: { s: SiteSettings }) {
  const f = s.footer;
  const menu1 = f.menu1.some((m) => m.url === PRIVACY_URL) ? f.menu1 : [...f.menu1, { title: "מדיניות פרטיות", url: PRIVACY_URL }];
  return (
    <footer>
      <div className="footer-top" style={bgStyle(f.background)}>
        <div className="container">
          <div className="row footer-top-area">
            <div className="right-col">
              <div className="text-center"><h6>{f.formHeading}</h6></div>
              <FooterContactForm consentText={s.marketingConsentText} />
            </div>
            <div className="left-col">
              <h6>{f.helpHeading}</h6>
              <span className="list-heading">{f.helpSubHeading}</span>
              <div className="consultant-list">
                {f.helpContacts.map((c, i) => (
                  <a key={i} href={c.url} className="d-flex align-items-center list-box" {...ext(c.url)}>
                    <div className="icon">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={c.icon} alt="" />
                    </div>{" "}
                    {c.title}{" "}
                  </a>
                ))}
              </div>
              <div className="hours-operation">
                <h6>{f.hoursHeading}</h6>
                <Html html={f.hours} as="div" />
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="footer-bottom">
        <div className="container">
          <div className="row">
            <Html className="col-3 footer-content" html={f.about} />
            <div className="col-2 bottom-box menu-box">
              <h5>{f.menu1Heading}</h5>
              <ul className="menu">
                {menu1.map((m, i) => (
                  <li key={i} className="menu-item"><a href={m.url}>{m.title}</a></li>
                ))}
              </ul>
            </div>
            <div className="col-2 bottom-box menu-box">
              <h5>{f.menu2Heading}</h5>
              <ul className="menu">
                {f.menu2.map((m, i) => (
                  <li key={i} className="menu-item"><a href={m.url}>{m.title}</a></li>
                ))}
              </ul>
            </div>
            <div className="col-3 bottom-box">
              <h5>{f.newsletterHeading}</h5>
              <div className="form-area">
                <span>הישארו מעודכנים על הטיולים שלנו:</span>
                <NewsletterForm consentText={s.consentText} />
              </div>
            </div>
            <div className="col-2 bottom-box text-center">
              <h5>{f.socialHeading}</h5>
              <div className="social-media-detail d-flex align-item-center justify-content-between">
                {f.social.map((x, i) => (
                  <a key={i} href={x.url} {...ext(x.url)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={x.icon} alt="" />
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="footer-tagline">
        <div className="container">
          <div className="row">
            <div className="col-8">
              <ul className="copyright_list">
                <li><p>{f.copyright}</p></li>
                {f.creditText && <li><a target="_blank" rel="noopener noreferrer" href={f.creditUrl}>{f.creditText}</a></li>}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
