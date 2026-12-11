import { NextResponse, type NextRequest } from "next/server";

// Mirrors better-auth's getSessionCookie (default "better-auth" prefix) without
// importing the package, which is a server-external dependency and can't be
// resolved from the edge-runtime middleware bundle.
const SESSION_COOKIE_NAMES = [
  "better-auth.session_token",
  "better-auth-session_token",
].flatMap((name) => [`__Secure-${name}`, name]);

function hasSessionCookie(request: NextRequest) {
  return SESSION_COOKIE_NAMES.some((name) => Boolean(request.cookies.get(name)?.value));
}

export function proxy(request: NextRequest) {
  if (["/admin/login", "/admin/setup"].includes(request.nextUrl.pathname)) return NextResponse.next();
  if (!hasSessionCookie(request))
    return NextResponse.redirect(new URL("/admin/login", request.url));
  return NextResponse.next();
}
export const config = { matcher: ["/admin/:path*"] };
