import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { closeAuthClient, getAuth, makeAuth } from "../lib/auth";
import { adminSession } from "../lib/admin/http";
import { GET as readConfirmation } from "../app/api/admin/bookings/[id]/whatsapp/route";
import { POST as authHttp } from "../app/api/auth/[...all]/route";
import { connectDB } from "../lib/db/connect";
import {
  ServicePackage,
  SiteContent,
  Inquiry,
  Booking,
  AvailabilityBlock,
  CalendarSnapshot,
  PortfolioItem,
  Testimonial,
  Outbox,
  Payment,
  Sequence,
} from "../lib/db/models";
import { list, mutate } from "../lib/admin/data";
import { getPortalBooking } from "../lib/booking/portal";
import {
  GET as listing,
  POST as update,
} from "../app/api/admin/workspace/[section]/route";

test(
  "admin login, protected pipeline, conversion and portal link rotation on a replica set",
  { skip: !process.env.TEST_MONGODB_URI },
  async () => {
    const dbName = "atelier_admin_qa_" + randomBytes(8).toString("hex");
    const email = "artist@example.test",
      password = randomBytes(24).toString("base64url");
    const baseURL = "http://localhost:3093";
    Object.assign(process.env, {
      MONGODB_URI: process.env.TEST_MONGODB_URI,
      MONGODB_DB: dbName,
      BETTER_AUTH_URL: baseURL,
      BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
      ADMIN_EMAIL: email,
    });
    try {
      await connectDB();
      await Promise.all(
        [
          ServicePackage,
          SiteContent,
          Inquiry,
          Booking,
          AvailabilityBlock,
          PortfolioItem,
          Testimonial,
          Outbox,
          Payment,
          Sequence,
        ].map((model) => model.init()),
      );
      const auth = getAuth();
      const post = (path: string, body: unknown) =>
        new Request(baseURL + "/api/auth/" + path, {
          method: "POST",
          headers: { "Content-Type": "application/json", origin: baseURL },
          body: JSON.stringify(body),
        });
      const signup = await auth.handler(
        post("sign-up/email", {
          name: "Unknown",
          email: "nobody@example.test",
          password,
        }),
      );
      assert.ok(signup.status >= 400);
      for (const endpoint of [
        "sign-up/email",
        "change-email",
        "update-user",
        "get-session",
      ]) {
        assert.equal((await authHttp(post(endpoint, {}))).status, 404);
      }
      const formerOwner = "previous@example.test";
      process.env.ADMIN_EMAIL = formerOwner;
      await makeAuth(true).api.signUpEmail({
        body: { name: "Previous artist", email: formerOwner, password },
      });
      const previousLogin = await authHttp(
        post("sign-in/email", { email: formerOwner, password }),
      );
      assert.equal(previousLogin.status, 200);
      process.env.ADMIN_EMAIL = email;
      const previousCookie = previousLogin.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; ");
      assert.equal(
        await adminSession(new Headers({ cookie: previousCookie })),
        null,
      );
      const refusedLogin = await authHttp(
        post("sign-in/email", { email: formerOwner, password }),
      );
      assert.equal(refusedLogin.status, 401);
      assert.equal(refusedLogin.headers.getSetCookie().length, 0);
      assert.equal(
        (
          await listing(
            new Request(baseURL + "/api/admin/workspace/inquiries"),
            { params: Promise.resolve({ section: "inquiries" }) },
          )
        ).status,
        401,
      );
      await makeAuth(true).api.signUpEmail({
        body: { name: "Test artist", email, password },
      });
      const signin = await authHttp(post("sign-in/email", { email, password }));
      assert.equal(signin.status, 200);
      const cookie = signin.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; ");
      assert.equal(
        (await adminSession(new Headers({ cookie })))?.user.email,
        email,
      );
      const protectedList = await listing(
        new Request(baseURL + "/api/admin/workspace/inquiries", {
          headers: { cookie },
        }),
        { params: Promise.resolve({ section: "inquiries" }) },
      );
      assert.equal(protectedList.status, 200);
      const pkg = await ServicePackage.create({
        name: "Trial",
        slug: "trial",
        category: "trial",
        description: "Preview",
        basePriceMinor: 10000,
        depositPercent: 25,
        durationMins: 60,
        inclusions: ["Makeup"],
        isActive: true,
      });
      await SiteContent.create({
        sectionKey: "pricing_rules",
        payload: {
          extraGuestMinor: 200,
          travelPerKmMinor: 50,
          includedKm: 10,
          earlyBefore: "06:00",
          earlyFeeMinor: 200,
        },
      });
      const eventDate = new Date(Date.now() + 86400_000 * 10)
        .toISOString()
        .slice(0, 10);
      await mutate("calendar", {
        action: "save",
        data: { blockDate: eventDate, slotLabel: "morning", notes: "Studio closed" },
      });
      const manual = await AvailabilityBlock.findOne({ source: "manual_block" }).orFail();
      await CalendarSnapshot.create({
        _id: "studio", busyKeys: [eventDate + "/morning", eventDate + "/evening"], syncedAt: new Date(),
      });
      const google = await AvailabilityBlock.create({
        source: "google_calendar", blockDate: eventDate, slotLabel: "evening", occupiedSlots: ["evening"],
      });
      assert.equal((await list("calendar", 1)).total, 3);
      await assert.rejects(mutate("calendar", { action: "delete", id: String(google._id) }));
      await mutate("calendar", { action: "delete", id: String(manual._id) });
      assert.equal((await list("calendar", 1)).total, 2);
      await assert.rejects(mutate("calendar", {
        action: "save", data: { blockDate: eventDate, slotLabel: "morning", notes: "" },
      }));
      await CalendarSnapshot.deleteOne({ _id: "studio" });
      await AvailabilityBlock.deleteOne({ _id: google._id });
      const inquiry = await Inquiry.create({
        client: {
          name: "Test bride",
          email: "bride@example.test",
          phone: "+919000000000",
        },
        packageId: pkg._id,
        eventDate,
        readyByTime: "10:00",
        slotLabel: "morning",
        venueAddress: "Studio",
        venueDistanceKm: 0,
        extraGuestCount: 0,
        estimatedTotalMinor: 1,
        status: "new",
      });
      const inquiryId = String(inquiry._id);
      await mutate("inquiries", {
        action: "save",
        id: inquiryId,
        data: { status: "quoted", readyByTime: "05:30" },
      });
      assert.equal(
        (await Inquiry.findById(inquiryId))?.estimatedTotalMinor,
        10200,
      );
      const converted = (await mutate("inquiries", {
        action: "convert",
        id: inquiryId,
      })) as { bookingId: string; token: string };
      const booking = await getPortalBooking(converted.token);
      const confirmation = (sessionCookie: string) => readConfirmation(
        new Request(baseURL + "/api/admin/bookings/" + converted.bookingId + "/whatsapp", { headers: {cookie: sessionCookie} }),
        {params: Promise.resolve({id: converted.bookingId})},
      );
      assert.equal((await confirmation("")).status, 401);
      assert.equal((await confirmation(previousCookie)).status, 401);
      const response = await confirmation(cookie);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-store");
      const draft = await response.json();
      assert.equal(draft.reference, booking?.bookingCode);
      assert.equal(draft.amount, "₹102");
      assert.match(draft.message, /05:30 AM|5:30 AM/);
      assert.ok(!draft.message.includes(converted.token));
      assert.equal(booking?.pricing.balanceDueMinor, 10200);
      assert.equal(await getPortalBooking("not-a-valid-link"), null);
      const payment = await Payment.create({
        bookingId: converted.bookingId, gatewayOrderId: "order_fixture", gatewayPaymentId: "pay_fixture",
        idempotencyKey: "fixture", paymentType: "deposit", amountMinor: 1000, currency: "INR",
        status: "captured", paidAt: new Date(),
      });
      const listings = await list("bookings", 1);
      assert.match(JSON.stringify(listings), /pay_fixture/);
      assert.match(JSON.stringify(listings), /paidAt/);
      await assert.rejects(mutate("bookings", { action: "delete", id: converted.bookingId }));
      await assert.rejects(mutate("inquiries", { action: "delete", id: inquiryId }));
      await assert.rejects(mutate("bookings", {
        action: "save", id: converted.bookingId,
        data: { trialNotes: "", daySchedule: [], pricing: { balanceDueMinor: 0 } },
      }));
      assert.doesNotMatch(JSON.stringify(listings), /portalTokenHash/);
      assert.ok(!JSON.stringify(listings).includes(converted.token));
      await mutate("bookings", {
        action: "save",
        id: converted.bookingId,
        data: {
          trialNotes: "Rosy cheeks",
          daySchedule: [{ time: "08:30", task: "Makeup" }],
        },
      });
      const rotated = (await mutate("bookings", {
        action: "rotate",
        id: converted.bookingId,
      })) as { token: string };
      assert.equal(await getPortalBooking(converted.token), null);
      assert.equal(
        (await getPortalBooking(rotated.token))?.trialNotes,
        "Rosy cheeks",
      );
      const changeStatus = (
        action: "cancel" | "complete",
        confirmed: boolean,
        sessionCookie = cookie,
      ) =>
        update(
          new Request(baseURL + "/api/admin/workspace/bookings", {
            method: "POST",
            headers: {
              origin: baseURL,
              "Content-Type": "application/json",
              cookie: sessionCookie,
            },
            body: JSON.stringify({
              action,
              id: converted.bookingId,
              data: { confirmed },
            }),
          }),
          { params: Promise.resolve({ section: "bookings" }) },
        );
      assert.equal((await changeStatus("cancel", true, "")).status, 401);
      assert.equal((await changeStatus("cancel", false)).status, 400);
      assert.equal((await changeStatus("complete", true)).status, 409);
      assert.equal(
        (await getPortalBooking(rotated.token))?.status,
        "confirmed",
      );
      assert.equal((await changeStatus("cancel", true)).status, 200);
      assert.equal((await confirmation(cookie)).status, 404);
      assert.equal(await getPortalBooking(rotated.token), null);
      assert.equal((await Payment.findById(payment._id))?.status, "captured");
      assert.equal((await Booking.findById(converted.bookingId))?.status, "cancelled");
      assert.equal((await Inquiry.findById(inquiryId))?.status, "converted");
      assert.equal(
        await AvailabilityBlock.countDocuments({
          bookingId: converted.bookingId,
        }),
        0,
      );
      assert.equal((await changeStatus("cancel", true)).status, 200);
    } finally {
      if (mongoose.connection.name === dbName)
        await mongoose.connection.dropDatabase();
      await Promise.all([closeAuthClient(), mongoose.disconnect()]);
    }
  },
);
