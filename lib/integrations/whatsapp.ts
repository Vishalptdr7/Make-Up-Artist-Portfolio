import { z } from "zod";

const artistNumber = z
  .string()
  .regex(/^\+?[1-9]\d{5,14}$/)
  .transform((value) => value.replace(/^\+/, ""));
const configuration = z.object({
  WHATSAPP_ACCESS_TOKEN: z
    .string()
    .min(1)
    .max(4096)
    .regex(/^[A-Za-z0-9_.|~+\/-]+=*$/),
  WHATSAPP_PHONE_NUMBER_ID: z.string().regex(/^[1-9]\d{0,29}$/),
  WHATSAPP_ARTIST_NUMBER: artistNumber,
  WHATSAPP_TEMPLATE_NAME: z
    .string()
    .max(512)
    .regex(/^[a-z0-9_]+$/),
  WHATSAPP_TEMPLATE_LANGUAGE: z.string().regex(/^[a-z]{2,3}(?:_[A-Z]{2})?$/),
  WHATSAPP_GRAPH_VERSION: z.string().regex(/^v[1-9]\d{0,2}\.\d{1,2}$/),
});

export const WHATSAPP_ENV_KEYS = configuration.keyof().options;
type Environment = Record<string, string | undefined>;

export function artistWhatsAppNumber(
  env: Environment = process.env,
): string | undefined {
  const parsed = artistNumber.safeParse(env.WHATSAPP_ARTIST_NUMBER);
  return parsed.success ? parsed.data : undefined;
}

export function invalidWhatsAppFields(env: Environment): string[] {
  const parsed = configuration.safeParse(env);
  if (parsed.success) return [];
  return [
    ...new Set(parsed.error.issues.map((issue) => String(issue.path[0]))),
  ];
}

export function whatsAppConfigured(): boolean {
  return configuration.safeParse(process.env).success;
}

type ArtistInquiry = {
  _id: string | { toString(): string };
  client: { name: string; phone: string };
  eventDate: string;
  slotLabel: "morning" | "evening" | "full_day";
  readyByTime: string;
  venueAddress: string;
  estimatedTotalMinor: number;
  estimatedMaxTotalMinor?: number | null;
};

const slots = { morning: "Morning", evening: "Evening", full_day: "Full day" };
const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
export function formatInquiryEstimate(minMinor: number, maxMinor?: number | null) {
  const lower = rupees.format(minMinor / 100);
  return maxMinor != null && maxMinor > minMinor
    ? lower + "–" + rupees.format(maxMinor / 100)
    : lower;
}
const inquiryFields = z.object({
  reference: z.string().regex(/^[0-9a-f]{24}$/i),
  name: z.string().min(1),
  phone: z.string().regex(/^[+\d][\d ()-]{6,24}$/),
  service: z.string().min(1),
  date: z.iso.date(),
  slot: z.enum(["morning", "evening", "full_day"]),
  ready: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  venue: z.string().min(1),
  estimate: z.int().nonnegative(),
  upperEstimate: z.int().nonnegative().nullish(),
}).refine((value) => value.upperEstimate == null || value.upperEstimate >= value.estimate);

function oneLine(text: string, limit: number): string {
  // Template body parameters must stay on one line. Remove directional
  // override controls so user text cannot change the surrounding labels.
  const normalized = text
    .normalize("NFC")
    .replace(
      /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,
      " ",
    )
    .replace(/\s+/gu, " ")
    .trim();
  const points = Array.from(normalized);
  return points.length > limit
    ? points.slice(0, limit - 1).join("") + "…"
    : normalized;
}

function bodyParameters(inquiry: ArtistInquiry, packageName: string) {
  const input = inquiryFields.safeParse({
    reference: String(inquiry._id),
    name: oneLine(inquiry.client.name, 100),
    phone: oneLine(inquiry.client.phone, 25),
    service: oneLine(packageName, 100),
    date: inquiry.eventDate,
    slot: inquiry.slotLabel,
    ready: inquiry.readyByTime,
    venue: oneLine(inquiry.venueAddress, 280),
    estimate: inquiry.estimatedTotalMinor,
    upperEstimate: inquiry.estimatedMaxTotalMinor,
  });
  if (!input.success)
    throw new Error("The stored inquiry cannot be formatted for WhatsApp.");
  const v = input.data;
  return [
    v.reference,
    v.name,
    v.phone,
    v.service,
    v.date,
    slots[v.slot],
    v.ready,
    v.venue,
    formatInquiryEstimate(v.estimate, v.upperEstimate),
  ].map((text) => ({ type: "text" as const, text }));
}

const acknowledgement = z.object({
  messages: z
    .array(
      z.object({
        id: z
          .string()
          .max(1024)
          .regex(/^wamid\.[^\s\p{C}]+$/u),
      }),
    )
    .length(1),
});

/** Returns Meta's acceptance reference. Delivery to the handset is asynchronous. */
export async function sendArtistInquiryWhatsApp(
  inquiry: ArtistInquiry,
  packageName: string,
): Promise<string> {
  const parsed = configuration.safeParse(process.env);
  if (!parsed.success)
    throw new Error("WhatsApp artist notifications are not configured.");
  const config = parsed.data;
  const parameters = bodyParameters(inquiry, packageName);
  const endpoint = `https://graph.facebook.com/${config.WHATSAPP_GRAPH_VERSION}/${config.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + config.WHATSAPP_ACCESS_TOKEN,
        "Content-Type": "application/json",
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: config.WHATSAPP_ARTIST_NUMBER,
        type: "template",
        template: {
          name: config.WHATSAPP_TEMPLATE_NAME,
          language: { code: config.WHATSAPP_TEMPLATE_LANGUAGE },
          components: [{ type: "body", parameters }],
        },
      }),
    });
  } catch {
    throw new Error("WhatsApp did not acknowledge the notification request.");
  }
  if (!response.ok)
    throw new Error(
      `WhatsApp rejected the notification request (HTTP ${response.status}).`,
    );
  const result = acknowledgement.safeParse(
    await response.json().catch(() => null),
  );
  if (!result.success)
    throw new Error("WhatsApp did not return a valid message reference.");
  return result.data.messages[0].id;
}
