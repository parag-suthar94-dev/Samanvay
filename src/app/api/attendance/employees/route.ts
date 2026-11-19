import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { ensureHrRecordsSeeded } from "@/lib/hr-seed";
import {
  createChangeApprovalRequest,
  getAccessContext,
} from "@/lib/server-access";
import {
  canManageAccessSettings,
  canSeeAllOnModule,
  canWriteAllOnRoute,
  canWriteOnRoute,
  filterEmployeeRecordByProfileAccess,
  getProfileFieldAccess,
  getSubItemAccess,
  isSystemAdminRole,
} from "@/lib/rbac";
import {
  doesEmployeeBelongToOrg,
  ensureOrganizationsLoaded,
  getActiveOrganizationContext,
  parseAllowedOrgIds,
  resolveOrgAssignment,
} from "@/lib/organization-store";
import { applyEmployeePortalAccessUpdate } from "@/lib/employee-portal-access";
import { resolvePublicOrigin } from "@/lib/public-origin";
import {
  computeHourlyRate,
  isContractBasedEmployment,
  resolveEffectiveCompensation,
  resolveTdsValues,
  syncEmployeeToContract,
} from "@/lib/contract-sync";
import {
  buildDeclaredHolidaySet,
  calculateMonthlyWorkingDaysBreakdown,
  calculatePerDaySalary,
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

function optStr(val: unknown): string | null {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  return s ? s : null;
}

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  await ensureHrRecordsSeeded();
  const ctx = await getAccessContext();
  const includeInactive =
    req.nextUrl.searchParams.get("includeInactive") === "true";
  const filterOrgId =
    req.nextUrl.searchParams.get("organizationId")?.trim() || null;
  const year =
    req.nextUrl.searchParams.get("year") || String(new Date().getFullYear());

  const orgCtx = await getActiveOrganizationContext({
    explicitOrgId: filterOrgId && filterOrgId !== "ALL" ? filterOrgId : null,
    userId: ctx?.userId,
  });
  if (ctx && filterOrgId && filterOrgId !== "ALL" && !orgCtx.explicitOrgAllowed) {
    return NextResponse.json(
      { error: "You do not have access to this organization." },
      { status: 403 }
    );
  }
  const policy = orgCtx.activePolicy;
  const filterTargetOrg =
    filterOrgId && filterOrgId !== "ALL"
      ? orgCtx.organizations.find((o) => o.id === filterOrgId) || null
      : null;

  const canSeeAll = ctx
    ? ctx.isFullAccess ||
      canSeeAllOnModule(ctx.moduleAccess, "employee", "employees", ctx.role) ||
      (req.nextUrl.searchParams.get("context") === "org-chart" &&
        canSeeAllOnModule(ctx.moduleAccess, "employee", "org-chart", ctx.role))
    : true;

  const empWhere =
    ctx && !canSeeAll
      ? { id: ctx.selfEmployeeId || "__none__" }
      : includeInactive
      ? undefined
      : { isActive: true };

  const yearNum = Number(year) || new Date().getFullYear();
  const prevYear = String(yearNum - 1);
  const asOfParam = req.nextUrl.searchParams.get("asOfDate");
  const todayStr = todayISO();
  const currentYearStr = todayStr.slice(0, 4);
  const isFutureYear = Number(year) > Number(currentYearStr);
  const todayYearRefDate =
    year === currentYearStr
      ? todayStr
      : Number(year) < Number(currentYearStr)
      ? `${year}-12-31`
      : `${year}-01-01`;
  const balanceRefDate =
    asOfParam && /^\d{4}-\d{2}-\d{2}$/.test(asOfParam) && asOfParam.startsWith(year)
      ? asOfParam
      : todayYearRefDate;

  const [holidays, rawEmployees, contractRoles] = await Promise.all([
    prisma.holiday.findMany({
      where: {
        OR: [
          { date: { startsWith: `${year}-` } },
          { date: { startsWith: `${prevYear}-` } },
        ],
      },
    }),
    prisma.employee.findMany({
      where: empWhere,
      orderBy: [{ isActive: "desc" }, { empCode: "asc" }],
      include: {
        user: {
          select: {
            id: true,
            email: true,
            role: true,
            status: true,
            allowedOrgIdsJson: true,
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
    }),
    prisma.rolePermission.findMany({
      where: { isContractBased: true },
      select: { roleName: true },
    }),
  ]);
  const isAdminCaller = ctx ? isSystemAdminRole(ctx.role) : true;
  const employees = filterTargetOrg
    ? rawEmployees.filter((e) => doesEmployeeBelongToOrg(e, filterTargetOrg))
    : ctx && canSeeAll && !isAdminCaller
    ? rawEmployees.filter((e) =>
        orgCtx.organizations.some((org) => doesEmployeeBelongToOrg(e, org))
      )
    : rawEmployees;
  const contractRoleSet = new Set(contractRoles.map((r) => r.roleName.toUpperCase()));

  const workingDays = parseWorkingDays(policy?.workingDays);
  const salaryDivisorMode = policy?.salaryDivisorMode || "WORKING_DAYS";
  const holidaySet = buildDeclaredHolidaySet(holidays);
  const [curYearNum, curMonthNum] = currentMonthISO().split("-").map(Number);
  const workingDaysBreakdown = calculateMonthlyWorkingDaysBreakdown({
    year: curYearNum,
    monthNum: curMonthNum,
    workingDays,
    holidays,
    weeklyWorkingHours: policy?.weeklyWorkingHours,
  });
  const effectivePolicy: PolicyRowLike = policy || {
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
  const todayEarnedPolicy: PolicyRowLike =
    freeCustomCfg.accrualMode !== "ANYTIME"
      ? effectivePolicy
      : {
          ...effectivePolicy,
          freeLeaveAccrualMode: "EARNED_MONTHLY_CARRY",
          freeLeaveConfigJson: JSON.stringify({
            ...freeCustomCfg,
            accrualMode: "EARNED_MONTHLY_CARRY",
            deriveMonthlyFromYearlyQuota: true,
            carryForwardMonthly: true,
          }),
        };

  const enriched = employees.map((emp) => {
    const used = {
      FREE: 0,
      CASUAL: 0,
      SICK: 0,
      PAID: 0,
      UNPAID: 0,
    };
    let totalSalaryDeducted = 0;

    const yearLeaves = emp.leaves.filter((lv) => lv.startDate.startsWith(year));
    const prevYearLeaves = emp.leaves.filter((lv) =>
      lv.startDate.startsWith(prevYear)
    );
    const yearAttendances = emp.attendances.filter((a) =>
      a.date.startsWith(year)
    );
    const prevYearAttendances = emp.attendances.filter((a) =>
      a.date.startsWith(prevYear)
    );

    for (const lv of yearLeaves) {
      if (
        (lv.leaveType === "FREE" ||
          lv.leaveType === "CASUAL" ||
          lv.leaveType === "SICK") &&
        lv.unpaidPortionDays > 0
      ) {
        const key = lv.leaveType as "FREE" | "CASUAL" | "SICK";
        used[key] += lv.paidPortionDays;
        used.UNPAID += lv.unpaidPortionDays;
      } else {
        const key = lv.leaveType as keyof typeof used;
        if (used[key] !== undefined) {
          used[key] += lv.daysCount;
        }
      }

      if (
        lv.deductSalary ||
        lv.leaveType === "UNPAID" ||
        lv.unpaidPortionDays > 0
      ) {
        if (lv.deductionAmount > 0) {
          totalSalaryDeducted += lv.deductionAmount;
        } else {
          const perDay = calculatePerDaySalary(
            emp.monthlySalary,
            lv.startDate,
            salaryDivisorMode,
            workingDays,
            holidaySet
          );
          const cutDays =
            lv.unpaidPortionDays > 0 ? lv.unpaidPortionDays : lv.daysCount;
          totalSalaryDeducted += cutDays * perDay;
        }
      }
    }

    for (const att of yearAttendances) {
      if (att.leaveRecordId) continue;
      if (att.status !== "ON_LEAVE" && att.status !== "HALF_DAY") continue;
      if (!att.leaveType) continue;
      const key = att.leaveType as keyof typeof used;
      const dCount = att.status === "HALF_DAY" ? 0.5 : 1;
      if (used[key] !== undefined) {
        used[key] += dCount;
      }
      if (att.deductSalary || att.leaveType === "UNPAID") {
        const perDay = calculatePerDaySalary(
          emp.monthlySalary,
          att.date,
          salaryDivisorMode,
          workingDays,
          holidaySet
        );
        totalSalaryDeducted += dCount * perDay;
      }
    }

    const yearFreeUsageByMonth = collectMonthlyFreeLeaveUsage({
      year: yearNum,
      leaves: emp.leaves,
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
      employeeJoinDate: emp.joinDate,
      employeeYearlyQuota: emp.freeLeaveQuota,
      employeeCustomJson: emp.freeLeaveCustomJson,
      policy: effectivePolicy,
      prevYearLeaves,
      prevYearAttendances,
      workingDays,
      holidaySet,
    });

    const freeBal = calculateFreeLeaveBalance({
      targetDate: balanceRefDate,
      employeeJoinDate: emp.joinDate,
      employeeYearlyQuota: emp.freeLeaveQuota,
      employeeCustomJson: emp.freeLeaveCustomJson,
      policy: effectivePolicy,
      yearFreeUsageByMonth,
      prevYearClosingCarry,
      yearPresentWorkdaysByMonth,
    });

    const todayEarnedBal = calculateFreeLeaveBalance({
      targetDate: todayYearRefDate,
      employeeJoinDate: emp.joinDate,
      employeeYearlyQuota: emp.freeLeaveQuota,
      employeeCustomJson: emp.freeLeaveCustomJson,
      policy: todayEarnedPolicy,
      yearFreeUsageByMonth,
      prevYearClosingCarry,
      yearPresentWorkdaysByMonth,
    });

    const earnedTillToday = isFutureYear ? 0 : todayEarnedBal.totalEarnedToDate;
    const earnedThisMonthToday = isFutureYear
      ? 0
      : todayEarnedBal.earnedThisMonth;
    const earnedCarryForwardToday = isFutureYear
      ? 0
      : todayEarnedBal.totalCarriedIntoMonth;
    const earnedUsedTillToday = isFutureYear
      ? Math.round((freeBal.usedThisYear + used.PAID) * 100) / 100
      : Math.round(
          (todayEarnedBal.usedBeforeThisMonth +
            todayEarnedBal.usedThisMonth +
            used.PAID) *
            100
        ) / 100;
    const earnedAvailableToday = isFutureYear
      ? 0
      : Math.max(
          0,
          Math.round((todayEarnedBal.availableNow - used.PAID) * 100) / 100
        );
    const earnedRemainingFutureThisYear = isFutureYear
      ? emp.freeLeaveQuota
      : todayEarnedBal.remainingFutureToEarn;

    const { leaves: _l, attendances: _a, user: empUser, ...rest } = emp;
    const isContractRole = Boolean(
      empUser?.role && contractRoleSet.has(empUser.role.toUpperCase())
    );
    const onContract = isContractBasedEmployment({
      employeeType: rest.employeeType,
      roleName: empUser?.role,
      jobRole: rest.jobRole,
      isContractRole,
    });
    const comp = resolveEffectiveCompensation({
      isContractBased: onContract,
      monthlySalary: rest.monthlySalary,
      basicSalary: rest.basicSalary,
      hraSalary: rest.hraSalary,
      specialAllowance: rest.specialAllowance,
      pfDeduction: rest.pfDeduction,
      ptDeduction: rest.ptDeduction,
      tdsMode: rest.tdsMode,
      tdsPercent: rest.tdsPercent,
      tdsDeduction: rest.tdsDeduction,
    });
    const nameParts = rest.name.trim().split(/\s+/);
    const derivedFirst = rest.firstName || nameParts[0] || "";
    const derivedLast =
      rest.lastName || (nameParts.length > 1 ? nameParts.slice(1).join(" ") : "");
    const derivedHourly =
      rest.salaryPerHour > 0 && comp.monthlySalary === rest.monthlySalary
        ? rest.salaryPerHour
        : computeHourlyRate(
            comp.monthlySalary,
            rest.standardHours,
            workingDaysBreakdown.workingDaysInMonth
          );

    const fullPayload = {
      ...rest,
      linkedRole: empUser?.role || null,
      linkedUserEmail: empUser?.email || null,
      linkedUserStatus: empUser?.status || (empUser ? "ACTIVE" : "NOT_LINKED"),
      allowedOrgIds: parseAllowedOrgIds(empUser?.allowedOrgIdsJson),
      isContractBased: onContract,
      monthlySalary: comp.monthlySalary,
      basicSalary: comp.basicSalary,
      hraSalary: comp.hraSalary,
      specialAllowance: comp.specialAllowance,
      pfDeduction: comp.pfDeduction,
      ptDeduction: comp.ptDeduction,
      tdsMode: comp.tdsMode,
      tdsPercent: comp.tdsPercent,
      tdsDeduction: comp.tdsDeduction,
      firstName: derivedFirst,
      lastName: derivedLast,
      organizationId: rest.organizationId || null,
      company: rest.company || policy?.companyName || "Samanvay Unified Operations",
      salaryPerHour: derivedHourly,
      leaveUsage: {
        freeUsed: freeBal.usedThisYear,
        freeRemaining: freeBal.availableNow,
        freeYearlyRemaining: Math.max(
          0,
          Math.round(
            (freeBal.yearlyCap +
              freeBal.openingYearCarryForward -
              freeBal.usedThisYear) *
              100
          ) / 100
        ),
        freeEarnedPerMonth: freeBal.earnedPerMonth,
        freeCarriedForward: freeBal.totalCarriedIntoMonth,
        freeCarriedFromPrevMonths: freeBal.carriedFromPrevMonths,
        freeOpeningYearCarry: freeBal.openingYearCarryForward,
        freeEarnedThisMonth: freeBal.earnedThisMonth,
        freeTotalEarnedToDate: freeBal.totalEarnedToDate,
        freeRemainingFutureToEarn: freeBal.remainingFutureToEarn,
        freeLapsedThisYear: freeBal.lapsedThisYear,
        freeEffectiveMode: freeBal.effectiveMode,
        freeCarryForwardEnabled: freeBal.carryForwardMonthly,
        deriveMonthlyFromYearlyQuota: freeBal.deriveMonthlyFromYearlyQuota,
        includeCasualAndSickInFreePool: freeBal.includeCasualAndSickInFreePool,
        freeModeSummary: freeBal.modeSummaryLabel,
        freeProbationLocked: freeBal.probationLocked,
        freeMonthlyLedger: freeBal.monthlyLedger,
        earnedTillToday,
        earnedThisMonthToday,
        earnedCarryForwardToday,
        earnedUsedTillToday,
        earnedAvailableToday,
        earnedRemainingFutureThisYear,
        earnedAsOfDate: isFutureYear ? todayStr : todayYearRefDate,
        casualUsed: used.CASUAL,
        casualRemaining: freeBal.includeCasualAndSickInFreePool
          ? freeBal.availableNow
          : Math.max(0, emp.casualLeaveQuota - used.CASUAL),
        sickUsed: used.SICK,
        sickRemaining: freeBal.includeCasualAndSickInFreePool
          ? freeBal.availableNow
          : Math.max(0, emp.sickLeaveQuota - used.SICK),
        paidUsed: earnedUsedTillToday,
        paidRemaining: earnedAvailableToday,
        unpaidUsed: used.UNPAID,
        totalSalaryDeducted: Math.round(totalSalaryDeducted * 100) / 100,
      },
    };

    if (ctx && !ctx.isFullAccess) {
      const filteredRec = filterEmployeeRecordByProfileAccess(
        fullPayload as unknown as Record<string, unknown>,
        ctx.profileAccess,
        ctx.role,
        onContract
      );
      if (ctx.profileAccess.leavePolicy !== "HIDDEN") {
        filteredRec.leaveUsage = fullPayload.leaveUsage;
      }
      if (ctx.profileAccess.rolePortalAccess !== "HIDDEN") {
        if (
          getProfileFieldAccess(
            ctx.profileAccess,
            "rolePortalAccess",
            "linkedRole",
            ctx.role
          ) !== "HIDDEN"
        ) {
          filteredRec.linkedRole = fullPayload.linkedRole;
        }
        if (
          getProfileFieldAccess(
            ctx.profileAccess,
            "rolePortalAccess",
            "loginEmail",
            ctx.role
          ) !== "HIDDEN"
        ) {
          filteredRec.linkedUserEmail = fullPayload.linkedUserEmail;
          filteredRec.linkedUserStatus = fullPayload.linkedUserStatus;
        }
        if (
          getProfileFieldAccess(
            ctx.profileAccess,
            "rolePortalAccess",
            "allowedOrgIds",
            ctx.role
          ) !== "HIDDEN"
        ) {
          filteredRec.allowedOrgIds = fullPayload.allowedOrgIds;
        }
      }
      return filteredRec;
    }

    return fullPayload;
  });

  return NextResponse.json({
    employees: enriched,
    workingDaysBreakdown,
    freeLeavePolicy: freeCustomCfg,
    organizations: orgCtx.organizations,
  });
}

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const empAccess = getSubItemAccess(
      ctx.moduleAccess,
      "employee",
      "employees",
      ctx.role
    );
    if (!ctx.isFullAccess && !canWriteOnRoute(empAccess)) {
      return NextResponse.json(
        {
          error:
            "Read & Request and Read-Only roles cannot create or import employees.",
        },
        { status: 403 }
      );
    }
    const body = await req.json();

    const firstName = String(body.firstName || "").trim();
    const lastName = String(body.lastName || "").trim();
    const composedName = [firstName, lastName].filter(Boolean).join(" ").trim();
    const name = composedName || String(body.name || "").trim();

    if (!name) {
      return NextResponse.json(
        { error: "First Name / Employee Name is required." },
        { status: 400 }
      );
    }

    const nameTokens = name.split(/\s+/);
    const finalFirstName = firstName || nameTokens[0] || "";
    const finalLastName =
      lastName || (nameTokens.length > 1 ? nameTokens.slice(1).join(" ") : "");

    const postOrgId = body.organizationId ? String(body.organizationId).trim() : null;
    const postOrgCtx = await getActiveOrganizationContext({
      explicitOrgId: postOrgId,
      userId: ctx.userId,
    });
    if (
      !isSystemAdminRole(ctx.role) &&
      postOrgId &&
      !postOrgCtx.organizations.some((o) => o.id === postOrgId)
    ) {
      return NextResponse.json(
        { error: "You can only create employees in organizations assigned to you." },
        { status: 403 }
      );
    }
    const allPolicies = await ensureOrganizationsLoaded();
    const orgAssign = resolveOrgAssignment(
      { organizationId: body.organizationId, company: body.company },
      isSystemAdminRole(ctx.role) ? allPolicies : postOrgCtx.accessiblePolicies,
      postOrgCtx.activePolicy
    );
    const policy = orgAssign.policy;

    let empCode = String(body.empCode || "").trim().toUpperCase();
    if (!empCode) {
      const count = await prisma.employee.count();
      empCode = `EMP-${String(101 + count).padStart(3, "0")}`;
      const collision = await prisma.employee.findUnique({
        where: { empCode },
      });
      if (collision) {
        empCode = `EMP-${Date.now().toString().slice(-4)}`;
      }
    } else {
      const existing = await prisma.employee.findUnique({ where: { empCode } });
      if (existing) {
        return NextResponse.json(
          { error: `Employee code "${empCode}" is already in use.` },
          { status: 409 }
        );
      }
    }

    const curMonth = currentMonthISO();
    const [cy, cm] = curMonth.split("-").map(Number);
    const curMonthHolidays = await prisma.holiday.findMany({
      where: { date: { startsWith: `${curMonth}-` } },
    });
    const postBreakdown = calculateMonthlyWorkingDaysBreakdown({
      year: cy,
      monthNum: cm,
      workingDays: parseWorkingDays(policy?.workingDays),
      holidays: curMonthHolidays,
      weeklyWorkingHours: policy?.weeklyWorkingHours,
    });

    const standardHours = Math.max(
      1,
      Number(body.standardHours ?? postBreakdown.dailyWorkingHours ?? 8)
    );
    const employeeTypeStr = String(body.employeeType || "Permanent").trim();
    const jobRoleStr = optStr(body.jobRole);
    const onContract = isContractBasedEmployment({
      employeeType: employeeTypeStr,
      jobRole: jobRoleStr,
      roleName: optStr(body.linkedRole),
      isContractRole: Boolean(body.isContractBased),
    });
    const rawMonthlyInput = Math.max(
      0,
      Number(body.monthlySalary ?? body.monthlyCtc ?? 30000)
    );
    const rawBasicInput =
      body.basicSalary !== undefined
        ? Math.max(0, Number(body.basicSalary))
        : Math.round(rawMonthlyInput * 0.5);
    const rawHraInput =
      body.hraSalary !== undefined
        ? Math.max(0, Number(body.hraSalary))
        : onContract
        ? 0
        : Math.round(rawMonthlyInput * 0.3);
    const rawSpecialInput =
      body.specialAllowance !== undefined
        ? Math.max(0, Number(body.specialAllowance))
        : onContract
        ? 0
        : Math.max(0, rawMonthlyInput - rawBasicInput - rawHraInput);

    const breakdownExplicitlyProvided =
      body.basicSalary !== undefined ||
      body.hraSalary !== undefined ||
      body.specialAllowance !== undefined;

    const comp = resolveEffectiveCompensation({
      isContractBased: onContract,
      monthlySalary: rawMonthlyInput,
      basicSalary: rawBasicInput,
      hraSalary: rawHraInput,
      specialAllowance: rawSpecialInput,
      pfDeduction: Math.max(0, Number(body.pfDeduction ?? 0)),
      ptDeduction: Math.max(0, Number(body.ptDeduction ?? (onContract ? 0 : 200))),
      tdsMode: body.tdsMode,
      tdsPercent: body.tdsPercent,
      tdsDeduction: body.tdsDeduction,
      breakdownExplicitlyProvided,
    });

    const monthlySalary = comp.monthlySalary;
    const basicSalary = comp.basicSalary;
    const hraSalary = comp.hraSalary;
    const specialAllowance = comp.specialAllowance;
    const salaryPerHour =
      body.salaryPerHour !== undefined && Number(body.salaryPerHour) > 0
        ? Math.max(0, Number(body.salaryPerHour))
        : computeHourlyRate(
            monthlySalary,
            standardHours,
            postBreakdown.workingDaysInMonth
          );

    const resolvedTds = {
      tdsDeduction: comp.tdsDeduction,
      tdsMode: comp.tdsMode,
      tdsPercent: comp.tdsPercent,
    };

    const newEmpPayload = {
      photoUrl: optStr(body.photoUrl),
      empCode,
      firstName: finalFirstName,
      lastName: finalLastName,
      name,
      email: optStr(body.email),
      phone: optStr(body.phone),
      gender: optStr(body.gender),

      // Contact & Address
      address: optStr(body.address),
      country: optStr(body.country),
      state: optStr(body.state),
      city: optStr(body.city),
      zip: optStr(body.zip),

      // Personal Details
      dob: optStr(body.dob),
      qualification: optStr(body.qualification),
      experience: optStr(body.experience),
      maritalStatus: optStr(body.maritalStatus),
      children: Math.max(0, Math.round(Number(body.children ?? 0))),

      // Emergency Contact
      emergencyContactName: optStr(body.emergencyContactName),
      emergencyContactPhone: optStr(body.emergencyContactPhone),
      emergencyContactRelation: optStr(body.emergencyContactRelation),

      // Position
      department: String(body.department || "Operations").trim(),
      designation: String(
        body.designation || body.jobPosition || "Executive"
      ).trim(),
      jobRole: optStr(body.jobRole),

      // Employment Details
      workType: String(body.workType || "On-Site").trim(),
      employeeType: String(body.employeeType || "Permanent").trim(),
      shiftName: body.shiftName
        ? String(body.shiftName).trim()
        : "General Shift (09:00 - 18:00)",
      organizationId: orgAssign.organizationId,
      company: orgAssign.company,

      // Reporting & Location
      managerId: optStr(body.managerId),
      workLocation: optStr(body.workLocation),
      tags: optStr(body.tags),

      // Contact & Compensation
      workEmail: optStr(body.workEmail),
      workPhone: optStr(body.workPhone),
      joinDate: String(body.joinDate || todayISO()),
      contractEndDate: optStr(body.contractEndDate),

      // Salary & Deductions
      standardHours,
      monthlySalary,
      salaryPerHour,
      basicSalary,
      hraSalary,
      specialAllowance,
      pfDeduction: comp.pfDeduction,
      ptDeduction: comp.ptDeduction,
      tdsDeduction: resolvedTds.tdsDeduction,
      tdsMode: resolvedTds.tdsMode,
      tdsPercent: resolvedTds.tdsPercent,

      // Leave Policy
      freeLeaveQuota: Math.max(
        0,
        Number(body.freeLeaveQuota ?? policy?.defaultYearlyFreeLeave ?? 12)
      ),
      freeLeavePerMonthCap:
        body.freeLeavePerMonthCap !== undefined &&
        body.freeLeavePerMonthCap !== null &&
        body.freeLeavePerMonthCap !== ""
          ? Math.max(0, Number(body.freeLeavePerMonthCap))
          : null,
      freeLeaveCustomJson:
        body.freeLeaveCustomJson !== undefined &&
        body.freeLeaveCustomJson !== null &&
        body.freeLeaveCustomJson !== ""
          ? typeof body.freeLeaveCustomJson === "string"
            ? body.freeLeaveCustomJson
            : JSON.stringify(body.freeLeaveCustomJson)
          : null,
      casualLeaveQuota: Math.max(0, Number(body.casualLeaveQuota ?? 12)),
      sickLeaveQuota: Math.max(0, Number(body.sickLeaveQuota ?? 10)),
      paidLeaveQuota: Math.max(0, Number(body.paidLeaveQuota ?? 15)),

      // Account Information
      bankName: optStr(body.bankName),
      bankAccountNo: optStr(body.bankAccountNo),
      ifscCode: optStr(body.ifscCode),
      bankBranch: optStr(body.bankBranch),
      panNumber: optStr(body.panNumber),

      // Bank Address
      bankAddress: optStr(body.bankAddress),
      bankCountry: optStr(body.bankCountry),
      bankState: optStr(body.bankState),
      bankCity: optStr(body.bankCity),

      isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
    };

    const canDirectWrite = ctx.isFullAccess || canWriteAllOnRoute(empAccess);
    if (!canDirectWrite) {
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "EMPLOYEE",
        actionType: "CREATE_EMPLOYEE",
        title: `Add New Employee: ${name} (${empCode})`,
        proposedData: newEmpPayload,
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message:
            "New employee creation request submitted for Admin/Manager approval. It will appear once approved.",
        },
        { status: 202 }
      );
    }

    const employee = await prisma.employee.create({
      data: newEmpPayload,
    });

    let portalContractRole = Boolean(body.isContractBased);
    let inviteUrl: string | null = null;
    let portalWarning: string | null = null;
    if (
      canManageAccessSettings(ctx.role) &&
      body.portalAccess &&
      typeof body.portalAccess === "object"
    ) {
      const pRes = await applyEmployeePortalAccessUpdate({
        employeeId: employee.id,
        actingUserId: ctx.userId,
        actingUserName: ctx.userName,
        actingUserEmail: ctx.userEmail,
        origin: resolvePublicOrigin(req),
        input: body.portalAccess,
      });
      if (pRes.error) {
        portalWarning = pRes.error;
      } else {
        if (pRes.isContractRole !== undefined) {
          portalContractRole = pRes.isContractRole;
        }
        inviteUrl = pRes.inviteUrl || null;
      }
    }

    await syncEmployeeToContract(employee, portalContractRole);

    return NextResponse.json(
      { employee, inviteUrl, portalWarning },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create employee error:", err);
    return NextResponse.json(
      { error: "Failed to create employee." },
      { status: 500 }
    );
  }
}
