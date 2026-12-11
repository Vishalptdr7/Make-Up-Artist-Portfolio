import { ThemePicker } from "@/components/theme-picker";
import Link from "next/link";
import { redirect } from "next/navigation";
import { adminSession } from "@/lib/admin/http";
import { ChangePassword } from "@/components/admin/change-password";

export default async function PasswordPage() {
  if (!(await adminSession())) redirect("/admin/login");
  return (
    <main className="studio studio-entry">
      <ThemePicker />
      <section className="studio-login">
        <span className="studio-kicker">Owner account</span>
        <h1>Change password</h1>
        <ChangePassword />
      </section>
      <p className="studio-under"><Link href="/admin">Return to dashboard</Link></p>
    </main>
  );
}
