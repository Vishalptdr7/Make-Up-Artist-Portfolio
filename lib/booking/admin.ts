import { Types } from "mongoose";
import { z } from "zod";
import { connectDB } from "../db/connect";
import { AvailabilityBlock, Booking, Inquiry, Outbox } from "../db/models";
import { repriceInquiry } from "./checkout";
import { ApiError } from "./http";
import { claimSlot, nextBookingCode, transaction } from "./locks";
import { hashPortalToken, makePortalToken } from "./portal";
import { calendarDay, futureDate, slotSchema, type Slot } from "./validation";
import { calculateQuote, slotTimingIssue } from "../pricing/calculate";

const idSchema = z.string().regex(/^[0-9a-f]{24}$/i);
export async function blockDate(date: string, slot: Slot, notes = "") {
  const blockDate = futureDate.parse(date);
  const slotLabel = slotSchema.parse(slot);
  return transaction((session) =>
    claimSlot(session, {
      blockDate,
      slotLabel,
      source: "manual_block",
      notes: z.string().max(1000).parse(notes),
    }),
  );
}
export async function unblockDate(id: string) {
  await connectDB();
  const removed = await AvailabilityBlock.deleteOne({
    _id: idSchema.parse(id),
    source: "manual_block",
  });
  if (!removed.deletedCount)
    throw new ApiError(404, "Manual block was not found.");
}
export async function rotatePortalToken(id: string) {
  await connectDB();
  const token = makePortalToken();
  const result = await Booking.updateOne(
    { _id: idSchema.parse(id), status: { $in: ["confirmed", "completed"] } },
    { $set: { portalTokenHash: hashPortalToken(token) } },
  );
  if (!result.matchedCount)
    throw new ApiError(404, "Confirmed booking was not found.");
  return token;
}
const menuAgreement = z.strictObject({
  durationMins: z.int().min(1).max(1440),
  basePriceMinor: z.int().min(0).max(100_000_000).optional(),
});
export async function convertInquiry(id: string, agreement?: unknown) {
  idSchema.parse(id);
  return transaction(async (session) => {
    const inquiry = await Inquiry.findOne({
      _id: id,
      status: { $in: ["new", "quoted"] },
    }).session(session);
    if (!inquiry) throw new ApiError(409, "This inquiry is no longer open.");
    futureDate.parse(inquiry.eventDate);
    let { pricing, durationMins } = await repriceInquiry(inquiry, session);
    const snapshot = inquiry.toObject();
    let selection = snapshot.serviceSelection;
    if (selection?.source === "menu") {
      const agreed = menuAgreement.safeParse(agreement);
      if (!agreed.success)
        throw new ApiError(422, "Enter the agreed appointment duration and service price before confirming.");
      const base = agreed.data.basePriceMinor ?? (selection.minPriceMinor === selection.maxPriceMinor ? selection.minPriceMinor : undefined);
      if (base == null || base < selection.minPriceMinor || base > selection.maxPriceMinor)
        throw new ApiError(422, "Enter the agreed service price within the range quoted to the client.");
      if (!snapshot.quoteTerms) throw new ApiError(409, "This inquiry has no saved booking terms.");
      durationMins = agreed.data.durationMins;
      const terms = { ...snapshot.quoteTerms, earlyFeeMinor:0, durationMins, depositPercent:0 };
      pricing = calculateQuote({ ...terms, basePriceMinor:base }, terms, inquiry, pricing.appliedOffer);
      selection = { ...selection, durationMins };
    } else if (agreement != null) {
      throw new ApiError(400, "This package already has agreed booking terms.");
    }
    const timingIssue = slotTimingIssue(
      inquiry.slotLabel,
      inquiry.readyByTime,
      durationMins,
    );
    if (timingIssue)
      throw new ApiError(
        422,
        "Agree a revised appointment time or slot with the client before confirming. " +
          timingIssue,
      );
    // An abandoned checkout may still point to this inquiry. Preserve the old booking's payment audit trail.
    const previous = await Booking.findOne({ inquiryId: inquiry._id }).session(
      session,
    );
    if (previous) {
      const expired =
        previous.status === "pending_deposit" &&
        previous.holdExpiresAt &&
        previous.holdExpiresAt.getTime() <= Date.now();
      if (!expired && previous.status !== "cancelled")
        throw new ApiError(
          409,
          "This inquiry already has a booking or an active checkout.",
        );
      await Booking.updateOne(
        { _id: previous._id },
        {
          $set: { status: "cancelled" },
          $unset: { inquiryId: "", holdExpiresAt: "" },
        },
        { session },
      );
    }
    const bookingId = new Types.ObjectId();
    await claimSlot(session, {
      blockDate: inquiry.eventDate,
      slotLabel: inquiry.slotLabel,
      bookingId,
      source: "booking",
    });
    const bookingCode = await nextBookingCode(session, inquiry.eventDate);
    const token = makePortalToken();
    await Booking.create(
      [
        {
          _id: bookingId,
          inquiryId: inquiry._id,
          bookingCode,
          packageId: inquiry.packageId,
          serviceSelection: selection,
          client: inquiry.client,
          eventDate: inquiry.eventDate,
          slotLabel: inquiry.slotLabel,
          readyByTime: inquiry.readyByTime,
          venueAddress: inquiry.venueAddress,
          status: "confirmed",
          portalTokenHash: hashPortalToken(token),
          pricing: {
            ...pricing,
            depositMinor: 0,
            balanceDueMinor: pricing.totalAmountMinor,
          },
        },
      ],
      { session },
    );
    inquiry.status = "converted";
    await inquiry.save({ session });
    await Outbox.create(
      [{ key: "calendar-" + bookingId, kind: "calendar", bookingId }],
      { session },
    );
    return { bookingId: String(bookingId), bookingCode, token };
  });
}

