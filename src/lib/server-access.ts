import { prisma } from "@/lib/prisma";
import { getSessionUser, type SessionUser } from "@/lib/auth";
import {
  isFullAccessRole,
  isSystemAdminRole,
  normalizeDocumentAccess,
  normalizeModuleAccess,
  normalizePolicyAccess,
  normalizeProfileAccess,
  normalizeRoleDataScope,
  type DocumentAccessConfig,
  type ModuleAccessMap,
  type PolicyAccessLevel,
  type ProfileAccessMap,
  type RoleDataScope,
} from "@/lib/rbac";
import {
  doesEmployeeBelongToOrg,
  getActiveOrganizationContext,
} from "@/lib/organization-store";
import { getDemoControlState, isDemoRepoOwnerRequest } from "@/lib/demo-control";

export interface ServerAccessContext {
  session: SessionUser | null;
  isFullAccess: boolean; // true for ADMIN & MANAGER
  role: string;
  userId: string;
  userName: string;
  userEmail: string;
  selfEmployeeId: string | null;
  dataScope: RoleDataScope;
  moduleAccess: ModuleAccessMap;
  profileAccess: ProfileAccessMap;
  documentAccess: DocumentAccessConfig;
  policyAccess: PolicyAccessLevel;
}

export async function getAccessContext(): Promise<ServerAccessContext | null> {
  const session = await getSessionUser();
  if (!session) return null;

  const dbUser = await prisma.user.findUnique({
    where: { id: session.id },
  });
  if (
    !dbUser ||
    dbUser.status === "DISABLED" ||
    dbUser.status === "PENDING_VERIFICATION"
  ) {
    return null;
  }

  const role = dbUser.role || session.role || "EMPLOYEE";
  const demo = await getDemoControlState();
  if (!demo.enabled && !(await isDemoRepoOwnerRequest())) {
    return null;
  }
  const full = isFullAccessRole(role);

  let selfEmployeeId = dbUser.employeeId || null;
  if (!selfEmployeeId) {
    const matched = await prisma.employee.findFirst({
      where: {
        OR: [{ email: dbUser.email }, { workEmail: dbUser.email }],
      },
    });
    if (matched) {
      selfEmployeeId = matched.id;
      const alreadyLinked = await prisma.user.findUnique({
        where: { employeeId: matched.id },
      });
      if (!alreadyLinked) {
        await prisma.user.update({
          where: { id: dbUser.id },
          data: { employeeId: matched.id },
        });
      }
    }
  }

  const rolePerm = await prisma.rolePermission.findUnique({
    where: { roleName: role },
  });

  const moduleAccess = normalizeModuleAccess(rolePerm?.moduleAccessJson, role);
  const dataScope = normalizeRoleDataScope(
    rolePerm?.moduleAccessJson,
    moduleAccess,
    role
  );

  return {
    session: {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      role,
      employeeId: selfEmployeeId,
    },
    isFullAccess: full,
    role,
    userId: dbUser.id,
    userName: dbUser.name,
    userEmail: dbUser.email,
    selfEmployeeId,
    dataScope,
    moduleAccess,
    profileAccess: normalizeProfileAccess(rolePerm?.profileAccessJson, role),
    documentAccess: normalizeDocumentAccess(rolePerm?.documentAccessJson, role),
    policyAccess: normalizePolicyAccess(rolePerm?.policyAccess, role),
  };
}

export async function resolveScopedEmployeeIds(
  ctx: ServerAccessContext,
  explicitOrgId?: string | null
) {
  const isAdmin = isSystemAdminRole(ctx.role);
  const cleanOrgId =
    explicitOrgId && explicitOrgId !== "ALL" ? explicitOrgId.trim() : null;
  const orgCtx = await getActiveOrganizationContext({
    explicitOrgId: cleanOrgId,
    userId: ctx.userId,
  });

  if (cleanOrgId && !isAdmin && !orgCtx.explicitOrgAllowed) {
    return {
      isAdmin,
      orgCtx,
      forbiddenOrg: true,
      allowedOrgEmployeeIds: new Set<string>(),
    };
  }

  const allEmployees = await prisma.employee.findMany({
    select: { id: true, organizationId: true, company: true },
  });

  const scopedEmployees = cleanOrgId
    ? allEmployees.filter((emp) =>
        doesEmployeeBelongToOrg(
          emp,
          orgCtx.activeOrganization,
          orgCtx.allOrganizations
        )
      )
    : isAdmin
    ? allEmployees
    : allEmployees.filter((emp) =>
        orgCtx.organizations.some((org) =>
          doesEmployeeBelongToOrg(emp, org, orgCtx.allOrganizations)
        )
      );

  return {
    isAdmin,
    orgCtx,
    forbiddenOrg: false,
    allowedOrgEmployeeIds: new Set(scopedEmployees.map((e) => e.id)),
  };
}

export async function createChangeApprovalRequest(params: {
  ctx: ServerAccessContext;
  module: string;
  actionType: string;
  targetId?: string | null;
  title: string;
  beforeData?: unknown;
  proposedData: unknown;
}) {
  return await prisma.changeApprovalRequest.create({
    data: {
      requesterId: params.ctx.userId,
      requesterName: params.ctx.userName,
      requesterEmail: params.ctx.userEmail,
      requesterRole: params.ctx.role,
      employeeId: params.ctx.selfEmployeeId,
      module: params.module,
      actionType: params.actionType,
      targetId: params.targetId || null,
      title: params.title,
      beforeDataJson: JSON.stringify(params.beforeData ?? {}),
      proposedDataJson: JSON.stringify(params.proposedData ?? {}),
      status: "PENDING",
    },
  });
}
