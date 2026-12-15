import { randomUUID } from "node:crypto";
import { connectDB } from "../db/connect";
import { Booking, Inquiry, Outbox, Payment } from "../db/models";
import {
  pushBookingToGoogle,
  removeBookingFromGoogle,
} from "../integrations/calendar";
import { emailClient } from "../integrations/notifications";
import {
  sendArtistInquiryWhatsApp,
  whatsAppConfigured,
} from "../integrations/whatsapp";
import { checkRefund, refundPayment } from "../integrations/razorpay";
import { razorpayEnabled } from "../runtime/config";
import { requiredEnv } from "./http";
import { transaction } from "./locks";
import { hashPortalToken, unsealToken } from "./portal";

async function deliver(job: InstanceType<typeof Outbox>) {
  if (job.kind === "inquiry_whatsapp") {
    if (!whatsAppConfigured())
      throw new Error("Artist WhatsApp notifications are not configured.");
    if (!job.inquiryId || !job.packageName)
      throw new Error("Inquiry notification details are missing.");
    const inquiry = await Inquiry.findById(job.inquiryId);
    if (!inquiry) throw new Error("Inquiry was not found.");
    const acceptedId = await sendArtistInquiryWhatsApp(
      inquiry,
      job.packageName,
    );
    if (!acceptedId)
      throw new Error("WhatsApp did not accept the inquiry notification.");
    return acceptedId;
  }
  const booking = await Booking.findById(job.bookingId);
  if (!booking) throw new Error("Booking missing");
  if (job.kind === "calendar") {
    if (["confirmed", "completed"].includes(booking.status))
      await pushBookingToGoogle(booking);
    return;
  }
  if (job.kind === "calendar_remove") {
    if (booking.status !== "cancelled") return;
    const insertPending = await Outbox.exists({
      bookingId: booking._id,
      kind: "calendar",
      completedAt: { $exists: false },
    });
    if (insertPending)
      throw new Error("Waiting for the preceding calendar export to finish.");
    await removeBookingFromGoogle(booking);
    return;
  }
  if ((job.kind === "confirmation" || job.kind === "refund_notice") && !booking.client.email) return;
  if (job.kind === "confirmation") {
    if (!job.sealedToken) throw new Error("Email delivery token missing");
    const rawToken = unsealToken(job.sealedToken);
    if (hashPortalToken(rawToken) !== booking.portalTokenHash) return;
    const portal = new URL(
      "/portal/" + rawToken,
      requiredEnv("APP_URL"),
    ).toString();
    const balance = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
    }).format(booking.pricing.balanceDueMinor / 100);
    await emailClient(
      booking.client.email,
      "Your booking " + booking.bookingCode + " is confirmed",
      [
        "Hello " + booking.client.name + ",",
        ...(booking.serviceSelection?.name ? ["Your service: " + booking.serviceSelection.name + "."] : []),
        booking.pricing.totalAmountMinor === 0
          ? "Your complimentary appointment for " +
            booking.eventDate +
            " is confirmed."
          : "We have received your deposit for " +
            booking.eventDate +
            ". Your remaining balance is " +
            balance +
            ".",
        "Open your private client portal for your appointment details and schedule.",
        portal,
        "Please keep this link private.",
      ].join("\n\n"),
      job.key,
    );
    return;
  }
  const payment = await Payment.findById(job.paymentId);
  if (!payment?.gatewayPaymentId) throw new Error("Captured payment missing");
  if (job.kind === "refund_notice") {
    await emailClient(
      booking.client.email,
      "Refund for " + booking.bookingCode,
      [
        "Hello " + booking.client.name + ",",
        payment.refundReason,
        "Your payment was refunded. Reference: " + payment.refundId,
        "Contact the studio to choose another date or discuss your booking.",
      ].join("\n\n"),
      job.key,
    );
    return;
  }
  if (payment.status === "refunded") return;
  const refund = payment.refundId
    ? await checkRefund(payment.refundId)
    : await refundPayment(
        payment.gatewayPaymentId,
        payment.amountMinor,
        String(payment._id),
      );
  await Payment.updateOne(
    { _id: payment._id },
    { $set: { refundId: refund.id } },
  );
  if (refund.status !== "processed")
    throw new Error(
      refund.status === "failed"
        ? "Refund failed; reconcile in Razorpay"
        : "Refund pending",
    );
  await transaction(async (session) => {
    await Payment.updateOne(
      { _id: payment._id },
      { $set: { status: "refunded", refundId: refund.id } },
      { session },
    );
    if (!booking.client.email) return;
    await Outbox.updateOne(
      { key: "refund-notice-" + payment._id },
      {
        $setOnInsert: {
          bookingId: booking._id,
          paymentId: payment._id,
          kind: "refund_notice",
          availableAt: new Date(),
        },
      },
      { upsert: true, session },
    );
  });
}
export async function drainOutbox(limit = 16, jobKey?: string, claimUntil = Infinity) {
  await connectDB();
  let delivered = 0,
    deferred = 0;
  // Never interrupt an active delivery. Leave unclaimed work for the next tick.
  for (let n = 0; n < limit && Date.now() < claimUntil; n++) {
    const lease = randomUUID();
    const job = await Outbox.findOneAndUpdate(
      {
        completedAt: { $exists: false },
        availableAt: { $lte: new Date() },
        // Leave refunds queued without consuming attempts while the gateway is off.
        ...(!razorpayEnabled() && { kind: { $ne: "refund" } }),
        ...(jobKey ? { key: jobKey } : {}),
      },
      {
        $set: { availableAt: new Date(Date.now() + 90000), lease },
        $inc: { attempts: 1 },
      },
      { sort: { availableAt: 1 }, returnDocument: "after" },
    );
    if (!job) break;
    try {
      const providerMessageId = await deliver(job);
      const completion = await Outbox.updateOne(
        { _id: job._id, lease },
        {
          $set: {
            completedAt: new Date(),
            ...(providerMessageId ? { providerMessageId } : {}),
          },
          $unset: { sealedToken: "", lease: "", lastError: "" },
        },
      );
      delivered += completion.modifiedCount;
    } catch (error) {
      const delay = Math.min(
        3600000,
        15000 * 2 ** Math.min(8, job.attempts - 1),
      );
      const diagnostic =
        error instanceof Error
          ? error.message.split("\n")[0].slice(0, 180)
          : "Delivery error";
      await Outbox.updateOne(
        { _id: job._id, lease },
        {
          $set: {
            availableAt: new Date(Date.now() + delay),
            lastError: diagnostic,
          },
          $unset: { lease: "" },
        },
      );
      deferred++;
    }
  }
  return { delivered, deferred };
}
export async function expireBookings() {
  await connectDB();
  const result = await Booking.updateMany(
    { status: "pending_deposit", holdExpiresAt: { $lte: new Date() } },
    { $set: { status: "cancelled" }, $unset: { holdExpiresAt: "" } },
  );
  return result.modifiedCount;
}
