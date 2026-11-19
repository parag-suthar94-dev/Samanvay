import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  createChangeApprovalRequest,
  getAccessContext,
  resolveScopedEmployeeIds,
} from "@/lib/server-access";
import {
  canSeeAllOnModule,
  canWriteAllOnRoute,
  canWriteOnRoute,
  getSubItemAccess,
} from "@/lib/rbac";
import {
  buildDeclaredHolidaySet,
  calculateHoursWorked,
  getDayOfWeek,
  parseWorkingDays,
  todayISO,
} from "@/lib/utils";
import { evaluateFreeLeaveConditions } from "@/lib/payroll";
import {
  collectMonthlyFreeLeaveUsage,
  collectMonthlyPresentWorkdays,
  computePrevYearClosingCarry,
  isFreePoolLeaveType,
  parseFreeLeaveCustomConfig,
} from "@/lib/free-leave-policy";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  const rangeMonth = req.nextUrl.searchParams.get("rangeMonth");
  const orgIdParam = req.nextUrl.searchParams.get("orgId");

  // Horilla Attendances sub-tabs mode: return all records in month with validation & OT fields
  if (rangeMonth && /^\d{4}-\d{2}$/.test(rangeMonth)) {
    const canSeeRangeAll = ctx
      ? ctx.isFullAccess ||
        canSeeAllOnModule(
          ctx.moduleAccess,
          "attendance",
          "attendances",
          ctx.role
        ) ||
        canSeeAllOnModule(ctx.moduleAccess, "attendance", "late-early", ctx.role)
      : true;

    let empIdFilter: Record<string, unknown> = {};
    if (ctx && !canSeeRangeAll) {
      empIdFilter = { employeeId: ctx.selfEmployeeId || "__none__" };
    } else if (ctx && canSeeRangeAll) {
      const scope = await resolveScopedEmployeeIds(ctx, orgIdParam);
      if (scope.forbiddenOrg) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (!scope.isAdmin || (orgIdParam && orgIdParam !== "ALL")) {
        empIdFilter = {
          employeeId: { in: Array.from(scope.allowedOrgEmployeeIds) },
        };
      }
    }

    const records = await prisma.attendanceRecord.findMany({
      where: {
        date: { startsWith: rangeMonth },
        ...empIdFilter,
      },
      include: {
        employee: {
          select: {
            id: true,
            empCode: true,
            name: true,
            department: true,
            designation: true,
            shiftName: true,
            workType: true,
            standardHours: true,
          },
        },
      },
      orderBy: [{ date: "desc" }, { updatedAt: "desc" }],
    });

    const enriched = records.map((r) => {
      const stdHrs = r.employee?.standardHours || 8.5;
      const computedOt =
        r.overtimeHours > 0
          ? r.overtimeHours
          : r.hoursWorked && r.hoursWorked > stdHrs
          ? Math.round((r.hoursWorked - stdHrs) * 100) / 100
          : 0;
      return {
        ...r,
        overtimeHours: computedOt,
      };
    });

    return NextResponse.json({ month: rangeMonth, records: enriched });
  }

  const date = req.nextUrl.searchParams.get("date") || todayISO();
  const canSeeDailyAll = ctx
    ? ctx.isFullAccess ||
      canSeeAllOnModule(ctx.moduleAccess, "attendance", "attendances", ctx.role)
    : true;

  let dailyEmpWhere: Record<string, unknown> = { isActive: true };
  if (ctx && !canSeeDailyAll) {
    dailyEmpWhere = { isActive: true, id: ctx.selfEmployeeId || "__none__" };
  } else if (ctx && canSeeDailyAll) {
    const scope = await resolveScopedEmployeeIds(ctx, orgIdParam);
    if (scope.forbiddenOrg) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!scope.isAdmin || (orgIdParam && orgIdParam !== "ALL")) {
      dailyEmpWhere = {
        isActive: true,
        id: { in: Array.from(scope.allowedOrgEmployeeIds) },
      };
    }
  }

  const [policy, holiday, employees] = await Promise.all([
    prisma.attendancePolicy.findUnique({ where: { id: "default" } }),
    prisma.holiday.findUnique({ where: { date } }),
    prisma.employee.findMany({
      where: dailyEmpWhere,
      orderBy: { empCode: "asc" },
      include: {
        attendances: {
          where: { date },
        },
        leaves: {
          where: {
            status: "APPROVED",
            startDate: { lte: date },
            endDate: { gte: date },
          },
        },
      },
    }),
  ]);

  const workingDays = parseWorkingDays(policy?.workingDays);
  const dow = getDayOfWeek(date);
  const isWeeklyWorkingDay = workingDays.includes(dow);

  const rows = employees.map((emp) => {
    const record = emp.attendances[0] || null;
    const approvedLeave = emp.leaves[0] || null;
    const { attendances: _a, leaves: _l, ...empInfo } = emp;
    return {
      employee: empInfo,
      record,
      approvedLeave,
    };
  });

  return NextResponse.json({
    date,
    holiday,
    isWeeklyWorkingDay,
    workingDays,
    rows,
  });
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const dailyAccess = getSubItemAccess(
      ctx.moduleAccess,
      "attendance",
      "attendances",
      ctx.role
    );
    if (!ctx.isFullAccess && !canWriteOnRoute(dailyAccess)) {
      return NextResponse.json(
        {
          error:
            "Read & Request and Read-Only roles cannot mark or edit daily attendance.",
        },
        { status: 403 }
      );
    }
    const body = await req.json();

    const rawEntries: Array<{
      employeeId: string;
      date: string;
      status: string;
      checkIn?: string | null;
      checkOut?: string | null;
      isValidated?: boolean;
      leaveType?: string | null;
      deductSalary?: boolean;
      notes?: string | null;
    }> = Array.isArray(body.entries) ? body.entries : [body];

    const canDirectWrite = ctx.isFullAccess || canWriteAllOnRoute(dailyAccess);
    if (!canDirectWrite && !ctx.selfEmployeeId) {
      return NextResponse.json(
        { error: "Your account is not linked to an employee profile yet." },
        { status: 400 }
      );
    }

    const entries = canDirectWrite
      ? rawEntries
      : rawEntries.map((e) => ({
          ...e,
          employeeId: ctx.selfEmployeeId as string,
        }));

    if (canDirectWrite) {
      const scope = await resolveScopedEmployeeIds(ctx);
      if (
        !scope.isAdmin &&
        entries.some(
          (e) => e.employeeId && !scope.allowedOrgEmployeeIds.has(e.employeeId)
        )
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const empIds = Array.from(
      new Set(entries.map((e) => e.employeeId).filter(Boolean))
    );
    const empMap = new Map<string, number>();
    if (empIds.length > 0) {
      const emps = await prisma.employee.findMany({
        where: { id: { in: empIds } },
        select: { id: true, standardHours: true },
      });
      for (const e of emps) empMap.set(e.id, e.standardHours || 8.5);
    }

    if (!canDirectWrite) {
      const normalizedEntries = entries
        .filter((e) => e.employeeId)
        .map((entry) => {
          const date = String(entry.date || todayISO());
          const status = String(entry.status || "PRESENT").toUpperCase();
          const isWorkingStatus =
            status === "PRESENT" || status === "LATE" || status === "HALF_DAY";
          const checkIn =
            isWorkingStatus && entry.checkIn ? String(entry.checkIn) : null;
          const checkOut =
            isWorkingStatus && entry.checkOut ? String(entry.checkOut) : null;
          const hoursWorked = calculateHoursWorked(checkIn, checkOut);
          const stdHrs = empMap.get(entry.employeeId) || 8.5;
          const overtimeHours =
            hoursWorked && hoursWorked > stdHrs
              ? Math.round((hoursWorked - stdHrs) * 100) / 100
              : 0;
          const leaveType =
            (status === "ON_LEAVE" || status === "HALF_DAY") && entry.leaveType
              ? String(entry.leaveType).toUpperCase()
              : null;
          const deductSalary =
            entry.deductSalary !== undefined
              ? Boolean(entry.deductSalary)
              : leaveType === "UNPAID";
          return {
            employeeId: entry.employeeId,
            date,
            status,
            checkIn,
            checkOut,
            hoursWorked,
            overtimeHours,
            leaveType,
            deductSalary,
            notes: entry.notes ? String(entry.notes).trim() : null,
          };
        });

      const first = normalizedEntries[0];
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "ATTENDANCE",
        actionType: "MARK_ATTENDANCE",
        targetId: ctx.selfEmployeeId,
        title: `Attendance update (${first?.status || "PRESENT"} on ${
          first?.date || todayISO()
        }${first?.checkIn ? ` • In ${first.checkIn}` : ""}${
          first?.checkOut ? ` • Out ${first.checkOut}` : ""
        })`,
        proposedData: { entries: normalizedEntries },
      });

      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message:
            "Attendance update submitted for Admin/Manager approval. It will reflect once approved.",
        },
        { status: 202 }
      );
    }

    const saved = [];

    for (const entry of entries) {
      const employeeId = String(entry.employeeId || "");
      const date = String(entry.date || todayISO());
      const status = String(entry.status || "PRESENT").toUpperCase();

      if (!employeeId || !date) continue;

      const isWorkingStatus =
        status === "PRESENT" || status === "LATE" || status === "HALF_DAY";
      const checkIn =
        isWorkingStatus && entry.checkIn ? String(entry.checkIn) : null;
      const checkOut =
        isWorkingStatus && entry.checkOut ? String(entry.checkOut) : null;
      const hoursWorked = calculateHoursWorked(checkIn, checkOut);

      const stdHrs = empMap.get(employeeId) || 8.5;
      const overtimeHours =
        hoursWorked && hoursWorked > stdHrs
          ? Math.round((hoursWorked - stdHrs) * 100) / 100
          : 0;
      const isValidated =
        entry.isValidated !== undefined ? Boolean(entry.isValidated) : true;

      let leaveType =
        (status === "ON_LEAVE" || status === "HALF_DAY") && entry.leaveType
          ? String(entry.leaveType).toUpperCase()
          : null;

      let deductSalary =
        entry.deductSalary !== undefined
          ? Boolean(entry.deductSalary)
          : leaveType === "UNPAID";

      let notes = entry.notes ? String(entry.notes).trim() : null;

      // Enforce Free Leave custom conditions when marking Free / Unified-Pool Leave directly on daily attendance sheet
      if (
        (leaveType === "FREE" ||
          leaveType === "CASUAL" ||
          leaveType === "SICK") &&
        !deductSalary
      ) {
        const yearNum = Number(date.slice(0, 4)) || new Date().getFullYear();
        const yearPrefix = `${yearNum}-`;
        const prevYearPrefix = `${yearNum - 1}-`;
        const [empObj, polObj, hols, empLeaves, empAtt] = await Promise.all([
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

        const customCfg = parseFreeLeaveCustomConfig(polObj);
        const unifiedPool = customCfg.includeCasualAndSickInFreePool;

        if (empObj && isFreePoolLeaveType(leaveType, unifiedPool)) {
          const wDays = parseWorkingDays(polObj.workingDays);
          const hSet = buildDeclaredHolidaySet(hols);
          const yearAtt = empAtt.filter((a) => a.date.startsWith(yearPrefix));
          const prevAtt = empAtt.filter((a) =>
            a.date.startsWith(prevYearPrefix)
          );
          const prevLeaves = empLeaves.filter((l) =>
            l.startDate.startsWith(prevYearPrefix)
          );
          const usageByMonth = collectMonthlyFreeLeaveUsage({
            year: yearNum,
            leaves: empLeaves,
            directAttendances: yearAtt,
            workingDays: wDays,
            holidaySet: hSet,
            excludeAttendanceDate: date,
            includeCasualAndSick: unifiedPool,
          });
          const workdaysByMonth = collectMonthlyPresentWorkdays(
            yearNum,
            yearAtt.filter((a) => a.date !== date)
          );
          const prevCarry = computePrevYearClosingCarry({
            prevYear: yearNum - 1,
            employeeJoinDate: empObj.joinDate,
            employeeYearlyQuota: empObj.freeLeaveQuota,
            employeeCustomJson: empObj.freeLeaveCustomJson,
            policy: polObj,
            prevYearLeaves: prevLeaves,
            prevYearAttendances: prevAtt,
            workingDays: wDays,
            holidaySet: hSet,
          });
          const reqDays = status === "HALF_DAY" ? 0.5 : 1;
          const mNum = Number(date.slice(5, 7)) || 1;
          const check = evaluateFreeLeaveConditions({
            requestedDays: reqDays,
            isHalfDay: status === "HALF_DAY",
            startDate: date,
            employeeJoinDate: empObj.joinDate,
            employeeYearlyQuota: empObj.freeLeaveQuota,
            employeeMonthlyCap: empObj.freeLeavePerMonthCap,
            employeeCustomJson: empObj.freeLeaveCustomJson,
            usedFreeThisYear: Object.values(usageByMonth).reduce(
              (s, v) => s + (v || 0),
              0
            ),
            usedFreeThisMonth: usageByMonth[mNum] || 0,
            yearFreeUsageByMonth: usageByMonth,
            prevYearClosingCarry: prevCarry,
            yearPresentWorkdaysByMonth: workdaysByMonth,
            policy: polObj,
          });

          if (check.blocked) {
            return NextResponse.json(
              {
                error: `Free Leave condition not met for ${empObj.name}: ${check.violations.join(
                  " • "
                )}`,
              },
              { status: 400 }
            );
          }

          if (check.allowedFreeDays < reqDays) {
            deductSalary = true;
            if (check.allowedFreeDays <= 0) {
              leaveType = "UNPAID";
            }
            const tag = `[Policy Auto-Convert: ${check.allowedFreeDays}d Free + ${check.excessUnpaidDays}d Unpaid LOP]`;
            notes = notes ? `${notes} ${tag}` : tag;
          }
        }
      }

      const upserted = await prisma.attendanceRecord.upsert({
        where: {
          employeeId_date: { employeeId, date },
        },
        update: {
          status,
          checkIn,
          checkOut,
          hoursWorked,
          overtimeHours,
          isValidated,
          leaveType,
          deductSalary,
          notes,
          markedBy: ctx.userName || "Admin",
        },
        create: {
          employeeId,
          date,
          status,
          checkIn,
          checkOut,
          hoursWorked,
          overtimeHours,
          isValidated,
          leaveType,
          deductSalary,
          notes,
          markedBy: ctx.userName || "Admin",
        },
      });
      saved.push(upserted);
    }

    return NextResponse.json({ records: saved });
  } catch (err) {
    console.error("Save daily attendance error:", err);
    return NextResponse.json(
      { error: "Failed to save attendance record(s)." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await getAccessContext();
    const dailyAccess = ctx
      ? getSubItemAccess(ctx.moduleAccess, "attendance", "attendances", ctx.role)
      : "NONE";
    const lateAccess = ctx
      ? getSubItemAccess(ctx.moduleAccess, "attendance", "late-early", ctx.role)
      : "NONE";
    if (
      !ctx ||
      (!ctx.isFullAccess &&
        !canWriteAllOnRoute(dailyAccess) &&
        !canWriteAllOnRoute(lateAccess))
    ) {
      return NextResponse.json(
        { error: "You do not have permission to validate attendance records." },
        { status: 403 }
      );
    }
    const body = await req.json();
    const ids: string[] = Array.isArray(body.ids)
      ? body.ids.map(String)
      : body.id
      ? [String(body.id)]
      : [];

    if (ids.length === 0) {
      return NextResponse.json(
        { error: "Provide id or ids to validate." },
        { status: 400 }
      );
    }

    const scope = await resolveScopedEmployeeIds(ctx);
    if (!scope.isAdmin) {
      const targetRecs = await prisma.attendanceRecord.findMany({
        where: { id: { in: ids } },
        select: { employeeId: true },
      });
      if (targetRecs.some((r) => !scope.allowedOrgEmployeeIds.has(r.employeeId))) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const isValidated =
      body.isValidated !== undefined ? Boolean(body.isValidated) : true;

    await prisma.attendanceRecord.updateMany({
      where: { id: { in: ids } },
      data: { isValidated },
    });

    return NextResponse.json({ updatedCount: ids.length });
  } catch (err) {
    console.error("Validate attendance error:", err);
    return NextResponse.json(
      { error: "Failed to validate attendance records." },
      { status: 500 }
    );
  }
}
