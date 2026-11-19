import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  createChangeApprovalRequest,
  getAccessContext,
  resolveScopedEmployeeIds,
} from "@/lib/server-access";
import {
  canRequestOnRoute,
  canSeeAllOnModule,
  canWriteAllOnRoute,
  getSubItemAccess,
} from "@/lib/rbac";
import {
  buildDeclaredHolidaySet,
  calculatePerDaySalary,
  getDatesBetween,
  isScheduledWorkingDay,
  parseWorkingDays,
  todayISO,
} from "@/lib/utils";
import {
  computeSpanLeaveDays,
  evaluateFreeLeaveConditions,
} from "@/lib/payroll";
import {
  buildLeaveDateAllocations,
  collectMonthlyFreeLeaveUsage,
  collectMonthlyPresentWorkdays,
  computePrevYearClosingCarry,
  isFreePoolLeaveType,
  parseFreeLeaveCustomConfig,
} from "@/lib/free-leave-policy";

async function syncLeaveToAttendance(params: {
  leaveId: string;
  employeeId: string;
  leaveType: string;
  deductSalary: boolean;
  paidPortionDays: number;
  unpaidPortionDays: number;
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  reason: string | null;
  markedBy: string;
  workingDays: number[];
  holidaySet: Set<string>;
  deductModeUsed: "JUST_TAKEN" | "SANDWICH";
}) {
  const {
    leaveId,
    employeeId,
    leaveType,
    deductSalary,
    paidPortionDays,
    unpaidPortionDays,
    startDate,
    endDate,
    isHalfDay,
    reason,
    markedBy,
    workingDays,
    holidaySet,
    deductModeUsed,
  } = params;

  const allocations = buildLeaveDateAllocations({
    startDate,
    endDate,
    isHalfDay,
    leaveType,
    paidPortionDays,
    unpaidPortionDays,
    deductSalary,
    deductModeUsed,
    workingDays,
    holidaySet,
  });

  for (const alloc of allocations) {
    await prisma.attendanceRecord.upsert({
      where: {
        employeeId_date: { employeeId, date: alloc.date },
      },
      update: {
        status: alloc.status,
        leaveType: alloc.leaveType,
        deductSalary: alloc.deductSalary,
        leaveRecordId: leaveId,
        notes: reason,
        markedBy,
      },
      create: {
        employeeId,
        date: alloc.date,
        status: alloc.status,
        leaveType: alloc.leaveType,
        deductSalary: alloc.deductSalary,
        leaveRecordId: leaveId,
        notes: reason,
        markedBy,
      },
    });
  }
}

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  const year =
    req.nextUrl.searchParams.get("year") || String(new Date().getFullYear());
  const orgIdParam = req.nextUrl.searchParams.get("orgId");

  const canSeeAll = ctx
    ? ctx.isFullAccess ||
      canSeeAllOnModule(ctx.moduleAccess, "attendance", "leave-requests", ctx.role)
    : true;

  let empFilter: Record<string, unknown> = {};
  if (ctx && !canSeeAll) {
    empFilter = { employeeId: ctx.selfEmployeeId || "__none__" };
  } else if (ctx && canSeeAll) {
    const scope = await resolveScopedEmployeeIds(ctx, orgIdParam);
    if (scope.forbiddenOrg) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!scope.isAdmin || (orgIdParam && orgIdParam !== "ALL")) {
      empFilter = {
        employeeId: { in: Array.from(scope.allowedOrgEmployeeIds) },
      };
    }
  }

  const leaves = await prisma.leaveRecord.findMany({
    where: {
      startDate: { startsWith: year },
      ...empFilter,
    },
    include: {
      employee: {
        select: {
          id: true,
          empCode: true,
          name: true,
          department: true,
          designation: true,
          monthlySalary: true,
        },
      },
    },
    orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
  });

  return NextResponse.json({ leaves });
}

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const myLeaveAccess = getSubItemAccess(
      ctx.moduleAccess,
      "attendance",
      "my-leave-requests",
      ctx.role
    );
    const allLeaveAccess = getSubItemAccess(
      ctx.moduleAccess,
      "attendance",
      "leave-requests",
      ctx.role
    );
    if (
      !ctx.isFullAccess &&
      !canRequestOnRoute(myLeaveAccess) &&
      !canRequestOnRoute(allLeaveAccess)
    ) {
      return NextResponse.json(
        {
          error:
            "Your role has Read-Only access and cannot submit leave requests.",
        },
        { status: 403 }
      );
    }
    const body = await req.json();

    const canDirectWrite =
      ctx.isFullAccess || canWriteAllOnRoute(allLeaveAccess);
    const employeeId = canDirectWrite
      ? String(body.employeeId || "")
      : String(ctx.selfEmployeeId || "");
    if (canDirectWrite && employeeId) {
      const scope = await resolveScopedEmployeeIds(ctx);
      if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(employeeId)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }
    const rawLeaveType = String(body.leaveType || "AUTO").toUpperCase();
    const rawLeaveCategory = String(body.leaveCategory || "").toUpperCase();
    // Non-Admin/Manager/Write-All roles NEVER choose between FREE or UNPAID manually — always auto-calculate Free balance -> Unpaid overflow
    const isAutoRequest = !canDirectWrite || rawLeaveType === "AUTO";
    let leaveType = isAutoRequest ? "FREE" : rawLeaveType;
    const startDate = String(body.startDate || "");
    const endDate = String(body.endDate || startDate);
    const isHalfDay = Boolean(body.isHalfDay);
    let reason = body.reason ? String(body.reason).trim() : null;
    const status = String(body.status || "APPROVED").toUpperCase();

    if (!employeeId || !startDate || !endDate) {
      return NextResponse.json(
        { error: "Employee, start date, and end date are required." },
        { status: 400 }
      );
    }

    const dates = getDatesBetween(startDate, endDate);
    if (dates.length === 0) {
      return NextResponse.json(
        { error: "End date cannot be earlier than start date." },
        { status: 400 }
      );
    }

    const yearNum = Number(startDate.slice(0, 4)) || new Date().getFullYear();
    const yearPrefix = `${yearNum}-`;
    const prevYearPrefix = `${yearNum - 1}-`;
    const monthPrefix = startDate.slice(0, 7);

    const [employee, policyRow, holidays, yearAndPrevLeaves, yearAndPrevAtt] =
      await Promise.all([
        prisma.employee.findUnique({ where: { id: employeeId } }),
        prisma.attendancePolicy.upsert({
          where: { id: "default" },
          update: {},
          create: { id: "default" },
        }),
        prisma.holiday.findMany(),
        prisma.leaveRecord.findMany({
          where: {
            employeeId,
            status: "APPROVED",
            leaveType: { in: ["FREE", "CASUAL", "SICK"] },
            OR: [
              { startDate: { startsWith: yearPrefix } },
              { endDate: { startsWith: yearPrefix } },
              { startDate: { startsWith: prevYearPrefix } },
            ],
          },
        }),
        prisma.attendanceRecord.findMany({
          where: {
            employeeId,
            OR: [
              { date: { startsWith: yearPrefix } },
              { date: { startsWith: prevYearPrefix } },
            ],
          },
        }),
      ]);

    if (!employee) {
      return NextResponse.json(
        { error: "Employee not found." },
        { status: 404 }
      );
    }

    const customCfg = parseFreeLeaveCustomConfig(policyRow);
    const unifiedPool = customCfg.includeCasualAndSickInFreePool;
    const requestedPoolType =
      unifiedPool &&
      (rawLeaveCategory === "CASUAL" ||
        rawLeaveCategory === "SICK" ||
        rawLeaveType === "CASUAL" ||
        rawLeaveType === "SICK")
        ? rawLeaveCategory === "CASUAL" || rawLeaveType === "CASUAL"
          ? "CASUAL"
          : "SICK"
        : "FREE";
    if (isAutoRequest) {
      leaveType = requestedPoolType;
    }

    const workingDays = parseWorkingDays(policyRow.workingDays);
    const holidaySet = buildDeclaredHolidaySet(holidays);

    // Determine Sandwich vs Just-Taken deduction mode
    let deductModeUsed: "JUST_TAKEN" | "SANDWICH" =
      policyRow.leaveDeductMode === "SANDWICH" ? "SANDWICH" : "JUST_TAKEN";
    if (body.deductMode === "SANDWICH") deductModeUsed = "SANDWICH";
    else if (body.deductMode === "JUST_TAKEN") deductModeUsed = "JUST_TAKEN";

    // If policy scopes Sandwich only to UNPAID, respect that unless user explicitly chose SANDWICH
    if (
      body.deductMode !== "SANDWICH" &&
      deductModeUsed === "SANDWICH" &&
      policyRow.sandwichScope === "UNPAID_AND_ABSENT_ONLY" &&
      leaveType !== "UNPAID" &&
      !body.deductSalary
    ) {
      deductModeUsed = "JUST_TAKEN";
    }

    const spanCalc = computeSpanLeaveDays({
      startDate,
      endDate: isHalfDay ? startDate : endDate,
      isHalfDay,
      workingDays,
      holidaySet,
      deductMode: deductModeUsed,
    });

    const daysCount = spanCalc.totalDays;
    let paidPortionDays = daysCount;
    let unpaidPortionDays = 0;
    let deductSalary =
      !isAutoRequest && body.deductSalary !== undefined
        ? Boolean(body.deductSalary)
        : leaveType === "UNPAID";

    const shouldEvalFreePool =
      isAutoRequest ||
      (isFreePoolLeaveType(leaveType, unifiedPool) && !deductSalary);

    if (!isAutoRequest && (deductSalary || leaveType === "UNPAID")) {
      paidPortionDays = 0;
      unpaidPortionDays = daysCount;
      deductSalary = true;
    } else if (shouldEvalFreePool) {
      // Evaluate Free Leave Conditions (Earned Monthly + Carry-Forward / Unified Casual+Sick Pool / Lapse / Periodic / Workdays / Upfront)!
      const yearAtt = yearAndPrevAtt.filter((a) =>
        a.date.startsWith(yearPrefix)
      );
      const prevYearAtt = yearAndPrevAtt.filter((a) =>
        a.date.startsWith(prevYearPrefix)
      );
      const prevYearLeaves = yearAndPrevLeaves.filter((lv) =>
        lv.startDate.startsWith(prevYearPrefix)
      );

      const yearFreeUsageByMonth = collectMonthlyFreeLeaveUsage({
        year: yearNum,
        leaves: yearAndPrevLeaves,
        directAttendances: yearAtt,
        workingDays,
        holidaySet,
        includeCasualAndSick: unifiedPool,
      });
      const yearPresentWorkdaysByMonth = collectMonthlyPresentWorkdays(
        yearNum,
        yearAtt
      );
      const prevYearClosingCarry = computePrevYearClosingCarry({
        prevYear: yearNum - 1,
        employeeJoinDate: employee.joinDate,
        employeeYearlyQuota: employee.freeLeaveQuota,
        employeeCustomJson: employee.freeLeaveCustomJson,
        policy: policyRow,
        prevYearLeaves,
        prevYearAttendances: prevYearAtt,
        workingDays,
        holidaySet,
      });

      const targetMonth = Number(monthPrefix.slice(5, 7)) || 1;
      const usedFreeThisYear = Object.values(yearFreeUsageByMonth).reduce(
        (s, v) => s + (v || 0),
        0
      );
      const usedFreeThisMonth = yearFreeUsageByMonth[targetMonth] || 0;

      // For auto-calculated leave requests, excess days beyond Free Leave balance ALWAYS spill into Unpaid Leave automatically
      const effectivePolicyForEval = isAutoRequest
        ? { ...policyRow, excessFreeLeaveAction: "AUTO_UNPAID" }
        : policyRow;

      if (isHalfDay && !policyRow.allowHalfDayFreeLeave && isAutoRequest) {
        return NextResponse.json(
          { error: "Half-day leave is disabled by company policy." },
          { status: 400 }
        );
      }

      const check = evaluateFreeLeaveConditions({
        requestedDays: daysCount,
        isHalfDay,
        startDate,
        employeeJoinDate: employee.joinDate,
        employeeYearlyQuota: employee.freeLeaveQuota,
        employeeMonthlyCap: employee.freeLeavePerMonthCap,
        employeeCustomJson: employee.freeLeaveCustomJson,
        usedFreeThisYear,
        usedFreeThisMonth,
        yearFreeUsageByMonth,
        prevYearClosingCarry,
        yearPresentWorkdaysByMonth,
        appliedOnDate: todayISO(),
        enforceAdvanceNotice: !canDirectWrite,
        policy: effectivePolicyForEval,
      });

      if (check.blocked) {
        return NextResponse.json(
          {
            error: `Free Leave condition not met: ${check.violations.join(
              " • "
            )}`,
          },
          { status: 400 }
        );
      }

      paidPortionDays = check.allowedFreeDays;
      unpaidPortionDays = check.excessUnpaidDays;

      const poolLabel =
        requestedPoolType === "CASUAL"
          ? "Casual (Free Pool)"
          : requestedPoolType === "SICK"
          ? "Sick (Free Pool)"
          : "Free Leave";

      if (paidPortionDays <= 0 && unpaidPortionDays > 0) {
        leaveType = "UNPAID";
        deductSalary = true;
        if (isAutoRequest || unifiedPool) {
          const tag = `[Auto-Calculated: 0d ${poolLabel} available → ${unpaidPortionDays}d Unpaid Leave]`;
          reason = reason ? `${reason}\n\n${tag}` : tag;
        }
      } else if (unpaidPortionDays > 0) {
        leaveType = requestedPoolType;
        deductSalary = true;
        const noteSuffix = `[Auto-Split: ${paidPortionDays}d ${poolLabel} + ${unpaidPortionDays}d Unpaid Leave]`;
        reason = reason ? `${reason}\n\n${noteSuffix}` : noteSuffix;
      } else {
        leaveType = requestedPoolType;
        deductSalary = false;
      }
    }

    const perDaySalary = calculatePerDaySalary(
      employee.monthlySalary,
      startDate,
      policyRow.salaryDivisorMode,
      workingDays,
      holidaySet
    );
    const deductionAmount =
      unpaidPortionDays > 0
        ? Math.round(unpaidPortionDays * perDaySalary * 100) / 100
        : 0;

    if (!canDirectWrite) {
      const paidShortLabel =
        requestedPoolType === "CASUAL"
          ? "Casual (Free Pool)"
          : requestedPoolType === "SICK"
          ? "Sick (Free Pool)"
          : "Free";
      const splitSummary =
        paidPortionDays > 0 && unpaidPortionDays > 0
          ? `${paidPortionDays}d ${paidShortLabel} + ${unpaidPortionDays}d Unpaid`
          : paidPortionDays > 0
          ? `${paidPortionDays}d ${
              requestedPoolType === "FREE" ? "Free Leave" : paidShortLabel
            }`
          : `${unpaidPortionDays}d Unpaid Leave`;

      const approval = await createChangeApprovalRequest({
        ctx,
        module: "LEAVE",
        actionType: "CREATE_LEAVE",
        targetId: employeeId,
        title: `Leave request (${daysCount}d → ${splitSummary}: ${startDate} → ${
          isHalfDay ? startDate : endDate
        })`,
        proposedData: {
          employeeId,
          leaveType,
          requestedPoolType,
          autoSplitRequest: true,
          startDate,
          endDate: isHalfDay ? startDate : endDate,
          isHalfDay,
          daysCount,
          workingDaysTaken: spanCalc.workingDaysTaken,
          sandwichDaysAdded: spanCalc.sandwichDaysAdded,
          deductModeUsed,
          paidPortionDays,
          unpaidPortionDays,
          deductSalary,
          deductionAmount,
          reason,
        },
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          paidPortionDays,
          unpaidPortionDays,
          message: `Leave request submitted for Admin/Manager approval (Auto-calculated: ${splitSummary}).`,
        },
        { status: 202 }
      );
    }

    const leave = await prisma.leaveRecord.create({
      data: {
        employeeId,
        leaveType,
        startDate,
        endDate: isHalfDay ? startDate : endDate,
        isHalfDay,
        daysCount,
        workingDaysTaken: spanCalc.workingDaysTaken,
        sandwichDaysAdded: spanCalc.sandwichDaysAdded,
        deductModeUsed,
        paidPortionDays,
        unpaidPortionDays,
        deductSalary,
        deductionAmount,
        reason,
        status,
        approvedBy: status === "APPROVED" ? ctx.userName || "Admin" : null,
      },
      include: {
        employee: {
          select: {
            id: true,
            empCode: true,
            name: true,
            department: true,
            designation: true,
            monthlySalary: true,
          },
        },
      },
    });

    if (status === "APPROVED") {
      await syncLeaveToAttendance({
        leaveId: leave.id,
        employeeId,
        leaveType,
        deductSalary,
        paidPortionDays,
        unpaidPortionDays,
        startDate: leave.startDate,
        endDate: leave.endDate,
        isHalfDay,
        reason,
        markedBy: ctx.userName || "Admin",
        workingDays,
        holidaySet,
        deductModeUsed,
      });
    }

    return NextResponse.json({ leave }, { status: 201 });
  } catch (err) {
    console.error("Create leave error:", err);
    return NextResponse.json(
      { error: "Failed to create leave record." },
      { status: 500 }
    );
  }
}
