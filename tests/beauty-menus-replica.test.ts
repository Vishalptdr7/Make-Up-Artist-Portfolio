import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import mongoose from "mongoose";
import nextCache from "next/cache";
import { closeAuthClient, makeAuth } from "../lib/auth";
import { connectDB } from "../lib/db/connect";
import { SiteContent } from "../lib/db/models";
import {
  getDefaultBeautyMenus,
  type BeautyMenus,
} from "../lib/catalog/beauty-menus";
import { getPublicBeautyMenus } from "../lib/catalog/read-beauty-menus";
import { POST as signIn } from "../app/api/auth/[...all]/route";

const origin = "http://localhost:3195";
const endpoint = origin + "/api/admin/workspace/beauty_menus";
const params = { params: Promise.resolve({ section: "beauty_menus" }) };
function post(url: string, data: unknown, cookie = "") {
  return new Request(url, {
    method: "POST",
    headers: {
      origin,
      "Content-Type": "application/json",
      cookie,
      "X-Real-IP": "127.0.0.1",
    },
    body: JSON.stringify(data),
  });
}

test("preview reads the default beauty guides with only public rows", async () => {
  const prior = process.env.STUDIO_MODE;
  process.env.STUDIO_MODE = "preview";
  try {
    const defaults = getDefaultBeautyMenus();
    const visible = await getPublicBeautyMenus();
    assert.deepEqual(
      visible.map((c) => c.key),
      Object.keys(defaults).filter(
        (k) => defaults[k as keyof BeautyMenus].isVisible,
      ),
    );
    for (const category of visible)
      assert.deepEqual(
        category.services,
        defaults[category.key].services.filter((s) => s.isVisible),
      );
  } finally {
    if (prior === undefined) delete process.env.STUDIO_MODE;
    else process.env.STUDIO_MODE = prior;
  }
});

