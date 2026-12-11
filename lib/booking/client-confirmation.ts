import { parsePhoneNumberFromString } from "libphonenumber-js/max";
import { z } from "zod";
import { formatInquiryEstimate } from "../integrations/whatsapp";
import { canonicalOrigin } from "../runtime/config";
import { whatsAppDraftLink } from "./whatsapp-link";

export function confirmationPhone(raw: unknown) {
  if (typeof raw !== "string" || !/^[+\d\s().-]+$/.test(raw)) return;
  let digits = raw.replace(/[\s().-]/g, "");
  if (digits.startsWith("00")) digits = "+" + digits.slice(2);
  if (/^0?[6-9]\d{9}$/.test(digits)) digits = "+91" + digits.slice(-10);
  else if (/^[1-9]\d{10,14}$/.test(digits)) digits = "+" + digits;
  if (!/^\+[1-9]\d{6,14}$/.test(digits)) return;
  const parsed = parsePhoneNumberFromString(digits, { extract: false });
  return parsed?.isValid() ? parsed.number.slice(1) : undefined;
}

const line = z.string().transform(s => s.replace(/[\p{Cc}\p{Zl}\p{Zp}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, " ").replace(/\s+/gu, " ").trim()).pipe(z.string().min(1));
const details = z.object({
  name: line, service: line, venue: line, reference: line,
  eventDate: z.iso.date(), ready: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  session: z.enum(["morning", "afternoon", "evening", "full_day"]),
  duration: z.int().min(1).max(1440), total: z.int().nonnegative(), currency: z.literal("INR"),
});
const sessions = { morning: "Morning", afternoon: "Afternoon", evening: "Evening", full_day: "Full Day" };
const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function makeClientConfirmation(record: unknown, phone: unknown, artistContact?: string, website?: string) {
  const parsed = details.safeParse(record);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map(issue => issue.path[0]))];
    throw new Error("Missing or invalid confirmed booking details: " + fields.join(", ") + ".");
  }
  const d = parsed.data;
  const [hour, minute] = d.ready.split(":");
  const readyBy = (Number(hour) % 12 || 12) + ":" + minute + (Number(hour) < 12 ? " AM" : " PM");
  const amount = formatInquiryEstimate(d.total);
  const phoneDigits = confirmationPhone(phone);
  const artistPhone = confirmationPhone(artistContact);
  const site = canonicalOrigin(website, false);
  const message = [
    "✨ *RITU'S GLAM | BOOKING CONFIRMATION* ✨", "",
    `Dear ${d.name},`, "",
    "Thank you for your inquiry and for choosing *Ritu's Glam*. We are pleased to confirm your appointment for your upcoming special occasion.", "",
    "📋 *CONFIRMED APPOINTMENT DETAILS*", "━━━━━━━━━━━━━━━━━━", "",
    `👤 *Client Name:* ${d.name}`, `💄 *Service:* ${d.service}`,
    `📅 *Event Date:* ${dayFormat.format(new Date(d.eventDate + "T12:00:00Z"))}`,
    `🕐 *Reserved Session:* ${sessions[d.session]}`, `⏰ *Ready By:* ${readyBy}`,
    `⌛ *Appointment Duration:* ${d.duration} minutes`, `📍 *Event Venue:* ${d.venue}`, "",
    "━━━━━━━━━━━━━━━━━━", "", `💰 *Total Booking Amount: ${amount}*`, "",
    `🔖 *Booking Reference:* ${d.reference}`, "", "✅ *Booking Status: Confirmed*", "",
    "Your appointment slot has been reserved exclusively for you. Kindly keep this confirmation for future reference.", "",
    "For any assistance or changes to your appointment, please contact us in advance.", "",
    "We look forward to making your special occasion even more beautiful with our professional artistry and personalized care.", "",
    "Warm regards,", "*Ritu Patidar* 💖", "*Where Beauty Meets Elegance*",
    ...(artistPhone || site ? [""] : []),
    ...(artistPhone ? ["📞 +" + artistPhone] : []), ...(site ? ["🌐 " + site] : []),
  ].join("\n");
  return {
    message, reference: d.reference, name: d.name, amount,
    phone: phoneDigits ? "+" + phoneDigits : null,
    href: phoneDigits ? whatsAppDraftLink(phoneDigits, message) : null,
  };
}
export type ClientConfirmation = ReturnType<typeof makeClientConfirmation>;
