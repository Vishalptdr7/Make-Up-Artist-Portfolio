import { createHold, confirmComplimentary } from "@/lib/booking/checkout";
import { after } from "next/server";
import { drainOutbox } from "@/lib/booking/outbox";
import {
  errorResponse,
  limitPublic,
  parseJson,
  readBody,
} from "@/lib/booking/http";
import { bookingForm } from "@/lib/booking/validation";
import { assertMoodboardOwnership } from "@/lib/integrations/r2";

export async function POST(request: Request) {
  try {
    const input = bookingForm.parse(parseJson(await readBody(request)));
    await limitPublic(request, "checkout", 10);
    assertMoodboardOwnership(request, input.moodboards);
    const key = request.headers.get("idempotency-key");
    const options = { status: 201, headers: { "Cache-Control": "no-store" } };
    if (request.headers.get("x-booking-intent") === "complimentary") {
      const { bookingId, ...receipt } = await confirmComplimentary(input, key);
      try {
        after(async () => {
          await Promise.all([
            drainOutbox(1, "confirmation-" + bookingId),
            drainOutbox(1, "calendar-" + bookingId),
          ]);
        });
      } catch {
        console.warn(
          "Booking confirmed. Email and calendar updates are queued for the scheduled worker.",
        );
      }
      return Response.json(receipt, options);
    }
    const order = await createHold(input, key);
    return Response.json(order, options);
  } catch (error) {
    return errorResponse(error);
  }
}
