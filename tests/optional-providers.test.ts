import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { POST as verify } from "../app/api/payments/verify/route";
import { POST as webhook } from "../app/api/webhooks/razorpay/route";
import { POST as balance } from "../app/api/portal/[token]/balance/route";
import { GET as contract } from "../app/api/portal/[token]/contract/route";
import { POST as upload } from "../app/api/uploads/moodboard/route";
import { POST as complete } from "../app/api/uploads/moodboard/complete/route";
import { getPaymentMode } from "../lib/booking/payment-config";
import { paymentKeys } from "../lib/integrations/razorpay";
import {
  assertMoodboardOwnership, finishUpload, mintUpload, privateReadUrl, privateStorageEnabled,
} from "../lib/integrations/r2";

test("stored credentials alone cannot activate checkout, callbacks, private files or stale upload tickets", async (t) => {
  const original = process.env;
  t.after(() => { process.env = original; });
  const origin = "http://localhost:3000";
  process.env = {
    NODE_ENV: "test", STUDIO_MODE: "development", APP_URL: origin, BETTER_AUTH_URL: origin,
    MONGODB_URI: "mongodb://127.0.0.1/studio", PORTAL_DELIVERY_SECRET: randomUUID(),
    RAZORPAY_KEY_ID: "rzp_test_Fixture", RAZORPAY_KEY_SECRET: randomUUID(),
    RAZORPAY_WEBHOOK_SECRET: randomUUID(), R2_ACCOUNT_ID: "a".repeat(32),
    R2_ACCESS_KEY_ID: randomUUID(), R2_SECRET_ACCESS_KEY: randomUUID(), R2_BUCKET: "private",
  };
  const http = t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected network call"); });
  const post = (body = {}) => new Request(origin, {
    method: "POST", headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const ctx = { params: Promise.resolve({ token: "a".repeat(64) }) };
  for (const explicit of [false, true]) {
    if (explicit) {
      process.env.RAZORPAY_ENABLED = "false";
      process.env.R2_ENABLED = "false";
    }
    assert.equal(getPaymentMode(), "unavailable");
    assert.equal(privateStorageEnabled(), false);
    assert.throws(paymentKeys, { status: 404 });
    assert.equal((await balance(post(), ctx)).status, 404);
    assert.equal((await verify(post({
      razorpay_order_id: "order_test", razorpay_payment_id: "pay_test", razorpay_signature: "a".repeat(64),
    }))).status, 404);
    assert.equal((await webhook(post())).status, 404);
    assert.equal((await upload(post())).status, 404);
    assert.equal((await complete(post())).status, 404);
    assert.equal((await contract(new Request(origin), ctx)).status, 404);
    const file = { fileName: "contract.pdf", contentType: "application/pdf" as const, size: 512 };
    await assert.rejects(mintUpload(file, "abc", "contracts"), { status: 404 });
    await assert.rejects(finishUpload("old", "abc", "contracts"), { status: 404 });
    await assert.rejects(privateReadUrl("contracts/abc/" + "d".repeat(32) + "-" + "e".repeat(32) + ".pdf"), { status: 404 });
    assert.doesNotThrow(() => assertMoodboardOwnership(post(), []));
    assert.throws(() => assertMoodboardOwnership(post(), [{ storageKey: "old", fileName: "x.png" }]), { status: 400 });
  }
  process.env.R2_ENABLED = "true";
  assert.equal(privateStorageEnabled(), true);
  assert.equal(getPaymentMode(), "unavailable");
  process.env.R2_ENABLED = "false";
  process.env.RAZORPAY_ENABLED = "true";
  assert.equal(getPaymentMode(), "test");
  assert.equal(privateStorageEnabled(), false);
  assert.equal(http.mock.callCount(), 0);
});
