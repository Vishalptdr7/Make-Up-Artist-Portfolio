import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import mongoose from "mongoose";
import nextCache from "next/cache";
import { closeAuthClient, makeAuth } from "../lib/auth";
import { connectDB } from "../lib/db/connect";
import { POST as signIn } from "../app/api/auth/[...all]/route";

const origin = "http://localhost:3194";
const workspace = "/api/admin/workspace/credentials";
const section = () => ({ params: Promise.resolve({ section: "credentials" }) });

function request(path: string, cookie = "", body?: unknown) {
  return new Request(origin + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Real-IP": "127.0.0.1",
      origin,
      cookie,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function ownerCookie() {
  const email = process.env.ADMIN_EMAIL!;
  const password = randomBytes(24).toString("base64url");
  await makeAuth(true).api.signUpEmail({
    body: { email, name: "Artist", password },
  });
  const signedIn = await signIn(
    request("/api/auth/sign-in/email", "", { email, password }),
  );
  assert.equal(signedIn.status, 200);
  const cookie = signedIn.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  assert.ok(cookie);
  return cookie;
}

test(
  "owner credential management and the published credentials list",
  { skip: !process.env.TEST_MONGODB_URI },
  async (t) => {
    const database = "atelier_credentials_qa_" + randomBytes(8).toString("hex");
    Object.assign(process.env, {
      STUDIO_MODE: "development",
      MONGODB_URI: process.env.TEST_MONGODB_URI,
      MONGODB_DB: database,
      BETTER_AUTH_URL: origin,
      BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
      ADMIN_EMAIL: "artist@example.test",
      TRUSTED_IP_HEADER: "x-real-ip",
    });
    // The route handlers use real sessions and MongoDB. Next's cache is per
    // server process; model fresh public requests in this isolated test.
    t.mock.method(nextCache, "unstable_cache", (read: () => unknown) => read);
    t.mock.method(nextCache, "revalidateTag", () => {});
    const { GET, POST } =
      await import("../app/api/admin/workspace/[section]/route");
    const { getPublishedCredentials } =
      await import("../lib/catalog/credentials");
    const { getCatalog } = await import("../lib/catalog/read");
    try {
      await connectDB();
      const cookie = await ownerCookie();
      const mutate = (body: unknown, session = cookie) =>
        POST(request(workspace, session, body), section());
      const ownerRows = async () => {
        const response = await GET(request(workspace, cookie), section());
        assert.equal(response.status, 200);
        return (await response.json()).items as {
          _id: string;
          title: string;
          isPublished: boolean;
          updatedAt: string;
        }[];
      };
      const save = (data: unknown, id?: string) =>
        mutate({ action: "save", data, id });
      const titles = async () =>
        (await getPublishedCredentials()).map((c) => c.title);
      const certificate = {
        title: "Foundation techniques certificate",
        kind: "certificate",
        organization: "Practice Academy",
        year: "2020",
        caption: "Completed the foundation course.",
        imageId: "/images/look-1.webp",
        alt: "Foundation course certificate",
        displayOrder: 10,
        isPublished: false,
        isDemo: false,
      };
      const diploma = {
        ...certificate,
        title: "Editorial artistry diploma",
        kind: "diploma",
        year: "",
        displayOrder: 20,
        isPublished: true,
      };
      const portrait = {
        ...certificate,
        title: "Inside the atelier",
        kind: "artist_photo",
        organization: "",
        year: "",
        imageId: "/images/look-3.webp",
        alt: "Artist at work",
        isDemo: true,
      };

      await t.test(
        "an owner can publish an achievement with its recognising organisation",
        async () => {
          const achievement = {
            ...certificate,
            kind: "achievement",
            title: "Artistry showcase recognition",
            organization: "Test Artistry Society",
            caption: "Selected for the student showcase.",
            alt: "Recognition from the showcase organisers",
          };
          assert.equal((await save(achievement)).status, 200);
          const draft = (await ownerRows()).find(
            (r) => r.title === achievement.title,
          );
          assert.ok(draft && !draft.isPublished);
          assert.ok(!(await titles()).includes(achievement.title));
          const published = await mutate({
            action: "save",
            id: draft._id,
            expectedUpdatedAt: draft.updatedAt,
            publication: "publish",
            data: achievement,
          });
          assert.equal(published.status, 200);
          const entry = (await getCatalog()).credentials.find(
            (r) => r.id === draft._id,
          );
          assert.ok(entry);
          assert.equal(entry.kind, "achievement");
          assert.equal(entry.organization, achievement.organization);
          assert.equal(entry.caption, achievement.caption);
          assert.equal(
            (await mutate({ action: "delete", id: draft._id })).status,
            200,
          );
        },
      );
      await t.test(
        "anonymous visitors cannot list drafts, add, edit or delete credentials",
        async () => {
          const list = await GET(request(workspace), section());
          assert.equal(list.status, 401);
          assert.equal(
            (await mutate({ action: "save", data: certificate }, "")).status,
            401,
          );
          assert.equal((await save(portrait)).status, 200);
          const rows = await ownerRows();
          assert.equal(rows.length, 1);
          const id = rows[0]._id;
          assert.equal(
            (
              await mutate(
                {
                  action: "save",
                  id,
                  data: { ...portrait, isPublished: true },
                },
                "",
              )
            ).status,
            401,
          );
          assert.equal(
            (await mutate({ action: "delete", id }, "")).status,
            401,
          );
          assert.deepEqual(await titles(), []);
          assert.equal((await ownerRows())[0].isPublished, false);
          assert.equal((await mutate({ action: "delete", id })).status, 200);
        },
      );
      await t.test(
        "incomplete images remain drafts until the owner supplies the photograph and alternative text",
        async () => {
          assert.equal(
            (await save({ ...portrait, imageId: "", alt: "" })).status,
            200,
          );
          const [draft] = await ownerRows();
          for (const missing of [{ imageId: "" }, { alt: "" }]) {
            const attempt = await mutate({
              action: "save",
              id: draft._id,
              expectedUpdatedAt: draft.updatedAt,
              publication: "publish",
              data: { ...portrait, ...missing },
            });
            assert.equal(attempt.status, 400);
          }
          assert.deepEqual(await titles(), []);
          const published = await mutate({
            action: "save",
            id: draft._id,
            expectedUpdatedAt: draft.updatedAt,
            publication: "publish",
            data: portrait,
          });
          assert.equal(published.status, 200);
          const [photo] = await getPublishedCredentials();
          assert.equal(photo.title, portrait.title);
          assert.equal(photo.kind, "artist_photo");
          assert.equal(photo.isDemo, true);
          assert.equal(photo.year, "");
          const stale = await mutate({
            action: "save",
            id: draft._id,
            expectedUpdatedAt: draft.updatedAt,
            publication: "draft",
            data: portrait,
          });
          assert.equal(stale.status, 409);
          const [live] = await ownerRows();
          const blankPublishedAlt = await mutate({
            action: "save",
            id: draft._id,
            expectedUpdatedAt: live.updatedAt,
            publication: "preserve",
            data: { ...portrait, alt: "" },
          });
          assert.equal(blankPublishedAlt.status, 400);
          assert.equal((await getPublishedCredentials())[0].alt, portrait.alt);
          assert.equal(
            (await mutate({ action: "delete", id: draft._id })).status,
            200,
          );
        },
      );
      await t.test(
        "invalid credential images and years are rejected without persisting a row",
        async () => {
          const before = await ownerRows();
          for (const fields of [
            { year: "twenty twenty" },
            { year: "20200" },
            { year: "20" },
            { imageId: "/films/clip.mp4" },
            { imageId: "https://elsewhere.example/image.webp" },
            { imageId: "atelier/portfolio/" + "x".repeat(500) },
          ]) {
            const result = await save({
              ...certificate,
              ...fields,
              isPublished: true,
            });
            assert.equal(result.status, 400, JSON.stringify(fields));
          }
          assert.deepEqual(await ownerRows(), before);
          assert.deepEqual(await titles(), []);
        },
      );
      await t.test(
        "the owner can publish, reorder, revise, withdraw and delete certificates",
        async () => {
          assert.equal((await save(certificate)).status, 200);
          assert.equal((await save(diploma)).status, 200);
          const rows = await ownerRows();
          const id = rows.find((r) => r.title === certificate.title)?._id;
          const diplomaId = rows.find((r) => r.title === diploma.title)?._id;
          assert.ok(id && diplomaId);
          assert.deepEqual(await titles(), [diploma.title]);
          const published = { ...certificate, isPublished: true };
          assert.equal((await save(published, id)).status, 200);
          assert.deepEqual(await titles(), [certificate.title, diploma.title]);
          const reordered = { ...published, displayOrder: 30 };
          assert.equal((await save(reordered, id)).status, 200);
          assert.deepEqual(await titles(), [diploma.title, certificate.title]);
          const revised = {
            ...reordered,
            title: "Advanced artistry certificate",
            year: "2021",
          };
          assert.equal((await save(revised, id)).status, 200);
          const publicRows = await getPublishedCredentials();
          assert.deepEqual((await getCatalog()).credentials, publicRows);
          assert.deepEqual(
            publicRows.map((r) => r.title),
            [diploma.title, revised.title],
          );
          assert.equal(publicRows[1].year, revised.year);
          assert.equal(publicRows[1].imageId, revised.imageId);
          assert.equal(publicRows[1].alt, revised.alt);
          assert.equal(publicRows[1].id, id);
          for (const privateField of [
            "_id",
            "__v",
            "createdAt",
            "updatedAt",
            "isPublished",
          ]) {
            assert.equal(Object.hasOwn(publicRows[1], privateField), false);
          }
          assert.equal(
            (await save({ ...revised, isPublished: false }, id)).status,
            200,
          );
          assert.deepEqual(await titles(), [diploma.title]);
          assert.ok(
            (await ownerRows()).some((r) => r._id === id && !r.isPublished),
          );
          assert.equal(
            (await mutate({ action: "delete", id: diplomaId })).status,
            200,
          );
          assert.deepEqual(await titles(), []);
          assert.ok((await ownerRows()).every((r) => r._id !== diplomaId));
        },
      );
    } finally {
      if (mongoose.connection.name === database)
        await mongoose.connection.dropDatabase();
      await Promise.all([closeAuthClient(), mongoose.disconnect()]);
    }
  },
);
