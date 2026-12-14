import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { ensureHrRecordsSeeded } from "@/lib/hr-seed";
import {
  createChangeApprovalRequest,
  getAccessContext,
  resolveScopedEmployeeIds,
} from "@/lib/server-access";
import {
  EMPLOYEE_PROFILE_SECTIONS,
  filterEmployeeRecordByProfileAccess,
  getDefaultRolePermissions,
  getProfileFieldAccess,
  isFullAccessRole,
  isSystemAdminRole,
  normalizeProfileAccess,
} from "@/lib/rbac";
import {
  computeHourlyRate,
  isContractBasedEmployment,
  resolveEffectiveCompensation,
  syncEmployeeToContract,
} from "@/lib/contract-sync";
import {
  ensureOrganizationsLoaded,
  getActiveOrganizationContext,
  resolveOrgAssignment,
} from "@/lib/organization-store";
import {
  applyEmployeePortalAccessUpdate,
  buildEmployeeRolePortalInfo,
} from "@/lib/employee-portal-access";
import {
  buildDeclaredHolidaySet,
  calculateMonthlyWorkingDaysBreakdown,
  currentMonthISO,
  parseWorkingDays,
  todayISO,
} from "@/lib/utils";
import {
  calculateFreeLeaveBalance,
  collectMonthlyFreeLeaveUsage,
  collectMonthlyPresentWorkdays,
  computePrevYearClosingCarry,
  parseFreeLeaveCustomConfig,
  type PolicyRowLike,
} from "@/lib/free-leave-policy";

const DEFAULT_SHIFTS = [
  "General Shift (09:00 - 18:00)",
  "Morning Shift (08:30 - 17:30)",
  "Flexible Hybrid Shift (10:00 - 19:00)",
];

const DEFAULT_WORK_TYPES = ["On-Site", "Hybrid", "Remote", "Field"];

