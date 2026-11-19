import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  getAccessContext,
  resolveScopedEmployeeIds,
} from "@/lib/server-access";
import {
  canSeeAllOnModule,
  canWriteOnRoute,
  getSubItemAccess,
} from "@/lib/rbac";
import {
  buildDeclaredHolidaySet,
  calculatePerDaySalary,
  getDatesBetween,
  isScheduledWorkingDay,
  parseWorkingDays,
} from "@/lib/utils";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const allLeaveAccess = getSubItemAccess(
    ctx.moduleAccess,
    "attendance",
    "leave-requests",
    ctx.role
  );
  if (!ctx.isFullAccess && !canWriteOnRoute(allLeaveAccess)) {
    return NextResponse.json(
      {
        error:
          "Read & Request and Read-Only roles cannot export leave CSV reports.",
      },
      { status: 403 }
    );
  }

  const yearParam = req.nextUrl.searchParams.get("year");
  const orgIdParam = req.nextUrl.searchParams.get("orgId");
  const startDate =
    req.nextUrl.searchParams.get("startDate") ||
    `${yearParam || new Date().getFullYear()}-01-01`;
  const endDate =
    req.nextUrl.searchParams.get("endDate") ||
    `${yearParam || new Date().getFullYear()}-12-31`;

  const empIdsParam = req.nextUrl.searchParams.get("employeeIds");
  const selectedIds = empIdsParam
    ? empIdsParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const canSeeAll =
    ctx.isFullAccess ||
    canSeeAllOnModule(
      ctx.moduleAccess,
      "attendance",
      "leave-requests",
      ctx.role
    );
  let empWhere: Record<string, unknown> = { isActive: true };
  if (!canSeeAll) {
    empWhere = { id: ctx.selfEmployeeId || "__none__" };
  } else {
    const scope = await resolveScopedEmployeeIds(ctx, orgIdParam);
    if (scope.forbiddenOrg) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const allowedIds = Array.from(scope.allowedOrgEmployeeIds);
    if (selectedIds.length > 0) {
      empWhere = {
        id: {
          in: scope.isAdmin
            ? selectedIds
            : selectedIds.filter((sid) =>
                scope.allowedOrgEmployeeIds.has(sid)
              ),
        },
      };
    } else if (!scope.isAdmin || (orgIdParam && orgIdParam !== "ALL")) {
      empWhere = { id: { in: allowedIds }, isActive: true };
    }
  }

  const [policy, holidays, employees] = await Promise.all([
    prisma.attendancePolicy.findUnique({ where: { id: "default" } }),
    prisma.holiday.findMany(),
    prisma.employee.findMany({
      where: empWhere,
      orderBy: { empCode: "asc" },
      include: {
        leaves: {
          where: {
            startDate: { lte: endDate },
            endDate: { gte: startDate },
          },
          orderBy: { startDate: "asc" },
        },
        attendances: {
          where: {
            date: { gte: startDate, lte: endDate },
            leaveRecordId: null,
            status: { in: ["ON_LEAVE", "HALF_DAY"] },
          },
          orderBy: { date: "asc" },
        },
      },
    }),
  ]);

  const workingDays = parseWorkingDays(policy?.workingDays);
  const salaryDivisorMode = policy?.salaryDivisorMode || "WORKING_DAYS";
  const holidaySet = buildDeclaredHolidaySet(holidays);

  const detailedRecords: Array<{
    id: string;
    source: "LEAVE_RECORD" | "DAILY_SHEET";
    empCode: string;
    employeeName: string;
    department: string;
    monthlySalary: number;
    leaveType: string;
    startDate: string;
    endDate: string;
    isHalfDay: boolean;
    daysInRange: number;
    deductSalary: boolean;
    deductionAmount: number;
    status: string;
    reason: string;
  }> = [];

  const summaryByEmployee = employees.map((emp) => {
    let freeUsed = 0;
    let unpaidUsed = 0;
    let casualUsed = 0;
    let sickUsed = 0;
    let paidUsed = 0;
    let totalSalaryDeducted = 0;

    // 1. Formal LeaveRecords overlapping [startDate, endDate]
    for (const lv of emp.leaves) {
      const clampedStart = lv.startDate < startDate ? startDate : lv.startDate;
      const clampedEnd = lv.endDate > endDate ? endDate : lv.endDate;
      const overlapDates = getDatesBetween(clampedStart, clampedEnd);

      let daysInRange = 0;
      if (lv.isHalfDay) {
        daysInRange = overlapDates.length > 0 ? 0.5 : 0;
      } else if (lv.startDate === lv.endDate) {
        daysInRange = overlapDates.length > 0 ? 1 : 0;
      } else {
        const sched = overlapDates.filter((dt) =>
          isScheduledWorkingDay(dt, workingDays, holidaySet)
        );
        daysInRange = sched.length > 0 ? sched.length : overlapDates.length;
      }

      const perDay = calculatePerDaySalary(
        emp.monthlySalary,
        clampedStart,
        salaryDivisorMode,
        workingDays,
        holidaySet
      );
      const isSplitPaid =
        (lv.leaveType === "FREE" ||
          lv.leaveType === "CASUAL" ||
          lv.leaveType === "SICK") &&
        lv.unpaidPortionDays > 0;
      const ratio = lv.daysCount > 0 ? daysInRange / lv.daysCount : 1;
      const paidPartInRange = isSplitPaid
        ? Math.round(lv.paidPortionDays * ratio * 100) / 100
        : daysInRange;
      const unpaidPartInRange = isSplitPaid
        ? Math.round(lv.unpaidPortionDays * ratio * 100) / 100
        : lv.leaveType === "UNPAID" || lv.deductSalary
        ? daysInRange
        : 0;

      const isDeduct =
        lv.deductSalary || lv.leaveType === "UNPAID" || unpaidPartInRange > 0;
      const deduction =
        lv.status === "APPROVED" && isDeduct
          ? Math.round(unpaidPartInRange * perDay * 100) / 100
          : 0;

      if (lv.status === "APPROVED") {
        if (isSplitPaid) {
          if (lv.leaveType === "FREE") freeUsed += paidPartInRange;
          else if (lv.leaveType === "CASUAL") casualUsed += paidPartInRange;
          else if (lv.leaveType === "SICK") sickUsed += paidPartInRange;
          unpaidUsed += unpaidPartInRange;
        } else if (lv.leaveType === "FREE") freeUsed += daysInRange;
        else if (lv.leaveType === "UNPAID") unpaidUsed += daysInRange;
        else if (lv.leaveType === "CASUAL") casualUsed += daysInRange;
        else if (lv.leaveType === "SICK") sickUsed += daysInRange;
        else if (lv.leaveType === "PAID") paidUsed += daysInRange;
        totalSalaryDeducted += deduction;
      }

      detailedRecords.push({
        id: lv.id,
        source: "LEAVE_RECORD",
        empCode: emp.empCode,
        employeeName: emp.name,
        department: emp.department,
        monthlySalary: emp.monthlySalary,
        leaveType: lv.leaveType,
        startDate: clampedStart,
        endDate: clampedEnd,
        isHalfDay: lv.isHalfDay,
        daysInRange,
        deductSalary: isDeduct,
        deductionAmount: deduction,
        status: lv.status,
        reason: lv.reason || "",
      });
    }

    // 2. Ad-hoc Daily Sheet leaves (where leaveRecordId is null)
    for (const att of emp.attendances) {
      const lType = att.leaveType || "CASUAL";
      const days = att.status === "HALF_DAY" ? 0.5 : 1;
      const isDeduct = att.deductSalary || lType === "UNPAID";
      const perDay = calculatePerDaySalary(
        emp.monthlySalary,
        att.date,
        salaryDivisorMode,
        workingDays,
        holidaySet
      );
      const deduction = isDeduct ? Math.round(days * perDay * 100) / 100 : 0;

      if (lType === "FREE") freeUsed += days;
      else if (lType === "UNPAID") unpaidUsed += days;
      else if (lType === "CASUAL") casualUsed += days;
      else if (lType === "SICK") sickUsed += days;
      else if (lType === "PAID") paidUsed += days;
      totalSalaryDeducted += deduction;

      detailedRecords.push({
        id: att.id,
        source: "DAILY_SHEET",
        empCode: emp.empCode,
        employeeName: emp.name,
        department: emp.department,
        monthlySalary: emp.monthlySalary,
        leaveType: lType,
        startDate: att.date,
        endDate: att.date,
        isHalfDay: att.status === "HALF_DAY",
        daysInRange: days,
        deductSalary: isDeduct,
        deductionAmount: deduction,
        status: "APPROVED",
        reason: att.notes || "Marked on Daily Sheet",
      });
    }

    return {
      employeeId: emp.id,
      empCode: emp.empCode,
      name: emp.name,
      department: emp.department,
      designation: emp.designation,
      monthlySalary: emp.monthlySalary,
      freeUsed,
      unpaidUsed,
      casualUsed,
      sickUsed,
      paidUsed,
      totalLeaveDays: freeUsed + unpaidUsed + casualUsed + sickUsed + paidUsed,
      totalSalaryDeducted: Math.round(totalSalaryDeducted * 100) / 100,
    };
  });

  detailedRecords.sort((a, b) =>
    a.startDate === b.startDate
      ? a.empCode.localeCompare(b.empCode)
      : b.startDate.localeCompare(a.startDate)
  );

  return NextResponse.json({
    startDate,
    endDate,
    summaryByEmployee,
    records: detailedRecords,
  });
}
