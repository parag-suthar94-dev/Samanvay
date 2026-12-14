import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  finalizeUserLoginSession,
  setAuthSessionCookie,
} from "@/lib/auth-emails";
import {
  getDemoControlState,
  isDemoRepoOwnerRequest,
} from "@/lib/demo-control";

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const body = await req.json();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const demo = await getDemoControlState();
    if (!demo.enabled && !(await isDemoRepoOwnerRequest())) {
      return NextResponse.json(
        { error: demo.pausedMessage, demoPaused: true },
        { status: 503 }
      );
    }

    if (user.status === "DISABLED") {
      return NextResponse.json(
        {
          error:
            "This login account has been disabled. Please contact HR or your Administrator.",
        },
        { status: 403 }
      );
    }

    if (user.status === "PENDING_VERIFICATION") {
      return NextResponse.json(
        {
          error:
            "Please confirm your email address first using the confirmation link sent to your inbox.",
          code: "EMAIL_NOT_VERIFIED",
          email: user.email,
        },
        { status: 403 }
      );
    }

    if (user.status === "INVITED") {
      return NextResponse.json(
        {
          error:
            "Your invitation is pending! Open your invite link or use 'Forgot password?' to set your password.",
        },
        { status: 403 }
      );
    }

    if (!user.passwordHash) {
      return NextResponse.json(
        {
          error:
            "This account uses Google Sign-In. Continue with Google or click 'Forgot password?' to set a password.",
        },
        { status: 400 }
      );
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const rawClientType =
      typeof body.clientType === "string"
        ? body.clientType.trim().toLowerCase()
        : "";
    const isNativeClient =
      rawClientType === "desktop" || rawClientType === "mobile";

    const session = await finalizeUserLoginSession(user.id);
    const redirectTo =
      rawClientType === "desktop" ? "/desktop-checkin" : session.redirectTo;
    const payload: {
      user: typeof session.sessionUser;
      redirectTo: string;
      token?: string;
    } = {
      user: session.sessionUser,
      redirectTo,
    };
    if (isNativeClient) {
      payload.token = session.token;
    }

    const res = NextResponse.json(payload);
    setAuthSessionCookie(res, session.token);
    return res;
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Internal server error during login." },
      { status: 500 }
    );
  }
}
