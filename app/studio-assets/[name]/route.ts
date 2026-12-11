import { serveLocalMedia } from "@/lib/integrations/local-studio-media";
export async function GET(request: Request, context: { params: Promise<{ name: string }> }) {
  return serveLocalMedia((await context.params).name, request);
}
export const HEAD = GET;
