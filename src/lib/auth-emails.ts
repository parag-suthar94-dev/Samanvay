import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  AUTH_COOKIE,
  signEmailVerificationToken,
  signSessionToken,
  type SessionUser,
} from "@/lib/auth";
import { getFirstAllowedHref, normalizeModuleAccess } from "@/lib/rbac";
import {
  getDemoControlState,
  isDemoRepoOwnerRequest,
} from "@/lib/demo-control";

export interface PublicBrandInfo {
  brandName: string;
  companyName: string;
  companyLogo: string | null;
}

export async function getPublicBrandInfo(): Promise<PublicBrandInfo> {
  const policy = await prisma.attendancePolicy.findFirst({
    where: { isActive: true },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    select: {
      brandName: true,
      companyName: true,
      companyLogo: true,
    },
  });

  return {
    brandName: policy?.brandName || "Samanvay",
    companyName: policy?.companyName || "Samanvay Unified Operations",
    companyLogo: policy?.companyLogo || null,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sendTransactionalEmail(params: {
  recipientEmail: string;
  subject: string;
  textBody: string;
  htmlBody: string;
  companyName: string;
}): Promise<{
  sent: boolean;
  provider: string;
  mailtoUrl: string;
  subject: string;
}> {
  const mailtoUrl = `mailto:${encodeURIComponent(
    params.recipientEmail
  )}?subject=${encodeURIComponent(params.subject)}&body=${encodeURIComponent(
    params.textBody
  )}`;

  const resendKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.INVITE_FROM_EMAIL || "onboarding@resend.dev";
  if (resendKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: `${params.companyName} <${fromEmail}>`,
          to: [params.recipientEmail],
          subject: params.subject,
          text: params.textBody,
          html: params.htmlBody,
        }),
      });
      if (res.ok) {
        return {
          sent: true,
          provider: "RESEND",
          mailtoUrl,
          subject: params.subject,
        };
      }
    } catch (err) {
      console.warn("Resend transactional email fallback to direct link/mailto:", err);
    }
  }

  return {
    sent: false,
    provider: "DIRECT_LINK_AND_MAILTO",
    mailtoUrl,
    subject: params.subject,
  };
}

export async function sendSignupVerificationEmail(params: {
  recipientName: string;
  recipientEmail: string;
  roleLabel: string;
  verifyUrl: string;
}) {
  const brand = await getPublicBrandInfo();
  const subject = `Confirm your email to activate your ${brand.brandName} account`;
  const textBody = [
    `Hello ${params.recipientName},`,
    ``,
    `Thank you for signing up for ${brand.companyName} (${brand.brandName}) with assigned role: ${params.roleLabel}.`,
    ``,
    `Please click the confirmation link below to verify your email address and activate your workspace login:`,
    `${params.verifyUrl}`,
    ``,
    `Note: This confirmation link expires in 24 hours.`,
    ``,
    `If you did not request this account, you can safely ignore this email.`,
    ``,
    `Regards,`,
    `${brand.companyName}`,
  ].join("\n");

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a;">
      <div style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px; background: #ffffff;">
        <div style="font-size: 12px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #4f46e5;">
          ${escapeHtml(brand.companyName)}
        </div>
        <h2 style="margin: 8px 0 12px; font-size: 20px; color: #0f172a;">
          Confirm Your Email Address
        </h2>
        <p style="font-size: 14px; line-height: 1.6; color: #334155;">
          Hello ${escapeHtml(params.recipientName)},<br/>
          Click the button below to verify <strong>${escapeHtml(params.recipientEmail)}</strong> and activate your <strong>${escapeHtml(brand.brandName)}</strong> portal account (${escapeHtml(params.roleLabel)}).
        </p>
        <div style="margin: 24px 0;">
          <a href="${escapeHtml(params.verifyUrl)}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 12px 22px; border-radius: 10px;">
            Confirm Email &amp; Sign In
          </a>
        </div>
        <p style="font-size: 12px; color: #64748b; word-break: break-all;">
          Or paste this link in your browser (expires in 24 hours):<br/>
          ${escapeHtml(params.verifyUrl)}
        </p>
      </div>
    </div>
  `.trim();

  return sendTransactionalEmail({
    recipientEmail: params.recipientEmail,
    subject,
    textBody,
    htmlBody,
    companyName: brand.companyName,
  });
}

export async function sendPasswordResetEmail(params: {
  recipientName: string;
  recipientEmail: string;
  resetUrl: string;
}) {
  const brand = await getPublicBrandInfo();
  const subject = `Reset your ${brand.brandName} password`;
  const textBody = [
    `Hello ${params.recipientName},`,
    ``,
    `We received a request to reset the password for your ${brand.companyName} (${brand.brandName}) account (${params.recipientEmail}).`,
    ``,
    `Open the secure link below to choose a new password:`,
    `${params.resetUrl}`,
    ``,
    `Security Note: This single-use reset link expires in 1 hour.`,
    ``,
    `If you did not request a password reset, you can safely ignore this message.`,
    ``,
    `Regards,`,
    `${brand.companyName}`,
  ].join("\n");

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a;">
      <div style="border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px; background: #ffffff;">
        <div style="font-size: 12px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #4f46e5;">
          ${escapeHtml(brand.companyName)}
        </div>
        <h2 style="margin: 8px 0 12px; font-size: 20px; color: #0f172a;">
          Password Reset Request
        </h2>
        <p style="font-size: 14px; line-height: 1.6; color: #334155;">
          Hello ${escapeHtml(params.recipientName)},<br/>
          Click the button below to set a new password for <strong>${escapeHtml(params.recipientEmail)}</strong>. This single-use link expires in 1 hour.
        </p>
        <div style="margin: 24px 0;">
          <a href="${escapeHtml(params.resetUrl)}" style="display: inline-block; background: #0f172a; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 12px 22px; border-radius: 10px;">
            Reset Password
          </a>
        </div>
        <p style="font-size: 12px; color: #64748b; word-break: break-all;">
          Or paste this link in your browser:<br/>
          ${escapeHtml(params.resetUrl)}
        </p>
      </div>
    </div>
  `.trim();

  return sendTransactionalEmail({
    recipientEmail: params.recipientEmail,
    subject,
    textBody,
    htmlBody,
    companyName: brand.companyName,
  });
}

