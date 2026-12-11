import type { Metadata } from "next";
import "../studio.css";
export const metadata: Metadata = {
  title: "Studio workspace",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
