import bcrypt from "bcryptjs";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import {
  getDefaultDocumentAccess,
  getDefaultRolePermissions,
  getProfileFieldAccess,
  isFullAccessRole,
  isSystemAdminRole,
  normalizeDocumentAccess,
  normalizeModuleAccess,
  normalizePolicyAccess,
  normalizeProfileAccess,
  type DocumentAccessConfig,
  type ModuleAccessMap,
  type PolicyAccessLevel,
  type ProfileAccessMap,
} from "@/lib/rbac";
import {
  ensureOrganizationsLoaded,
  getActiveOrganizationContext,
  parseAllowedOrgIds,
} from "@/lib/organization-store";
import { trySendInviteEmail } from "@/lib/email-invite";

export interface EmployeePortalAccessInput {
  enablePortalLogin?: boolean;
  linkedRole?: string | null;
  loginEmail?: string | null;
  loginMode?: "INVITE" | "PASSWORD" | string;
  password?: string | null;
  allowedOrgIds?: string[] | null;
  restrictOrgs?: boolean;
}

export interface AppliedPortalAccessResult {
  changed: boolean;
  error?: string;
  status?: number;
  linkedRole?: string | null;
  isContractRole?: boolean;
  loginEmail?: string | null;
  loginStatus?: string | null;
  allowedOrgIds?: string[];
  inviteUrl?: string | null;
  mailtoUrl?: string | null;
  emailSent?: boolean;
}

export interface RolePortalInfoPayload {
  linkedRole?: string | null;
  actualLinkedRole?: string | null;
  roleLabel?: string | null;
  isContractRole?: boolean;
  hasLoginAccount: boolean;
  loginEmail?: string | null;
  loginStatus?: string | null;
  lastLoginAt?: string | null;
  allowedOrgIds?: string[];
  permissionsSummary?: {
    moduleAccess: ModuleAccessMap;
    profileAccess: ProfileAccessMap;
    documentAccess: DocumentAccessConfig;
    policyAccess: PolicyAccessLevel;
  };
}

function normalizeAllowedOrgList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(raw.map((x) => String(x || "").trim()).filter(Boolean))
  );
}

/**
 * Shared server-only helper to link or update an employee's portal User account,
 * assigned workspace Role, and allowed Organization list across Profile & Employee APIs.
 */
