import {
  beautyMenuKeys,
  type BeautyMenuCategory,
  type BeautyMenuKey,
  type BeautyMenus,
} from "./beauty-menus";
import { calculateQuote, type PricingRules, type QuoteInputs } from "../pricing/calculate";
import type { BookingOffer } from "../pricing/offers";

type PublicCategory = BeautyMenuCategory & { key: BeautyMenuKey };

export function visibleBeautyCategories(menus: BeautyMenus): PublicCategory[] {
  return beautyMenuKeys.filter((key) => menus[key].isVisible)
    .sort((a,b) => (menus[a].displayOrder ?? beautyMenuKeys.indexOf(a)) -
      (menus[b].displayOrder ?? beautyMenuKeys.indexOf(b)))
    .map((key) => ({
    ...menus[key],
    key,
    services: menus[key].services.filter((service) => service.isVisible),
  }));
}

export function buildBeautyBookingOptions(categories: PublicCategory[]) {
  return categories.flatMap((category) =>
    category.services.map((service) => {
      const id = `menu:${category.key}:${service.id}`;
      return {
        type: "beauty_service" as const,
        id,
        slug: id,
        name: service.name,
        description: service.speciality,
        menuKey: category.key,
        categoryTitle: category.title,
        basePriceMinor: service.minPriceMinor,
        maxPriceMinor: service.maxPriceMinor,
        durationMins: 0,
        depositPercent: 0,
      };
    }),
  );
}

export type BeautyBookingOption = ReturnType<typeof buildBeautyBookingOptions>[number];

export function guestRateMinor(minPriceMinor: number, maxPriceMinor: number) {
  return Math.round((minPriceMinor + maxPriceMinor) / 2);
}

export function calculateBeautyEstimate(
  service: Pick<BeautyBookingOption, "basePriceMinor" | "maxPriceMinor">,
  rules: PricingRules,
  input: QuoteInputs,
  offer?: BookingOffer | null,
) {
  // Menu entries specify a price range. Appointment timing is agreed with the artist.
  const estimateRules = { ...rules, earlyFeeMinor: 0 };
  const estimateAt = (basePriceMinor: number) =>
    calculateQuote({ basePriceMinor, durationMins: 0, depositPercent: 0 }, estimateRules, input, offer);
  const pricing = estimateAt(service.basePriceMinor);
  const maxTotalMinor = service.maxPriceMinor === service.basePriceMinor
    ? pricing.totalAmountMinor
    : estimateAt(service.maxPriceMinor).totalAmountMinor;
  return { pricing, maxTotalMinor };
}
