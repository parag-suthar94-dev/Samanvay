import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { signEmailVerificationToken } from "@/lib/auth";
import {
  resolveAutoLinkAndRoleForSignup,
  sendSignupVerificationEmail,
} from "@/lib/auth-emails";
import {
  getDemoControlState,
  isDemoRepoOwnerRequest,
} from "@/lib/demo-control";
import { resolvePublicOrigin } from "@/lib/public-origin";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const demo = await getDemoControlState();
    if (!demo.enabled && !(await isDemoRepoOwnerRequest())) {
      return NextResponse.json(
        { error: demo.pausedMessage, demoPaused: true },
        { status: 503 }
      );
    }
    const body = await req.json();
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const confirmPassword = String(body.confirmPassword || "");

    if (name.length < 2) {
      return NextResponse.json(
        { error: "Full name must be at least 2 characters long." },
        { status: 400 }
      );
    }

    if (!EMAIL_RE.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    if (!(/[A-Za-z]/.test(password) && /[0-9]/.test(password))) {
      return NextResponse.json(
        { error: "Password must contain at least one letter and one number." },
        { status: 400 }
      );
    }

    if (password !== confirmPassword) {
      return NextResponse.json(
        { error: "Passwords do not match." },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing?.status === "ACTIVE") {
      return NextResponse.json(
        {
          error:
            "An account with this email already exists. Please sign in instead.",
        },
        { status: 409 }
      );
    }

    if (existing?.status === "DISABLED") {
      return NextResponse.json(
        {
          error:
            "This account has been disabled. Please contact your Administrator.",
        },
        { status: 403 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const nonce = crypto.randomBytes(24).toString("hex");
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    let savedUser;
    if (existing) {
      savedUser = await prisma.user.update({
        where: { id: existing.id },
        data: {
          name,
          passwordHash,
          status: "PENDING_VERIFICATION",
          inviteToken: nonce,
          inviteExpiresAt: expiresAt,
        },
      });
    } else {
      const resolved = await resolveAutoLinkAndRoleForSignup(email);
      savedUser = await prisma.user.create({
        data: {
          name,
          email,
          passwordHash,
          role: resolved.role,
          status: "PENDING_VERIFICATION",
          employeeId: resolved.employeeId,
          organizationId: resolved.organizationId,
          inviteToken: nonce,
          inviteExpiresAt: expiresAt,
        },
      });
    }

    const rolePerm = await prisma.rolePermission.findUnique({
      where: { roleName: savedUser.role },
      select: { label: true },
    });
    const token = await signEmailVerificationToken({
      userId: savedUser.id,
      email: savedUser.email,
      nonce,
    });
    const verifyUrl = `${resolvePublicOrigin(req)}/verify-email?token=${encodeURIComponent(
      token
    )}`;

    const delivery = await sendSignupVerificationEmail({
      recipientName: savedUser.name,
      recipientEmail: savedUser.email,
      roleLabel: rolePerm?.label || savedUser.role,
      verifyUrl,
    });

    return NextResponse.json(
      {
        ok: true,
        email: savedUser.email,
        emailSent: delivery.sent,
        message: delivery.sent
          ? `Confirmation email sent to ${savedUser.email}. Please check your inbox and click the confirmation link to activate your account.`
          : `Account created! Open the confirmation link below to verify ${savedUser.email} and sign in.`,
        ...(delivery.sent
          ? {}
          : { confirmUrl: verifyUrl, mailtoUrl: delivery.mailtoUrl }),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Signup error:", err);
    return NextResponse.json(
      { error: "Unable to create account right now." },
      { status: 500 }
    );
  }
}
