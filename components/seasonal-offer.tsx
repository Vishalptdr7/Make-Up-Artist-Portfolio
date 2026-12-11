"use client";

import { useEffect, useRef, useState } from "react";
import type { BookingOffer } from "@/lib/pricing/offers";
import { requestJson } from "./booking-api";

export function useCurrentBookingOffer(
  initial: BookingOffer | null,
  enabled: boolean,
) {
  const [offer, setOffer] = useState(initial);
  const refresh = useRef<() => void>(() => {});
  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    let request: AbortController | null = null;
    let midnight: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      if (document.hidden || request) return;
      const controller = new AbortController();
      request = controller;
      const deadline = setTimeout(() => controller.abort(), 12000);
      const sentAt = performance.now();
      try {
        const next = await requestJson<{
          offer: BookingOffer | null;
          refreshAfterMs: number;
        }>("/api/offers/active", undefined, controller.signal);
        if (!mounted) return;
        setOffer(next.offer);
        clearTimeout(midnight);
        const delay = Number.isFinite(next.refreshAfterMs)
          ? next.refreshAfterMs - (performance.now() - sentAt)
          : 60000;
        midnight = setTimeout(
          () => {
            setOffer(null);
            void read();
          },
          Math.max(100, delay),
        );
      } catch {
        if (mounted) setOffer(null);
      } finally {
        request = null;
        clearTimeout(deadline);
      }
    };
    refresh.current = read;
    void read();
    const interval = setInterval(read, 60000);
    window.addEventListener("focus", read);
    document.addEventListener("visibilitychange", read);
    return () => {
      mounted = false;
      request?.abort();
      clearInterval(interval);
      clearTimeout(midnight);
      window.removeEventListener("focus", read);
      document.removeEventListener("visibilitychange", read);
      refresh.current = () => {};
    };
  }, [enabled]);
  return { offer, refreshOffer: () => refresh.current() };
}

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const displayDay = (day: string) =>
  dateFormat.format(new Date(day + "T12:00:00Z"));

export function SeasonalOffer({
  offer,
  timezone,
}: {
  offer: BookingOffer;
  timezone: string;
}) {
  return (
    <aside
      id="seasonal-offer"
      className="bs-seasonal"
      aria-labelledby="seasonal-offer-title"
    >
      <div className="bs-seasonal-percent">
        <strong>{offer.discountPercent}%</strong>
        <span>off your booking</span>
      </div>
      <div>
        <p className="bs-overline">Seasonal offer</p>
        <h3 id="seasonal-offer-title">{offer.name}</h3>
        <p>
          Book {offer.startDate === offer.endDate ? "on" : "from"}{" "}
          <time dateTime={offer.startDate}>{displayDay(offer.startDate)}</time>
          {offer.startDate !== offer.endDate && (
            <>
              {" "}
              through{" "}
              <time dateTime={offer.endDate}>{displayDay(offer.endDate)}</time>
            </>
          )}{" "}
          ({timezone}) for a discount on the full booking total, including
          guests, travel and early calls.
        </p>
      </div>
    </aside>
  );
}
