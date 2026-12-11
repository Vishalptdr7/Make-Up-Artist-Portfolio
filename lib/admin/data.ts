import { ClientLook } from "@/lib/db/models";
import { listCalendar } from "./calendar-list";
import { migrateGallery } from "@/lib/catalog/gallery";
import { transformation } from "@/lib/catalog/website";
import { revalidateTag } from "next/cache";
import type { ClientSession, Model } from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db/connect";
import {
  PortfolioItem,
  Credential,
  SeasonalOffer,
  ServicePackage,
  SiteContent,
  Testimonial,
  Inquiry,
  Booking,
  AvailabilityBlock,
  Payment,
  Outbox,
} from "@/lib/db/models";
import {
  bookingFields,
  contentFields,
  credentialFields,
  offerFields,
  inquiryFields,
  manualBlock,
  objectId,
  portfolioFields,
  reviewFields,
  serviceFields,
} from "./validators";
import { RequestError } from "./http";
import { resolveWebsite, websiteSchema } from "@/lib/catalog/website";
import {
  beautyMenusSchema,
  getDefaultBeautyMenus,
} from "@/lib/catalog/beauty-menus";
import { isDuplicate } from "@/lib/booking/http";
import {
  blockDate,
  cancelBooking,
  completeBooking,
  convertInquiry,
  rotatePortalToken,
  unblockDate,
} from "@/lib/booking/admin";
import { syncGoogleCalendar } from "@/lib/integrations/calendar";
import { transaction } from "@/lib/booking/locks";
import { repriceInquiry } from "@/lib/booking/checkout";
import { calendarDay, futureDate } from "@/lib/booking/validation";
import {
  privateReadUrl,
  mintUpload,
  uploadSchema,
  finishUpload,
} from "@/lib/integrations/r2";

const resources = {
  portfolio: PortfolioItem,
  transformations: ClientLook,
  credentials: Credential,
  offers: SeasonalOffer,
  services: ServicePackage,
  content: SiteContent,
  website: SiteContent,
  beauty_menus: SiteContent,
  reviews: Testimonial,
  inquiries: Inquiry,
  bookings: Booking,
  calendar: AvailabilityBlock,
};
export type Section = keyof typeof resources;
export const sections = z.enum([
  "portfolio",
  "transformations",
  "credentials",
  "offers",
  "services",
  "content",
  "website",
  "beauty_menus",
  "reviews",
  "inquiries",
  "bookings",
  "calendar",
]);
export async function list(section: Section, page: number) {
  await connectDB();
  if (section === "calendar") return listCalendar(page);
  if (section === "transformations") await migrateGallery();
  if (section === "website" || section === "beauty_menus") {
    const record = await SiteContent.findOne({ sectionKey: section })
      .select("payload __v")
      .lean();
    return {
      items: [
        {
          sectionKey: section,
          version: record?.__v ?? 0,
          payload:
            section === "website"
              ? resolveWebsite(record?.payload)
              : record
                ? beautyMenusSchema.parse(record.payload)
                : getDefaultBeautyMenus(),
        },
      ],
      total: 1,
      page: 1,
      pageSize: 25,
      studioDate: calendarDay(new Date()),
    };
  }
  // This read-only projection does not expose tokens, signed URLs or provider secrets.
  const model = resources[section] as unknown as Model<Record<string, unknown>>;
  const sort: Record<string, 1 | -1> = section === "transformations" ? {displayOrder:1,_id:-1} :
    section === "reviews" ? { displayOrder: 1, _id: -1 } :
    section === "portfolio" ||
          section === "services" ||
          section === "credentials"
        ? { displayOrder: 1, _id: 1 }
        : section === "content"
          ? { sectionKey: 1 }
          : section === "offers"
            ? { startDate: -1, _id: -1 }
            : { createdAt: -1, _id: -1 };
  const filter =
    section === "content"
        ? {
            sectionKey: {
              $in: [
                "pricing_rules",
                "faqs",
                "kit_brands",
                "hygiene_protocol",
                "skin_prep_guide",
              ],
            },
          }
        : {};
  const [items, total] = await Promise.all([
    section === "reviews" ? Testimonial.aggregate<Record<string, unknown>>([
      { $set: { displayOrder: { $ifNull: ["$displayOrder", 0] } } },
      { $sort: sort }, { $skip: (page - 1) * 25 }, { $limit: 25 },
      { $project: { __v: 0 } },
    ]) : model
      .find(filter)
      .select(
        "-portalTokenHash -checkoutKey -checkoutFingerprint -submissionKey -submissionFingerprint -__v",
      )
      .sort(sort)
      .skip((page - 1) * 25)
      .limit(25)
      .lean(),
    model.countDocuments(filter),
  ]);
  const pageInfo = {
    total,
    page,
    pageSize: 25,
    studioDate: calendarDay(new Date()),
    ...(section === "offers"
      ? { studioTimezone: process.env.STUDIO_TIMEZONE || "Asia/Kolkata" }
      : {}),
  };
  if (section === "inquiries") {
    const jobs = await Outbox.find({
      key: { $in: items.map((item) => "inquiry-whatsapp-" + item._id) },
    })
      .select("inquiryId completedAt lastError")
      .lean();
    const alerts = new Map(jobs.map((job) => [String(job.inquiryId), job]));
    return {
      ...pageInfo,
      items: items.map((item) => {
        const job = alerts.get(String(item._id));
        const whatsAppStatus = job?.completedAt
          ? "Accepted by WhatsApp"
          : job?.lastError
            ? "Awaiting retry"
            : job
              ? "Queued for the artist"
              : item.deliveryMode === "client_chat"
                ? "Client can send from receipt"
                : undefined;
        return { ...item, whatsAppStatus };
      }),
    };
  }
  if (section !== "bookings") return { items, ...pageInfo };
  const payments = await Payment.find({
    bookingId: { $in: items.map((item) => String(item._id)) },
  })
    .select(
      "bookingId gatewayOrderId gatewayPaymentId paymentType amountMinor status paidAt refundId refundReason",
    )
    .sort({ createdAt: 1 })
    .lean();
  return {
    ...pageInfo,
    items: items.map((item) => ({
      ...item,
      payments: payments.filter(
        (p) => String(p.bookingId) === String(item._id),
      ),
    })),
  };
}
async function saved<T>(result: PromiseLike<T | null>) {
  const row = await result;
  if (!row) throw new RequestError(404, "This record could not be found.");
  return row;
}

