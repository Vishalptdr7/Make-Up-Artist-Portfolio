import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApiError, isDuplicate } from "../booking/http";
import { connectDB } from "../db/connect";
import { InstagramCache, RateWindow } from "../db/models";

const httpsUrl = z.url({ protocol: /^https$/ });
const feed = z.object({
  data: z.array(z.object({
    id: z.string().min(1),
    media_type: z.enum(["VIDEO", "IMAGE", "CAROUSEL_ALBUM"]),
    media_url: httpsUrl.optional(),
    thumbnail_url: httpsUrl.optional(),
    permalink: httpsUrl,
    caption: z.string().optional(),
    timestamp: z.string()
      .transform(value => value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"))
      .pipe(z.iso.datetime({ offset: true })),
  })).max(12),
});

export async function syncInstagram(account: string, token: string) {
  // Cross-host lease. An expired lease can be reclaimed before Mongo's TTL sweep.
  await connectDB();
  const leaseId = randomUUID();
  const key = "instagram-sync";
  const expiresAt = new Date(Date.now() + 60000);
  try {
    await RateWindow.findOneAndUpdate(
      { _id: key, expiresAt: { $lte: new Date() } },
      { $set: { leaseId, expiresAt } },
      { upsert: true },
    );
  } catch (error) {
    if (isDuplicate(error)) return { skipped: true, reason: "already_running" };
    throw error;
  }
  try {
    const version = process.env.INSTAGRAM_GRAPH_VERSION || "v23.0";
    const url = new URL("https://graph.instagram.com/" + encodeURIComponent(version)
      + "/" + encodeURIComponent(account) + "/media");
    url.searchParams.set("fields", "id,media_type,media_url,thumbnail_url,permalink,caption,timestamp");
    url.searchParams.set("limit", "12");
    const response = await fetch(url, {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
    });
    const parsed = response.ok ? feed.safeParse(await response.json().catch(() => null)) : null;
    if (!parsed?.success)
      throw new ApiError(502, "Instagram sync failed. The existing feed is preserved.");
    const rows = parsed.data.data.map(record => {
      const mediaUrl = record.media_type === "VIDEO" ? record.thumbnail_url : record.media_url;
      if (!mediaUrl)
        throw new ApiError(502, "Instagram returned incomplete media. The existing feed is preserved.");
      return {
        igMediaId: record.id, mediaType: record.media_type, mediaUrl, permalink: record.permalink,
        caption: record.caption || "", postedAt: new Date(record.timestamp),
      };
    });
    const session = await InstagramCache.startSession();
    try {
      await session.withTransaction(async () => {
        const syncedAt = new Date();
        if (syncedAt >= expiresAt || !await RateWindow.exists({ _id: key, leaseId }).session(session))
          throw new ApiError(503, "Instagram sync expired. Retry the sync.");
        if (rows.length) await InstagramCache.bulkWrite(rows.map(row => ({
          updateOne: {
            filter: { igMediaId: row.igMediaId },
            update: { $set: { ...row, syncedAt } },
            upsert: true,
          },
        })), { session });
        await InstagramCache.deleteMany(
          { igMediaId: { $nin: rows.map(row => row.igMediaId) }, syncedAt: { $lte: syncedAt } },
          { session },
        );
      });
    } finally {
      await session.endSession();
    }
    return { synced: rows.length };
  } finally {
    await RateWindow.deleteOne({ _id: key, leaseId });
  }
}
