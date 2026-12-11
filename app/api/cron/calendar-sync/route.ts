import { errorResponse, verifyCron } from "@/lib/booking/http";
import { syncGoogleCalendar } from "@/lib/integrations/calendar";

export const maxDuration = 300;
export async function GET(request: Request) {
  try {
    verifyCron(request);
    return Response.json(await syncGoogleCalendar());
  } catch (error) {
    return errorResponse(error);
  }
}
export const POST = GET;