test(
  "versioned beauty menu publishing on a MongoDB replica",
  { skip: !process.env.TEST_MONGODB_URI },
  async (t) => {
    const database =
      "atelier_beauty_menus_qa_" + randomBytes(8).toString("hex");
    const email = "artist@example.test";
    Object.assign(process.env, {
      STUDIO_MODE: "development",
      MONGODB_URI: process.env.TEST_MONGODB_URI,
      MONGODB_DB: database,
      BETTER_AUTH_URL: origin,
      BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
      ADMIN_EMAIL: email,
      TRUSTED_IP_HEADER: "x-real-ip",
    });
    // Route handlers use real sessions and MongoDB; cache invalidation runs inside Next in production.
    t.mock.method(nextCache, "revalidateTag", () => {});
    const { GET, POST } =
      await import("../app/api/admin/workspace/[section]/route");
    try {
      await connectDB();
      const password = randomBytes(24).toString("base64url");
      await makeAuth(true).api.signUpEmail({
        body: { email, name: "Artist", password },
      });
      const signedIn = await signIn(
        post(origin + "/api/auth/sign-in/email", { email, password }),
      );
      assert.equal(signedIn.status, 200);
      const cookie = signedIn.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; ");
      assert.ok(cookie);
      const get = (auth = cookie) =>
        GET(new Request(endpoint, { headers: { cookie: auth } }), params);
      const save = (version: number, payload: unknown, auth = cookie) =>
        POST(
          post(endpoint, { action: "save", data: { version, payload } }, auth),
          params,
        );
      const snapshot = async () => {
        const res = await get();
        assert.equal(res.status, 200);
        return (await res.json()).items[0] as {
          sectionKey: string;
          version: number;
          payload: BeautyMenus;
        };
      };
      const defaults = getDefaultBeautyMenus();

      await t.test(
        "the initial editor returns defaults and requires the owner session for reads and writes",
        async () => {
          assert.equal((await get("")).status, 401);
          assert.equal((await save(0, defaults, "")).status, 401);
          assert.deepEqual(await snapshot(), {
            sectionKey: "beauty_menus",
            version: 0,
            payload: defaults,
          });
          assert.equal(
            await SiteContent.countDocuments({ sectionKey: "beauty_menus" }),
            0,
          );
        },
      );
      await t.test(
        "only one of two editors can commit each version, including the initial insert",
        async () => {
          for (const version of [0, 1]) {
            const candidates = ["First studio menu", "Second studio menu"].map(
              (title) => {
                const menu = structuredClone(defaults);
                menu.makeup.title = title + " " + version;
                return menu;
              },
            );
            const responses = await Promise.all(
              candidates.map((m) => save(version, m)),
            );
            assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
            const winner = responses.findIndex((r) => r.status === 200);
            assert.deepEqual(await responses[winner].json(), {
              ok: true,
              version: version + 1,
            });
            const saved = await snapshot();
            assert.equal(saved.version, version + 1);
            assert.deepEqual(saved.payload, candidates[winner]);
            assert.equal(
              await SiteContent.countDocuments({ sectionKey: "beauty_menus" }),
              1,
            );
          }
        },
      );
      await t.test(
        "hidden categories and services stay private; clearing a saved list does not restore defaults",
        async () => {
          const before = await snapshot();
          const menus = structuredClone(before.payload);
          const example = menus.makeup.services[0];
          assert.ok(example);
          const privateRow = {
            ...example,
            id: "hidden-service",
            name: "Owner-only trial",
            isVisible: false,
          };
          menus.makeup.services = [privateRow, { ...example, isVisible: true }];
          menus.makeup.isVisible = true;
          menus.skin.isVisible = false;
          menus.skin.intro = "Owner-only skin guide copy";
          menus.hair.isVisible = true;
          menus.hair.services = [];
          menus.hair.inclusions = [];
          assert.equal((await save(before.version, menus)).status, 200);
          const publicMenus = await getPublicBeautyMenus();
          assert.deepEqual(
            publicMenus.map((c) => c.key),
            ["makeup", "hair"],
          );
          assert.deepEqual(publicMenus[0].services, [menus.makeup.services[1]]);
          assert.deepEqual(publicMenus[1].services, []);
          assert.deepEqual(publicMenus[1].inclusions, []);
          assert.doesNotMatch(JSON.stringify(publicMenus), /Owner-only/);
          assert.deepEqual((await snapshot()).payload, menus);
          const allHidden = structuredClone(menus);
          allHidden.makeup.isVisible = false;
          allHidden.hair.isVisible = false;
          assert.equal((await save(before.version + 1, allHidden)).status, 200);
          assert.deepEqual(await getPublicBeautyMenus(), []);
        },
      );
      await t.test(
        "invalid edits do not change the saved version or published payload",
        async () => {
          const before = await snapshot();
          assert.equal(
            (
              await save(before.version, {
                ...before.payload,
                unexpected: true,
              })
            ).status,
            400,
          );
          const invalid = structuredClone(before.payload);
          invalid.makeup.services[0].minPriceMinor = 5000;
          invalid.makeup.services[0].maxPriceMinor = 1000;
          assert.equal((await save(before.version, invalid)).status, 400);
          assert.deepEqual(await snapshot(), before);
        },
      );
      await t.test(
        "the editor can save all 150 services with multilingual copy",
        async () => {
          const before = await snapshot();
          const menus = getDefaultBeautyMenus();
          for (const category of Object.values(menus)) {
            category.services = Array.from({ length: 50 }, (_, i) => ({
              ...defaults.makeup.services[0],
              id: "service-" + i,
              speciality: "क".repeat(600),
            }));
          }
          assert.ok(Buffer.byteLength(JSON.stringify(menus)) > 256 * 1024);
          assert.equal((await save(before.version, menus)).status, 200);
          assert.deepEqual((await snapshot()).payload, menus);
          const oversized = { text: "x".repeat(1024 * 1024) };
          assert.equal((await save(before.version + 1, oversized)).status, 413);
        },
      );
      await t.test(
        "website settings and beauty menus have independent edit versions",
        async () => {
          const before = await snapshot();
          const url = origin + "/api/admin/workspace/website";
          const context = { params: Promise.resolve({ section: "website" }) };
          const response = await GET(
            new Request(url, { headers: { cookie } }),
            context,
          );
          assert.equal(response.status, 200);
          const [website] = (await response.json()).items;
          assert.equal(website.version, 0);
          const body = {
            action: "save",
            data: { version: 0, payload: website.payload },
          };
          assert.equal(
            (await POST(post(url, body, cookie), context)).status,
            200,
          );
          assert.equal(
            (await POST(post(url, body, cookie), context)).status,
            409,
          );
          assert.deepEqual(await snapshot(), before);
        },
      );
    } finally {
      if (mongoose.connection.name === database)
        await mongoose.connection.dropDatabase();
      await Promise.all([closeAuthClient(), mongoose.disconnect()]);
    }
  },
);
