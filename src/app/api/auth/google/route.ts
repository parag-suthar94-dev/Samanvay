import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrapped } from "@/lib/prisma";
import { OAUTH_STATE_COOKIE, signOAuthStateToken } from "@/lib/auth";
import {
  getGoogleOAuthConfig,
  processVerifiedGoogleIdentity,
  setAuthSessionCookie,
} from "@/lib/auth-emails";
import { resolvePublicOrigin } from "@/lib/public-origin";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(req: NextRequest) {
  const origin = resolvePublicOrigin(req);
  const modeParam = req.nextUrl.searchParams.get("mode");
  const mode: "login" | "signup" = modeParam === "signup" ? "signup" : "login";
  const google = getGoogleOAuthConfig();

  if (!google.configured) {
    return NextResponse.redirect(
      `${origin}/login?googleSetup=1&mode=${mode}`
    );
  }

  const state = await signOAuthStateToken(mode);
  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", google.clientId);
  authUrl.searchParams.set(
    "redirect_uri",
    `${origin}/api/auth/google/callback`
  );
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("prompt", "select_account");
  authUrl.searchParams.set("state", state);

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return res;
}

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const origin = resolvePublicOrigin(req);
    const google = getGoogleOAuthConfig();
    if (process.env.NODE_ENV === "production" || google.configured) {
      return NextResponse.json(
        {
          error:
            "Local dev Gmail simulator is disabled. Please use standard Google OAuth.",
        },
        { status: 403 }
      );
    }

    const body = await req.json();
    const email = String(body.email || "").trim().toLowerCase();
    const name = String(body.name || "").trim();
    const mode: "login" | "signup" =
      body.mode === "signup" ? "signup" : "login";

    if (!EMAIL_RE.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid Gmail or email address." },
        { status: 400 }
      );
    }

    const result = await processVerifiedGoogleIdentity({
      email,
      name,
      mode,
      origin,
    });

    if (result.signedIn) {
      const res = NextResponse.json({
        ok: true,
        signedIn: true,
        user: result.session.sessionUser,
        redirectTo: result.session.redirectTo,
      });
      setAuthSessionCookie(res, result.session.token);
      return res;
    }

    if ("pendingVerification" in result && result.pendingVerification) {
      return NextResponse.json(
        {
          ok: true,
          signedIn: false,
          pendingVerification: true,
          email: result.email,
          emailSent: result.emailSent,
          message: result.message,
          ...(result.emailSent
            ? {}
            : { confirmUrl: result.confirmUrl, mailtoUrl: result.mailtoUrl }),
        },
        { status: 201 }
      );
    }

    return NextResponse.json(
      { error: "error" in result ? result.error : "Google authentication failed." },
      { status: "status" in result ? result.status : 400 }
    );
  } catch (err) {
    console.error("Google dev simulator error:", err);
    return NextResponse.json(
      { error: "Failed to authenticate with Google." },
      { status: 500 }
    );
  }
}
