import { studioOrigins } from "../runtime/hosting";
import { privateStorageEnabled } from "../runtime/config";
import {
  createHmac,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
  CopyObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { z } from "zod";
import { RequestError } from "@/lib/admin/http";

const accepted = z.enum([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);
export const uploadSchema = z
  .object({
    fileName: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .regex(/^[^/\\\u0000-\u001f\u007f]+$/),
    size: z
      .number()
      .int()
      .min(1)
      .max(5 * 1024 * 1024),
    contentType: accepted,
  })
  .strict();
const ticketSchema = uploadSchema.extend({
  owner: z.string(),
  id: z.string().regex(/^[a-f0-9]{32}$/),
  kind: z.enum(["moodboards", "contracts"]),
  exp: z.number().int(),
});
type Ticket = z.infer<typeof ticketSchema>;
export { privateStorageEnabled };
export function requirePrivateStorage() {
  if (!privateStorageEnabled())
    throw new RequestError(404, "Private file storage is disabled.");
}

const bucket = () => {
  if (!process.env.R2_BUCKET)
    throw new RequestError(503, "Private storage is unavailable.");
  return process.env.R2_BUCKET;
};
let cached: S3Client | undefined;
function r2() {
  requirePrivateStorage();
  const {
    R2_ACCOUNT_ID: account,
    R2_ACCESS_KEY_ID: key,
    R2_SECRET_ACCESS_KEY: secret,
  } = process.env;
  if (!account || !key || !secret)
    throw new RequestError(503, "Private storage is unavailable.");
  return (cached ??= new S3Client({
    region: "auto",
    endpoint: "https://" + account + ".r2.cloudflarestorage.com",
    credentials: { accessKeyId: key, secretAccessKey: secret },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  }));
}
const cookie = "atelier_upload";
export const newUploadScope = () => randomBytes(32).toString("hex");
export function uploadScope(request: Request) {
  const entry = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith(cookie + "="));
  const value = entry?.slice(cookie.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : null;
}
export function scopeCookie(scope: string, request: Request) {
  const secure = (studioOrigins().auth || request.url).startsWith(
    "https://",
  )
    ? "; Secure"
    : "";
  return (
    cookie +
    "=" +
    scope +
    "; HttpOnly; SameSite=Strict; Max-Age=86400; Path=/api" +
    secure
  );
}
export const scopeId = (scope: string) =>
  createHash("sha256").update(scope).digest("hex");
function sign(value: string) {
  if (
    !process.env.BETTER_AUTH_SECRET ||
    process.env.BETTER_AUTH_SECRET.length < 32
  )
    throw new RequestError(503, "Private storage is unavailable.");
  return createHmac("sha256", process.env.BETTER_AUTH_SECRET)
    .update("r2-ticket/v1:" + value)
    .digest("base64url");
}
function readTicket(encoded: string, owner: string, kind: Ticket["kind"]) {
  const [data, signature, ...extra] = encoded.split(".");
  const expected = Buffer.from(sign(data || ""));
  const given = Buffer.from(signature || "");
  if (
    extra.length ||
    expected.length !== given.length ||
    !timingSafeEqual(expected, given)
  )
    throw new RequestError(400, "Invalid upload ticket.");
  const ticket = ticketSchema.parse(
    JSON.parse(Buffer.from(data, "base64url").toString()),
  );
  if (
    ticket.exp <= Date.now() ||
    ticket.kind !== kind ||
    ticket.owner !== owner
  )
    throw new RequestError(
      400,
      "The upload ticket expired or belongs to another form.",
    );
  return ticket;
}
const tempKey = (t: Ticket) => "staging/" + t.kind + "/" + t.owner + "/" + t.id;
const suffix = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
const signatureForKey = (path: string) =>
  createHash("sha256").update(sign(path)).digest("hex").slice(0, 32);
function finalKey(t: Ticket) {
  const prefix = t.kind + "/" + t.owner + "/" + randomBytes(16).toString("hex");
  const extension = suffix[t.contentType];
  return (
    prefix + "-" + signatureForKey(prefix + "." + extension) + "." + extension
  );
}
// content-length is supplied automatically by the browser for File bodies. The
// signature binds it to the vetted size, and promotion checks actual R2 bytes.
export async function mintUpload(
  input: z.infer<typeof uploadSchema>,
  owner: string,
  kind: Ticket["kind"],
) {
  const obj = uploadSchema.parse(input);
  if ((kind === "contracts") !== (obj.contentType === "application/pdf"))
    throw new RequestError(400, "Unsupported file type.");
  const ticket: Ticket = {
    ...obj,
    owner,
    kind,
    id: randomBytes(16).toString("hex"),
    exp: Date.now() + 10 * 60_000,
  };
  const encoded = Buffer.from(JSON.stringify(ticket)).toString("base64url");
  const url = await getSignedUrl(
    r2(),
    new PutObjectCommand({
      Bucket: bucket(),
      Key: tempKey(ticket),
      ContentType: ticket.contentType,
      ContentLength: ticket.size,
    }),
    {
      expiresIn: 300,
      signableHeaders: new Set(["content-type", "content-length"]),
    },
  );
  return {
    url,
    headers: { "Content-Type": ticket.contentType },
    ticket: encoded + "." + sign(encoded),
  };
}
export function matchesMagic(type: string, buf: Uint8Array) {
  const bytes = Buffer.from(buf);
  if (type === "image/jpeg")
    return bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
  if (type === "image/png")
    return bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (type === "image/webp")
    return (
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP"
    );
  return (
    type === "application/pdf" && bytes.toString("ascii", 0, 5) === "%PDF-"
  );
}
export async function finishUpload(
  ticketString: string,
  owner: string,
  kind: Ticket["kind"],
) {
  requirePrivateStorage();
  const t = readTicket(ticketString, owner, kind);
  const Bucket = bucket(),
    Key = tempKey(t);
  const result = await r2().send(new HeadObjectCommand({ Bucket, Key }));
  if (
    result.ContentLength !== t.size ||
    result.ContentType !== t.contentType ||
    !result.ETag
  )
    throw new RequestError(
      400,
      "The uploaded file did not match its declared size or type.",
    );
  const file = await r2().send(
    new GetObjectCommand({
      Bucket,
      Key,
      Range: "bytes=0-15",
      IfMatch: result.ETag,
    }),
  );
  if (
    !file.Body ||
    !matchesMagic(t.contentType, await file.Body.transformToByteArray())
  )
    throw new RequestError(
      400,
      "File contents did not match the selected format.",
    );
  // A signed PUT can be reused. Bind the copy to the exact version we inspected.
  const storageKey = finalKey(t);
  await r2().send(
    new CopyObjectCommand({
      Bucket,
      Key: storageKey,
      CopySource: Bucket + "/" + Key,
      CopySourceIfMatch: result.ETag,
    }),
  );
  await r2()
    .send(new DeleteObjectCommand({ Bucket, Key }))
    .catch(() => undefined);
  return { storageKey, fileName: t.fileName };
}
export function assertMoodboardOwnership(
  request: Request,
  refs: { storageKey: string; fileName: string }[],
) {
  if (!refs.length) return;
  if (!privateStorageEnabled())
    throw new RequestError(400, "Remove attachments before sending this inquiry.");
  const scope = uploadScope(request);
  if (
    !scope ||
    refs.length > 3 ||
    new Set(refs.map((r) => r.storageKey)).size !== refs.length
  )
    throw new RequestError(
      400,
      "Select at most three distinct images from this form.",
    );
  const pattern = new RegExp(
    "^(moodboards/" +
      scopeId(scope) +
      "/[a-f0-9]{32})-([a-f0-9]{32})\\.(jpg|png|webp)$",
  );
  for (const ref of refs) {
    const parts = pattern.exec(ref.storageKey);
    if (
      !parts ||
      !timingSafeEqual(
        Buffer.from(parts[2]),
        Buffer.from(signatureForKey(parts[1] + "." + parts[3])),
      )
    )
      throw new RequestError(400, "An image does not belong to this form.");
  }
}
export async function privateReadUrl(key: string, download = false) {
  if (
    !/^(moodboards|contracts)\/[a-f0-9]+\/[a-f0-9]{32}-[a-f0-9]{32}\.(jpg|png|webp|pdf)$/.test(
      key,
    )
  )
    throw new RequestError(400, "Invalid private attachment.");
  return getSignedUrl(
    r2(),
    new GetObjectCommand({
      Bucket: bucket(),
      Key: key,
      ResponseContentDisposition: download
        ? 'attachment; filename="signed-contract.pdf"'
        : "inline",
    }),
    { expiresIn: 90 },
  );
}
