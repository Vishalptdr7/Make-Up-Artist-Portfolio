import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import mongoose from "mongoose";
import { connectDB } from "../lib/db/connect";
import {
  Booking,
  Inquiry,
  Outbox,
  ServicePackage,
  SiteContent,
} from "../lib/db/models";
import { sendInquiry, createHold } from "../lib/booking/checkout";
import { drainOutbox } from "../lib/booking/outbox";
import { calendarDay, type BookingForm } from "../lib/booking/validation";
import { POST as submit } from "../app/api/inquiries/route";

const sender = {
  WHATSAPP_ACCESS_TOKEN: "offline-fixture-" + randomUUID(),
  WHATSAPP_PHONE_NUMBER_ID: "123456789012345",
  WHATSAPP_ARTIST_NUMBER: "12025550111",
  WHATSAPP_TEMPLATE_NAME: "atelier_inquiry_notice",
  WHATSAPP_TEMPLATE_LANGUAGE: "en_US",
  WHATSAPP_GRAPH_VERSION: "v27.0",
};

test(
  "artist WhatsApp notifications on a MongoDB replica set",
  {
    skip: !process.env.TEST_MONGODB_URI,
    timeout: 90_000,
  },
  async (t) => {
    const dbName = "atelier_whatsapp_qa_" + randomUUID().replaceAll("-", "");
    const environment = {
      ...sender,
      STUDIO_MODE: "development",
      STUDIO_TIMEZONE: "Asia/Kolkata",
      MONGODB_URI: process.env.TEST_MONGODB_URI!,
      MONGODB_DB: dbName,
      RAZORPAY_ENABLED: "true",
      RAZORPAY_KEY_ID: "rzp_test_Fixture",
      RAZORPAY_KEY_SECRET: randomUUID(),
      RAZORPAY_WEBHOOK_SECRET: randomUUID(),
      PORTAL_DELIVERY_SECRET: randomUUID(),
      APP_URL: "https://atelier.test",
      NEXT_PUBLIC_WHATSAPP_NUMBER: "12025550177",
    };
    const original = Object.fromEntries(
      Object.keys(environment).map((k) => [k, process.env[k]]),
    );
    Object.assign(process.env, environment);
    const unexpected: string[] = [];
    t.after(async () => {
      try {
        if (mongoose.connection.name === dbName)
          await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
      } finally {
        for (const [key, value] of Object.entries(original)) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
      assert.deepEqual(unexpected, []);
    });

    await connectDB();
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
    const serviceName = "Signature bridal";
    const pkg = await ServicePackage.create({
      slug: "wa-test-bridal",
      name: serviceName,
      category: "bridal",
      description: "Studio fixture",
      basePriceMinor: 1200000,
      depositPercent: 25,
      durationMins: 90,
      isActive: true,
    });
    await SiteContent.create({
      sectionKey: "pricing_rules",
      payload: {
        extraGuestMinor: 75000,
        travelPerKmMinor: 2000,
        includedKm: 10,
        earlyBefore: "06:00",
        earlyFeeMinor: 1000,
      },
    });
    const form = (label: string): BookingForm => ({
      packageId: String(pkg._id),
      client: {
        name: "Test Client",
        phone: "+12025550145",
        email: label + "@example.test",
      },
      eventDate: calendarDay(new Date(Date.now() + 21 * 86400_000)),
      slotLabel: "morning",
      readyByTime: "11:00",
      venueAddress: "Studio event hall",
      venueDistanceKm: 12,
      extraGuestCount: 2,
      skinTypeAndNotes: "Private trial notes, omitted from WhatsApp",
      moodboards: [],
    });
    const quoteMinor = 1_354_000;
    const jobKey = (id: string) => "inquiry-whatsapp-" + id;
    async function submitForm(input: BookingForm, key: string) {
      return submit(
        new Request("https://atelier.test/api/inquiries", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "idempotency-key": key,
          },
          body: JSON.stringify({ ...input, estimatedTotalMinor: 1 }),
        }),
      );
    }
    let orderCount = 0;
    let send: ((request: Request) => Promise<Response>) | undefined;
    t.mock.method(
      globalThis,
      "fetch",
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        if (
          request.url === "https://api.razorpay.com/v1/orders" &&
          request.method === "POST"
        ) {
          const { amount } = await request.json();
          return Response.json({
            id: "order_Fixture" + ++orderCount,
            currency: "INR",
            amount,
          });
        }
        const endpoint =
          "https://graph.facebook.com/" +
          sender.WHATSAPP_GRAPH_VERSION +
          "/" +
          sender.WHATSAPP_PHONE_NUMBER_ID +
          "/messages";
        if (request.url === endpoint && request.method === "POST" && send)
          return send(request);
        unexpected.push(request.method + " " + new URL(request.url).pathname);
        throw new Error("Unexpected test HTTP request");
      },
    );

    await t.test(
      "concurrent free-form retries save one lead and enqueue one notification",
      async () => {
        const data = form("same-submission"),
          key = randomUUID();
        const responses = await Promise.all(
          Array.from({ length: 4 }, async () => {
            const res = await submitForm(data, key);
            assert.equal(res.status, 201);
            assert.match(res.headers.get("cache-control") || "", /no-store/);
            return res.json() as Promise<{
              inquiryId: string;
              artistWhatsAppQueued: boolean;
              whatsAppDraftUrl?: string;
            }>;
          }),
        );
        const id = responses[0].inquiryId;
        assert.ok(
          responses.every(
            (r) =>
              r.inquiryId === id &&
              r.artistWhatsAppQueued &&
              !r.whatsAppDraftUrl,
          ),
        );
        assert.equal(
          await Inquiry.countDocuments({ "client.email": data.client.email }),
          1,
        );
        assert.equal(
          await Outbox.countDocuments({
            kind: "inquiry_whatsapp",
            inquiryId: id,
          }),
          1,
        );
        const job = await Outbox.findOne({ key: jobKey(id) });
        assert.ok(job);
        assert.equal(job.bookingId, undefined);
        assert.equal(job.completedAt, undefined);
        assert.equal(
          (await Inquiry.findById(id))?.estimatedTotalMinor,
          quoteMinor,
        );
        assert.equal(
          (await submitForm({ ...data, readyByTime: "10:45" }, key)).status,
          409,
        );
        assert.equal(await Outbox.countDocuments({ inquiryId: id }), 1);

        let announce!: () => void, release!: () => void;
        const started = new Promise<void>((resolve) => {
          announce = resolve;
        });
        const waitForRelease = new Promise<void>((resolve) => {
          release = resolve;
        });
        const requests: Request[] = [];
        send = async (request) => {
          requests.push(request);
          announce();
          await waitForRelease;
          return Response.json({ messages: [{ id: "wamid.fixtureAccepted" }] });
        };
        await ServicePackage.updateOne(
          { _id: pkg._id },
          { $set: { name: "Renamed after submission" } },
        );
        const delivery = drainOutbox(1, jobKey(id));
        try {
          const inFlight = await Promise.race([
            started.then(() => true),
            delivery.then(() => false),
          ]);
          assert.ok(
            inFlight,
            "The worker should be awaiting Meta's acknowledgement.",
          );
          const others = await Promise.all(
            Array.from({ length: 4 }, () => drainOutbox(1, jobKey(id))),
          );
          assert.ok(
            others.every(
              (outcome) => outcome.delivered === 0 && outcome.deferred === 0,
            ),
          );
          assert.equal(requests.length, 1);
        } finally {
          release();
          await ServicePackage.updateOne(
            { _id: pkg._id },
            { $set: { name: serviceName } },
          );
        }
        assert.equal((await delivery).delivered, 1);
        const request = requests[0];
        assert.equal(
          request.headers.get("authorization"),
          "Bearer " + sender.WHATSAPP_ACCESS_TOKEN,
        );
        const message = await request.json();
        assert.equal(message.messaging_product, "whatsapp");
        assert.equal(message.to, sender.WHATSAPP_ARTIST_NUMBER);
        assert.equal(message.type, "template");
        assert.equal(message.template.name, sender.WHATSAPP_TEMPLATE_NAME);
        assert.equal(
          message.template.language.code,
          sender.WHATSAPP_TEMPLATE_LANGUAGE,
        );
        const body = message.template.components.find(
          (c: { type: string }) => c.type === "body",
        );
        const parameters: string[] = body.parameters.map(
          (p: { type: string; text: string }) => {
            assert.equal(p.type, "text");
            return p.text;
          },
        );
        assert.equal(parameters.length, 9);
        assert.deepEqual(parameters.slice(0, 5), [
          id,
          data.client.name,
          data.client.phone,
          serviceName,
          data.eventDate,
        ]);
        assert.equal(parameters[5].toLowerCase(), data.slotLabel);
        assert.deepEqual(parameters.slice(6, 8), [
          data.readyByTime,
          data.venueAddress,
        ]);
        assert.equal(
          Number(parameters[8].replace(/[^0-9.]/g, "")),
          quoteMinor / 100,
        );
        assert.ok(!JSON.stringify(message).includes(data.client.email));
        assert.ok(!JSON.stringify(message).includes(data.skinTypeAndNotes!));
        const done = await Outbox.findOne({ key: jobKey(id) });
        assert.ok(done?.completedAt);
        assert.equal(done.providerMessageId, "wamid.fixtureAccepted");
        assert.equal(done.attempts, 1);
        assert.equal((await drainOutbox(1, jobKey(id))).delivered, 0);
        const replay = await submitForm(data, key);
        assert.equal(replay.status, 201);
        assert.equal((await replay.json()).artistWhatsAppQueued, true);
        assert.equal(requests.length, 1);
        send = undefined;
      },
    );

    await t.test(
      "a transient Meta failure preserves the lead and retries after backoff",
      async () => {
        const data = form("temporarily-unavailable");
        const { inquiryId } = await sendInquiry(data, randomUUID());
        let calls = 0;
        send = async () => {
          calls++;
          return calls === 1
            ? Response.json(
                {
                  error: {
                    message:
                      "Fixture diagnostic " +
                      data.client.email +
                      " " +
                      sender.WHATSAPP_ACCESS_TOKEN,
                  },
                },
                { status: 503 },
              )
            : Response.json({ messages: [{ id: "wamid.fixtureRecovered" }] });
        };
        const key = jobKey(inquiryId);
        assert.equal((await drainOutbox(1, key)).deferred, 1);
        const failed = await Outbox.findOne({ key });
        assert.ok(
          failed?.availableAt && failed.availableAt.getTime() > Date.now(),
        );
        assert.equal(failed.completedAt, undefined);
        assert.ok(failed.lastError);
        assert.ok(!failed.lastError.includes(data.client.email));
        assert.ok(!failed.lastError.includes(sender.WHATSAPP_ACCESS_TOKEN));
        assert.equal((await Inquiry.findById(inquiryId))?.status, "new");
        assert.equal((await drainOutbox(1, key)).delivered, 0);
        assert.equal(calls, 1);
        // Move only this fixture's scheduled retry forward; the worker still obtains its normal lease.
        await Outbox.updateOne(
          { _id: failed._id },
          { $set: { availableAt: new Date(0) } },
        );
        assert.equal((await drainOutbox(1, key)).delivered, 1);
        const recovered = await Outbox.findById(failed._id);
        assert.ok(recovered?.completedAt);
        assert.equal(recovered.attempts, 2);
        assert.equal(recovered.providerMessageId, "wamid.fixtureRecovered");
        assert.equal(recovered.lastError, undefined);
        assert.equal(calls, 2);
        send = undefined;
      },
    );

    await t.test(
      "development without a sender saves an inquiry without an artist message",
      async () => {
        for (const key of Object.keys(sender)) delete process.env[key];
        try {
          const result = await sendInquiry(form("local-only"), randomUUID());
          assert.equal(result.artistWhatsAppQueued, false);
          assert.equal(result.whatsAppDraftUrl, undefined);
          assert.ok(await Inquiry.exists({ _id: result.inquiryId }));
          assert.equal(
            await Outbox.countDocuments({ inquiryId: result.inquiryId }),
            0,
          );
        } finally {
          Object.assign(process.env, sender);
        }
      },
    );

    await t.test(
      "an artist number alone produces a client-controlled draft for the saved inquiry",
      async () => {
        for (const key of Object.keys(sender)) delete process.env[key];
        process.env.WHATSAPP_ARTIST_NUMBER =
          "+" + sender.WHATSAPP_ARTIST_NUMBER;
        try {
          const input = form("manual-draft");
          const response = await submitForm(input, randomUUID());
          assert.equal(response.status, 201);
          const { inquiryId, artistWhatsAppQueued, whatsAppDraftUrl } =
            await response.json();
          assert.equal(artistWhatsAppQueued, false);
          const draft = new URL(whatsAppDraftUrl);
          assert.equal(draft.origin, "https://api.whatsapp.com");
          assert.equal(draft.pathname, "/send/");
          assert.equal(draft.searchParams.get("phone"), sender.WHATSAPP_ARTIST_NUMBER);
          const message = draft.searchParams.get("text") || "";
          const lines = message.split("\n");
          assert.equal(lines[0], "✨ *RITU'S GLAM | APPOINTMENT INQUIRY* ✨");
          for (const line of [
            "👤 *Client Name:* " + input.client.name,
            "💄 *Service:* " + serviceName,
            "📅 *Event Date:* " + input.eventDate,
            "🕐 *Preferred Session:* Morning",
            "⏰ *Ready By:* " + input.readyByTime,
            "📍 *Event Venue:* " + input.venueAddress,
            "📞 *Contact Number:* " + input.client.phone,
            "💰 *Estimated Amount:* ₹13,540",
            "🔖 *Inquiry Reference:* " + inquiryId,
            "🕒 *Booking Status:* Awaiting Confirmation",
          ]) assert.ok(lines.includes(line), line);
          assert.equal(lines.at(-1), "Thank you!");
          assert.ok(!message.includes(input.skinTypeAndNotes!));
          assert.ok(
            await Inquiry.exists({
              _id: inquiryId,
              "client.email": input.client.email,
            }),
          );
          assert.equal(await Outbox.countDocuments({ inquiryId }), 0);
        } finally {
          Object.assign(process.env, sender);
        }
      },
    );

    await t.test(
      "a deposit hold does not notify the artist about a separate free inquiry",
      async () => {
        const held = await createHold(form("deposit"), randomUUID());
        const booking = await Booking.findOne({
          bookingCode: held.bookingCode,
        });
        assert.ok(booking?.inquiryId);
        assert.ok(await Inquiry.exists({ _id: booking.inquiryId }));
        assert.equal(
          await Outbox.countDocuments({
            kind: "inquiry_whatsapp",
            inquiryId: booking.inquiryId,
          }),
          0,
        );
        assert.equal(orderCount, 1);
      },
    );
  },
);
