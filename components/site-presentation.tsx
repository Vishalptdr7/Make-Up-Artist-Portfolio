import { MapPin } from "lucide-react";
import type { WebsiteSettings } from "@/lib/catalog/website";

export type SectionCopy = WebsiteSettings["sections"]["portfolio"];
type StudioBrand = WebsiteSettings["brand"];

export function StudioAddress({ brand, size }: { brand: StudioBrand; size: number }) {
  const address = [brand.city, brand.country].filter(Boolean).join(", ");
  const href = brand.mapUrl;
  if (!address && !href) return null;
  const content = (
    <>
      <MapPin size={size} aria-hidden="true" />
      <span>{address || "Studio location"}</span>
    </>
  );
  return href ? (
    <a
      className="studio-address"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={"Open studio location on the map in a new tab" + (address ? ": " + address : "")}
    >
      {content}
    </a>
  ) : (
    <span className="studio-address">{content}</span>
  );
}

export function EditorialTitle({
  copy,
}: {
  copy: Pick<SectionCopy, "title" | "accent">;
}) {
  return (
    <>
      {copy.title}
      {copy.title && copy.accent ? " " : ""}
      {copy.accent && <em>{copy.accent}</em>}
    </>
  );
}

export function studioText(
  template: string,
  brand: StudioBrand,
  year = new Date().getFullYear(),
) {
  const values: Record<string, string> = {
    year: String(year),
    name: brand.name,
    descriptor: brand.descriptor,
    city: brand.city,
    country: brand.country,
  };
  return template.replace(
    /\{(year|name|descriptor|city|country)\}/g,
    (_, key: string) => values[key],
  );
}

export function showLink(href: string, hiddenAnchors: string[]) {
  return !hiddenAnchors.includes(href.startsWith("/#") ? href.slice(1) : href);
}

export function instagramProfile(handle: string) {
  const username = handle.trim().replace(/^@/, "");
  return /^[A-Za-z0-9_.]{1,30}$/.test(username)
    ? { username, href: `https://www.instagram.com/${username}/` }
    : null;
}

function contrastingText(color: string) {
  const linear = (channel: string) => {
    const s = parseInt(channel, 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const luminance =
    0.2126 * linear(color.slice(1, 3)) +
    0.7152 * linear(color.slice(3, 5)) +
    0.0722 * linear(color.slice(5, 7));
  return luminance > 0.179 ? "#101010" : "#ffffff";
}

export function PublicTheme({
  palette,
  fonts,
}: Pick<WebsiteSettings, "palette" | "fonts">) {
  const editorial = '"Cormorant Garamond Variable", Georgia, serif';
  const classic = 'Georgia, "Times New Roman", serif';
  const sans = '"Inter Variable", Arial, sans-serif';
  const heading = { editorial, classic, modern: sans }[fonts.heading];
  const tokens: Record<string, string> = {
    "--brand-accent": palette.accent,
    "--brand-gold": palette.gold,
    "--color-ivory": palette.background,
    "--color-espresso": palette.text,
    "--color-rose-taupe": palette.surface,
    "--color-champagne": palette.gold,
    "--color-garnet": palette.accent,
    "--studio-on-accent": contrastingText(palette.accent),
    "--studio-on-ink": contrastingText(palette.text),
  };
  const colors = Object.entries(tokens)
    .filter(([, value]) => /^#[a-f\d]{6}$/i.test(value))
    .map(([name, value]) => `${name}:${value}`)
    .join(";");
  // Apply tokens to the document root so portaled dialogs inherit the brand.
  // Only hex colors and the fixed font stacks enter the stylesheet.
  return (
    <style>{`:root{${colors};--font-serif:${heading};--font-sans:${fonts.body === "serif" ? classic : sans};
    --line:color-mix(in srgb,var(--color-espresso) 15%,var(--color-ivory));
    --muted:color-mix(in srgb,var(--color-espresso) 68%,var(--color-ivory));
    --gold-ink:color-mix(in srgb,var(--color-champagne) 72%,var(--color-espresso));
    --gold-light:color-mix(in srgb,var(--color-champagne) 56%,white);
  }`}</style>
  );
}
