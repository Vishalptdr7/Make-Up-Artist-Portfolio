import type { Metadata } from "next";
import { brand } from "@/lib/brand";
import "./globals.css";
import "./editorial.css";
import { brandName } from "@/components/brand/art";
import { ConnectionNotice } from "@/components/connection-notice";
import { InitialTheme } from "@/components/theme-picker";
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
      <body>
        <InitialTheme />
        {children}
        <ConnectionNotice />
      </body>
    </html>
  );
}
