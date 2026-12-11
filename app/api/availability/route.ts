import { z } from "zod";
import { connectDB } from "@/lib/db/connect";
import { AvailabilityBlock, CalendarSnapshot } from "@/lib/db/models";
import { activeBlocks } from "@/lib/booking/locks";
import { errorResponse } from "@/lib/booking/http";

export async function GET(request: Request) {
  try {
    const month = z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .parse(new URL(request.url).searchParams.get("month"));
    await connectDB();
    const [locks, calendar] = await Promise.all([
      AvailabilityBlock.find({
        blockDate: { $gte: month + "-01", $lte: month + "-31" },
        ...activeBlocks(new Date()),
      })
        .select("blockDate slotLabel -_id")
        .lean(),
      CalendarSnapshot.findById("studio").lean(),
    ]);
    const blocks = new Map(
      locks.map((row) => [
        row.blockDate + "/" + row.slotLabel,
        { blockDate: row.blockDate, slotLabel: String(row.slotLabel) },
      ]),
    );
    for (const key of calendar?.busyKeys ?? []) {
      if (!key.startsWith(month + "-")) continue;
      const [blockDate, slotLabel] = key.split("/");
      if (!blocks.has(blockDate + "/full_day"))
        blocks.set(key, { blockDate, slotLabel });
    }
    return Response.json(
      { blocks: [...blocks.values()] },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
