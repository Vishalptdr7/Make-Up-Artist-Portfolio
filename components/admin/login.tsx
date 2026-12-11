"use client";
import { useState, type FormEvent } from "react";
export function Login() {
  const [recover, setRecover] = useState(false);
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  async function signIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const f = new FormData(e.currentTarget);
    try {
      if (recover) {
        const response = await fetch("/api/auth/request-password-reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: String(f.get("email")).trim().toLowerCase() }),
        });
        if (response.ok) setSent(true);
        else setMessage(response.status === 429
          ? "Please wait five minutes before requesting another link."
          : "Could not request a reset link. Check the studio email settings or use owner setup.");
        return;
      }
      const res = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: f.get("email"),
          password: f.get("password"),
          rememberMe: false,
        }),
      });
      if (!res.ok) {
        setMessage(
          res.status === 429
            ? "Too many attempts. Please wait a minute."
            : res.status >= 500
              ? "Studio sign-in is unavailable. Check the database and authentication configuration."
              : "Check your email and password.",
        );
        return;
      }
      window.location.assign("/admin");
    } catch {
      setMessage("Could not reach the studio. Check your connection.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={signIn} className="studio-form">
      {recover && <p>Enter your owner email to receive a private password reset link.</p>}
      <label>
        Email address
        <input type="email" name="email" required autoComplete="username" onChange={() => setSent(false)} />
      </label>
      {!recover && <label>
        Password
        <input
          type="password"
          name="password"
          required
          autoComplete="current-password"
        />
      </label>}
      {sent && <p role="status">If this is the registered owner email, check your inbox and spam folder. The link works once and expires in one hour.</p>}
      {message && (
        <p role="alert" className="studio-error">
          {message}
        </p>
      )}
      <button className="studio-primary" disabled={busy || sent}>
        {recover ? (busy ? "Sending…" : sent ? "Request received" : "Email reset link") : (busy ? "Signing in…" : "Sign in")}
      </button>
      <button type="button" className="studio-text" disabled={busy} onClick={() => {
        setRecover(!recover);
        setSent(false);
        setMessage("");
      }}>
        {recover ? "Back to sign in" : "Forgot password?"}
      </button>
    </form>
  );
}
