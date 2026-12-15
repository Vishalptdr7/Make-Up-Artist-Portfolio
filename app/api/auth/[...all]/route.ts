import { connectDB } from "@/lib/db/connect";
import { getAuth } from "@/lib/auth";
import { errorResponse, jsonBody, privateJson, requireAdmin, sameOrigin } from "@/lib/admin/http";
import { z } from "zod";
export const dynamic = "force-dynamic";
async function handler(request: Request) {
  try {
    const path = new URL(request.url).pathname;
    if (
      request.method !== "POST" ||
      ![
        "/api/auth/sign-in/email",
        "/api/auth/sign-out",
        "/api/auth/reset-password",
        "/api/auth/request-password-reset",
        "/api/auth/change-password",
      ].includes(path)
    )
      return privateJson({ error: "Unknown authentication endpoint." }, 404);
    sameOrigin(request);
    await connectDB();
    if (path === "/api/auth/change-password") {
      await requireAdmin(request);
      const passwords = z.object({
        currentPassword: z.string().min(1).max(128),
        newPassword: z.string().min(12).max(128),
      }).parse(await jsonBody(request));
      const headers = new Headers(request.headers);
      headers.delete("content-length");
      return await getAuth().handler(new Request(request.url, {
        method: "POST",
        headers,
        body: JSON.stringify({ ...passwords, revokeOtherSessions: true }),
      }));
    }
    return await getAuth().handler(request);
  } catch (error) {
    return errorResponse(error);
  }
}
export { handler as GET, handler as POST };
