import { createHash, randomUUID } from "node:crypto";
import { isObjectIdOrHexString, Types, type ClientSession } from "mongoose";
import { z } from "zod";
import {
  Booking,
  Inquiry,
  Outbox,
  ServicePackage,
  SiteContent,
} from "../db/models";
import { connectDB } from "../db/connect";
import { getActiveBookingOffer } from "../catalog/offers";
import { beautyMenusSchema, getDefaultBeautyMenus } from "../catalog/beauty-menus";
import { buildBeautyBookingOptions, calculateBeautyEstimate, guestRateMinor, visibleBeautyCategories } from "../catalog/beauty-booking";
import {
  calculateQuote,
  slotTimingIssue,
  type QuoteInputs,
} from "../pricing/calculate";
import { paymentKeys } from "../integrations/razorpay";
import { inquiryChatDraft, inquiryDeliveryMode } from "./inquiry-messaging";
import { ApiError, isDuplicate, requiredEnv } from "./http";
import { assertSlotAvailable, claimSlot, nextBookingCode, transaction } from "./locks";
import { getPortalBooking, hashPortalToken, makePortalToken } from "./portal";
import { queueConfirmation } from "./confirmation";
import { ensurePaymentOrder } from "./orders";
import { pricingRulesSchema, type BookingForm } from "./validation";

async function resolveSelection(key: string, session?: ClientSession) {
  if (key.startsWith("menu:")) {
    const saved = await SiteContent.findOne({sectionKey:"beauty_menus"})
      .select("payload").session(session ?? null).lean();
    const menus = saved ? beautyMenusSchema.parse(saved.payload) : getDefaultBeautyMenus();
    const service = buildBeautyBookingOptions(visibleBeautyCategories(menus)).find(option => option.id === key);
    if (!service) throw new ApiError(400, "This service is no longer available.");
    return {
      packageId: undefined,
      selection: {
        source:"menu" as const, key, name:service.name, categoryLabel:service.categoryTitle,
        minPriceMinor:service.basePriceMinor, maxPriceMinor:service.maxPriceMinor,
        durationMins:service.durationMins, depositPercent:service.depositPercent,
      },
    };
  }
  const filter = isObjectIdOrHexString(key) ? { _id: key } : { slug: key };
  const pkg = await ServicePackage.findOne({
    ...filter,
    isActive: true,
  }).session(session ?? null);
  if (!pkg) throw new ApiError(400, "This service is no longer available.");
  return {
    packageId: pkg._id,
    selection: {
      source:"package" as const, key:pkg.slug, name:pkg.name, categoryLabel:pkg.category,
      minPriceMinor:pkg.basePriceMinor, maxPriceMinor:pkg.basePriceMinor,
      durationMins:pkg.durationMins, depositPercent:pkg.depositPercent,
    },
  };
}

export async function studioQuote(
  packageId: string,
  input: QuoteInputs,
  session?: ClientSession,
  includeCurrentOffer = true,
) {
  const service = await resolveSelection(packageId, session);
  const { selection } = service;
  const entry = await SiteContent.findOne({
    sectionKey: "pricing_rules",
  }).session(session ?? null);
  const rules = pricingRulesSchema.safeParse(entry?.payload);
  if (!rules.success)
    throw new ApiError(503, "The studio pricing menu is being updated.");
  const offer = includeCurrentOffer
    ? await getActiveBookingOffer(new Date(), session)
    : null;
  const quoteTerms = {
    ...rules.data,
    extraGuestMinor: selection.source === "menu"
      ? guestRateMinor(selection.minPriceMinor, selection.maxPriceMinor)
      : rules.data.extraGuestMinor,
    durationMins: selection.durationMins,
    depositPercent: selection.depositPercent,
    earlyFeeMinor: selection.source === "menu" ? 0 : rules.data.earlyFeeMinor,
  };
  const base = { basePriceMinor: selection.minPriceMinor, ...quoteTerms };
  const quote = selection.source === "menu"
    ? calculateBeautyEstimate({...base,maxPriceMinor:selection.maxPriceMinor}, quoteTerms, input, offer)
    : { pricing:calculateQuote(base,quoteTerms,input,offer), maxTotalMinor:undefined };
  return {
    packageId: service.packageId,
    serviceSelection: selection,
    packageName: selection.name,
    durationMins: selection.durationMins,
    quoteTerms,
    ...quote,
  };
}

