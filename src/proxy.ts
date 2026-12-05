import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic routing only: sends visitors without a session cookie to /login
 * and keeps "remember me" cookies alive. Real authentication and
 * authorization happen on the server for every page, action and API call.
 */
const SESSION_COOKIE = "ab_session";
const PERSIST_COOKIE = "ab_persist";
const PLATFORM_COOKIE = "ab_platform";
const PERSIST_MS = 30 * 86_400_000;

const PUBLIC_PREFIXES = ["/login", "/register", "/verify-email", "/forgot-password", "/reset-password", "/invite", "/dev/mailbox", "/offline", "/icons", "/platform/login", "/api/"];

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const isPublic = pathname === "/" || PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : `${p}/`));

  if (!isPublic) {
    const platform = pathname === "/platform" || pathname.startsWith("/platform/");
    const cookie = platform ? PLATFORM_COOKIE : SESSION_COOKIE;
    if (!req.cookies.get(cookie)?.value) {
      const url = req.nextUrl.clone();
      url.pathname = platform ? "/platform/login" : "/login";
      url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
      return NextResponse.redirect(url);
    }
  }

  const res = NextResponse.next();
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (token && req.cookies.get(PERSIST_COOKIE)?.value === "1") {
    const secure = process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "true";
    const expires = new Date(Date.now() + PERSIST_MS);
    const opts = { httpOnly: true, secure, sameSite: "lax" as const, path: "/", expires };
    res.cookies.set(SESSION_COOKIE, token, opts);
    res.cookies.set(PERSIST_COOKIE, "1", opts);
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|icons/|manifest.webmanifest|sw.js|robots.txt).*)"],
};
