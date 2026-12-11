"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

export function OwnerPasswordSetup() {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token");
    setToken((previous) => previous || value || "");
    if (value) window.history.replaceState(null, "", window.location.pathname);
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get("password") || "");
    if (password !== data.get("confirm")) { setError("Enter the same password in both fields."); return; }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword: password }),
      });
      if (!response.ok) throw new Error("The setup link may have expired or already been used. Open a fresh private setup link.");
      form.reset(); setToken(""); setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not set your password. Please try again.");
    } finally { setBusy(false); }
  }
  if (token === null) return <p>Opening your private setup link…</p>;
  if (done) return <p role="status">Your password is ready. <Link className="studio-text" href="/admin/login">Sign in to edit your portfolio</Link></p>;
  if (!token) return <p>Open the private setup link issued for your owner account. <Link className="studio-text" href="/admin/login">Go to sign in</Link></p>;
  return <form className="studio-form" onSubmit={submit}>
    <label>New password<input required type="password" name="password" minLength={12} maxLength={128} autoComplete="new-password" /></label>
    <small>Use at least 12 characters.</small>
    <label>Confirm password<input required type="password" name="confirm" minLength={12} maxLength={128} autoComplete="new-password" /></label>
    {error && <p role="alert" className="studio-error">{error}</p>}
    <button type="submit" className="studio-primary" disabled={busy}>{busy ? "Saving…" : "Set owner password"}</button>
  </form>;
}
