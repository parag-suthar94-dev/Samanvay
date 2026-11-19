import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { canManageAccessSettings, isSystemAdminRole } from "@/lib/rbac";
import { trySendInviteEmail } from "@/lib/email-invite";
import { resolvePublicOrigin } from "@/lib/public-origin";
import {
  doesEmployeeBelongToOrg,
  doesUserBelongToOrganizations,
  ensureOrganizationsLoaded,
  getActiveOrganizationContext,
  parseAllowedOrgIds,
  serializeOrganization,
} from "@/lib/organization-store";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const currentUser = await getSessionUser();
  if (!currentUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canManageAccessSettings(currentUser.role)) {
    return NextResponse.json(
      { error: "Only Admin and Manager can view user accounts." },
      { status: 403 }
    );
  }

  const origin = resolvePublicOrigin(req);
  const [users, employees, roles, policies, callerOrgCtx] = await Promise.all([
    prisma.user.findMany({
      include: {
        employee: {
          select: {
            id: true,
            empCode: true,
            name: true,
            email: true,
            workEmail: true,
            department: true,
            designation: true,
            organizationId: true,
            company: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.employee.findMany({
      where: { isActive: true },
      select: {
        id: true,
        empCode: true,
        name: true,
        email: true,
        workEmail: true,
        department: true,
        designation: true,
        organizationId: true,
        company: true,
        user: { select: { id: true, email: true, status: true, role: true } },
      },
      orderBy: { empCode: "asc" },
    }),
    prisma.rolePermission.findMany({
      select: { roleName: true, label: true, isSystem: true },
      orderBy: { createdAt: "asc" },
    }),
    ensureOrganizationsLoaded(),
    getActiveOrganizationContext({ userId: currentUser.id }),
  ]);

  const isAdminCaller = isSystemAdminRole(currentUser.role);
  const organizations = isAdminCaller
    ? policies.map(serializeOrganization)
    : callerOrgCtx.organizations;

  const scopedUsers = isAdminCaller
    ? users
    : users.filter(
        (u) =>
          !isSystemAdminRole(u.role) &&
          (u.id === currentUser.id ||
            doesUserBelongToOrganizations(
              u,
              callerOrgCtx.organizations,
              policies
            ))
      );

  const scopedEmployees = isAdminCaller
    ? employees
    : employees.filter((e) =>
        callerOrgCtx.organizations.some((org) => doesEmployeeBelongToOrg(e, org))
      );

  const scopedRoles = isAdminCaller
    ? roles
    : roles.filter((r) => !isSystemAdminRole(r.roleName));

  const sanitizedUsers = scopedUsers.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    status: u.status,
    organizationId: u.organizationId ?? null,
    allowedOrgIds: parseAllowedOrgIds(u.allowedOrgIdsJson),
    employeeId: u.employeeId,
    employee: u.employee,
    invitedBy: u.invitedBy,
    inviteExpiresAt: u.inviteExpiresAt,
    inviteUrl:
      u.status === "INVITED" && u.inviteToken
        ? `${origin}/accept-invite?token=${u.inviteToken}`
        : null,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
  }));

  return NextResponse.json({
    users: sanitizedUsers,
    employees: scopedEmployees,
    roles: scopedRoles,
    organizations,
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
      { error: "Only Admin and Manager can invite or create user accounts." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const employeeId = body.employeeId ? String(body.employeeId) : null;
    let name = String(body.name || "").trim();
    let email = String(body.email || "").trim().toLowerCase();
    const role = String(body.role || "EMPLOYEE").trim().toUpperCase();
    const mode = body.mode === "PASSWORD" ? "PASSWORD" : "INVITE";
    const password = String(body.password || "");
    let organizationId: string | null =
      body.organizationId !== undefined
        ? body.organizationId
          ? String(body.organizationId).trim()
          : null
        : null;

    const isAdminCaller = isSystemAdminRole(currentUser.role);
    const [allPolicies, callerOrgCtx] = await Promise.all([
      ensureOrganizationsLoaded(),
      getActiveOrganizationContext({ userId: currentUser.id }),
    ]);
    const validPolicySet = new Set(allPolicies.map((p) => p.id));
    const callerAllowedSet = new Set(callerOrgCtx.organizations.map((o) => o.id));

    if (!isAdminCaller && role === "ADMIN") {
      return NextResponse.json(
        { error: "Only Admin can create or invite Administrator accounts." },
        { status: 403 }
      );
    }

    if (employeeId) {
      const emp = await prisma.employee.findUnique({ where: { id: employeeId } });
      if (emp) {
        if (
          !isAdminCaller &&
          !callerOrgCtx.organizations.some((org) => doesEmployeeBelongToOrg(emp, org))
        ) {
          return NextResponse.json(
            { error: "You can only link employees within organizations assigned to you." },
            { status: 403 }
          );
        }
        if (!name) name = emp.name;
        if (!email) email = (emp.workEmail || emp.email || "").trim().toLowerCase();
        if (body.organizationId === undefined && emp.organizationId) {
          organizationId = emp.organizationId;
        }
      }
    }

    if (!isAdminCaller) {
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

    let cleanedAllowedOrgIds: string[] | undefined = undefined;
    if (Array.isArray(body.allowedOrgIds)) {
      cleanedAllowedOrgIds = Array.from(
        new Set(
          body.allowedOrgIds
            .map((x: unknown) => String(x || "").trim())
            .filter((x: string) => validPolicySet.has(x))
        )
      );
      if (
        cleanedAllowedOrgIds.length > 0 &&
        (!organizationId || !cleanedAllowedOrgIds.includes(organizationId))
      ) {
        organizationId = cleanedAllowedOrgIds[0];
      }
    }
    const normalizedAllowedOrgIdsJson =
      cleanedAllowedOrgIds !== undefined
        ? JSON.stringify(cleanedAllowedOrgIds)
        : undefined;

    const matchedAssignOrg = organizationId
      ? allPolicies.find((p) => p.id === organizationId) || null
      : null;
    if (organizationId && !matchedAssignOrg) {
      organizationId = null;
    }

    if (!name || !email) {
      return NextResponse.json(
        { error: "Full Name and valid Email Address are required." },
        { status: 400 }
      );
    }

    // Check if employee is already linked to a different user
    if (employeeId) {
      const linkedUser = await prisma.user.findUnique({ where: { employeeId } });
      if (linkedUser && linkedUser.email !== email) {
        return NextResponse.json(
          {
            error: `This employee is already linked to login ${linkedUser.email}.`,
          },
          { status: 409 }
        );
      }
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing && !isAdminCaller && isSystemAdminRole(existing.role)) {
      return NextResponse.json(
        { error: "Only Admin can modify Administrator accounts." },
        { status: 403 }
      );
    }

    if (mode === "INVITE") {
      const inviteToken = crypto.randomBytes(24).toString("hex");
      const inviteExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      let savedUser;
      if (existing) {
        // If user already exists as INVITED (or re-inviting), refresh invite token!
        if (existing.status === "ACTIVE" && !body.forceReinvite) {
          return NextResponse.json(
            {
              error:
                "An active login account with this email already exists. Use 'Resend / Reset Password Invite' if they need a new password link.",
            },
            { status: 409 }
          );
        }
        savedUser = await prisma.user.update({
          where: { id: existing.id },
          data: {
            name,
            role,
            status: "INVITED",
            ...(body.organizationId !== undefined || organizationId !== null
              ? { organizationId }
              : {}),
            ...(normalizedAllowedOrgIdsJson !== undefined
              ? { allowedOrgIdsJson: normalizedAllowedOrgIdsJson }
              : {}),
            ...(employeeId ? { employeeId } : {}),
            inviteToken,
            inviteExpiresAt,
            invitedBy: currentUser.email,
          },
        });
      } else {
        savedUser = await prisma.user.create({
          data: {
            name,
            email,
            passwordHash: "",
            role,
            status: "INVITED",
            organizationId,
            ...(normalizedAllowedOrgIdsJson !== undefined
              ? { allowedOrgIdsJson: normalizedAllowedOrgIdsJson }
              : {}),
            employeeId,
            inviteToken,
            inviteExpiresAt,
            invitedBy: currentUser.email,
          },
        });
      }

      if (employeeId && matchedAssignOrg && body.organizationId !== undefined) {
        await prisma.employee.update({
          where: { id: employeeId },
          data: {
            organizationId: matchedAssignOrg.id,
            company: matchedAssignOrg.companyName,
          },
        });
      }

      const orgCtx = await getActiveOrganizationContext({
        explicitOrgId: organizationId,
        userId: currentUser.id,
      });
      const mailOrg = matchedAssignOrg || orgCtx.activeOrganization;
      const origin = resolvePublicOrigin(req);
      const inviteUrl = `${origin}/accept-invite?token=${inviteToken}`;
      const emailResult = await trySendInviteEmail({
        recipientName: name,
        recipientEmail: email,
        roleLabel: role,
        companyName: mailOrg.companyName || "Samanvay Unified Operations",
        brandName: mailOrg.brandName || "Samanvay",
        inviteUrl,
        invitedByName: currentUser.name,
      });

      return NextResponse.json(
        {
          user: {
            id: savedUser.id,
            name: savedUser.name,
            email: savedUser.email,
            role: savedUser.role,
            status: savedUser.status,
            organizationId: savedUser.organizationId ?? null,
            allowedOrgIds: parseAllowedOrgIds(savedUser.allowedOrgIdsJson),
            employeeId: savedUser.employeeId,
          },
          inviteUrl,
          mailtoUrl: emailResult.mailtoUrl,
          emailSent: emailResult.sent,
          emailSubject: emailResult.subject,
          emailPreview: emailResult.textBody,
        },
        { status: 201 }
      );
    }

    // Direct password creation
    if (existing) {
      return NextResponse.json(
        { error: "A user with this email already exists." },
        { status: 409 }
      );
    }
    if (password.length < 4) {
      return NextResponse.json(
        { error: "Password must be at least 4 characters." },
        { status: 400 }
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
        ...(normalizedAllowedOrgIdsJson !== undefined
          ? { allowedOrgIdsJson: normalizedAllowedOrgIdsJson }
          : {}),
        employeeId,
      },
    });

    if (employeeId && matchedAssignOrg && body.organizationId !== undefined) {
      await prisma.employee.update({
        where: { id: employeeId },
        data: {
          organizationId: matchedAssignOrg.id,
          company: matchedAssignOrg.companyName,
        },
      });
    }

    return NextResponse.json(
      {
        user: {
          id: created.id,
          name: created.name,
          email: created.email,
          role: created.role,
          status: created.status,
          organizationId: created.organizationId ?? null,
          allowedOrgIds: parseAllowedOrgIds(created.allowedOrgIdsJson),
          employeeId: created.employeeId,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/users error:", err);
    return NextResponse.json(
      { error: "Failed to save or invite user account." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  await ensureBootstrapped();
  const currentUser = await getSessionUser();
  if (!currentUser || !canManageAccessSettings(currentUser.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const id = String(body.id || "");
    if (!id) {
      return NextResponse.json({ error: "User ID required." }, { status: 400 });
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

    const isAdminCaller = isSystemAdminRole(currentUser.role);
    const callerAllowedSet = new Set(callerOrgCtx.organizations.map((o) => o.id));
    const validPolicySet = new Set(allPolicies.map((p) => p.id));

    if (!isAdminCaller) {
      if (isSystemAdminRole(target.role)) {
        return NextResponse.json(
          { error: "Only Admin can modify Administrator accounts." },
          { status: 403 }
        );
      }
      if (
        target.id !== currentUser.id &&
        !doesUserBelongToOrganizations(
          target,
          callerOrgCtx.organizations,
          allPolicies
        )
      ) {
        return NextResponse.json(
          { error: "You can only manage users within organizations assigned to you." },
          { status: 403 }
        );
      }
    }

    // Action: RESEND_INVITE (works for INVITED or password reset via invite link)
    if (body.action === "RESEND_INVITE") {
      const inviteToken = crypto.randomBytes(24).toString("hex");
      const inviteExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const updated = await prisma.user.update({
        where: { id },
        data: {
          status: "INVITED",
          inviteToken,
          inviteExpiresAt,
          invitedBy: currentUser.email,
        },
      });

      const orgCtx = await getActiveOrganizationContext({
        explicitOrgId: updated.organizationId,
        userId: currentUser.id,
      });
      const mailOrg = orgCtx.activeOrganization;
      const inviteUrl = `${resolvePublicOrigin(req)}/accept-invite?token=${inviteToken}`;
      const emailResult = await trySendInviteEmail({
        recipientName: updated.name,
        recipientEmail: updated.email,
        roleLabel: updated.role,
        companyName: mailOrg.companyName || "Samanvay Unified Operations",
        brandName: mailOrg.brandName || "Samanvay",
        inviteUrl,
        invitedByName: currentUser.name,
      });

      return NextResponse.json({
        ok: true,
        inviteUrl,
        mailtoUrl: emailResult.mailtoUrl,
        emailSent: emailResult.sent,
        emailPreview: emailResult.textBody,
      });
    }

    const updateData: Record<string, unknown> = {};
    if (body.role !== undefined) {
      const nextRole = String(body.role).trim().toUpperCase();
      if (!isAdminCaller && nextRole === "ADMIN") {
        return NextResponse.json(
          { error: "Only Admin can assign the Admin role." },
          { status: 403 }
        );
      }
      if (id === currentUser.id && currentUser.role === "ADMIN" && nextRole !== "ADMIN") {
        return NextResponse.json(
          { error: "You cannot downgrade your own Admin role." },
          { status: 400 }
        );
      }
      updateData.role = nextRole;
    }
    if (body.status !== undefined) {
      if (id === currentUser.id && body.status === "DISABLED") {
        return NextResponse.json(
          { error: "You cannot disable your own signed-in account." },
          { status: 400 }
        );
      }
      updateData.status = String(body.status);
    }
    if (body.employeeId !== undefined) {
      updateData.employeeId = body.employeeId ? String(body.employeeId) : null;
    }
    if (!isAdminCaller) {
      if (body.organizationId !== undefined && body.organizationId) {
        const rawOrg = String(body.organizationId).trim();
        if (rawOrg && !callerAllowedSet.has(rawOrg)) {
          return NextResponse.json(
            { error: "You can only assign organizations assigned to you." },
            { status: 403 }
          );
        }
      }
      if (Array.isArray(body.allowedOrgIds)) {
        const rawIds = body.allowedOrgIds
          .map((x: unknown) => String(x || "").trim())
          .filter(Boolean);
        if (rawIds.some((oid: string) => !callerAllowedSet.has(oid))) {
          return NextResponse.json(
            { error: "You can only assign organizations assigned to you." },
            { status: 403 }
          );
        }
      }
    }

    if (Array.isArray(body.allowedOrgIds)) {
      const cleanedAllowed: string[] = Array.from(
        new Set(
          body.allowedOrgIds
            .map((x: unknown) => String(x || "").trim())
            .filter((x: string) => validPolicySet.has(x))
        )
      );
      updateData.allowedOrgIdsJson = JSON.stringify(cleanedAllowed);
      const rawBodyOrg =
        body.organizationId !== undefined
          ? body.organizationId
            ? String(body.organizationId).trim()
            : null
          : undefined;
      const tentativeOrgId =
        rawBodyOrg !== undefined
          ? rawBodyOrg && validPolicySet.has(rawBodyOrg)
            ? rawBodyOrg
            : null
          : target.organizationId;
      if (body.organizationId !== undefined) {
        updateData.organizationId = tentativeOrgId;
      }
      if (
        cleanedAllowed.length > 0 &&
        (!tentativeOrgId || !cleanedAllowed.includes(tentativeOrgId))
      ) {
        updateData.organizationId = cleanedAllowed[0];
      }
    } else if (body.organizationId !== undefined) {
      const rawOrg = body.organizationId
        ? String(body.organizationId).trim()
        : null;
      const nextPrimary =
        rawOrg && validPolicySet.has(rawOrg)
          ? rawOrg
          : !isAdminCaller
          ? callerOrgCtx.activeOrganizationId
          : null;
      updateData.organizationId = nextPrimary;
      const prevAllowed = parseAllowedOrgIds(target.allowedOrgIdsJson);
      if (prevAllowed.length <= 1) {
        updateData.allowedOrgIdsJson = nextPrimary
          ? JSON.stringify([nextPrimary])
          : "[]";
      } else if (nextPrimary && !prevAllowed.includes(nextPrimary)) {
        updateData.allowedOrgIdsJson = JSON.stringify([
          nextPrimary,
          ...prevAllowed,
        ]);
      }
    }

    if (body.name !== undefined && String(body.name).trim()) {
      updateData.name = String(body.name).trim();
    }
    if (body.newPassword && String(body.newPassword).length >= 4) {
      updateData.passwordHash = await bcrypt.hash(String(body.newPassword), 10);
      updateData.status = "ACTIVE";
      updateData.inviteToken = null;
    }

    const updated = await prisma.user.update({
      where: { id },
      data: updateData,
    });

    if (
      updateData.organizationId !== undefined &&
      updated.employeeId &&
      updated.organizationId
    ) {
      const orgPolicy = await prisma.attendancePolicy.findUnique({
        where: { id: updated.organizationId },
      });
      if (orgPolicy) {
        await prisma.employee.update({
          where: { id: updated.employeeId },
          data: {
            organizationId: orgPolicy.id,
            company: orgPolicy.companyName,
          },
        });
      }
    }

    return NextResponse.json({
      ok: true,
      user: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        role: updated.role,
        status: updated.status,
        organizationId: updated.organizationId ?? null,
        allowedOrgIds: parseAllowedOrgIds(updated.allowedOrgIdsJson),
        employeeId: updated.employeeId,
      },
    });
  } catch (err) {
    console.error("PATCH /api/users error:", err);
    return NextResponse.json(
      { error: "Could not update user account." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  await ensureBootstrapped();
  const currentUser = await getSessionUser();
  if (!currentUser || !canManageAccessSettings(currentUser.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "User ID required." }, { status: 400 });
  }
  if (id === currentUser.id) {
    return NextResponse.json(
      { error: "You cannot delete your own signed-in account." },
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
