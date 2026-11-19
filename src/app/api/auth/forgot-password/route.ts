import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  computePasswordFingerprint,
  signPasswordResetToken,
} from "@/lib/auth";
import { sendPasswordResetEmail } from "@/lib/auth-emails";
import { resolvePublicOrigin } from "@/lib/public-origin";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const body = await req.json();
    const email = String(body.email || "").trim().toLowerCase();

    if (!EMAIL_RE.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const genericMessage =
      "If an account exists for that email, a password reset link has been sent.";

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || user.status === "DISABLED") {
      return NextResponse.json({
        ok: true,
        emailSent: true,
        message: genericMessage,
      });
    }

    const pwdFingerprint = computePasswordFingerprint(user.passwordHash);
    const token = await signPasswordResetToken({
      userId: user.id,
      email: user.email,
      pwdFingerprint,
    });
    const resetUrl = `${resolvePublicOrigin(req)}/reset-password?token=${encodeURIComponent(
      token
    )}`;

    const delivery = await sendPasswordResetEmail({
      recipientName: user.name,
      recipientEmail: user.email,
      resetUrl,
    });

    return NextResponse.json({
      ok: true,
      emailSent: delivery.sent,
      message: genericMessage,
      ...(!delivery.sent && process.env.NODE_ENV !== "production"
        ? { resetUrl, mailtoUrl: delivery.mailtoUrl }
        : {}),
    });
  } catch (err) {
    console.error("Forgot password error:", err);
    return NextResponse.json(
      { error: "Unable to process password reset request right now." },
      { status: 500 }
    );
  }
}
