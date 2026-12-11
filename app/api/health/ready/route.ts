import { checkStudioReadiness } from "@/lib/runtime/readiness";

export const dynamic = "force-dynamic";
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    const mode = await checkStudioReadiness();
    return Response.json({ status: "ready", mode }, { headers });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503, headers });
  }
}
