import type { BookingOffer } from "./offers";

export type AppliedBookingOffer = BookingOffer & { discountMinor: number };
export interface PricingRules {
  extraGuestMinor: number;
  travelPerKmMinor: number;
  includedKm: number;
  earlyBefore: string;
  earlyFeeMinor: number;
}
export interface QuoteInputs {
  venueDistanceKm: number;
  extraGuestCount: number;
  readyByTime: string;
}
export function projectedCallTime(readyByTime: string, durationMins: number) {
  const [hour, minute] = readyByTime.split(":").map(Number);
  const start = hour * 60 + minute - durationMins;
  const minutes = ((start % 1440) + 1440) % 1440;
  return {
    time:
      String(Math.floor(minutes / 60)).padStart(2, "0") +
      ":" +
      String(minutes % 60).padStart(2, "0"),
    previousDay: start < 0,
  };
}
export function slotTimingIssue(
  slotLabel: "morning" | "evening" | "full_day",
  readyByTime: string,
  durationMins: number,
) {
  const call = projectedCallTime(readyByTime, durationMins);
  if (call.previousDay)
    return "This appointment starts on the previous date. Send an inquiry to arrange the timing with your artist.";
  if (slotLabel === "full_day") return null;
  if (call.time < "12:00" && readyByTime > "12:00")
    return "This appointment spans noon. Choose a full-day slot or send an inquiry.";
  if (slotLabel === "morning" && readyByTime > "12:00")
    return "This appointment falls in the evening slot. Change the slot or send an inquiry.";
  if (slotLabel === "evening" && call.time < "12:00")
    return "This appointment falls in the morning slot. Change the slot or send an inquiry.";
  return null;
}

export function calculateQuote(
  pkg: { basePriceMinor: number; depositPercent: number; durationMins: number },
  rules: PricingRules,
  input: QuoteInputs,
  offer?: BookingOffer | null,
) {
  const baseMinor = pkg.basePriceMinor;
  const guestsMinor = input.extraGuestCount * rules.extraGuestMinor;
  const travelMinor = Math.round(
    Math.max(0, input.venueDistanceKm - rules.includedKm) *
      rules.travelPerKmMinor,
  );
  const callTime = projectedCallTime(input.readyByTime, pkg.durationMins);
  const earlyMinor =
    callTime.previousDay || callTime.time < rules.earlyBefore
      ? rules.earlyFeeMinor
      : 0;
  const subtotal = baseMinor + guestsMinor + travelMinor + earlyMinor;
  let appliedOffer: AppliedBookingOffer | undefined;
  if (offer) {
    if (
      !Number.isInteger(offer.discountPercent) ||
      offer.discountPercent < 1 ||
      offer.discountPercent > 100
    )
      throw new Error("Invalid studio offer percentage.");
    const { id, name, discountPercent, startDate, endDate } = offer;
    appliedOffer = {
      id,
      name,
      discountPercent,
      startDate,
      endDate,
      discountMinor: Math.round((subtotal * discountPercent) / 100),
    };
  }
  const totalAmountMinor = subtotal - (appliedOffer?.discountMinor ?? 0);
  const depositMinor = Math.round(
    (totalAmountMinor * pkg.depositPercent) / 100,
  );
  if (
    ![
      baseMinor,
      guestsMinor,
      travelMinor,
      earlyMinor,
      subtotal,
      totalAmountMinor,
      depositMinor,
    ].every((value) => Number.isSafeInteger(value) && value >= 0) ||
    depositMinor > totalAmountMinor
  )
    throw new Error("Invalid studio pricing.");
  return {
    baseMinor,
    ...(appliedOffer ? { appliedOffer } : {}),
    guestsMinor,
    travelMinor,
    earlyMinor,
    totalAmountMinor,
    depositMinor,
    balanceDueMinor: totalAmountMinor - depositMinor,
    currency: "INR" as const,
  };
}
