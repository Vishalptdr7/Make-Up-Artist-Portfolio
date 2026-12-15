import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import test from "node:test";
import mongoose from "mongoose";
import { GET } from "../app/api/health/ready/route";
import { GET as syncInstagram } from "../app/api/cron/instagram-sync/route";
import { AvailabilityBlock, RateWindow, SiteContent } from "../lib/db/models";
import { validateConfiguration } from "../lib/runtime/config";
import { gmailCredentials } from "../lib/runtime/mail-settings";
import { checkStudioReadiness } from "../lib/runtime/readiness";
import { studioOrigins, clientIpHeader } from "../lib/runtime/hosting";
import { connectDB } from "../lib/db/connect";
import { getPaymentMode } from "../lib/booking/payment-config";

const privateKey = generateKeyPairSync("rsa", { modulusLength: 2048 })
  .privateKey.export({ type: "pkcs8", format: "pem" })
  .toString();
function productionEnv(): Record<string, string> {
  return {
    NODE_ENV: "production",
    MONGODB_URI: "mongodb://127.0.0.1:27017/?replicaSet=rs0",
    APP_URL: "https://atelier.test",
    BETTER_AUTH_URL: "https://atelier.test/",
    ADMIN_EMAIL: "artist@atelier.test",
    CRON_SECRET: randomUUID(),
    PORTAL_DELIVERY_SECRET: randomUUID(),
    BETTER_AUTH_SECRET: randomUUID(),
    TRUSTED_IP_HEADER: "x-client-ip",
    RAZORPAY_ENABLED: "true",
    RAZORPAY_KEY_ID: "rzp_live_OfflineFixture12",
    RAZORPAY_KEY_SECRET: randomUUID(),
    RAZORPAY_WEBHOOK_SECRET: randomUUID(),
    CLOUDINARY_CLOUD_NAME: "atelier",
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "atelier",
    CLOUDINARY_API_KEY: "123456789012345",
    CLOUDINARY_API_SECRET: randomUUID(),
    R2_ENABLED: "true",
    R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
    R2_ACCESS_KEY_ID: randomUUID(),
    R2_SECRET_ACCESS_KEY: randomUUID(),
    R2_BUCKET: "atelier",
    RESEND_API_KEY: "re_" + randomUUID(),
    RESEND_FROM: "Atelier <studio@atelier.test>",
    WHATSAPP_ARTIST_NUMBER: "+447700900123",
    WHATSAPP_ACCESS_TOKEN: "offline-token",
    WHATSAPP_PHONE_NUMBER_ID: "1234567890",
    WHATSAPP_TEMPLATE_NAME: "studio_inquiry",
    WHATSAPP_TEMPLATE_LANGUAGE: "en",
    WHATSAPP_GRAPH_VERSION: "v25.0",
    GOOGLE_SERVICE_ACCOUNT_EMAIL: "calendar@studio.iam.gserviceaccount.com",
    GOOGLE_PRIVATE_KEY: privateKey.replaceAll("\n", "\\n"),
    GOOGLE_CALENDAR_ID: "studio@atelier.test",
  };
}

