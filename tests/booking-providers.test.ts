import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import test from "node:test";
import nodemailer, { type SMTPTransportOptions } from "nodemailer";
import { calendarAccessRole } from "../lib/integrations/calendar";
import { emailClient, verifyGmailLogin } from "../lib/integrations/notifications";

test("Gmail verification sends nothing and mailing uses a single validated recipient over TLS", async (t) => {
  Object.assign(process.env, {
    EMAIL_PROVIDER: "gmail", GMAIL_USER: "studio.test@gmail.com",
    GMAIL_APP_PASSWORD: "abcd efgh ijkl mnop",
  });
  const messages: { to: string[]; from: string; messageId: string }[] = [];
  let closes = 0, verifies = 0, failed = false;
  const http = t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected HTTP request"); });
  t.mock.method(nodemailer, "createTransport", (opts: SMTPTransportOptions) => {
    assert.equal(opts.host, "smtp.gmail.com");
    assert.equal(opts.port, 465);
    assert.equal(opts.secure, true);
    assert.equal(opts.tls?.rejectUnauthorized, true);
    assert.deepEqual(opts.auth, { user: process.env.GMAIL_USER, pass: "abcdefghijklmnop" });
    return {
      async verify() { verifies++; return true; },
      async sendMail(message: typeof messages[number]) {
        if (failed) throw new Error("confidential SMTP response");
        messages.push(message);
        return { accepted: message.to };
      },
      close() { closes++; },
    };
  });
  await verifyGmailLogin();
  assert.equal(verifies, 1);
  assert.equal(messages.length, 0);
  const send = (to = "client@example.test", subject = "Booking") =>
    emailClient(to, subject, "Test", "booking-test");
  await send();
  await send();
  assert.equal(messages.length, 2);
  assert.equal(messages[0].from, process.env.GMAIL_USER);
  assert.deepEqual(messages[0].to, ["client@example.test"]);
  assert.equal(messages[0].messageId, messages[1].messageId);
  await assert.rejects(send("a@example.test,b@example.test"), /Invalid/);
  await assert.rejects(send(undefined, "Status\r\nBcc: hidden@example.test"), /Invalid/);
  failed = true;
  await assert.rejects(send(), {message: "Studio Gmail could not confirm email acceptance."});
  assert.equal(closes, 4);
  assert.equal(http.mock.callCount(), 0);
});

test("Calendar permission check requests only the role and never creates an event", async (t) => {
  Object.assign(process.env, {
    GOOGLE_CALENDAR_ID: "calendar@example.test", GOOGLE_SERVICE_ACCOUNT_EMAIL: "test@example.test",
    GOOGLE_PRIVATE_KEY: generateKeyPairSync("rsa", {modulusLength: 2048}).privateKey.export({format:"pem", type:"pkcs8"}),
  });
  let role = "freeBusyReader";
  t.mock.method(globalThis, "fetch", async (input: string | URL, init: RequestInit) => {
    if (input === "https://oauth2.googleapis.com/token")
      return Response.json({access_token:"fixture", expires_in:3600});
    const url = new URL(input);
    assert.equal(url.origin, "https://www.googleapis.com");
    assert.equal(url.searchParams.get("fields"), "accessRole");
    assert.equal(init.method ?? "GET", "GET");
    return Response.json({accessRole:role});
  });
  assert.equal(await calendarAccessRole(), "freeBusyReader");
  role = "writer";
  assert.equal(await calendarAccessRole(), "writer");
});
