import assert from "node:assert/strict";
import test from "node:test";
import { bookingTime, clockParts, displayTime, readyTimeForSlot } from "../lib/booking/clock";

test("ready-by times distinguish midnight, noon and evening", () => {
  assert.equal(displayTime("00:00"), "12:00 AM");
  assert.equal(displayTime("10:00"), "10:00 AM");
  assert.equal(displayTime("12:00"), "12:00 PM");
  assert.equal(displayTime("23:05"), "11:05 PM");
  assert.equal(bookingTime({ ...clockParts("00:15"), period: "PM" }), "12:15");
  assert.equal(bookingTime({ ...clockParts("21:05"), period: "AM" }), "09:05");
});

test("every selectable minute round-trips to the original booking time", () => {
  for (let i = 0; i < 1440; i++) {
    const time = String(Math.floor(i / 60)).padStart(2, "0") + ":" + String(i % 60).padStart(2, "0");
    assert.equal(bookingTime(clockParts(time)), time);
  }
});

test("changing the session sets only the period and full day keeps either choice", () => {
  assert.equal(readyTimeForSlot("10:00", "evening"), "22:00");
  assert.equal(readyTimeForSlot("19:47", "morning"), "07:47");
  assert.equal(readyTimeForSlot("12:05", "morning"), "00:05");
  assert.equal(readyTimeForSlot("00:05", "evening"), "12:05");
  for (const time of ["00:00", "11:59", "12:00", "23:59"]) {
    assert.equal(readyTimeForSlot(time, "full_day"), time);
  }
});
