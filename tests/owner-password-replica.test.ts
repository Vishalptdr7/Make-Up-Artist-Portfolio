import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import mongoose from "mongoose";
import nodemailer from "nodemailer";
import { POST } from "../app/api/auth/[...all]/route";
import { closeAuthClient, makeAuth } from "../lib/auth";
import { connectDB } from "../lib/db/connect";

test("owner changes a password and recovers access through a private email", {
  skip: !process.env.TEST_MONGODB_URI,
}, async (t) => {
  const email = "owner@example.test";
  const origin = "http://localhost:3480";
  Object.assign(process.env, {
    MONGODB_URI: process.env.TEST_MONGODB_URI,
    MONGODB_DB: "owner_password_qa_" + randomUUID().replaceAll("-", ""),
    ADMIN_EMAIL: email, BETTER_AUTH_URL: origin, BETTER_AUTH_SECRET: randomUUID(),
    EMAIL_PROVIDER: "resend", RESEND_API_KEY: "offline", RESEND_FROM: "studio@example.test",
  });
  const sent: { to: string[]; text: string }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.resend.com/emails");
    sent.push(JSON.parse(String(init.body)));
    return Response.json({ id: "offline" });
  });
  const call = (path: string, body: unknown, cookie = "") => POST(new Request(origin + "/api/auth/" + path, {
    method: "POST", headers: { origin, cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  }));
  const conn = await connectDB();
  try {
    const original = randomUUID(), changed = randomUUID(), recovered = randomUUID();
    await makeAuth(true).api.signUpEmail({ body: { email, name: "Owner", password: original } });
    const login = await call("sign-in/email", { email, password: original });
    assert.equal(login.status, 200);
    const cookie = login.headers.getSetCookie().map((part) => part.split(";")[0]).join("; ");
    const change = { currentPassword: original, newPassword: changed };
    assert.equal((await call("change-password", change)).status, 401);
    assert.equal((await call("change-password", { ...change, newPassword: "short" }, cookie)).status, 400);
    assert.equal((await call("change-password", change, cookie)).status, 200);
    assert.equal((await call("sign-in/email", { email, password: changed })).status, 200);

    const unknown = await call("request-password-reset", { email: "visitor@example.test" });
    assert.equal(sent.length, 0);
    const requested = await call("request-password-reset", { email });
    assert.equal(requested.status, 200);
    assert.deepEqual(await unknown.json(), await requested.json());
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, [email]);
    const link = new URL(sent[0].text.split("\n\n")[1]);
    assert.equal(link.origin + link.pathname, origin + "/admin/setup");
    assert.equal(link.search, "");
    const token = new URLSearchParams(link.hash.slice(1)).get("token");
    assert.ok(token);
    assert.equal((await call("reset-password", { token, newPassword: recovered })).status, 200);
    assert.equal((await call("sign-in/email", { email, password: recovered })).status, 200);
    Object.assign(process.env, {
      EMAIL_PROVIDER: "gmail", GMAIL_USER: "studio.test@gmail.com", GMAIL_APP_PASSWORD: "abcdefghijklmnop",
    });
    const gmail: { to: string[]; text: string }[] = [];
    t.mock.method(nodemailer, "createTransport", () => ({
      async sendMail(message: typeof gmail[number]) {
        gmail.push(message);
        return { accepted: message.to };
      },
      close() {},
    }));
    assert.equal((await call("request-password-reset", { email })).status, 200);
    assert.equal(gmail.length, 1);
    assert.equal(sent.length, 1);
    assert.deepEqual(gmail[0].to, [email]);
    const gmailLink = new URL(gmail[0].text.split("\n\n")[1]);
    assert.equal(gmailLink.origin + gmailLink.pathname, origin + "/admin/setup");
    const gmailToken = new URLSearchParams(gmailLink.hash.slice(1)).get("token");
    assert.ok(gmailToken && gmailToken !== token);
    const newPassword = randomUUID();
    assert.equal((await call("reset-password", { token: gmailToken, newPassword })).status, 200);
    assert.equal((await call("sign-in/email", { email, password: newPassword })).status, 200);
  } finally {
    await conn.connection.db!.dropDatabase();
    await mongoose.disconnect();
    await closeAuthClient();
  }
});
