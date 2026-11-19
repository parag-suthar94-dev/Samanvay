import { NextRequest, NextResponse } from "next/server";
import {
  DEMO_OWNER_COOKIE,
  DEMO_OWNER_OAUTH_STATE_COOKIE,
  getGithubOAuthConfig,
  signDemoOwnerToken,
  verifyGithubAccessTokenWithApi,
  verifyGithubOAuthState,
} from "@/lib/demo-control";
import { resolvePublicOrigin } from "@/lib/public-origin";

function clearOAuthStateRedirect(url: string): NextResponse {
  const res = NextResponse.redirect(url);
  res.cookies.set(DEMO_OWNER_OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}

export async function GET(req: NextRequest) {
  const origin = resolvePublicOrigin(req);
  const oauthError = req.nextUrl.searchParams.get("error");
  if (oauthError) {
    return clearOAuthStateRedirect(
      `${origin}/demo-control?error=${encodeURIComponent(
        `GitHub authentication cancelled or failed (${oauthError}).`
      )}`
    );
  }

  const code = req.nextUrl.searchParams.get("code") || "";
  const state = req.nextUrl.searchParams.get("state") || "";
  const stateCookie =
    req.cookies.get(DEMO_OWNER_OAUTH_STATE_COOKIE)?.value || "";

  if (!code || !state || !stateCookie || state !== stateCookie) {
    return clearOAuthStateRedirect(
      `${origin}/demo-control?error=${encodeURIComponent(
        "Invalid or expired GitHub OAuth state. Please try signing in again."
      )}`
    );
  }

  const validState = await verifyGithubOAuthState(state);
  if (!validState) {
    return clearOAuthStateRedirect(
      `${origin}/demo-control?error=${encodeURIComponent(
        "GitHub login session expired. Please try again."
      )}`
    );
  }

  const gh = getGithubOAuthConfig();
  if (!gh.configured) {
    return clearOAuthStateRedirect(`${origin}/demo-control?ghSetup=1`);
  }

  try {
    const tokenRes = await fetch(
      "https://github.com/login/oauth/access_token",
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "User-Agent": "Samanvay-Operations-Portal",
        },
        body: JSON.stringify({
          client_id: gh.clientId,
          client_secret: gh.clientSecret,
          code,
          redirect_uri: `${origin}/api/demo-control/github/callback`,
        }),
        cache: "no-store",
      }
    );

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };
    if (!tokenRes.ok || !tokenData.access_token) {
      return clearOAuthStateRedirect(
        `${origin}/demo-control?error=${encodeURIComponent(
          tokenData.error_description ||
            "Could not exchange GitHub authorization code."
        )}`
      );
    }

    const verified = await verifyGithubAccessTokenWithApi(tokenData.access_token);
    if (!verified.ok) {
      return clearOAuthStateRedirect(
        `${origin}/demo-control?error=${encodeURIComponent(verified.error)}`
      );
    }

    const ownerJwt = await signDemoOwnerToken(verified.owner);
    const res = clearOAuthStateRedirect(`${origin}/demo-control?unlocked=1`);
    res.cookies.set(DEMO_OWNER_COOKIE, ownerJwt, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    return res;
  } catch {
    return clearOAuthStateRedirect(
      `${origin}/demo-control?error=${encodeURIComponent(
        "Unexpected error while completing GitHub owner sign-in."
      )}`
    );
  }
}
