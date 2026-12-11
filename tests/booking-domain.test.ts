import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  calculateQuote,
  projectedCallTime,
  slotTimingIssue,
} from "../lib/pricing/calculate";
import { eventSlots } from "../lib/integrations/calendar";
import { verifySignature } from "../lib/integrations/razorpay";
import { bookingForm } from "../lib/booking/validation";

test("pricing includes only excess travel, computes the actual call time and rounds paise once", () => {
  const pkg = { basePriceMinor: 850000, depositPercent: 35, durationMins: 120 };
  const rules = {
    extraGuestMinor: 150000,
    includedKm: 20,
    travelPerKmMinor: 3500,
    earlyBefore: "06:00",
    earlyFeeMinor: 50000,
  };
  const quote = calculateQuote(pkg, rules, {
    extraGuestCount: 2,
    venueDistanceKm: 22.5,
    readyByTime: "07:59",
  });
  assert.deepEqual(quote, {
    baseMinor: 850000,
    guestsMinor: 300000,
    travelMinor: 8750,
    earlyMinor: 50000,
    totalAmountMinor: 1208750,
    depositMinor: 423063,
    balanceDueMinor: 785687,
    currency: "INR",
  });
  assert.equal(
    calculateQuote(pkg, rules, {
      extraGuestCount: 0,
      venueDistanceKm: 19,
      readyByTime: "08:00",
    }).earlyMinor,
    0,
  );
  assert.deepEqual(projectedCallTime("01:30", 120), {
    time: "23:30",
    previousDay: true,
  });
});
test("calendar imports all-day, midnight-ending and midday-straddling events in studio time", () => {
  process.env.STUDIO_TIMEZONE = "Asia/Kolkata";
  const slots = (start: object, end: object) =>
    eventSlots({ id: "e", start, end }, "2030-01-01", "2030-01-04");
  assert.equal(slots({ date: "2030-01-01" }, { date: "2030-01-03" }).length, 4);
  assert.deepEqual(
    slots(
      { dateTime: "2030-01-01T18:00:00Z" },
      { dateTime: "2030-01-01T18:30:00Z" },
    ),
    [{ day: "2030-01-01", slot: "evening" }],
  );
  assert.deepEqual(
    slots(
      { dateTime: "2030-01-01T06:20:00Z" },
      { dateTime: "2030-01-01T06:40:00Z" },
    ).map((s) => s.slot),
    ["morning", "evening"],
  );
});
test("payment signatures bind the original bytes and reject malformed signatures", () => {
  const source = Buffer.from('{ "event": "payment.captured" }');
  const signature = createHmac("sha256", "test-key")
    .update(source)
    .digest("hex");
  assert.equal(verifySignature(source, signature, "test-key"), true);
  assert.equal(
    verifySignature(
      Buffer.from(JSON.stringify(JSON.parse(source.toString()))),
      signature,
      "test-key",
    ),
    false,
  );
  assert.equal(verifySignature(source, "invalid", "test-key"), false);
});
test("date and amount bounds reject invalid form data", () => {
  assert.equal(
    bookingForm.shape.eventDate.safeParse("2025-02-29").success,
    false,
  );
  assert.equal(bookingForm.shape.extraGuestCount.safeParse(-1).success, false);
  assert.equal(bookingForm.shape.readyByTime.safeParse("25:10").success, false);
  assert.equal(
    bookingForm.shape.venueDistanceKm.safeParse(Infinity).success,
    false,
  );
});
test("reservable slots contain the full service interval, with an exact noon boundary", () => {
  assert.equal(slotTimingIssue("morning", "12:00", 90), null);
  assert.equal(slotTimingIssue("evening", "13:30", 90), null);
  assert.match(slotTimingIssue("morning", "13:00", 90)!, /spans noon/);
  assert.match(slotTimingIssue("evening", "13:00", 90)!, /spans noon/);
  assert.equal(slotTimingIssue("full_day", "13:00", 90), null);
  assert.match(slotTimingIssue("full_day", "01:00", 90)!, /previous date/);
  assert.match(slotTimingIssue("evening", "09:00", 90)!, /morning/);
});
