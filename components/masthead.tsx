"use client";
import { useEffect, useState } from "react";
import { ThemePicker } from "./theme-picker";
import { Menu, X, CalendarDays, MessageCircle, ArrowUpRight, Mail } from "lucide-react";
import type { WebsiteSettings } from "@/lib/catalog/website";
import { StudioLogo } from "@/components/brand/StudioLogo";
import { brandName } from "./brand/art";
import { instagramProfile, showLink, StudioAddress, studioText } from "./site-presentation";

export function Flower({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      width="32"
      height="36"
      viewBox="0 0 36 40"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
    >
      <ellipse cx="18" cy="20" rx="5.5" ry="15" />
      <ellipse cx="18" cy="20" rx="5.5" ry="15" transform="rotate(60 18 20)" />
      <ellipse cx="18" cy="20" rx="5.5" ry="15" transform="rotate(120 18 20)" />
      <circle cx="18" cy="20" r="1.7" fill="currentColor" />
    </svg>
  );
}
export function Wordmark({ brand }: Pick<WebsiteSettings, "brand">) {
  return (
    <a
      className="wordmark"
      href="#top"
      aria-label={brandName + " home, " + brand.name}
    >
      <StudioLogo brand={brand} />
    </a>
  );
}
export function Masthead({
  website,
  hiddenAnchors,
}: {
  website: WebsiteSettings;
  hiddenAnchors: string[];
}) {
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const dismiss = (event: PointerEvent) => {
      if (!(event.target instanceof Element && event.target.closest("#mobile-nav, .menu-toggle"))) setMenu(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenu(false);
        document.querySelector<HTMLButtonElement>(".menu-toggle")?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [menu]);
  const { brand, navigation } = website;
  const links = navigation.links.filter((link) =>
    showLink(link.href, hiddenAnchors),
  );
  return (
    <>
    <div id="top" aria-hidden="true" />
    <header className="site-header">
      <div className="frame mast">
        <Wordmark brand={brand} />
        <nav aria-label="Main navigation">
          {links.map(({ label, href }, i) => (
            <a key={i} href={href}>
              {label}
            </a>
          ))}
        </nav>
        <div className="mast-actions">
          {navigation.booking.label &&
            showLink(navigation.booking.href, hiddenAnchors) && (
              <a href={navigation.booking.href} className="book-date">
                <CalendarDays size={15} />
                {navigation.booking.label}
              </a>
            )}
          <ThemePicker />
          {links.length > 0 && (
            <button
              type="button"
              className="menu-toggle"
              aria-label={menu ? "Close menu" : "Open menu"}
              aria-expanded={menu}
              aria-controls="mobile-nav"
              onClick={() => setMenu(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          )}
        </div>
      </div>
      {menu && (
        <nav
          id="mobile-nav"
          className="mobile-nav"
          aria-label="Mobile navigation"
        >
          {links.map(({ label, href }, i) => (
            <a key={i} href={href} onClick={() => setMenu(false)}>
              {label} <ArrowUpRight size={17} aria-hidden="true" />
            </a>
          ))}
        </nav>
      )}
    </header>
    </>
  );
}
export function Footer({
  hasSampleImages,
  website,
  hiddenAnchors,
}: {
  hasSampleImages: boolean;
  website: WebsiteSettings;
  hiddenAnchors: string[];
}) {
  const [contact, setContact] = useState(false);
  const { brand, footer } = website;
  const links = footer.links.filter((link) => showLink(link.href, hiddenAnchors));
  const profile = instagramProfile(brand.instagram);
  const whatsapp = brand.whatsapp.replace(/^\+/, "");
  return (
    <>
      <footer className="site-footer">
        <div className="frame">
          <div className="footer-top">
            <Wordmark brand={brand} />
            <span className="footer-location">
              <StudioAddress brand={brand} size={16} />
            </span>
          </div>
          {brand.bio && <p className="studio-bio">{brand.bio}</p>}
          {(links.length > 0 || profile || brand.email) && (
            <div className="footer-bottom">
              {links.length > 0 && (
                <nav aria-label="Footer navigation" className="footer-links">
                  {links.map(({ label, href }, i) => (
                    <a key={i} href={href}>{label}</a>
                  ))}
                </nav>
              )}
              {(profile || brand.email) && (
                <div className="footer-contact">
                  {profile && (
                    <a href={profile.href} target="_blank" rel="noreferrer">
                      Instagram <ArrowUpRight size={16} aria-hidden="true" />
                    </a>
                  )}
                  {brand.email && (
                    <a href={"mailto:" + brand.email}>
                      <Mail size={16} aria-hidden="true" />
                      <span>{brand.email}</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          )}
          <small className="footer-credit">
              {studioText(footer.copyright, brand)}
              {hasSampleImages && (
                <span className="asset-credit">
                  Preview collection includes AI-generated editorial
                  photography.
                </span>
              )}
          </small>
        </div>
      </footer>
      {whatsapp ? (
        <a
          className="quick-chat"
          href={"https://wa.me/" + whatsapp}
          target="_blank"
          rel="noreferrer"
          aria-label="Chat with the studio on WhatsApp"
        >
          <MessageCircle />
        </a>
      ) : showLink("#booking", hiddenAnchors) ? (
        <>
          <button
            className="quick-chat"
            aria-label="Contact the studio"
            aria-expanded={contact}
            onClick={() => setContact(!contact)}
          >
            {contact ? <X /> : <MessageCircle />}
          </button>
          {contact && (
            <div className="chat-popover">
              {footer.contactHeading && (
                <strong>{footer.contactHeading}</strong>
              )}
              {footer.contactText && <p>{footer.contactText}</p>}
              <a href="#booking" onClick={() => setContact(false)}>
                {footer.contactLabel}
              </a>
            </div>
          )}
        </>
      ) : null}
    </>
  );
}
