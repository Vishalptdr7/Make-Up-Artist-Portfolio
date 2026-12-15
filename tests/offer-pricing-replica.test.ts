import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import mongoose from "mongoose";
import { getActiveBookingOffer } from "../lib/catalog/offers";
import { connectDB } from "../lib/db/connect";
import {
  AvailabilityBlock,
  Booking,
  Inquiry,
  Outbox,
  Payment,
  SeasonalOffer,
  ServicePackage,
  SiteContent,
} from "../lib/db/models";
import { convertInquiry } from "../lib/booking/admin";
import {
  balanceOrder,
  confirmComplimentary,
  createHold,
  sendInquiry,
} from "../lib/booking/checkout";
import { getPortalBooking, unsealToken } from "../lib/booking/portal";
import { applyRazorpayEvent } from "../lib/booking/webhook";
import { bookingForm, calendarDay } from "../lib/booking/validation";
import { calculateQuote } from "../lib/pricing/calculate";
import { POST as checkout } from "../app/api/bookings/hold/route";

const pkg = { basePriceMinor: 10003, depositPercent: 25, durationMins: 90 };
const rules = {
  extraGuestMinor: 1000,
  includedKm: 5,
  travelPerKmMinor: 100,
  earlyBefore: "06:00",
  earlyFeeMinor: 400,
};
const inputs = {
  extraGuestCount: 2,
  venueDistanceKm: 7.5,
  readyByTime: "07:00",
};
const offer = {
  id: "example",
  name: "Studio season",
  discountPercent: 20,
  startDate: "2030-01-01",
  endDate: "2030-01-31",
};

test("the offer discounts the full subtotal and rounds savings and deposit to paise", () => {
  const price = calculateQuote(pkg, rules, inputs, offer);
  assert.equal(price.appliedOffer?.discountMinor, 2531);
  assert.equal(price.totalAmountMinor, 10122);
  assert.equal(price.depositMinor, 2531);
  assert.equal(price.balanceDueMinor, 7591);
  assert.equal(calculateQuote(pkg, rules, inputs).totalAmountMinor, 12653);
  assert.equal(
    calculateQuote(pkg, rules, inputs, { ...offer, discountPercent: 100 })
      .depositMinor,
    0,
  );
});

