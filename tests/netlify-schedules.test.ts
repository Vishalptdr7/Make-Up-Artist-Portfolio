import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";

const modulePath = "../netlify/invoke-schedule.mjs";
const env = {
  URL: "https://studio.example.test",
  APP_URL: "https://studio.example.test/",
  STUDIO_MODE: "production",
  SITE_ID: "primary",
  NETLIFY_SCHEDULER_SITE_ID: "primary",
  CRON_SECRET: randomUUID(),
};

test("only the opted-in Netlify site can invoke a studio job", async () => {
  const { invokeSchedule } = await import(modulePath);
  let calls = 0;
  const send = async () => { calls++; return Response.json({}); };
  await invokeSchedule("outbox", { ...env, NETLIFY_SCHEDULER_SITE_ID: "" }, send);
  await invokeSchedule("outbox", { ...env, SITE_ID: "secondary" }, send);
  for (const invalid of [
    { STUDIO_MODE: "preview" }, { CRON_SECRET: "short" },
    { URL: "https://other.example.test" }, { APP_URL: env.URL + "/path" },
    { URL: "http://studio.example.test", APP_URL: "http://studio.example.test" },
  ]) await assert.rejects(invokeSchedule("outbox", { ...env, ...invalid }, send));
  await assert.rejects(invokeSchedule("other", env, send));
  assert.equal(calls, 0);
});

test("profile-only mode skips Instagram requests even with old credentials and keeps other schedules active", async () => {
  const { invokeSchedule } = await import(modulePath);
  const calls: string[] = [];
  const send = async (url: string) => { calls.push(url); return Response.json({}); };
  const oldKeys = { ...env, INSTAGRAM_ACCESS_TOKEN: randomUUID(), INSTAGRAM_ACCOUNT_ID: "1234" };
  await invokeSchedule("instagram-sync", oldKeys, send);
  await invokeSchedule("instagram-sync", { ...oldKeys, INSTAGRAM_SYNC_ENABLED: "false" }, send);
  await invokeSchedule("calendar-sync", env, send);
  await invokeSchedule("outbox", env, send);
  assert.deepEqual(calls, [env.URL + "/api/cron/calendar-sync", env.URL + "/api/cron/outbox"]);
});

test("Netlify jobs use fixed HTTPS routes and never forward credentials on redirect", async () => {
  const { invokeSchedule } = await import(modulePath);
  for (const job of ["outbox", "calendar-sync", "instagram-sync"]) {
    let calls = 0;
    await invokeSchedule(job, { ...env, APP_URL: "", INSTAGRAM_SYNC_ENABLED: "true" }, async (url: string, init: RequestInit) => {
      calls++;
      assert.equal(url, env.URL + "/api/cron/" + job);
      assert.equal(init.method, "POST");
      assert.equal(new Headers(init.headers).get("authorization"), "Bearer " + env.CRON_SECRET);
      assert.equal(init.redirect, "error");
      assert.ok(init.signal);
      return Response.json({ delivered: 1 });
    });
    assert.equal(calls, 1);
  }
  for (const reply of [new Response("login"), Response.json({}, { status: 503 })])
    await assert.rejects(invokeSchedule("outbox", env, async () => reply), /failed/);
  await assert.rejects(invokeSchedule("outbox", env, async () => {
    throw new Error("timeout");
  }), /timeout/);
});
