import type { AppliedBookingOffer } from "@/lib/pricing/calculate";

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function DiscountBreakdown({
  offer,
  totalMinor,
  grouped = false,
}: {
  offer?: AppliedBookingOffer | null;
  totalMinor: number;
  grouped?: boolean;
}) {
  if (!offer) return null;
  const subtotal = (
    <>
      <dt>Before discount</dt>
      <dd>{inr.format((totalMinor + offer.discountMinor) / 100)}</dd>
    </>
  );
  const saving = (
    <>
      <dt>
        {offer.name} ({offer.discountPercent}% off)
      </dt>
      <dd>−{inr.format(offer.discountMinor / 100)}</dd>
    </>
  );
  return grouped ? (
    <>
      <div>{subtotal}</div>
      <div>{saving}</div>
    </>
  ) : (
    <>
      {subtotal}
      {saving}
    </>
  );
}
