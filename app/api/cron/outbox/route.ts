import { errorResponse, verifyCron } from "@/lib/booking/http";
import { drainOutbox, expireBookings } from "@/lib/booking/outbox";
export const maxDuration = 60;
export async function GET(request: Request) {
  try {
    verifyCron(request);
    const claimUntil = process.env.NETLIFY_SCHEDULER_SITE_ID
      ? Date.now() + 15000
      : undefined;
    const expired = await expireBookings();
    return Response.json({ expired, ...(await drainOutbox(8, undefined, claimUntil)) });
  } catch (error) {
    return errorResponse(error);
  }
}
export const POST = GET;
