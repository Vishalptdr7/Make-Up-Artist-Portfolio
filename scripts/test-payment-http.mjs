import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { MongoClient } from "mongodb";

const uri = process.env.TEST_MONGODB_URI;
if (!uri)
  throw new Error(
    "Set TEST_MONGODB_URI to a disposable transaction-capable MongoDB replica set.",
  );
const dbName = "atelier_http_test_" + randomUUID().replaceAll("-", "");
const listener = createServer();
listener.listen(0, "127.0.0.1");
await once(listener, "listening");
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const origin = "http://127.0.0.1:" + port;
const keySecret = randomUUID(),
  hookSecret = randomUUID();
const env = {
  ...process.env,
  NODE_ENV: "production",
  NEXT_TELEMETRY_DISABLED: "1",
  STUDIO_MODE: "development",
  MONGODB_URI: uri,
  MONGODB_DB: dbName,
  APP_URL: origin,
  BETTER_AUTH_URL: origin,
  ADMIN_EMAIL: "studio@example.invalid",
  BETTER_AUTH_SECRET: randomUUID(),
  PORTAL_DELIVERY_SECRET: randomUUID(),
  CRON_SECRET: randomUUID(),
  RAZORPAY_ENABLED: "true",
  RAZORPAY_KEY_ID: "rzp_test_fixture",
  RAZORPAY_KEY_SECRET: keySecret,
  RAZORPAY_WEBHOOK_SECRET: hookSecret,
  RESEND_API_KEY: "test-only",
  RESEND_FROM: "studio@example.invalid",
  WHATSAPP_ACCESS_TOKEN: "offline-test-token",
  WHATSAPP_PHONE_NUMBER_ID: "123456789",
  WHATSAPP_ARTIST_NUMBER: "447700900123",
  WHATSAPP_GRAPH_VERSION: "v25.0",
  WHATSAPP_TEMPLATE_NAME: "studio_inquiry",
  WHATSAPP_TEMPLATE_LANGUAGE: "en",
  STUDIO_TIMEZONE: "Asia/Kolkata",
};
const client = new MongoClient(uri);
let proc;
let logTail = "";
async function until(check, timeout = 30000) {
  const deadline = Date.now() + timeout;
  do {
    if (proc && proc.exitCode !== null)
      throw new Error("Test server exited. " + logTail);
    const result = await check();
    if (result) return result;
    await delay(250);
  } while (Date.now() < deadline);
  throw new Error("Timed out waiting for the local payment test.");
}
const post = (path, data, headers = {}) =>
  fetch(origin + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(data),
  });
const hmac = (key, body) =>
  createHmac("sha256", key).update(body).digest("hex");
