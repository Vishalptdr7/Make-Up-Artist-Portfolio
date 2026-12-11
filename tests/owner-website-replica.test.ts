import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import mongoose from "mongoose";
import nextCache from "next/cache";
import { closeAuthClient, getAuth, makeAuth } from "../lib/auth";
import { connectDB } from "../lib/db/connect";
import { SiteContent } from "../lib/db/models";
import type { WebsiteSettings } from "../lib/catalog/website";
import { POST as authPost } from "../app/api/auth/[...all]/route";
import { GET as choices } from "../app/api/admin/choices/route";
import { POST as mediaSign } from "../app/api/admin/media-sign/route";

const origin = "http://localhost:3193";

function request(path: string, cookie = "", body?: unknown, from = origin) {
  const headers = new Headers();
  if (cookie) headers.set("Cookie", cookie);
  if (body === undefined) return new Request(origin + path, { headers });
  headers.set("Content-Type", "application/json");
  headers.set("Origin", from);
  return new Request(origin + path, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

async function provisionOwnerAndSignIn(email: string) {
  process.env.ADMIN_EMAIL = email;
  const password = randomBytes(24).toString("base64url");
  await makeAuth(true).api.signUpEmail({
    body: { name: "Studio artist", email, password },
  });
  const response = await authPost(
    request("/api/auth/sign-in/email", "", { email, password }),
  );
  assert.equal(response.status, 200);
  const cookie = response.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  assert.ok(cookie);
  return cookie;
}

test(
  "only the configured owner can publish website settings and managed content",
  { skip: !process.env.TEST_MONGODB_URI },
  async (t) => {
    const dbName = "atelier_owner_qa_" + randomBytes(8).toString("hex");
    const owner = "current@example.test";
    const previousOwner = "previous@example.test";
    Object.assign(process.env, {
      STUDIO_MODE: "development",
      MONGODB_URI: process.env.TEST_MONGODB_URI,
      MONGODB_DB: dbName,
      BETTER_AUTH_URL: origin,
      BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
      ADMIN_EMAIL: owner,
    });

    // Route handlers run outside the Next server. Model per-request cache misses
    // here, while keeping the real authorization, validation and database writes.
    t.mock.method(nextCache, "unstable_cache", (read: () => unknown) => read);
    const invalidations = t.mock.method(nextCache, "revalidateTag", () => {});
    t.mock.method(nextCache, "revalidatePath", () => {});
    const { GET, POST } =
      await import("../app/api/admin/workspace/[section]/route");
    const { getWebsite, getCatalog } = await import("../lib/catalog/read");
    const read = (section: string, cookie = "") =>
      GET(request("/api/admin/workspace/" + section, cookie), {
        params: Promise.resolve({ section }),
      });
    const write = (
      section: string,
      cookie: string,
      body: unknown,
      from = origin,
    ) =>
      POST(request("/api/admin/workspace/" + section, cookie, body, from), {
        params: Promise.resolve({ section }),
      });
    const saveWebsite = (version: number, payload: WebsiteSettings) => ({
      action: "save",
      data: { version, payload },
    });
    const faq = [
      { question: "May I visit the studio?", answer: "Yes, by appointment." },
    ];
    const saveFaq = {
      action: "save",
      data: { sectionKey: "faqs", payload: faq },
    };
    try {
      await connectDB();
      await SiteContent.init();
      await t.test(
        "the public authentication handler blocks self-registration",
        async () => {
          const response = await authPost(
            request("/api/auth/sign-up/email", "", {
              name: "Visitor",
              email: "guest@example.test",
              password: randomBytes(24).toString("hex"),
            }),
          );
          assert.ok(response.status >= 400 && response.status < 500);
          assert.equal(
            await mongoose.connection.collection("user").countDocuments(),
            0,
          );
        },
      );

      const formerSession = await provisionOwnerAndSignIn(previousOwner);
      const ownerSession = await provisionOwnerAndSignIn(owner);
      assert.equal(
        (
          await getAuth().api.getSession({
            headers: new Headers({ cookie: formerSession }),
          })
        )?.user.email,
        previousOwner,
        "the non-owner still has an authentic Better Auth session",
      );

      const defaults = await getWebsite();
      const updated = structuredClone(defaults);
      updated.brand.name = "The Ivory Studio";
      updated.hero.heading = "A look that feels like you";
      updated.palette.background = "#f8f6f0";

      await t.test(
        "anonymous visitors and sessions belonging to a different artist cannot use studio controls",
        async () => {
          for (const cookie of ["", formerSession]) {
            const responses = await Promise.all([
              read("website", cookie),
              read("inquiries", cookie),
              write("website", cookie, saveWebsite(0, updated)),
              write("content", cookie, saveFaq),
              choices(request("/api/admin/choices?kind=bookings", cookie)),
              mediaSign(
                request("/api/admin/media-sign", cookie, { kind: "image" }),
              ),
            ]);
            for (const response of responses) {
              assert.equal(response.status, 401);
              assert.match(
                response.headers.get("cache-control") || "",
                /no-store/,
              );
            }
          }
          const external = await write(
            "website",
            ownerSession,
            saveWebsite(0, updated),
            "https://elsewhere.example",
          );
          assert.equal(external.status, 403);
          assert.equal(await SiteContent.countDocuments(), 0);
        },
      );

      await t.test(
        "only the owner can move a look from draft into the public gallery and withdraw it again",
        async () => {
          const draft = {
            slug: "ceremony-in-rose",
            title: "Ceremony in Rose",
            caption: "Soft rose lips under natural light",
            media: { coverImageId: "/images/look-2.webp" },
            tags: [{ slug: "bridal", name: "Bridal", category: "occasion" }],
            products: [
              { brand: "Studio", productName: "Rose", category: "Lipstick" },
            ],
            stylingMins: 95,
            lightingType: "Daylight",
            isFeatured: false,
            displayOrder: 1,
            publishedAt: null,
          };
          const create = await write("portfolio", ownerSession, {
            action: "save",
            data: draft,
          });
          assert.equal(create.status, 200);
          async function ownerRecord() {
            const listing = await read("portfolio", ownerSession);
            assert.equal(listing.status, 200);
            const item = (await listing.json()).items.find(
              (look: { slug: string }) => look.slug === draft.slug,
            );
            assert.ok(item?._id);
            assert.ok(item.updatedAt);
            return item as {
              _id: string;
              publishedAt: string | null;
              updatedAt: string;
            };
          }
          const item = await ownerRecord();
          assert.equal(item.publishedAt, null);
          const visible = async () =>
            (await getCatalog()).looks.filter(
              (look) => look.slug === draft.slug,
            );
          const publish = {
            action: "save",
            id: item._id,
            publication: "publish",
            expectedUpdatedAt: item.updatedAt,
            data: draft,
          };
          assert.deepEqual(await visible(), []);
          for (const cookie of ["", formerSession]) {
            assert.equal(
              (await write("portfolio", cookie, publish)).status,
              401,
            );
          }
          assert.deepEqual(await visible(), []);
          const before = invalidations.mock.callCount();
          const started = Date.now();
          const publication = await write("portfolio", ownerSession, publish);
          assert.equal(publication.status, 200);
          const receipt = await publication.json();
          assert.equal(receipt.slug, draft.slug);
          assert.ok(
            invalidations.mock.calls
              .slice(before)
              .some((call) => call.arguments[0] === "portfolio"),
          );
          const published = await visible();
          assert.equal(published.length, 1);
          assert.equal(published[0].id, item._id);
          assert.equal(published[0].title, draft.title);
          assert.deepEqual(published[0].media, draft.media);
          assert.deepEqual(published[0].tags, draft.tags);
          assert.deepEqual(published[0].products, draft.products);
          const live = await ownerRecord();
          assert.ok(live.publishedAt);
          assert.equal(receipt.publishedAt, live.publishedAt);
          assert.ok(new Date(live.publishedAt).getTime() >= started);
          assert.ok(new Date(live.publishedAt).getTime() <= Date.now());
          const stale = await write("portfolio", ownerSession, {
            ...publish,
            publication: "draft",
          });
          assert.equal(stale.status, 409);
          assert.equal((await visible()).length, 1);

          const edited = await write("portfolio", ownerSession, {
            ...publish,
            publication: "preserve",
            expectedUpdatedAt: live.updatedAt,
            data: { ...draft, caption: "Pink under daylight" },
          });
          assert.equal(edited.status, 200);
          assert.equal((await visible())[0].caption, "Pink under daylight");
          const revised = await ownerRecord();
          assert.equal(revised.publishedAt, live.publishedAt);
          const withdraw = await write("portfolio", ownerSession, {
            ...publish,
            publication: "draft",
            expectedUpdatedAt: revised.updatedAt,
          });
          assert.equal(withdraw.status, 200);
          assert.deepEqual(await visible(), []);
          assert.equal((await ownerRecord()).publishedAt, null);
          const legacySave = await write("portfolio", ownerSession, {
            action: "save",
            id: item._id,
            data: { ...draft, publishedAt: live.publishedAt },
          });
          assert.equal(legacySave.status, 200);
          assert.equal((await visible())[0].id, item._id);
        },
      );
      await t.test(
        "the owner can publish settings and FAQs through the studio, and public readers see both",
        async () => {
          const before = await read("website", ownerSession);
          assert.equal(before.status, 200);
          const initial = (await before.json()).items[0];
          assert.equal(initial.version, 0);
          assert.deepEqual(initial.payload, defaults);
          const saved = await write(
            "website",
            ownerSession,
            saveWebsite(initial.version, updated),
          );
          assert.equal(saved.status, 200);
          assert.deepEqual(await saved.json(), { ok: true, version: 1 });
          assert.equal(
            (await write("content", ownerSession, saveFaq)).status,
            200,
          );
          const persisted = await SiteContent.findOne({
            sectionKey: "website",
          }).lean();
          assert.deepEqual(persisted?.payload, updated);
          assert.deepEqual(await getWebsite(), updated);
          assert.deepEqual((await getCatalog()).faqs, faq);
          const existingFaq = await SiteContent.findOne({
            sectionKey: "faqs",
          }).orFail();
          const revisedFaq = [
            { ...faq[0], answer: "Yes, on weekdays by appointment." },
          ];
          const edited = await write("content", ownerSession, {
            action: "save",
            id: String(existingFaq._id),
            data: { sectionKey: "faqs", payload: revisedFaq },
          });
          assert.equal(edited.status, 200);
          assert.deepEqual((await getCatalog()).faqs, revisedFaq);
          const again = await read("website", ownerSession);
          assert.deepEqual((await again.json()).items[0].payload, updated);
        },
      );

      await t.test(
        "invalid link and palette controls are rejected without changing published content",
        async () => {
          const badLink = structuredClone(updated);
          badLink.hero.primary.href = "javascript:";
          const badColor = structuredClone(updated);
          badColor.palette.background = "#fff; color:blue";
          for (const invalid of [badLink, badColor]) {
            const result = await write(
              "website",
              ownerSession,
              saveWebsite(1, invalid),
            );
            assert.equal(result.status, 400);
          }
          assert.deepEqual(await getWebsite(), updated);
        },
      );

      await t.test(
        "two edits based on one version produce a single committed winner",
        async () => {
          const alternatives = ["A winter edit", "A summer edit"].map(
            (heading) => {
              const next = structuredClone(updated);
              next.hero.heading = heading;
              return next;
            },
          );
          const results = await Promise.all(
            alternatives.map((payload) =>
              write("website", ownerSession, saveWebsite(1, payload)),
            ),
          );
          assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
          const winner =
            alternatives[results.findIndex((r) => r.status === 200)];
          const publicSettings = await getWebsite();
          assert.deepEqual(publicSettings, winner);
          const snapshot = (await (await read("website", ownerSession)).json())
            .items[0];
          assert.equal(snapshot.version, 2);
          assert.deepEqual(snapshot.payload, winner);
          assert.equal(
            await SiteContent.countDocuments({ sectionKey: "website" }),
            1,
          );
        },
      );
      await t.test("owner controls map, homepage order, gallery visibility and linked look renames", async () => {
        const data = {
          slug: "portrait", title: "Portrait", caption: "", lightingType: "Daylight",
          media: { coverImageId: "/images/look-2.webp", beforeImageId: "/images/before.webp", afterImageId: "/images/after.webp" },
          tags: [], products: [], stylingMins: 45, displayOrder: 0, isFeatured: false, publishedAt: null,
        };
        assert.equal((await write("portfolio", ownerSession, {action:"save", publication:"publish", data})).status, 200);
        const look = (await getCatalog()).looks.find(item => item.slug === data.slug)!;
        const website = await getWebsite();
        website.brand.mapUrl = "https://maps.example.test/studio";
        website.sections.transformations.visible = false;
        website.sections.transformations.title = "Our clients";
        website.hero.slides = [{lookSlug:data.slug, caption:"Signature", alt:"Portrait"}];
        website.comparisonLookSlug = data.slug;
        website.sectionOrder.reverse();
        website.navigation.booking.label = "";
        const publish = (payload: WebsiteSettings) => write("website", ownerSession, saveWebsite(2,payload));
        assert.equal((await publish({...website, brand:{...website.brand,mapUrl:"invalid"}})).status,400);
        assert.equal((await publish({...website, sectionOrder:website.sectionOrder.slice(1)})).status,400);
        assert.equal((await publish(website)).status,200);
        assert.deepEqual(await getWebsite(),website);
        const gallery = await import("../app/api/transformations/route");
        assert.equal((await gallery.GET(request("/api/transformations"))).status,404);
        assert.equal((await write("portfolio",ownerSession,{action:"save",id:look.id,publication:"preserve",data:{...data,slug:"new-portrait"}})).status,200);
        const renamed = await getWebsite();
        assert.equal(renamed.hero.slides[0].lookSlug,"new-portrait");
        assert.equal(renamed.comparisonLookSlug,"new-portrait");
        assert.equal((await write("website",ownerSession,saveWebsite(3,website))).status,409);
        assert.equal((await write("portfolio",ownerSession,{action:"delete",id:look.id})).status,200);
        assert.deepEqual((await getWebsite()).hero.slides,[]);
        assert.equal((await getWebsite()).comparisonLookSlug,"");
      });
      await t.test("reviews can be ordered, unlinked, unpublished and removed", async () => {
        const data = {clientName:"A",eventLabel:"Wedding",rating:5,reviewText:"Lovely",isPublished:true,isVerified:false,displayOrder:2};
        const save = (payload:object,id?:string) => write("reviews",ownerSession,{action:"save",data:payload,id});
        assert.equal((await save({...data,isVerified:true})).status,400);
        assert.equal((await save(data)).status,200);
        assert.equal((await save({...data,clientName:"B",displayOrder:1})).status,200);
        const listed = (await (await read("reviews",ownerSession)).json()).items;
        assert.deepEqual(listed.map((v:{clientName:string})=>v.clientName),["B","A"]);
        assert.deepEqual((await getCatalog()).reviews.map(v=>v.clientName),["B","A"]);
        assert.equal((await save({...data,bookingId:"",portfolioItemId:"",isPublished:false},listed[1]._id)).status,200);
        assert.deepEqual((await getCatalog()).reviews.map(v=>v.clientName),["B"]);
        assert.equal((await write("reviews",ownerSession,{action:"delete",id:listed[0]._id})).status,200);
        assert.deepEqual((await getCatalog()).reviews,[]);
      });
      await t.test(
        "public reads ignore unknown fields and fall back safely for invalid stored controls",
        async () => {
          const record = { sectionKey: "website" };
          await SiteContent.updateOne(record, {
            $set: { "payload.brand.internalNote": "test-only private value" },
          });
          assert.equal(
            Object.hasOwn((await getWebsite()).brand, "internalNote"),
            false,
          );
          await SiteContent.updateOne(record, {
            $set: { "payload.hero.primary.href": "data:,unsupported" },
          });
          const safe = await getWebsite();
          assert.equal(safe.hero.primary.href, defaults.hero.primary.href);
        },
      );
    } finally {
      if (mongoose.connection.name === dbName)
        await mongoose.connection.dropDatabase();
      await Promise.all([closeAuthClient(), mongoose.disconnect()]);
    }
  },
);
