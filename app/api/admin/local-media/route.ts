import { errorResponse, privateJson, requireAdmin, sameOrigin } from "@/lib/admin/http";
import { saveLocalMedia } from "@/lib/integrations/local-studio-media";
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await requireAdmin(request);
    return privateJson(await saveLocalMedia(request), 201);
  } catch (error) { return errorResponse(error); }
}
