import { createSign, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  AvailabilityBlock,
  Booking,
  CalendarSnapshot,
  Outbox,
  RateWindow,
} from "../db/models";
import { connectDB } from "../db/connect";
import { ApiError, isDuplicate, requiredEnv } from "../booking/http";
import { claimSlot, transaction } from "../booking/locks";
import { calendarDay, type Slot } from "../booking/validation";

const api = "https://www.googleapis.com/calendar/v3/calendars/";
const zone = () => process.env.STUDIO_TIMEZONE || "Asia/Kolkata";
const eventsUrl = () =>
  api + encodeURIComponent(requiredEnv("GOOGLE_CALENDAR_ID")) + "/events";
let cached: { access: string; expires: number } | undefined;
async function token() {
  if (cached && cached.expires > Date.now()) return cached.access;
  const now = Math.floor(Date.now() / 1000);
  const endpoint = "https://oauth2.googleapis.com/token";
  const enc = (v: object) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const input =
    enc({ alg: "RS256", typ: "JWT" }) +
    "." +
    enc({
      iss: requiredEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL"),
      scope: "https://www.googleapis.com/auth/calendar.events",
      aud: endpoint,
      iat: now,
      exp: now + 3600,
    });
  const signer = createSign("RSA-SHA256").update(input);
  const jwt =
    input +
    "." +
    signer.sign(
      requiredEnv("GOOGLE_PRIVATE_KEY").replace(/\\n/g, "\n"),
      "base64url",
    );
  const response = await fetch(endpoint, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok)
    throw new ApiError(502, "Google Calendar authorization failed.");
  const result = z
    .object({ access_token: z.string(), expires_in: z.number() })
    .parse(await response.json());
  cached = {
    access: result.access_token,
    expires: Date.now() + Math.max(0, result.expires_in - 120) * 1000,
  };
  return cached.access;
}
// Request permissions only. Do not retrieve client events or mutate the calendar.
export async function calendarAccessRole() {
  const url = new URL(eventsUrl());
  url.searchParams.set("maxResults", "1");
  url.searchParams.set("fields", "accessRole");
  const res = await fetch(url, {
    headers: { Authorization: "Bearer " + await token() },
    signal: AbortSignal.timeout(10000),
    cache: "no-store",
    redirect: "error",
  });
  if (!res.ok) throw new ApiError(502, "Could not check Calendar access.");
  const result = z.object({
    accessRole: z.enum(["none", "freeBusyReader", "reader", "writerWithoutPrivateAccess", "writer", "owner"]),
  }).parse(await res.json());
  return result.accessRole;
}

const nextDay = (day: string) =>
  new Date(Date.parse(day + "T12:00:00Z") + 86400000)
    .toISOString()
    .slice(0, 10);
