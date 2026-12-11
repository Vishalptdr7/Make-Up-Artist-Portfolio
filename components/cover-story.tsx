"use client";
import Image, { getImageProps } from "next/image";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ChevronLeft, ChevronRight, CalendarDays, Pause, Play } from "lucide-react";
import { heroPortraits } from "@/lib/catalog/hero-portraits";
import type { Look } from "@/lib/catalog/types";
import type { WebsiteSettings } from "@/lib/catalog/website";
import { mediaUrl } from "@/lib/catalog/media";
import { showLink, StudioAddress } from "./site-presentation";

const bridalCover = {
  image: "/images/bridal-hero.webp",
  alt: "Bridal portrait in antique gold, jasmine and vermilion silk",
  name: "The Bridal Edit",
};
function BridalPhoto({ alt, priority }: { alt: string; priority: boolean }) {
  const loading = priority ? "eager" : "lazy";
  const desktop = getImageProps({
    src: bridalCover.image,
    alt,
    loading,
    fill: true,
    sizes: "100vw",
  }).props;
  const mobile = getImageProps({
    src: "/images/bridal-mobile.webp",
    alt,
    loading,
    width: 880,
    height: 793,
    sizes: "100vw",
  }).props;
  return (
    <>
      {priority && (
        <>
          <link
            rel="preload"
            as="image"
            media="(max-width: 700px)"
            imageSrcSet={mobile.srcSet}
            imageSizes={mobile.sizes}
          />
          <link
            rel="preload"
            as="image"
            media="(min-width: 701px)"
            imageSrcSet={desktop.srcSet}
            imageSizes={desktop.sizes}
          />
        </>
      )}
      <picture>
        <source
          media="(max-width: 700px)"
          srcSet={mobile.srcSet}
          sizes={mobile.sizes}
        />
        <img
          {...desktop}
          fetchPriority={priority ? "high" : "auto"}
          alt={alt}
        />
      </picture>
    </>
  );
}
export function CoverStory({
  looks,
  website,
  demo,
  hiddenAnchors,
}: {
  looks: Look[];
  website: WebsiteSettings;
  demo: boolean;
  hiddenAnchors: string[];
}) {
  const { hero, brand } = website;
  const featured = looks.filter((l) => l.isFeatured);
  const curated = hero.slides.flatMap((slide) => {
    const look = looks.find((item) => item.slug === slide.lookSlug);
    return look ? [{ look, caption: slide.caption, alt: slide.alt }] : [];
  });
  const selection = curated.length
    ? curated
    : (featured.length ? featured : looks)
        .slice(0, 10)
        .map((look) => ({ look, caption: "", alt: "" }));
  const stories = selection.map(({ look, caption, alt }) => {
    const bridal = look.media.coverImageId === "/images/look-1.webp";
    return {
      image: bridal
        ? bridalCover.image
        : mediaUrl(look.media.coverImageId, 1600),
      name: caption || (demo && bridal ? bridalCover.name : look.title),
      alt: alt || (demo && bridal ? bridalCover.alt : look.title),
    };
  });
  if (!stories.length && hero.showFallbackPhoto) stories.push(bridalCover);
  for (const id of hero.editorialIds) {
    const portrait = heroPortraits.find(item => item.id === id);
    if (portrait) stories.push(portrait);
  }
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState(false);
  const container = useRef<HTMLElement>(null);
  const count = stories.length;
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPlaying(!motion.matches);
    update();
    motion.addEventListener("change", update);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    if (container.current) observer.observe(container.current);
    return () => { observer.disconnect(); motion.removeEventListener("change", update); };
  }, []);
  useEffect(() => {
    if (!playing || !visible || count < 2) return;
    const timer = window.setTimeout(() => setIndex(i => (i + 1) % count), 3000);
    return () => window.clearTimeout(timer);
  }, [count, index, playing, visible]);
  const story = stories[index] || stories[0];
  const wide = story?.image === bridalCover.image;
  return (
    <section
      ref={container}
      className={"cover-story " + (!story ? "story-empty" : wide ? "story-0" : "story-1")}
      aria-label="Featured beauty editorials"
    >
      {stories.map((slide, i) => {
        const active = i === index;
        if (!active && i !== (index + 1) % count && i !== (index + count - 1) % count) return null;
        return <div className={"cover-photo hero-frame" + (slide.image === bridalCover.image ? " hero-wide" : "")}
          key={i} aria-hidden={!active}>
          {slide.image === bridalCover.image ? (
            <BridalPhoto alt={slide.alt} priority={active} />
          ) : (
            <Image
              src={slide.image}
              alt={slide.alt}
              fill
              loading="eager"
              fetchPriority={active ? "high" : "low"}
              sizes="(max-width: 700px) 100vw, 55vw"
            />
          )}
        </div>;
      })}
      <div className="cover-shade" />
      <div className="frame cover-inner">
        <div className="cover-copy">
          {hero.eyebrow && (
            <span className="eyebrow cover-kicker">
              <i />
              {hero.eyebrow}
            </span>
          )}
          <h1>
            {hero.heading}
            {hero.accent && (
              <>
                <br />
                <em>{hero.accent}</em>
              </>
            )}
          </h1>
          {hero.description && <p>{hero.description}</p>}
          <div className="cover-actions">
            {hero.primary.label &&
              showLink(hero.primary.href, hiddenAnchors) && (
                <a className="cover-primary" href={hero.primary.href}>
                  <CalendarDays size={16} />
                  {hero.primary.label}
                </a>
              )}
            {hero.secondary.label &&
              showLink(hero.secondary.href, hiddenAnchors) && (
                <a className="cover-secondary" href={hero.secondary.href}>
                  {hero.secondary.label} <ArrowDown aria-hidden="true" size={16} />
                </a>
              )}
          </div>
        </div>
        <div className="cover-bottom">
          <span className="hero-location">
            <StudioAddress brand={brand} size={14} />
            {brand.travelNote && (
              <>
                <span className="location-dot">·</span>
                <span className="destination">{brand.travelNote}</span>
              </>
            )}
          </span>
          {story && (
            <div className="story-nav" role="group" aria-label="Featured photograph">
              <span aria-live={playing ? "off" : "polite"}>{story.name}</span>
              {stories.length > 1 && (
                <>
                  <div className="story-count">
                    <b>{String(index + 1).padStart(2, "0")}</b>
                    <i />
                    {String(stories.length).padStart(2, "0")}
                  </div>
                  <button type="button" aria-label={playing ? "Pause slideshow" : "Play slideshow"}
                    onClick={() => setPlaying(value => !value)}>
                    {playing ? <Pause size={15} /> : <Play size={15} />}
                  </button>
                  <button
                    onClick={() =>
                      setIndex((index + stories.length - 1) % stories.length)
                    }
                    aria-label="Previous photograph"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    onClick={() => setIndex((index + 1) % stories.length)}
                    aria-label="Next photograph"
                  >
                    <ChevronRight size={16} />
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
