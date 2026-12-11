import { z } from "zod";

export const beautyMenuKeys = ["makeup", "skin", "hair"] as const;
export type BeautyMenuKey = (typeof beautyMenuKeys)[number];

const text = (limit: number) => z.string().trim().max(limit);
const priceMinor = z.number().int().min(0).max(100_000_000);
const photo = {
  imageId: text(240).regex(
    /^(?:atelier\/portfolio\/[a-zA-Z0-9_-]+|\/images\/[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp|avif)|\/studio-assets\/[a-f\d]{32}\.webp)?$/,
    "Choose a studio photo or upload an image.",
  ),
  imageAlt: text(300),
};
function validatePhoto(value: { imageId: string; imageAlt: string }, context: z.RefinementCtx) {
  if (value.imageId && !value.imageAlt) {
    context.addIssue({ code: "custom", path: ["imageAlt"], message: "Add a description of this photo." });
  }
}

const serviceSchema = z.strictObject({
  id: text(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Choose a valid service ID."),
  name: text(120).min(1, "Enter a service name."),
  speciality: text(600).min(1, "Describe what this service offers."),
  minPriceMinor: priceMinor,
  maxPriceMinor: priceMinor,
  ...photo,
  isVisible: z.boolean(),
}).superRefine((service, context) => {
  validatePhoto(service, context);
  if (service.maxPriceMinor < service.minPriceMinor) {
    context.addIssue({ code: "custom", path: ["maxPriceMinor"], message: "Enter a maximum price at or above the minimum." });
  }
});

const categorySchema = z.strictObject({
  displayOrder: z.int().min(0).max(999999).optional(),
  title: text(120).min(1, "Enter a category title."),
  intro: text(700),
  ...photo,
  isVisible: z.boolean(),
  inclusions: z.array(text(160).min(1)).max(20),
  services: z.array(serviceSchema).max(50).refine(
    (rows) => new Set(rows.map((row) => row.id)).size === rows.length,
    "Each service in this category needs a unique ID.",
  ),
}).superRefine(validatePhoto);

export const beautyMenusSchema = z.strictObject({
  makeup: categorySchema, skin: categorySchema, hair: categorySchema,
});
export type BeautyService = z.infer<typeof serviceSchema>;
export type BeautyMenuCategory = z.infer<typeof categorySchema>;
export type BeautyMenus = z.infer<typeof beautyMenusSchema>;

function service(id: string, name: string, speciality: string, fromRupees: number, toRupees: number): BeautyService {
  return {
    id, name, speciality, minPriceMinor: fromRupees * 100, maxPriceMinor: toRupees * 100,
    imageId: "", imageAlt: "", isVisible: true,
  };
}

export function getDefaultBeautyMenus(): BeautyMenus {
  return {
    makeup: {
      title: "Makeup", intro: "From a softly defined party look to a bridal finish that reads beautifully in close-up.",
      imageId: "/images/menu-makeup.webp", imageAlt: "Close-up of rose-toned bridal makeup with softly shimmering eyelids.",
      isVisible: true, inclusions: ["HD makeup", "Hairstyle", "Saree draping", "Waterproof setting"],
      services: [
        service("basic-party-makeup", "Basic Party Makeup", "A light base, defined eyes and a lip shade chosen to complement your outfit.", 800, 1000),
        service("premium-party-engagement", "Premium Party / Engagement", "A more detailed eye look and sculpted complexion for celebrations and engagement portraits.", 1500, 2500),
        service("hd-bridal-makeup", "HD Bridal Makeup", "Layered complexion work and bridal detailing tailored to your jewellery, outfit and wedding-day lighting.", 3000, 6000),
      ],
    },
    skin: {
      title: "Skin", intro: "Facial care, waxing and precise threading for the areas you want to focus on.",
      imageId: "/images/menu-skin.webp", imageAlt: "A beauty professional using cotton thread to shape an eyebrow.",
      isVisible: true, inclusions: [],
      services: [
        service("facials", "Facial (All Types)", "Cleansing, massage and a finishing mask selected for your skin type.", 300, 1200),
        service("de-tan-facial", "De-tan Facial", "A surface exfoliation and mask for skin that looks dull after time in the sun.", 400, 800),
        service("full-body-wax", "Wax (Full Body)", "Body hair removal with wax, with coverage discussed before the session.", 200, 500),
        service("threading", "Threading", "Eyebrow shaping and precise hair removal for the upper lip and forehead.", 20, 50),
        service("cleanup", "Cleanup", "A shorter session of cleansing and gentle exfoliation to refresh the skin.", 250, 600),
      ],
    },
    hair: {
      title: "Hair", intro: "Texture, colour and smoothing services selected for your hair length and the finish you prefer.",
      imageId: "/images/menu-hair.webp", imageAlt: "Rear view of a textured bridal updo decorated with rose and white flowers.",
      isVisible: true, inclusions: [],
      services: [
        service("hair-smoothening", "Hair Smoothening", "Softens frizz for a smoother finish while retaining some natural movement.", 1999, 3999),
        service("keratin-treatment", "Keratin Treatment", "A smoothing treatment for easier styling and a glossier finish.", 2500, 3000),
        service("botox-hair-treatment", "Botox Hair Treatment", "A deep-conditioning treatment for dry-feeling lengths and a softer finish.", 2500, 4500),
        service("permanent-straightening", "Permanent Straightening", "A chemical service that straightens the treated lengths of wavy or curly hair.", 2500, 5000),
        service("hair-highlighting", "Hair Highlighting", "Selected strands are lightened to add dimension or frame the face.", 1500, 3500),
        service("hair-colour", "Hair Colour", "Colour application for a shade refresh or a root touch-up.", 100, 300),
        service("seven-day-straightening", "7 Days Hair Straightening", "A temporary straight finish for an occasion. Wear time varies with washing and hair texture.", 200, 500),
      ],
    },
  };
}