export async function resolveAutoLinkAndRoleForSignup(email: string): Promise<{
  role: string;
  employeeId: string | null;
  organizationId: string | null;
}> {
  const normalized = email.trim().toLowerCase();
  const matchedEmp = await prisma.employee.findFirst({
    where: {
      OR: [{ email: normalized }, { workEmail: normalized }],
    },
    select: {
      id: true,
      jobRole: true,
      organizationId: true,
    },
  });

  let alreadyTaken = false;
  if (matchedEmp) {
    const existingOwner = await prisma.user.findUnique({
      where: { employeeId: matchedEmp.id },
      select: { id: true },
    });
    alreadyTaken = Boolean(existingOwner);
  }

  let role = "EMPLOYEE";
  if (matchedEmp?.jobRole) {
    const candidate = String(matchedEmp.jobRole).trim().toUpperCase();
    if (candidate && candidate !== "ADMIN") {
      const rolePerm = await prisma.rolePermission.findUnique({
        where: { roleName: candidate },
        select: { roleName: true },
      });
      if (rolePerm) {
        role = candidate;
      }
    }
  }

  return {
    role,
    employeeId: !alreadyTaken && matchedEmp ? matchedEmp.id : null,
    organizationId: matchedEmp?.organizationId ?? null,
  };
}

export async function finalizeUserLoginSession(userId: string): Promise<{
  sessionUser: SessionUser;
  token: string;
  redirectTo: string;
}> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new Error("User account not found.");
  }

  let employeeId = user.employeeId;
  if (!employeeId) {
    const normalizedEmail = user.email.trim().toLowerCase();
    const matchedEmp = await prisma.employee.findFirst({
      where: {
        OR: [{ email: normalizedEmail }, { workEmail: normalizedEmail }],
      },
      select: { id: true },
    });
    if (matchedEmp) {
      const alreadyTaken = await prisma.user.findUnique({
        where: { employeeId: matchedEmp.id },
        select: { id: true },
      });
      if (!alreadyTaken) {
        employeeId = matchedEmp.id;
      }
    }
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      lastLoginAt: new Date(),
      ...(employeeId && !user.employeeId ? { employeeId } : {}),
    },
  });

  const rolePerm = await prisma.rolePermission.findUnique({
    where: { roleName: user.role },
  });
  const moduleAccess = normalizeModuleAccess(
    rolePerm?.moduleAccessJson,
    user.role
  );
  const redirectTo = getFirstAllowedHref(moduleAccess, user.role);

  const sessionUser: SessionUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    employeeId: employeeId ?? null,
  };

  const token = await signSessionToken(sessionUser);
  return { sessionUser, token, redirectTo };
}

