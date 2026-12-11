import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { registerUpload } from "@/lib/admin/managed-media";
import { localMediaEnabled } from "@/lib/integrations/local-studio-media";
import {
  requireAdmin,
  sameOrigin,
  privateJson,
  errorResponse,
  RequestError,
  jsonBody,
} from "@/lib/admin/http";
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await requireAdmin(request);
    const { kind } = z
      .object({ kind: z.enum(["image", "video"]) })
      .strict()
      .parse(await jsonBody(request));
    const {
      CLOUDINARY_CLOUD_NAME: cloud,
      CLOUDINARY_API_KEY: apiKey,
      CLOUDINARY_API_SECRET: secret,
    } = process.env;
    if (localMediaEnabled()) return privateJson({ localUpload: true, url: "/api/admin/local-media" });
    if (!cloud || !apiKey || !secret)
      throw new RequestError(503, "Cloudinary has not been configured.");
    const params = {
      allowed_formats:
        kind === "video" ? "mp4,webm,mov" : "jpg,jpeg,png,webp,avif",
      overwrite: "false",
      public_id: "atelier/portfolio/" + randomBytes(16).toString("hex"),
      timestamp: String(Math.floor(Date.now() / 1000)),
    };
    await registerUpload(params.public_id, kind);
    const canonical = Object.entries(params)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => k + "=" + v)
      .join("&");
    return privateJson({
      url:
        "https://api.cloudinary.com/v1_1/" +
        encodeURIComponent(cloud) +
        "/" +
        kind +
        "/upload",
      fields: {
        ...params,
        api_key: apiKey,
        signature: createHash("sha256")
          .update(canonical + secret)
          .digest("hex"),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