test("runtime modes require an explicit production override and isolate preview from private services", () => {
  assert.equal(validateConfiguration({ NODE_ENV: "development" }), "preview");
  assert.equal(
    validateConfiguration({ NODE_ENV: "production", STUDIO_MODE: "preview" }),
    "preview",
  );
  assert.equal(
    validateConfiguration({
      NODE_ENV: "production",
      STUDIO_MODE: "development",
      MONGODB_URI: "mongodb://localhost/studio",
    }),
    "development",
  );
  assert.throws(
    () => validateConfiguration({ NODE_ENV: "production" }),
    /MONGODB_URI/,
  );
  assert.throws(
    () => validateConfiguration({ STUDIO_MODE: "typo" }),
    /STUDIO_MODE/,
  );
  assert.throws(
    () =>
      validateConfiguration({
        STUDIO_MODE: "preview",
        INSTAGRAM_ACCESS_TOKEN: "sensitive",
      }),
    /INSTAGRAM_ACCESS_TOKEN/,
  );
  assert.throws(
    () =>
      validateConfiguration({
        STUDIO_MODE: "preview",
        MONGODB_URI: "mongodb://localhost/studio",
      }),
    /MONGODB_URI/,
  );
  assert.throws(
    () => validateConfiguration({ STUDIO_MODE: "preview" }, true),
    /STUDIO_MODE/,
  );
  assert.throws(
    () => validateConfiguration({ STUDIO_MODE: "development" }),
    /MONGODB_URI/,
  );
  assert.throws(
    () =>
      validateConfiguration({ ...productionEnv(), STUDIO_MODE: "development" }),
    /RAZORPAY_KEY_ID/,
  );
});

test("Netlify SSR resolves a trusted site URL for imported local settings", () => {
  const site = "https://studio-host.netlify.app";
  const env = {
    ...productionEnv(), SITE_ID: "studio", URL: site,
    APP_URL: "http://localhost:3000", BETTER_AUTH_URL: "http://127.0.0.1:3000",
    TRUSTED_IP_HEADER: "", STUDIO_MODE: "development",
  };
  assert.equal(validateConfiguration(env, true), "production");
  assert.deepEqual(studioOrigins(env), { app: site, auth: site });
  assert.equal(clientIpHeader(env), "x-nf-client-connection-ip");
  assert.equal(studioOrigins({ ...env, NETLIFY_DEV: "true" }).auth, env.BETTER_AUTH_URL);
  const custom = "https://www.studio.example";
  assert.deepEqual(studioOrigins({ ...env, URL: custom, APP_URL: "", BETTER_AUTH_URL: "" }),
    { app: custom, auth: custom });
  assert.throws(() => validateConfiguration({ ...env, URL: "http://localhost:3000" }), /URL/);
  assert.throws(() => validateConfiguration({ ...env, BETTER_AUTH_URL: custom }), /BETTER_AUTH_URL/);
  assert.throws(() => validateConfiguration({ ...env, APP_URL: custom, BETTER_AUTH_URL: custom,
    NETLIFY_SCHEDULER_SITE_ID: "studio" }), /APP_URL/);
});

test("Gmail can replace Resend with explicit private credentials only", () => {
  const env = {
    ...productionEnv(), EMAIL_PROVIDER: "gmail",
    GMAIL_USER: "studio-test@gmail.com", GMAIL_APP_PASSWORD: "abcd efgh ijkl mnop",
    RESEND_FROM: "", RESEND_API_KEY: "",
  };
  assert.equal(validateConfiguration(env), "production");
  for (const [name, value] of Object.entries({
    EMAIL_PROVIDER: "unknown", GMAIL_USER: "bad", GMAIL_APP_PASSWORD: "short",
  })) assert.throws(() => validateConfiguration({ ...env, [name]: value }), new RegExp(name));
  assert.throws(() => validateConfiguration({ STUDIO_MODE: "preview", GMAIL_APP_PASSWORD: env.GMAIL_APP_PASSWORD }), /GMAIL_APP_PASSWORD/);
  assert.throws(() => validateConfiguration({ ...productionEnv(), RESEND_FROM: "Studio <studio@gmail.com>" }), /RESEND_FROM/);
});

