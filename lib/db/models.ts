import mongoose, { Schema, type Model, type InferSchemaType } from "mongoose";

const sub = { _id: false } as const;
const text = { type: String, required: true } as const;
const number = { type: Number, required: true, min: 0 } as const;
const integer = { ...number, validate: Number.isSafeInteger };
const money = integer;
const ref = (name: string) =>
  ({ type: Schema.Types.ObjectId, ref: name, required: true }) as const;
const slug = { ...text, unique: true, trim: true, lowercase: true };
const dateOnly = { ...text, match: /^\d{4}-\d{2}-\d{2}$/ };
const time = { ...text, match: /^([01]\d|2[0-3]):[0-5]\d$/ };
const slot = { ...text, enum: ["morning", "evening", "full_day"] as const };
const client = new Schema(
  { name: text, email: { type: String, lowercase: true, trim: true, default: "" }, phone: text },
  sub,
);
const clientField = { type: client, required: true } as const;
const tags = new Schema(
  {
    slug: text,
    name: text,
    category: { ...text, enum: ["occasion", "technique", "skin_tone"] },
  },
  sub,
);
const products = new Schema(
  { brand: text, productName: text, shadeOrNotes: String, category: text },
  sub,
);
const media = new Schema(
  {
    coverImageId: text,
    beforeImageId: String,
    afterImageId: String,
    videoReelId: String,
  },
  sub,
);
const portfolio = new Schema(
  {
    slug,
    title: text,
    caption: String,
    media: { type: media, required: true },
    tags: [tags],
    products: [products],
    stylingMins: integer,
    lightingType: String,
    isFeatured: { type: Boolean, default: false },
    displayOrder: { type: Number, default: 0 },
    publishedAt: Date,
  },
  { timestamps: true },
);
portfolio.index({ publishedAt: 1, displayOrder: 1 });
portfolio.index({ "tags.slug": 1, publishedAt: 1 });

const credential = new Schema(
  {
    title: { ...text, trim: true, maxlength: 140 },
    kind: {
      ...text,
      enum: ["certificate", "diploma", "artist_photo", "achievement"] as const,
    },
    organization: { type: String, default: "", maxlength: 160 },
    year: { type: String, default: "", match: /^(?:\d{4})?$/ },
    caption: { type: String, default: "", maxlength: 1200 },
    imageId: { type: String, default: "", maxlength: 240 },
    alt: { type: String, default: "", maxlength: 300 },
    displayOrder: { ...integer, default: 0, max: 999999 },
    isDemo: { type: Boolean, default: false },
    isPublished: { type: Boolean, default: false },
  },
  { timestamps: true },
);
credential.index({ isPublished: 1, displayOrder: 1, _id: 1 });

const seasonalOffer = new Schema(
  {
    name: { ...text, trim: true, maxlength: 120 },
    startDate: dateOnly,
    endDate: dateOnly,
    discountPercent: { ...integer, min: 1, max: 100 },
    isActive: { type: Boolean, required: true, default: false },
  },
  { timestamps: true },
);
seasonalOffer.index({ isActive: 1, endDate: 1, startDate: 1 });

