"use client";
import { ThemePicker } from "@/components/theme-picker";
import { Button } from "@/components/ui/button";
export default function StudioError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="service-message">
      <ThemePicker />
      <h1>The studio is temporarily unavailable.</h1>
      <p>Your request couldn’t be completed. Please try again in a moment.</p>
      <Button onClick={reset}>Try again</Button>
    </main>
  );
}