export async function repriceInquiry(
  inquiry: InstanceType<typeof Inquiry>,
  session: ClientSession,
  readyByTime = inquiry.readyByTime,
) {
  const input = {
    readyByTime,
    extraGuestCount: inquiry.extraGuestCount,
    venueDistanceKm: inquiry.venueDistanceKm,
  };
  const terms = inquiry.toObject().quoteTerms;
  const stored = inquiry.pricing;
  let quote;
  if (inquiry.serviceSelection?.source === "menu") {
    if (!terms || !stored) throw new ApiError(409, "This inquiry has no saved estimate.");
    const {minPriceMinor:basePriceMinor,maxPriceMinor} = inquiry.serviceSelection;
    const estimate = calculateBeautyEstimate({basePriceMinor,maxPriceMinor},terms,input,stored.appliedOffer);
    inquiry.estimatedMaxTotalMinor = estimate.maxTotalMinor;
    quote = { pricing:estimate.pricing, durationMins:terms.durationMins };
  } else if (terms && stored?.baseMinor != null) {
    const pricing = calculateQuote(
      {
        basePriceMinor: stored.baseMinor,
        depositPercent: terms.depositPercent,
        durationMins: terms.durationMins,
      },
      terms,
      input,
      stored.appliedOffer,
    );
    quote = { pricing, durationMins: terms.durationMins };
  } else {
    // Historical leads predate offers and used the current package and studio fees on revision.
    const legacy = await studioQuote(
      String(inquiry.packageId),
      input,
      session,
      false,
    );
    inquiry.set("quoteTerms", legacy.quoteTerms);
    inquiry.set("serviceSelection", legacy.serviceSelection);
    quote = { pricing: legacy.pricing, durationMins: legacy.durationMins };
  }
  inquiry.set("pricing", quote.pricing);
  inquiry.estimatedTotalMinor = quote.pricing.totalAmountMinor;
  return quote;
}
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const inquiryWhatsAppJobKey = (inquiryId: string) =>
  "inquiry-whatsapp-" + inquiryId;

function inquiryReceipt(
  inquiry: InstanceType<typeof Inquiry>,
  artistWhatsAppQueued: boolean,
) {
  const draft =
    !artistWhatsAppQueued &&
    inquiry.deliveryMode === "client_chat" &&
    inquiry.submittedPackageName
      ? inquiryChatDraft(inquiry, inquiry.submittedPackageName)
      : undefined;
  return {
    inquiryId: String(inquiry._id),
    artistWhatsAppQueued,
    totalAmountMinor: inquiry.estimatedTotalMinor,
    ...(inquiry.serviceSelection ? {serviceSelection: inquiry.serviceSelection} : {}),
    ...(inquiry.estimatedMaxTotalMinor != null ? {estimatedMaxTotalMinor:inquiry.estimatedMaxTotalMinor} : {}),
    ...(inquiry.pricing
      ? {
          depositMinor: inquiry.pricing.depositMinor,
          balanceDueMinor: inquiry.pricing.balanceDueMinor,
        }
      : {}),
    ...(inquiry.pricing?.appliedOffer
      ? { appliedOffer: inquiry.pricing.appliedOffer }
      : {}),
    ...(draft ? { whatsAppDraftUrl: draft } : {}),
  };
}

