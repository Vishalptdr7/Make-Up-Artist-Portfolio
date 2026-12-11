import type { CSSProperties } from "react";
import type { WebsiteSettings } from "@/lib/catalog/website";
import { mediaUrl } from "@/lib/catalog/media";
import { BrandLogo } from "./BrandLogo";
import { brandName } from "./art";

export type LogoSettings = Pick<WebsiteSettings["brand"], "name" | "descriptor" | "logoImageId" | "logoHeight">;

// Supersede only the pre-rebrand upload, without rewriting the owner's saved record.
// Every new upload has its own public ID and takes precedence over the built-in art.
export function usesBuiltInLogo(id: string) {
  return !id || id === "atelier/portfolio/d19d1a77e25d161af48643039b39fe32";
}

export function StudioLogo({ brand, stacked = false }: { brand: LogoSettings; stacked?: boolean }) {
  const builtIn = usesBuiltInLogo(brand.logoImageId);
  const byline = [brand.name, brand.descriptor].filter(Boolean).join(" · ");
  return (
    <span className="rg-identity" data-custom={!builtIn} title={byline}
      style={{ "--rg-height": brand.logoHeight + "px" } as CSSProperties}>
      {builtIn ? (
        <>
          <span className="sr-only">{brandName}</span>
          <BrandLogo variant={stacked ? "stacked" : "horizontal"} decorative />
          {!stacked && <BrandLogo variant="compact" decorative />}
          {!stacked && <BrandLogo variant="monogram" decorative />}
        </>
      ) : (
        <img className="rg-upload" src={mediaUrl(brand.logoImageId, brand.logoHeight * 3)} alt={brand.name} />
      )}
      {byline && <span className="rg-byline">{byline}</span>}
    </span>
  );
}
