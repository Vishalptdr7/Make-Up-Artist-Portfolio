export type BookingOffer = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  discountPercent: number;
};

// Matching percentages favor the most recently started campaign, then a stable ID.
export function selectBookingOffer(
  offers: readonly BookingOffer[],
  bookingDate: string,
): BookingOffer | null {
  let best: BookingOffer | null = null;
  for (const offer of offers) {
    if (offer.startDate > bookingDate || offer.endDate < bookingDate) continue;
    if (
      !best ||
      offer.discountPercent > best.discountPercent ||
      (offer.discountPercent === best.discountPercent &&
        (offer.startDate > best.startDate ||
          (offer.startDate === best.startDate && offer.id < best.id)))
    )
      best = offer;
  }
  return best;
}
