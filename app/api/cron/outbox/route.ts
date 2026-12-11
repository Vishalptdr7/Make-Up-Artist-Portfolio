import { errorResponse, verifyCron } from "@/lib/booking/http";
import { drainOutbox, expireBookings } from "@/lib/booking/outbox";
export const maxDuration = 60;
export async function GET(request: Request) {
  try {
    verifyCron(request);
    const expired = await expireBookings();
    return Response.json({ expired, ...(await drainOutbox(8)) });
  } catch (error) {
    return errorResponse(error);
  }
}
export const POST = GET;
