import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, generateKeyPairSync, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { connectDB } from "../lib/db/connect";
import {
  Booking,
  AvailabilityBlock,
  CalendarSnapshot,
  Inquiry,
  Outbox,
  Payment,
  ServicePackage,
  SiteContent,
} from "../lib/db/models";
import { createHold, balanceOrder, sendInquiry } from "../lib/booking/checkout";
import {
  blockDate,
  cancelBooking,
  completeBooking,
  convertInquiry,
  rotatePortalToken,
  unblockDate,
} from "../lib/booking/admin";
import { getPortalBooking, unsealToken } from "../lib/booking/portal";
import { applyRazorpayEvent } from "../lib/booking/webhook";
import { drainOutbox } from "../lib/booking/outbox";
import { activeBlocks } from "../lib/booking/locks";
import { ApiError, limitPublic } from "../lib/booking/http";
import { calendarDay, type BookingForm } from "../lib/booking/validation";
import { syncGoogleCalendar } from "../lib/integrations/calendar";
import { POST as verifyCheckout } from "../app/api/payments/verify/route";
import { POST as hold } from "../app/api/bookings/hold/route";

function checkoutProof(orderId: string, paymentId: string, secret: string) {
  return {
    razorpay_order_id: orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: createHmac("sha256", secret)
      .update(orderId + "|" + paymentId)
      .digest("hex"),
  };
}

