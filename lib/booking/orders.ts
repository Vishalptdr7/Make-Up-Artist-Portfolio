import { randomUUID } from "node:crypto";
import type { Types } from "mongoose";
import { OrderAttempt, Payment } from "../db/models";
import { createOrder, findOrderByReceipt } from "../integrations/razorpay";
import { ApiError, isDuplicate } from "./http";

export async function ensurePaymentOrder(
  bookingId: Types.ObjectId,
  kind: "deposit" | "balance",
  amount: number,
) {
  const key = [kind, String(bookingId), amount].join("-");
  const saved = () => Payment.findOne({ idempotencyKey: key });
  const existing = await saved();
  if (existing) return existing;
  const lease = randomUUID();
  let attempt;
  try {
    attempt = await OrderAttempt.findOneAndUpdate(
      {
        _id: key,
        $or: [
          { leaseUntil: { $lte: new Date() } },
          { leaseUntil: { $exists: false } },
        ],
      },
      {
        $set: { lease, leaseUntil: new Date(Date.now() + 60000) },
        $inc: { attempts: 1 },
      },
      { upsert: true, returnDocument: "after" },
    );
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    const prepared = await saved();
    if (prepared) return prepared;
    throw new ApiError(
      409,
      "Your checkout is being prepared. Please retry shortly.",
    );
  }
  try {
    const prepared = await saved();
    if (prepared) return prepared;
    const receipt =
      String(bookingId) + "-" + kind[0] + "-" + amount.toString(36);
    // A provider response or database acknowledgement may have been lost between attempts.
    const remote =
      attempt.attempts > 1
        ? await findOrderByReceipt(receipt, amount)
        : undefined;
    const order = remote ?? (await createOrder(amount, receipt));
    return await Payment.findOneAndUpdate(
      { idempotencyKey: key },
      {
        $setOnInsert: {
          bookingId,
          gatewayOrderId: order.id,
          paymentType: kind,
          amountMinor: amount,
          currency: "INR",
          status: "created",
        },
      },
      { upsert: true, returnDocument: "after", runValidators: true },
    );
  } finally {
    await OrderAttempt.updateOne(
      { _id: key, lease },
      { $unset: { lease: "", leaseUntil: "" } },
    );
  }
}
