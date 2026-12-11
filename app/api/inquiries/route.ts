import { after } from "next/server";
import { inquiryWhatsAppJobKey, sendInquiry } from "@/lib/booking/checkout";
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
    await limitPublic(request, "inquiries", 8);
    assertMoodboardOwnership(request, input.moodboards);
    const result = await sendInquiry(
      input,
      request.headers.get("idempotency-key"),
    );
    if (result.artistWhatsAppQueued) {
      try {
        after(() =>
          drainOutbox(1, inquiryWhatsAppJobKey(result.inquiryId)).then(
            () => undefined,
          ),
        );
      } catch {
        // The transaction has committed. Cron can deliver even on hosts without after() support.
        console.warn("Inquiry notification queued for the scheduled worker.");
      }
    }
    return Response.json(result, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
