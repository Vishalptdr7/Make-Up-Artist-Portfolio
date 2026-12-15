import { z } from "zod";
import { brand } from "../brand";

const copy = (max: number) => z.string().trim().max(max);
const required = (max: number) => copy(max).min(1);
const mapLink = copy(2048).refine(value => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return /^https:\/\//i.test(value) && !/[\s\\]/u.test(value) && !url.username && !url.password;
  } catch { return false; }
}, "Enter a public HTTPS map link or leave it blank.");
const lookSlug = copy(100).regex(/^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/);
const logo = copy(240).regex(/^(?:atelier\/portfolio\/[A-Za-z0-9_-]+|\/images\/[A-Za-z0-9_-]+\.(?:jpe?g|png|webp|avif)|\/studio-assets\/[a-f\d]{32}\.webp)?$/i);
const color = z.string().regex(/^#[0-9a-f]{6}$/i, "Use a six-digit hex color.");
const link = z.strictObject({
  label: required(64),
  href: required(440).refine((value) => {
    if (/[\\\s\u0000-\u001f\u007f]/u.test(value)) return false;
    if (value.startsWith("#")) return /^#[A-Za-z][\w-]*$/.test(value);
    if (value.startsWith("mailto:")) return z.email().safeParse(value.slice(7)).success;
    try {
      if (value.startsWith("/")) {
        return !value.startsWith("//") && new URL(value, "https://atelier.invalid").origin === "https://atelier.invalid";
      }
      const url = new URL(value);
      return /^https:\/\//i.test(value) && url.protocol === "https:" && !url.username && !url.password;
    } catch { return false; }
  }, "Choose a site section, internal path, HTTPS URL, or email link."),
});
const optionalButton = link.extend({ label: copy(64) });
const section = z.strictObject({
  eyebrow: copy(100), title: copy(140), accent: copy(140), intro: copy(1200), visible: z.boolean(),
});
const clientPhoto = logo.refine(Boolean, "Upload a photo.");
export const transformation = z.strictObject({
  title: required(120),
  caption: copy(600),
  before: clientPhoto,
  after: z.array(clientPhoto).min(1, "Upload at least one after photo.").max(3),
  visible: z.boolean(),
});
export type Transformation = z.infer<typeof transformation>;
export const homepageBlocks = ["portfolio", "comparison", "beautyMenus", "transformations", "credentials", "booking", "guide"] as const;
export const websiteSchema = z.strictObject({
  sectionOrder: z.array(z.enum(homepageBlocks)).length(homepageBlocks.length)
    .refine(items => new Set(items).size === homepageBlocks.length, "Each homepage group must appear once."),
  brand: z.strictObject({
    name: required(100), descriptor: copy(100), city: copy(100), country: copy(100),
    bio: copy(1200), travelNote: copy(140), logoImageId: logo,
    logoHeight: z.number().int().min(24).max(200),
    instagram: copy(30).regex(/^[A-Za-z0-9_.]*$/),
    whatsapp: copy(16).regex(/^(?:\+?[1-9]\d{5,14})?$/),
    email: z.union([z.literal(""), z.email().max(254)]),
    mapUrl: mapLink,
  }),
  hero: z.strictObject({
    showFallbackPhoto: z.boolean(),
    editorialIds: z.array(z.int().min(1).max(10)).max(10)
      .refine(ids => new Set(ids).size === ids.length, "Choose each portrait once."),
    eyebrow: copy(100), heading: required(160), accent: copy(160), description: copy(1200),
    primary: optionalButton, secondary: optionalButton,
    slides: z.array(z.strictObject({ lookSlug: lookSlug.min(1), caption: copy(160), alt: copy(300) }))
      .max(10).refine((slides) => new Set(slides.map((s) => s.lookSlug)).size === slides.length, "Choose each hero look once."),
  }),
  navigation: z.strictObject({ links: z.array(link).max(12), booking: optionalButton }),
  sections: z.strictObject({
    portfolio: section, comparison: section, beautyMenus: section, credentials: section, services: section,
    booking: section, payments: section,
    transformations: section, reviews: section.extend({
      emptyText: copy(600), shareLabel: copy(100), shareMessage: copy(600),
    }), kit: section, faq: section, prep: section, instagram: section,
  }),
  comparisonLookSlug: lookSlug,
  footer: z.strictObject({
    copyright: copy(240), links: z.array(link).max(12), contactHeading: copy(120),
    contactText: copy(600), contactLabel: copy(64),
  }),
  seo: z.strictObject({ title: required(160), description: copy(500) }),
  palette: z.strictObject({ background: color, text: color, surface: color, gold: color, accent: color }),
  fonts: z.strictObject({ heading: z.enum(["editorial","classic","modern"]), body: z.enum(["sans","serif"]) }),
});
export type WebsiteSettings = z.infer<typeof websiteSchema>;
export type SectionCopy = z.infer<typeof section>;

export function getDefaultWebsite(): WebsiteSettings {
  const initialMap = mapLink.safeParse(process.env.NEXT_PUBLIC_STUDIO_MAP_URL);
  const heading = (eyebrow: string, title: string, accent: string, intro = "", visible = true) =>
    ({ eyebrow, title, accent, intro, visible });
  return {
    sectionOrder: [...homepageBlocks],
    brand: { name: brand.name, descriptor: "Makeup Atelier", city: brand.city, country: brand.country,
      mapUrl: initialMap.success ? initialMap.data : "",
      bio: "", travelNote: "Available for travel", logoImageId: "", logoHeight: 96, instagram: brand.instagram.replace(/^@/, ""), whatsapp: brand.whatsapp, email: "" },
    hero: {
      showFallbackPhoto: true,
      editorialIds: [1,2,3,4,5,6,7,8,9,10],
      eyebrow: "Bridal & Editorial Artistry", heading: "Modern artistry.", accent: "Timeless beauty.",
      description: "Skin-first makeup for weddings, celebrations, and the moments you’ll keep forever.",
      primary: { label: "Check Date Availability", href: "#booking" }, secondary: { label: "Explore Beauty Services", href: "#beauty-services" }, slides: [],
    },
    navigation: {
      links: [{ label: "Portfolio", href: "#portfolio" }, { label: "Services", href: "#beauty-services" },
        { label: "Payments", href: "#payments" }, { label: "The Experience", href: "#client-guide" }],
      booking: { label: "Book a Date", href: "#booking" },
    },
    sections: {
      portfolio: heading("The Lookbook", "Selected", "work", "A collection of bridal, occasion and editorial looks. Explore the artistry behind each finish.", false),
      comparison: heading("Before & after", "The beauty of", "real texture."),
      beautyMenus: heading("", "Beauty", "services."),
      credentials: heading("Behind the artistry", "Credentials &", "achievements.", "Training, professional recognition, and collaborations with fellow makeup artists."),
      services: heading("The service menu", "In the artist’s", "chair.", "Explore the studio’s services, from a bridal trial to the wedding morning.", false),
      booking: heading("Availability & booking", "Reserve your", "date.", "Check availability, estimate your total, and send an inquiry for your event."),
      payments: heading("Studio payments", "Booking", "payments.", "Reserve your session with a deposit. Return to your private client portal to settle the balance.", false),
      transformations: heading("", "Client", "transformations."),
      reviews: {
        ...heading("", "Client", "reviews.", "", false),
        emptyText: "Have you visited the studio? Share your experience with other clients.",
        shareLabel: "Share a review on WhatsApp",
        shareMessage: "Hi, I’d like to share a review of my appointment.",
      }, kit: heading("Inside the kit", "Products &", "practice."),
      faq: heading("Booking policies", "A few", "answers."), prep: heading("Before your appointment", "The skin prep", "guide."),
      instagram: heading("Instagram", "From the", "studio.", "", false),
    },
    comparisonLookSlug: "",
    footer: { copyright: "© {year} {name} {descriptor}",
      links: [{ label: "Portfolio", href: "#portfolio" }, { label: "Beauty menus", href: "#beauty-services" }, { label: "Credentials", href: "#credentials" }, { label: "Booking", href: "#booking" }, { label: "Payments", href: "#payments" }, { label: "Studio login", href: "/admin" }],
      contactHeading: "Studio enquiries", contactText: "Share your date and wedding details with the atelier.", contactLabel: "Enquire about a date" },
    seo: { title: "{name} | Bridal & Editorial Makeup Atelier",
      description: "Explore bridal and editorial looks, compare packages and reserve your makeup session with {name} in {city}." },
    palette: { background: "#FAF8F5", text: "#1A1816", surface: "#F0EAE4", gold: "#B8925A", accent: "#562132" },
    fonts: { heading: "editorial", body: "sans" },
  };
}

// Fill newly introduced settings on an existing studio while retaining intentional empty strings and arrays.
function fillDefaults(defaults: unknown, saved: unknown): unknown {
  if (!defaults || typeof defaults !== "object" || Array.isArray(defaults)) return saved ?? defaults;
  const record = saved && typeof saved === "object" && !Array.isArray(saved) ? saved as Record<string, unknown> : {};
  return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) =>
    [key, fillDefaults(fallback, Object.hasOwn(record, key) ? record[key] : undefined)]));
}
export function resolveWebsite(raw: unknown, paymentsAvailable = true): WebsiteSettings {
  const defaults = getDefaultWebsite();
  const result = websiteSchema.safeParse(fillDefaults(defaults, raw));
  if (!result.success) return defaults;
  const { booking, payments } = result.data.sections;
  // Only the public view is constrained. Keep the owner's saved preference intact.
  if (!paymentsAvailable) payments.visible = false;
  // Existing sites may still have the original deposit-specific introduction saved.
  if (!payments.visible && booking.intro === "Check the calendar, build your quote, and choose an inquiry or a deposit to secure your date.") {
    booking.intro = defaults.sections.booking.intro;
  }
  return result.data;
}
