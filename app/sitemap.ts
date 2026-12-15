import { studioOrigins } from "@/lib/runtime/hosting";
import type { MetadataRoute } from "next";
import { canonicalOrigin } from "@/lib/runtime/config";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = canonicalOrigin(studioOrigins().app, true);
  return origin ? [{ url: origin + "/" }] : [];
}
