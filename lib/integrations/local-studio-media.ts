import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import sharp from "sharp";
import { connectDB } from "../db/connect";
import { RequestError } from "../admin/http";
import { studioMode } from "../runtime/config";
import { readBody } from "../booking/http";

export function localMediaEnabled() {
  return studioMode() === "development" && !process.env.CLOUDINARY_CLOUD_NAME &&
    !process.env.CLOUDINARY_API_SECRET && !process.env.CLOUDINARY_API_KEY;
}
async function bucket() {
  const connection = await connectDB();
  return new mongoose.mongo.GridFSBucket(connection.connection.db!, { bucketName: "studio_media" });
}
export async function saveLocalMedia(request: Request) {
  if (!localMediaEnabled()) throw new RequestError(404, "Local uploads are unavailable.");
  const kind = request.headers.get("x-media-kind");
  if (kind !== "image" && kind !== "video") throw new RequestError(400, "Choose an image or video.");
  const limit = (kind === "image" ? 20 : 60) * 1024 * 1024;
  if (Number(request.headers.get("content-length")) > limit) throw new RequestError(413, "This file is too large.");
  let bytes: Buffer = await readBody(request, limit);
  let ext: string;
  if (kind === "image") {
    try {
      const image = sharp(bytes, { limitInputPixels: 50_000_000, failOn: "error" });
      if (!["png", "jpeg", "webp", "heif", "avif"].includes((await image.metadata()).format || "")) throw new Error();
      bytes = await image.rotate().resize({ width: 3200, height: 3200, fit: "inside", withoutEnlargement: true }).webp({ quality: 90 }).toBuffer();
    } catch { throw new RequestError(400, "Choose a valid JPEG, PNG, WebP or AVIF image up to 50 megapixels."); }
    ext = "webp";
  } else if (bytes.toString("ascii", 4, 8) === "ftyp" && request.headers.get("content-type") === "video/mp4") {
    ext = "mp4";
  } else if (bytes.subarray(0, 4).toString("hex") === "1a45dfa3" && request.headers.get("content-type") === "video/webm") {
    ext = "webm";
  } else throw new RequestError(415, "Choose an MP4 or WebM reel.");
  const name = randomBytes(16).toString("hex") + "." + ext;
  const store = await bucket();
  await pipeline(Readable.from([bytes]), store.openUploadStream(name));
  return { public_id: "/studio-assets/" + name, resource_type: kind };
}

export async function serveLocalMedia(name: string, request: Request) {
  const match = /^([a-f\d]{32})\.(mp4|webm|webp)$/.exec(name);
  if (studioMode() !== "development" || !match) return new Response(null, { status: 404 });
  const store = await bucket();
  const file = await store.find({ filename: name }).limit(1).next();
  if (!file) return new Response(null, { status: 404 });
  const headers = new Headers({
    "Content-Type": match[2] === "webp" ? "image/webp" : "video/" + match[2],
    "Cache-Control": "public, max-age=31536000, immutable", "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
  });
  const range = request.headers.get("range");
  let start = 0, end = file.length - 1;
  if (range) {
    const parsed = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!parsed || (!parsed[1] && !parsed[2])) {
      return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + file.length } });
    }
    if (parsed[1]) {
      start = Number(parsed[1]); end = parsed[2] ? Math.min(end, Number(parsed[2])) : end;
    } else start = Math.max(0, file.length - Number(parsed[2]));
    if (start > end || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
      return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + file.length } });
    }
    headers.set("Content-Range", `bytes ${start}-${end}/${file.length}`);
  }
  headers.set("Content-Length", String(end - start + 1));
  const status = range ? 206 : 200;
  if (request.method === "HEAD") return new Response(null, { status, headers });
  const stream = store.openDownloadStream(file._id, { start, end: end + 1 });
  return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { status, headers });
}
