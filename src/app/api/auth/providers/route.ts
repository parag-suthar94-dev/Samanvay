import { NextRequest, NextResponse } from "next/server";
import { getGoogleOAuthConfig } from "@/lib/auth-emails";

export async function GET(req: NextRequest) {
  const google = getGoogleOAuthConfig();
  return NextResponse.json({
    googleConfigured: google.configured,
    emailConfigured: Boolean(process.env.RESEND_API_KEY),
    devGoogleSimulatorAllowed:
      process.env.NODE_ENV !== "production" && !google.configured,
    googleCallbackUrl: `${req.nextUrl.origin}/api/auth/google/callback`,
  });
}
