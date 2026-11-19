import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  calculateMonthlyWorkingDaysBreakdown,
  currentMonthISO,
  parseWorkingDays,
} from "@/lib/utils";
import { parseFreeLeaveCustomConfig } from "@/lib/free-leave-policy";
import { getSessionUser } from "@/lib/auth";
import {
  doesEmployeeBelongToOrg,
  getActiveOrganizationContext,
} from "@/lib/organization-store";
import {
  createChangeApprovalRequest,
  getAccessContext,
} from "@/lib/server-access";
import {
  ensureAutoYearlyHolidays,
  invalidateHolidayRolloverCache,
} from "@/lib/holiday-rollover";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  await ensureAutoYearlyHolidays();
  const year = req.nextUrl.searchParams.get("year");
  const month = req.nextUrl.searchParams.get("month") || currentMonthISO();
  const organizationId = req.nextUrl.searchParams.get("organizationId");
  const [mYear, mNum] = month.split("-").map(Number);

  const session = await getSessionUser();
  const orgCtx = await getActiveOrganizationContext({
    explicitOrgId: organizationId,
    userId: session?.id,
  });
  if (session && organizationId) {
    if (!orgCtx.explicitOrgExists) {
      return NextResponse.json(
        { error: "Organization not found." },
        { status: 404 }
      );
    }
    if (!orgCtx.explicitOrgAllowed) {
      return NextResponse.json(
        { error: "You do not have access to this organization." },
        { status: 403 }
      );
    }
  }
  const policy = orgCtx.activePolicy;

  const holidays = await prisma.holiday.findMany({
    where: year ? { date: { startsWith: `${year}-` } } : undefined,
    orderBy: { date: "asc" },
  });

  const workingDaysArray = parseWorkingDays(policy.workingDays);
  const weeklyWorkingHours =
    policy.weeklyWorkingHours && policy.weeklyWorkingHours > 0
      ? policy.weeklyWorkingHours
      : workingDaysArray.length * 8;
  const dailyWorkingHours =
    Math.round(
      (weeklyWorkingHours / Math.max(1, workingDaysArray.length)) * 100
    ) / 100;

  // Ensure we also include target month holidays if `year` differed from `month`'s year
  const monthHolidays =
    year && !month.startsWith(`${year}-`)
      ? await prisma.holiday.findMany({
          where: { date: { startsWith: `${month}-` } },
        })
      : holidays;

  const workingDaysBreakdown = calculateMonthlyWorkingDaysBreakdown({
    year: mYear,
    monthNum: mNum,
    workingDays: workingDaysArray,
    holidays: monthHolidays,
    weeklyWorkingHours,
  });

  return NextResponse.json({
    policy: {
      ...policy,
      organizationId: policy.id,
      weeklyWorkingHours,
      dailyWorkingHours,
      workingDaysArray,
      freeLeaveCustomConfig: parseFreeLeaveCustomConfig(policy),
    },
    organizations: orgCtx.organizations,
    holidays,
    workingDaysBreakdown,
  });
}

