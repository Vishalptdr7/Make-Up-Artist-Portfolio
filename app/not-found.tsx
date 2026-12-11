import { ThemePicker } from "@/components/theme-picker";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="service-message">
      <ThemePicker />
      <span className="eyebrow dark-kicker">404</span>
      <h1>Page not found</h1>
      <p>This link may have changed. You can find services and availability on the homepage.</p>
      <Link href="/">Return to the studio</Link>
    </main>
  );
}
