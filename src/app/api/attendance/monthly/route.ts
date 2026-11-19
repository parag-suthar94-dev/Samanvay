import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  getAccessContext,
  resolveScopedEmployeeIds,
} from "@/lib/server-access";
import { canSeeAllOnModule } from "@/lib/rbac";
import {
  buildDeclaredHolidaySet,
  calculateMonthlyWorkingDaysBreakdown,
  calculatePerDaySalary,
  currentMonthISO,
  parseWorkingDays,
} from "@/lib/utils";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  const month = req.nextUrl.searchParams.get("month") || currentMonthISO();
  const orgIdParam = req.nextUrl.searchParams.get("orgId");
  const [yearNum, monthNum] = month.split("-").map(Number);
  const daysInMonth = new Date(yearNum, monthNum, 0).getDate();

  const canSeeAll = ctx
    ? ctx.isFullAccess ||
      canSeeAllOnModule(
        ctx.moduleAccess,
        "attendance",
        "monthly-summary",
        ctx.role
      )
    : true;

  let empWhere: Record<string, unknown> = { isActive: true };
  if (ctx && !canSeeAll) {
    empWhere = { isActive: true, id: ctx.selfEmployeeId || "__none__" };
  } else if (ctx && canSeeAll) {
    const scope = await resolveScopedEmployeeIds(ctx, orgIdParam);
    if (scope.forbiddenOrg) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!scope.isAdmin || (orgIdParam && orgIdParam !== "ALL")) {
      empWhere = {
        isActive: true,
        id: { in: Array.from(scope.allowedOrgEmployeeIds) },
      };
    }
  }

  const [policy, holidays, employees] = await Promise.all([
    prisma.attendancePolicy.findUnique({ where: { id: "default" } }),
    prisma.holiday.findMany({
      where: { date: { startsWith: `${month}-` } },
      orderBy: { date: "asc" },
    }),
    prisma.employee.findMany({
      where: empWhere,
      orderBy: { empCode: "asc" },
      include: {
        attendances: {
          where: {
            date: { startsWith: `${month}-` },
          },
          orderBy: { date: "asc" },
        },
      },
    }),
  ]);

  const workingDays = parseWorkingDays(policy?.workingDays);
  const salaryDivisorMode = policy?.salaryDivisorMode || "WORKING_DAYS";
  const holidaySet = buildDeclaredHolidaySet(holidays);
  const workingDaysBreakdown = calculateMonthlyWorkingDaysBreakdown({
    year: yearNum,
    monthNum,
    workingDays,
    holidays,
    weeklyWorkingHours: policy?.weeklyWorkingHours,
  });
  const scheduledWorkDays = workingDaysBreakdown.workingDaysInMonth;

  const summary = employees.map((emp) => {
    let presentDays = 0;
    let lateDays = 0;
    let halfDays = 0;
    let leaveDays = 0;
    let freeLeaveDays = 0;
    let unpaidLeaveDays = 0;
    let absentDays = 0;
    let totalHours = 0;
    let salaryDeducted = 0;

    const perDayRate = calculatePerDaySalary(
      emp.monthlySalary,
      `${month}-01`,
      salaryDivisorMode,
      workingDays,
      holidaySet
    );

    const byDate: Record<
      string,
      {
        status: string;
        checkIn: string | null;
        checkOut: string | null;
        hoursWorked: number | null;
        leaveType: string | null;
        deductSalary: boolean;
        notes: string | null;
      }
    > = {};

    for (const rec of emp.attendances) {
      byDate[rec.date] = {
        status: rec.status,
        checkIn: rec.checkIn,
        checkOut: rec.checkOut,
        hoursWorked: rec.hoursWorked,
        leaveType: rec.leaveType,
        deductSalary: rec.deductSalary,
        notes: rec.notes,
      };

      const dFactor = rec.status === "HALF_DAY" ? 0.5 : 1;

      if (rec.status === "PRESENT") presentDays += 1;
      else if (rec.status === "LATE") lateDays += 1;
      else if (rec.status === "HALF_DAY") {
        halfDays += 1;
        if (rec.leaveType === "FREE") freeLeaveDays += 0.5;
        if (rec.deductSalary || rec.leaveType === "UNPAID") {
          unpaidLeaveDays += 0.5;
          salaryDeducted += 0.5 * perDayRate;
        }
      } else if (rec.status === "ON_LEAVE") {
        leaveDays += 1;
        if (rec.leaveType === "FREE") freeLeaveDays += 1;
        if (rec.deductSalary || rec.leaveType === "UNPAID") {
          unpaidLeaveDays += 1;
          salaryDeducted += dFactor * perDayRate;
        }
      } else if (rec.status === "ABSENT") {
        absentDays += 1;
      }

      if (rec.hoursWorked) {
        totalHours += rec.hoursWorked;
      }
    }

    const totalMarkedDays =
      presentDays + lateDays + halfDays + leaveDays + absentDays;
    const effectivePresent = presentDays + lateDays + halfDays * 0.5;
    const attendancePct =
      totalMarkedDays > 0
        ? Math.round((effectivePresent / totalMarkedDays) * 100)
        : 0;

    const roundedDeduction = Math.round(salaryDeducted * 100) / 100;
    const netPayableSalary = Math.max(
      0,
      Math.round((emp.monthlySalary - roundedDeduction) * 100) / 100
    );

    const { attendances, ...empInfo } = emp;

    return {
      employee: empInfo,
      records: attendances,
      byDate,
      metrics: {
        presentDays,
        lateDays,
        halfDays,
        leaveDays,
        freeLeaveDays,
        unpaidLeaveDays,
        absentDays,
        effectivePresent,
        totalHours: Math.round(totalHours * 100) / 100,
        totalMarkedDays,
        attendancePct,
        salaryDeducted: roundedDeduction,
        netPayableSalary,
      },
    };
  });

  return NextResponse.json({
    month,
    year: yearNum,
    monthNumber: monthNum,
    daysInMonth,
    scheduledWorkDays,
    workingDays,
    weeklyWorkingHours: workingDaysBreakdown.weeklyWorkingHours,
    dailyWorkingHours: workingDaysBreakdown.dailyWorkingHours,
    monthlyWorkingHours: workingDaysBreakdown.monthlyWorkingHours,
    workingDaysBreakdown,
    holidays,
    summary,
  });
}
