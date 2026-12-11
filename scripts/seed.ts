import mongoose from "mongoose";
import { connectDB } from "../lib/db/connect";
import {
  PortfolioItem,
  Credential,
  ServicePackage,
  SiteContent,
  Testimonial,
} from "../lib/db/models";
import { sampleCatalog as data } from "../lib/catalog/sample";
import { getDefaultBeautyMenus } from "../lib/catalog/beauty-menus";

async function seed() {
  await connectDB();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      for (const { id, ...credential } of data.credentials)
        await Credential.updateOne(
          { _id: id },
          { $setOnInsert: { ...credential, isPublished: true, createdAt: new Date(), updatedAt: new Date() } },
          { upsert: true, session, runValidators: true, timestamps: false },
        );
      if (process.argv.includes("--credentials-only")) return;
      for (const { id, ...look } of data.looks)
        await PortfolioItem.updateOne(
          { _id: id },
          { $setOnInsert: { ...look, publishedAt: new Date() } },
          { upsert: true, session, runValidators: true },
        );
      for (const { id, ...pkg } of data.packages)
        await ServicePackage.updateOne(
          { _id: id },
          { $setOnInsert: { ...pkg, isActive: true } },
          { upsert: true, session, runValidators: true },
        );
      const sections = {
        beauty_menus: getDefaultBeautyMenus(),
        pricing_rules: data.rules,
        faqs: data.faqs,
        kit_brands: data.brands,
        hygiene_protocol: data.hygiene,
        skin_prep_guide: data.prep,
      };
      for (const [sectionKey, payload] of Object.entries(sections))
        await SiteContent.updateOne(
          { sectionKey },
          { $setOnInsert: { sectionKey, payload } },
          { upsert: true, session },
        );
      for (const { id, ...review } of data.reviews)
        await Testimonial.updateOne(
          { _id: id },
          { $setOnInsert: { ...review, isPublished: false } },
          { upsert: true, session, runValidators: true },
        );
    });
    console.log(
      process.argv.includes("--credentials-only")
        ? "Sample credentials seeded."
        : "Studio seed complete. Sample reviews are unpublished. Existing edits are preserved.",
    );
  } finally {
    await session.endSession();
  }
}
seed()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
