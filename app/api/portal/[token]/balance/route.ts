import { balanceOrder } from "@/lib/booking/checkout";
import { errorResponse, limitPublic } from "@/lib/booking/http";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ token: string }> },
) {
  try {
    await limitPublic(request, "balance", 20);
    const { token } = await ctx.params;
    return Response.json(await balanceOrder(token), {
      headers: {
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
