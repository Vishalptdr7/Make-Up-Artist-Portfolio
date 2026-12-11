import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { connectDB } from "@/lib/db/connect";
import { InstagramCache } from "@/lib/db/models";
export const dynamic = "force-dynamic";
const item = z.object({
  id: z.string(),
  media_type: z.enum(["VIDEO", "IMAGE", "CAROUSEL_ALBUM"]),
  media_url: z.url().optional(),
  thumbnail_url: z.url().optional(),
  permalink: z.url(),
  caption: z.string().optional(),
  timestamp: z.iso.datetime({ offset: true }),
});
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
  if (!token && !account)
    return Response.json(
      { skipped: true, reason: "not_configured" },
      { headers: { "Cache-Control": "no-store" } },
    );
  if (!token || !account)
    return Response.json(
      { error: "Instagram credentials are missing." },
      { status: 503 },
    );
  const url = new URL(
    "https://graph.instagram.com/" +
      (process.env.INSTAGRAM_GRAPH_VERSION || "v23.0") +
      "/" +
      encodeURIComponent(account) +
      "/media",
  );
  url.searchParams.set(
    "fields",
    "id,media_type,media_url,thumbnail_url,permalink,caption,timestamp",
  );
  url.searchParams.set("limit", "12");
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + token },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    return Response.json(
      { error: "Instagram sync failed. The existing feed is preserved." },
      { status: 502 },
    );
  const { data } = z
    .object({ data: z.array(item) })
    .parse(await response.json());
  const syncedAt = new Date();
  await connectDB();
  const session = await InstagramCache.startSession();
  try {
    await session.withTransaction(async () => {
      const visibleIds: string[] = [];
      for (const record of data) {
        const mediaUrl =
          record.media_type === "VIDEO"
            ? record.thumbnail_url
            : record.media_url;
        if (!mediaUrl) continue;
        visibleIds.push(record.id);
        await InstagramCache.updateOne(
          { igMediaId: record.id },
          {
            $set: {
              mediaType: record.media_type,
              mediaUrl,
              permalink: record.permalink,
              caption: record.caption || "",
              postedAt: new Date(record.timestamp),
              syncedAt,
            },
          },
          { upsert: true, session },
        );
      }
      await InstagramCache.deleteMany(
        { igMediaId: { $nin: visibleIds }, syncedAt: { $lte: syncedAt } },
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
  revalidateTag("portfolio", "max");
  return Response.json({ synced: data.length });
}
export const POST = GET;
