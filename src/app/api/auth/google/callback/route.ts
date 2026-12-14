import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrapped } from "@/lib/prisma";
import { OAUTH_STATE_COOKIE, verifyOAuthStateToken } from "@/lib/auth";
import {
  getGoogleOAuthConfig,
  processVerifiedGoogleIdentity,
  setAuthSessionCookie,
} from "@/lib/auth-emails";
import { resolvePublicOrigin } from "@/lib/public-origin";

function redirectWithClearedState(url: string): NextResponse {
  const res = NextResponse.redirect(url);
  res.cookies.set(OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const origin = resolvePublicOrigin(req);

  const oauthError = req.nextUrl.searchParams.get("error");
  if (oauthError) {
    return redirectWithClearedState(
      `${origin}/login?error=${encodeURIComponent(
        `Google authentication cancelled or failed (${oauthError}).`
      )}`
    );
  }

  const code = req.nextUrl.searchParams.get("code") || "";
  const state = req.nextUrl.searchParams.get("state") || "";
  const stateCookie = req.cookies.get(OAUTH_STATE_COOKIE)?.value || "";

  if (!code || !state || !stateCookie || state !== stateCookie) {
    return redirectWithClearedState(
      `${origin}/login?error=${encodeURIComponent(
        "Invalid or expired Google OAuth state. Please try again."
      )}`
    );
  }

  const stateClaims = await verifyOAuthStateToken(state);
  if (!stateClaims) {
    return redirectWithClearedState(
      `${origin}/login?error=${encodeURIComponent(
        "Google sign-in session expired. Please try again."
      )}`
    );
  }

  const google = getGoogleOAuthConfig();
  if (!google.configured) {
    return redirectWithClearedState(
      `${origin}/login?googleSetup=1&mode=${stateClaims.mode}`
    );
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: google.clientId,
        client_secret: google.clientSecret,
        redirect_uri: `${origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }).toString(),
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      return redirectWithClearedState(
        `${origin}/login?error=${encodeURIComponent(
          "Could not exchange Google authorization code."
        )}`
      );
    }

    const userinfoRes = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      }
    );
    const profile = await userinfoRes.json();
    if (!userinfoRes.ok || !profile?.email || !(profile.email_verified === true || profile.email_verified === "true")) {
      return redirectWithClearedState(
        `${origin}/login?error=${encodeURIComponent(
          "Google account did not return a verified email address."
        )}`
      );
    }

    const result = await processVerifiedGoogleIdentity({
      email: String(profile.email),
      name: String(profile.name || profile.given_name || ""),
      mode: stateClaims.mode,
      origin,
      googleVerified: true,
    });

    if (result.signedIn) {
      const res = redirectWithClearedState(
        `${origin}${result.session.redirectTo}`
      );
      setAuthSessionCookie(res, result.session.token);
      return res;
    }

    if ("pendingVerification" in result && result.pendingVerification) {
      return redirectWithClearedState(
        `${origin}/login?verifySent=1&email=${encodeURIComponent(
          result.email
        )}`
      );
    }

    return redirectWithClearedState(
      `${origin}/login?error=${encodeURIComponent(
        "error" in result ? result.error : "Google authentication failed."
      )}`
    );
  } catch (err) {
    console.error("Google OAuth callback error:", err);
    return redirectWithClearedState(
      `${origin}/login?error=${encodeURIComponent(
        "Unexpected error during Google authentication."
      )}`
    );
  }
}
