import {
  artistWhatsAppNumber,
  formatInquiryEstimate,
  whatsAppConfigured,
  WHATSAPP_ENV_KEYS,
} from "../integrations/whatsapp";
import { studioMode } from "../runtime/config";
import { whatsAppDraftLink } from "./whatsapp-link";

export function inquiryDeliveryMode(): "automatic" | "client_chat" | "disabled" {
  const mode = studioMode();
  if (mode === "preview") return "disabled";
  if (whatsAppConfigured()) return "automatic";
  const senderSettingsPresent = WHATSAPP_ENV_KEYS.some(
    (key) => key !== "WHATSAPP_ARTIST_NUMBER" && process.env[key]?.trim(),
  );
  if (artistWhatsAppNumber() && !senderSettingsPresent) return "client_chat";
  // Retain production alerts while an operator restores missing sender settings.
  return mode === "production" ? "automatic" : "disabled";
}

type InquirySummary = {
  _id: { toString(): string };
  client: { name: string; phone: string };
  eventDate: string;
  slotLabel: string;
  readyByTime: string;
  venueAddress: string;
  estimatedTotalMinor: number;
  estimatedMaxTotalMinor?: number | null;
};

export function inquiryChatDraft(inquiry: InquirySummary, packageName: string) {
  const recipient = artistWhatsAppNumber();
  if (!recipient) return undefined;
  const singleLine = (value: string) => value.replace(/\s+/gu, " ").trim();
  const estimate = formatInquiryEstimate(inquiry.estimatedTotalMinor, inquiry.estimatedMaxTotalMinor);
  const session = inquiry.slotLabel.charAt(0).toUpperCase() + inquiry.slotLabel.slice(1).replace("_", " ");
  const divider = "━━━━━━━━━━━━━━━━━━";
  const body = [
    "✨ *RITU'S GLAM | APPOINTMENT INQUIRY* ✨",
    "",
    "Hello Ritu,",
    "",
    "I would like to inquire about your beauty services for my upcoming event. Please find my appointment requirements below.",
    "",
    "📋 *INQUIRY DETAILS*",
    divider,
    "",
    `👤 *Client Name:* ${singleLine(inquiry.client.name)}`,
    `💄 *Service:* ${singleLine(packageName)}`,
    `📅 *Event Date:* ${inquiry.eventDate}`,
    `🕐 *Preferred Session:* ${session}`,
    `⏰ *Ready By:* ${inquiry.readyByTime}`,
    `📍 *Event Venue:* ${singleLine(inquiry.venueAddress)}`,
    `📞 *Contact Number:* ${singleLine(inquiry.client.phone)}`,
    "",
    divider,
    "",
    `💰 *Estimated Amount:* ${estimate}`,
    "",
    `🔖 *Inquiry Reference:* ${inquiry._id}`,
    "",
    "🕒 *Booking Status:* Awaiting Confirmation",
    "",
    "Kindly confirm your availability and the final booking amount for the requested date and service.",
    "",
    "Looking forward to your response.",
    "",
    "Thank you!",
  ].join("\n");
  return whatsAppDraftLink(recipient, body);
}
