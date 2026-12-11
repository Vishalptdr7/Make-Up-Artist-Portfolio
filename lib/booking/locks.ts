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
  const intersect = {
    blockDate: args.blockDate,
    occupiedSlots: { $in: [...physicalSlots(args.slotLabel)] },
  };
  const now = new Date();
  if (args.source !== "google_calendar") {
    const requested = physicalSlots(args.slotLabel).map(
      (slot) => args.blockDate + "/" + slot,
    );
    if (
      await CalendarSnapshot.exists({
        _id: "studio",
        busyKeys: { $in: requested },
      }).session(session)
    )
      throw slotConflict();
  }
  await AvailabilityBlock.deleteMany(
    { ...intersect, expiresAt: { $lte: now } },
    { session },
  );
  if (
    await AvailabilityBlock.exists({
      ...intersect,
      ...activeBlocks(now),
    }).session(session)
  )
    throw slotConflict();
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
