"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ChevronDown,
  Expand,
  Minimize,
  Sun,
  Clock3,
  Play,
  SlidersHorizontal,
  MoveHorizontal,
  Plus,
  Minus,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import { Button } from "./ui/button";
import type { Look, Tag } from "@/lib/catalog/types";
import { mediaUrl } from "@/lib/catalog/media";
import { EditorialTitle, type SectionCopy } from "./site-presentation";

const categories = [
  ["occasion", "Occasion"],
  ["technique", "Technique"],
  ["skin_tone", "Skin tone"],
] as const;
type Filters = Record<Tag["category"], string>;
const empty: Filters = { occasion: "", technique: "", skin_tone: "" };

function Photo({ look }: { look: Look }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const reduce = useReducedMotion();
  const clip = look.media.videoReelId;
  function start() {
    if (clip && !reduce && !failed)
      void video.current?.play().catch(() => setPlaying(false));
  }
  return (
    <div
      className="look-photo"
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") start();
      }}
      onPointerLeave={() => {
        video.current?.pause();
        setPlaying(false);
      }}
    >
      <Image
        src={mediaUrl(look.media.coverImageId, 800)}
        alt={look.title}
        fill
        sizes="(max-width: 650px) 92vw, (max-width: 950px) 44vw, 31vw"
      />
      {clip && !failed && (
        <video
          ref={video}
          muted
          playsInline
          loop
          preload="none"
          aria-hidden="true"
          className={playing ? "clip-on" : ""}
          src={mediaUrl(clip, 650, true)}
          onPlaying={() => setPlaying(true)}
          onError={() => setFailed(true)}
        />
      )}
      <span className="occasion-tag">
        {look.tags.find((t) => t.category === "occasion")?.name || "Beauty"}
      </span>
      {clip && (
        <span className="clip-icon">
          <Play size={13} fill="currentColor" />
        </span>
      )}
      <span className="expand-icon">
        <Expand size={16} />
      </span>
    </div>
  );
}
export function Lookbook({
  looks,
  copy,
  bookingLink,
  showGallery = true,
  initialSlug,
}: {
  looks: Look[];
  copy: SectionCopy;
  bookingLink: { label: string; href: string };
  showGallery?: boolean;
  initialSlug?: string;
}) {
  const [filters, setFilters] = useState<Filters>(empty);
  const [all, setAll] = useState(false);
  const [active, setActive] = useState<string | null>(initialSlug ?? null);
  const [reel, setReel] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotion();
  const read = useCallback(() => {
    const q = new URLSearchParams(window.location.search);
    setFilters({
      occasion: q.get("occasion") || "",
      technique: q.get("technique") || "",
      skin_tone: q.get("skin_tone") || "",
    });
    setActive(q.get("look"));
    setReel(false);
    setZoomed(false);
  }, []);
  useEffect(() => {
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [read]);
  function filter(next: Filters) {
    setFilters(next);
    setAll(false);
    const url = new URL(location.href);
    for (const [k, v] of Object.entries(next)) {
      if (v) url.searchParams.set(k, v);
      else url.searchParams.delete(k);
    }
    window.history.pushState(null, "", url);
  }
  function open(look: Look) {
    opener.current = document.activeElement as HTMLElement;
    const url = new URL(location.href);
    url.searchParams.set("look", look.slug);
    history.pushState(null, "", url);
    setActive(look.slug);
    setReel(false);
    setZoomed(false);
  }
  function close() {
    const url = new URL(location.href);
    url.searchParams.delete("look");
    history.replaceState(null, "", url);
    setActive(null);
    setReel(false);
  }
  const filtered = looks.filter((l) =>
    categories.every(
      ([c]) =>
        !filters[c] ||
        l.tags.some((t) => t.category === c && t.slug === filters[c]),
    ),
  );
  const selected = looks.find((l) => l.slug === active);
  const hasFilter = Object.values(filters).some(Boolean);
  const gallery = showGallery && (
    <section className="lookbook frame" id="portfolio">
      <div className="section-heading">
        <div>
          {copy.eyebrow && (
            <span className="eyebrow dark-kicker">
              <i />
              {copy.eyebrow}
            </span>
          )}
          <h2>
            <EditorialTitle copy={copy} />
          </h2>
        </div>
        {copy.intro && <p>{copy.intro}</p>}
      </div>
      <div className="filter-row">
        <div className="filter-controls">
          <button
            className={"filter-all" + (!hasFilter ? " current" : "")}
            onClick={() => filter(empty)}
            aria-pressed={!hasFilter}
          >
            All looks
          </button>
          {categories.map(([key, label]) => {
            const options = new Map(
              looks.flatMap((l) =>
                l.tags
                  .filter((t) => t.category === key)
                  .map((t) => [t.slug, t.name] as const),
              ),
            );
            return (
              <label
                className={"filter-select" + (filters[key] ? " chosen" : "")}
                key={key}
              >
                <span>{options.get(filters[key]) || label}</span>
                <ChevronDown size={13} />
                <select
                  aria-label={"Filter by " + label.toLowerCase()}
                  value={filters[key]}
                  onChange={(e) =>
                    filter({ ...filters, [key]: e.target.value })
                  }
                >
                  <option value="">All {label.toLowerCase()}s</option>
                  {Array.from(options, ([slug, name]) => (
                    <option key={slug} value={slug}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
        <span className="look-count" aria-live="polite">
          {String(filtered.length).padStart(2, "0")} looks
        </span>
      </div>
      <div className="look-grid">
        <AnimatePresence initial={false}>
          {(all ? filtered : filtered.slice(0, 3)).map((look) => (
            <motion.button
              type="button"
              className="look-card"
              key={look.slug}
              initial={reduced ? false : { opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.23 }}
              onClick={() => open(look)}
              aria-label={"Explore " + look.title}
            >
              <Photo look={look} />
              <div className="look-meta">
                <span>
                  {look.tags.find((t) => t.category === "technique")?.name}
                </span>
                <i />
                {look.lightingType}
              </div>
              <h3>{look.title}</h3>
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
      {!filtered.length && (
        <div className="no-looks">
          <SlidersHorizontal />
          <h3>No looks match this selection.</h3>
          <button className="text-action" onClick={() => filter(empty)}>
            Clear filters
          </button>
        </div>
      )}
      {filtered.length > 3 && (
        <Button
          variant="outline"
          className="collection-toggle"
          onClick={() => setAll(!all)}
        >
          {all ? <Minus size={15} /> : <Plus size={15} />}{" "}
          {all ? "Show fewer looks" : "View all " + filtered.length + " looks"}
        </Button>
      )}
    </section>
  );
  return (
    <>
      {gallery}
      <Dialog
        open={!!selected}
        onOpenChange={(v) => {
          if (!v) close();
        }}
      >
        {selected && (
          <DialogContent
            className={"look-dialog" + (zoomed ? " enlarged" : "")}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              (opener.current ?? document.getElementById("main-content"))
                ?.focus({ preventScroll: true });
            }}
          >
            <div className="dialog-photo">
              {reel && selected.media.videoReelId ? (
                <video
                  src={mediaUrl(selected.media.videoReelId, 900, true)}
                  autoPlay
                  muted
                  controls
                  playsInline
                  loop
                />
              ) : (
                <Image
                  src={mediaUrl(
                    selected.media.coverImageId,
                    zoomed ? 2000 : 1400,
                  )}
                  alt={selected.title}
                  fill
                  sizes={zoomed ? "100vw" : "(max-width:750px) 100vw, 52vw"}
                />
              )}
              <button
                className="photo-zoom"
                aria-pressed={zoomed}
                aria-label={
                  zoomed ? "Show look details" : "View full-screen photo"
                }
                onClick={() => setZoomed(!zoomed)}
              >
                {zoomed ? <Minimize size={18} /> : <Expand size={18} />}
              </button>
              {selected.media.videoReelId && !reel && (
                <button className="film-button" onClick={() => setReel(true)}>
                  <Play size={15} />
                  Watch the motion study
                </button>
              )}
            </div>
            <div className="dialog-copy">
              <span className="eyebrow dark-kicker">
                <i />
                {
                  selected.tags.find((t) => t.category === "occasion")?.name
                }{" "}
                edit
              </span>
              <DialogTitle>{selected.title}</DialogTitle>
              <DialogDescription>{selected.caption}</DialogDescription>
              <div className="look-details">
                <span>
                  <Clock3 size={16} />
                  {selected.stylingMins} minutes
                </span>
                <span>
                  <Sun size={16} />
                  {selected.lightingType}
                </span>
              </div>
              <h3>Product breakdown</h3>
              <ul className="products">
                {selected.products.map((p, i) => (
                  <li key={i}>
                    <small>{p.category}</small>
                    <strong>
                      {p.brand} · {p.productName}
                    </strong>
                    {p.shadeOrNotes && <span>{p.shadeOrNotes}</span>}
                  </li>
                ))}
              </ul>
              {bookingLink.label && (
                <a
                  className="book-date"
                  href={bookingLink.href}
                  onClick={close}
                >
                  {bookingLink.label}
                </a>
              )}
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
export function Comparison({ look, copy }: { look?: Look; copy: SectionCopy }) {
  const [position, setPosition] = useState(50);
  if (!look?.media.beforeImageId || !look.media.afterImageId) return null;
  return (
    <section className="comparison" id="comparison">
      <div className="frame comparison-inner">
        <div className="comparison-copy">
          {copy.eyebrow && (
            <span className="eyebrow dark-kicker">
              <i />
              {copy.eyebrow}
            </span>
          )}
          <h2>
            {copy.title}
            {copy.accent && (
              <>
                <br />
                <em>{copy.accent}</em>
              </>
            )}
          </h2>
          {copy.intro && <p>{copy.intro}</p>}
          {look.caption && <p>{look.caption}</p>}
          <span className="drag-note">
            <MoveHorizontal size={20} />
            Drag to compare the finish
          </span>
        </div>
        <div className="compare-image">
          <Image
            src={mediaUrl(look.media.afterImageId)}
            alt={look.title + " after makeup"}
            fill
            sizes="(max-width:700px) 100vw, 48vw"
          />
          <div
            className="before-layer"
            style={{ clipPath: "inset(0 " + (100 - position) + "% 0 0)" }}
          >
            <Image
              src={mediaUrl(look.media.beforeImageId)}
              alt={look.title + " before makeup"}
              fill
              sizes="(max-width:700px) 100vw, 48vw"
            />
          </div>
          <span className="comparison-label label-left">Before</span>
          <span className="comparison-label label-right">After</span>
          <div className="compare-line" style={{ left: position + "%" }}>
            <span>
              <MoveHorizontal size={19} />
            </span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            value={position}
            aria-label="Before and after image split"
            aria-valuetext={position + " percent before"}
            onChange={(e) => setPosition(+e.target.value)}
          />
        </div>
      </div>
    </section>
  );
}
