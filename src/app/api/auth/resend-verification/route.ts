import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { signEmailVerificationToken } from "@/lib/auth";
import { sendSignupVerificationEmail } from "@/lib/auth-emails";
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

    const user = await prisma.user.findUnique({ where: { email } });
    if (user?.status === "ACTIVE") {
      return NextResponse.json(
        {
          error: "This email is already confirmed. You can sign in directly.",
        },
        { status: 400 }
      );
    }

    if (!user || user.status !== "PENDING_VERIFICATION") {
      return NextResponse.json({
        ok: true,
        emailSent: true,
        message:
          "If a pending registration exists for this email, a fresh confirmation link has been sent.",
      });
    }

    const nonce = crypto.randomBytes(24).toString("hex");
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        inviteToken: nonce,
        inviteExpiresAt: expiresAt,
      },
    });

    const rolePerm = await prisma.rolePermission.findUnique({
      where: { roleName: user.role },
      select: { label: true },
    });
    const token = await signEmailVerificationToken({
      userId: user.id,
      email: user.email,
      nonce,
    });
    const verifyUrl = `${resolvePublicOrigin(req)}/verify-email?token=${encodeURIComponent(
      token
    )}`;

    const delivery = await sendSignupVerificationEmail({
      recipientName: user.name,
      recipientEmail: user.email,
      roleLabel: rolePerm?.label || user.role,
      verifyUrl,
    });

    return NextResponse.json({
      ok: true,
      emailSent: delivery.sent,
      message: delivery.sent
        ? `A fresh confirmation link has been sent to ${user.email}.`
        : "A fresh confirmation link has been generated for your email.",
      ...(delivery.sent
        ? {}
        : { confirmUrl: verifyUrl, mailtoUrl: delivery.mailtoUrl }),
    });
  } catch (err) {
    console.error("Resend verification error:", err);
    return NextResponse.json(
      { error: "Unable to resend confirmation link right now." },
      { status: 500 }
    );
  }
}
