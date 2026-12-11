import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { connectDB } from "../lib/db/connect";
import { SiteContent, ClientLook, PortfolioItem, Credential } from "../lib/db/models";
import { registerUpload, retireUpload, unusedUploads, withMediaPins } from "../lib/admin/managed-media";
import { GET, POST } from "../app/api/admin/media-library/route";

test("only a signed-in owner can open the media cleanup controls", async () => {
  const url = "https://studio.example.test/api/admin/media-library";
  assert.equal((await GET(new Request(url))).status, 401);
  assert.equal((await POST(new Request(url, { method: "POST" }))).status, 401);
});

test("media cleanup preserves shared, legacy, pending and draft assets", { skip: !process.env.TEST_MONGODB_URI }, async t => {
  Object.assign(process.env, {
    STUDIO_MODE: "development", MONGODB_URI: process.env.TEST_MONGODB_URI,
    MONGODB_DB: "media_test_" + randomUUID().replaceAll("-", ""),
    CLOUDINARY_CLOUD_NAME: "fixture", CLOUDINARY_API_KEY: "fixture", CLOUDINARY_API_SECRET: "fixture",
  });
  const db = await connectDB();
  const uploads = db.connection.db!.collection<{_id:string;created:Date}>("manageduploads");
  const id = "atelier/portfolio/" + "a".repeat(32);
  const old = "atelier/portfolio/" + "b".repeat(32);
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.match(url, /fixture\/image\/destroy$/);
    assert.equal((init.body as URLSearchParams).get("public_id"), id);
    assert.equal((init.body as URLSearchParams).get("invalidate"), "true");
    calls++;
    return calls === 1 ? new Response(null, {status: 500}) : Response.json({result:"ok"});
  });
  try {
    await registerUpload(id, "image");
    assert.deepEqual(await unusedUploads(), []);
    await assert.rejects(retireUpload(id));
    await uploads.updateOne({_id:id},{$set:{created:new Date(0)}});
    await assert.rejects(retireUpload(old));
    await assert.rejects(retireUpload("/images/sample.webp"));
    await withMediaPins({imageId:id}, async () => {
      await assert.rejects(retireUpload(id));
      await ClientLook.create({title:"Draft",before:old,after:[id],visible:false,displayOrder:0});
    });
    await Credential.create({title:"Draft",kind:"certificate",imageId:id,isPublished:false});
    await SiteContent.create({sectionKey:"website",payload:{brand:{logoImageId:id}}});
    const look = await PortfolioItem.create({slug:"media",title:"Look",stylingMins:30,media:{coverImageId:old,beforeImageId:old,afterImageId:id,videoReelId:old}});
    await ClientLook.deleteMany({});
    await assert.rejects(retireUpload(id));
    await Credential.deleteMany({});
    await assert.rejects(retireUpload(id));
    await SiteContent.deleteMany({});
    await assert.rejects(retireUpload(id));
    await PortfolioItem.findByIdAndUpdate(look._id,{$set:{media:{coverImageId:old}}});
    assert.deepEqual((await PortfolioItem.findById(look._id).lean())?.media,{coverImageId:old});
    assert.equal((await unusedUploads())[0]?.id,id);
    assert.equal(calls,0);
    await assert.rejects(retireUpload(id));
    await assert.rejects(withMediaPins({before:id},async()=>{}));
    await retireUpload(id);
    assert.deepEqual(await unusedUploads(),[]);
    await assert.rejects(withMediaPins({after:[id]},async()=>{}));
    await assert.rejects(retireUpload(id));
    assert.equal(calls,2);
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});


