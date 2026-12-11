import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { connectDB } from "../db/connect";
import { ClientLook, Credential, PortfolioItem, SiteContent, InstagramCache } from "../db/models";
import { RequestError } from "./http";

const managed = /atelier\/portfolio\/[a-f0-9]{32}/g;
export const uploadId = z.string().regex(/^atelier\/portfolio\/[a-f0-9]{32}$/);
type Upload = {
  _id: string;
  cloud: string;
  kind: "image" | "video";
  created: Date;
  state: "active" | "checking" | "retiring" | "deleted";
  writers: string[];
};

async function collection() {
  const db = await connectDB();
  return db.connection.db!.collection<Upload>("manageduploads");
}

function credentials() {
  const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: key, CLOUDINARY_API_SECRET: secret } = process.env;
  if (!cloud || !key || !secret) throw new RequestError(409, "Connect Cloudinary to manage uploaded files.");
  return { cloud, key, secret };
}

// Track only newly issued, random studio upload IDs. Previously imported files,
// shared Cloudinary folders and bundled assets are never eligible by name alone.
export async function registerUpload(id: string, kind: Upload["kind"]) {
  const { cloud } = credentials();
  await (await collection()).insertOne({
    _id: uploadId.parse(id), cloud, kind, created: new Date(), state: "active", writers: [],
  });
}

function ids(value: unknown) {
  return [...new Set(JSON.stringify(value ?? null).match(managed) ?? [])];
}

// Pin uploads while a dashboard save is in flight. Cleanup cannot claim a pinned
// record. Interrupted saves conservatively retain their files for manual review.
export async function withMediaPins<T>(body: unknown, save: () => Promise<T>): Promise<T> {
  const names = ids(body);
  if (!names.length) return save();
  const uploads = await collection();
  const writer = randomUUID();
  const filter = { _id: { $in: names } };
  try {
    await uploads.updateMany({ ...filter, state: "active" }, { $addToSet: { writers: writer } });
    // A cleanup that found a reference can revert checking → active between
    // these two operations. Require this save's actual pin on every tracked ID.
    if (await uploads.findOne({ ...filter, $or: [
      { state: { $ne: "active" } }, { writers: { $nin: [writer] } },
    ] }))
      throw new RequestError(409, "An attached upload was removed. Choose a new file and save again.");
    return await save();
  } finally {
    await uploads.updateMany({ ...filter, writers: writer }, { $pull: { writers: writer } });
  }
}

async function references() {
  const used = new Set<string>();
  // Include unpublished content, archived looks, shared service images, brand
  // settings and cached links. Stream larger galleries rather than loading files.
  for (const source of [
    PortfolioItem.find().select("media").lean().cursor(),
    Credential.find().select("imageId").lean().cursor(),
    ClientLook.find().select("before after").lean().cursor(),
    SiteContent.find().select("payload").lean().cursor(),
    InstagramCache.find().select("mediaUrl").lean().cursor(),
  ]) {
    for await (const row of source) for (const id of ids(row)) used.add(id);
  }
  return used;
}

// Allow the signed upload grant to expire and give the owner time to save drafts.
function eligible() {
  return {
    cloud: credentials().cloud,
    created: { $lte: new Date(Date.now() - 2 * 60 * 60 * 1000) },
    state: { $in: ["active" as const, "retiring" as const] },
    writers: { $size: 0 },
  };
}

export async function unusedUploads() {
  const uploads = await collection();
  const used = await references();
  const items = [];
  for await (const row of uploads.find(eligible()).sort({ created: 1 })) {
    if (!used.has(row._id)) items.push({ id: row._id, kind: row.kind, created: row.created });
    if (items.length === 24) break;
  }
  return items;
}

export async function retireUpload(id: string) {
  const { cloud, key, secret } = credentials();
  const uploads = await collection();
  const filter = { _id: uploadId.parse(id), ...eligible() };
  const item = await uploads.findOneAndUpdate(filter, { $set: { state: "checking" } });
  if (!item) throw new RequestError(409, "This file is in use or unavailable for cleanup.");
  // Check again under an exclusive claim. Restore the previous state only if
  // this attempt has not contacted Cloudinary yet.
  try {
    if ((await references()).has(id)) throw new RequestError(409, "This file is still in use.");
  } catch (error) {
    await uploads.updateOne({ _id: id, state: "checking" }, { $set: { state: item.state } });
    throw error;
  }
  await uploads.updateOne({ _id: id }, { $set: { state: "retiring" } });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHash("sha256")
    .update("invalidate=true&public_id=" + id + "&timestamp=" + timestamp + secret).digest("hex");
  // Keep a tombstone even after success. A stale tab must never restore a deleted
  // reference. A timeout leaves the claim retryable, including a provider 404 result.
  try {
    const response = await fetch("https://api.cloudinary.com/v1_1/" + encodeURIComponent(cloud) + "/" + item.kind + "/destroy", {
      method: "POST", signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ public_id: id, invalidate: "true", timestamp, api_key: key, signature }),
    });
    const result = await response.json();
    if (!response.ok || !["ok", "not found"].includes(result.result)) throw new Error();
  } catch {
    throw new RequestError(409, "Cloudinary did not confirm removal. Refresh and retry this file.");
  }
  await uploads.updateOne({ _id: id }, { $set: { state: "deleted" } });
}