test(
  "seasonal pricing is authoritative through booking, replay and later conversion",
  { skip: !process.env.TEST_MONGODB_URI },
  async (t) => {
    const dbName = "atelier_offer_qa_" + randomUUID().replaceAll("-", "");
    Object.assign(process.env, {
      STUDIO_MODE: "development",
      STUDIO_TIMEZONE: "Asia/Kolkata",
      MONGODB_URI: process.env.TEST_MONGODB_URI,
      MONGODB_DB: dbName,
      RAZORPAY_ENABLED: "true",
      RAZORPAY_KEY_ID: "rzp_test_fixture",
      RAZORPAY_KEY_SECRET: "fixture",
      RAZORPAY_WEBHOOK_SECRET: "fixture",
      APP_URL: "https://studio.example.test",
      PORTAL_DELIVERY_SECRET: randomUUID(),
    });
    const providerAmounts: number[] = [];
    t.mock.method(
      globalThis,
      "fetch",
      async (url: string, init: RequestInit) => {
        assert.equal(url, "https://api.razorpay.com/v1/orders");
        assert.equal(init.method, "POST");
        const { amount, currency } = JSON.parse(String(init.body));
        providerAmounts.push(amount);
        return Response.json({
          id: "order_fixture" + providerAmounts.length,
          amount,
          currency,
        });
      },
    );
    try {
      await connectDB();
      await SeasonalOffer.init();
      const service = await ServicePackage.create({
        ...pkg,
        name: "Trial",
        slug: "trial",
        category: "trial",
        description: "Trial",
        inclusions: ["Makeup"],
        isActive: true,
      });
      await SiteContent.create({ sectionKey: "pricing_rules", payload: rules });
      const today = calendarDay(new Date());
      const eventDate = (days: number) =>
        calendarDay(new Date(Date.now() + days * 86400000));
      const form = (days: number) =>
        bookingForm.parse({
          ...inputs,
          packageId: String(service._id),
          client: {
            name: "Studio guest",
            email: "bride@example.test",
            phone: "+910000000000",
          },
          eventDate: eventDate(days),
          slotLabel: "morning",
          venueAddress: "Studio",
          appliedOffer: { discountPercent: 100 },
          totalAmountMinor: 0,
        });
      const [best] = await SeasonalOffer.create([
        {
          name: "Studio season",
          discountPercent: 20,
          startDate: today,
          endDate: today,
          isActive: true,
        },
        {
          name: "Second offer",
          discountPercent: 5,
          startDate: today,
          endDate: eventDate(1),
          isActive: true,
        },
      ]);
      await t.test(
        "the offer window uses both inclusive studio-local day boundaries",
        async () => {
          await SeasonalOffer.create({
            name: "Midnight test",
            discountPercent: 25,
            startDate: "2033-06-02",
            endDate: "2033-06-02",
            isActive: true,
          });
          assert.equal(
            await getActiveBookingOffer(new Date("2033-06-01T18:29:59.999Z")),
            null,
          );
          assert.equal(
            (await getActiveBookingOffer(new Date("2033-06-01T18:30:00Z")))
              ?.discountPercent,
            25,
          );
          assert.equal(
            (await getActiveBookingOffer(new Date("2033-06-02T18:29:59.999Z")))
              ?.discountPercent,
            25,
          );
          assert.equal(
            await getActiveBookingOffer(new Date("2033-06-02T18:30:00Z")),
            null,
          );
        },
      );
      await t.test(
        "an existing inquiry and checkout keep the agreed price after the campaign and package change",
        async () => {
          const leadKey = randomUUID(),
            holdKey = randomUUID();
          const lead = await sendInquiry(form(30), leadKey);
          const order = await createHold(form(31), holdKey);
          assert.equal(order.appliedOffer?.name, "Studio season");
          assert.equal(order.appliedOffer?.id, String(best._id));
          assert.equal(order.amount, 2531);
          assert.equal(order.totalAmountMinor, 10122);
          assert.equal(lead.totalAmountMinor, order.totalAmountMinor);
          assert.equal(lead.appliedOffer?.discountMinor, 2531);
          await SeasonalOffer.updateMany({}, { $set: { isActive: false } });
          await ServicePackage.updateOne(
            { _id: service._id },
            { $set: { basePriceMinor: 90000 } },
          );
          assert.equal(
            (await createHold(form(31), holdKey)).orderId,
            order.orderId,
          );
          const replayed = await sendInquiry(form(30), leadKey);
          assert.equal(replayed.totalAmountMinor, 10122);
          assert.equal(replayed.appliedOffer?.name, "Studio season");
          const converted = await convertInquiry(lead.inquiryId);
          const result = await Booking.findById(converted.bookingId).orFail();
          assert.equal(result.pricing.totalAmountMinor, 10122);
          assert.equal(result.pricing.appliedOffer?.discountMinor, 2531);
          assert.equal(result.pricing.balanceDueMinor, 10122);
          assert.equal((await balanceOrder(converted.token)).amount, 10122);
          const fresh = await sendInquiry(form(32), randomUUID());
          assert.equal(fresh.appliedOffer, undefined);
          assert.equal(fresh.totalAmountMinor, 92650);
          assert.deepEqual(providerAmounts, [2531, 10122]);
        },
      );
      await t.test(
        "complimentary confirmations require explicit intent, lock the slot once, and queue portal delivery without a payment",
        async () => {
          await SeasonalOffer.updateOne(
            { _id: best._id },
            { $set: { isActive: true, discountPercent: 100 } },
          );
          const request = form(33),
            key = randomUUID();
          await assert.rejects(createHold(request, key), { status: 409 });
          assert.equal(
            await AvailabilityBlock.countDocuments({
              blockDate: request.eventDate,
            }),
            0,
          );
          const [one, two] = await Promise.all([
            confirmComplimentary(request, key),
            confirmComplimentary(request, key),
          ]);
          assert.equal(one.bookingCode, two.bookingCode);
          assert.equal(one.totalAmountMinor, 0);
          const response = await checkout(
            new Request("https://studio.example.test/api/bookings/hold", {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "idempotency-key": key,
                "x-booking-intent": "complimentary",
              },
              body: JSON.stringify(request),
            }),
          );
          assert.equal(response.status, 201);
          const receipt = await response.json();
          assert.equal(receipt.complimentary, true);
          assert.equal(receipt.bookingCode, one.bookingCode);
          assert.equal(receipt.orderId, undefined);
          assert.equal(receipt.bookingId, undefined);
          assert.equal(receipt.portalToken, undefined);
          const booking = await Booking.findOne({
            bookingCode: one.bookingCode,
          }).orFail();
          assert.equal(booking.status, "confirmed");
          assert.equal(
            (
              await AvailabilityBlock.findOne({
                bookingId: booking._id,
              }).orFail()
            ).expiresAt,
            undefined,
          );
          assert.equal(
            await Payment.countDocuments({ bookingId: booking._id }),
            0,
          );
          assert.equal(
            (await Inquiry.findById(booking.inquiryId).orFail()).status,
            "converted",
          );
          const jobs = await Outbox.find({ bookingId: booking._id });
          assert.deepEqual(jobs.map((j) => j.kind).sort(), [
            "calendar",
            "confirmation",
          ]);
          const token = unsealToken(
            jobs.find((j) => j.kind === "confirmation")!.sealedToken!,
          );
          assert.equal(
            (await getPortalBooking(token))?.bookingCode,
            one.bookingCode,
          );
          await assert.rejects(confirmComplimentary(request, randomUUID()), {
            status: 409,
          });
          await SeasonalOffer.updateOne(
            { _id: best._id },
            { $set: { isActive: false } },
          );
          assert.equal(
            (await confirmComplimentary(request, key)).bookingCode,
            one.bookingCode,
          );
          await assert.rejects(confirmComplimentary(form(34), randomUUID()), {
            status: 409,
          });
          assert.deepEqual(providerAmounts, [2531, 10122]);
        },
      );
      await t.test(
        "a positive deposit below the processor minimum leaves the slot open for an inquiry",
        async () => {
          await ServicePackage.updateOne(
            { _id: service._id },
            { $set: { basePriceMinor: 200 } },
          );
          const request = {
            ...form(35),
            venueDistanceKm: 0,
            extraGuestCount: 0,
            readyByTime: "10:00",
          };
          await assert.rejects(createHold(request, randomUUID()), {
            status: 422,
          });
          assert.equal(
            await Booking.countDocuments({ eventDate: request.eventDate }),
            0,
          );
          assert.equal(
            await AvailabilityBlock.countDocuments({
              blockDate: request.eventDate,
            }),
            0,
          );
          assert.equal((await sendInquiry(request)).totalAmountMinor, 200);
        },
      );
      await t.test(
        "a payable deposit and a small remaining balance do not produce an invalid second order",
        async () => {
          await ServicePackage.updateOne(
            { _id: service._id },
            { $set: { basePriceMinor: 200, depositPercent: 75 } },
          );
          const order = await createHold(
            {
              ...form(36),
              venueDistanceKm: 0,
              extraGuestCount: 0,
              readyByTime: "10:00",
            },
            randomUUID(),
          );
          assert.equal(order.amount, 150);
          assert.equal(order.balanceDueMinor, 50);
          await applyRazorpayEvent({
            event: "payment.captured",
            payload: {
              payment: {
                entity: {
                  id: "pay_smallbalance",
                  order_id: order.orderId,
                  amount: 150,
                  currency: "INR",
                  status: "captured",
                },
              },
            },
          });
          const booking = await Booking.findOne({
            bookingCode: order.bookingCode,
          }).orFail();
          const mail = await Outbox.findOne({
            bookingId: booking._id,
            kind: "confirmation",
          }).orFail();
          await assert.rejects(balanceOrder(unsealToken(mail.sealedToken!)), {
            status: 422,
          });
          assert.equal(
            await Payment.countDocuments({ bookingId: booking._id }),
            1,
          );
          assert.deepEqual(providerAmounts, [2531, 10122, 150]);
        },
      );
    } finally {
      if (mongoose.connection.name === dbName)
        await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
