import assert from "node:assert/strict";
import test from "node:test";
import { getDefaultWebsite, resolveWebsite } from "../lib/catalog/website";
import { calculateBeautyEstimate, guestRateMinor } from "../lib/catalog/beauty-booking";

test("inquiry-only sites retire the old deposit invitation and preserve custom copy", () => {
  const site = getDefaultWebsite();
  site.sections.payments.visible = false;
  const original = "Check the calendar, build your quote, and choose an inquiry or a deposit to secure your date.";
  site.sections.booking.intro = original;
  assert.doesNotMatch(resolveWebsite(site).sections.booking.intro, /deposit/i);
  site.sections.payments.visible = true;
  const publicView = resolveWebsite(site, false);
  assert.equal(publicView.sections.payments.visible, false);
  assert.doesNotMatch(publicView.sections.booking.intro, /deposit/i);
  assert.equal(site.sections.payments.visible, true);
  assert.equal(resolveWebsite(site).sections.booking.intro, original);
  site.sections.payments.visible = false;
  site.sections.booking.intro = "Ask about your celebration.";
  assert.equal(resolveWebsite(site).sections.booking.intro, site.sections.booking.intro);
});

test("menu estimates charge the midpoint per guest and only travel beyond 15 km", () => {
  const service = { basePriceMinor: 80000, maxPriceMinor: 100000 };
  const rules = {
    extraGuestMinor: guestRateMinor(service.basePriceMinor, service.maxPriceMinor),
    travelPerKmMinor: 2000, includedKm: 15, earlyBefore: "07:00", earlyFeeMinor: 0,
  };
  const estimate = (venueDistanceKm: number) => calculateBeautyEstimate(service, rules, {
    venueDistanceKm, extraGuestCount: 2, readyByTime: "10:00",
  });
  assert.equal(estimate(15).pricing.travelMinor, 0);
  const { pricing, maxTotalMinor } = estimate(17.5);
  assert.equal(pricing.guestsMinor, 180000);
  assert.equal(pricing.travelMinor, 5000);
  assert.equal(pricing.totalAmountMinor, 265000);
  assert.equal(maxTotalMinor, 285000);
});