const contentVersion = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER - 1);
type VersionedSection = "website" | "beauty_menus";

function versionConflict(section: VersionedSection) {
  const label = section === "website" ? "Website settings" : "Beauty menus";
  return new RequestError(
    409,
    label + " were updated in another tab. Reload the current version before publishing.",
  );
}

async function saveVersionedContent(
  section: VersionedSection,
  version: number,
  payload: unknown,
) {
  // The unique sectionKey index serializes simultaneous first-time inserts.
  await SiteContent.init();
  try {
    const updated = await SiteContent.findOneAndUpdate(
      { sectionKey: section, __v: version === 0 ? { $in: [0, null] } : version },
      { $set: { payload }, $inc: { __v: 1 } },
      {
        upsert: version === 0,
        setDefaultsOnInsert: false,
        runValidators: true,
        returnDocument: "after",
      },
    ).select("__v").lean();
    if (!updated) throw versionConflict(section);
  } catch (error) {
    if (isDuplicate(error)) throw versionConflict(section);
    throw error;
  }
  revalidateTag(section, { expire: 0 });
  return { ok: true, version: version + 1 };
}

// Homepage selections use slugs. Keep them attached to the same look on rename,
// and remove a deleted selection so a future look cannot inherit it by accident.
async function updateLookReferences(session: ClientSession, oldSlug: string, newSlug = "") {
  if (oldSlug === newSlug) return;
  const site = await SiteContent.findOne({ sectionKey: "website" })
    .select("payload.hero.slides payload.comparisonLookSlug").session(session).lean();
  if (!site) return;
  const changes: Record<string, unknown> = {};
  const slides = site.payload?.hero?.slides as { lookSlug: string }[] | undefined;
  if (slides?.some(slide => slide.lookSlug === oldSlug)) {
    changes["payload.hero.slides"] = slides.flatMap(slide =>
      slide.lookSlug !== oldSlug ? [slide] : newSlug ? [{ ...slide, lookSlug: newSlug }] : []);
  }
  if (site.payload?.comparisonLookSlug === oldSlug) changes["payload.comparisonLookSlug"] = newSlug;
  if (Object.keys(changes).length) {
    await SiteContent.updateOne({ _id: site._id }, { $set: changes, $inc: { __v: 1 } }, { session });
  }
}

