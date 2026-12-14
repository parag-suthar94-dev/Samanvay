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

  const cookieToken = req.cookies.get(AUTH_COOKIE)?.value;
  const authHeader = req.headers.get("authorization") || "";
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const bearerToken = bearerMatch?.[1]?.trim() || "";

  let isValid = false;

  for (const candidate of [cookieToken, bearerToken]) {
    if (!candidate) continue;
    try {
      await jwtVerify(candidate, getSecretKey());
      isValid = true;
      break;
    } catch {
      // Try next token source (cookie first, then Authorization Bearer header)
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
