import { z } from "zod";
import {
  AvailabilityBlock,
  Booking,
  CalendarSnapshot,
  Inquiry,
  Outbox,
  Payment,
} from "../db/models";
import { ApiError } from "./http";
import { physicalSlots, transaction } from "./locks";
import { hashPortalToken, makePortalToken } from "./portal";
import { queueConfirmation } from "./confirmation";
import { connectDB } from "../db/connect";

const envelope = z.object({ event: z.string().max(100), payload: z.unknown() });
const payload = z.object({
  payment: z.object({
    entity: z.object({
      id: z.string().regex(/^pay_[a-zA-Z0-9]+$/),
      order_id: z
        .string()
        .regex(/^order_[a-zA-Z0-9]+$/)
        .nullable(),
      amount: z.int().positive(),
      currency: z.string(),
      status: z.string(),
    }),
  }),
});

export async function applyRazorpayEvent(raw: unknown) {
  const event = envelope.parse(raw);
  if (event.event !== "payment.captured" && event.event !== "payment.failed")
    return { ignored: true };
  const entity = payload.parse(event.payload).payment.entity;
  if (!entity.order_id) return { ignored: true };
  if (event.event === "payment.failed") {
    if (entity.status !== "failed")
      throw new ApiError(400, "Invalid payment event.");
    if (entity.currency !== "INR") return { ignored: true };
    await connectDB();
    const order = {
      gatewayOrderId: entity.order_id,
      amountMinor: entity.amount,
      currency: "INR" as const,
    };
    const previous = await Payment.updateOne(
      {
        ...order,
        status: { $in: ["created", "failed"] },
      },
      {
        $set: { status: "failed" },
        $addToSet: { failedAttemptIds: entity.id },
      },
    );
    if (!previous.matchedCount) {
      // Webhooks for an earlier attempt can arrive after another attempt was captured.
      await Payment.updateOne(
        {
          ...order,
          status: { $in: ["captured", "refunded"] },
          gatewayPaymentId: { $ne: entity.id },
        },
        { $addToSet: { failedAttemptIds: entity.id } },
      );
    }
    return { received: true };
  }
  if (entity.status !== "captured")
    throw new ApiError(400, "Invalid capture event.");
  return transaction(async (session) => {
    const payment = await Payment.findOne({
      gatewayOrderId: entity.order_id,
    }).session(session);
    if (!payment) return { ignored: true };
    if (payment.gatewayPaymentId === entity.id) return { received: true };
    if (
      payment.gatewayPaymentId ||
      payment.amountMinor !== entity.amount ||
      payment.currency !== entity.currency
    )
      throw new ApiError(409, "The payment does not match the recorded order.");
    const booking = await Booking.findById(payment.bookingId).session(session);
    if (!booking) throw new ApiError(409, "The payment order has no booking.");
    const now = new Date();
    payment.status = "captured";
    payment.gatewayPaymentId = entity.id;
    payment.paidAt = now;
    let refundReason = "";
    if (payment.paymentType === "deposit") {
      const requested = physicalSlots(booking.slotLabel).map(
        (slot) => booking.eventDate + "/" + slot,
      );
      const externalBusy = await CalendarSnapshot.exists({
        _id: "studio",
        busyKeys: { $in: requested },
      }).session(session);
      const locked =
        !externalBusy &&
        booking.status === "pending_deposit" &&
        booking.holdExpiresAt &&
        booking.holdExpiresAt > now
          ? await AvailabilityBlock.updateOne(
              {
                bookingId: booking._id,
                source: "booking",
                expiresAt: { $gt: now },
              },
              { $unset: { expiresAt: "" } },
              { session },
            )
          : null;
      if (locked?.modifiedCount === 1) {
        const token = makePortalToken();
        booking.status = "confirmed";
        booking.holdExpiresAt = undefined;
        booking.portalTokenHash = hashPortalToken(token);
        if (booking.inquiryId)
          await Inquiry.updateOne(
            { _id: booking.inquiryId },
            { $set: { status: "converted" } },
            { session },
          );
        await queueConfirmation(booking._id, token, booking.client.email, session);
      } else {
        if (booking.cancelledAt)
          refundReason =
            "The appointment was cancelled before payment confirmation.";
        else
          refundReason = externalBusy
            ? "The studio calendar changed before payment confirmation."
            : "The checkout hold expired before payment confirmation.";
        if (booking.status === "pending_deposit") {
          booking.status = "cancelled";
          booking.holdExpiresAt = undefined;
          await AvailabilityBlock.deleteOne(
            { bookingId: booking._id, expiresAt: { $exists: true } },
            { session },
          );
        }
      }
    } else if (
      ["confirmed", "completed"].includes(booking.status) &&
      booking.pricing.balanceDueMinor === payment.amountMinor
    ) {
      booking.pricing.balanceDueMinor = 0;
    } else {
      refundReason =
        "This balance was no longer due when payment was confirmed.";
    }
    if (refundReason) {
      payment.refundReason = refundReason;
      await Outbox.create(
        [
          {
            key: "refund-" + payment._id,
            kind: "refund",
            bookingId: booking._id,
            paymentId: payment._id,
          },
        ],
        { session },
      );
    }
    await booking.save({ session });
    await payment.save({ session });
    return { received: true };
  });
}
