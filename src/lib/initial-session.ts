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
  doesUserBelongToOrganizations,
  getActiveOrganizationContext,
} from "@/lib/organization-store";
import type {
  ApprovalNotificationItem,
  SessionSnapshot,
} from "@/components/AppShell";
import {
  getDemoControlState,
  isDemoRepoOwnerRequest,
} from "@/lib/demo-control";

/**
 * Server-side preloader for the authenticated workspace session, RBAC maps,
 * pending approvals, and organization branding so RootLayout hydrates
 * AppShell on initial SSR paint without any post-mount access flicker.
 */
export async function getInitialSessionSnapshot(): Promise<SessionSnapshot | null> {
  try {
    await ensureBootstrapped();
    const session = await getSessionUser();
    if (!session) {
      return null;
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
      return null;
    }

    const [demoControl, isDemoOwner] = await Promise.all([
      getDemoControlState(),
      isDemoRepoOwnerRequest(),
    ]);
    if (!demoControl.enabled && !isDemoOwner) {
      return null;
    }

    const fullAccess = isFullAccessRole(dbUser.role);
    const canManage = canManageAccessSettings(dbUser.role);

    const [rolePerm, orgCtx, managedUsersRaw] = await Promise.all([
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
      canManage
        ? prisma.user.findMany({
            select: {
              id: true,
              role: true,
              organizationId: true,
              allowedOrgIdsJson: true,
              employee: { select: { organizationId: true, company: true } },
            },
          })
        : Promise.resolve([]),
    ]);
    const managedUserCount = !canManage
      ? 0
      : isSystemAdminRole(dbUser.role)
      ? managedUsersRaw.length
      : managedUsersRaw.filter(
          (u) =>
            !isSystemAdminRole(u.role) &&
            (u.id === dbUser.id ||
              doesUserBelongToOrganizations(
                u,
                orgCtx.organizations,
                orgCtx.allPolicies
              ))
        ).length;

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

    const [pendingApprovalsCount, resolvedApprovalNotifications] =
      await Promise.all([
        prisma.changeApprovalRequest.count({ where: pendingWhere }),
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
      ]);

    const notifications: ApprovalNotificationItem[] =
      resolvedApprovalNotifications.map((item) => ({
        id: item.id,
        module: item.module,
        actionType: item.actionType,
        title: item.title,
        status: item.status === "REJECTED" ? "REJECTED" : "APPROVED",
        reviewedBy: item.reviewedBy ?? null,
        reviewedByRole: item.reviewedByRole ?? null,
        reviewNote: item.reviewNote ?? null,
        reviewedAt: item.reviewedAt ? item.reviewedAt.toISOString() : null,
        requesterNotified: Boolean(item.requesterNotified),
        createdAt: item.createdAt.toISOString(),
      }));

    return {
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
      userCount: managedUserCount,
      roleLabel: rolePerm?.label || dbUser.role,
      moduleAccess: normalizeModuleAccess(
        rolePerm?.moduleAccessJson,
        dbUser.role
      ),
      profileAccess: normalizeProfileAccess(
        rolePerm?.profileAccessJson,
        dbUser.role
      ),
      documentAccess: normalizeDocumentAccess(
        rolePerm?.documentAccessJson,
        dbUser.role
      ),
      policyAccess: normalizePolicyAccess(rolePerm?.policyAccess, dbUser.role),
      pendingApprovalsCount,
      approvalNotifications: notifications,
      organization: orgCtx.activeOrganization,
      organizations: orgCtx.organizations,
      activeOrganizationId: orgCtx.activeOrganizationId,
      demoEnabled: demoControl.enabled,
      isDemoOwner,
    };
  } catch {
    return null;
  }
}
