import type { Slot } from "./validation";

// These are studio wall-clock times. Never convert them to the visitor's time zone.
type ClockTime = { hour: number; minute: string; period: "AM" | "PM" };

export function clockParts(time: string): ClockTime {
  const [hours, minute] = time.split(":");
  const hour = Number(hours);
  return { hour: hour % 12 || 12, minute, period: hour < 12 ? "AM" : "PM" };
}

export function bookingTime({ hour, minute, period }: ClockTime) {
  const hours = hour % 12 + (period === "PM" ? 12 : 0);
  return String(hours).padStart(2, "0") + ":" + minute;
}

export function readyTimeForSlot(time: string, slot: Slot) {
  if (slot === "full_day") return time;
  return bookingTime({ ...clockParts(time), period: slot === "morning" ? "AM" : "PM" });
}

export function displayTime(time: string) {
  const { hour, minute, period } = clockParts(time);
  return `${hour}:${minute} ${period}`;
}