export async function applyEmployeePortalAccessUpdate(params: {
  employeeId: string;
  actingUserId: string;
  actingUserName: string;
  actingUserEmail: string;
  origin?: string;
  input: EmployeePortalAccessInput;
  allowLinkedRoleChange?: boolean;
  allowAllowedOrgIdsChange?: boolean;
  allowEnableLogin?: boolean;
}): Promise<AppliedPortalAccessResult> {
  const {
    employeeId,
    actingUserId,
    actingUserName,
    actingUserEmail,
    origin,
    input,
    allowLinkedRoleChange = true,
    allowAllowedOrgIdsChange = true,
    allowEnableLogin = true,
  } = params;

  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    include: { user: true },
  });
  if (!employee) {
    return { changed: false, error: "Employee not found.", status: 404 };
  }

  const [allPolicies, actingUser, actingOrgCtx] = await Promise.all([
    ensureOrganizationsLoaded(),
    prisma.user.findUnique({
      where: { id: actingUserId },
      select: { role: true },
    }),
    getActiveOrganizationContext({ userId: actingUserId }),
  ]);
  const validOrgIds = new Set(allPolicies.map((p) => p.id));
  const actingIsAdmin = actingUser ? isSystemAdminRole(actingUser.role) : true;
  const actingAllowedSet = new Set(actingOrgCtx.organizations.map((o) => o.id));

  // Ensure RolePermission exists if assigning a standard role
  const requestedRole =
    input.linkedRole !== undefined && input.linkedRole !== null
      ? String(input.linkedRole).trim().toUpperCase()
      : undefined;

  if (!actingIsAdmin) {
    if (requestedRole === "ADMIN") {
      return {
        changed: false,
        error: "Only Admin can assign the Admin role.",
        status: 403,
      };
    }
    if (employee.user && isSystemAdminRole(employee.user.role)) {
      return {
        changed: false,
        error: "Only Admin can modify Administrator portal access.",
        status: 403,
      };
    }
    if (Array.isArray(input.allowedOrgIds)) {
      const requestedAllowed = normalizeAllowedOrgList(input.allowedOrgIds);
      if (requestedAllowed.some((oid) => !actingAllowedSet.has(oid))) {
        return {
          changed: false,
          error: "You can only grant access to organizations assigned to you.",
          status: 403,
        };
      }
    }
  }

  if (requestedRole) {
    const roleExists = await prisma.rolePermission.findUnique({
      where: { roleName: requestedRole },
      select: { roleName: true },
    });
    if (!roleExists) {
      const def = getDefaultRolePermissions(requestedRole);
      if (["ADMIN", "MANAGER", "EMPLOYEE", "ACCOUNTANT"].includes(requestedRole)) {
        await prisma.rolePermission.upsert({
          where: { roleName: requestedRole },
          update: {},
          create: {
            roleName: requestedRole,
            label: def.label,
            description: def.description,
            isSystem: def.isSystem,
            isContractBased: false,
            moduleAccessJson: JSON.stringify(def.moduleAccess),
            profileAccessJson: JSON.stringify(def.profileAccess),
            documentAccessJson: JSON.stringify(def.documentAccess),
            policyAccess: def.policyAccess,
          },
        });
      } else {
        return {
          changed: false,
          error: `Role '${requestedRole}' does not exist.`,
          status: 400,
        };
      }
    }
  }

  // Case A: Employee already has a linked login user
  if (employee.user) {
    const updateUserData: {
      role?: string;
      allowedOrgIdsJson?: string;
      organizationId?: string | null;
    } = {};

    if (allowLinkedRoleChange && requestedRole && requestedRole !== employee.user.role) {
      if (employee.user.id === actingUserId && requestedRole !== "ADMIN") {
        return {
          changed: false,
          error: "You cannot remove your own ADMIN role from your active session.",
          status: 400,
        };
      }
      updateUserData.role = requestedRole;
    }

    if (allowAllowedOrgIdsChange && input.allowedOrgIds !== undefined) {
      const cleaned =
        input.restrictOrgs === false
          ? []
          : normalizeAllowedOrgList(input.allowedOrgIds).filter((id) =>
              validOrgIds.has(id)
            );
      const nextJson = JSON.stringify(cleaned);
      if (nextJson !== (employee.user.allowedOrgIdsJson || "[]")) {
        updateUserData.allowedOrgIdsJson = nextJson;
      }
    }

    if (
      employee.organizationId &&
      employee.organizationId !== employee.user.organizationId
    ) {
      updateUserData.organizationId = employee.organizationId;
    }

    let finalUser = employee.user;
    if (Object.keys(updateUserData).length > 0) {
      finalUser = await prisma.user.update({
        where: { id: employee.user.id },
        data: updateUserData,
      });
    }

    const rolePerm = await prisma.rolePermission.findUnique({
      where: { roleName: finalUser.role },
      select: { isContractBased: true },
    });

    return {
      changed: Object.keys(updateUserData).length > 0,
      linkedRole: finalUser.role,
      isContractRole: Boolean(rolePerm?.isContractBased),
      loginEmail: finalUser.email,
      loginStatus: finalUser.status,
      allowedOrgIds: parseAllowedOrgIds(finalUser.allowedOrgIdsJson),
    };
  }

  // Case B: Employee does not yet have a User account
  if (!allowEnableLogin || !input.enablePortalLogin) {
    return { changed: false };
  }

  const email = String(
    input.loginEmail || employee.workEmail || employee.email || ""
  )
    .trim()
    .toLowerCase();
  if (!email) {
    return {
      changed: false,
      error: "Portal login email is required to enable portal access.",
      status: 400,
    };
  }

  const nextRole = requestedRole || "EMPLOYEE";
  const cleanedAllowedOrgs =
    input.restrictOrgs === false
      ? []
      : normalizeAllowedOrgList(input.allowedOrgIds).filter((id) =>
          validOrgIds.has(id)
        );
  const allowedOrgIdsJson = JSON.stringify(cleanedAllowedOrgs);

  const existingByEmail = await prisma.user.findUnique({ where: { email } });
  if (existingByEmail) {
    if (existingByEmail.employeeId && existingByEmail.employeeId !== employeeId) {
      return {
        changed: false,
        error: `Email ${email} is already linked to another employee.`,
        status: 409,
      };
    }
    if (existingByEmail.status === "ACTIVE" && input.loginMode === "PASSWORD") {
      return {
        changed: false,
        error: `An active login account with email ${email} already exists.`,
        status: 409,
      };
    }
  }

  const mode = input.loginMode === "PASSWORD" ? "PASSWORD" : "INVITE";
  const password = String(input.password || "");

  if (mode === "PASSWORD") {
    if (existingByEmail) {
      return {
        changed: false,
        error: `A user account with email ${email} already exists.`,
        status: 409,
      };
    }
    if (password.length < 4) {
      return {
        changed: false,
        error: "Portal password must be at least 4 characters.",
        status: 400,
      };
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const created = await prisma.user.create({
      data: {
        name: employee.name,
        email,
        passwordHash,
        role: nextRole,
        status: "ACTIVE",
        organizationId: employee.organizationId || null,
        allowedOrgIdsJson,
        employeeId,
      },
    });
    const rolePerm = await prisma.rolePermission.findUnique({
      where: { roleName: created.role },
      select: { isContractBased: true },
    });
    return {
      changed: true,
      linkedRole: created.role,
      isContractRole: Boolean(rolePerm?.isContractBased),
      loginEmail: created.email,
      loginStatus: created.status,
      allowedOrgIds: parseAllowedOrgIds(created.allowedOrgIdsJson),
    };
  }

  // INVITE mode
  const inviteToken = crypto.randomBytes(24).toString("hex");
  const inviteExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const savedUser = existingByEmail
    ? await prisma.user.update({
        where: { id: existingByEmail.id },
        data: {
          name: employee.name,
          role: nextRole,
          status: "INVITED",
          organizationId: employee.organizationId || existingByEmail.organizationId,
          allowedOrgIdsJson,
          employeeId,
          inviteToken,
          inviteExpiresAt,
          invitedBy: actingUserEmail,
        },
      })
    : await prisma.user.create({
        data: {
          name: employee.name,
          email,
          passwordHash: "",
          role: nextRole,
          status: "INVITED",
          organizationId: employee.organizationId || null,
          allowedOrgIdsJson,
          employeeId,
          inviteToken,
          inviteExpiresAt,
          invitedBy: actingUserEmail,
        },
      });

  const orgCtx = await getActiveOrganizationContext({
    explicitOrgId: employee.organizationId || null,
    userId: actingUserId,
  });
  const baseOrigin = origin || "http://localhost:3000";
  const inviteUrl = `${baseOrigin}/accept-invite?token=${inviteToken}`;
  const emailRes = await trySendInviteEmail({
    recipientName: employee.name,
    recipientEmail: email,
    roleLabel: nextRole,
    companyName:
      orgCtx.activeOrganization.companyName || "OpsPulse Enterprises Pvt. Ltd.",
    brandName: orgCtx.activeOrganization.brandName || "OpsPulse",
    inviteUrl,
    invitedByName: actingUserName,
  });

  const rolePerm = await prisma.rolePermission.findUnique({
    where: { roleName: savedUser.role },
    select: { isContractBased: true },
  });

  return {
    changed: true,
    linkedRole: savedUser.role,
    isContractRole: Boolean(rolePerm?.isContractBased),
    loginEmail: savedUser.email,
    loginStatus: savedUser.status,
    allowedOrgIds: parseAllowedOrgIds(savedUser.allowedOrgIdsJson),
    inviteUrl,
    mailtoUrl: emailRes.mailtoUrl,
    emailSent: emailRes.sent,
  };
}

