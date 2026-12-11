import {
  createHash,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { Booking } from "../db/models";
import { connectDB } from "../db/connect";
import { requiredEnv } from "./http";

export const makePortalToken = () => randomBytes(32).toString("hex");
export const hashPortalToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export async function getPortalBooking(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  await connectDB();
  return Booking.findOne({
    portalTokenHash: hashPortalToken(token),
    status: { $in: ["confirmed", "completed"] },
  });
}
function key() {
  const secret = requiredEnv("PORTAL_DELIVERY_SECRET");
  if (secret.length < 32)
    throw new Error("Portal delivery secret must be at least 32 characters.");
  return createHash("sha256").update(secret).digest();
}
export function sealToken(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), ciphertext]
    .map((part) => part.toString("base64url"))
    .join(".");
}
export function unsealToken(sealed: string) {
  const [iv, tag, body] = sealed
    .split(".")
    .map((part) => Buffer.from(part, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString();
}
