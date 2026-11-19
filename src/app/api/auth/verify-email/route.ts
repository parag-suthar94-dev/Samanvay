import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { verifyEmailVerificationToken } from "@/lib/auth";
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
      { valid: false, error: "Confirmation token is missing.", organization },
      { status: 400 }
    );
  }

  const claims = await verifyEmailVerificationToken(token);
  if (!claims) {
    return NextResponse.json(
      {
        valid: false,
        error: "Invalid or expired email confirmation link.",
        organization,
      },
      { status: 400 }
    );
  }

  const user = await prisma.user.findUnique({ where: { id: claims.userId } });
  if (!user || user.email.toLowerCase() !== claims.email) {
    return NextResponse.json(
      {
        valid: false,
        error: "Account for this confirmation link was not found.",
        organization,
      },
      { status: 404 }
    );
  }

  if (user.status === "DISABLED") {
    return NextResponse.json(
      {
        valid: false,
        error:
          "This account has been disabled. Please contact your Administrator.",
        organization,
      },
      { status: 403 }
    );
  }

  if (user.status === "ACTIVE") {
    return NextResponse.json({
      valid: true,
      alreadyVerified: true,
      user: { name: user.name, email: user.email, role: user.role },
      organization,
    });
  }

  if (
    !user.inviteToken ||
    user.inviteToken !== claims.nonce ||
    (user.inviteExpiresAt && user.inviteExpiresAt.getTime() < Date.now())
  ) {
    return NextResponse.json(
      {
        valid: false,
        error:
          "This confirmation link has expired or been replaced. Request a new confirmation email from the login page.",
        organization,
      },
      { status: 410 }
    );
  }

  return NextResponse.json({
    valid: true,
    alreadyVerified: false,
    user: { name: user.name, email: user.email, role: user.role },
    organization,
  });
}

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const body = await req.json();
    const token = String(body.token || "").trim();

    if (!token) {
      return NextResponse.json(
        { error: "Confirmation token is missing." },
        { status: 400 }
      );
    }

    const claims = await verifyEmailVerificationToken(token);
    if (!claims) {
      return NextResponse.json(
        { error: "Invalid or expired email confirmation link." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({ where: { id: claims.userId } });
    if (!user || user.email.toLowerCase() !== claims.email) {
      return NextResponse.json(
        { error: "Account for this confirmation link was not found." },
        { status: 404 }
      );
    }

    if (user.status === "DISABLED") {
      return NextResponse.json(
        {
          error:
            "This account has been disabled. Please contact your Administrator.",
        },
        { status: 403 }
      );
    }

    if (user.status === "ACTIVE") {
      return NextResponse.json({
        ok: true,
        alreadyVerified: true,
        email: user.email,
      });
    }

    if (
      !user.inviteToken ||
      user.inviteToken !== claims.nonce ||
      (user.inviteExpiresAt && user.inviteExpiresAt.getTime() < Date.now())
    ) {
      return NextResponse.json(
        {
          error:
            "This confirmation link has expired or been replaced. Request a new confirmation email from the login page.",
        },
        { status: 410 }
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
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
    console.error("Verify email error:", err);
    return NextResponse.json(
      { error: "Failed to verify email address." },
      { status: 500 }
    );
  }
}