export async function mutate(section: Section, raw: unknown) {
  await connectDB();
  const { action, id, data, publication, expectedUpdatedAt } = z
    .object({
      action: z.enum([
        "save",
        "delete",
        "convert",
        "rotate",
        "cancel",
        "complete",
        "moodboard",
        "contract-sign",
        "contract-complete",
        "sync",
      ]),
      id: objectId.optional(),
      data: z.unknown().optional(),
      publication: z.enum(["publish", "draft", "preserve"]).optional(),
      expectedUpdatedAt: z.iso.datetime().optional(),
    })
    .strict()
    .parse(raw);
  if (
    (publication || (expectedUpdatedAt && section !== "offers" && section !== "transformations")) &&
    ((section !== "portfolio" && section !== "credentials") ||
      action !== "save")
  )
    throw new RequestError(
      400,
      "Publication options apply only when saving a look or credential.",
    );
  const recordId = () => objectId.parse(id);
  const changed = () => {
    revalidateTag("portfolio", { expire: 0 });
    return { ok: true };
  };
  if (section === "transformations" && (action === "save" || action === "delete")) {
    await migrateGallery();
    const fields = action === "save" ? transformation.extend({
      displayOrder: z.int().min(0).max(999999),
    }).parse(data) : undefined;
    if (!id && fields) {
      await ClientLook.create(fields);
      return { ok: true };
    }
    if (!expectedUpdatedAt) throw new RequestError(409, "Reopen the client before editing.");
    const filter = { _id: recordId(), updatedAt: new Date(expectedUpdatedAt) };
    const saved = fields
      ? await ClientLook.findOneAndUpdate(filter, { $set: fields }, { runValidators: true })
      : await ClientLook.findOneAndDelete(filter);
    if (!saved) throw new RequestError(409, "This client changed. Reopen the latest version.");
    return { ok: true };
  }
  if (section === "offers" && (action === "save" || action === "delete")) {
    const fields = action === "save" ? offerFields.parse(data) : undefined;
    if (fields && !id) {
      if (expectedUpdatedAt)
        throw new RequestError(400, "A new offer has no previous version.");
      const offer = await SeasonalOffer.create(fields);
      return {
        ok: true,
        id: String(offer._id),
        updatedAt: offer.updatedAt,
        isActive: offer.isActive,
      };
    }
    const offerId = recordId();
    if (!expectedUpdatedAt)
      throw new RequestError(
        400,
        "Reopen the offer to load its current version.",
      );
    const previous = new Date(expectedUpdatedAt);
    const filter = { _id: offerId, updatedAt: previous };
    const next = fields
      ? await SeasonalOffer.findOneAndUpdate(
          filter,
          {
            $set: {
              ...fields,
              updatedAt: new Date(Math.max(Date.now(), previous.getTime() + 1)),
            },
          },
          { returnDocument: "after", runValidators: true, timestamps: false },
        )
      : await SeasonalOffer.findOneAndDelete(filter);
    if (!next)
      throw new RequestError(
        409,
        "This offer has changed or was removed. Return to the list and reopen it.",
      );
    return {
      ok: true,
      id: String(next._id),
      updatedAt: next.updatedAt,
      isActive: next.isActive,
    };
  }
  if (section === "credentials" && action === "save") {
    const fields = credentialFields.parse(data);
    const previous = id
      ? await saved(
          Credential.findById(id).select("isPublished updatedAt").lean(),
        )
      : undefined;
    const conflict = () =>
      new RequestError(
        409,
        "Another tab changed this credential. Reopen it before saving.",
      );
    if (
      expectedUpdatedAt &&
      previous?.updatedAt?.toISOString() !== expectedUpdatedAt
    )
      throw conflict();
    const isPublished =
      publication === "preserve" && previous
        ? previous.isPublished
        : publication === "publish"
          ? true
          : publication === "draft"
            ? false
            : fields.isPublished;
    if (isPublished && (!fields.imageId || !fields.alt))
      throw new RequestError(
        400,
        "Add an image and an image description before publishing.",
      );
    const values = { ...fields, isPublished };
    // Guard the publication state used for validation, even for clients without a version.
    const record = previous
      ? await Credential.findOneAndUpdate(
          { _id: id, updatedAt: previous.updatedAt },
          {
            $set: {
              ...values,
              updatedAt: new Date(
                Math.max(Date.now(), previous.updatedAt.getTime() + 1),
              ),
            },
          },
          { returnDocument: "after", runValidators: true, timestamps: false },
        )
      : await Credential.create(values);
    if (!record) throw conflict();
    return {
      ...changed(),
      id: String(record._id),
      isPublished: record.isPublished,
    };
  }
  if (section === "credentials" && action === "delete") {
    await saved(Credential.findByIdAndDelete(recordId()));
    return changed();
  }
  if (section === "beauty_menus" && action === "save" && !id) {
    const { version, payload } = z
      .strictObject({ version: contentVersion, payload: beautyMenusSchema })
      .parse(data);
    return saveVersionedContent(section, version, payload);
  }
  if (section === "website" && action === "save" && !id) {
    await migrateGallery();
    const { version, payload } = z
      .object({
        version: contentVersion,
        payload: websiteSchema,
      })
      .strict()
      .parse(data);
    const requested = payload.hero.slides.map((slide) => slide.lookSlug);
    if (requested.length || payload.comparisonLookSlug) {
      const previous = await SiteContent.findOne({ sectionKey: "website" })
        .select("payload __v")
        .lean();
      if ((previous?.__v ?? 0) !== version) throw versionConflict(section);
      const existing = resolveWebsite(previous?.payload);
      const newSlides = requested.filter(
        (slug) =>
          !existing.hero.slides.some((slide) => slide.lookSlug === slug),
      );
      const newPair =
        payload.comparisonLookSlug !== existing.comparisonLookSlug
          ? payload.comparisonLookSlug
          : "";
      if (newSlides.length || newPair) {
        const looks = await PortfolioItem.find({
          publishedAt: { $lte: new Date() },
          slug: { $in: [...newSlides, newPair].filter(Boolean) },
        })
          .select("slug media.beforeImageId media.afterImageId")
          .lean();
        if (newSlides.some((slug) => !looks.some((look) => look.slug === slug)))
          throw new RequestError(
            400,
            "Select a published portfolio look for each new hero photograph.",
          );
        if (
          newPair &&
          !looks.some(
            (look) =>
              look.slug === newPair &&
              look.media?.beforeImageId &&
              look.media?.afterImageId,
          )
        )
          throw new RequestError(
            400,
            "Choose a published look with both a before photo and an after photo.",
          );
      }
    }
    const result = await saveVersionedContent(section, version, payload);
    changed();
    return result;
  }
  if (section === "portfolio" && action === "save") {
    const { publishedAt: submittedDate, ...fields } =
      portfolioFields.parse(data);
    const publishedAt =
      publication === "publish"
        ? new Date().toISOString()
        : publication === "draft"
          ? null
          : submittedDate;
    // Editing copy on a published or scheduled look must keep its stored publication date.
    const changes =
      id && publication === "preserve" ? fields : { ...fields, publishedAt };
    const checkedTimestamp = expectedUpdatedAt
      ? new Date(expectedUpdatedAt)
      : undefined;
    const look = id
      ? await transaction(async session => {
        const previous = await PortfolioItem.findOneAndUpdate(
          {
            _id: id,
            ...(checkedTimestamp ? { updatedAt: checkedTimestamp } : {}),
          },
          {
            $set: checkedTimestamp
              ? {
                  ...changes,
                  updatedAt: new Date(
                    Math.max(Date.now(), checkedTimestamp.getTime() + 1),
                  ),
                }
              : changes,
          },
          {
            session,
            returnDocument: "before",
            runValidators: true,
            timestamps: !checkedTimestamp,
          },
        );
        if (!previous) return null;
        await updateLookReferences(session, previous.slug, fields.slug);
        return PortfolioItem.findById(id).session(session);
      })
      : await PortfolioItem.create(changes);
    if (!look) {
      if (expectedUpdatedAt && (await PortfolioItem.exists({ _id: id })))
        throw new RequestError(
          409,
          "Another tab changed this look. Reopen it before saving.",
        );
      throw new RequestError(404, "This look could not be found.");
    }
    return {
      ...changed(),
      slug: look.slug,
      publishedAt: look.publishedAt ?? null,
    };
  }
  if (section === "portfolio" && action === "delete") {
    await transaction(async session => {
      if (await Testimonial.exists({ portfolioItemId: recordId() }).session(session))
        throw new RequestError(409, "Unlink the review or unpublish this look.");
      const removed = await saved(PortfolioItem.findByIdAndDelete(id).session(session));
      await updateLookReferences(session, removed.slug);
    });
    return changed();
  }
  if (section === "services" && action === "save") {
    const v = serviceFields.parse(data);
    if (id)
      await saved(
        ServicePackage.findByIdAndUpdate(
          id,
          { $set: v },
          { runValidators: true },
        ),
      );
    else await ServicePackage.create(v);
    return changed();
  }
  if (section === "services" && action === "delete") {
    if (
      (await Inquiry.exists({ packageId: recordId() })) ||
      (await Booking.exists({ packageId: id }))
    )
      throw new RequestError(
        409,
        "This package has a client history. Disable it to remove it from the menu.",
      );
    await saved(ServicePackage.findByIdAndDelete(id));
    return changed();
  }
  if (section === "content" && action === "save") {
    const v = contentFields.parse(data);
    if (id)
      await saved(
        SiteContent.findOneAndUpdate(
          { _id: id, sectionKey: v.sectionKey },
          { $set: { payload: v.payload } },
          { runValidators: true },
        ),
      );
    else await SiteContent.create(v);
    return changed();
  }
  if (section === "reviews" && action === "save") {
    const v = reviewFields.parse(data);
    if (v.portfolioItemId && !(await PortfolioItem.exists({ _id: v.portfolioItemId })))
      throw new RequestError(400, "Choose a look from the portfolio.");
    if (
      v.bookingId &&
      !(await Booking.exists({
        _id: v.bookingId,
        status: { $in: ["confirmed", "completed"] },
      }))
    )
      throw new RequestError(400, "Choose a confirmed or completed booking.");
    if (v.isVerified && !v.bookingId)
      throw new RequestError(
        400,
        "Link a client booking to mark the review verified.",
      );
    if (id)
      await saved(
        Testimonial.findByIdAndUpdate(
          id,
          { $set: v, $unset: { ...(!v.bookingId && { bookingId: 1 }), ...(!v.portfolioItemId && { portfolioItemId: 1 }) } },
          { runValidators: true },
        ),
      );
    else await Testimonial.create(v);
    return changed();
  }
  if (section === "reviews" && action === "delete") {
    await saved(Testimonial.findByIdAndDelete(recordId()));
    return changed();
  }
  if (section === "inquiries" && action === "save") {
    const v = inquiryFields.parse(data);
    await transaction(async (session) => {
      const inquiry = await Inquiry.findOne({
        _id: recordId(),
        status: { $ne: "converted" },
      }).session(session);
      if (!inquiry)
        throw new RequestError(
          409,
          "This inquiry has already been converted or removed.",
        );
      const revising =
        (v.readyByTime && v.readyByTime !== inquiry.readyByTime) ||
        (v.eventDate && v.eventDate !== inquiry.eventDate) ||
        (v.slotLabel && v.slotLabel !== inquiry.slotLabel);
      if (revising) {
        if (!["new", "quoted"].includes(inquiry.status))
          throw new RequestError(
            409,
            "Reopen the inquiry before editing its timing.",
          );
        futureDate.parse(v.eventDate ?? inquiry.eventDate);
        await repriceInquiry(
          inquiry,
          session,
          v.readyByTime ?? inquiry.readyByTime,
        );
      }
      Object.assign(inquiry, v);
      await inquiry.save({ session });
    });
    return { ok: true };
  }
  if (section === "inquiries" && action === "convert")
    return convertInquiry(recordId(), data);
  if (section === "inquiries" && action === "moodboard") {
    const { index } = z
      .object({ index: z.number().int().min(0).max(2) })
      .parse(data);
    const inquiry = await Inquiry.findById(recordId());
    if (!inquiry) throw new RequestError(404, "Inquiry not found.");
    const ref = inquiry.moodboards[index];
    if (!ref) throw new RequestError(404, "Image not found.");
    return { url: await privateReadUrl(ref.storageKey) };
  }
  if (section === "bookings" && action === "save") {
    await saved(
      Booking.findByIdAndUpdate(
        recordId(),
        { $set: bookingFields.parse(data) },
        { runValidators: true },
      ),
    );
    return { ok: true };
  }
  if (section === "bookings" && action === "rotate")
    return { token: await rotatePortalToken(recordId()) };
  if (
    section === "bookings" &&
    (action === "cancel" || action === "complete")
  ) {
    z.object({ confirmed: z.literal(true) })
      .strict()
      .parse(data);
    return action === "cancel"
      ? cancelBooking(recordId())
      : completeBooking(recordId());
  }
  if (section === "bookings" && action.startsWith("contract-")) {
    const booking = await Booking.findById(recordId());
    if (!booking) throw new RequestError(404, "Booking not found.");
    const owner = String(booking._id);
    if (action === "contract-sign")
      return mintUpload(uploadSchema.parse(data), owner, "contracts");
    const { ticket } = z.object({ ticket: z.string().max(2400) }).parse(data);
    const { storageKey } = await finishUpload(ticket, owner, "contracts");
    await saved(
      Booking.findByIdAndUpdate(owner, { $set: { contractR2Key: storageKey } }),
    );
    return { ok: true };
  }
  if (section === "calendar" && action === "save") {
    const v = manualBlock.parse(data);
    await blockDate(v.blockDate, v.slotLabel, v.notes);
    return { ok: true };
  }
  if (section === "calendar" && action === "delete") {
    await unblockDate(recordId());
    return { ok: true };
  }
  if (section === "calendar" && action === "sync")
    return { ok: true, result: await syncGoogleCalendar() };
  throw new RequestError(400, "This action is unavailable for this section.");
}
