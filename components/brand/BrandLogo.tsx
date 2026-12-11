import "./brand.css";
import { brandName, inscription, layouts, monogram } from "./art";

export type LogoVariant = keyof typeof layouts;
export function BrandLogo({
  variant = "horizontal", theme = "auto", decorative = false, className = "",
}: {
  variant?: LogoVariant;
  theme?: "auto" | "light" | "dark";
  decorative?: boolean;
  className?: string;
}) {
  const layout = layouts[variant];
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={layout.box}
      className={`rg-logo rg-${variant} ${className}`} data-tone={theme}
      role={decorative ? undefined : "img"} aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : brandName} focusable="false">
      <g transform={layout.mark || undefined}>
        <path fill="var(--rg-gold,#936626)" fillRule="evenodd" d={monogram.initial} />
        <path fill="var(--rg-rose,#96544a)" d={monogram.curve} />
      </g>
      {layout.type && <g transform={layout.type}>
        <path fill="var(--rg-ink,#241c19)" fillRule="evenodd" d={inscription.ritu} />
        <path fill="none" stroke="var(--rg-ink,#241c19)" strokeWidth="1.85" strokeLinejoin="round" d={inscription.glam} />
        <path fill="none" stroke="var(--rg-gold,#936626)" strokeWidth="1.35" d={inscription.rules} />
      </g>}
    </svg>
  );
}
