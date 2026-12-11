import type { MetadataRoute } from "next";
import { canonicalOrigin } from "@/lib/runtime/config";
export const dynamic = "force-dynamic";
export default function robots(): MetadataRoute.Robots {
  const origin = canonicalOrigin(process.env.APP_URL, true);
  return {
    ...(origin && { sitemap: origin + "/sitemap.xml" }),
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/portal/", "/admin", "/api/"],
    },
  };
}
