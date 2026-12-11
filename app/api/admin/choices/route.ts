import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db/connect";
import { PortfolioItem, Booking } from "@/lib/db/models";
import { requireAdmin, privateJson, errorResponse } from "@/lib/admin/http";
export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const q = new URL(request.url).searchParams;
    const kind = z
      .enum(["portfolio", "bookings", "hero", "comparison"])
      .parse(q.get("kind"));
    const term = z
      .string()
      .trim()
      .max(100)
      .parse(q.get("q") || "");
    const pattern = new RegExp(
      term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "i",
    );
    const id = mongoose.isObjectIdOrHexString(term) ? term : undefined;
    await connectDB();
    if (kind === "hero" || kind === "comparison") {
      const items = await PortfolioItem.find({
        publishedAt: { $lte: new Date() },
        ...(kind === "comparison"
          ? {
              "media.beforeImageId": { $type: "string", $ne: "" },
              "media.afterImageId": { $type: "string", $ne: "" },
            }
          : {}),
        ...(q.has("slug")
          ? { slug: z.string().max(100).parse(q.get("slug")) }
          : { $or: [{ title: pattern }, { slug: pattern }] }),
      })
        .select("slug title media.coverImageId")
        .sort({ displayOrder: 1, _id: 1 })
        .limit(30)
        .lean();
      return privateJson({
        items: items.map((look) => ({
          slug: look.slug,
          title: look.title,
          cover: look.media?.coverImageId,
        })),
      });
    }
    const items =
      kind === "portfolio"
        ? (
            await PortfolioItem.find(id ? { _id: id } : { title: pattern })
              .sort({ displayOrder: 1 })
              .limit(30)
          ).map((r) => ({ id: String(r._id), label: r.title }))
        : (
            await Booking.find({
              status: { $in: ["confirmed", "completed"] },
              ...(id
                ? { _id: id }
                : {
                    $or: [{ bookingCode: pattern }, { "client.name": pattern }],
                  }),
            })
              .sort({ eventDate: -1 })
              .limit(30)
          ).map((r) => ({
            id: String(r._id),
            label: r.bookingCode + " · " + r.client.name,
          }));
    return privateJson({ items });
  } catch (error) {
    return errorResponse(error);
  }
}
