import { NextRequest, NextResponse } from "next/server";
import {
  DEMO_OWNER_OAUTH_STATE_COOKIE,
  getGithubOAuthConfig,
  signGithubOAuthState,
} from "@/lib/demo-control";
import { resolvePublicOrigin } from "@/lib/public-origin";

export async function GET(req: NextRequest) {
  const gh = getGithubOAuthConfig();
  const origin = resolvePublicOrigin(req);

  if (!gh.configured) {
    return NextResponse.redirect(`${origin}/demo-control?ghSetup=1`);
  }

  const state = await signGithubOAuthState();
  const authUrl = new URL("https://github.com/login/oauth/authorize");
  authUrl.searchParams.set("client_id", gh.clientId);
  authUrl.searchParams.set(
    "redirect_uri",
    `${origin}/api/demo-control/github/callback`
  );
  authUrl.searchParams.set("scope", "read:user");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("allow_signup", "false");

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set(DEMO_OWNER_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return res;
}
