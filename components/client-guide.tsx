"use client";

import { useState } from "react";
import {
  BadgeCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Instagram,
  Plus,
  Printer,
  Star,
} from "lucide-react";
import type { Catalog } from "@/lib/catalog/types";
import { mediaUrl } from "@/lib/catalog/media";
import type { WebsiteSettings } from "@/lib/catalog/website";
import {
  EditorialTitle,
  instagramProfile,
  type SectionCopy,
} from "./site-presentation";
import "./studio.css";

type Guide = Catalog["prep"];

function downloadChecklist(guide: Guide, checked: Set<string>) {
  const lines = guide.flatMap((period, i) => [
    period.when + " — " + period.title,
    ...period.steps.map(
      (step, j) => (checked.has(i + "/" + j) ? "[x] " : "[ ] ") + step,
    ),
    "",
  ]);
  const file = new Blob(
    ["Pre-event skin prep checklist\n\n" + lines.join("\n")],
    { type: "text/plain;charset=utf-8" },
  );
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "skin-prep-checklist.txt";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function printChecklist(guide: Guide, checked: Set<string>) {
  const frame = document.createElement("iframe");
  frame.title = "Printable skin prep guide";
  frame.style.cssText =
    "position:fixed;bottom:0;right:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }
  doc.title = "Skin prep checklist";
  const styles = doc.createElement("style");
  styles.textContent =
    "@page{margin:18mm}body{font:11pt/1.5 system-ui;color:#211e1b}h1,h2{font-family:Georgia,serif;font-weight:400}h1{font-size:28pt}h2{font-size:16pt;margin-bottom:5px}section{break-inside:avoid}ul{list-style:none;padding:0}li{margin:.3em 0}";
  doc.head.appendChild(styles);
  const heading = doc.createElement("h1");
  heading.textContent = "Pre-event skin prep checklist";
  doc.body.appendChild(heading);
  guide.forEach((period, i) => {
    const section = doc.createElement("section");
    const title = doc.createElement("h2");
    title.textContent = period.when + " — " + period.title;
    const list = doc.createElement("ul");
    period.steps.forEach((step, j) => {
      const li = doc.createElement("li");
      li.textContent = (checked.has(i + "/" + j) ? "☑ " : "☐ ") + step;
      list.appendChild(li);
    });
    section.append(title, list);
    doc.body.appendChild(section);
  });
  win.addEventListener("afterprint", () => frame.remove(), { once: true });
  win.focus();
  win.print();
  window.setTimeout(() => frame.remove(), 120000);
}

function PrepTimeline({ guide, copy }: { guide: Guide; copy: SectionCopy }) {
  const [selected, setSelected] = useState(0);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const period = guide[selected] ?? guide[0];
  if (!period) return null;
  return (
    <section
      className="bs-section cg-prep"
      id="skin-prep"
      aria-labelledby="prep-title"
    >
      <div className="bs-inner">
        <div className="bs-section-heading">
          <div>
            {copy.eyebrow && <p className="bs-overline">{copy.eyebrow}</p>}
            <h2 id="prep-title">
              <EditorialTitle copy={copy} />
            </h2>
            {copy.intro && <p className="cg-section-intro">{copy.intro}</p>}
          </div>
          <div className="cg-print-actions">
            <button
              type="button"
              onClick={() => printChecklist(guide, checked)}
            >
              <Printer size={16} /> Print checklist
            </button>
            <button
              type="button"
              onClick={() => downloadChecklist(guide, checked)}
            >
              <Download size={16} /> Download
            </button>
          </div>
        </div>
        <div className="cg-timeline">
          <div className="cg-periods" aria-label="Preparation timeline">
            {guide.map((entry, i) => (
              <button
                key={entry.when + i}
                type="button"
                aria-pressed={selected === i}
                onClick={() => setSelected(i)}
              >
                {entry.when}
              </button>
            ))}
          </div>
          <div className="cg-tasks">
            <h3>{period.title}</h3>
            {period.steps.map((step, i) => {
              const key = selected + "/" + i;
              return (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={checked.has(key)}
                    onChange={(event) => {
                      const next = new Set(checked);
                      if (event.target.checked) next.add(key);
                      else next.delete(key);
                      setChecked(next);
                    }}
                  />
                  <span>{step}</span>
                </label>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

function Testimonials({ catalog, copy, whatsapp }: {
  catalog: Catalog;
  copy: WebsiteSettings["sections"]["reviews"];
  whatsapp: string;
}) {
  const [index, setIndex] = useState(0);
  const reviews = catalog.reviews;
  const review = reviews[index % reviews.length];
  const look = catalog.looks.find(item => item.id === review?.portfolioItemId);
  const phone = whatsapp.replace(/\D/g, "");
  const heading = copy.title || copy.accent ? <EditorialTitle copy={copy} /> : <>Client <em>reviews.</em></>;
  return (
    <section
      className="bs-section cg-reviews"
      id="reviews"
      aria-label={
        [copy.title, copy.accent].filter(Boolean).join(" ") ||
        copy.eyebrow ||
        "Client experiences"
      }
    >
      <div className={"bs-inner cg-review-layout" + (look ? "" : " cg-review-centered")}>
        {look && <a
          className="cg-review-look"
          href={`/?look=${encodeURIComponent(look.slug)}`}
          aria-label={`View finished look: ${look.title}`}
        >
          <img
            loading="lazy"
            decoding="async"
            alt={look.title}
            src={mediaUrl(look.media.coverImageId, 900)}
            width="640"
            height="700"
          />
          <span>View the finished look</span>
        </a>}
        <div className="cg-review-text">
          {copy.eyebrow && <p className="bs-overline">{copy.eyebrow}</p>}
          <h2>{heading}</h2>
          {copy.intro && <p className="cg-section-intro">{copy.intro}</p>}
          {review ? <div aria-live="polite" aria-atomic="true">
            <div
              className="cg-stars"
              aria-label={`${review.rating} out of 5 stars`}
            >
              {Array.from({ length: review.rating }, (_, i) => (
                <Star
                  size={15}
                  key={i}
                  fill="currentColor"
                  strokeWidth={1}
                  aria-hidden
                />
              ))}
            </div>
            <blockquote>“{review.reviewText}”</blockquote>
            <p className="cg-client-name">
              {review.clientName}
              {review.isVerified && (
                <span>
                  <BadgeCheck size={15} /> Verified client
                </span>
              )}
            </p>
            <p className="cg-event-label">
              {review.eventLabel}
              {catalog.demo && !/sample/i.test(review.eventLabel)
                ? " · Sample review"
                : ""}
            </p>
          </div>
          : copy.emptyText && <p className="cg-section-intro">{copy.emptyText}</p>}
          {phone && copy.shareLabel && <a className="cg-share-review" href={"https://wa.me/" + phone + (copy.shareMessage ? "?text=" + encodeURIComponent(copy.shareMessage) : "")}>{copy.shareLabel}</a>}
          {reviews.length > 1 && (
            <div className="cg-review-nav">
              <button
                type="button"
                aria-label="Previous client story"
                onClick={() =>
                  setIndex((index - 1 + reviews.length) % reviews.length)
                }
              >
                <ChevronLeft size={18} />
              </button>
              <span>
                {index + 1} / {reviews.length}
              </span>
              <button
                type="button"
                aria-label="Next client story"
                onClick={() => setIndex((index + 1) % reviews.length)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default function ClientGuide({
  catalog,
  website,
}: {
  catalog: Catalog;
  website: WebsiteSettings;
}) {
  const { brand, sections } = website;
  const profile = instagramProfile(brand.instagram);
  return (
    <div id="client-guide" className="cg-guide">
      {sections.kit.visible &&
        (catalog.brands.length > 0 || catalog.hygiene.length > 0) && (
          <section
            className="bs-section cg-kit"
            id="kit"
            aria-labelledby="kit-title"
          >
            <div className="bs-inner cg-kit-layout">
              <div>
                {sections.kit.eyebrow && (
                  <p className="bs-overline">{sections.kit.eyebrow}</p>
                )}
                <h2 id="kit-title">
                  <EditorialTitle copy={sections.kit} />
                </h2>
                {sections.kit.intro && (
                  <p className="cg-section-intro">{sections.kit.intro}</p>
                )}
                <div className="cg-brands">
                  {catalog.brands.map((brand) => (
                    <span key={brand}>{brand}</span>
                  ))}
                </div>
              </div>
              {catalog.hygiene.length > 0 && (
                <div className="cg-hygiene">
                  <h3>Hygiene protocol</h3>
                  <ul>
                    {catalog.hygiene.map((step, i) => (
                      <li key={i}>
                        <Check size={16} aria-hidden />
                        {step}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        )}
      {sections.faq.visible && catalog.faqs.length > 0 && (
        <section
          className="bs-section cg-faq"
          id="faq"
          aria-labelledby="faq-title"
        >
          <div className="bs-inner cg-faq-layout">
            <div>
              {sections.faq.eyebrow && (
                <p className="bs-overline">{sections.faq.eyebrow}</p>
              )}
              <h2 id="faq-title">
                <EditorialTitle copy={sections.faq} />
              </h2>
              {sections.faq.intro && (
                <p className="cg-section-intro">{sections.faq.intro}</p>
              )}
            </div>
            <div>
              {catalog.faqs.map((faq, i) => (
                <details key={i}>
                  <summary>
                    {faq.question}
                    <Plus size={18} strokeWidth={1.5} aria-hidden />
                  </summary>
                  <p>{faq.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}
      {sections.prep.visible && (
        <PrepTimeline guide={catalog.prep} copy={sections.prep} />
      )}
      {sections.instagram.visible &&
        (catalog.instagram.length > 0 || profile) && (
          <section
            className="bs-section cg-instagram"
            id="instagram"
            aria-labelledby="ig-title"
          >
            <div className="bs-inner">
              <div className="bs-section-heading">
                <div>
                  {sections.instagram.eyebrow && (
                    <p className="bs-overline">
                      <Instagram size={15} aria-hidden />
                      {sections.instagram.eyebrow}
                    </p>
                  )}
                  <h2 id="ig-title">
                    <EditorialTitle copy={sections.instagram} />
                  </h2>
                  {sections.instagram.intro && (
                    <p className="cg-section-intro">
                      {sections.instagram.intro}
                    </p>
                  )}
                </div>
                {profile && (
                  <a
                    className="cg-profile"
                    href={profile.href}
                    target="_blank"
                    rel="noreferrer"
                  >
                    @{profile.username}
                  </a>
                )}
              </div>
              <div className="cg-feed">
                {catalog.instagram.slice(0, 8).map((post) => (
                  <a
                    href={post.permalink}
                    target="_blank"
                    rel="noreferrer"
                    key={post.igMediaId}
                    aria-label={
                      post.caption
                        ? `View Instagram post: ${post.caption.slice(0, 90)}`
                        : "View studio post on Instagram"
                    }
                  >
                    <img
                      loading="lazy"
                      decoding="async"
                      src={post.mediaUrl}
                      alt={post.caption || "Studio makeup look"}
                      width="360"
                      height="360"
                    />
                    <Instagram size={16} />
                  </a>
                ))}
              </div>
            </div>
          </section>
        )}
      {sections.reviews.visible && <Testimonials catalog={catalog} copy={sections.reviews} whatsapp={brand.whatsapp} />}
    </div>
  );
}
