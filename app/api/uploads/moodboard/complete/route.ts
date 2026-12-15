import { z } from "zod";
import { limitPublic } from "@/lib/booking/http";
import { finishUpload, requirePrivateStorage, scopeId, uploadScope } from "@/lib/integrations/r2";
import {
  sameOrigin,
  RequestError,
  privateJson,
  errorResponse,
  jsonBody,
} from "@/lib/admin/http";
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    requirePrivateStorage();
    const scope = uploadScope(request);
    if (!scope)
      throw new RequestError(400, "Start an upload from the inquiry form.");
    const { ticket } = z
      .object({ ticket: z.string().max(2400) })
      .strict()
      .parse(await jsonBody(request));
    await limitPublic(request, "moodboard-complete", 24);
    return privateJson(
      await finishUpload(ticket, scopeId(scope), "moodboards"),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
