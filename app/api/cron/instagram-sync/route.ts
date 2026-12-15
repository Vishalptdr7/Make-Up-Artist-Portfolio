import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { errorResponse } from "@/lib/booking/http";
import { syncInstagram } from "@/lib/integrations/instagram-feed";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET;
  const signature = Buffer.from(request.headers.get("authorization") || "");
  const target = Buffer.from("Bearer " + expected);
  if (
    !expected ||
    target.length !== signature.length ||
    !timingSafeEqual(target, signature)
  )
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  const token = process.env.INSTAGRAM_ACCESS_TOKEN,
    account = process.env.INSTAGRAM_ACCOUNT_ID;
  if (process.env.INSTAGRAM_SYNC_ENABLED !== "true")
    return Response.json(
      { skipped: true, reason: token || account ? "disabled" : "not_configured" },
      { headers: { "Cache-Control": "no-store" } },
    );
  if (!token?.trim() || !account?.trim())
    return Response.json(
      { error: "Instagram credentials are missing." },
      { status: 503 },
    );
  try {
    const result = await syncInstagram(account, token);
    if ("synced" in result) revalidateTag("portfolio", "max");
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
export const POST = GET;