export async function pushBookingToGoogle(
  booking: InstanceType<typeof Booking>,
) {
  const access = await token();
  const id = "b" + booking._id.toHexString();
  const day = booking.eventDate;
  const start =
    booking.slotLabel === "morning" ? day + "T00:00:00" : day + "T12:00:00";
  const end =
    booking.slotLabel === "morning"
      ? day + "T12:00:00"
      : nextDay(day) + "T00:00:00";
  const event = {
    id,
    summary: (booking.serviceSelection?.name || "Makeup booking") + " · " + booking.bookingCode,
    visibility: "private",
    start:
      booking.slotLabel === "full_day"
        ? { date: day }
        : { dateTime: start, timeZone: zone() },
    end:
      booking.slotLabel === "full_day"
        ? { date: nextDay(day) }
        : { dateTime: end, timeZone: zone() },
    extendedProperties: { private: { atelierBooking: String(booking._id) } },
  };
  const result = await fetch(eventsUrl(), {
    method: "POST",
    headers: {
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(event),
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
  });
  if (result.status === 403)
    throw new ApiError(502, "Calendar write denied. Verify service account event permissions and quota.");
  if (!result.ok && result.status !== 409)
    throw new ApiError(502, "Could not write to Google Calendar.");
}
export async function removeBookingFromGoogle(
  booking: InstanceType<typeof Booking>,
) {
  const res = await fetch(eventsUrl() + "/b" + booking._id.toHexString(), {
    method: "DELETE",
    headers: { Authorization: "Bearer " + (await token()) },
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
  });
  if (!res.ok && res.status !== 404 && res.status !== 410)
    throw new ApiError(
      502,
      "Could not remove a cancelled appointment from Google Calendar.",
    );
}
const when = z.object({
  date: z.iso.date().optional(),
  dateTime: z.string().optional(),
});
const eventPage = z.object({
  nextPageToken: z.string().optional(),
  items: z.array(
    z.object({
      id: z.string(),
      status: z.string().optional(),
      transparency: z.string().optional(),
      start: when.optional(),
      end: when.optional(),
      extendedProperties: z
        .object({ private: z.record(z.string(), z.string()).optional() })
        .optional(),
    }),
  ),
});
type GoogleEvent = z.infer<typeof eventPage>["items"][number];
export function eventSlots(event: GoogleEvent, first: string, last: string) {
  const slots: { day: string; slot: "morning" | "evening" }[] = [];
  if (
    event.status === "cancelled" ||
    event.transparency === "transparent" ||
    event.extendedProperties?.private?.atelierBooking
  )
    return slots;
  if (!event.start || !event.end) return slots;
  const localTime = (d: Date) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone(),
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).format(d);
  let start: string, end: string;
  if (event.start.date && event.end.date) {
    start = event.start.date + "T00:00:00";
    end = event.end.date + "T00:00:00";
  } else if (event.start.dateTime && event.end.dateTime) {
    const a = new Date(event.start.dateTime),
      b = new Date(event.end.dateTime);
    start = calendarDay(a) + "T" + localTime(a);
    end = calendarDay(b) + "T" + localTime(b);
  } else return slots;
  for (
    let day = start.slice(0, 10) > first ? start.slice(0, 10) : first;
    day <= last && day <= end.slice(0, 10);
    day = nextDay(day)
  ) {
    if (start < day + "T12:00:00" && end > day + "T00:00:00")
      slots.push({ day, slot: "morning" });
    if (start < nextDay(day) + "T00:00:00" && end > day + "T12:00:00")
      slots.push({ day, slot: "evening" });
  }
  return slots;
}
export async function syncGoogleCalendar() {
  const access = await token();
  await connectDB();
  // A bounded lease prevents a slower, stale snapshot from replacing a newer sync.
  const lease = "calendar-sync";
  const leaseId = randomUUID();
  const expiry = new Date(Date.now() + 300000);
  try {
    await RateWindow.findOneAndUpdate(
      {
        _id: lease,
        $or: [
          { expiresAt: { $lte: new Date() } },
          { expiresAt: { $exists: false } },
        ],
      },
      { $set: { expiresAt: expiry, leaseId } },
      { upsert: true },
    );
  } catch (error) {
    if (isDuplicate(error))
      throw new ApiError(409, "Calendar sync is already running.");
    throw error;
  }
  try {
    const now = Date.now(),
      first = calendarDay(new Date(now)),
      last = calendarDay(new Date(now + 365 * 86400000));
    const wanted = new Map<string, { day: string; slot: Slot; id: string }>();
    const exportedBookingIds = new Set<string>();
    let pageToken: string | undefined;
    do {
      const url = new URL(eventsUrl());
      const params = {
        singleEvents: "true",
        maxResults: "2500",
        timeMin: new Date(now - 86400000).toISOString(),
        timeMax: new Date(now + 367 * 86400000).toISOString(),
      };
      Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      const res = await fetch(url, {
        headers: { Authorization: "Bearer " + access },
        signal: AbortSignal.timeout(12000),
        cache: "no-store",
      });
      if (!res.ok) throw new ApiError(502, "Could not read Google Calendar.");
      const page = eventPage.parse(await res.json());
      for (const event of page.items) {
        const bookingId = event.extendedProperties?.private?.atelierBooking;
        if (
          event.status !== "cancelled" &&
          bookingId &&
          /^[a-f0-9]{24}$/.test(bookingId) &&
          event.id === "b" + bookingId
        )
          exportedBookingIds.add(bookingId);
        for (const { day, slot } of eventSlots(event, first, last))
          wanted.set(day + slot, { day, slot, id: event.id });
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
    if (Date.now() >= +expiry)
      throw new ApiError(503, "Calendar sync lease expired. Run sync again.");
    // Reconcile an external insert that completed after a worker lost its lease or network acknowledgement.
    if (exportedBookingIds.size) {
      const cancelled = await Booking.find({
        _id: { $in: [...exportedBookingIds] },
        status: "cancelled",
      })
        .select("_id")
        .lean();
      for (const record of cancelled) {
        const key = "calendar-remove-" + record._id;
        await Outbox.updateOne(
          { key },
          {
            $setOnInsert: {
              bookingId: record._id,
              kind: "calendar_remove",
              availableAt: new Date(),
            },
          },
          { upsert: true },
        );
        await Outbox.updateOne(
          { key, completedAt: { $exists: true } },
          { $unset: { completedAt: "" }, $set: { availableAt: new Date() } },
        );
      }
    }
    // Keep external busy slots even where a manual block or booking already owns the physical claim.
    // Removing that local block must not briefly expose an external appointment as available.
    await CalendarSnapshot.updateOne(
      { _id: "studio" },
      {
        $set: {
          busyKeys: Array.from(
            wanted.values(),
            (entry) => entry.day + "/" + entry.slot,
          ),
          syncedAt: new Date(),
        },
      },
      { upsert: true },
    );
    let conflicts = 0;
    const existing = await AvailabilityBlock.find({
      source: "google_calendar",
      blockDate: { $gte: first },
    }).lean();
    for (const block of existing) {
      if (!wanted.has(block.blockDate + block.slotLabel))
        await AvailabilityBlock.deleteOne({
          _id: block._id,
          source: "google_calendar",
        });
    }
    const existingKeys = new Set(existing.map((b) => b.blockDate + b.slotLabel));
    for (const [key, expected] of wanted) {
      if (Date.now() >= +expiry)
        throw new ApiError(503, "Calendar sync lease expired. Run sync again.");
      if (existingKeys.has(key)) continue;
      try {
        await transaction((session) =>
          claimSlot(session, {
            blockDate: expected.day,
            slotLabel: expected.slot,
            source: "google_calendar",
            externalEventId: expected.id,
          }),
        );
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) conflicts++;
        else throw error;
      }
    }
    return { busySlots: wanted.size, conflicts };
  } finally {
    await RateWindow.deleteOne({ _id: lease, leaseId });
  }
}
