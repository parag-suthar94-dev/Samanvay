import { cookies } from "next/headers";
import type { AttendancePolicy } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { isFullAccessRole, isSystemAdminRole } from "@/lib/rbac";
import { parsePayslipConfig, type PayslipConfig } from "@/lib/payslip-config";
import { parsePortalThemeConfig, type PortalThemeConfig } from "@/lib/portal-theme";

export const ACTIVE_ORG_COOKIE = "stock_att_org";

export interface OrganizationData {
  id: string;
  isDefault: boolean;
  brandName: string;
  companyName: string;
  companyTagline: string;
  companyAddress: string;
  companyLogo: string | null;
  companyEmail: string;
  companyPhone: string;
  companyWebsite: string;
  companyTaxId: string;
  payslipConfig: PayslipConfig;
  portalTheme: PortalThemeConfig;
}

export class OrganizationStoreError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "OrganizationStoreError";
    this.status = status;
  }
}

export function serializeOrganization(policy: AttendancePolicy): OrganizationData {
  return {
    id: policy.id,
    isDefault: Boolean(policy.isDefault),
    brandName: policy.brandName || "OpsPulse",
    companyName: policy.companyName,
    companyTagline: policy.companyTagline || "",
    companyAddress: policy.companyAddress,
    companyLogo: policy.companyLogo || null,
    companyEmail: policy.companyEmail || "",
    companyPhone: policy.companyPhone || "",
    companyWebsite: policy.companyWebsite || "",
    companyTaxId: policy.companyTaxId || "",
    payslipConfig: parsePayslipConfig(policy.payslipConfigJson),
    portalTheme: parsePortalThemeConfig(policy.portalThemeJson),
  };
}

export function parseAllowedOrgIds(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .map((item) => String(item || "").trim())
          .filter(Boolean)
      )
    );
  } catch {
    return [];
  }
}