async function capture(order, paymentId, kind) {
  const proof = {
    razorpay_order_id: order.orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: hmac(keySecret, order.orderId + "|" + paymentId),
  };
  const verify = async () => {
    const response = await post("/api/payments/verify", proof);
    assert.equal(response.status, 200);
    return response.json();
  };
  assert.equal((await verify()).status, "awaiting_capture");
  assert.equal(
    (
      await post("/api/payments/verify", {
        ...proof,
        razorpay_signature: "0".repeat(64),
      })
    ).status,
    401,
  );
  const data = {
    event: "payment.captured",
    payload: {
      payment: {
        entity: {
          id: paymentId,
          order_id: order.orderId,
          amount: order.amount,
          currency: "INR",
          status: "captured",
        },
      },
    },
  };
  const body = JSON.stringify(data);
  assert.equal(
    (
      await post("/api/webhooks/razorpay", data, {
        "x-razorpay-signature": "0".repeat(64),
      })
    ).status,
    401,
  );
  for (let delivery = 0; delivery < 2; delivery++)
    assert.equal(
      (
        await post("/api/webhooks/razorpay", data, {
          "x-razorpay-signature": hmac(hookSecret, body),
        })
      ).status,
      200,
    );
  const result = await verify();
  assert.equal(result.status, "captured");
  assert.equal(result.paymentType, kind);
  assert.equal(result.amountMinor, order.amount);
}
try {
  const seed = spawnSync(
    process.execPath,
    [resolve("node_modules/tsx/dist/cli.mjs"), "scripts/seed.ts"],
    { env, encoding: "utf8" },
  );
  assert.equal(seed.status, 0, "Could not seed the isolated test database.");
  proc = spawn(
    process.execPath,
    [
      "--require",
      resolve("tests/fixtures/payment-providers.cjs"),
      resolve("node_modules/next/dist/bin/next"),
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    { env, stdio: ["ignore", "pipe", "pipe", "ipc"], windowsHide: true },
  );
  proc.stdout.on("data", (data) => {
    logTail = (logTail + data).slice(-1200);
  });
  proc.stderr.on("data", (data) => {
    logTail = (logTail + data).slice(-1200);
  });
  let portalPath;
  const alerts = [];
  proc.on("message", (msg) => {
    if (msg?.type === "confirmation") portalPath = msg.portalPath;
    if (msg?.type === "inquiry-alert") alerts.push(msg);
  });
  await until(async () => {
    try {
      return (await fetch(origin + "/api/health/ready")).ok;
    } catch {
      return false;
    }
  });
  const eventDate = new Date(Date.now() + 35 * 86400000)
    .toISOString()
    .slice(0, 10);
  const form = {
    packageId: "signature-bridal",
    eventDate,
    readyByTime: "10:00",
    slotLabel: "morning",
    venueAddress: "Studio test venue",
    venueDistanceKm: 0,
    extraGuestCount: 0,
    client: {
      name: "Test client",
      email: "bride@example.invalid",
      phone: "+910000000000",
    },
    estimatedTotalMinor: 1,
  };
  const idempotencyKey = randomUUID();
  const inquiryHeaders = { "Idempotency-Key": randomUUID() };
  const inquiryResponse = await post("/api/inquiries", form, inquiryHeaders);
  assert.equal(inquiryResponse.status, 201);
  const inquiry = await inquiryResponse.json();
  assert.equal(inquiry.artistWhatsAppQueued, true);
  assert.equal(inquiry.whatsAppDraftUrl, undefined);
  // The route's after() callback delivers with no cron invocation.
  await until(() => alerts.length > 0);
  assert.equal(alerts[0].to, env.WHATSAPP_ARTIST_NUMBER);
  assert.equal(alerts[0].reference, inquiry.inquiryId);
  assert.deepEqual(await (await post("/api/inquiries", form, inquiryHeaders)).json(), inquiry);
  const db = client.db(dbName);
  const studioDay = new Intl.DateTimeFormat("en-CA", {
    timeZone: env.STUDIO_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const campaign = { name: "Festival test offer", startDate: studioDay, endDate: studioDay,
    discountPercent: 10, isActive: true };
  const { insertedId } = await db.collection("seasonaloffers").insertOne(campaign);
  const activeResponse = await fetch(origin + "/api/offers/active");
  assert.equal(activeResponse.status, 200);
  assert.equal((await activeResponse.json()).offer?.name, campaign.name);
  const depositResult = await post("/api/bookings/hold", form, {
    "Idempotency-Key": idempotencyKey,
  });
  assert.equal(depositResult.status, 201, await depositResult.clone().text());
  const deposit = await depositResult.json();
  assert.equal(deposit.amount, 756000);
  assert.equal(deposit.totalAmountMinor, 2520000);
  assert.equal(deposit.balanceDueMinor, 1764000);
  assert.equal(deposit.appliedOffer.discountMinor, 280000);
  await db.collection("seasonaloffers").deleteOne({ _id: insertedId });
  assert.equal((await (await fetch(origin + "/api/offers/active")).json()).offer, null);
  assert.equal(
    (
      await (
        await post("/api/bookings/hold", form, {
          "Idempotency-Key": idempotencyKey,
        })
      ).json()
    ).orderId,
    deposit.orderId,
  );
  assert.equal(
    (
      await post(
        "/api/bookings/hold",
        { ...form, slotLabel: "full_day" },
        { "Idempotency-Key": randomUUID() },
      )
    ).status,
    409,
  );
  await capture(deposit, "pay_FixtureDeposit", "deposit");
  const portal = await until(() => portalPath);
  assert.match(portal, /^\/portal\/[a-f0-9]{64}$/);
  const portalResponse = await fetch(origin + portal);
  assert.equal(portalResponse.status, 200);
  assert.match(await portalResponse.text(), /Festival test offer/);
  const balanceResult = await post("/api" + portal + "/balance", {});
  assert.equal(balanceResult.status, 200);
  const balance = await balanceResult.json();
  assert.equal(balance.amount, deposit.balanceDueMinor);
  await capture(balance, "pay_FixtureBalance", "balance");
  assert.match(await (await fetch(origin + portal)).text(), /Paid in full/);
  assert.equal((await post("/api" + portal + "/balance", {})).status, 409);
  assert.equal(
    await db.collection("payments").countDocuments({ status: "captured" }),
    2,
  );
  assert.equal(
    await db
      .collection("availabilityblocks")
      .countDocuments({ blockDate: eventDate, expiresAt: { $exists: false } }),
    1,
  );
  assert.equal(alerts.length, 1, "One free inquiry should produce one artist alert.");
  console.log(
    "PASS: inquiry alerts and replay, seasonal deposit and balance amounts after offer removal, slot conflict, signature checks, webhook replay and private portal. External providers used local test doubles.",
  );
} finally {
  if (proc && proc.exitCode === null) {
    const exited = once(proc, "exit");
    proc.kill();
    await exited;
  }
  try {
    await client.db(dbName).dropDatabase();
  } finally {
    await client.close();
  }
}
