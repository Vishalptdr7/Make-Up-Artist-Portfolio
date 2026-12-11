import { z } from "zod";
import { withMediaPins } from "@/lib/admin/managed-media";
import { list, mutate, sections } from "@/lib/admin/data";
import {
  requireAdmin,
  sameOrigin,
  privateJson,
  errorResponse,
  jsonBody,
} from "@/lib/admin/http";
type Context = { params: Promise<{ section: string }> };
export const dynamic = "force-dynamic";
export async function GET(request: Request, context: Context) {
  try {
    await requireAdmin(request);
    const section = sections.parse((await context.params).section);
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(100000)
      .parse(new URL(request.url).searchParams.get("page") || 1);
    return privateJson(await list(section, page));
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request, context: Context) {
  try {
    sameOrigin(request);
    await requireAdmin(request);
    const section = sections.parse((await context.params).section);
    const limit = section === "beauty_menus" ? 1024 * 1024 : 256 * 1024;
    const body = await jsonBody(request, limit);
    return privateJson(await withMediaPins(body, () => mutate(section, body)));
  } catch (error) {
    return errorResponse(error);
  }
}
