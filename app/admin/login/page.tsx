import { ThemePicker } from "@/components/theme-picker";
import { StudioLogo } from "@/components/brand/StudioLogo";
import Link from "next/link";
import { redirect } from "next/navigation";
import { adminSession } from "@/lib/admin/http";
import { getWebsite } from "@/lib/catalog/read";
import { Login } from "@/components/admin/login";
export const dynamic = "force-dynamic";
export default async function LoginPage() {
  if (await adminSession()) redirect("/admin");
  const { brand } = await getWebsite();
  return (
    <main className="studio studio-entry">
      <ThemePicker />
      <Link className="studio-wordmark" href="/">
        <StudioLogo brand={brand} stacked />
      </Link>
      <div className="studio-login">
        <span className="studio-kicker">Artist access</span>
        <h1>Studio sign in</h1>
        <Login />
      </div>
      <p className="studio-under">
        <Link href="/">Return to the portfolio</Link>
      </p>
    </main>
  );
}
