"use client";

import Image from "next/image";
import { ArrowLeft, ArrowRight, Expand, Pause, Play } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { mediaUrl } from "@/lib/catalog/media";
import type { Catalog } from "@/lib/catalog/types";
import type { SectionCopy } from "@/lib/catalog/website";
import { EditorialTitle } from "./site-presentation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "./ui/dialog";
import "./credentials.css";

type CredentialItem = Catalog["credentials"][number];
const kindNames = {
  certificate: "Certificate",
  diploma: "Diploma",
  artist_photo: "Artist photo",
  achievement: "Achievement",
} as const;

function category(item: CredentialItem) {
  const label = kindNames[item.kind];
  return item.isDemo ? "Sample " + label.toLowerCase() : label;
}

const scrollTolerance = 2;
const slideInterval = 3000;
type Movement = "previous" | "next" | "first" | "last" | "advance";

function trackMetrics(track: HTMLDivElement) {
  const first = track.firstElementChild;
  if (!first) return null;
  const card = first.getBoundingClientRect();
  const next = first.nextElementSibling;
  const step = next
    ? next.getBoundingClientRect().left - card.left
    : card.width;
  if (step <= 0) return null;
  const limit = Math.max(0, track.scrollWidth - track.clientWidth);
  const left = Math.min(limit, Math.max(0, track.scrollLeft));
  return { cardWidth: card.width, step, limit, left };
}

