import { clientIpHeader, studioOrigins } from "../runtime/hosting";
import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { ZodError } from "zod";
import { connectDB } from "../db/connect";
import { RateWindow } from "../db/models";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const slotConflict = () =>
  new ApiError(409, "This date slot is currently reserved or booked");
export const isDuplicate = (error: unknown) =>
  !!error &&
  typeof error === "object" &&
  "code" in error &&
  error.code === 11000;
export function requiredEnv(key: string) {
  const value = key === "APP_URL" ? studioOrigins().app : process.env[key];
  if (!value)
    throw new ApiError(503, "This studio service has not been configured yet.");
  return value;
}
export async function readBody(request: Request, limit = 32768) {
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "A request body is required.");
  let size = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new ApiError(413, "Request is too large.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
export function parseJson(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    throw new ApiError(400, "Invalid JSON.");
  }
}
export function errorResponse(error: unknown) {
  if (error instanceof ZodError)
    return Response.json(
      {
        error: "Please check the form.",
        issues: error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 },
    );
  if (error instanceof ApiError)
    return Response.json({ error: error.message }, { status: error.status });
  if (
    error &&
    typeof error === "object" &&
    "status" in error &&
    error.status === 400
  ) {
    return Response.json(
      { error: "Invalid or incomplete file upload." },
      { status: 400 },
    );
  }
  console.error(
    "Studio request failed",
    error instanceof Error ? error.name : "UnknownError",
  );
  return Response.json(
    {
      error: "The studio service is temporarily unavailable. Please try again.",
    },
    { status: 503 },
  );
}
export function verifyCron(request: Request) {
  const secret = requiredEnv("CRON_SECRET");
  const read = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + secret);
  if (read.length !== expected.length || !timingSafeEqual(read, expected))
    throw new ApiError(401, "Unauthorized.");
}
export async function limitPublic(
  request: Request,
  kind: string,
  maximum: number,
) {
  await connectDB();
  const header = clientIpHeader();
  const candidate = header ? request.headers.get(header)?.trim() : "";
  const ip = candidate && isIP(candidate) ? candidate : "shared";
  const window = Math.floor(Date.now() / 600000);
  const key = createHash("sha256")
    .update([kind, ip, window].join("|"))
    .digest("hex");
  let count;
  try {
    count = await RateWindow.findOneAndUpdate(
      { _id: key },
      {
        $inc: { hits: 1 },
        $setOnInsert: { expiresAt: new Date((window + 1) * 600000) },
      },
      { upsert: true, returnDocument: "after" },
    );
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    count = await RateWindow.findOneAndUpdate(
      { _id: key },
      { $inc: { hits: 1 } },
      { returnDocument: "after" },
    );
  }
  if (!count || count.hits > maximum)
    throw new ApiError(
      429,
      "Too many requests. Please try again in ten minutes.",
    );
}