function generateOrganizationId(): string {
  return `org_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

export async function ensureOrganizationsLoaded(): Promise<AttendancePolicy[]> {
  let rows = await prisma.attendancePolicy.findMany({
    where: { isActive: true },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });

  if (rows.length === 0) {
    const existingDefault = await prisma.attendancePolicy.findUnique({
      where: { id: "default" },
    });
    if (existingDefault) {
      const revived = await prisma.attendancePolicy.update({
        where: { id: "default" },
        data: { isActive: true, isDefault: true },
      });
      rows = [revived];
    } else {
      const created = await prisma.attendancePolicy.create({
        data: {
          id: "default",
          isDefault: true,
          isActive: true,
          brandName: "OpsPulse",
          companyName: "OpsPulse Enterprises Pvt. Ltd.",
          companyAddress: "2nd Floor, Corporate Tech Park, Mumbai - 400001",
          companyEmail: "hr@opspulse.in",
          companyPhone: "+91 22 4000 8800",
          companyWebsite: "https://opspulse.in",
          companyTaxId: "GSTIN: 27AABCO1234F1Z5 • TAN: MUMO12345B",
          workingDays: "1,2,3,4,5,6",
          weeklyWorkingHours: 48,
          salaryDivisorMode: "WORKING_DAYS",
        },
      });
      rows = [created];
    }
  }

  const defaults = rows.filter((r) => r.isDefault);
  let chosenDefaultId: string | null = null;
  if (defaults.length === 0) {
    const fallbackRow = rows.find((r) => r.id === "default") || rows[0];
    chosenDefaultId = fallbackRow.id;
  } else if (defaults.length > 1) {
    const latest = [...defaults].sort(
      (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()
    )[0];
    chosenDefaultId = latest.id;
  }

  if (chosenDefaultId) {
    await Promise.all(
      rows
        .filter((r) => r.isDefault !== (r.id === chosenDefaultId))
        .map((r) =>
          prisma.attendancePolicy.update({
            where: { id: r.id },
            data: { isDefault: r.id === chosenDefaultId },
          })
        )
    );
    rows = await prisma.attendancePolicy.findMany({
      where: { isActive: true },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });
  }

  return rows;
}

export function resolveAccessibleOrganizationsForUser(
  params: {
    role?: string | null;
    organizationId?: string | null;
    allowedOrgIdsJson?: string | null;
    employeeOrgId?: string | null;
    employeeCompany?: string | null;
  },
  allPolicies: AttendancePolicy[]
): {
  accessiblePolicies: AttendancePolicy[];
  preferredPolicy: AttendancePolicy;
} {
  const defaultPolicy =
    allPolicies.find((p) => p.isDefault) || allPolicies[0];

  const byUserOrg = params.organizationId
    ? allPolicies.find((p) => p.id === params.organizationId)
    : undefined;
  const byEmpOrg = params.employeeOrgId
    ? allPolicies.find((p) => p.id === params.employeeOrgId)
    : undefined;
  const empCompClean = (params.employeeCompany || "").trim().toLowerCase();
  const byEmpCompany = empCompClean
    ? allPolicies.find(
        (p) =>
          p.companyName.trim().toLowerCase() === empCompClean ||
          p.brandName.trim().toLowerCase() === empCompClean
      )
    : undefined;

  let accessiblePolicies = allPolicies;
  if (!isSystemAdminRole(params.role)) {
    const explicitRestricted = parseAllowedOrgIds(params.allowedOrgIdsJson);
    if (explicitRestricted.length > 0) {
      const allowedSet = new Set(
        [params.organizationId, ...explicitRestricted].filter((x): x is string =>
          Boolean(x && x.trim())
        )
      );
      const filtered = allPolicies.filter((p) => allowedSet.has(p.id));
      accessiblePolicies =
        filtered.length > 0
          ? filtered
          : [byUserOrg || byEmpOrg || byEmpCompany || defaultPolicy];
    } else {
      const singleAssigned =
        byUserOrg || byEmpOrg || byEmpCompany || defaultPolicy;
      accessiblePolicies = [singleAssigned];
    }
  }

  const candidatePreferred =
    byUserOrg || byEmpOrg || byEmpCompany || defaultPolicy;
  const preferredPolicy = accessiblePolicies.some(
    (p) => p.id === candidatePreferred.id
  )
    ? candidatePreferred
    : accessiblePolicies[0] || defaultPolicy;

  return {
    accessiblePolicies,
    preferredPolicy,
  };
}

export function doesUserBelongToOrganizations(
  user: {
    role?: string | null;
    organizationId?: string | null;
    allowedOrgIdsJson?: string | null;
    employee?: { organizationId?: string | null; company?: string | null } | null;
  },
  targetOrgs: { id: string }[],
  allPolicies: AttendancePolicy[]
): boolean {
  if (targetOrgs.length === 0 || allPolicies.length === 0) return false;
  const targetIds = new Set(targetOrgs.map((o) => o.id));
  const { accessiblePolicies } = resolveAccessibleOrganizationsForUser(
    {
      role: user.role,
      organizationId: user.organizationId,
      allowedOrgIdsJson: user.allowedOrgIdsJson,
      employeeOrgId: user.employee?.organizationId ?? null,
      employeeCompany: user.employee?.company ?? null,
    },
    allPolicies
  );
  return accessiblePolicies.some((p) => targetIds.has(p.id));
}

export interface PreloadedOrgUser {
  id: string;
  role: string;
  organizationId: string | null;
  allowedOrgIdsJson: string;
  employee: { organizationId: string | null; company: string | null } | null;
}

export async function getActiveOrganizationContext(options?: {
  explicitOrgId?: string | null;
  userId?: string | null;
  preloadedUser?: PreloadedOrgUser | null;
}) {
  const allPolicies = await ensureOrganizationsLoaded();
  const defaultPolicy =
    allPolicies.find((p) => p.isDefault) || allPolicies[0];

  let cookieOrgId: string | null = null;
  try {
    const cookieStore = await cookies();
    cookieOrgId = cookieStore.get(ACTIVE_ORG_COOKIE)?.value || null;
  } catch {
    cookieOrgId = null;
  }

  let dbUser: PreloadedOrgUser | null = null;

  if (options?.preloadedUser !== undefined) {
    dbUser = options.preloadedUser;
  } else {
    let targetUserId = options?.userId ?? null;
    if (!targetUserId) {
      try {
        const session = await getSessionUser();
        targetUserId = session?.id ?? null;
      } catch {
        targetUserId = null;
      }
    }

    if (targetUserId) {
      dbUser = await prisma.user.findUnique({
        where: { id: targetUserId },
        select: {
          id: true,
          role: true,
          organizationId: true,
          allowedOrgIdsJson: true,
          employee: {
            select: {
              organizationId: true,
              company: true,
            },
          },
        },
      });
    }
  }

  const { accessiblePolicies, preferredPolicy } = dbUser
    ? resolveAccessibleOrganizationsForUser(
        {
          role: dbUser.role,
          organizationId: dbUser.organizationId,
          allowedOrgIdsJson: dbUser.allowedOrgIdsJson,
          employeeOrgId: dbUser.employee?.organizationId ?? null,
          employeeCompany: dbUser.employee?.company ?? null,
        },
        allPolicies
      )
    : { accessiblePolicies: allPolicies, preferredPolicy: defaultPolicy };

  const explicitClean = (options?.explicitOrgId || "").trim();
  const explicitOrgExists = explicitClean
    ? allPolicies.some((p) => p.id === explicitClean)
    : true;
  const explicitOrgAllowed = explicitClean
    ? dbUser && !isSystemAdminRole(dbUser.role)
      ? accessiblePolicies.some((p) => p.id === explicitClean)
      : explicitOrgExists
    : true;
  const byExplicit = explicitClean
    ? dbUser && !isSystemAdminRole(dbUser.role)
      ? accessiblePolicies.find((p) => p.id === explicitClean)
      : allPolicies.find((p) => p.id === explicitClean)
    : undefined;
  const byCookie = cookieOrgId
    ? accessiblePolicies.find((p) => p.id === cookieOrgId)
    : undefined;

  const activePolicy = byExplicit || byCookie || preferredPolicy;

  return {
    activePolicy,
    activeOrganization: serializeOrganization(activePolicy),
    activeOrganizationId: activePolicy.id,
    organizations: accessiblePolicies.map(serializeOrganization),
    allOrganizations: allPolicies.map(serializeOrganization),
    accessiblePolicies,
    allPolicies,
    explicitOrgExists,
    explicitOrgAllowed,
    defaultPolicy,
  };
}

export function resolveEmployeeOrganization(
  emp: { organizationId?: string | null; company?: string | null },
  allOrgs: OrganizationData[],
  fallback: OrganizationData
): OrganizationData {
  if (emp.organizationId) {
    const byId = allOrgs.find((o) => o.id === emp.organizationId);
    if (byId) return byId;
  }
  const comp = (emp.company || "").trim().toLowerCase();
  if (comp) {
    const byName = allOrgs.find(
      (o) =>
        o.companyName.trim().toLowerCase() === comp ||
        o.brandName.trim().toLowerCase() === comp
    );
    if (byName) return byName;
  }
  return fallback;
}

export function resolveOrgAssignment(
  input: { organizationId?: unknown; company?: unknown },
  policies: AttendancePolicy[],
  fallbackPolicy: AttendancePolicy
): {
  organizationId: string | null;
  company: string;
  policy: AttendancePolicy;
} {
  const rawOrgId =
    typeof input.organizationId === "string"
      ? input.organizationId.trim()
      : "";
  if (rawOrgId) {
    const byId = policies.find((p) => p.id === rawOrgId);
    if (byId) {
      return {
        organizationId: byId.id,
        company: byId.companyName,
        policy: byId,
      };
    }
  }

  const rawComp =
    typeof input.company === "string" ? input.company.trim() : "";
  if (rawComp) {
    const compLower = rawComp.toLowerCase();
    const byName = policies.find(
      (p) =>
        p.companyName.trim().toLowerCase() === compLower ||
        p.brandName.trim().toLowerCase() === compLower
    );
    if (byName) {
      return {
        organizationId: byName.id,
        company: byName.companyName,
        policy: byName,
      };
    }
    return {
      organizationId: null,
      company: rawComp,
      policy: fallbackPolicy,
    };
  }

  return {
    organizationId: fallbackPolicy.id,
    company: fallbackPolicy.companyName,
    policy: fallbackPolicy,
  };
}

export function doesEmployeeBelongToOrg(
  emp: { organizationId?: string | null; company?: string | null },
  targetOrg: {
    id: string;
    isDefault: boolean;
    brandName: string;
    companyName: string;
  },
  allOrgs?: Array<{
    id: string;
    isDefault: boolean;
    brandName: string;
    companyName: string;
  }>
): boolean {
  if (emp.organizationId) {
    return emp.organizationId === targetOrg.id;
  }
  const empComp = (emp.company || "").trim().toLowerCase();
  if (empComp) {
    if (
      empComp === targetOrg.companyName.trim().toLowerCase() ||
      empComp === targetOrg.brandName.trim().toLowerCase()
    ) {
      return true;
    }
    if (allOrgs && allOrgs.length > 0) {
      const matchesAnyConfiguredOrg = allOrgs.some(
        (org) =>
          empComp === org.companyName.trim().toLowerCase() ||
          empComp === org.brandName.trim().toLowerCase()
      );
      if (!matchesAnyConfiguredOrg) {
        return targetOrg.isDefault;
      }
    }
    return false;
  }
  return targetOrg.isDefault;
}

function deriveShortBrandName(companyName: string): string {
  const words = companyName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "OpsPulse";
  return words.slice(0, 2).join(" ");
}

function buildOrgFieldPatch(
  input: Record<string, unknown>,
  options: { requireCompanyName?: boolean; fallbackBrand?: string }
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};

  if (input.companyName !== undefined) {
    const cleanCompany = String(input.companyName || "").trim();
    if (options.requireCompanyName && !cleanCompany) {
      throw new OrganizationStoreError("Company Legal Name is required.", 400);
    }
    patch.companyName = cleanCompany || "OpsPulse Enterprises Pvt. Ltd.";
  }

  if (input.brandName !== undefined) {
    const cleanBrand = String(input.brandName || "").trim();
    patch.brandName =
      cleanBrand ||
      options.fallbackBrand ||
      deriveShortBrandName(String(patch.companyName || "")) ||
      "OpsPulse";
  }

  if (input.companyTagline !== undefined) {
    patch.companyTagline = String(input.companyTagline || "").trim();
  }
  if (input.companyAddress !== undefined) {
    patch.companyAddress = String(input.companyAddress || "");
  }
  if (input.companyLogo !== undefined) {
    patch.companyLogo = input.companyLogo ? String(input.companyLogo) : null;
  }
  if (input.companyEmail !== undefined) {
    patch.companyEmail = String(input.companyEmail || "").trim();
  }
  if (input.companyPhone !== undefined) {
    patch.companyPhone = String(input.companyPhone || "").trim();
  }
  if (input.companyWebsite !== undefined) {
    patch.companyWebsite = String(input.companyWebsite || "").trim();
  }
  if (input.companyTaxId !== undefined) {
    patch.companyTaxId = String(input.companyTaxId || "").trim();
  }

  if (input.payslipConfig !== undefined) {
    const normalizedPayslip = parsePayslipConfig(
      JSON.stringify(input.payslipConfig)
    );
    patch.payslipConfigJson = JSON.stringify(normalizedPayslip);
  } else if (typeof input.payslipConfigJson === "string") {
    const normalizedPayslip = parsePayslipConfig(input.payslipConfigJson);
    patch.payslipConfigJson = JSON.stringify(normalizedPayslip);
  }

  if (input.portalTheme !== undefined) {
    const normalizedTheme = parsePortalThemeConfig(
      input.portalTheme as Record<string, unknown>
    );
    patch.portalThemeJson = JSON.stringify(normalizedTheme);
  } else if (typeof input.portalThemeJson === "string") {
    const normalizedTheme = parsePortalThemeConfig(input.portalThemeJson);
    patch.portalThemeJson = JSON.stringify(normalizedTheme);
  }

  return patch;
}

export async function createOrganization(input: Record<string, unknown>) {
  const allPolicies = await ensureOrganizationsLoaded();
  const companyName = String(input.companyName || "").trim();
  if (!companyName) {
    throw new OrganizationStoreError("Company Legal Name is required.", 400);
  }

  const brandName =
    String(input.brandName || "").trim() || deriveShortBrandName(companyName);

  const cloneFromId = String(input.cloneFromId || "").trim();
  const copyFromCurrent =
    input.copyFromCurrent === true ||
    input.copySettings === true ||
    Boolean(cloneFromId);

  let sourcePolicy: AttendancePolicy | undefined;
  if (cloneFromId) {
    sourcePolicy = allPolicies.find((p) => p.id === cloneFromId);
  }
  if (!sourcePolicy && copyFromCurrent) {
    sourcePolicy = allPolicies.find((p) => p.isDefault) || allPolicies[0];
  }

  const wantsDefault = Boolean(input.isDefault);
  if (wantsDefault) {
    await prisma.attendancePolicy.updateMany({
      where: { isDefault: true },
      data: { isDefault: false },
    });
  }

  const fieldPatch = buildOrgFieldPatch(
    {
      ...input,
      brandName,
      companyName,
    },
    { requireCompanyName: true, fallbackBrand: brandName }
  );

  const clonedSettings = sourcePolicy
    ? {
        payslipConfigJson: sourcePolicy.payslipConfigJson,
        portalThemeJson: sourcePolicy.portalThemeJson,
        workingDays: sourcePolicy.workingDays,
        weeklyWorkingHours: sourcePolicy.weeklyWorkingHours,
        salaryDivisorMode: sourcePolicy.salaryDivisorMode,
        defaultYearlyFreeLeave: sourcePolicy.defaultYearlyFreeLeave,
        maxFreeLeavePerMonth: sourcePolicy.maxFreeLeavePerMonth,
        maxConsecutiveFreeLeave: sourcePolicy.maxConsecutiveFreeLeave,
        freeLeaveAccrualMode: sourcePolicy.freeLeaveAccrualMode,
        freeLeaveConfigJson: sourcePolicy.freeLeaveConfigJson,
        probationDays: sourcePolicy.probationDays,
        allowHalfDayFreeLeave: sourcePolicy.allowHalfDayFreeLeave,
        excessFreeLeaveAction: sourcePolicy.excessFreeLeaveAction,
        leaveDeductMode: sourcePolicy.leaveDeductMode,
        sandwichScope: sourcePolicy.sandwichScope,
        sandwichBridgeSeparate: sourcePolicy.sandwichBridgeSeparate,
      }
    : {};

  const newId = generateOrganizationId();
  const created = await prisma.attendancePolicy.create({
    data: {
      id: newId,
      isDefault: wantsDefault,
      isActive: true,
      ...clonedSettings,
      companyAddress:
        sourcePolicy && input.companyAddress === undefined
          ? sourcePolicy.companyAddress
          : "",
      ...fieldPatch,
      brandName,
      companyName,
    },
  });

  const refreshed = await ensureOrganizationsLoaded();
  return {
    organization: serializeOrganization(created),
    organizations: refreshed.map(serializeOrganization),
    activeOrganizationId: created.id,
  };
}

export async function updateOrganization(
  id: string,
  input: Record<string, unknown>
) {
  await ensureOrganizationsLoaded();
  let existing = await prisma.attendancePolicy.findUnique({ where: { id } });

  if (!existing && id !== "default") {
    throw new OrganizationStoreError("Organization not found.", 404);
  }

  const updateData = buildOrgFieldPatch(input, {
    fallbackBrand: existing?.brandName || "OpsPulse",
  });

  if (input.isDefault === true) {
    await prisma.attendancePolicy.updateMany({
      where: { id: { not: id }, isDefault: true },
      data: { isDefault: false },
    });
    updateData.isDefault = true;
  }

  let updated: AttendancePolicy;
  if (!existing && id === "default") {
    updated = await prisma.attendancePolicy.create({
      data: {
        id: "default",
        isDefault: true,
        isActive: true,
        ...updateData,
      },
    });
  } else {
    updated = await prisma.attendancePolicy.update({
      where: { id },
      data: updateData,
    });
  }

  if (
    existing &&
    typeof updateData.companyName === "string" &&
    updateData.companyName !== existing.companyName
  ) {
    await prisma.employee.updateMany({
      where: { organizationId: id },
      data: { company: updated.companyName },
    });
  }

  const refreshed = await ensureOrganizationsLoaded();
  return {
    organization: serializeOrganization(updated),
    organizations: refreshed.map(serializeOrganization),
    activeOrganizationId: updated.id,
  };
}

export async function setDefaultOrganization(id: string) {
  await ensureOrganizationsLoaded();
  const target = await prisma.attendancePolicy.findUnique({ where: { id } });
  if (!target || !target.isActive) {
    throw new OrganizationStoreError("Organization not found.", 404);
  }

  await prisma.attendancePolicy.updateMany({
    where: { id: { not: id }, isDefault: true },
    data: { isDefault: false },
  });
  const updated = await prisma.attendancePolicy.update({
    where: { id },
    data: { isDefault: true },
  });

  const refreshed = await ensureOrganizationsLoaded();
  return {
    organization: serializeOrganization(updated),
    organizations: refreshed.map(serializeOrganization),
    activeOrganizationId: updated.id,
  };
}

export async function duplicateOrganization(
  id: string,
  customCompanyName?: string
) {
  await ensureOrganizationsLoaded();
  const source = await prisma.attendancePolicy.findUnique({ where: { id } });
  if (!source || !source.isActive) {
    throw new OrganizationStoreError("Organization not found.", 404);
  }

  const companyName =
    (customCompanyName || "").trim() || `${source.companyName} (Copy)`;
  const brandName = (customCompanyName || "").trim()
    ? deriveShortBrandName(companyName)
    : `${source.brandName || "Org"} Copy`;

  const created = await prisma.attendancePolicy.create({
    data: {
      id: generateOrganizationId(),
      isDefault: false,
      isActive: true,
      brandName,
      companyName,
      companyTagline: source.companyTagline,
      companyAddress: source.companyAddress,
      companyLogo: source.companyLogo,
      companyEmail: source.companyEmail,
      companyPhone: source.companyPhone,
      companyWebsite: source.companyWebsite,
      companyTaxId: source.companyTaxId,
      payslipConfigJson: source.payslipConfigJson,
      portalThemeJson: source.portalThemeJson,
      workingDays: source.workingDays,
      weeklyWorkingHours: source.weeklyWorkingHours,
      salaryDivisorMode: source.salaryDivisorMode,
      defaultYearlyFreeLeave: source.defaultYearlyFreeLeave,
      maxFreeLeavePerMonth: source.maxFreeLeavePerMonth,
      maxConsecutiveFreeLeave: source.maxConsecutiveFreeLeave,
      freeLeaveAccrualMode: source.freeLeaveAccrualMode,
      freeLeaveConfigJson: source.freeLeaveConfigJson,
      probationDays: source.probationDays,
      allowHalfDayFreeLeave: source.allowHalfDayFreeLeave,
      excessFreeLeaveAction: source.excessFreeLeaveAction,
      leaveDeductMode: source.leaveDeductMode,
      sandwichScope: source.sandwichScope,
      sandwichBridgeSeparate: source.sandwichBridgeSeparate,
    },
  });

  const refreshed = await ensureOrganizationsLoaded();
  return {
    organization: serializeOrganization(created),
    organizations: refreshed.map(serializeOrganization),
    activeOrganizationId: created.id,
  };
}

export async function deleteOrganization(id: string) {
  const allPolicies = await ensureOrganizationsLoaded();
  if (allPolicies.length <= 1) {
    throw new OrganizationStoreError(
      "Cannot delete the last remaining organization.",
      400
    );
  }

  const target = allPolicies.find((p) => p.id === id);
  if (!target) {
    throw new OrganizationStoreError("Organization not found.", 404);
  }

  const replacement =
    allPolicies.find((p) => p.id !== id && p.isDefault) ||
    allPolicies.find((p) => p.id !== id)!;

  await prisma.employee.updateMany({
    where: { organizationId: id },
    data: {
      organizationId: replacement.id,
      company: replacement.companyName,
    },
  });

  await prisma.user.updateMany({
    where: { organizationId: id },
    data: { organizationId: replacement.id },
  });

  const restrictedUsers = await prisma.user.findMany({
    where: { allowedOrgIdsJson: { contains: id } },
    select: { id: true, allowedOrgIdsJson: true },
  });
  await Promise.all(
    restrictedUsers.map((u) => {
      const nextAllowed = Array.from(
        new Set(
          parseAllowedOrgIds(u.allowedOrgIdsJson).map((oid) =>
            oid === id ? replacement.id : oid
          )
        )
      );
      return prisma.user.update({
        where: { id: u.id },
        data: { allowedOrgIdsJson: JSON.stringify(nextAllowed) },
      });
    })
  );

  // Reassign organization-tagged Invoice Templates to the replacement organization
  const replacementDefaultInvTpl = await prisma.invoiceTemplate.findFirst({
    where: { organizationId: replacement.id, isDefault: true },
    select: { id: true },
  });
  await prisma.invoiceTemplate.updateMany({
    where: { organizationId: id },
    data: {
      organizationId: replacement.id,
      ...(replacementDefaultInvTpl ? { isDefault: false } : {}),
    },
  });

  // Reassign organization-tagged Letterhead Templates to the replacement organization
  const letterheadRows = await prisma.hrRecord.findMany({
    where: { module: "DOCUMENTS", category: "LETTERHEAD_TEMPLATE" },
    select: { id: true, status: true, metaJson: true },
  });
  let replacementHasDefaultLh = false;
  for (const lhRow of letterheadRows) {
    try {
      const meta = JSON.parse(lhRow.metaJson || "{}") as Record<string, unknown>;
      if (meta.organizationId === replacement.id && meta.isDefault) {
        replacementHasDefaultLh = true;
      }
    } catch {}
  }
  for (const lhRow of letterheadRows) {
    try {
      const meta = JSON.parse(lhRow.metaJson || "{}") as Record<string, unknown>;
      if (meta.organizationId === id) {
        const keepDefault = Boolean(meta.isDefault) && !replacementHasDefaultLh;
        if (keepDefault) replacementHasDefaultLh = true;
        meta.organizationId = replacement.id;
        meta.isDefault = keepDefault;
        await prisma.hrRecord.update({
          where: { id: lhRow.id },
          data: {
            status: keepDefault ? "DEFAULT" : "ACTIVE",
            metaJson: JSON.stringify(meta),
          },
        });
      }
    } catch {}
  }

  await prisma.attendancePolicy.delete({ where: { id } });

  if (target.isDefault && !replacement.isDefault) {
    await prisma.attendancePolicy.update({
      where: { id: replacement.id },
      data: { isDefault: true },
    });
  }

  const refreshed = await ensureOrganizationsLoaded();
  const nextDefault =
    refreshed.find((p) => p.id === replacement.id) || refreshed[0];

  return {
    organization: serializeOrganization(nextDefault),
    organizations: refreshed.map(serializeOrganization),
    activeOrganizationId: nextDefault.id,
  };
}
