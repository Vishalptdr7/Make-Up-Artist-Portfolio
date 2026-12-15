import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { connectDB } from "../lib/db/connect";
import { InstagramCache, RateWindow } from "../lib/db/models";
import { syncInstagram } from "../lib/integrations/instagram-feed";

test("Instagram cache refresh on an isolated replica", { skip: !process.env.TEST_MONGODB_URI }, async (t) => {
  const db = "atelier_feed_test_" + randomUUID().replaceAll("-", "");
  process.env.MONGODB_URI = process.env.TEST_MONGODB_URI;
  process.env.MONGODB_DB = db;
  const original = globalThis.fetch;
  await connectDB();
  t.after(async () => {
    globalThis.fetch = original;
    if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  await Promise.all([InstagramCache.init(), RateWindow.init()]);
  const sync = () => syncInstagram("fixture", "fixture-token");
  const image = {
    id: "1", media_type: "IMAGE", timestamp: "2026-01-24T07:00:00+0000",
    media_url: "https://media.example.test/a", permalink: "https://ig.example.test/a",
  };
  const video = {
    ...image, id: "2", media_type: "VIDEO", thumbnail_url: "https://media.example.test/b",
  };
  await t.test("imports video thumbnails and provider timestamps, excluding overlapping workers", async () => {
    const started = Promise.withResolvers<void>();
    const result = Promise.withResolvers<Response>();
    let calls = 0;
    globalThis.fetch = async () => { calls++; started.resolve(); return result.promise; };
    const run = sync();
    await Promise.race([started.promise, run]);
    try {
      assert.deepEqual(await sync(), { skipped: true, reason: "already_running" });
      assert.equal(calls, 1);
    } finally {
      result.resolve(Response.json({ data: [image, video] }));
    }
    assert.deepEqual(await run, { synced: 2 });
    const record = await InstagramCache.findOne({ igMediaId: "2" });
    assert.equal(record?.mediaUrl, video.thumbnail_url);
    assert.equal(record?.postedAt?.toISOString(), "2026-01-24T07:00:00.000Z");
  });
  await t.test("denied, incomplete, unsafe or malformed responses preserve the previous cache", async () => {
    const before = await InstagramCache.find().sort({ igMediaId: 1 }).lean();
    for (const reply of [
      new Response(null, { status: 401 }), new Response("invalid"),
      Response.json({ data: [{ ...video, thumbnail_url: undefined }] }),
      Response.json({ data: [{ ...image, permalink: "http://ig.example.test/a" }] }),
    ]) {
      globalThis.fetch = async () => reply;
      await assert.rejects(sync(), /existing feed is preserved/);
      assert.deepEqual(await InstagramCache.find().sort({ igMediaId: 1 }).lean(), before);
      assert.equal(await RateWindow.countDocuments(), 0);
    }
  });
  await t.test("an expired lock can be reclaimed and stale posts removed after success", async () => {
    await RateWindow.create({ _id: "instagram-sync", leaseId: "stale", expiresAt: new Date(0) });
    globalThis.fetch = async () => Response.json({ data: [image] });
    assert.deepEqual(await sync(), { synced: 1 });
    assert.deepEqual(await InstagramCache.distinct("igMediaId"), ["1"]);
  });
});