export async function sendInquiry(input: BookingForm, rawKey?: string | null) {
  const key = rawKey == null ? undefined : digest(z.uuid().parse(rawKey));
  const fingerprint = key ? digest(JSON.stringify(input)) : undefined;
  const mode = inquiryDeliveryMode();
  const artistWhatsAppQueued = mode === "automatic";

  async function replay(session?: ClientSession) {
    const previous = await Inquiry.findOne({ submissionKey: key }).session(
      session ?? null,
    );
    if (!previous) return null;
    if (previous.submissionFingerprint !== fingerprint)
      throw new ApiError(
        409,
        "These inquiry details differ from the previous submission. Start a new inquiry.",
      );
    const inquiryId = String(previous._id);
    const notification = await Outbox.exists({
      key: inquiryWhatsAppJobKey(inquiryId),
    }).session(session ?? null);
    return inquiryReceipt(previous, Boolean(notification));
  }

  try {
    return await transaction(async (session) => {
      if (key) {
        const previous = await replay(session);
        if (previous) return previous;
      }
      await assertSlotAvailable(session, input.eventDate, input.slotLabel);
      const quote = await studioQuote(input.packageId, input, session);
      const [inquiry] = await Inquiry.create(
        [
          {
            ...input,
            packageId: quote.packageId,
            submittedPackageName: quote.packageName,
            serviceSelection: quote.serviceSelection,
            estimatedTotalMinor: quote.pricing.totalAmountMinor,
            estimatedMaxTotalMinor: quote.maxTotalMinor,
            pricing: quote.pricing,
            quoteTerms: quote.quoteTerms,
            deliveryMode: mode,
            ...(key
              ? { submissionKey: key, submissionFingerprint: fingerprint }
              : {}),
          },
        ],
        { session },
      );
      const inquiryId = String(inquiry._id);
      if (artistWhatsAppQueued) {
        await Outbox.create(
          [
            {
              key: inquiryWhatsAppJobKey(inquiryId),
              kind: "inquiry_whatsapp",
              inquiryId: inquiry._id,
              packageName: quote.packageName,
            },
          ],
          { session },
        );
      }
      return inquiryReceipt(inquiry, artistWhatsAppQueued);
    });
  } catch (error) {
    // A concurrent request may commit this key between the snapshot read and the insert.
    if (key && isDuplicate(error)) {
      const previous = await replay();
      if (previous) return previous;
    }
    throw error;
  }
}

export async function createHold(input: BookingForm, rawKey: string | null) {
  const booking = await reserve(input, rawKey, false);
  if (
    booking.status !== "pending_deposit" ||
    !booking.holdExpiresAt ||
    booking.holdExpiresAt.getTime() <= Date.now()
  ) {
    throw new ApiError(410, "This checkout has ended. Start a new checkout.");
  }
  const payment = await ensurePaymentOrder(
    booking._id,
    "deposit",
    booking.pricing.depositMinor,
  );
  return {
    orderId: payment.gatewayOrderId,
    amount: payment.amountMinor,
    totalAmountMinor: booking.pricing.totalAmountMinor,
    ...(booking.serviceSelection ? { serviceSelection:booking.serviceSelection } : {}),
    balanceDueMinor: booking.pricing.balanceDueMinor,
    ...(booking.pricing.appliedOffer
      ? { appliedOffer: booking.pricing.appliedOffer }
      : {}),
    keyId: paymentKeys().keyId,
    currency: payment.currency,
    bookingCode: booking.bookingCode,
    holdExpiresAt: booking.holdExpiresAt,
  };
}
export async function confirmComplimentary(
  input: BookingForm,
  rawKey: string | null,
) {
  const booking = await reserve(input, rawKey, true);
  if (booking.status !== "confirmed" && booking.status !== "completed")
    throw new ApiError(410, "This booking is no longer confirmed.");
  return {
    complimentary: true as const,
    ...(booking.serviceSelection ? { serviceSelection:booking.serviceSelection } : {}),
    bookingId: String(booking._id),
    bookingCode: booking.bookingCode,
    amount: 0,
    totalAmountMinor: 0,
    balanceDueMinor: 0,
    currency: "INR" as const,
    appliedOffer: booking.pricing.appliedOffer,
  };
}

