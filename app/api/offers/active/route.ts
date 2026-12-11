import { getActiveBookingOffer } from "@/lib/catalog/offers";
import { brand } from "@/lib/brand";
import { errorResponse } from "@/lib/booking/http";

export const dynamic = "force-dynamic";

function timeUntilNextStudioDay(now: Date) {
  const calendar = new Intl.DateTimeFormat("en-CA", {
    timeZone: brand.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const today = calendar.format(now);
  // The studio's next midnight can be 23 or 25 hours away around a clock change.
  let start = now.getTime(),
    end = start + 36 * 3600000;
  while (end - start > 100) {
    const middle = Math.floor((start + end) / 2);
    if (calendar.format(middle) === today) start = middle;
    else end = middle;
  }
  return Math.max(0, end - Date.now());
}

export async function GET() {
  try {
    const now = new Date();
    const offer = await getActiveBookingOffer(now);
    return Response.json(
      { offer, refreshAfterMs: timeUntilNextStudioDay(now) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
