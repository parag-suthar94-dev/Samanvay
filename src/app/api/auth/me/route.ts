import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import {
  canApproveAllChangeRequests,
  canApproveProfileAndEmailRequests,
  canManageAccessSettings,
  isFullAccessRole,
  isSystemAdminRole,
  normalizeDocumentAccess,
  normalizeModuleAccess,
  normalizePolicyAccess,
  normalizeProfileAccess,
} from "@/lib/rbac";
import {
  doesEmployeeBelongToOrg,
  doesUserBelongToOrganizations,
  ensureOrganizationsLoaded,
  getActiveOrganizationContext,
} from "@/lib/organization-store";
import { trySendInviteEmail } from "@/lib/email-invite";
import {
  getDemoControlState,
  isDemoRepoOwnerRequest,
} from "@/lib/demo-control";
import { resolvePublicOrigin } from "@/lib/public-origin";

export async function GET() {
  await ensureBootstrapped();
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: session.id },
    include: {
      employee: {
        select: {
          id: true,
          empCode: true,
          name: true,
          photoUrl: true,
          department: true,
          designation: true,
          organizationId: true,
          company: true,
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

  const fullAccess = isFullAccessRole(dbUser.role);
  const canManage = canManageAccessSettings(dbUser.role);
  const [demoControl, isDemoOwner] = await Promise.all([
    getDemoControlState(),
    isDemoRepoOwnerRequest(),
  ]);

  if (!demoControl.enabled && !isDemoOwner) {
    return NextResponse.json(
      {
        error: demoControl.pausedMessage,
        demoPaused: true,
        demoControl: {
          enabled: false,
          pausedMessage: demoControl.pausedMessage,
          updatedAt: demoControl.updatedAt,
          isDemoOwner: false,
        },
      },
      { status: 503 }
    );
  }

  const [rolePerm, orgCtx, resolvedApprovalNotifications, rawUsers] =
    await Promise.all([
      prisma.rolePermission.findUnique({ where: { roleName: dbUser.role } }),
      getActiveOrganizationContext({
        userId: dbUser.id,
        preloadedUser: {
          id: dbUser.id,
          role: dbUser.role,
          organizationId: dbUser.organizationId ?? null,
          allowedOrgIdsJson: dbUser.allowedOrgIdsJson,
          employee: dbUser.employee
            ? {
                organizationId: dbUser.employee.organizationId ?? null,
                company: dbUser.employee.company ?? null,
              }
            : null,
        },
      }),
      prisma.changeApprovalRequest.findMany({
        where: {
          requesterId: dbUser.id,
          status: { in: ["APPROVED", "REJECTED"] },
        },
        select: {
          id: true,
          module: true,
          actionType: true,
          title: true,
          status: true,
          reviewedBy: true,
          reviewedByRole: true,
          reviewNote: true,
          reviewedAt: true,
          requesterNotified: true,
          createdAt: true,
        },
        orderBy: [{ reviewedAt: "desc" }, { createdAt: "desc" }],
        take: 15,
      }),
      canManage
        ? prisma.user.findMany({
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              status: true,
              organizationId: true,
              allowedOrgIdsJson: true,
              employeeId: true,
              inviteToken: true,
              inviteExpiresAt: true,
              lastLoginAt: true,
              createdAt: true,
              employee: {
                select: {
                  id: true,
                  empCode: true,
                  name: true,
                  department: true,
                  designation: true,
                  organizationId: true,
                  company: true,
                },
              },
            },
            orderBy: { createdAt: "asc" },
          })
        : Promise.resolve([]),
    ]);

  const moduleAccess = normalizeModuleAccess(
    rolePerm?.moduleAccessJson,
    dbUser.role
  );
  const canAllApprovals = canApproveAllChangeRequests(
    moduleAccess,
    dbUser.role
  );
  const canProfileApprovals = canApproveProfileAndEmailRequests(
    moduleAccess,
    dbUser.role
  );

  const pendingWhere = canAllApprovals
    ? { status: "PENDING" }
    : canProfileApprovals
    ? {
        status: "PENDING",
        OR: [
          { requesterId: dbUser.id },
          { module: { in: ["PROFILE", "EMPLOYEE"] } },
          { actionType: "CHANGE_LOGIN_EMAIL" },
        ],
      }
    : { requesterId: dbUser.id, status: "PENDING" };

  const pendingApprovalsCount = await prisma.changeApprovalRequest.count({
    where: pendingWhere,
  });

  const profileAccess = normalizeProfileAccess(
    rolePerm?.profileAccessJson,
    dbUser.role
  );
  const documentAccess = normalizeDocumentAccess(
    rolePerm?.documentAccessJson,
    dbUser.role
  );
  const policyAccess = normalizePolicyAccess(
    rolePerm?.policyAccess,
    dbUser.role
  );
  const users = isSystemAdminRole(dbUser.role)
    ? rawUsers
    : rawUsers.filter(
        (u) =>
          !isSystemAdminRole(u.role) &&
          (u.id === dbUser.id ||
            doesUserBelongToOrganizations(
              u,
              orgCtx.organizations,
              orgCtx.allPolicies
            ))
      );

  return NextResponse.json({
    user: {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role,
      status: dbUser.status,
      organizationId: dbUser.organizationId ?? null,
      employeeId: dbUser.employeeId,
      employee: dbUser.employee
        ? {
            id: dbUser.employee.id,
            empCode: dbUser.employee.empCode,
            name: dbUser.employee.name,
            photoUrl: dbUser.employee.photoUrl ?? null,
            department: dbUser.employee.department,
            designation: dbUser.employee.designation,
          }
        : null,
    },
    userCount: users.length,
    permissions: {
      roleLabel: rolePerm?.label || dbUser.role,
      canManageAccess: canManage,
      isFullAccess: fullAccess,
      moduleAccess,
      profileAccess,
      documentAccess,
      policyAccess,
      pendingApprovalsCount,
      approvalNotifications: resolvedApprovalNotifications,
    },
    organization: orgCtx.activeOrganization,
    organizations: orgCtx.organizations,
    activeOrganizationId: orgCtx.activeOrganizationId,
    demoControl: {
      enabled: demoControl.enabled,
      pausedMessage: demoControl.pausedMessage,
      updatedAt: demoControl.updatedAt,
      isDemoOwner,
    },
    users,
  });
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const currentUser = await getSessionUser();
  if (!currentUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canManageAccessSettings(currentUser.role)) {
    return NextResponse.json(
      { error: "Only Admin and Manager can create or invite user accounts." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const role = String(body.role || "EMPLOYEE").trim().toUpperCase();
    const mode = body.mode === "INVITE" ? "INVITE" : "PASSWORD";
    const employeeId = body.employeeId ? String(body.employeeId) : null;
    let organizationId = body.organizationId ? String(body.organizationId).trim() : null;

    const isAdminCaller = isSystemAdminRole(currentUser.role);
    const [allPolicies, callerOrgCtx] = await Promise.all([
      ensureOrganizationsLoaded(),
      getActiveOrganizationContext({ userId: currentUser.id }),
    ]);
    const validPolicySet = new Set(allPolicies.map((p) => p.id));
    const callerAllowedSet = new Set(callerOrgCtx.organizations.map((o) => o.id));

    if (!isAdminCaller) {
      if (role === "ADMIN") {
        return NextResponse.json(
          { error: "Only Admin can create or invite Administrator accounts." },
          { status: 403 }
        );
      }
      if (organizationId && !callerAllowedSet.has(organizationId)) {
        return NextResponse.json(
          { error: "You can only assign users to organizations assigned to you." },
          { status: 403 }
        );
      }
      if (!organizationId) {
        organizationId = callerOrgCtx.activeOrganizationId;
      }
      if (Array.isArray(body.allowedOrgIds)) {
        const rawIds = body.allowedOrgIds
          .map((x: unknown) => String(x || "").trim())
          .filter(Boolean);
        if (rawIds.some((oid: string) => !callerAllowedSet.has(oid))) {
          return NextResponse.json(
            { error: "You can only assign users to organizations assigned to you." },
            { status: 403 }
          );
        }
      }
    }

    const cleanedAllowedIds: string[] = Array.isArray(body.allowedOrgIds)
      ? Array.from(
          new Set(
            body.allowedOrgIds
              .map((x: unknown) => String(x || "").trim())
              .filter((x: string) => validPolicySet.has(x))
          )
        )
      : [];
    if (
      cleanedAllowedIds.length > 0 &&
      (!organizationId || !cleanedAllowedIds.includes(organizationId))
    ) {
      organizationId = cleanedAllowedIds[0];
    }
    const allowedOrgIdsJson = JSON.stringify(cleanedAllowedIds);

    if (employeeId) {
      const emp = await prisma.employee.findUnique({ where: { id: employeeId } });
      if (
        emp &&
        !isAdminCaller &&
        !callerOrgCtx.organizations.some((org) => doesEmployeeBelongToOrg(emp, org))
      ) {
        return NextResponse.json(
          { error: "You can only link employees within organizations assigned to you." },
          { status: 403 }
        );
      }
    }

    if (!name || !email) {
      return NextResponse.json(
        { error: "Full name and email address are required." },
        { status: 400 }
      );
    }

    if (mode === "PASSWORD" && password.length < 4) {
      return NextResponse.json(
        { error: "Password must be at least 4 characters." },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: "A user account with this email already exists." },
        { status: 409 }
      );
    }

    if (employeeId) {
      const linked = await prisma.user.findUnique({ where: { employeeId } });
      if (linked) {
        return NextResponse.json(
          { error: "This employee is already linked to another login account." },
          { status: 409 }
        );
      }
    }

    if (mode === "INVITE") {
      const inviteToken = crypto.randomBytes(24).toString("hex");
      const inviteExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const created = await prisma.user.create({
        data: {
          name,
          email,
          passwordHash: "",
          role,
          status: "INVITED",
          organizationId,
          allowedOrgIdsJson,
          employeeId,
          inviteToken,
          inviteExpiresAt,
          invitedBy: currentUser.email,
        },
      });

      const orgCtx = await getActiveOrganizationContext({
        explicitOrgId: organizationId,
        userId: currentUser.id,
      });
      const targetOrg = orgCtx.activeOrganization;
      const origin = resolvePublicOrigin(req);
      const inviteUrl = `${origin}/accept-invite?token=${inviteToken}`;
      const emailResult = await trySendInviteEmail({
        recipientName: name,
        recipientEmail: email,
        roleLabel: role,
        companyName: targetOrg.companyName || "Samanvay Unified Operations",
        brandName: targetOrg.brandName || "Samanvay",
        inviteUrl,
        invitedByName: currentUser.name,
      });

      return NextResponse.json(
        {
          user: created,
          inviteUrl,
          mailtoUrl: emailResult.mailtoUrl,
          emailSent: emailResult.sent,
          emailPreview: emailResult.textBody,
        },
        { status: 201 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role,
        status: "ACTIVE",
        organizationId,
        allowedOrgIdsJson,
        employeeId,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        organizationId: true,
        employeeId: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (err) {
    console.error("Create user error:", err);
    return NextResponse.json(
      { error: "Failed to create login account." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const currentUser = await getSessionUser();
  if (!currentUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canManageAccessSettings(currentUser.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "User ID required." }, { status: 400 });
  }
  if (id === currentUser.id) {
    return NextResponse.json(
      { error: "You cannot delete your own currently signed-in account." },
      { status: 400 }
    );
  }

  const [target, allPolicies, callerOrgCtx] = await Promise.all([
    prisma.user.findUnique({
      where: { id },
      include: { employee: { select: { organizationId: true, company: true } } },
    }),
    ensureOrganizationsLoaded(),
    getActiveOrganizationContext({ userId: currentUser.id }),
  ]);
  if (!target) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }
  if (!isSystemAdminRole(currentUser.role)) {
    if (isSystemAdminRole(target.role)) {
      return NextResponse.json(
        { error: "Only Admin can delete Administrator accounts." },
        { status: 403 }
      );
    }
    if (
      !doesUserBelongToOrganizations(
        target,
        callerOrgCtx.organizations,
        allPolicies
      )
    ) {
      return NextResponse.json(
        { error: "You can only delete users within organizations assigned to you." },
        { status: 403 }
      );
    }
  }

  await prisma.user.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