const service = new Schema(
  {
    slug,
    name: text,
    category: {
      ...text,
      enum: ["bridal", "sider", "party", "editorial", "trial"],
    },
    description: text,
    basePriceMinor: money,
    depositPercent: { ...number, min: 1, max: 100 },
    durationMins: integer,
    inclusions: [String],
    isActive: { type: Boolean, default: true },
    displayOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);
const content = new Schema(
  {
    sectionKey: { ...text, unique: true },
    payload: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);
const moodboard = new Schema(
  {
    storageKey: text,
    fileName: text,
    uploadedAt: { type: Date, default: Date.now },
  },
  sub,
);
const appliedOffer = new Schema(
  {
    id: text,
    name: text,
    discountPercent: { ...integer, min: 1, max: 100 },
    startDate: dateOnly,
    endDate: dateOnly,
    discountMinor: money,
  },
  sub,
);
// Older bookings store just the final totals. New quotes also preserve each line.
const optionalMinor = { type: Number, min: 0, validate: Number.isSafeInteger } as const;
const pricing = new Schema(
  {
    baseMinor: optionalMinor,
    guestsMinor: optionalMinor,
    travelMinor: optionalMinor,
    earlyMinor: optionalMinor,
    appliedOffer: { type: appliedOffer },
    totalAmountMinor: money,
    depositMinor: money,
    balanceDueMinor: money,
    currency: { ...text, enum: ["INR"], default: "INR" },
  },
  sub,
);
// Terms accepted at submission allow timing revisions without changing the package price or promotion.
const quoteTerms = new Schema(
  {
    durationMins: integer,
    depositPercent: { type: Number, required: true, min: 0, max: 100 },
    extraGuestMinor: money,
    travelPerKmMinor: money,
    includedKm: number,
    earlyBefore: time,
    earlyFeeMinor: money,
  },
  sub,
);
const serviceSelection = new Schema(
  {
    key: text,
    source: { ...text, enum: ["menu", "package"] as const },
    name: text,
    categoryLabel: text,
    minPriceMinor: money,
    maxPriceMinor: money,
    durationMins: integer,
    depositPercent: { ...number, max: 100 },
  },
  sub,
);
const selectedPackageRef = {
  type: Schema.Types.ObjectId,
  ref: "ServicePackage",
  required: function (this: { serviceSelection?: { source: string } }) {
    return this.serviceSelection?.source !== "menu";
  },
};
const inquiry = new Schema(
  {
    client: clientField,
    packageId: selectedPackageRef,
    serviceSelection: { type: serviceSelection },
    eventDate: dateOnly,
    slotLabel: slot,
    readyByTime: time,
    venueAddress: text,
    venueDistanceKm: number,
    extraGuestCount: integer,
    estimatedTotalMinor: money,
    estimatedMaxTotalMinor: optionalMinor,
    pricing: { type: pricing },
    quoteTerms: { type: quoteTerms },
    submissionKey: { type: String, unique: true, sparse: true },
    submissionFingerprint: String,
    submittedPackageName: String,
    deliveryMode: {
      type: String,
      enum: ["automatic", "client_chat", "disabled"],
    },
    skinTypeAndNotes: String,
    moodboards: {
      type: [moodboard],
      validate: (v: unknown[]) => v.length <= 3,
    },
    status: {
      ...text,
      enum: ["new", "quoted", "converted", "declined", "archived"],
      default: "new",
    },
  },
  { timestamps: true },
);
const booking = new Schema(
  {
    bookingCode: { ...text, unique: true },
    inquiryId: {
      type: Schema.Types.ObjectId,
      ref: "Inquiry",
      unique: true,
      sparse: true,
    },
    packageId: selectedPackageRef,
    serviceSelection: { type: serviceSelection },
    client: clientField,
    eventDate: dateOnly,
    slotLabel: slot,
    readyByTime: time,
    venueAddress: text,
    pricing: { type: pricing, required: true },
    status: {
      ...text,
      enum: ["pending_deposit", "confirmed", "completed", "cancelled"],
    },
    holdExpiresAt: Date,
    portalTokenHash: { type: String, unique: true, sparse: true },
    trialNotes: String,
    contractR2Key: String,
    daySchedule: [new Schema({ time, task: text }, sub)],
    checkoutKey: { type: String, unique: true, sparse: true },
    checkoutFingerprint: String,
    cancelledAt: Date,
    completedAt: Date,
  },
  { timestamps: true },
);
const availability = new Schema(
  {
    blockDate: dateOnly,
    slotLabel: slot,
    source: { ...text, enum: ["booking", "manual_block", "google_calendar"] },
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: "Booking",
      unique: true,
      sparse: true,
    },
    externalEventId: String,
    notes: String,
    expiresAt: Date,
    occupiedSlots: {
      type: [String],
      required: true,
      enum: ["morning", "evening"],
    },
  },
  { timestamps: true },
);
availability.pre("validate", function () {
  this.occupiedSlots =
    this.slotLabel === "full_day" ? ["morning", "evening"] : [this.slotLabel];
});
availability.index({ blockDate: 1, slotLabel: 1 }, { unique: true });
// A unique multikey index gives full-day reservations both half-day claims in one atomic write.
availability.index({ blockDate: 1, occupiedSlots: 1 }, { unique: true });
availability.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const payment = new Schema(
  {
    bookingId: ref("Booking"),
    gateway: { ...text, default: "razorpay", enum: ["razorpay"] },
    gatewayOrderId: { ...text, unique: true },
    gatewayPaymentId: { type: String, unique: true, sparse: true },
    failedAttemptIds: { type: [String], default: undefined },
    idempotencyKey: { ...text, unique: true },
    paymentType: { ...text, enum: ["deposit", "balance"] },
    amountMinor: money,
    currency: { ...text, enum: ["INR"] },
    status: { ...text, enum: ["created", "captured", "failed", "refunded"] },
    paidAt: Date,
    refundId: String,
    refundReason: String,
  },
  { timestamps: true },
);
const testimonial = new Schema(
  {
    portfolioItemId: { type: Schema.Types.ObjectId, ref: "PortfolioItem" },
    bookingId: { type: Schema.Types.ObjectId, ref: "Booking" },
    clientName: text,
    eventLabel: text,
    rating: { ...integer, min: 1, max: 5 },
    reviewText: text,
    displayOrder: { ...integer, default: 0, max: 999999 },
    isVerified: { type: Boolean, default: false },
    isPublished: { type: Boolean, default: false },
  },
  { timestamps: true },
);
const instagram = new Schema(
  {
    igMediaId: { ...text, unique: true },
    mediaType: text,
    mediaUrl: text,
    permalink: text,
    caption: String,
    postedAt: Date,
    syncedAt: Date,
  },
  { timestamps: true },
);
const outbox = new Schema(
  {
    key: { ...text, unique: true },
    kind: {
      ...text,
      enum: [
        "confirmation",
        "calendar",
        "calendar_remove",
        "refund",
        "refund_notice",
        "inquiry_whatsapp",
      ],
    },
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: "Booking",
      required: function (this: { kind: string }) {
        return this.kind !== "inquiry_whatsapp";
      },
    },
    inquiryId: {
      type: Schema.Types.ObjectId,
      ref: "Inquiry",
      required: function (this: { kind: string }) {
        return this.kind === "inquiry_whatsapp";
      },
    },
    packageName: {
      type: String,
      required: function (this: { kind: string }) {
        return this.kind === "inquiry_whatsapp";
      },
    },
    providerMessageId: String,
    paymentId: { type: Schema.Types.ObjectId, ref: "Payment" },
    sealedToken: String,
    attempts: { type: Number, default: 0 },
    availableAt: { type: Date, default: Date.now },
    completedAt: Date,
    lease: String,
    lastError: String,
  },
  { timestamps: true },
);
outbox.index({ completedAt: 1, availableAt: 1 });
const rateWindow = new Schema({
  _id: String,
  hits: { type: Number, default: 0 },
  expiresAt: Date,
  leaseId: String,
});
rateWindow.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const sequence = new Schema({ _id: String, value: Number });
const calendarSnapshot = new Schema({
  _id: String,
  busyKeys: [String],
  syncedAt: { type: Date, required: true },
});
const orderAttempt = new Schema(
  {
    _id: String,
    lease: String,
    leaseUntil: Date,
    attempts: { type: Number, default: 0 },
  },
  { timestamps: true },
);

