import { z } from "zod";
import { pricingRulesSchema } from "@/lib/booking/validation";
export const objectId = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Choose an existing record.");
const text = (max: number) => z.string().trim().min(1).max(max);
const money = z.number().int().nonnegative().max(100_000_000);
const slug = text(100).regex(
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  "Use lower-case words separated by hyphens.",
);
const sort = z.number().int().min(0).max(999999);
export const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const asset = z
  .string()
  .trim()
  .max(240)
  .regex(
    /^(?:atelier\/portfolio\/[A-Za-z0-9_-]+|\/(?:images|films)\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp|avif|mp4|webm)|\/studio-assets\/[a-f0-9]{32}\.(?:webp|mp4|webm))$/,
  );
const optAsset = asset.optional();
export const credentialFields = z.strictObject({
  title: text(140),
  kind: z.enum(["certificate", "diploma", "artist_photo", "achievement"]),
  organization: z.string().trim().max(160),
  year: z
    .string()
    .trim()
    .regex(/^(?:\d{4})?$/, "Enter a four-digit year."),
  caption: z.string().trim().max(1200),
  imageId: z
    .string()
    .trim()
    .max(240)
    .regex(
      /^(?:atelier\/portfolio\/[A-Za-z0-9_-]+|\/images\/[A-Za-z0-9_-]+\.(?:jpe?g|png|webp|avif)|\/studio-assets\/[a-f0-9]{32}\.webp)?$/,
      "Choose an uploaded image.",
    ),
  alt: z.string().trim().max(300),
  displayOrder: sort,
  isDemo: z.boolean(),
  isPublished: z.boolean(),
});
export const offerFields = z
  .strictObject({
    name: text(120),
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    discountPercent: z.int().min(1).max(100),
    isActive: z.boolean(),
  })
  .refine((offer) => offer.endDate >= offer.startDate, {
    path: ["endDate"],
    message: "Choose an end date on or after the start date.",
  });
export const portfolioFields = z
  .object({
    slug,
    title: text(140),
    caption: z.string().trim().max(2400),
    media: z
      .object({
        coverImageId: asset,
        beforeImageId: optAsset,
        afterImageId: optAsset,
        videoReelId: optAsset,
      })
      .strict(),
    tags: z
      .array(
        z.object({
          slug,
          name: text(60),
          category: z.enum(["occasion", "technique", "skin_tone"]),
        }),
      )
      .max(35),
    products: z
      .array(
        z.object({
          brand: text(100),
          productName: text(160),
          shadeOrNotes: z.string().trim().max(240).optional(),
          category: text(80),
        }),
      )
      .max(45),
    stylingMins: z.number().int().min(1).max(1440),
    lightingType: text(160),
    isFeatured: z.boolean(),
    displayOrder: sort,
    publishedAt: z.iso.datetime().nullable(),
  })
  .strict()
  .refine(
    (v) => Boolean(v.media.beforeImageId) === Boolean(v.media.afterImageId),
    {
      message: "Add both photos for a before-and-after pair.",
      path: ["media"],
    },
  );
export const serviceFields = z
  .object({
    slug,
    name: text(140),
    category: z.enum(["bridal", "sider", "party", "editorial", "trial"]),
    description: text(2400),
    basePriceMinor: money.positive(),
    depositPercent: z.number().int().min(1).max(100),
    durationMins: z.number().int().min(1).max(1440),
    inclusions: z.array(text(240)).min(1).max(40),
    isActive: z.boolean(),
    displayOrder: sort,
  })
  .strict();
export const contentFields = z.discriminatedUnion("sectionKey", [
  z.object({
    sectionKey: z.literal("pricing_rules"),
    payload: pricingRulesSchema.strict(),
  }),
  z.object({
    sectionKey: z.literal("faqs"),
    payload: z
      .array(z.object({ question: text(240), answer: text(2400) }))
      .max(50),
  }),
  z.object({
    sectionKey: z.literal("kit_brands"),
    payload: z.array(text(100)).max(80),
  }),
  z.object({
    sectionKey: z.literal("hygiene_protocol"),
    payload: z.array(text(600)).max(50),
  }),
  z.object({
    sectionKey: z.literal("skin_prep_guide"),
    payload: z
      .array(
        z.object({
          when: text(80),
          title: text(140),
          steps: z.array(text(400)).max(20),
        }),
      )
      .max(30),
  }),
]);
export const reviewFields = z
  .object({
    portfolioItemId: z.preprocess(value => value === "" ? undefined : value, objectId.optional()),
    bookingId: z.preprocess(value => value === "" ? undefined : value, objectId.optional()),
    clientName: text(120),
    eventLabel: text(160),
    rating: z.number().int().min(1).max(5),
    reviewText: text(2400),
    displayOrder: sort.default(0),
    isVerified: z.boolean(),
    isPublished: z.boolean(),
  })
  .strict();
export const inquiryFields = z
  .object({
    status: z.enum(["new", "quoted", "declined", "archived"]),
    eventDate: z.iso.date().optional(),
    readyByTime: clockTime.optional(),
    slotLabel: z.enum(["morning", "evening", "full_day"]).optional(),
  })
  .strict();
export const bookingFields = z
  .object({
    trialNotes: z.string().trim().max(6000),
    daySchedule: z
      .array(z.object({ time: clockTime, task: text(400) }))
      .max(70),
  })
  .strict();
export const manualBlock = z
  .object({
    blockDate: z.iso.date(),
    slotLabel: z.enum(["morning", "evening", "full_day"]),
    notes: z.string().trim().max(400),
  })
  .strict();
