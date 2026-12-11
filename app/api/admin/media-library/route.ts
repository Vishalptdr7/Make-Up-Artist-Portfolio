import { z } from "zod";
import { errorResponse, jsonBody, privateJson, requireAdmin, sameOrigin } from "@/lib/admin/http";
import { retireUpload, unusedUploads, uploadId } from "@/lib/admin/managed-media";

export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    return privateJson({ items: await unusedUploads() });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await requireAdmin(request);
    const { id } = z.strictObject({ id: uploadId, confirm: z.literal(true) }).parse(await jsonBody(request));
    await retireUpload(id);
    return privateJson({ removed: true });
  } catch (error) {
    return errorResponse(error);
  }
}