const check = (payload: unknown) =>
  verifyCheckout(
    new Request("https://studio.test/api/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  );
async function readStatus(proof: ReturnType<typeof checkoutProof>) {
  const response = await check(proof);
  assert.equal(response.status, 200);
  return response.json();
}

test("payment verification bounds and validates the callback body", async () => {
  const oversized = await check({ data: "a".repeat(2100) });
  assert.equal(oversized.status, 413);
  assert.match(oversized.headers.get("cache-control")!, /no-store/);
  assert.equal((await check({ razorpay_order_id: 42 })).status, 400);
});

test(
  "booking lifecycle on a MongoDB replica set",
  { skip: !process.env.TEST_MONGODB_URI },
  async (t) => {
    const dbName = "atelier_test_" + randomUUID().replaceAll("-", "");
    Object.assign(process.env, {
      MONGODB_URI: process.env.TEST_MONGODB_URI,
      MONGODB_DB: dbName,
      RAZORPAY_ENABLED: "true",
      RAZORPAY_KEY_ID: "test",
      RAZORPAY_KEY_SECRET: "test",
      RAZORPAY_WEBHOOK_SECRET: "test-webhook",
      APP_URL: "https://studio.test",
      PORTAL_DELIVERY_SECRET: randomUUID(),
      RESEND_FROM: "studio@example.test",
        EMAIL_PROVIDER: "resend", RESEND_API_KEY: "test",
    });
    await connectDB();
    t.after(async () => {
      if (mongoose.connection.name === dbName)
        await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    });
    await t.test("public quotas use the configured single client IP and a shared fallback", async (t) => {
      const header = "x-nf-client-connection-ip";
      const previous = process.env.TRUSTED_IP_HEADER;
      process.env.TRUSTED_IP_HEADER = header;
      t.after(() => {
        if (previous === undefined) delete process.env.TRUSTED_IP_HEADER;
        else process.env.TRUSTED_IP_HEADER = previous;
      });
      t.mock.method(Date, "now", () => 1800000000000);
      const hit = (ip?: string) => limitPublic(new Request("https://studio.test/", {
        headers: ip ? { [header]: ip } : {},
      }), "test-quota", 1);
      await hit("192.0.2.1");
      await assert.rejects(hit("192.0.2.1"), { status: 429 });
      await hit("192.0.2.2");
      await hit();
      await assert.rejects(hit("invalid"), { status: 429 });
    });
    let orders = 0,
      refunds = 0,
      emails = 0;
    let loseNextOrderResponse = false;
    const receipts = new Map<
      string,
      { id: string; amount: number; receipt: string; currency: string }
    >();
    let googleBusy: object[] = [];
    let interceptCalendarWrite:
      | ((
          url: string,
          method: string,
          body?: BodyInit | null,
        ) => Promise<Response>)
      | undefined;
    t.mock.method(
      globalThis,
      "fetch",
      async (input: URL | string | Request, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/orders")) {
          const body = JSON.parse(String(init?.body));
          const order = {
            id: "order_" + ++orders,
            amount: body.amount,
            receipt: body.receipt,
            currency: "INR",
          };
          receipts.set(body.receipt, order);
          if (loseNextOrderResponse) {
            loseNextOrderResponse = false;
            throw new Error("Lost provider response");
          }
          return Response.json(order);
        }
        if (url.includes("/orders?")) {
          const value = receipts.get(new URL(url).searchParams.get("receipt")!);
          return Response.json({ items: value ? [value] : [] });
        }
        if (url === "https://oauth2.googleapis.com/token")
          return Response.json({ access_token: "test", expires_in: 3600 });
        if (url.startsWith("https://www.googleapis.com/calendar/")) {
          if (interceptCalendarWrite && init?.method && init.method !== "GET")
            return interceptCalendarWrite(url, init.method, init.body);
          return Response.json({ items: googleBusy });
        }
        if (url.endsWith("/refund")) {
          refunds++;
          return Response.json({ id: "rfnd_test", status: "processed" });
        }
        if (url === "https://api.resend.com/emails") {
          emails++;
          return Response.json({ id: "email" });
        }
        throw new Error("Unexpected test HTTP request");
      },
    );
    const pkg = await ServicePackage.create({
      slug: "test",
      name: "Test bridal",
      category: "bridal",
      description: "Testing",
      basePriceMinor: 100000,
      depositPercent: 25,
      durationMins: 120,
      isActive: true,
    });
    await SiteContent.create({
      sectionKey: "pricing_rules",
      payload: {
        extraGuestMinor: 2000,
        travelPerKmMinor: 100,
        includedKm: 0,
        earlyBefore: "06:00",
        earlyFeeMinor: 1000,
      },
    });
    const form = (offset: number): BookingForm => ({
      packageId: String(pkg._id),
      client: {
        name: "Test Bride",
        email: "bride@example.test",
        phone: "+911234567890",
      },
      eventDate: calendarDay(new Date(Date.now() + offset * 86400000)),
      slotLabel: "morning",
      readyByTime: "08:00",
      venueAddress: "Test venue",
      extraGuestCount: 1,
      venueDistanceKm: 20,
      moodboards: [],
    });
    const event = (id: string, order: { orderId: string; amount: number }) => ({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id,
            order_id: order.orderId,
            amount: order.amount,
            currency: "INR",
            status: "captured",
          },
        },
      },
    });
    const conflict = (e: unknown) => e instanceof ApiError && e.status === 409;
    await t.test("a disabled gateway cannot hold a slot or create a payment for a valid package", async () => {
      process.env.RAZORPAY_ENABLED = "false";
      try {
        const response = await hold(new Request("https://studio.test/api/bookings/hold", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form(9)),
        }));
        assert.equal(response.status, 404);
        assert.equal(await Booking.countDocuments(), 0);
        assert.equal(await Payment.countDocuments(), 0);
        assert.equal(await AvailabilityBlock.countDocuments(), 0);
      } finally {
        process.env.RAZORPAY_ENABLED = "true";
      }
    });
    await t.test(
      "a full-day claim racing a half day permits exactly one, with no orphan booking",
      async () => {
        const input = form(10);
        const results = await Promise.allSettled([
          createHold(input, randomUUID()),
          blockDate(input.eventDate, "full_day"),
        ]);
        assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
        const failure = results.find((r) => r.status === "rejected");
        assert.ok(failure?.status === "rejected" && conflict(failure.reason));
        assert.equal(
          await AvailabilityBlock.countDocuments({
            blockDate: input.eventDate,
          }),
          1,
        );
        assert.equal(
          await Inquiry.countDocuments({ eventDate: input.eventDate }),
          await Booking.countDocuments({ eventDate: input.eventDate }),
        );
      },
    );
    await t.test(
      "server quote, retry, duplicate capture, portal rotation and balance payment",
      async () => {
        const input = form(11),
          key = randomUUID();
        const order = await createHold(input, key);
        assert.equal(order.amount, 26000);
        assert.equal(order.totalAmountMinor, 104000);
        assert.equal(order.balanceDueMinor, 78000);
        assert.equal((await createHold(input, key)).orderId, order.orderId);
        const captured = event("pay_deposit", order);
        await Promise.all([
          applyRazorpayEvent(captured),
          applyRazorpayEvent(captured),
        ]);
        const booking = await Booking.findOne({
          bookingCode: order.bookingCode,
        }).orFail();
        assert.equal(booking.status, "confirmed");
        assert.equal(
          await AvailabilityBlock.countDocuments({
            bookingId: booking._id,
            expiresAt: { $exists: false },
          }),
          1,
        );
        assert.equal(
          await Outbox.countDocuments({ bookingId: booking._id }),
          2,
        );
        assert.equal(
          await Inquiry.countDocuments({
            _id: booking.inquiryId,
            status: "converted",
          }),
          1,
        );
        const delivery = await Outbox.findOne({
          bookingId: booking._id,
          kind: "confirmation",
        }).orFail();
        const oldToken = unsealToken(delivery.sealedToken!);
        assert.ok(await getPortalBooking(oldToken));
        const fresh = await rotatePortalToken(String(booking._id));
        assert.equal(await getPortalBooking(oldToken), null);
        const count = orders;
        const attempts = await Promise.allSettled([
          balanceOrder(fresh),
          balanceOrder(fresh),
        ]);
        const succeeded = attempts.find((item) => item.status === "fulfilled");
        assert.ok(succeeded?.status === "fulfilled");
        const balance = succeeded.value;
        assert.equal(orders, count + 1);
        assert.equal(balance.amount, 78000);
        assert.equal((await balanceOrder(fresh)).orderId, balance.orderId);
        await applyRazorpayEvent(event("pay_balance", balance));
        await applyRazorpayEvent(event("pay_balance", balance));
        assert.equal(
          (await getPortalBooking(fresh))?.pricing.balanceDueMinor,
          0,
        );
        await assert.rejects(balanceOrder(fresh), conflict);
      },
    );
    await t.test(
      "a paid expired hold refunds exactly once and leaves the replacement reservation intact",
      async () => {
        const input = form(12),
          order = await createHold(input, randomUUID());
        const old = await Booking.findOne({
            bookingCode: order.bookingCode,
          }).orFail(),
          past = new Date(Date.now() - 1000);
        await Booking.updateOne(
          { _id: old._id },
          { $set: { holdExpiresAt: past } },
        );
        await AvailabilityBlock.updateOne(
          { bookingId: old._id },
          { $set: { expiresAt: past } },
        );
        assert.equal(
          await AvailabilityBlock.countDocuments({
            blockDate: input.eventDate,
            ...activeBlocks(new Date()),
          }),
          0,
        );
        const replacement = await blockDate(input.eventDate, "full_day");
        const late = event("pay_late", order);
        await applyRazorpayEvent(late);
        await applyRazorpayEvent(late);
        assert.equal(
          await Outbox.countDocuments({ bookingId: old._id, kind: "refund" }),
          1,
        );
        assert.ok(
          await AvailabilityBlock.exists({
            _id: replacement._id,
            expiresAt: { $exists: false },
          }),
        );
        assert.equal((await Booking.findById(old._id))?.status, "cancelled");
        process.env.RAZORPAY_ENABLED = "false";
        try {
          await drainOutbox();
          assert.equal(refunds, 0);
          const job = await Outbox.findOne({ bookingId: old._id, kind: "refund" }).orFail();
          assert.equal(job.attempts, 0);
          assert.equal(job.completedAt, undefined);
        } finally {
          process.env.RAZORPAY_ENABLED = "true";
        }
        await drainOutbox();
        await drainOutbox();
        assert.equal(refunds, 1);
        assert.equal(emails, 1);
        assert.equal(
          (await Payment.findOne({ gatewayPaymentId: "pay_late" }))?.status,
          "refunded",
        );
      },
    );
    await t.test(
      "manual conversion retains the full unpaid balance",
      async () => {
        const input = form(13);
        const inquiry = await Inquiry.create({
          ...input,
          estimatedTotalMinor: 1,
        });
        const result = await convertInquiry(String(inquiry._id));
        const booking = await getPortalBooking(result.token);
        assert.equal(booking?.pricing.balanceDueMinor, 104000);
        assert.equal(booking?.pricing.depositMinor, 0);
        await assert.rejects(convertInquiry(String(inquiry._id)), conflict);
      },
    );
    await t.test(
      "lost Razorpay response resumes by receipt without minting a second order",
      async () => {
        const input = form(14),
          key = randomUUID(),
          count = orders;
        loseNextOrderResponse = true;
        await assert.rejects(createHold(input, key));
        const recovered = await createHold(input, key);
        assert.equal(orders, count + 1);
        assert.equal(recovered.amount, 26000);
        assert.equal(
          await Booking.countDocuments({ eventDate: input.eventDate }),
          1,
        );
        assert.equal(
          await Payment.countDocuments({ gatewayOrderId: recovered.orderId }),
          1,
        );
      },
    );
    await t.test(
      "Google busy slots survive removal of an overlapping manual block and clear after external deletion",
      async () => {
        const key = generateKeyPairSync("rsa", {
          modulusLength: 2048,
        }).privateKey.export({ type: "pkcs8", format: "pem" });
        Object.assign(process.env, {
          GOOGLE_PRIVATE_KEY: key,
          GOOGLE_SERVICE_ACCOUNT_EMAIL: "local@example.test",
          GOOGLE_CALENDAR_ID: "local",
        });
        const input = form(15);
        const local = await blockDate(input.eventDate, "morning");
        googleBusy = [
          {
            id: "external",
            start: { date: input.eventDate },
            end: { date: form(16).eventDate },
          },
        ];
        const result = await syncGoogleCalendar();
        assert.deepEqual(result, { busySlots: 2, conflicts: 1 });
        await unblockDate(String(local._id));
        await assert.rejects(createHold(input, randomUUID()), conflict);
        await assert.rejects(sendInquiry(input), conflict);
        googleBusy = [];
        await syncGoogleCalendar();
        assert.equal((await createHold(input, randomUUID())).amount, 26000);
      },
    );
    await t.test(
      "inquiries reject booked shifts and preserve existing receipts when availability changes",
      async () => {
        const input = {
          ...form(17),
          slotLabel: "full_day" as const,
          readyByTime: "00:30",
        };
        const key = randomUUID();
        const result = await sendInquiry(input, key);
        const reserved = await blockDate(input.eventDate, "full_day");
        const jobs = await Outbox.countDocuments();
        for (const slotLabel of ["morning", "evening", "full_day"] as const) {
          await assert.rejects(sendInquiry({ ...input, slotLabel }), conflict);
        }
        assert.equal((await sendInquiry(input, key)).inquiryId, result.inquiryId);
        assert.equal(await Inquiry.countDocuments({ eventDate: input.eventDate }), 1);
        assert.equal(await Outbox.countDocuments(), jobs);
        const timing = (e: unknown) =>
          e instanceof ApiError && e.status === 422;
        await assert.rejects(createHold(input, randomUUID()), timing);
        await assert.rejects(convertInquiry(result.inquiryId), timing);
        await Inquiry.updateOne(
          { _id: result.inquiryId },
          { $set: { readyByTime: "09:30", slotLabel: "morning" } },
        );
        await assert.rejects(convertInquiry(result.inquiryId), conflict);
        await unblockDate(String(reserved._id));
        assert.ok((await convertInquiry(result.inquiryId)).token);
        await assert.rejects(sendInquiry({ ...input, slotLabel: "morning" }), conflict);
        await assert.rejects(sendInquiry(input), conflict);
        assert.ok((await sendInquiry({ ...input, slotLabel: "evening" })).inquiryId);
      },
    );
    await t.test("inquiry availability reflects evening blocks and ignores expired holds before TTL cleanup", async () => {
      const input = form(28);
      const blocked = await blockDate(input.eventDate, "evening");
      await assert.rejects(sendInquiry({ ...input, slotLabel: "evening" }), conflict);
      await assert.rejects(sendInquiry({ ...input, slotLabel: "full_day" }), conflict);
      assert.ok((await sendInquiry({ ...input, slotLabel: "morning" })).inquiryId);
      await AvailabilityBlock.updateOne({ _id: blocked._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      assert.ok((await sendInquiry({ ...input, slotLabel: "full_day" })).inquiryId);
    });
    await t.test(
      "a newly imported external conflict during checkout releases the hold and queues a refund",
      async () => {
        const input = form(18),
          order = await createHold(input, randomUUID());
        await CalendarSnapshot.updateOne(
          { _id: "studio" },
          {
            $set: {
              busyKeys: [input.eventDate + "/morning"],
              syncedAt: new Date(),
            },
          },
          { upsert: true },
        );
        await applyRazorpayEvent(event("pay_external", order));
        const booking = await Booking.findOne({
          bookingCode: order.bookingCode,
        }).orFail();
        assert.equal(booking.status, "cancelled");
        assert.equal(
          await AvailabilityBlock.countDocuments({ bookingId: booking._id }),
          0,
        );
        assert.equal(
          await Outbox.countDocuments({
            bookingId: booking._id,
            kind: "refund",
          }),
          1,
        );
      },
    );
    await t.test(
      "cancelling releases only the booking's own slot, revokes access and refunds later captures",
      async () => {
        const pending = await createHold(form(19), randomUUID());
        const hold = await Booking.findOne({
          bookingCode: pending.bookingCode,
        }).orFail();
        await cancelBooking(String(hold._id));
        const replacement = await blockDate(hold.eventDate, "full_day");
        await applyRazorpayEvent(event("pay_cancelledDeposit", pending));
        assert.ok(await AvailabilityBlock.exists({ _id: replacement._id }));
        assert.equal(
          await Outbox.countDocuments({ bookingId: hold._id, kind: "refund" }),
          1,
        );
        const deposit = await createHold(form(20), randomUUID());
        await applyRazorpayEvent(event("pay_beforeCancellation", deposit));
        const paid = await Booking.findOne({
          bookingCode: deposit.bookingCode,
        }).orFail();
        const confirmation = await Outbox.findOne({
          bookingId: paid._id,
          kind: "confirmation",
        }).orFail();
        const token = unsealToken(confirmation.sealedToken!);
        const balance = await balanceOrder(token);
        await Promise.all([
          cancelBooking(String(paid._id)),
          cancelBooking(String(paid._id)),
        ]);
        assert.equal(await getPortalBooking(token), null);
        assert.equal(
          await AvailabilityBlock.countDocuments({ bookingId: paid._id }),
          0,
        );
        assert.equal(
          await Payment.countDocuments({
            bookingId: paid._id,
            paymentType: "deposit",
            status: "captured",
          }),
          1,
        );
        assert.equal(
          await Outbox.countDocuments({ bookingId: paid._id, kind: "refund" }),
          0,
        );
        assert.equal(
          await Outbox.countDocuments({
            bookingId: paid._id,
            kind: "calendar_remove",
          }),
          1,
        );
        await applyRazorpayEvent(event("pay_cancelledBalance", balance));
        await applyRazorpayEvent(event("pay_cancelledBalance", balance));
        assert.equal(
          await Outbox.countDocuments({ bookingId: paid._id, kind: "refund" }),
          1,
        );
        await assert.rejects(completeBooking(String(paid._id)), conflict);
      },
    );
    await t.test(
      "only past confirmed appointments can be completed, and the remaining balance stays collectible",
      async () => {
        const lead = await sendInquiry(form(21));
        const appointment = await convertInquiry(lead.inquiryId);
        await assert.rejects(completeBooking(appointment.bookingId), conflict);
        await Booking.updateOne(
          { _id: appointment.bookingId },
          { $set: { eventDate: form(-1).eventDate } },
        );
        await AvailabilityBlock.updateOne(
          { bookingId: appointment.bookingId },
          { $set: { blockDate: form(-1).eventDate } },
        );
        await completeBooking(appointment.bookingId);
        await completeBooking(appointment.bookingId);
        assert.equal(
          (await getPortalBooking(appointment.token))?.status,
          "completed",
        );
        assert.ok(
          await AvailabilityBlock.exists({ bookingId: appointment.bookingId }),
        );
        await assert.rejects(cancelBooking(appointment.bookingId), conflict);
        const balance = await balanceOrder(appointment.token);
        await applyRazorpayEvent(event("pay_completedBalance", balance));
        assert.equal(
          (await getPortalBooking(appointment.token))?.pricing.balanceDueMinor,
          0,
        );
      },
    );
    await t.test(
      "a simultaneous admin cancellation and verified capture leave one final payment disposition",
      async () => {
        const order = await createHold(form(24), randomUUID());
        const booking = await Booking.findOne({
          bookingCode: order.bookingCode,
        }).orFail();
        await Promise.all([
          cancelBooking(String(booking._id)),
          applyRazorpayEvent(event("pay_cancelRace", order)),
        ]);
        const settled = await Booking.findById(booking._id).orFail();
        assert.equal(settled.status, "cancelled");
        assert.equal(settled.portalTokenHash, undefined);
        assert.equal(
          await AvailabilityBlock.countDocuments({ bookingId: booking._id }),
          0,
        );
        assert.equal(
          await Payment.countDocuments({
            bookingId: booking._id,
            status: "captured",
          }),
          1,
        );
        const refund = await Outbox.countDocuments({
          bookingId: booking._id,
          kind: "refund",
        });
        const exportRemoval = await Outbox.countDocuments({
          bookingId: booking._id,
          kind: "calendar_remove",
        });
        // Capture first means an existing payment is retained; cancellation first queues the late-payment refund.
        assert.equal(refund + exportRemoval, 1);
      },
    );
    await t.test(
      "Google removal waits for an in-flight insertion and sync repairs any later external reappearance",
      async () => {
        await Outbox.updateMany(
          { completedAt: { $exists: false } },
          { $set: { availableAt: new Date(Date.now() + 300000) } },
        );
        const lead = await sendInquiry(form(22)),
          booking = await convertInquiry(lead.inquiryId);
        const began = Promise.withResolvers<void>(),
          finish = Promise.withResolvers<void>();
        const id = "b" + booking.bookingId;
        const jobFilter = { bookingId: booking.bookingId, kind: "calendar" } as const;
        assert.deepEqual(await drainOutbox(1, undefined, Date.now() - 1), {
          delivered: 0, deferred: 0,
        });
        assert.equal((await Outbox.findOne(jobFilter))?.attempts, 0);
        interceptCalendarWrite = async () => new Response(null, { status: 403 });
        assert.equal((await drainOutbox(1)).deferred, 1);
        assert.match((await Outbox.findOne(jobFilter))?.lastError || "", /Calendar write denied/);
        await Outbox.updateOne(jobFilter, { $set: { availableAt: new Date() } });
        let exported = false,
          deletes = 0;
        interceptCalendarWrite = async (url, method, body) => {
          if (method === "POST") {
            assert.equal(JSON.parse(String(body)).id, id);
            began.resolve();
            await finish.promise;
            exported = true;
            return Response.json({ id });
          }
          assert.equal(method, "DELETE");
          assert.ok(url.endsWith("/" + id));
          deletes++;
          const status = exported ? 204 : 404;
          exported = false;
          return new Response(null, { status });
        };
        const exporting = drainOutbox(1);
        await began.promise;
        try {
          await cancelBooking(booking.bookingId);
          assert.equal((await drainOutbox(1)).deferred, 1);
          assert.equal(deletes, 0);
        } finally {
          finish.resolve();
        }
        await exporting;
        assert.equal(exported, true);
        await Outbox.updateOne(
          { bookingId: booking.bookingId, kind: "calendar_remove" },
          { $set: { availableAt: new Date() } },
        );
        await drainOutbox(1);
        assert.equal(exported, false);
        assert.equal(deletes, 1);
        exported = true;
        googleBusy = [
          {
            id,
            extendedProperties: {
              private: { atelierBooking: booking.bookingId },
            },
            start: { date: form(22).eventDate },
            end: { date: form(23).eventDate },
          },
        ];
        await syncGoogleCalendar();
        await drainOutbox(1);
        assert.equal(exported, false);
        assert.equal(deletes, 2);
        interceptCalendarWrite = undefined;
      },
    );
    await t.test(
      "checkout proof reports only its payment attempt and cannot confirm a booking",
      async () => {
        const order = await createHold(form(30), randomUUID());
        const proof = checkoutProof(order.orderId, "pay_checkout", "test");
        const rejected = await check({
          ...proof,
          razorpay_signature: "0".repeat(64),
        });
        const unknown = await check(
          checkoutProof("order_missing", "pay_checkout", "test"),
        );
        assert.equal(rejected.status, 401);
        assert.equal(unknown.status, 401);
        assert.equal(
          (
            await check(
              checkoutProof(order.orderId, "pay_checkout", "test-webhook"),
            )
          ).status,
          401,
        );
        assert.deepEqual(await unknown.json(), await rejected.json());

        const snapshot = {
          paymentType: "deposit",
          amountMinor: 26000,
          currency: "INR",
          bookingCode: order.bookingCode,
        };
        const initial = await check(proof);
        assert.equal(initial.status, 200);
        assert.match(initial.headers.get("cache-control")!, /no-store/);
        assert.deepEqual(await initial.json(), {
          ...snapshot,
          status: "awaiting_capture",
        });
        // Historic failed orders have no failure-attempt identity.
        await Payment.updateOne(
          { gatewayOrderId: order.orderId },
          { $set: { status: "failed" } },
        );
        assert.deepEqual(await readStatus(proof), {
          ...snapshot,
          status: "awaiting_capture",
        });
        const failedId = "pay_previous";
        const failed = event(failedId, order);
        failed.event = "payment.failed";
        failed.payload.payment.entity.status = "failed";
        await applyRazorpayEvent(failed);
        const previous = checkoutProof(order.orderId, failedId, "test");
        assert.deepEqual(await readStatus(previous), {
          ...snapshot,
          status: "failed",
        });
        assert.deepEqual(await readStatus(proof), {
          ...snapshot,
          status: "awaiting_capture",
        });
        assert.equal(
          (await Booking.findOne({ bookingCode: order.bookingCode }))?.status,
          "pending_deposit",
        );
        await applyRazorpayEvent(event(proof.razorpay_payment_id, order));
        assert.deepEqual(await readStatus(proof), {
          ...snapshot,
          status: "captured",
        });
        assert.deepEqual(await readStatus(previous), {
          ...snapshot,
          status: "failed",
        });

        const delayedId = "pay_delayedFailure";
        failed.payload.payment.entity.id = delayedId;
        await applyRazorpayEvent(failed);
        assert.equal(
          (await readStatus(checkoutProof(order.orderId, delayedId, "test")))
            .status,
          "failed",
        );
        assert.equal((await readStatus(proof)).status, "captured");

        const booking = await Booking.findOne({
          bookingCode: order.bookingCode,
        }).orFail();
        const mail = await Outbox.findOne({
          bookingId: booking._id,
          kind: "confirmation",
        }).orFail();
        const balance = await balanceOrder(unsealToken(mail.sealedToken!));
        const balanceProof = checkoutProof(
          balance.orderId,
          "pay_verifiedBalance",
          "test",
        );
        assert.equal(
          (await readStatus(balanceProof)).status,
          "awaiting_capture",
        );
        await applyRazorpayEvent(
          event(balanceProof.razorpay_payment_id, balance),
        );
        assert.deepEqual(await readStatus(balanceProof), {
          paymentType: "balance",
          amountMinor: 78000,
          currency: "INR",
          bookingCode: order.bookingCode,
          status: "captured",
        });
      },
    );
    await t.test(
      "checkout proof distinguishes a queued refund from a processed refund",
      async () => {
        const order = await createHold(form(31), randomUUID());
        const booking = await Booking.findOne({
          bookingCode: order.bookingCode,
        }).orFail();
        await cancelBooking(String(booking._id));
        const proof = checkoutProof(order.orderId, "pay_refundStatus", "test");
        await applyRazorpayEvent(event(proof.razorpay_payment_id, order));
        assert.equal((await readStatus(proof)).status, "refund_pending");
        await drainOutbox(32);
        assert.equal((await readStatus(proof)).status, "refunded");
      },
    );
  },
);
