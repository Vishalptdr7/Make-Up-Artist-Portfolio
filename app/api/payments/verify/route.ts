import { z } from "zod";
import {
  ApiError,
  errorResponse,
  limitPublic,
  parseJson,
  readBody,
} from "@/lib/booking/http";
import { Booking, Payment } from "@/lib/db/models";
import { paymentKeys, requireRazorpay, verifySignature } from "@/lib/integrations/razorpay";

const checkoutProof = z
  .object({
    razorpay_order_id: z
      .string()
      .max(80)
      .regex(/^order_[a-zA-Z0-9]+$/),
    razorpay_payment_id: z
      .string()
      .max(80)
      .regex(/^pay_[a-zA-Z0-9]+$/),
    razorpay_signature: z.string().max(128),
  })
  .strict();

type PaymentStatus =
  "awaiting_capture" | "captured" | "refund_pending" | "refunded" | "failed";

export async function POST(request: Request) {
  let response: Response;
  try {
    const proof = checkoutProof.parse(parseJson(await readBody(request, 2048)));
    requireRazorpay();
    await limitPublic(request, "payment-verification", 120);
    const payment = await Payment.findOne({
      gatewayOrderId: proof.razorpay_order_id,
    })
      .select(
        "gatewayOrderId gatewayPaymentId failedAttemptIds bookingId paymentType amountMinor currency status refundReason",
      )
      .lean();
    // The posted order ID selects our record. Only the stored order ID authenticates the callback.
    if (
      !payment ||
      !verifySignature(
        Buffer.from(payment.gatewayOrderId + "|" + proof.razorpay_payment_id),
        proof.razorpay_signature,
        paymentKeys().secret,
      )
    )
      throw new ApiError(401, "The payment could not be verified.");

    const booking = await Booking.findById(payment.bookingId)
      .select("bookingCode -_id")
      .lean();
    if (!booking)
      throw new ApiError(503, "The payment record is temporarily unavailable.");
    let status: PaymentStatus = "awaiting_capture";
    if (payment.gatewayPaymentId === proof.razorpay_payment_id) {
      if (payment.status === "captured")
        status = payment.refundReason ? "refund_pending" : "captured";
      else if (payment.status === "refunded" || payment.status === "failed")
        status = payment.status;
    } else if (payment.failedAttemptIds?.includes(proof.razorpay_payment_id)) {
      status = "failed";
    }

    response = Response.json({
      status,
      paymentType: payment.paymentType,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      bookingCode: booking.bookingCode,
    });
  } catch (error) {
    response = errorResponse(error);
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
