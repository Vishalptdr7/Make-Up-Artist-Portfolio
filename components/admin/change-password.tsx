"use client";

import { useState, type FormEvent } from "react";

export function ChangePassword() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = data.get("currentPassword");
    const newPassword = data.get("newPassword");
    if (newPassword !== data.get("confirm")) return setMessage("The new passwords must match.");
    if (newPassword === currentPassword) return setMessage("Choose a different password.");
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      if (response.ok) {
        form.reset();
        setMessage("Password changed. Other devices have been signed out.");
      } else if (response.status === 401) {
        setMessage("Sign in again and check your current password.");
      } else if (response.status === 429) {
        setMessage("Please wait a minute before trying again.");
      } else {
        setMessage("Could not change your password. Check your current password and try again.");
      }
    } catch {
      setMessage("Could not reach the studio. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="studio-form" onSubmit={submit}>
      <label>Current password<input type="password" name="currentPassword" autoComplete="current-password" required /></label>
      <label>New password<input type="password" name="newPassword" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
      <small>Use 12–128 characters. Changing your password signs out other devices.</small>
      <label>Confirm new password<input type="password" name="confirm" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
      {message && <p role="status">{message}</p>}
      <button className="studio-primary" disabled={busy}>{busy ? "Saving…" : "Change password"}</button>
    </form>
  );
}
