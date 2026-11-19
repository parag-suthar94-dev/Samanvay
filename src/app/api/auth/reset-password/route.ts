import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  computePasswordFingerprint,
  verifyPasswordResetToken,
} from "@/lib/auth";
import {
  finalizeUserLoginSession,
  getPublicBrandInfo,
  setAuthSessionCookie,
} from "@/lib/auth-emails";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const token = req.nextUrl.searchParams.get("token") || "";
  const organization = await getPublicBrandInfo();

  if (!token) {
    return NextResponse.json(
      { valid: false, error: "Reset token is missing.", organization },
      { status: 400 }
    );
  }

  const claims = await verifyPasswordResetToken(token);
  if (!claims) {
    return NextResponse.json(
      {
        valid: false,
        error: "This password reset link is invalid or has expired.",
        organization,
      },
      { status: 410 }
    );
  }

  const user = await prisma.user.findUnique({ where: { id: claims.userId } });
  if (
    !user ||
    user.email.toLowerCase() !== claims.email ||
    user.status === "DISABLED" ||
    computePasswordFingerprint(user.passwordHash) !== claims.pwdFingerprint
  ) {
    return NextResponse.json(
      {
        valid: false,
        error:
          "This password reset link has expired or has already been used.",
        organization,
      },
      { status: 410 }
    );
  }

  return NextResponse.json({
    valid: true,
    email: user.email,
    name: user.name,
    organization,
  });
}

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const body = await req.json();
    const token = String(body.token || "").trim();
    const password = String(body.password || "");
    const confirmPassword = String(body.confirmPassword || "");

    if (!token) {
      return NextResponse.json(
        { error: "Reset token is missing." },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    if (!(/[A-Za-z]/.test(password) && /[0-9]/.test(password))) {
      return NextResponse.json(
        {
          error:
            "New password must contain at least one letter and one number.",
        },
        { status: 400 }
      );
    }

    if (password !== confirmPassword) {
      return NextResponse.json(
        { error: "New password and confirmation password do not match." },
        { status: 400 }
      );
    }

    const claims = await verifyPasswordResetToken(token);
    if (!claims) {
      return NextResponse.json(
        { error: "This password reset link is invalid or has expired." },
        { status: 410 }
      );
    }

    const user = await prisma.user.findUnique({ where: { id: claims.userId } });
    if (
      !user ||
      user.email.toLowerCase() !== claims.email ||
      user.status === "DISABLED" ||
      computePasswordFingerprint(user.passwordHash) !== claims.pwdFingerprint
    ) {
      return NextResponse.json(
        {
          error:
            "This password reset link has expired or has already been used.",
        },
        { status: 410 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        status: "ACTIVE",
        inviteToken: null,
        inviteExpiresAt: null,
      },
    });

    const session = await finalizeUserLoginSession(user.id);
    const res = NextResponse.json({
      ok: true,
      user: session.sessionUser,
      redirectTo: session.redirectTo,
    });
    setAuthSessionCookie(res, session.token);
    return res;
  } catch (err) {
    console.error("Reset password error:", err);
    return NextResponse.json(
      { error: "Failed to reset password." },
      { status: 500 }
    );
  }
}
