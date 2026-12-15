import {
  mintUpload,
  newUploadScope,
  requirePrivateStorage,
  scopeCookie,
  scopeId,
  uploadSchema,
  uploadScope,
} from "@/lib/integrations/r2";
import { limitPublic } from "@/lib/booking/http";
import { sameOrigin, errorResponse, jsonBody } from "@/lib/admin/http";
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    requirePrivateStorage();
    const input = uploadSchema.parse(await jsonBody(request));
    await limitPublic(request, "moodboard", 12);
    const scope = uploadScope(request) ?? newUploadScope();
    const signed = await mintUpload(input, scopeId(scope), "moodboards");
    return Response.json(signed, {
      headers: {
        "Cache-Control": "no-store",
        "Set-Cookie": scopeCookie(scope, request),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