export function Credentials({
  items,
  copy,
}: {
  items: CredentialItem[];
  copy: SectionCopy;
}) {
  const [openedId, setOpenedId] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const trackId = useId();
  const count = items.length;
  const [reducedMotion, setReducedMotion] = useState(true);
  const [playbackChoice, setPlaybackChoice] = useState<boolean | null>(null);
  const [inView, setInView] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const [position, setPosition] = useState({
    first: 0,
    last: 0,
    previous: false,
    next: false,
  });
  useEffect(() => {
    const node = track.current;
    if (!node || !copy.visible) return;
    let frame = 0;
    const measure = () => {
      const metrics = trackMetrics(node);
      if (!metrics) return;
      const { left, step, limit, cardWidth } = metrics;
      // Report fully visible cards. While swiping a single-card viewport,
      // report whichever card occupies the larger share of the viewport.
      let first = Math.max(0, Math.ceil((left - scrollTolerance) / step));
      let last = Math.min(
        count - 1,
        Math.floor(
          (left + node.clientWidth - cardWidth + scrollTolerance) / step,
        ),
      );
      if (first > last)
        first = last = Math.min(count - 1, Math.round(left / step));
      const previous = left > scrollTolerance;
      const next = left < limit - scrollTolerance;
      setPosition((current) =>
        current.first === first + 1 &&
        current.last === last + 1 &&
        current.previous === previous &&
        current.next === next
          ? current
          : { first: first + 1, last: last + 1, previous, next },
      );
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    node.addEventListener("scroll", schedule, { passive: true });
    return () => {
      node.removeEventListener("scroll", schedule);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [count, copy.visible]);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(preference.matches);
    sync();
    preference.addEventListener("change", sync);
    return () => preference.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const node = track.current;
    if (!node || !copy.visible || count < 2) return;
    let onScreen = false;
    const sync = () => setInView(onScreen && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      sync();
    });
    observer.observe(node);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [count, copy.visible]);

  const move = useCallback((direction: Movement) => {
    const node = track.current;
    if (!node) return;
    const metrics = trackMetrics(node);
    if (!metrics) return;
    const { left, limit, step } = metrics;
    const wrap = direction === "advance" && left >= limit - scrollTolerance;
    let target: number;
    switch (direction) {
      case "first":
        target = 0;
        break;
      case "last":
        target = limit;
        break;
      case "next":
      case "advance":
        target = wrap
          ? 0
          : (Math.floor((left + scrollTolerance) / step) + 1) * step;
        break;
      case "previous":
        target = (Math.ceil((left - scrollTolerance) / step) - 1) * step;
        break;
    }
    node.scrollTo({
      left: Math.min(limit, Math.max(0, target)),
      behavior:
        wrap || matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
    });
  }, []);

  const playbackEnabled = playbackChoice ?? !reducedMotion;
  const rotating =
    playbackEnabled &&
    inView &&
    copy.visible &&
    count > 1 &&
    (position.previous || position.next) &&
    !openedId &&
    !hovered &&
    !focused &&
    !touching;
  useEffect(() => {
    if (!rotating) return;
    // Measure from the start of each slide. Smooth scrolling must not restart the clock.
    const timer = window.setInterval(() => move("advance"), slideInterval);
    return () => window.clearInterval(timer);
  }, [rotating, move, count]);

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.target !== event.currentTarget ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey
    )
      return;
    const keys: Record<string, Movement> = {
      ArrowLeft: "previous",
      ArrowRight: "next",
      Home: "first",
      End: "last",
    };
    const direction = keys[event.key];
    if (direction) {
      event.preventDefault();
      move(direction);
    }
  }

  const active = items.find((item) => item.id === openedId);
  if (!copy.visible || !items.length) return null;
  return (
    <section
      className="credential-collection"
      id="credentials"
      aria-label={
        [copy.title, copy.accent].filter(Boolean).join(" ") || "Credentials"
      }
    >
      <div className="frame">
        <div className="section-heading">
          <div>
            {copy.eyebrow && (
              <span className="eyebrow dark-kicker">
                <i aria-hidden="true" />
                {copy.eyebrow}
              </span>
            )}
            {(copy.title || copy.accent) && (
              <h2>
                <EditorialTitle copy={copy} />
              </h2>
            )}
          </div>
          {copy.intro && <p>{copy.intro}</p>}
        </div>
        <div className="credential-carousel" data-count={Math.min(count, 4)}>
          {count > 1 && (
            <div
              className="credential-controls"
              hidden={
                position.first > 0 && !position.previous && !position.next
              }
            >
              <p
                className="credential-position"
                aria-atomic="true"
                aria-live={rotating ? "off" : "polite"}
              >
                {position.first > 0 && (
                  <>
                    {position.first}
                    {position.last > position.first
                      ? "–" + position.last
                      : ""}{" "}
                    of {count}
                  </>
                )}
              </p>
              <button
                type="button"
                className="credential-playback"
                aria-label={
                  playbackEnabled
                    ? "Pause automatic scrolling"
                    : "Play automatic scrolling"
                }
                aria-controls={trackId}
                onClick={() => setPlaybackChoice(!playbackEnabled)}
              >
                {playbackEnabled ? (
                  <Pause size={16} aria-hidden="true" />
                ) : (
                  <Play size={16} aria-hidden="true" />
                )}
                {playbackEnabled ? "Pause" : "Play"}
              </button>
              <button
                type="button"
                aria-label="Previous credential"
                aria-controls={trackId}
                disabled={!position.previous}
                onClick={() => move("previous")}
              >
                <ArrowLeft size={19} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Next credential"
                aria-controls={trackId}
                disabled={!position.next}
                onClick={() => move("next")}
              >
                <ArrowRight size={19} aria-hidden="true" />
              </button>
            </div>
          )}
          <div
            className="credential-grid"
            ref={track}
            id={trackId}
            role="group"
            aria-label="Credentials gallery"
            aria-roledescription="carousel"
            tabIndex={position.next || position.previous ? 0 : -1}
            onKeyDown={handleKey}
            onPointerEnter={(event) =>
              setHovered(event.pointerType !== "touch")
            }
            onPointerLeave={() => setHovered(false)}
            onFocusCapture={() => setFocused(true)}
            onBlurCapture={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                setFocused(false);
            }}
            onTouchStart={() => setTouching(true)}
            onTouchEnd={(event) => setTouching(event.touches.length > 0)}
            onTouchCancel={() => setTouching(false)}
          >
            {items.map((item, index) => (
              <article
                key={item.id}
                className="credential-item"
                aria-roledescription="slide"
                aria-label={`${index + 1} of ${count}`}
              >
                <button
                  type="button"
                  className="credential-thumb"
                  data-kind={item.kind}
                  aria-label={`Enlarge ${category(item).toLowerCase()}: ${item.title}`}
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    setOpenedId(item.id);
                  }}
                >
                  <Image
                    src={mediaUrl(item.imageId, 960)}
                    alt={item.alt || item.title}
                    fill
                    sizes={
                      count >= 4
                        ? "(max-width: 600px) 94vw, (max-width: 999px) 46vw, (max-width: 1500px) 32vw, 450px"
                        : "(max-width: 600px) 94vw, (max-width: 1500px) 48vw, 690px"
                    }
                    loading="lazy"
                  />
                  <span className="credential-expand" aria-hidden="true">
                    <Expand size={16} />
                  </span>
                </button>
                <p className="credential-kind">{category(item)}</p>
                <h3>{item.title}</h3>
                {(item.organization || item.year) && (
                  <p className="credential-attribution">
                    {[item.organization, item.year].filter(Boolean).join(" · ")}
                  </p>
                )}
                {item.caption && (
                  <p className="credential-caption">{item.caption}</p>
                )}
              </article>
            ))}
          </div>
        </div>
      </div>
      <Dialog
        open={!!active}
        onOpenChange={(open) => {
          if (!open) setOpenedId(null);
        }}
      >
        {active && (
          <DialogContent
            className="credential-dialog"
            closeLabel="Close image"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              trigger.current?.focus();
            }}
          >
            <div className="credential-dialog-image">
              <Image
                src={mediaUrl(active.imageId, 2200)}
                alt={active.alt || active.title}
                fill
                sizes="(max-width: 900px) 96vw, 1000px"
                loading="eager"
              />
            </div>
            <div className="credential-dialog-caption">
              <p className="credential-kind">{category(active)}</p>
              <DialogTitle>{active.title}</DialogTitle>
              <DialogDescription>
                {[active.organization, active.year].filter(Boolean).join(" · ")}
                {(active.organization || active.year) && active.caption
                  ? " — "
                  : ""}
                {active.caption}
              </DialogDescription>
              <a
                href={mediaUrl(active.imageId, 2400)}
                target="_blank"
                rel="noreferrer"
              >
                Open full-size image
              </a>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