export async function cancelBooking(id: string) {
  idSchema.parse(id);
  return transaction(async (session) => {
    const booking = await Booking.findById(id).session(session);
    if (!booking) throw new ApiError(404, "Booking was not found.");
    const result = {
      bookingCode: booking.bookingCode,
      status: "cancelled" as const,
    };
    if (booking.status === "cancelled") return result;
    if (!["pending_deposit", "confirmed"].includes(booking.status))
      throw new ApiError(
        409,
        "Only a pending or confirmed booking can be cancelled.",
      );
    const wasConfirmed = booking.status === "confirmed";
    const now = new Date();
    booking.status = "cancelled";
    booking.cancelledAt = now;
    booking.portalTokenHash = undefined;
    booking.holdExpiresAt = undefined;
    await booking.save({ session });
    await AvailabilityBlock.deleteOne(
      { bookingId: booking._id, source: "booking" },
      { session },
    );
    if (wasConfirmed) {
      await Outbox.updateOne(
        {
          bookingId: booking._id,
          kind: "confirmation",
          completedAt: { $exists: false },
        },
        {
          $set: { completedAt: now },
          $unset: { sealedToken: "", lease: "", lastError: "" },
        },
        { session },
      );
      // A queued insert can finish immediately. A leased, in-flight insert keeps its place ahead of removal.
      await Outbox.updateOne(
        {
          bookingId: booking._id,
          kind: "calendar",
          completedAt: { $exists: false },
          lease: { $exists: false },
        },
        { $set: { availableAt: now } },
        { session },
      );
      await Outbox.updateOne(
        { key: "calendar-remove-" + booking._id },
        {
          $setOnInsert: {
            bookingId: booking._id,
            kind: "calendar_remove",
            availableAt: now,
          },
        },
        { upsert: true, session },
      );
    }
    return result;
  });
}

export async function completeBooking(id: string) {
  idSchema.parse(id);
  return transaction(async (session) => {
    const booking = await Booking.findById(id).session(session);
    if (!booking) throw new ApiError(404, "Booking was not found.");
    const result = {
      bookingCode: booking.bookingCode,
      status: "completed" as const,
    };
    if (booking.status === "completed") return result;
    if (
      booking.status !== "confirmed" ||
      booking.eventDate >= calendarDay(new Date())
    ) {
      throw new ApiError(
        409,
        "Only confirmed appointments from a previous studio day can be marked completed.",
      );
    }
    booking.status = "completed";
    booking.completedAt = new Date();
    await booking.save({ session });
    return result;
  });
}
