import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import mongoose from "mongoose";
import nextCache from "next/cache";
import { makeAuth, closeAuthClient } from "../lib/auth";
import { connectDB } from "../lib/db/connect";
import { getActiveBookingOffer } from "../lib/catalog/offers";
import { selectBookingOffer, type BookingOffer } from "../lib/pricing/offers";
import { POST as signIn } from "../app/api/auth/[...all]/route";

test("overlapping offers select one strongest eligible rate with stable ties", () => {
  const offer: BookingOffer = {
    id: "a",
    name: "Studio week",
    startDate: "2027-05-01",
    endDate: "2027-05-10",
    discountPercent: 20,
  };
  const later = { ...offer, id: "b", startDate: "2027-05-05" };
  const equal = { ...later, id: "c" };
  const future = {
    ...offer,
    id: "d",
    startDate: "2027-05-09",
    discountPercent: 60,
  };
  const weaker = { ...later, id: "e", discountPercent: 10 };
  assert.equal(
    selectBookingOffer([equal, weaker, future, offer, later], "2027-05-06")?.id,
    "b",
  );
  assert.equal(
    selectBookingOffer([equal, later, future, offer], "2027-05-09")?.id,
    "d",
  );
  assert.equal(selectBookingOffer([offer], "2027-05-11"), null);
});

test(
  "owner can schedule and withdraw seasonal offers across studio-local date boundaries",
  {
    skip: !process.env.TEST_MONGODB_URI,
  },
  async (t) => {
    const origin = "http://localhost:3196";
    const db = "atelier_offers_qa_" + randomUUID().replaceAll("-", "");
    const email = "owner@example.test";
    const password = randomBytes(24).toString("base64url");
    Object.assign(process.env, {
      ADMIN_EMAIL: email,
      BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
      MONGODB_URI: process.env.TEST_MONGODB_URI,
      MONGODB_DB: db,
      BETTER_AUTH_URL: origin,
      STUDIO_MODE: "development",
      STUDIO_TIMEZONE: "Asia/Kolkata",
      TRUSTED_IP_HEADER: "x-real-ip",
    });
    t.mock.method(nextCache, "revalidateTag", () => {});
    const { GET, POST } =
      await import("../app/api/admin/workspace/[section]/route");
    const path = "/api/admin/workspace/offers";
    const ctx = () => ({ params: Promise.resolve({ section: "offers" }) });
    const req = (path: string, cookie = "", body?: unknown) =>
      new Request(origin + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          "content-type": "application/json",
          origin,
          cookie,
          "x-real-ip": "127.0.0.1",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    try {
      await connectDB();
      await makeAuth(true).api.signUpEmail({
        body: { name: "Owner", email, password },
      });
      const login = await signIn(
        req("/api/auth/sign-in/email", "", { email, password }),
      );
      assert.equal(login.status, 200);
      const cookie = login.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; ");
      const post = (data: unknown) => POST(req(path, cookie, data), ctx());
      const list = async () => {
        const response = await GET(req(path, cookie), ctx());
        assert.equal(response.status, 200);
        return (await response.json()).items as Array<{
          _id: string;
          updatedAt: string;
          name: string;
        }>;
      };
      const campaign = {
        name: "Festival weekend",
        startDate: "2027-05-02",
        endDate: "2027-05-03",
        discountPercent: 25,
        isActive: true,
      };
      const begin = new Date("2027-05-01T18:30:00Z");
      assert.equal((await GET(req(path), ctx())).status, 401);
      assert.equal(
        (await POST(req(path, "", { action: "save", data: campaign }), ctx()))
          .status,
        401,
      );
      for (const invalid of [
        { discountPercent: 0 },
        { discountPercent: 101 },
        { discountPercent: 4.5 },
        { startDate: "2027-02-30" },
        { endDate: "2027-05-01" },
        { name: "  " },
      ]) {
        assert.equal(
          (await post({ action: "save", data: { ...campaign, ...invalid } }))
            .status,
          400,
        );
      }
      assert.deepEqual(await list(), []);
      assert.equal(
        (await post({ action: "save", data: campaign })).status,
        200,
      );
      const [row] = await list();
      assert.equal(
        await getActiveBookingOffer(new Date(begin.getTime() - 1)),
        null,
      );
      const active = await getActiveBookingOffer(begin);
      assert.deepEqual(active, {
        id: row._id,
        name: campaign.name,
        discountPercent: 25,
        startDate: campaign.startDate,
        endDate: campaign.endDate,
      });
      assert.equal(
        (await getActiveBookingOffer(new Date("2027-05-03T18:29:59.999Z")))?.id,
        row._id,
      );
      assert.equal(
        await getActiveBookingOffer(new Date("2027-05-03T18:30:00Z")),
        null,
      );
      const revision = { id: row._id, expectedUpdatedAt: row.updatedAt };
      assert.equal(
        (
          await post({
            action: "save",
            ...revision,
            data: { ...campaign, isActive: false },
          })
        ).status,
        200,
      );
      assert.equal(await getActiveBookingOffer(begin), null);
      assert.equal(
        (await post({ action: "save", ...revision, data: campaign })).status,
        409,
      );
      assert.equal((await post({ action: "delete", ...revision })).status, 409);
      const [updated] = await list();
      assert.equal(
        (
          await post({
            action: "delete",
            id: updated._id,
            expectedUpdatedAt: updated.updatedAt,
          })
        ).status,
        200,
      );
      assert.deepEqual(await list(), []);
    } finally {
      if (mongoose.connection.name === db)
        await mongoose.connection.dropDatabase();
      await Promise.all([closeAuthClient(), mongoose.disconnect()]);
    }
  },
);