/**
 * Builds the `rolePortalInfo` payload filtered by roleProfileAccess rules for `/api/my-profile`.
 */
export function buildEmployeeRolePortalInfo(params: {
  employeeUser: {
    email: string;
    role: string;
    status: string;
    allowedOrgIdsJson: string | null;
    lastLoginAt: Date | null;
  } | null;
  targetRole: string;
  previewRole: string;
  targetRolePerm: {
    label: string;
    isContractBased: boolean;
    moduleAccessJson: string;
    profileAccessJson: string;
    documentAccessJson: string;
    policyAccess: string;
  } | null;
  viewerProfileAccess: ProfileAccessMap;
}): RolePortalInfoPayload | null {
  const {
    employeeUser,
    targetRole,
    previewRole,
    targetRolePerm,
    viewerProfileAccess,
  } = params;

  if (viewerProfileAccess.rolePortalAccess === "HIDDEN") {
    return null;
  }

  const canSeeRole =
    getProfileFieldAccess(
      viewerProfileAccess,
      "rolePortalAccess",
      "linkedRole",
      previewRole
    ) !== "HIDDEN";
  const canSeeLogin =
    getProfileFieldAccess(
      viewerProfileAccess,
      "rolePortalAccess",
      "loginEmail",
      previewRole
    ) !== "HIDDEN";
  const canSeeOrgs =
    getProfileFieldAccess(
      viewerProfileAccess,
      "rolePortalAccess",
      "allowedOrgIds",
      previewRole
    ) !== "HIDDEN";
  const canSeeOverview =
    getProfileFieldAccess(
      viewerProfileAccess,
      "rolePortalAccess",
      "permissionsOverview",
      previewRole
    ) !== "HIDDEN";

  if (!canSeeRole && !canSeeLogin && !canSeeOrgs && !canSeeOverview) {
    return null;
  }

  const def = getDefaultRolePermissions(targetRole);
  const fullTarget = isFullAccessRole(targetRole);

  const payload: RolePortalInfoPayload = {
    hasLoginAccount: Boolean(employeeUser),
  };

  if (canSeeRole) {
    payload.linkedRole = targetRole;
    payload.actualLinkedRole = employeeUser?.role || null;
    payload.roleLabel = targetRolePerm?.label || def.label;
    payload.isContractRole = Boolean(targetRolePerm?.isContractBased);
  }

  if (canSeeLogin) {
    payload.loginEmail = employeeUser?.email || null;
    payload.loginStatus = employeeUser?.status || "NOT_LINKED";
    payload.lastLoginAt = employeeUser?.lastLoginAt
      ? employeeUser.lastLoginAt.toISOString()
      : null;
  }

  if (canSeeOrgs) {
    payload.allowedOrgIds = parseAllowedOrgIds(employeeUser?.allowedOrgIdsJson);
  }

  if (canSeeOverview) {
    payload.permissionsSummary = {
      moduleAccess: normalizeModuleAccess(
        targetRolePerm?.moduleAccessJson,
        targetRole
      ),
      profileAccess: normalizeProfileAccess(
        targetRolePerm?.profileAccessJson,
        targetRole
      ),
      documentAccess: fullTarget
        ? getDefaultDocumentAccess(targetRole)
        : normalizeDocumentAccess(targetRolePerm?.documentAccessJson, targetRole),
      policyAccess: fullTarget
        ? "WRITE"
        : normalizePolicyAccess(targetRolePerm?.policyAccess, targetRole),
    };
  }

  return payload;
}
