import { AvailabilityBlock, CalendarSnapshot } from "../db/models";
import { activeBlocks } from "../booking/locks";
import { calendarDay } from "../booking/validation";

export async function listCalendar(page: number) {
  const now = new Date();
  const studioDate = calendarDay(now);
  const pageSize = 25;
  // A booking or manual block can occupy the same time as an external event.
  // Show both sources so removing the local block never implies the slot is free.
  const [result] = await AvailabilityBlock.aggregate<{
    items: Record<string, unknown>[];
    count: { total: number }[];
  }>([
    { $match: { blockDate: { $gte: studioDate }, ...activeBlocks(now) } },
    { $project: { blockDate: 1, slotLabel: 1, source: 1, notes: 1, expiresAt: 1 } },
    { $unionWith: {
      coll: CalendarSnapshot.collection.name,
      pipeline: [
        { $match: { _id: "studio" } },
        { $unwind: "$busyKeys" },
        { $project: {
          _id: { $concat: ["google:", "$busyKeys"] },
          source: { $literal: "google_calendar" },
          blockDate: { $arrayElemAt: [{ $split: ["$busyKeys", "/"] }, 0] },
          slotLabel: { $arrayElemAt: [{ $split: ["$busyKeys", "/"] }, 1] },
          notes: { $literal: "Manage this appointment in Google Calendar." },
        } },
        { $match: { blockDate: { $gte: studioDate } } },
      ],
    } },
    { $group: {
      _id: { date: "$blockDate", slot: "$slotLabel", source: "$source" },
      row: { $first: "$$ROOT" },
    } },
    { $replaceWith: "$row" },
    { $facet: {
      items: [
        { $sort: { blockDate: 1, slotLabel: 1, source: 1 } },
        { $skip: (page - 1) * pageSize },
        { $limit: pageSize },
      ],
      count: [{ $count: "total" }],
    } },
  ]);
  return { items: result.items, total: result.count[0]?.total ?? 0, page, pageSize, studioDate };
}
