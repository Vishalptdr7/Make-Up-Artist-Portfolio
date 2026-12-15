import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { ApiError, requiredEnv } from "../booking/http";
import { razorpayEnabled } from "../runtime/config";

const order = z.object({
  id: z.string().startsWith("order_"),
  amount: z.int().positive(),
  currency: z.literal("INR"),
});
const refund = z.object({
  id: z.string().startsWith("rfnd_"),
  status: z.enum(["pending", "processed", "failed"]),
});
export function requireRazorpay() {
  if (!razorpayEnabled()) throw new ApiError(404, "Online payments are disabled.");
}
export function paymentKeys() {
  requireRazorpay();
  return {
    keyId: requiredEnv("RAZORPAY_KEY_ID"),
    secret: requiredEnv("RAZORPAY_KEY_SECRET"),
  };
}
async function request(
  path: string,
  method: string,
  body?: object,
  extraHeaders?: Record<string, string>,
) {
  const { keyId, secret } = paymentKeys();
  const response = await fetch("https://api.razorpay.com/v1/" + path, {
    method,
    headers: {
      Authorization:
        "Basic " + Buffer.from(keyId + ":" + secret).toString("base64"),
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok)
    throw new ApiError(502, "Payment provider could not complete the request.");
  return response.json() as Promise<unknown>;
}
export async function createOrder(amount: number, receipt: string) {
  const result = order.parse(
    await request("orders", "POST", { amount, currency: "INR", receipt }),
  );
  if (result.amount !== amount)
    throw new Error("Payment order total mismatch.");
  return result;
}
export async function findOrderByReceipt(receipt: string, amount: number) {
  const response = z
    .object({
      items: z.array(order.extend({ receipt: z.string().nullable() })),
    })
    .parse(
      await request(
        "orders?" + new URLSearchParams({ receipt, count: "100" }),
        "GET",
      ),
    );
  return response.items.find(
    (item) => item.receipt === receipt && item.amount === amount,
  );
}
export const refundPayment = async (
  paymentId: string,
  amount: number,
  key: string,
) =>
  refund.parse(
    await request(
      "payments/" + encodeURIComponent(paymentId) + "/refund",
      "POST",
      { amount, speed: "normal" },
      { "X-Refund-Idempotency": key },
    ),
  );
export const checkRefund = async (refundId: string) =>
  refund.parse(await request("refunds/" + encodeURIComponent(refundId), "GET"));
export function verifySignature(
  body: Buffer,
  signature: string | null,
  secret: string,
) {
  if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  return timingSafeEqual(
    createHmac("sha256", secret).update(body).digest(),
    Buffer.from(signature, "hex"),
  );
}