export function setAuthSessionCookie(res: NextResponse, token: string) {
  res.cookies.set(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export function getGoogleOAuthConfig() {
  const clientId = (
    process.env.GOOGLE_CLIENT_ID ||
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
    ""
  ).trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  return {
    clientId,
    clientSecret,
    configured: Boolean(clientId && clientSecret),
  };
}

export async function processVerifiedGoogleIdentity(params: {
  email: string;
  name: string;
  mode: "login" | "signup";
  origin: string;
  /** true when Google itself verified the email (real OAuth); skips our extra confirmation email */
  googleVerified?: boolean;
}): Promise<
  | {
      signedIn: true;
      session: { sessionUser: SessionUser; token: string; redirectTo: string };
    }
  | { signedIn: false; pendingVerification?: false; error: string; status: number }
  | {
      signedIn: false;
      pendingVerification: true;
      email: string;
      emailSent: boolean;
      confirmUrl: string;
      mailtoUrl: string;
      message: string;
    }
> {
  const email = params.email.trim().toLowerCase();
  const fallbackName = email.split("@")[0] || "Portal User";
  const name = params.name.trim() || fallbackName;

  const demo = await getDemoControlState();
  if (!demo.enabled && !(await isDemoRepoOwnerRequest())) {
    return {
      signedIn: false,
      error: demo.pausedMessage,
      status: 503,
    };
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing?.status === "DISABLED") {
    return {
      signedIn: false,
      error:
        "This login account has been disabled. Please contact HR or your Administrator.",
      status: 403,
    };
  }

  if (
    existing &&
    (existing.status === "ACTIVE" ||
      (existing.status === "INVITED" && params.mode === "login") ||
      (params.googleVerified && existing.status === "INVITED"))
  ) {
    if (existing.status === "INVITED") {
      await prisma.user.update({
        where: { id: existing.id },
        data: {
          status: "ACTIVE",
          inviteToken: null,
          inviteExpiresAt: null,
        },
      });
    }
    const session = await finalizeUserLoginSession(existing.id);
    return { signedIn: true, session };
  }

  if (!existing && params.mode === "login") {
    return {
      signedIn: false,
      error: `No account found for ${email}. Please use the Sign Up tab to create one, or ask your administrator for an invite.`,
      status: 404,
    };
  }

  // Google already verified this email: activate without a second confirmation email
  if (params.googleVerified) {
    let userId: string;
    if (existing) {
      await prisma.user.update({
        where: { id: existing.id },
        data: { status: "ACTIVE", inviteToken: null, inviteExpiresAt: null },
      });
      userId = existing.id;
    } else {
      const resolved = await resolveAutoLinkAndRoleForSignup(email);
      const created = await prisma.user.create({
        data: {
          name,
          email,
          passwordHash: "",
          role: resolved.role,
          status: "ACTIVE",
          employeeId: resolved.employeeId,
          organizationId: resolved.organizationId,
        },
      });
      userId = created.id;
    }
    const session = await finalizeUserLoginSession(userId);
    return { signedIn: true, session };
  }

  // New user via Google/Gmail Sign-Up, PENDING_VERIFICATION, or INVITED in signup mode
  const nonce = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  let savedUser;
  if (existing) {
    savedUser = await prisma.user.update({
      where: { id: existing.id },
      data: {
        name: existing.name || name,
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
        passwordHash: "",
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
  const verifyUrl = `${params.origin}/verify-email?token=${encodeURIComponent(
    token
  )}`;
  const delivery = await sendSignupVerificationEmail({
    recipientName: savedUser.name,
    recipientEmail: savedUser.email,
    roleLabel: rolePerm?.label || savedUser.role,
    verifyUrl,
  });

  return {
    signedIn: false,
    pendingVerification: true,
    email: savedUser.email,
    emailSent: delivery.sent,
    confirmUrl: verifyUrl,
    mailtoUrl: delivery.mailtoUrl,
    message: delivery.sent
      ? `Confirmation link sent to ${savedUser.email}. Please confirm your email to activate your workspace login.`
      : `Google account registered! Open the confirmation link below to verify ${savedUser.email} and activate your workspace login.`,
  };
}
