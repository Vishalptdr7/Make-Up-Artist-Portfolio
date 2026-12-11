import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import mongoose from "mongoose";
import sharp from "sharp";
import { makeAuth, closeAuthClient } from "../lib/auth";
import { connectDB } from "../lib/db/connect";
import { POST as authPost } from "../app/api/auth/[...all]/route";
import { POST as upload } from "../app/api/admin/local-media/route";
import { serveLocalMedia } from "../lib/integrations/local-studio-media";

test("owner setup links work once and development media requires the owner", { skip: !process.env.TEST_MONGODB_URI }, async () => {
  const origin = "http://127.0.0.1:3430";
  const email = "owner@example.invalid";
  Object.assign(process.env, {
    STUDIO_MODE: "development", MONGODB_URI: process.env.TEST_MONGODB_URI,
    MONGODB_DB: "atelier_setup_qa_" + randomUUID().replaceAll("-", ""), ADMIN_EMAIL: email,
    BETTER_AUTH_URL: origin, BETTER_AUTH_SECRET: randomUUID(),
  });
  for (const key of ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_SECRET", "CLOUDINARY_API_KEY"]) delete process.env[key];
  const conn = await connectDB();
  const call = (path: string, body: unknown) => authPost(new Request(origin + "/api/auth/" + path, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body),
  }));
  try {
    let token: string | undefined;
    const auth = makeAuth(true, (value) => { token = value; });
    await auth.api.signUpEmail({ body: { name: "Owner", email, password: randomUUID() } });
    await auth.api.requestPasswordReset({ body: { email } });
    assert.ok(token);
    const password = randomUUID();
    assert.equal((await call("reset-password", { token, newPassword: password })).status, 200);
    assert.equal((await call("reset-password", { token, newPassword: randomUUID() })).ok, false);
    const login = await call("sign-in/email", { email, password });
    assert.equal(login.status, 200);
    const cookie = login.headers.getSetCookie().map((part) => part.split(";")[0]).join("; ");
    const original = await sharp({ create: { width: 7, height: 4, channels: 3, background: "#806655" } }).png().toBuffer();
    const postImage = (bytes: Uint8Array, ownerCookie = "") => upload(new Request(origin + "/api/admin/local-media", {
      method: "POST", headers: { Origin: origin, Cookie: ownerCookie, "Content-Type": "image/png", "X-Media-Kind": "image" },
      body: new Uint8Array(bytes),
    }));
    assert.equal((await postImage(original)).status, 401);
    assert.equal((await postImage(Buffer.from("not a photo"), cookie)).status, 400);
    const saved = await postImage(original, cookie);
    assert.equal(saved.status, 201);
    const { public_id: path } = await saved.json();
    assert.match(path, /^\/studio-assets\/[a-f\d]{32}\.webp$/);
    const name = path.split("/").pop();
    const image = await serveLocalMedia(name, new Request(origin + path));
    assert.equal(image.headers.get("Content-Type"), "image/webp");
    const rendered = Buffer.from(await image.arrayBuffer());
    assert.equal((await sharp(rendered).metadata()).width, 7);
    const partial = await serveLocalMedia(name, new Request(origin + path, { headers: { Range: "bytes=2-4" } }));
    assert.equal(partial.status, 206);
    assert.deepEqual(Buffer.from(await partial.arrayBuffer()), rendered.subarray(2, 5));
  } finally {
    await conn.connection.db!.dropDatabase(); await mongoose.disconnect(); await closeAuthClient();
  }
});