async function reserve(
  input: BookingForm,
  rawKey: string | null,
  complimentary: boolean,
) {
  if (input.packageId.startsWith("menu:"))
    throw new ApiError(422, "Send an inquiry so the artist can confirm the service price and appointment time.");
  if (!complimentary) {
    paymentKeys();
    requiredEnv("RAZORPAY_WEBHOOK_SECRET");
  }
  if (requiredEnv("PORTAL_DELIVERY_SECRET").length < 32)
    throw new ApiError(503, "Checkout is not configured.");
  requiredEnv("APP_URL");
  const key = digest(z.uuid().parse(rawKey ?? randomUUID()));
  const fingerprint = digest(
    (complimentary ? "complimentary:" : "") + JSON.stringify(input),
  );
  await connectDB();
  const previous = async () => {
    const booking = await Booking.findOne({ checkoutKey: key });
    if (booking && booking.checkoutFingerprint !== fingerprint)
      throw new ApiError(
        409,
        "Checkout details changed. Start a new checkout.",
      );
    return booking;
  };
  const existing = await previous();
  if (existing) return existing;
  const bookingId = new Types.ObjectId();
  const expires = complimentary ? undefined : new Date(Date.now() + 15 * 60000);
  try {
    return await transaction(async (session) => {
      const { pricing, packageId, durationMins, quoteTerms, serviceSelection } =
        await studioQuote(input.packageId, input, session);
      const timingIssue = slotTimingIssue(
        input.slotLabel,
        input.readyByTime,
        durationMins,
      );
      if (timingIssue) throw new ApiError(422, timingIssue);
      const freeOffer =
        pricing.totalAmountMinor === 0 && !!pricing.appliedOffer;
      if (complimentary !== freeOffer)
        throw new ApiError(
          409,
          "The booking price changed. Refresh the quote and confirm the new price.",
        );
      if (!complimentary && pricing.depositMinor < 100)
        throw new ApiError(
          422,
          "This deposit is below ₹1. Send a free inquiry to arrange your booking.",
        );
      await claimSlot(session, {
        blockDate: input.eventDate,
        slotLabel: input.slotLabel,
        source: "booking",
        bookingId,
        expiresAt: expires,
      });
      const [inquiry] = await Inquiry.create(
        [
          {
            ...input,
            packageId,
            serviceSelection,
            submittedPackageName: serviceSelection.name,
            estimatedTotalMinor: pricing.totalAmountMinor,
            pricing,
            quoteTerms,
            status: complimentary ? "converted" : "new",
          },
        ],
        { session },
      );
      const bookingCode = await nextBookingCode(session, input.eventDate);
      const token = complimentary ? makePortalToken() : undefined;
      const [booking] = await Booking.create(
        [
          {
            _id: bookingId,
            inquiryId: inquiry._id,
            packageId,
            serviceSelection,
            bookingCode,
            pricing,
            client: input.client,
            slotLabel: input.slotLabel,
            eventDate: input.eventDate,
            readyByTime: input.readyByTime,
            venueAddress: input.venueAddress,
            holdExpiresAt: expires,
            status: complimentary ? "confirmed" : "pending_deposit",
            ...(token ? { portalTokenHash: hashPortalToken(token) } : {}),
            checkoutKey: key,
            checkoutFingerprint: fingerprint,
          },
        ],
        { session },
      );
      if (token) await queueConfirmation(booking._id, token, booking.client.email, session);
      return booking;
    });
  } catch (error) {
    if (
      isDuplicate(error) ||
      (error instanceof ApiError && error.status === 409)
    ) {
      const retry = await previous();
      if (retry) return retry;
    }
    throw error;
  }
}
export async function balanceOrder(token: string) {
  const booking = await getPortalBooking(token);
  if (!booking) throw new ApiError(404, "Booking link is invalid or expired.");
  const amount = booking.pricing.balanceDueMinor;
  if (amount < 1)
    throw new ApiError(409, "Your balance has already been paid.");
  if (amount < 100)
    throw new ApiError(
      422,
      "This balance is below ₹1. Contact the studio to arrange settlement.",
    );
  const keyId = paymentKeys().keyId;
  const payment = await ensurePaymentOrder(booking._id, "balance", amount);
  if (!["created", "failed"].includes(payment.status))
    throw new ApiError(409, "Balance payment is already being processed.");
  return {
    keyId,
    orderId: payment.gatewayOrderId,
    currency: payment.currency,
    amount: payment.amountMinor,
    bookingCode: booking.bookingCode,
  };
}