test("Gmail accepts a complete Gmail SMTP configuration without mixing credential pairs", () => {
  const env = {
    ...productionEnv(), EMAIL_PROVIDER: "gmail", RESEND_API_KEY: "", RESEND_FROM: "",
    SMTP_HOST: "smtp.gmail.com", SMTP_USER: "studio@example.test", SMTP_PASSWORD: "abcd efgh ijkl mnop",
  };
  assert.throws(() => validateConfiguration(env), /SMTP_USER/);
  env.SMTP_USER = "studio.qa@gmail.com";
  assert.equal(validateConfiguration(env), "production");
  assert.deepEqual(gmailCredentials(env), {user: env.SMTP_USER, pass: "abcdefghijklmnop"});
  assert.throws(() => validateConfiguration({ ...env, SMTP_PASSWORD: "" }), /SMTP_PASSWORD/);
  assert.throws(() => validateConfiguration({ ...env, SMTP_HOST: "smtp.example.test" }), /SMTP_HOST/);
  assert.throws(() => validateConfiguration({ ...env, SMTP_HOST: "" }), /SMTP_HOST/);
  assert.throws(() => validateConfiguration({ ...env, GMAIL_USER: "other@gmail.com" }), /GMAIL_APP_PASSWORD/);
  assert.throws(() => validateConfiguration({ ...env, GMAIL_APP_PASSWORD: env.SMTP_PASSWORD }), /GMAIL_USER/);
  assert.throws(() => validateConfiguration({ STUDIO_MODE: "preview", SMTP_PASSWORD: env.SMTP_PASSWORD }), /SMTP_PASSWORD/);
});

test("production settings check provider integrity without contacting providers or disclosing values", () => {
  const valid = productionEnv();
  assert.equal(validateConfiguration(valid), "production");
  const invalid: Record<string, string> = {
    APP_URL: "http://atelier.test",
    BETTER_AUTH_URL: "https://other.test",
    ADMIN_EMAIL: "invalid",
    CRON_SECRET: valid.BETTER_AUTH_SECRET,
    PORTAL_DELIVERY_SECRET: "short",
    TRUSTED_IP_HEADER: "",
    RAZORPAY_KEY_ID: "rzp_test_OfflineFixture",
    RAZORPAY_KEY_SECRET: "",
    RAZORPAY_WEBHOOK_SECRET: "",
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "other",
    R2_BUCKET: "",
    R2_ACCOUNT_ID: "bad",
    RESEND_FROM: "invalid",
    GOOGLE_PRIVATE_KEY: "private-key-content",
    GOOGLE_CALENDAR_ID: "",
    STUDIO_TIMEZONE: "Invalid/Studio",
  };
  for (const [field, value] of Object.entries(invalid)) {
    assert.throws(
      () => validateConfiguration({ ...valid, [field]: value }),
      (error: Error) => {
        assert.ok(error.message.includes(field), field);
        if (value) assert.equal(error.message.includes(value), false);
        return true;
      },
    );
  }
  assert.equal(validateConfiguration({ ...valid, INSTAGRAM_ACCOUNT_ID: "1234" }), "production");
  assert.throws(
    () => validateConfiguration({ ...valid, INSTAGRAM_SYNC_ENABLED: "true", INSTAGRAM_ACCOUNT_ID: "1234" }),
    /INSTAGRAM_ACCESS_TOKEN/,
  );
  assert.equal(
    validateConfiguration({
      ...valid,
      INSTAGRAM_SYNC_ENABLED: "true",
      INSTAGRAM_ACCOUNT_ID: "1234",
      INSTAGRAM_ACCESS_TOKEN: randomUUID(),
    }),
    "production",
  );
});

test("launch checks reject local public links and the example proxy header", () => {
  const valid = productionEnv();
  for (const host of ["localhost", "studio.localhost.", "127.0.0.1", "[::1]", "0.0.0.0", "[::]"]) {
    const url = "https://" + host;
    assert.throws(() => validateConfiguration({ ...valid, APP_URL: url, BETTER_AUTH_URL: url }), /APP_URL/);
  }
  assert.throws(() => validateConfiguration({ ...valid, TRUSTED_IP_HEADER: "your-hosts-trusted-ip-header" }), /TRUSTED_IP_HEADER/);
});

