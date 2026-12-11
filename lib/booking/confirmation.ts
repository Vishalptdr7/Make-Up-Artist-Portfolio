import type { ClientSession, Types } from "mongoose";
import { Outbox } from "../db/models";
import { sealToken } from "./portal";

export async function queueConfirmation(
  bookingId: Types.ObjectId,
  token: string,
  session: ClientSession,
) {
  await Outbox.insertMany(
    [
      {
        key: "confirmation-" + bookingId,
        kind: "confirmation",
        bookingId,
        sealedToken: sealToken(token),
      },
      { key: "calendar-" + bookingId, kind: "calendar", bookingId },
    ],
    { session, ordered: true },
  );
}
