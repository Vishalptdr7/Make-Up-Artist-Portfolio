import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import {
  S3Client,
  CopyObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import {
  assertMoodboardOwnership,
  matchesMagic,
  mintUpload,
  finishUpload,
  privateReadUrl,
  privateStorageEnabled,
  scopeId,
  uploadSchema,
} from "../lib/integrations/r2";
import { contentFields } from "../lib/admin/validators";
import { sameOrigin } from "../lib/admin/http";

test("private upload controls require the complete R2 configuration", () => {
  const configured = {
    R2_ENABLED: "true",
    R2_ACCOUNT_ID: "account",
    R2_ACCESS_KEY_ID: "key",
    R2_SECRET_ACCESS_KEY: "secret",
    R2_BUCKET: "private",
  };
  assert.equal(privateStorageEnabled({}), false);
  assert.equal(privateStorageEnabled({ ...configured, R2_ENABLED: undefined }), false);
  assert.equal(privateStorageEnabled({ ...configured, R2_ENABLED: "false" }), false);
  assert.equal(privateStorageEnabled(configured), true);
  for (const key of Object.keys(configured)) {
    assert.equal(privateStorageEnabled({ ...configured, [key]: " " }), false);
  }
});

test("verified objects are conditionally copied and scoped to the uploading browser", async (t) => {
  Object.assign(process.env, {
    R2_ENABLED: "true",
    R2_ACCOUNT_ID: "test",
    R2_ACCESS_KEY_ID: "test",
    R2_SECRET_ACCESS_KEY: "test",
    R2_BUCKET: "private-test",
    BETTER_AUTH_SECRET: "local-test-only-private-upload-signature-key",
  });
  const scope = randomBytes(32).toString("hex");
  const owner = scopeId(scope);
  const contents = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const etag = '"photo-content-identifier"';
  let copiedTo = "";
  t.mock.method(S3Client.prototype, "send", async (command: unknown) => {
    if (command instanceof HeadObjectCommand)
      return {
        ContentLength: contents.length,
        ContentType: "image/png",
        ETag: etag,
      };
    if (command instanceof GetObjectCommand) {
      assert.equal(command.input.IfMatch, etag);
      return { Body: { transformToByteArray: async () => contents } };
    }
    if (command instanceof CopyObjectCommand) {
      assert.equal(command.input.CopySourceIfMatch, etag);
      copiedTo = command.input.Key!;
      return {};
    }
    if (command instanceof DeleteObjectCommand) return {};
    throw new Error("Unexpected object operation.");
  });
  const input = {
    fileName: "inspiration.png",
    contentType: "image/png" as const,
    size: contents.length,
  };
  const grant = await mintUpload(input, owner, "moodboards");
  const result = await finishUpload(grant.ticket, owner, "moodboards");
  const request = (cookie: string) =>
    new Request("http://localhost/api/inquiries", {
      headers: { cookie: "atelier_upload=" + cookie },
    });
  assert.equal(result.storageKey, copiedTo);
  assert.doesNotThrow(() => assertMoodboardOwnership(request(scope), [result]));
  assert.throws(() =>
    assertMoodboardOwnership(request(randomBytes(32).toString("hex")), [
      result,
    ]),
  );
  assert.equal(
    new URL(await privateReadUrl(result.storageKey)).searchParams.get(
      "X-Amz-Expires",
    ),
    "90",
  );
});

test("an upload URL binds its permitted type, exact length, staging key and expiry", async () => {
  Object.assign(process.env, {
    R2_ENABLED: "true",
    R2_ACCOUNT_ID: "test",
    R2_ACCESS_KEY_ID: "test",
    R2_SECRET_ACCESS_KEY: "test-signature",
    R2_BUCKET: "private-test",
    BETTER_AUTH_SECRET: "local-test-only-private-upload-signature-key",
  });
  const metadata = {
    fileName: "sample.webp",
    size: 4096,
    contentType: "image/webp" as const,
  };
  const signed = await mintUpload(metadata, scopeId("sample"), "moodboards");
  const url = new URL(signed.url);
  assert.match(url.pathname, /staging\/moodboards/);
  assert.equal(url.searchParams.get("X-Amz-Expires"), "300");
  for (const header of ["content-length", "content-type", "host"])
    assert.ok(
      url.searchParams.get("X-Amz-SignedHeaders")?.split(";").includes(header),
    );
  assert.deepEqual(signed.headers, { "Content-Type": "image/webp" });
  await assert.rejects(
    finishUpload(signed.ticket, scopeId("another browser"), "moodboards"),
    /belongs to another/,
  );
  await assert.rejects(
    finishUpload(signed.ticket, scopeId("sample"), "contracts"),
    /belongs to another/,
  );
  await assert.rejects(
    mintUpload(
      { ...metadata, contentType: "application/pdf" },
      "owner",
      "moodboards",
    ),
    /Unsupported/,
  );
  assert.equal(
    uploadSchema.safeParse({ ...metadata, size: 5242881 }).success,
    false,
  );
  assert.equal(
    uploadSchema.safeParse({ ...metadata, contentType: "text/html" }).success,
    false,
  );
});
test("only verified private references are accepted and file signatures are checked", () => {
  Object.assign(process.env, {
    R2_ENABLED: "true",
    R2_ACCOUNT_ID: "test",
    R2_ACCESS_KEY_ID: "test",
    R2_SECRET_ACCESS_KEY: "test-only",
    R2_BUCKET: "private-test",
    BETTER_AUTH_SECRET: "local-test-only-private-upload-signature-key",
  });
  const scope = randomBytes(32).toString("hex");
  const request = new Request("http://localhost/api/inquiries", {
    headers: { cookie: "atelier_upload=" + scope },
  });
  const forged =
    "moodboards/" +
    scopeId(scope) +
    "/" +
    "1".repeat(32) +
    "-" +
    "2".repeat(32) +
    ".png";
  assert.throws(() =>
    assertMoodboardOwnership(request, [
      { storageKey: forged, fileName: "flowers.png" },
    ]),
  );
  assert.throws(() =>
    assertMoodboardOwnership(request, [
      { storageKey: "staging/contracts/foo/bar", fileName: "x.png" },
    ]),
  );
  assert.doesNotThrow(() => assertMoodboardOwnership(request, []));
  assert.ok(
    matchesMagic(
      "image/png",
      Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1]),
    ),
  );
  assert.equal(matchesMagic("image/png", Buffer.from("%PDF-1.7")), false);
  assert.ok(matchesMagic("application/pdf", Buffer.from("%PDF-1.7")));
});
test("studio rules and mutation origins are validated", () => {
  process.env.BETTER_AUTH_URL = "http://localhost:3000";
  assert.throws(() =>
    sameOrigin(
      new Request("http://localhost:3000/api/admin/workspace/content", {
        headers: { origin: "https://elsewhere.example" },
      }),
    ),
  );
  assert.equal(
    contentFields.safeParse({
      sectionKey: "pricing_rules",
      payload: {
        extraGuestMinor: 0,
        travelPerKmMinor: -50,
        includedKm: 5,
        earlyBefore: "06:00",
        earlyFeeMinor: 0,
      },
    }).success,
    false,
  );
  assert.equal(
    contentFields.safeParse({
      sectionKey: "faqs",
      payload: [
        {
          question: "When is my trial?",
          answer: "We will agree on a date together.",
        },
      ],
    }).success,
    true,
  );
});
