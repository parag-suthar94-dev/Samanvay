import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { resolvePublicOrigin } from "@/lib/public-origin";

const AUTH_COOKIE = "stock_att_session";

function getSecretKey() {
  const secret =
    process.env.JWT_SECRET ||
    "stock-attendance-super-secret-jwt-key-change-in-production-2026";
  return new TextEncoder().encode(secret);
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Allow public assets, login, invite, verification, password reset, Google OAuth, and public branding GET
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname === "/api/favicon" ||
    pathname === "/api/health" ||
    pathname.startsWith("/brand/") ||
    pathname.startsWith("/icon") ||
    pathname === "/login" ||
    pathname === "/demo-control" ||
    pathname === "/repo-share" ||
    pathname === "/accept-invite" ||
    pathname === "/verify-email" ||
    pathname === "/reset-password" ||
    pathname.startsWith("/api/demo-control") ||
    pathname.startsWith("/api/repo-share") ||
    pathname === "/api/auth/login" ||
    pathname === "/api/auth/signup" ||
    pathname === "/api/auth/verify-email" ||
    pathname === "/api/auth/resend-verification" ||
    pathname === "/api/auth/forgot-password" ||
    pathname === "/api/auth/reset-password" ||
    pathname === "/api/auth/providers" ||
    pathname === "/api/auth/google" ||
    pathname === "/api/auth/google/callback" ||
    pathname === "/api/auth/invite/accept" ||
    (pathname === "/api/organization" && req.method === "GET")
  ) {
    return NextResponse.next();
  }

  const token = req.cookies.get(AUTH_COOKIE)?.value;
  let isValid = false;

  if (token) {
    try {
      await jwtVerify(token, getSecretKey());
      isValid = true;
    } catch {
      isValid = false;
    }
  }

  if (!isValid) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/login", resolvePublicOrigin(req));
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
