import { getPortalBooking } from "@/lib/booking/portal";
import { privateReadUrl, requirePrivateStorage } from "@/lib/integrations/r2";
import { errorResponse, RequestError } from "@/lib/admin/http";
export const dynamic = "force-dynamic";
export async function GET(
  _: Request,
  context: { params: Promise<{ token: string }> },
) {
  try {
    requirePrivateStorage();
    const { token } = await context.params;
    const booking = await getPortalBooking(token);
    if (!booking?.contractR2Key)
      throw new RequestError(404, "Contract not found.");
    const url = await privateReadUrl(booking.contractR2Key, true);
    return new Response(null, {
      status: 303,
      headers: {
        Location: url,
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
