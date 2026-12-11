"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { requestJson } from "./booking-api";

export type Slot = "morning" | "evening" | "full_day";
export type CalendarBlock = { blockDate: string; slotLabel: Slot };
export const slotNames: Record<Slot, string> = {
  morning: "Morning",
  evening: "Evening",
  full_day: "Full day",
};
const utcMonth = new Intl.DateTimeFormat("en-IN", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const utcDay = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
  year: "numeric",
});
const pad = (value: number) => String(value).padStart(2, "0");

export function displayDate(date: string) {
  return utcDay.format(new Date(date + "T12:00:00Z"));
}

export function studioToday(timezone: string) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: "year" | "month" | "day") =>
    parts.find((p) => p.type === type)!.value;
  return [part("year"), part("month"), part("day")].join("-");
}

export function isSlotBusy(date: string, slot: Slot, blocks: CalendarBlock[]) {
  return blocks.some(
    (b) =>
      b.blockDate === date &&
      (b.slotLabel === slot ||
        b.slotLabel === "full_day" ||
        slot === "full_day"),
  );
}

export function useAvailability(
  month: string,
  revision: number,
  enabled: boolean,
) {
  const [snapshot, setSnapshot] = useState<{
    key: string;
    blocks: CalendarBlock[];
    error: boolean;
  }>();
  const key = month + "/" + String(revision);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let inFlight = false;
    const fetchMonth = () => {
      if (inFlight || document.hidden) return;
      inFlight = true;
      requestJson<{ blocks: CalendarBlock[] }>(
        "/api/availability?month=" + month,
        undefined,
        controller.signal,
      )
        .then((data) => {
          if (!controller.signal.aborted)
            setSnapshot({ key, blocks: data.blocks, error: false });
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setSnapshot({ key, blocks: [], error: true });
        })
        .finally(() => {
          inFlight = false;
        });
    };
    fetchMonth();
    const refresh = window.setInterval(fetchMonth, 60000);
    window.addEventListener("focus", fetchMonth);
    document.addEventListener("visibilitychange", fetchMonth);
    return () => {
      controller.abort();
      window.clearInterval(refresh);
      window.removeEventListener("focus", fetchMonth);
      document.removeEventListener("visibilitychange", fetchMonth);
    };
  }, [month, key, enabled]);
  return snapshot?.key === key ? snapshot : undefined;
}

export function StudioCalendar({
  date,
  month,
  slot,
  today,
  blocks,
  loaded,
  preview,
  error,
  onDate,
  onMonth,
  onRefresh,
}: {
  date: string;
  month: string;
  slot: Slot;
  today: string;
  blocks: CalendarBlock[];
  loaded: boolean;
  error: boolean;
  preview: boolean;
  onDate: (date: string) => void;
  onMonth: (month: string) => void;
  onRefresh: () => void;
}) {
  const [year, monthNumber] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, monthNumber - 1, 1));
  const count = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const lastDate = new Date(Date.parse(today + "T12:00:00Z") + 365 * 86400000)
    .toISOString()
    .slice(0, 10);
  const offset = (first.getUTCDay() + 6) % 7;
  function changeMonth(amount: number) {
    const next = new Date(Date.UTC(year, monthNumber - 1 + amount, 1));
    onMonth(next.getUTCFullYear() + "-" + pad(next.getUTCMonth() + 1));
  }
  return (
    <div className="bs-calendar" aria-label="Date availability">
      <div className="bs-month">
        <h4 aria-live="polite">{utcMonth.format(first)}</h4>
        <div>
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            aria-label="Previous month"
            disabled={month <= today.slice(0, 7)}
          >
            <ChevronLeft size={19} />
          </button>
          <button
            type="button"
            aria-label="Next month"
            disabled={month >= lastDate.slice(0, 7)}
            onClick={() => changeMonth(1)}
          >
            <ChevronRight size={19} />
          </button>
        </div>
      </div>
      <div
        className="bs-days"
        aria-label={`${slotNames[slot]} dates for ${utcMonth.format(first)}`}
      >
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((day) => (
          <span className="bs-weekday" key={day}>
            {day}
          </span>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <span key={"space" + i} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const value = month + "-" + pad(i + 1);
          const outOfRange = value < today || value > lastDate;
          const busy = isSlotBusy(value, slot, blocks);
          const state = outOfRange
            ? "outside booking window"
            : busy
              ? "booked"
              : preview || error || !loaded
                ? "unknown"
                : "open";
          return (
            <button
              type="button"
              key={value}
              disabled={outOfRange || !loaded}
              data-state={state}
              className={date === value ? "is-chosen" : ""}
              aria-pressed={date === value}
              aria-label={
                displayDate(value) +
                ", " +
                (state === "unknown"
                  ? "availability unverified"
                  : state === "booked"
                    ? "booked, inquiry only"
                    : state)
              }
              aria-current={value === today ? "date" : undefined}
              onClick={() => onDate(value)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      {preview ? (
        <p className="bs-calendar-warning">
          Live date availability is unavailable in preview.
        </p>
      ) : error ? (
        <p className="bs-calendar-warning" role="status">
          Live availability is unavailable. Choose a preferred date for an
          inquiry.
          <button type="button" onClick={onRefresh}>
            <RotateCcw size={14} /> Refresh
          </button>
        </p>
      ) : !loaded ? (
        <p role="status" className="bs-calendar-warning">
          Checking the studio calendar…
        </p>
      ) : (
        <div className="bs-legend">
          <span>
            <i /> Open
          </span>
          <span>
            <i /> Booked · inquiry only
          </span>
          <span>
            <i /> Selected
          </span>
        </div>
      )}
    </div>
  );
}
