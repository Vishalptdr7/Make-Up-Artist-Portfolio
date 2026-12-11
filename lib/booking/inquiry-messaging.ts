import {
  artistWhatsAppNumber,
  formatInquiryEstimate,
  whatsAppConfigured,
  WHATSAPP_ENV_KEYS,
} from "../integrations/whatsapp";
import { studioMode } from "../runtime/config";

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
  const body = [
    `Hello, I’m ${singleLine(inquiry.client.name)}. I’m inquiring about ${singleLine(packageName)}.`,
    `Event date: ${inquiry.eventDate} (${inquiry.slotLabel.replace("_", " ")})`,
    `Ready by: ${inquiry.readyByTime}`,
    `Venue: ${singleLine(inquiry.venueAddress)}`,
    `Contact number: ${singleLine(inquiry.client.phone)}`,
    `Studio estimate: ${estimate}`,
    `Inquiry reference: ${inquiry._id}`,
  ].join("\n");
  const url = new URL("https://wa.me/" + recipient);
  url.searchParams.set("text", body);
  return url.toString();
}
