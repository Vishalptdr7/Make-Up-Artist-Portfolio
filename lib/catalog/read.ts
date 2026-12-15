import { cache } from "react";
import { connectDB } from "@/lib/db/connect";
import { razorpayEnabled, studioMode, validateConfiguration } from "@/lib/runtime/config";
import {
  PortfolioItem,
  ServicePackage,
  SiteContent,
  Testimonial,
  InstagramCache,
} from "@/lib/db/models";
import { sampleCatalog } from "./sample";
import { getPublishedCredentials } from "./credentials";
import type { Catalog } from "./types";
import { getDefaultWebsite, resolveWebsite } from "./website";

// Request-local reads reflect owner edits and scheduled publication on every host.
const readPublished = cache(
  async (): Promise<Catalog> => {
    await connectDB();
    const [lookDocs, packageDocs, sections, reviewDocs, instagram, credentials] =
      await Promise.all([
        PortfolioItem.find({ publishedAt: { $lte: new Date() } })
          .sort({ displayOrder: 1, _id: 1 })
          .lean(),
        ServicePackage.find({ isActive: true })
          .sort({ displayOrder: 1, _id: 1 })
          .lean(),
        SiteContent.find({ sectionKey: { $in: ["pricing_rules", "faqs", "kit_brands", "hygiene_protocol", "skin_prep_guide"] } })
          .select("sectionKey payload").lean(),
        Testimonial.aggregate([
          { $match: { isPublished: true } },
          { $set: { displayOrder: { $ifNull: ["$displayOrder", 0] } } },
          { $sort: { displayOrder: 1, _id: -1 } },
          { $project: { portfolioItemId: 1, clientName: 1, eventLabel: 1, rating: 1, reviewText: 1, isVerified: 1 } },
        ]),
        InstagramCache.find({})
          .select("-_id igMediaId mediaType mediaUrl permalink caption")
          .sort({ postedAt: -1 })
          .limit(6)
          .lean(),
        getPublishedCredentials(),
      ]);
    const content = Object.fromEntries(
      sections.map((s) => [s.sectionKey, s.payload]),
    );
    const looks = lookDocs.map(
      ({
        _id,
        slug,
        title,
        caption,
        media,
        tags,
        products,
        stylingMins,
        lightingType,
        isFeatured,
        displayOrder,
      }) => ({
        id: String(_id),
        slug,
        title,
        caption: caption || "",
        media,
        tags,
        products,
        stylingMins,
        lightingType: lightingType || "",
        isFeatured,
        displayOrder,
      }),
    );
    const packages = packageDocs.map(
      ({
        _id,
        slug,
        name,
        category,
        description,
        basePriceMinor,
        depositPercent,
        durationMins,
        inclusions,
        displayOrder,
      }) => ({
        id: String(_id),
        slug,
        name,
        category,
        description,
        basePriceMinor,
        depositPercent,
        durationMins,
        inclusions,
        displayOrder,
      }),
    );
    const reviews = reviewDocs
      .filter((r) => !r.portfolioItemId || looks.some((l) => l.id === String(r.portfolioItemId)))
      .map((r) => ({
        id: String(r._id),
        portfolioItemId: r.portfolioItemId ? String(r.portfolioItemId) : "",
        clientName: r.clientName,
        eventLabel: r.eventLabel,
        rating: r.rating,
        reviewText: r.reviewText,
        isVerified: r.isVerified,
      }));
    if (
      (packages.length || studioMode() === "production") &&
      !content.pricing_rules
    )
      throw new Error(
        "Configure studio pricing rules before publishing packages.",
      );
    return JSON.parse(
      JSON.stringify({
        looks,
        credentials,
        packages,
        reviews,
        instagram,
        rules: content.pricing_rules || sampleCatalog.rules,
        faqs: content.faqs || [],
        brands: content.kit_brands || [],
        hygiene: content.hygiene_protocol || [],
        prep: content.skin_prep_guide || [],
        demo: false,
      }),
    );
  },
);

export async function getCatalog(): Promise<Catalog> {
  if (validateConfiguration() === "preview") return sampleCatalog;
  return readPublished();
}

export const getWebsite = cache(async () => {
  if (studioMode() === "preview") return getDefaultWebsite();
  await connectDB();
  const doc = await SiteContent.findOne({ sectionKey: "website" }).select("payload").lean();
  return resolveWebsite(doc?.payload, razorpayEnabled());
});
