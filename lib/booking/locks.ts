import mongoose, { type ClientSession, type Types } from "mongoose";
import { connectDB } from "../db/connect";
import {
  AvailabilityBlock,
  Booking,
  CalendarSnapshot,
  Inquiry,
  Outbox,
  Payment,
  Sequence,
} from "../db/models";
import { isDuplicate, slotConflict } from "./http";
import type { Slot } from "./validation";

export async function transaction<T>(
  operation: (session: ClientSession) => Promise<T>,
) {
  await connectDB();
  await Promise.all([
    AvailabilityBlock.init(),
    Booking.init(),
    CalendarSnapshot.init(),
    Inquiry.init(),
    Payment.init(),
    Outbox.init(),
    Sequence.init(),
  ]);
  const session = await mongoose.startSession();
  try {
    const run = () =>
      session.withTransaction(() => operation(session), {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
        readPreference: "primary",
      });
    try {
      return await run();
    } catch (error) {
      // The first two bookings of a year can race to create the sequence document.
      // Duplicate-key upserts aren't automatically retried on all supported MongoDB versions.
      if (
        isDuplicate(error) &&
        error &&
        typeof error === "object" &&
        "keyValue" in error &&
        /^booking-\d{4}$/.test(
          String((error.keyValue as { _id?: string })?._id),
        )
      )
        return await run();
      throw error;
    }
  } finally {
    await session.endSession();
  }
}
export function physicalSlots(slot: Slot) {
  return slot === "full_day" ? (["morning", "evening"] as const) : [slot];
}
export const activeBlocks = (now: Date) => ({
  $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: now } }],
});
function overlappingLabels(slot: Slot): Slot[] {
  return [...physicalSlots(slot), "full_day"];
}
export async function assertSlotAvailable(
  session: ClientSession, blockDate: string, slot: Slot, checkGoogle = true,
) {
  const overlapping = overlappingLabels(slot);
  if (await AvailabilityBlock.exists({
    blockDate, slotLabel: { $in: overlapping }, ...activeBlocks(new Date()),
  }).session(session)) throw slotConflict();
  if (checkGoogle && await CalendarSnapshot.exists({
    _id: "studio", busyKeys: { $in: overlapping.map(label => blockDate + "/" + label) },
  }).session(session)) throw slotConflict();
}
export async function claimSlot(
  session: ClientSession,
  args: {
    blockDate: string;
    slotLabel: Slot;
    source: "booking" | "manual_block" | "google_calendar";
    bookingId?: Types.ObjectId;
    notes?: string;
    externalEventId?: string;
    expiresAt?: Date;
  },
) {
  await assertSlotAvailable(session, args.blockDate, args.slotLabel, args.source !== "google_calendar");
  await AvailabilityBlock.deleteMany(
    {
      blockDate: args.blockDate,
      slotLabel: { $in: overlappingLabels(args.slotLabel) },
      expiresAt: { $lte: new Date() },
    },
    { session },
  );
  try {
    const [block] = await AvailabilityBlock.create(
      [{ ...args, occupiedSlots: [...physicalSlots(args.slotLabel)] }],
      { session },
    );
    return block;
  } catch (error) {
    if (isDuplicate(error)) throw slotConflict();
    throw error;
  }
}
export async function nextBookingCode(session: ClientSession, day: string) {
  const year = day.slice(0, 4);
  const seq = await Sequence.findOneAndUpdate(
    { _id: "booking-" + year },
    { $inc: { value: 1 } },
    { upsert: true, returnDocument: "after", session },
  );
  return ["MUA", year, String(seq.value).padStart(4, "0")].join("-");
}
