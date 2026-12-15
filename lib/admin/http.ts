import { connectDB } from "../db/connect";
import { studioOrigins } from "../runtime/hosting";
import { getSessionCookie } from "better-auth/cookies";
import { ZodError } from "zod";
import { headers } from "next/headers";
import { getAuth, isAdminEmail } from "@/lib/auth";
import { readBody, parseJson } from "@/lib/booking/http";

export class RequestError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function adminSession(requestHeaders?: Headers) {
  const h = requestHeaders ?? (await headers());
  // A fresh installation must still be able to render the sign-in screen.
  if (!getSessionCookie(h)) return null;
  await connectDB();
  const session = await getAuth().api.getSession({ headers: h });
  return session && isAdminEmail(session.user.email) ? session : null;
}
export async function requireAdmin(request: Request) {
  if (!(await adminSession(request.headers)))
    throw new RequestError(401, "Sign in to the studio to continue.");
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const expected = new URL(studioOrigins().auth || request.url).origin;
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      (origin && origin !== expected) ||
      (!origin && expected.startsWith("https:") && request.method === "POST" &&
        request.headers.has("cookie")))
    throw new RequestError(403, "This request came from a different origin.");
}
export function errorResponse(error: unknown) {
  let status = 500;
  let message = "The studio could not complete this request.";
  if (error instanceof ZodError) {
    status = 400;
    message = error.issues
      .map((i) => [i.path.join("."), i.message].filter(Boolean).join(" — "))
      .join(". ");
  } else if (error instanceof SyntaxError) {
    status = 400;
    message = "Enter valid JSON.";
  } else if (error && typeof error === "object") {
    const err = error as {
      status?: number;
      statusCode?: number;
      name?: string;
      message?: string;
      code?: number;
    };
    const supplied = err.status ?? err.statusCode;
    if (supplied && supplied >= 400 && supplied < 600) {
      status = supplied;
      if (status < 500 && err.message) message = err.message;
    }
    if (err.code === 11000) {
      status = 409;
      message = "A record already uses that identifier or slot.";
    }
    if (err.name === "ValidationError" || err.name === "CastError") {
      status = 400;
      message = "Check the values and try again.";
    }
  }
  if (status >= 500)
    console.error(
      "Studio request failed",
      error instanceof Error ? error.name : "unknown",
    );
  return Response.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
export function privateJson(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
export async function jsonBody(request: Request, limit = 8192) {
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    throw new RequestError(415, "Send an application/json request.");
  return parseJson(await readBody(request, limit));
}
