import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

export function proxy(request: NextRequest) {
  if (["/admin/login", "/admin/setup"].includes(request.nextUrl.pathname)) return NextResponse.next();
  if (!getSessionCookie(request))
    return NextResponse.redirect(new URL("/admin/login", request.url));
  return NextResponse.next();
}
export const config = { matcher: ["/admin/:path*"] };