test("production supports manual WhatsApp delivery and validates any configured sender", () => {
  const configured = productionEnv();
  assert.equal(validateConfiguration(configured, true), "production");
  const recipientOnly = Object.fromEntries(Object.entries(configured).filter(
    ([key]) => !key.startsWith("WHATSAPP_") || key === "WHATSAPP_ARTIST_NUMBER",
  ));
  assert.equal(validateConfiguration(recipientOnly), "production");
  assert.equal(validateConfiguration(recipientOnly, true), "production");
  assert.throws(() => validateConfiguration({ ...recipientOnly, WHATSAPP_ARTIST_NUMBER: "" }, true), /WHATSAPP_ARTIST_NUMBER/);
  assert.throws(() => validateConfiguration({ ...recipientOnly, WHATSAPP_TEMPLATE_NAME: "studio_inquiry" }, true), /WHATSAPP_ACCESS_TOKEN/);
  assert.throws(() => validateConfiguration({ STUDIO_MODE: "preview", WHATSAPP_ACCESS_TOKEN: "offline-token" }), /WHATSAPP_ACCESS_TOKEN/);
});

test("an inquiry-only deployment ignores inactive keys and checks each enabled provider", () => {
  const env = Object.fromEntries(Object.entries(productionEnv()).filter(
    ([key]) => !key.startsWith("RAZORPAY_") && !key.startsWith("R2_"),
  ));
  assert.equal(validateConfiguration(env), "production");
  assert.equal(validateConfiguration(env, true), "production");
  assert.equal(validateConfiguration({ ...env, R2_BUCKET: "studio", RAZORPAY_KEY_SECRET: "partial" }), "production");
  assert.equal(validateConfiguration({ ...env, R2_ENABLED: "false", RAZORPAY_ENABLED: "false" }), "production");
  assert.throws(() => validateConfiguration({ ...env, R2_ENABLED: "true", R2_BUCKET: "studio" }), /R2_ACCOUNT_ID/);
  assert.throws(() => validateConfiguration({ ...env, RAZORPAY_ENABLED: "true", RAZORPAY_KEY_SECRET: "partial" }), /RAZORPAY_WEBHOOK_SECRET/);
  for (const key of ["R2_ENABLED", "RAZORPAY_ENABLED", "INSTAGRAM_SYNC_ENABLED"]) {
    assert.throws(() => validateConfiguration({ ...env, [key]: "yes" }), new RegExp(key));
    assert.throws(() => validateConfiguration({ STUDIO_MODE: "preview", [key]: "true" }), new RegExp(key));
  }
  assert.throws(() => validateConfiguration({
    ...env, STUDIO_MODE: "development", APP_URL: "http://localhost:3000", TRUSTED_IP_HEADER: "",
  }, true), /STUDIO_MODE.*TRUSTED_IP_HEADER.*APP_URL/);
});

test("production without configuration never enters payment preview and returns a private readiness failure", async (t) => {
  const previous = process.env.STUDIO_MODE;
  t.after(() => {
    if (previous === undefined) delete process.env.STUDIO_MODE;
    else process.env.STUDIO_MODE = previous;
  });
  const oldUri = process.env.MONGODB_URI;
  t.after(() => {
    if (oldUri !== undefined) process.env.MONGODB_URI = oldUri;
  });
  process.env.STUDIO_MODE = "production";
  delete process.env.MONGODB_URI;
  assert.throws(getPaymentMode, /MONGODB_URI/);
  const response = await GET();
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { status: "unavailable" });
});