export async function PUT(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await req.json();
    const explicitOrgId = body.organizationId ? String(body.organizationId) : null;
    const orgCtx = await getActiveOrganizationContext({
      explicitOrgId,
      userId: ctx.userId,
    });
    if (explicitOrgId) {
      if (!orgCtx.explicitOrgExists) {
        return NextResponse.json(
          { error: "Organization not found." },
          { status: 404 }
        );
      }
      if (!orgCtx.explicitOrgAllowed) {
        return NextResponse.json(
          { error: "You can only update policies for organizations assigned to you." },
          { status: 403 }
        );
      }
    }
    const existing = orgCtx.activePolicy;

    if (!ctx.isFullAccess) {
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "CONFIGURATION",
        actionType: "UPDATE_SETTINGS",
        targetId: existing.id,
        title: "Update workspace / policy configuration",
        proposedData: body,
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message:
            "Configuration update submitted for Admin/Manager approval.",
        },
        { status: 202 }
      );
    }

    let workingDaysStr = existing.workingDays;
    if (Array.isArray(body.workingDays)) {
      const valid = body.workingDays
        .map(Number)
        .filter((n: number) => !Number.isNaN(n) && n >= 0 && n <= 6)
        .sort();
      if (valid.length === 0) {
        return NextResponse.json(
          { error: "Select at least one working day per week." },
          { status: 400 }
        );
      }
      workingDaysStr = Array.from(new Set(valid)).join(",");
    } else if (typeof body.workingDays === "string") {
      workingDaysStr = parseWorkingDays(body.workingDays).join(",");
    }

    const workingDaysArr = parseWorkingDays(workingDaysStr);
    const weeklyWorkingHours =
      body.weeklyWorkingHours !== undefined &&
      body.weeklyWorkingHours !== null &&
      body.weeklyWorkingHours !== ""
        ? Math.max(1, Math.round(Number(body.weeklyWorkingHours) * 100) / 100)
        : existing.weeklyWorkingHours && existing.weeklyWorkingHours > 0
        ? existing.weeklyWorkingHours
        : workingDaysArr.length * 8;
    const dailyWorkingHours =
      Math.round(
        (weeklyWorkingHours / Math.max(1, workingDaysArr.length)) * 100
      ) / 100;

    const allowedDivisors = ["CALENDAR_30", "MONTH_DAYS", "WORKING_DAYS"];
    const salaryDivisorMode = allowedDivisors.includes(body.salaryDivisorMode)
      ? body.salaryDivisorMode
      : existing.salaryDivisorMode;

    const defaultYearlyFreeLeave =
      body.defaultYearlyFreeLeave !== undefined
        ? Math.max(0, Number(body.defaultYearlyFreeLeave))
        : existing.defaultYearlyFreeLeave;

    const existingFreeCfg = parseFreeLeaveCustomConfig(existing);
    const incomingFreeCfg =
      body.freeLeaveCustomConfig && typeof body.freeLeaveCustomConfig === "object"
        ? (body.freeLeaveCustomConfig as Record<string, unknown>)
        : {};
    const nextAccrualMode =
      body.freeLeaveAccrualMode !== undefined
        ? String(body.freeLeaveAccrualMode)
        : incomingFreeCfg.accrualMode !== undefined
        ? String(incomingFreeCfg.accrualMode)
        : existing.freeLeaveAccrualMode;
    const nextProbationDays =
      body.probationDays !== undefined
        ? Math.max(0, Math.round(Number(body.probationDays)))
        : incomingFreeCfg.probationDays !== undefined
        ? Math.max(0, Math.round(Number(incomingFreeCfg.probationDays)))
        : existing.probationDays;

    const mergedFreeCfg = parseFreeLeaveCustomConfig({
      defaultYearlyFreeLeave,
      freeLeaveAccrualMode: nextAccrualMode,
      probationDays: nextProbationDays,
      freeLeaveConfigJson: JSON.stringify({
        ...existingFreeCfg,
        ...incomingFreeCfg,
        accrualMode: nextAccrualMode,
        probationDays: nextProbationDays,
      }),
    });

    const updated = await prisma.attendancePolicy.update({
      where: { id: existing.id },
      data: {
        brandName:
          body.brandName !== undefined
            ? String(body.brandName).trim() || existing.brandName
            : existing.brandName,
        companyName:
          body.companyName !== undefined
            ? String(body.companyName).trim() || existing.companyName
            : existing.companyName,
        companyAddress:
          body.companyAddress !== undefined
            ? String(body.companyAddress).trim()
            : existing.companyAddress,
        companyLogo:
          body.companyLogo !== undefined
            ? body.companyLogo
              ? String(body.companyLogo)
              : null
            : existing.companyLogo,
        companyEmail:
          body.companyEmail !== undefined
            ? String(body.companyEmail).trim()
            : existing.companyEmail,
        companyPhone:
          body.companyPhone !== undefined
            ? String(body.companyPhone).trim()
            : existing.companyPhone,
        companyWebsite:
          body.companyWebsite !== undefined
            ? String(body.companyWebsite).trim()
            : existing.companyWebsite,
        companyTaxId:
          body.companyTaxId !== undefined
            ? String(body.companyTaxId).trim()
            : existing.companyTaxId,
        payslipConfigJson:
          body.payslipConfig !== undefined
            ? JSON.stringify(body.payslipConfig)
            : existing.payslipConfigJson,
        workingDays: workingDaysStr,
        weeklyWorkingHours,
        salaryDivisorMode,
        defaultYearlyFreeLeave,
        maxFreeLeavePerMonth:
          body.maxFreeLeavePerMonth !== undefined
            ? Math.max(0, Number(body.maxFreeLeavePerMonth))
            : existing.maxFreeLeavePerMonth,
        maxConsecutiveFreeLeave:
          body.maxConsecutiveFreeLeave !== undefined
            ? Math.max(0, Number(body.maxConsecutiveFreeLeave))
            : existing.maxConsecutiveFreeLeave,
        freeLeaveAccrualMode: mergedFreeCfg.accrualMode,
        freeLeaveConfigJson: JSON.stringify(mergedFreeCfg),
        probationDays: nextProbationDays,
        allowHalfDayFreeLeave:
          body.allowHalfDayFreeLeave !== undefined
            ? Boolean(body.allowHalfDayFreeLeave)
            : existing.allowHalfDayFreeLeave,
        excessFreeLeaveAction:
          body.excessFreeLeaveAction !== undefined
            ? String(body.excessFreeLeaveAction)
            : existing.excessFreeLeaveAction,
        leaveDeductMode:
          body.leaveDeductMode === "SANDWICH"
            ? "SANDWICH"
            : body.leaveDeductMode === "JUST_TAKEN"
            ? "JUST_TAKEN"
            : existing.leaveDeductMode,
        sandwichScope:
          body.sandwichScope !== undefined
            ? String(body.sandwichScope)
            : existing.sandwichScope,
        sandwichBridgeSeparate:
          body.sandwichBridgeSeparate !== undefined
            ? Boolean(body.sandwichBridgeSeparate)
            : existing.sandwichBridgeSeparate,
        autoSyncYearlyHolidays:
          body.autoSyncYearlyHolidays !== undefined
            ? Boolean(body.autoSyncYearlyHolidays)
            : existing.autoSyncYearlyHolidays,
      },
    });
    if (body.autoSyncYearlyHolidays === true) {
      invalidateHolidayRolloverCache();
    }

    if (body.applyYearlyFreeLeaveToAll || body.applyWeeklyHoursToEmployees) {
      const allEmpsForScope = await prisma.employee.findMany({
        select: { id: true, organizationId: true, company: true },
      });
      const targetEmpIds = allEmpsForScope
        .filter((e) =>
          doesEmployeeBelongToOrg(e, {
            id: existing.id,
            isDefault: existing.isDefault,
            brandName: existing.brandName,
            companyName: existing.companyName,
          })
        )
        .map((e) => e.id);
      if (targetEmpIds.length > 0) {
        if (body.applyYearlyFreeLeaveToAll) {
          await prisma.employee.updateMany({
            where: { id: { in: targetEmpIds } },
            data: { freeLeaveQuota: defaultYearlyFreeLeave },
          });
        }
        if (body.applyWeeklyHoursToEmployees) {
          await prisma.employee.updateMany({
            where: { id: { in: targetEmpIds } },
            data: { standardHours: dailyWorkingHours },
          });
        }
      }
    }

    const curMonth = currentMonthISO();
    const [cy, cm] = curMonth.split("-").map(Number);
    const curMonthHolidays = await prisma.holiday.findMany({
      where: { date: { startsWith: `${curMonth}-` } },
    });
    const workingDaysBreakdown = calculateMonthlyWorkingDaysBreakdown({
      year: cy,
      monthNum: cm,
      workingDays: workingDaysArr,
      holidays: curMonthHolidays,
      weeklyWorkingHours,
    });

    return NextResponse.json({
      policy: {
        ...updated,
        weeklyWorkingHours,
        dailyWorkingHours,
        workingDaysArray: workingDaysArr,
        freeLeaveCustomConfig: parseFreeLeaveCustomConfig(updated),
      },
      workingDaysBreakdown,
    });
  } catch (err) {
    console.error("Update attendance policy error:", err);
    return NextResponse.json(
      { error: "Failed to update policy settings." },
      { status: 500 }
    );
  }
}