function model<S extends Schema>(
  name: string,
  schema: S,
): Model<InferSchemaType<S>> {
  return (mongoose.models[name] || mongoose.model(name, schema)) as Model<
    InferSchemaType<S>
  >;
}
const clientLook = new Schema({
  title: text, caption: String, before: text,
  after: { type: [String], validate: (photos: string[]) => photos.length >= 1 && photos.length <= 3 },
  visible: { type: Boolean, default: false },
  displayOrder: integer,
}, { timestamps: true });
clientLook.index({ visible: 1, displayOrder: 1, _id: -1 });
clientLook.index({ displayOrder: 1, _id: -1 });
export const ClientLook = model("ClientLook", clientLook);
export const PortfolioItem = model("PortfolioItem", portfolio);
export const Credential = model("Credential", credential);
export const SeasonalOffer = model("SeasonalOffer", seasonalOffer);
export const ServicePackage = model("ServicePackage", service);
export const SiteContent = model("SiteContent", content);
export const Inquiry = model("Inquiry", inquiry);
export const Booking = model("Booking", booking);
export const AvailabilityBlock = model("AvailabilityBlock", availability);
export const Payment = model("Payment", payment);
export const Testimonial = model("Testimonial", testimonial);
export const InstagramCache = model("InstagramCache", instagram);
export const Outbox = model("Outbox", outbox);
export const RateWindow = model("RateWindow", rateWindow);
export const Sequence = model("Sequence", sequence);
export const CalendarSnapshot = model("CalendarSnapshot", calendarSnapshot);
export const OrderAttempt = model("OrderAttempt", orderAttempt);
