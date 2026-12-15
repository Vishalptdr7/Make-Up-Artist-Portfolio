import { after } from "next/server";
import {
  errorResponse,
  parseJson,
  readBody,
  requiredEnv,
  ApiError,
} from "@/lib/booking/http";
import { drainOutbox } from "@/lib/booking/outbox";
import { applyRazorpayEvent } from "@/lib/booking/webhook";
import { requireRazorpay, verifySignature } from "@/lib/integrations/razorpay";

export async function POST(request: Request) {
  try {
    requireRazorpay();
    const body = await readBody(request, 262144);
    if (
      !verifySignature(
        body,
        request.headers.get("x-razorpay-signature"),
        requiredEnv("RAZORPAY_WEBHOOK_SECRET"),
      )
    ) {
      throw new ApiError(401, "Invalid webhook signature.");
    }
    const result = await applyRazorpayEvent(parseJson(body));
    if ("received" in result) after(() => drainOutbox(3).then(() => undefined));
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
