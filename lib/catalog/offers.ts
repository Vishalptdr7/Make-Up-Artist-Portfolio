import type { ClientSession } from "mongoose";
import { calendarDay } from "../booking/validation";
import { connectDB } from "../db/connect";
import { SeasonalOffer } from "../db/models";
import { selectBookingOffer, type BookingOffer } from "../pricing/offers";
import { studioMode } from "../runtime/config";

export async function getActiveBookingOffer(
  at: Date = new Date(),
  session?: ClientSession,
): Promise<BookingOffer | null> {
  if (studioMode() === "preview") return null;
  await connectDB();
  const bookingDate = calendarDay(at);
  const campaigns = await SeasonalOffer.find({
    isActive: true,
    startDate: { $lte: bookingDate },
    endDate: { $gte: bookingDate },
  })
    .select("name startDate endDate discountPercent")
    .session(session ?? null)
    .lean();
  return selectBookingOffer(
    campaigns.map(({ _id, ...fields }) => ({ id: String(_id), ...fields })),
    bookingDate,
  );
}
