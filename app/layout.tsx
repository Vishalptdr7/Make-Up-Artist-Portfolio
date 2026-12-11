import type { Metadata } from "next";
import { brand } from "@/lib/brand";
import "./globals.css";
import "./editorial.css";
import { brandName } from "@/components/brand/art";
export const metadata: Metadata = {
  applicationName: brandName,
  appleWebApp: { title: brandName },
  manifest: "/brand/site.webmanifest",
  title: {
    default: brandName + " | Bridal & Editorial Makeup Atelier",
    template: "%s | " + brandName,
  },
  description:
    "Explore bridal and editorial looks, compare packages and reserve your makeup session with " +
    brand.name +
    " in " +
    brand.city +
    ".",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Resolve the visitor preference before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: `(function(){
          var mode;
          try { mode = localStorage.getItem("atelier-theme"); } catch {}
          document.documentElement.dataset.theme = mode === "dark" || mode === "light"
            ? mode : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
        })()` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