test("an authenticated Instagram cron skips a disabled feed and reports incomplete settings", async (t) => {
  const names = [
    "INSTAGRAM_SYNC_ENABLED",
    "INSTAGRAM_ACCESS_TOKEN",
    "INSTAGRAM_ACCOUNT_ID",
    "CRON_SECRET",
  ];
  const saved = new Map(names.map((name) => [name, process.env[name]]));
  t.after(() => {
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  delete process.env.INSTAGRAM_SYNC_ENABLED;
  delete process.env.INSTAGRAM_ACCESS_TOKEN;
  delete process.env.INSTAGRAM_ACCOUNT_ID;
  process.env.CRON_SECRET = randomUUID();
  const request = new Request("http://localhost/api/cron/instagram-sync", {
    headers: { Authorization: "Bearer " + process.env.CRON_SECRET },
  });
  const skipped = await syncInstagram(request);
  assert.equal(skipped.status, 200);
  assert.deepEqual(await skipped.json(), {
    skipped: true,
    reason: "not_configured",
  });
  process.env.INSTAGRAM_ACCOUNT_ID = "1234";
  process.env.INSTAGRAM_ACCESS_TOKEN = randomUUID();
  for (const flag of [undefined, "false"]) {
    if (flag) process.env.INSTAGRAM_SYNC_ENABLED = flag;
    const disabled = await syncInstagram(request);
    assert.equal(disabled.status, 200);
    assert.equal(disabled.headers.get("cache-control"), "no-store");
    assert.deepEqual(await disabled.json(), { skipped: true, reason: "disabled" });
    assert.equal((await syncInstagram(new Request(request.url))).status, 401);
  }
  process.env.INSTAGRAM_SYNC_ENABLED = "true";
  delete process.env.INSTAGRAM_ACCESS_TOKEN;
  assert.equal((await syncInstagram(request)).status, 503);
  assert.equal((await syncInstagram(new Request(request.url))).status, 401);
});

test(
  "ready verifies live replica transactions, rolls back its probe and detects missing uniqueness indexes",
  { skip: !process.env.TEST_MONGODB_URI },
  async (t) => {
    const dbName = "atelier_readiness_test_" + randomUUID().replaceAll("-", "");
    const env = {
      ...productionEnv(),
      STUDIO_MODE: "production",
      MONGODB_URI: process.env.TEST_MONGODB_URI!,
      MONGODB_DB: dbName,
    };
    const previous = new Map<string, string | undefined>();
    for (const [key, value] of Object.entries(env)) {
      previous.set(key, process.env[key]);
      process.env[key] = value;
    }
    t.after(async () => {
      if (mongoose.connection.name === dbName)
        await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
      for (const [key, value] of previous) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
    const [a, b] = await Promise.all([connectDB(), connectDB()]);
    assert.equal(a.connection.getClient(), b.connection.getClient());
    await assert.rejects(checkStudioReadiness(true, true), /studio pricing rules/);
    assert.equal((await GET()).status, 503);
    const pricing = await SiteContent.create({ sectionKey: "pricing_rules", payload: { includedKm: 15 } });
    assert.equal((await GET()).status, 503);
    await SiteContent.updateOne({ _id: pricing._id }, { $set: { payload: {
      includedKm: 15, travelPerKmMinor: 2000, extraGuestMinor: 10000,
      earlyBefore: "06:00", earlyFeeMinor: 0,
    } } });
    assert.equal(await checkStudioReadiness(true, true), "production");
    const ready = await GET();
    assert.equal(ready.status, 200);
    assert.deepEqual(await ready.json(), {
      status: "ready",
      mode: "production",
    });
    assert.equal(await RateWindow.countDocuments({ _id: /^ready-/ }), 0);
    await AvailabilityBlock.collection.dropIndex("blockDate_1_occupiedSlots_1");
    await assert.rejects(checkStudioReadiness(false, true), /database indexes/);
    await assert.rejects(connectDB(), /database indexes/);
    assert.equal((await GET()).status, 503);
    await AvailabilityBlock.createIndexes();
    await mongoose.disconnect();
    const recovered = await connectDB();
    assert.equal(recovered.connection.readyState, 1);
    assert.equal(recovered.connection.name, dbName);
    assert.equal(await checkStudioReadiness(false, true), "production");
  },
);
