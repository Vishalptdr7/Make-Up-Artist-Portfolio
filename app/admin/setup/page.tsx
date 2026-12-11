import { ThemePicker } from "@/components/theme-picker";
import { OwnerPasswordSetup } from "@/components/admin/owner-password-setup";
export default function OwnerSetup() {
  return <main className="studio studio-entry">
      <ThemePicker />
    <section className="studio-login">
      <span className="studio-kicker">Private owner access</span>
      <h1>Choose your password</h1>
      <OwnerPasswordSetup />
    </section>
  </main>;
}
