import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { AUTH_COOKIE, signSessionToken } from "@/lib/auth";
import { createChangeApprovalRequest, getAccessContext } from "@/lib/server-access";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function safeParseObj(raw?: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function GET() {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: ctx.userId },
    include: {
      employee: {
        select: {
          id: true,
          name: true,
          empCode: true,
          email: true,
          workEmail: true,
        },
      },
    },
  });

  if (
    !dbUser ||
    dbUser.status === "DISABLED" ||
    dbUser.status === "PENDING_VERIFICATION"
  ) {
    return NextResponse.json({ error: "Account unavailable" }, { status: 401 });
  }

  const [pendingRow, recentRows] = await Promise.all([
    prisma.changeApprovalRequest.findFirst({
      where: {
        requesterId: dbUser.id,
        actionType: "CHANGE_LOGIN_EMAIL",
        status: "PENDING",
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.changeApprovalRequest.findMany({
      where: {
        requesterId: dbUser.id,
        actionType: "CHANGE_LOGIN_EMAIL",
        status: { in: ["APPROVED", "REJECTED"] },
      },
      orderBy: { reviewedAt: "desc" },
      take: 5,
    }),
  ]);

  let pendingEmailRequest: {
    id: string;
    currentEmail: string;
    requestedEmail: string;
    syncWorkEmail: boolean;
    syncPersonalEmail: boolean;
    reason: string;
    createdAt: string;
  } | null = null;

  if (pendingRow) {
    const beforeObj = safeParseObj(pendingRow.beforeDataJson);
    const propObj = safeParseObj(pendingRow.proposedDataJson);
    pendingEmailRequest = {
      id: pendingRow.id,
      currentEmail: String(beforeObj.loginEmail || dbUser.email),
      requestedEmail: String(propObj.loginEmail || ""),
      syncWorkEmail: Boolean(propObj.syncWorkEmail),
      syncPersonalEmail: Boolean(propObj.syncPersonalEmail),
      reason: propObj.reason ? String(propObj.reason) : "",
      createdAt: pendingRow.createdAt.toISOString(),
    };
  }

  const recentEmailDecisions = recentRows.map((row) => {
    const beforeObj = safeParseObj(row.beforeDataJson);
    const propObj = safeParseObj(row.proposedDataJson);
    return {
      id: row.id,
      title: row.title,
      status: row.status,
      previousEmail: String(beforeObj.loginEmail || ""),
      requestedEmail: String(propObj.loginEmail || ""),
      reviewedBy: row.reviewedBy,
      reviewedByRole: row.reviewedByRole,
      reviewNote: row.reviewNote,
      reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  });

  return NextResponse.json({
    account: {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role,
      status: dbUser.status,
      lastLoginAt: dbUser.lastLoginAt ? dbUser.lastLoginAt.toISOString() : null,
      employeeId: dbUser.employeeId,
      workEmail: dbUser.employee?.workEmail ?? null,
      personalEmail: dbUser.employee?.email ?? null,
    },
    pendingEmailRequest,
    recentEmailDecisions,
  });
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: ctx.userId },
    include: {
      employee: {
        select: {
          id: true,
          email: true,
          workEmail: true,
        },
      },
    },
  });

  if (
    !dbUser ||
    dbUser.status === "DISABLED" ||
    dbUser.status === "PENDING_VERIFICATION"
  ) {
    return NextResponse.json({ error: "Account unavailable" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body.action || "").trim().toUpperCase();

    if (action === "CHANGE_PASSWORD") {
      const currentPassword = String(body.currentPassword || "");
      const newPassword = String(body.newPassword || "");
      const confirmPassword = String(body.confirmPassword || "");

      if (!currentPassword || !newPassword || !confirmPassword) {
        return NextResponse.json(
          { error: "Current password, new password, and confirmation password are required." },
          { status: 400 }
        );
      }

      const validCurrent = dbUser.passwordHash
        ? await bcrypt.compare(currentPassword, dbUser.passwordHash)
        : false;
      if (!validCurrent) {
        return NextResponse.json(
          { error: "Current password is incorrect." },
          { status: 401 }
        );
      }

      if (newPassword.length < 8) {
        return NextResponse.json(
          { error: "New password must be at least 8 characters long." },
          { status: 400 }
        );
      }

      if (!(/[A-Za-z]/.test(newPassword) && /[0-9]/.test(newPassword))) {
        return NextResponse.json(
          { error: "New password must contain at least one letter and one number." },
          { status: 400 }
        );
      }

      if (newPassword !== confirmPassword) {
        return NextResponse.json(
          { error: "New password and confirmation password do not match." },
          { status: 400 }
        );
      }

      if (newPassword === currentPassword) {
        return NextResponse.json(
          { error: "New password must be different from your current password." },
          { status: 400 }
        );
      }

      const passwordHash = await bcrypt.hash(newPassword, 10);
      await prisma.user.update({
        where: { id: dbUser.id },
        data: {
          passwordHash,
          status: "ACTIVE",
        },
      });

      const token = await signSessionToken({
        id: dbUser.id,
        name: dbUser.name,
        email: dbUser.email,
        role: dbUser.role,
        employeeId: dbUser.employeeId,
      });

      const res = NextResponse.json({
        ok: true,
        message: "Your password has been updated securely.",
      });
      res.cookies.set(AUTH_COOKIE, token, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
      return res;
    }

    if (action === "REQUEST_EMAIL_CHANGE") {
      const newEmail = String(body.newEmail || "").trim().toLowerCase();
      const currentPassword = String(body.currentPassword || "");
      const reason = String(body.reason || "").trim();
      const syncWorkEmail = Boolean(body.syncWorkEmail);
      const syncPersonalEmail = Boolean(body.syncPersonalEmail);

      if (!EMAIL_RE.test(newEmail)) {
        return NextResponse.json(
          { error: "Please enter a valid email address." },
          { status: 400 }
        );
      }

      if (newEmail === dbUser.email.toLowerCase()) {
        return NextResponse.json(
          { error: "New email must be different from your current login email." },
          { status: 400 }
        );
      }

      if (!currentPassword) {
        return NextResponse.json(
          { error: "Current password is required to verify your identity." },
          { status: 400 }
        );
      }

      const validCurrent = dbUser.passwordHash
        ? await bcrypt.compare(currentPassword, dbUser.passwordHash)
        : false;
      if (!validCurrent) {
        return NextResponse.json(
          {
            error:
              "Current password is incorrect. Please verify your password to request an email change.",
          },
          { status: 401 }
        );
      }

      const existingPending = await prisma.changeApprovalRequest.findFirst({
        where: {
          requesterId: dbUser.id,
          actionType: "CHANGE_LOGIN_EMAIL",
          status: "PENDING",
        },
      });
      if (existingPending) {
        return NextResponse.json(
          {
            error:
              "You already have a pending email change request. Cancel it first if you wish to submit a different email.",
          },
          { status: 409 }
        );
      }

      const existingEmailOwner = await prisma.user.findUnique({
        where: { email: newEmail },
      });
      if (existingEmailOwner) {
        return NextResponse.json(
          { error: "This email address is already registered to another portal account." },
          { status: 409 }
        );
      }

      const beforeData: Record<string, unknown> = {
        loginEmail: dbUser.email,
        ...(syncWorkEmail && dbUser.employee
          ? { workEmail: dbUser.employee.workEmail }
          : {}),
        ...(syncPersonalEmail && dbUser.employee
          ? { email: dbUser.employee.email }
          : {}),
      };

      const proposedData: Record<string, unknown> = {
        loginEmail: newEmail,
        syncWorkEmail,
        syncPersonalEmail,
        ...(reason ? { reason } : {}),
      };

      const approval = await createChangeApprovalRequest({
        ctx,
        module: "PROFILE",
        actionType: "CHANGE_LOGIN_EMAIL",
        targetId: dbUser.id,
        title: `Login Email Change Request (${dbUser.email} → ${newEmail})`,
        beforeData,
        proposedData,
      });

      return NextResponse.json(
        {
          ok: true,
          pendingApproval: true,
          approvalId: approval.id,
          message:
            "Login email change request submitted for approval! Your current email remains active until approved by Admin, Manager, or an authorized approver.",
        },
        { status: 202 }
      );
    }

    if (action === "CANCEL_EMAIL_CHANGE") {
      const requestId = String(body.requestId || "").trim();
      if (!requestId) {
        return NextResponse.json(
          { error: "Request ID is required." },
          { status: 400 }
        );
      }

      const existingReq = await prisma.changeApprovalRequest.findFirst({
        where: {
          id: requestId,
          requesterId: dbUser.id,
          actionType: "CHANGE_LOGIN_EMAIL",
          status: "PENDING",
        },
      });
      if (!existingReq) {
        return NextResponse.json(
          { error: "Pending email change request not found." },
          { status: 404 }
        );
      }

      await prisma.changeApprovalRequest.delete({
        where: { id: requestId },
      });

      return NextResponse.json({
        ok: true,
        message: "Pending email change request cancelled.",
      });
    }

    return NextResponse.json(
      { error: "Unsupported security action." },
      { status: 400 }
    );
  } catch (err) {
    console.error("POST /api/my-profile/security error:", err);
    return NextResponse.json(
      { error: "Failed to process account security request." },
      { status: 500 }
    );
  }
}
