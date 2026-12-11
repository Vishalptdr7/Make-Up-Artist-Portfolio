import { z } from "zod";
import { galleryPage } from "@/lib/catalog/gallery";
import { getWebsite } from "@/lib/catalog/read";

export async function GET(request: Request) {
  const page = z.coerce.number().int().min(1).max(100000).safeParse(new URL(request.url).searchParams.get("page") ?? 1);
  if (!page.success) return Response.json({error:"Invalid page"}, {status:400});
  if (!(await getWebsite()).sections.transformations.visible)
    return Response.json({error:"Gallery unavailable"}, {status:404,headers:{"Cache-Control":"no-store"}});
  return Response.json(await galleryPage(page.data), {headers:{"Cache-Control":"no-store"}});
}
