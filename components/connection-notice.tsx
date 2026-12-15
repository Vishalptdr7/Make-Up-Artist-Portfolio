"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ThemePicker } from "@/components/theme-picker";
import { RotateCw, WifiOff } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Button } from "@/components/ui/button";
import styles from "./connection-notice.module.css";

export function StudioUnavailable({ retry }: { retry?: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [attempted, setAttempted] = useState(false);
  const [offline, setOffline] = useState(false);

  function tryAgain() {
    setAttempted(true);
    startTransition(() => {
      if (retry) retry();
      else router.refresh();
    });
  }

  useEffect(() => {
    const disconnected = () => setOffline(true);
    const connected = () => {
      setOffline(false);
      // Only reload the failed page. A working page may contain a draft.
      window.location.reload();
    };
    if (!navigator.onLine) disconnected();
    window.addEventListener("offline", disconnected);
    window.addEventListener("online", connected);
    return () => {
      window.removeEventListener("offline", disconnected);
      window.removeEventListener("online", connected);
    };
  }, []);

  return (
    <main className="service-message" id="studio-unavailable">
      <ThemePicker />
      <h1>{offline ? "You’re offline." : "The studio is temporarily unavailable."}</h1>
      <p role="status">
        {offline ? "Check your Wi-Fi or mobile data. We’ll try again when you reconnect."
          : pending ? "Reconnecting to the studio…"
          : attempted ? "We still can’t reach the studio. Please try again in a moment."
          : "Your request couldn’t be completed. Please try again in a moment."}
      </p>
      <Button onClick={tryAgain} disabled={pending} aria-busy={pending}>
        {pending ? "Trying again…" : "Try again"}
      </Button>
    </main>
  );
}

export function ConnectionNotice() {
  const notice = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<"idle" | "checking" | "failed">("idle");

  useEffect(() => {
    const dialog = notice.current!;
    const show = () => {
      if (document.getElementById("studio-unavailable")) return;
      setStatus("idle");
      if (!dialog.open) dialog.showModal();
    };
    const hide = () => dialog.close();
    const register = () => {
      if ("serviceWorker" in navigator && window.isSecureContext) {
        // Restricted storage must never prevent the live notice from working.
        navigator.serviceWorker.register("/sw.js").catch(() => {});
      }
    };
    const reconnect = () => {
      hide();
      register();
    };
    window.addEventListener("offline", show);
    window.addEventListener("online", reconnect);
    if (navigator.onLine) register();
    else show();
    return () => {
      window.removeEventListener("offline", show);
      window.removeEventListener("online", reconnect);
      hide();
    };
  }, []);

  async function retry() {
    setStatus("checking");
    try {
      const response = await fetch("/brand/site.webmanifest", {
        method: "HEAD", cache: "no-store", redirect: "error",
        signal: AbortSignal.timeout(6000),
      });
      if (response.ok) {
        notice.current?.close();
        return;
      }
    } catch {
      // Keep the current page and any form entries mounted.
    }
    setStatus("failed");
  }

  return (
    <dialog ref={notice} className={styles.notice} aria-labelledby="connection-title"
      aria-describedby="connection-description">
      <BrandLogo className={styles.logo} />
      <div className={styles.divider}><WifiOff aria-hidden size={23} /></div>
      <h2 id="connection-title">You’re <em>offline.</em></h2>
      <p id="connection-description">
        You can keep browsing this page. Reconnect to check availability or submit a form.
      </p>
      <p role="status">
        {status === "failed" && "Still offline. Check your Wi-Fi or mobile data."}
        {status === "checking" && "Checking your connection…"}
      </p>
      <Button onClick={retry} disabled={status === "checking"}>
        <RotateCw aria-hidden size={16} /> Try again
      </Button>
      <Button variant="link" onClick={() => notice.current?.close()}>Keep browsing</Button>
    </dialog>
  );
}