function canCreateSelfEmployeeFor(ctx: {
  role: string;
  isFullAccess: boolean;
  moduleAccess: Record<string, string | undefined>;
}) {
  if (ctx.isFullAccess) return true;
  const lvl = (ctx.moduleAccess || {})["employee"] as string | undefined;
  return lvl === "WRITE" || lvl === "WRITE_ALL";
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  if (body?.action !== "CREATE_SELF_EMPLOYEE") {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }
  if (!canCreateSelfEmployeeFor(ctx)) {
    return NextResponse.json(
      { error: "Ask an Admin/Manager to link your employee record." },
      { status: 403 }
    );
  }
  const dbUser = await prisma.user.findUnique({ where: { id: ctx.userId } });
  if (!dbUser) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }
  if (dbUser.employeeId) {
    return NextResponse.json({
      ok: true,
      alreadyLinked: true,
      employeeId: dbUser.employeeId,
    });
  }
  const existing = await prisma.employee.findFirst({
    where: { OR: [{ email: dbUser.email }, { workEmail: dbUser.email }] },
  });
  if (existing) {
    const taken = await prisma.user.findUnique({
      where: { employeeId: existing.id },
    });
    if (taken && taken.id !== dbUser.id) {
      return NextResponse.json(
        { error: "An employee with this email is already linked to another login." },
        { status: 409 }
      );
    }
    await prisma.user.update({
      where: { id: dbUser.id },
      data: { employeeId: existing.id },
    });
    return NextResponse.json({
      ok: true,
      linkedExisting: true,
      employeeId: existing.id,
    });
  }

  const roleRow = await prisma.rolePermission.findUnique({
    where: { roleName: ctx.role },
  });
  const orgCtx = await getActiveOrganizationContext({ userId: ctx.userId });
  const count = await prisma.employee.count();
  let empCode = `EMP-${String(101 + count).padStart(3, "0")}`;
  if (await prisma.employee.findUnique({ where: { empCode } })) {
    empCode = `EMP-${Date.now().toString().slice(-4)}`;
  }
  const parts = dbUser.name.trim().split(/\s+/);
  const created = await prisma.employee.create({
    data: {
      empCode,
      name: dbUser.name,
      firstName: parts[0] || dbUser.name,
      lastName: parts.slice(1).join(" "),
      email: dbUser.email,
      joinDate: todayISO(),
      department: "Management",
      designation: roleRow?.label || ctx.role,
      organizationId: orgCtx.activeOrganization?.id || dbUser.organizationId || null,
      company:
        orgCtx.activeOrganization?.companyName ||
        orgCtx.activeOrganization?.brandName ||
        null,
    },
  });
  await prisma.user.update({
    where: { id: dbUser.id },
    data: { employeeId: created.id },
  });
  return NextResponse.json({ ok: true, created: true, employeeId: created.id });
}

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  await ensureHrRecordsSeeded();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const canManage = ctx.isFullAccess;
  const previewRoleParam = req.nextUrl.searchParams.get("previewRole");
  const previewRole =
    canManage && previewRoleParam
      ? String(previewRoleParam).toUpperCase()
      : ctx.role;

  const requestedEmpId =
    canManage && req.nextUrl.searchParams.get("employeeId")
      ? String(req.nextUrl.searchParams.get("employeeId"))
      : null;

  // Default target is ALWAYS the logged-in user's own record.
  let employeeId: string | null = ctx.selfEmployeeId;
  let scopedIds: Set<string> | null = null;
  if (canManage && !isSystemAdminRole(ctx.role)) {
    const scoped = await resolveScopedEmployeeIds(ctx);
    scopedIds = scoped.allowedOrgEmployeeIds;
  }
  if (requestedEmpId && requestedEmpId !== ctx.selfEmployeeId) {
    if (!scopedIds || scopedIds.has(requestedEmpId)) {
      employeeId = requestedEmpId;
    }
  }

  const todayStr = todayISO();
  const yearNum = Number(todayStr.slice(0, 4)) || new Date().getFullYear();
  const year = String(yearNum);
  const prevYear = String(yearNum - 1);

  const [
    allRoleRows,
    employee,
    managers,
    pendingProfileRequests,
    recentProfileDecisions,
    hrRecords,
    holidays,
  ] = await Promise.all([
    prisma.rolePermission.findMany({ orderBy: { createdAt: "asc" } }),
    employeeId
      ? prisma.employee.findUnique({
          where: { id: employeeId },
          include: {
            user: {
              select: {
                id: true,
                email: true,
                role: true,
                status: true,
                organizationId: true,
                allowedOrgIdsJson: true,
                lastLoginAt: true,
              },
            },
            leaves: {
              where: {
                status: "APPROVED",
                OR: [
                  { startDate: { startsWith: year } },
                  { endDate: { startsWith: year } },
                  { startDate: { startsWith: prevYear } },
                ],
              },
            },
            attendances: {
              where: {
                OR: [
                  { date: { startsWith: year } },
                  { date: { startsWith: prevYear } },
                ],
              },
            },
          },
        })
      : Promise.resolve(null),
    prisma.employee
      .findMany({
        where: { isActive: true },
        select: { id: true, empCode: true, name: true, designation: true },
        orderBy: { name: "asc" },
      })
      .then((rows) =>
        scopedIds
          ? rows.filter((r) => scopedIds!.has(r.id) || r.id === ctx.selfEmployeeId)
          : rows
      ),
    prisma.changeApprovalRequest.findMany({
      where: {
        requesterId: ctx.userId,
        module: "PROFILE",
        status: "PENDING",
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.changeApprovalRequest.findMany({
      where: {
        requesterId: ctx.userId,
        module: "PROFILE",
        status: { in: ["APPROVED", "REJECTED"] },
      },
      orderBy: { reviewedAt: "desc" },
      take: 8,
    }),
    prisma.hrRecord.findMany({
      where: {
        module: "EMPLOYEE",
        category: { in: ["WORK_SCHEDULE", "CONFIG_WORK_TYPE"] },
      },
      select: { category: true, title: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.holiday.findMany({
      where: {
        OR: [
          { date: { startsWith: `${year}-` } },
          { date: { startsWith: `${prevYear}-` } },
        ],
      },
    }),
  ]);

  const orgCtx = await getActiveOrganizationContext({
    explicitOrgId: employee?.organizationId || null,
    userId: ctx.userId,
  });
  const roleMap = new Map(allRoleRows.map((r) => [r.roleName.toUpperCase(), r]));
  const rolePerm = roleMap.get(previewRole) || null;
  const profileAccess = normalizeProfileAccess(
    rolePerm?.profileAccessJson,
    previewRole
  );
  const organizations = orgCtx.organizations;

  const shiftOptions = Array.from(
    new Set([
      ...hrRecords
        .filter((r) => r.category === "WORK_SCHEDULE")
        .map((r) => r.title)
        .filter(Boolean),
      ...DEFAULT_SHIFTS,
      ...(employee?.shiftName ? [employee.shiftName] : []),
    ])
  );
  const workTypeOptions = Array.from(
    new Set([
      ...DEFAULT_WORK_TYPES,
      ...hrRecords
        .filter((r) => r.category === "CONFIG_WORK_TYPE")
        .map((r) => r.title)
        .filter(Boolean),
      ...(employee?.workType ? [employee.workType] : []),
    ])
  );

  const availableRoleDefs = allRoleRows
    .filter((r) => isSystemAdminRole(ctx.role) || !isSystemAdminRole(r.roleName))
    .map((r) => ({
      roleName: r.roleName,
      label: r.label,
      isContractBased: Boolean(r.isContractBased),
    }));

  const activePolicy = orgCtx.activePolicy;
  const workingDays = parseWorkingDays(activePolicy?.workingDays);
  const [curYearNum, curMonthNum] = currentMonthISO().split("-").map(Number);
  const holidaySet = buildDeclaredHolidaySet(holidays);
  const workingDaysBreakdown = calculateMonthlyWorkingDaysBreakdown({
    year: curYearNum,
    monthNum: curMonthNum,
    workingDays,
    holidays,
    weeklyWorkingHours: activePolicy?.weeklyWorkingHours,
  });

  if (!employee) {
    const selfUser = await prisma.user.findUnique({
      where: { id: ctx.userId },
      select: {
        name: true,
        email: true,
        role: true,
        status: true,
        lastLoginAt: true,
        createdAt: true,
        organizationId: true,
        allowedOrgIdsJson: true,
      },
    });
    const roleRow = roleMap.get(ctx.role.toUpperCase()) || null;
    const canCreateSelfEmployee = canCreateSelfEmployeeFor(ctx);
    return NextResponse.json({
      linked: false,
      selfEmployeeId: ctx.selfEmployeeId,
      canCreateSelfEmployee,
      account: {
        name: selfUser?.name || ctx.userName,
        email: selfUser?.email || ctx.userEmail,
        role: ctx.role,
        roleLabel: roleRow?.label || ctx.role,
        organizations: organizations.map((o) => ({
          id: o.id,
          name: o.brandName || o.companyName || o.id,
        })),
        status: selfUser?.status || "ACTIVE",
        lastLoginAt: selfUser?.lastLoginAt || null,
        createdAt: selfUser?.createdAt || null,
      },
      role: previewRole,
      canManage,
      profileAccess,
      employee: null,
      managers:
      canManage ||
      getProfileFieldAccess(
        profileAccess,
        "reportingLocation",
        "managerId",
        previewRole
      ) !== "HIDDEN"
        ? managers
        : [],
      organizations,
      shiftOptions,
      workTypeOptions,
      availableRoleDefs,
      policyMonthWorkDays: workingDaysBreakdown.workingDaysInMonth || 26,
      pendingProfileRequests,
      recentProfileDecisions,
    });
  }

  const targetRole =
    canManage && previewRoleParam
      ? previewRole
      : employee.user?.role || previewRole;
  const targetRolePerm = roleMap.get(targetRole.toUpperCase()) || null;
  const isContractRole = Boolean(targetRolePerm?.isContractBased);
  const onContract = isContractBasedEmployment({
    employeeType: employee.employeeType,
    jobRole: employee.jobRole,
    roleName: targetRole,
    isContractRole,
  });

  // Compute live Leave Usage (only returned if leavePolicy is visible)
  const effectivePolicy: PolicyRowLike = activePolicy || {
    defaultYearlyFreeLeave: 12,
    maxFreeLeavePerMonth: 2,
    maxConsecutiveFreeLeave: 3,
    freeLeaveAccrualMode: "ANYTIME",
    freeLeaveConfigJson: "{}",
    probationDays: 90,
    allowHalfDayFreeLeave: true,
    excessFreeLeaveAction: "AUTO_UNPAID",
  };
  const freeCustomCfg = parseFreeLeaveCustomConfig(effectivePolicy);
  const yearLeaves = employee.leaves.filter((lv) => lv.startDate.startsWith(year));
  const prevYearLeaves = employee.leaves.filter((lv) =>
    lv.startDate.startsWith(prevYear)
  );
  const yearAttendances = employee.attendances.filter((a) =>
    a.date.startsWith(year)
  );
  const prevYearAttendances = employee.attendances.filter((a) =>
    a.date.startsWith(prevYear)
  );

  const used = { FREE: 0, CASUAL: 0, SICK: 0, PAID: 0, UNPAID: 0 };
  for (const lv of yearLeaves) {
    if (
      (lv.leaveType === "FREE" ||
        lv.leaveType === "CASUAL" ||
        lv.leaveType === "SICK") &&
      lv.unpaidPortionDays > 0
    ) {
      const k = lv.leaveType as "FREE" | "CASUAL" | "SICK";
      used[k] += lv.paidPortionDays;
      used.UNPAID += lv.unpaidPortionDays;
    } else {
      const k = lv.leaveType as keyof typeof used;
      if (used[k] !== undefined) used[k] += lv.daysCount;
    }
  }
  for (const att of yearAttendances) {
    if (att.leaveRecordId) continue;
    if (att.status !== "ON_LEAVE" && att.status !== "HALF_DAY") continue;
    if (!att.leaveType) continue;
    const k = att.leaveType as keyof typeof used;
    const dCount = att.status === "HALF_DAY" ? 0.5 : 1;
    if (used[k] !== undefined) used[k] += dCount;
  }

  const yearFreeUsageByMonth = collectMonthlyFreeLeaveUsage({
    year: yearNum,
    leaves: employee.leaves,
    directAttendances: yearAttendances,
    workingDays,
    holidaySet,
    includeCasualAndSick: freeCustomCfg.includeCasualAndSickInFreePool,
  });
  const yearPresentWorkdaysByMonth = collectMonthlyPresentWorkdays(
    yearNum,
    yearAttendances
  );
  const prevYearClosingCarry = computePrevYearClosingCarry({
    prevYear: yearNum - 1,
    employeeJoinDate: employee.joinDate,
    employeeYearlyQuota: employee.freeLeaveQuota,
    employeeCustomJson: employee.freeLeaveCustomJson,
    policy: effectivePolicy,
    prevYearLeaves,
    prevYearAttendances,
    workingDays,
    holidaySet,
  });
  const freeBal = calculateFreeLeaveBalance({
    targetDate: todayStr,
    employeeJoinDate: employee.joinDate,
    employeeYearlyQuota: employee.freeLeaveQuota,
    employeeCustomJson: employee.freeLeaveCustomJson,
    policy: effectivePolicy,
    yearFreeUsageByMonth,
    prevYearClosingCarry,
    yearPresentWorkdaysByMonth,
  });

  const leaveUsage =
    profileAccess.leavePolicy === "HIDDEN"
      ? null
      : {
          freeUsed: freeBal.usedThisYear,
          freeRemaining: freeBal.availableNow,
          freeCarriedForward: freeBal.totalCarriedIntoMonth,
          freeEarnedThisMonth: freeBal.earnedThisMonth,
          freeModeSummary: freeBal.modeSummaryLabel,
          casualUsed: used.CASUAL,
          sickUsed: used.SICK,
          paidUsed: used.PAID,
          unpaidUsed: used.UNPAID,
        };

  const { leaves: _l, attendances: _a, user: empUser, ...empCore } = employee;
  const comp = resolveEffectiveCompensation({
    isContractBased: onContract,
    monthlySalary: empCore.monthlySalary,
    basicSalary: empCore.basicSalary,
    hraSalary: empCore.hraSalary,
    specialAllowance: empCore.specialAllowance,
    pfDeduction: empCore.pfDeduction,
    ptDeduction: empCore.ptDeduction,
    tdsMode: empCore.tdsMode,
    tdsPercent: empCore.tdsPercent,
    tdsDeduction: empCore.tdsDeduction,
  });
  const nameParts = empCore.name.trim().split(/\s+/);
  const derivedEmp: Record<string, unknown> = {
    ...empCore,
    monthlySalary: comp.monthlySalary,
    basicSalary: comp.basicSalary,
    hraSalary: comp.hraSalary,
    specialAllowance: comp.specialAllowance,
    pfDeduction: comp.pfDeduction,
    ptDeduction: comp.ptDeduction,
    tdsMode: comp.tdsMode,
    tdsPercent: comp.tdsPercent,
    tdsDeduction: comp.tdsDeduction,
    firstName: empCore.firstName || nameParts[0] || "",
    lastName:
      empCore.lastName ||
      (nameParts.length > 1 ? nameParts.slice(1).join(" ") : ""),
    salaryPerHour:
      empCore.salaryPerHour > 0 && comp.monthlySalary === empCore.monthlySalary
        ? empCore.salaryPerHour
        : computeHourlyRate(
            comp.monthlySalary,
            empCore.standardHours,
            workingDaysBreakdown.workingDaysInMonth
          ),
    isContractBased: onContract,
  };

  const filteredEmployee = filterEmployeeRecordByProfileAccess(
    derivedEmp,
    profileAccess,
    previewRole,
    onContract
  );

  const rolePortalInfo = buildEmployeeRolePortalInfo({
    employeeUser: empUser,
    targetRole,
    previewRole,
    targetRolePerm: targetRolePerm || {
      label: getDefaultRolePermissions(targetRole).label,
      isContractBased: false,
      moduleAccessJson: "",
      profileAccessJson: "",
      documentAccessJson: "",
      policyAccess: "READ",
    },
    viewerProfileAccess: profileAccess,
  });

  return NextResponse.json({
    linked: true,
    selfEmployeeId: ctx.selfEmployeeId,
    role: previewRole,
    canManage,
    isContractBased: onContract,
    profileAccess,
    employee: filteredEmployee,
    managers:
      canManage ||
      getProfileFieldAccess(
        profileAccess,
        "reportingLocation",
        "managerId",
        previewRole
      ) !== "HIDDEN"
        ? managers
        : [],
    organizations,
    shiftOptions,
    workTypeOptions,
    availableRoleDefs,
    policyMonthWorkDays: workingDaysBreakdown.workingDaysInMonth || 26,
    leaveUsage,
    rolePortalInfo,
    pendingProfileRequests,
    recentProfileDecisions,
  });
}

export async function PATCH(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const canManage = ctx.isFullAccess;
  const body = await req.json();

  const previewRole =
    canManage && body.previewRole
      ? String(body.previewRole).toUpperCase()
      : ctx.role;
  const effectiveIsFullAccess = canManage && isFullAccessRole(previewRole);

  const targetEmpId =
    canManage && body.employeeId ? String(body.employeeId) : ctx.selfEmployeeId;

  if (!targetEmpId) {
    return NextResponse.json(
      {
        error:
          "Your login account is not yet linked to an Employee Profile. Please ask HR/Admin to link your employee record.",
      },
      { status: 400 }
    );
  }

  const existingEmp = await prisma.employee.findUnique({
    where: { id: targetEmpId },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          role: true,
          status: true,
          organizationId: true,
          allowedOrgIdsJson: true,
          lastLoginAt: true,
        },
      },
    },
  });
  if (!existingEmp) {
    return NextResponse.json({ error: "Employee not found." }, { status: 404 });
  }

  let profileAccess = ctx.profileAccess;
  if (previewRole !== ctx.role) {
    const previewPerm = await prisma.rolePermission.findUnique({
      where: { roleName: previewRole },
    });
    profileAccess = normalizeProfileAccess(
      previewPerm?.profileAccessJson,
      previewRole
    );
  }

  const updates = (body.updates || body) as Record<string, unknown>;
  const existingRec = existingEmp as unknown as Record<string, unknown>;

  // Determine contract mode before filtering writable fields so shared salary fields resolve accurately
  const portalUpdates = body.portalUpdates as Record<string, unknown> | undefined;
  const effectivePortalRole =
    effectiveIsFullAccess &&
    portalUpdates?.linkedRole &&
    getProfileFieldAccess(
      profileAccess,
      "rolePortalAccess",
      "linkedRole",
      previewRole
    ) === "WRITE"
      ? String(portalUpdates.linkedRole).trim().toUpperCase()
      : existingEmp.user?.role || previewRole;

  const empRolePerm = await prisma.rolePermission.findUnique({
    where: { roleName: effectivePortalRole },
    select: { isContractBased: true },
  });
  const isContractRole = Boolean(empRolePerm?.isContractBased);

  const prelimEmpType =
    updates.employeeType !== undefined &&
    getProfileFieldAccess(
      profileAccess,
      "employmentDetails",
      "employeeType",
      previewRole
    ) === "WRITE"
      ? String(updates.employeeType)
      : existingEmp.employeeType;
  const prelimJobRole =
    updates.jobRole !== undefined &&
    getProfileFieldAccess(profileAccess, "position", "jobRole", previewRole) ===
      "WRITE"
      ? (updates.jobRole as string | null)
      : existingEmp.jobRole;
  const onContract = isContractBasedEmployment({
    employeeType: prelimEmpType,
    jobRole: prelimJobRole,
    roleName: effectivePortalRole,
    isContractRole,
  });

  const writableFields = new Set<string>();
  for (const sec of EMPLOYEE_PROFILE_SECTIONS) {
    if (sec.key === "rolePortalAccess") continue;
    if (sec.key === "salaryContract" && !onContract) continue;
    if (sec.key === "salaryTaxDeduction" && onContract) continue;
    if (profileAccess[sec.key] === "HIDDEN") continue;

    for (const f of sec.fields) {
      if (getProfileFieldAccess(profileAccess, sec.key, f, previewRole) === "WRITE") {
        writableFields.add(f);
      }
    }
  }

  if (!effectiveIsFullAccess) {
    writableFields.delete("empCode");
    writableFields.delete("isActive");
  }

  const numericFields = new Set([
    "children",
    "standardHours",
    "monthlySalary",
    "salaryPerHour",
    "basicSalary",
    "hraSalary",
    "specialAllowance",
    "pfDeduction",
    "ptDeduction",
    "tdsDeduction",
    "tdsPercent",
    "freeLeaveQuota",
    "freeLeavePerMonthCap",
    "casualLeaveQuota",
    "sickLeaveQuota",
    "paidLeaveQuota",
  ]);

  const updateData: Record<string, unknown> = {};
  const beforeData: Record<string, unknown> = {};

  for (const [key, rawVal] of Object.entries(updates)) {
    if (!writableFields.has(key)) continue;

    let normalizedVal: unknown;
    if (key === "isActive") {
      normalizedVal = Boolean(rawVal);
    } else if (numericFields.has(key)) {
      if (key === "freeLeavePerMonthCap" && (rawVal === "" || rawVal === null)) {
        normalizedVal = null;
      } else {
        const num = Number(rawVal);
        if (!Number.isNaN(num)) {
          normalizedVal =
            key === "children" ? Math.max(0, Math.round(num)) : num;
        } else {
          continue;
        }
      }
    } else if (rawVal === null || rawVal === undefined) {
      normalizedVal = null;
    } else if (key === "freeLeaveCustomJson" && typeof rawVal === "object") {
      normalizedVal = JSON.stringify(rawVal);
    } else if (key === "ifscCode" || key === "panNumber") {
      normalizedVal = String(rawVal).trim().toUpperCase();
    } else {
      normalizedVal = String(rawVal);
    }

    if (String(existingRec[key] ?? "") !== String(normalizedVal ?? "")) {
      beforeData[key] = existingRec[key];
      updateData[key] = normalizedVal;
    }
  }

  if (
    updateData.firstName !== undefined ||
    updateData.lastName !== undefined
  ) {
    const fn =
      updateData.firstName !== undefined
        ? String(updateData.firstName).trim()
        : existingEmp.firstName;
    const ln =
      updateData.lastName !== undefined
        ? String(updateData.lastName).trim()
        : existingEmp.lastName;
    const combined = `${fn} ${ln}`.trim();
    if (combined && combined !== existingEmp.name) {
      beforeData.name = existingEmp.name;
      updateData.name = combined;
    }
  }

  if (
    updateData.tdsMode !== undefined ||
    updateData.tdsPercent !== undefined ||
    updateData.tdsDeduction !== undefined ||
    updateData.monthlySalary !== undefined ||
    updateData.basicSalary !== undefined ||
    updateData.hraSalary !== undefined ||
    updateData.specialAllowance !== undefined ||
    updateData.pfDeduction !== undefined ||
    updateData.ptDeduction !== undefined ||
    updateData.employeeType !== undefined
  ) {
    const comp = resolveEffectiveCompensation({
      isContractBased: onContract,
      monthlySalary: Number(updateData.monthlySalary ?? existingEmp.monthlySalary ?? 0),
      basicSalary: Number(updateData.basicSalary ?? existingEmp.basicSalary ?? 0),
      hraSalary: Number(updateData.hraSalary ?? existingEmp.hraSalary ?? 0),
      specialAllowance: Number(
        updateData.specialAllowance ?? existingEmp.specialAllowance ?? 0
      ),
      pfDeduction: Number(updateData.pfDeduction ?? existingEmp.pfDeduction ?? 0),
      ptDeduction: Number(updateData.ptDeduction ?? existingEmp.ptDeduction ?? 0),
      tdsMode: updateData.tdsMode,
      tdsPercent: updateData.tdsPercent,
      tdsDeduction: updateData.tdsDeduction,
      fallbackTdsMode: existingEmp.tdsMode,
      fallbackTdsPercent: existingEmp.tdsPercent,
      fallbackTdsDeduction: existingEmp.tdsDeduction,
      breakdownExplicitlyProvided:
        updateData.basicSalary !== undefined ||
        updateData.hraSalary !== undefined ||
        updateData.specialAllowance !== undefined,
    });
    for (const k of [
      "monthlySalary",
      "pfDeduction",
      "ptDeduction",
      "tdsMode",
      "tdsPercent",
      "tdsDeduction",
    ] as const) {
      if (String(existingRec[k] ?? "") !== String(comp[k])) {
        beforeData[k] = existingRec[k];
        updateData[k] = comp[k];
      }
    }
  }

  if (
    updateData.organizationId !== undefined ||
    updateData.company !== undefined
  ) {
    const [allPolicies, callerOrgCtx] = await Promise.all([
      ensureOrganizationsLoaded(),
      getActiveOrganizationContext({ userId: ctx.userId }),
    ]);
    if (
      !isSystemAdminRole(ctx.role) &&
      effectiveIsFullAccess &&
      updateData.organizationId &&
      !callerOrgCtx.organizations.some(
        (o) => o.id === String(updateData.organizationId)
      )
    ) {
      return NextResponse.json(
        { error: "You can only assign employees to organizations assigned to you." },
        { status: 403 }
      );
    }
    const defaultPolicy =
      callerOrgCtx.defaultPolicy || allPolicies.find((p) => p.isDefault) || allPolicies[0];
    if (defaultPolicy) {
      const resolvedOrg = resolveOrgAssignment(
        {
          organizationId:
            updateData.organizationId !== undefined
              ? updateData.organizationId
              : existingRec.organizationId,
          company:
            updateData.company !== undefined
              ? updateData.company
              : existingRec.company,
        },
        isSystemAdminRole(ctx.role) ? allPolicies : callerOrgCtx.accessiblePolicies,
        defaultPolicy
      );
      if (
        String(existingRec.organizationId ?? "") !==
        String(resolvedOrg.organizationId ?? "")
      ) {
        beforeData.organizationId = existingRec.organizationId;
        updateData.organizationId = resolvedOrg.organizationId;
      }
      if (
        String(existingRec.company ?? "") !== String(resolvedOrg.company ?? "")
      ) {
        beforeData.company = existingRec.company;
        updateData.company = resolvedOrg.company;
      }
    }
  }

  // Handle portal updates cleanly (Admin/Manager only)
  const allowLinkedRoleChange =
    effectiveIsFullAccess &&
    getProfileFieldAccess(
      profileAccess,
      "rolePortalAccess",
      "linkedRole",
      previewRole
    ) === "WRITE";
  const allowAllowedOrgIdsChange =
    effectiveIsFullAccess &&
    getProfileFieldAccess(
      profileAccess,
      "rolePortalAccess",
      "allowedOrgIds",
      previewRole
    ) === "WRITE";
  const allowEnableLogin =
    effectiveIsFullAccess &&
    getProfileFieldAccess(
      profileAccess,
      "rolePortalAccess",
      "loginEmail",
      previewRole
    ) === "WRITE";

  const hasPortalPayload =
    effectiveIsFullAccess &&
    portalUpdates &&
    typeof portalUpdates === "object" &&
    (Boolean(portalUpdates.enablePortalLogin) ||
      portalUpdates.linkedRole !== undefined ||
      portalUpdates.allowedOrgIds !== undefined);

  if (Object.keys(updateData).length === 0 && !hasPortalPayload) {
    return NextResponse.json(
      {
        error:
          "No modified fields detected in sections with Read & Write permission.",
      },
      { status: 400 }
    );
  }

  // Non-Admin / Non-Manager changes MUST create an Approval Request and NOT mutate live record until approved!
  if (!effectiveIsFullAccess) {
    const changedKeys = Object.keys(updateData)
      .filter((k) => k !== "photoUrl")
      .join(", ");
    const approval = await createChangeApprovalRequest({
      ctx: { ...ctx, role: previewRole },
      module: "PROFILE",
      actionType: "UPDATE_PROFILE",
      targetId: targetEmpId,
      title: `Profile Update Request (${changedKeys || "Photo"})`,
      beforeData,
      proposedData: updateData,
    });

    return NextResponse.json(
      {
        ok: true,
        pendingApproval: true,
        approvalId: approval.id,
        message:
          "Your profile update request has been submitted for Admin / Manager approval. Showing your last approved values until approved.",
        employee: filterEmployeeRecordByProfileAccess(
          existingRec,
          profileAccess,
          previewRole,
          onContract
        ),
      },
      { status: 202 }
    );
  }

  let updated = existingEmp;
  if (Object.keys(updateData).length > 0) {
    updated = await prisma.employee.update({
      where: { id: targetEmpId },
      data: updateData,
      include: {
        user: {
          select: {
            id: true,
            email: true,
            role: true,
            status: true,
            organizationId: true,
            allowedOrgIdsJson: true,
            lastLoginAt: true,
          },
        },
      },
    });
  }

  if (updateData.organizationId !== undefined) {
    await prisma.user.updateMany({
      where: { employeeId: targetEmpId },
      data: { organizationId: updated.organizationId },
    });
  }

  let portalResult = {
    changed: false,
    inviteUrl: null as string | null,
    isContractRole,
  };

  if (hasPortalPayload) {
    const applied = await applyEmployeePortalAccessUpdate({
      employeeId: targetEmpId,
      actingUserId: ctx.userId,
      actingUserName: ctx.userName,
      actingUserEmail: ctx.userEmail,
      origin: resolvePublicOrigin(req),
      input: {
        enablePortalLogin: Boolean(portalUpdates?.enablePortalLogin),
        linkedRole:
          portalUpdates?.linkedRole !== undefined
            ? String(portalUpdates.linkedRole)
            : undefined,
        loginEmail:
          portalUpdates?.loginEmail !== undefined
            ? String(portalUpdates.loginEmail)
            : undefined,
        loginMode:
          portalUpdates?.loginMode === "PASSWORD" ? "PASSWORD" : "INVITE",
        password:
          portalUpdates?.password !== undefined
            ? String(portalUpdates.password)
            : undefined,
        allowedOrgIds: Array.isArray(portalUpdates?.allowedOrgIds)
          ? portalUpdates.allowedOrgIds.map((x) => String(x))
          : undefined,
        restrictOrgs:
          portalUpdates?.restrictOrgs !== undefined
            ? Boolean(portalUpdates.restrictOrgs)
            : undefined,
      },
      allowLinkedRoleChange,
      allowAllowedOrgIdsChange,
      allowEnableLogin,
    });

    if (applied.error) {
      return NextResponse.json(
        { error: applied.error },
        { status: applied.status || 400 }
      );
    }

    if (Object.keys(updateData).length === 0 && !applied.changed) {
      return NextResponse.json(
        {
          error:
            "No modified fields detected in sections with Read & Write permission.",
        },
        { status: 400 }
      );
    }

    portalResult = {
      changed: applied.changed,
      inviteUrl: applied.inviteUrl || null,
      isContractRole: applied.isContractRole ?? isContractRole,
    };
  }

  const finalEmp = await prisma.employee.findUnique({
    where: { id: targetEmpId },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          role: true,
          status: true,
          organizationId: true,
          allowedOrgIdsJson: true,
          lastLoginAt: true,
        },
      },
    },
  });

  const finalRec = finalEmp || updated;
  const finalRole = finalRec.user?.role || previewRole;
  const finalRolePerm = await prisma.rolePermission.findUnique({
    where: { roleName: finalRole },
  });
  const finalIsContractRole = Boolean(
    finalRolePerm?.isContractBased ?? portalResult.isContractRole
  );
  const finalOnContract = isContractBasedEmployment({
    employeeType: finalRec.employeeType,
    jobRole: finalRec.jobRole,
    roleName: finalRole,
    isContractRole: finalIsContractRole,
  });

  await syncEmployeeToContract(finalRec, finalIsContractRole);

  const rolePortalInfo = buildEmployeeRolePortalInfo({
    employeeUser: finalRec.user,
    targetRole:
      previewRole !== ctx.role ? previewRole : finalRec.user?.role || previewRole,
    previewRole,
    targetRolePerm: finalRolePerm,
    viewerProfileAccess: profileAccess,
  });

  return NextResponse.json({
    ok: true,
    pendingApproval: false,
    isContractBased: finalOnContract,
    inviteUrl: portalResult.inviteUrl,
    rolePortalInfo,
    employee: filterEmployeeRecordByProfileAccess(
      finalRec as unknown as Record<string, unknown>,
      profileAccess,
      previewRole,
      finalOnContract
    ),
  });
}
