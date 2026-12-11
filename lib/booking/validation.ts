import { z } from "zod";

export const slotSchema = z.enum(["morning", "evening", "full_day"]);
export type Slot = z.infer<typeof slotSchema>;
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const pricingRulesSchema = z.object({
  extraGuestMinor: z.int().min(0).max(100000000),
  travelPerKmMinor: z.int().min(0).max(1000000),
  includedKm: z.number().min(0).max(2000),
  earlyBefore: timeSchema,
  earlyFeeMinor: z.int().min(0).max(100000000),
});
export const calendarDay = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.STUDIO_TIMEZONE || "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
export const futureDate = z.iso.date().refine((day) => {
  const now = Date.now();
  return (
    day >= calendarDay(new Date(now)) &&
    day <= calendarDay(new Date(now + 365 * 86400000))
  );
}, "Choose a date within the next year.");
export const bookingForm = z.object({
  packageId: z
    .string()
    .min(1)
    .max(120)
    .regex(/^(?:[a-zA-Z0-9-]+|menu:(?:makeup|skin|hair):[a-z0-9]+(?:-[a-z0-9]+)*)$/),
  client: z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().toLowerCase().pipe(z.union([z.literal(""), z.email().max(254)])).default(""),
    phone: z
      .string()
      .trim()
      .regex(/^[+\d][\d ()-]{6,24}$/),
  }),
  eventDate: futureDate,
  slotLabel: slotSchema,
  readyByTime: timeSchema,
  venueAddress: z.string().trim().min(3).max(500),
  venueDistanceKm: z.number().min(0).max(2000),
  extraGuestCount: z.int().min(0).max(50),
  skinTypeAndNotes: z.string().trim().max(3000).optional(),
  moodboards: z
    .array(
      z.object({
        storageKey: z.string().min(1).max(300),
        fileName: z.string().min(1).max(220),
      }),
    )
    .max(3)
    .default([]),
});
export type BookingForm = z.infer<typeof bookingForm>;
