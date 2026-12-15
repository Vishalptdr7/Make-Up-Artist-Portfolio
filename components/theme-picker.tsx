"use client";

import { SunMoon, Moon, Sun } from "lucide-react";
import { useServerInsertedHTML } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Mode = "light" | "dark" | "system";
const key = "atelier-theme";

// Emit once in the initial HTML, never as a client-rendered script on retry.
export function InitialTheme() {
  const inserted = useRef(false);
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return <script dangerouslySetInnerHTML={{ __html: `(function(){
      var mode;
      try { mode = localStorage.getItem("${key}"); } catch {}
      document.documentElement.dataset.theme = mode === "dark" || mode === "light"
        ? mode : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    })()` }} />;
  });
  return null;
}

function apply(mode: Mode) {
  document.documentElement.dataset.theme = mode === "system"
    ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
    : mode;
}

export function ThemePicker() {
  const [mode, setMode] = useState<Mode>("system");
  useEffect(() => {
    let current: Mode = "system";
    const sync = () => {
      try {
        const saved = localStorage.getItem(key);
        current = saved === "dark" || saved === "light" ? saved : "system";
      } catch { /* Storage can be disabled in private browsing. */ }
      setMode(current);
      apply(current);
    };
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  useEffect(() => {
    if (mode !== "system") return;
    const media = matchMedia("(prefers-color-scheme: dark)");
    const update = () => apply("system");
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [mode]);

  const Icon = { light: Sun, dark: Moon, system: SunMoon }[mode];
  return (
    <label className="theme-picker" title={`Appearance (${mode})`}>
      <Icon size={19} aria-hidden="true" />
      <select aria-label="Appearance" value={mode} onChange={event => {
        const next = event.target.value as Mode;
        setMode(next);
        apply(next);
        try { localStorage.setItem(key, next); } catch { /* Keep the current page usable. */ }
      }}>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
        <option value="system">System</option>
      </select>
    </label>
  );
}
