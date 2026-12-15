import { studioOrigins } from "@/lib/runtime/hosting";
import { z } from "zod";
import { errorResponse, privateJson, RequestError, requireAdmin } from "@/lib/admin/http";
import { makeClientConfirmation } from "@/lib/booking/client-confirmation";
import { getWebsite } from "@/lib/catalog/read";
import { connectDB } from "@/lib/db/connect";
import { AvailabilityBlock, Booking, Inquiry } from "@/lib/db/models";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(request);
    const id = z.string().regex(/^[a-f\d]{24}$/i).parse((await context.params).id);
    await connectDB();
    const booking = await Booking.findOne({ _id: id, status: "confirmed" })
      .select("bookingCode inquiryId client.name client.phone eventDate slotLabel readyByTime venueAddress serviceSelection pricing.totalAmountMinor pricing.currency").lean();
    if (!booking) throw new RequestError(404, "A confirmed booking could not be found.");
    const reserved = await AvailabilityBlock.exists({
      bookingId: booking._id, blockDate: booking.eventDate, slotLabel: booking.slotLabel,
      source: "booking", expiresAt: { $exists: false },
    });
    if (!reserved) throw new RequestError(409, "The reservation could not be verified. Check the booking calendar before sharing a confirmation.");
    const selection = booking.serviceSelection;
    const inquiry = booking.inquiryId && (!selection?.name || !selection.durationMins || !booking.client?.phone)
      ? await Inquiry.findById(booking.inquiryId).select("submittedPackageName serviceSelection quoteTerms.durationMins client.phone").lean()
      : null;
    const { brand } = await getWebsite();
    try {
      return privateJson(makeClientConfirmation({
        reference: booking.bookingCode, name: booking.client?.name,
        service: selection?.name || inquiry?.serviceSelection?.name || inquiry?.submittedPackageName,
        duration: selection?.durationMins ?? inquiry?.serviceSelection?.durationMins ?? inquiry?.quoteTerms?.durationMins,
        eventDate: booking.eventDate, session: booking.slotLabel, ready: booking.readyByTime,
        venue: booking.venueAddress, total: booking.pricing?.totalAmountMinor, currency: booking.pricing?.currency,
      }, booking.client?.phone || inquiry?.client?.phone, brand.whatsapp, studioOrigins().app));
    } catch (error) {
      throw new RequestError(422, error instanceof Error ? error.message : "Check the saved appointment details.");
    }
  } catch (error) { return errorResponse(error); }
}
