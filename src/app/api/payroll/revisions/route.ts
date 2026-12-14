import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext, resolveScopedEmployeeIds } from "@/lib/server-access";
import {
  canSeeAllOnModule,
  canWriteAllOnRoute,
  canWriteOnRoute,
  getSubItemAccess,
} from "@/lib/rbac";
import {
  computeHourlyRate,
  isContractBasedEmployment,
  resolveTdsValues,
} from "@/lib/contract-rules";
import { calculateIndianIncomeTax } from "@/lib/indian-tax";
import { syncEmployeeToContract } from "@/lib/contract-sync";
import {
  buildDeclaredHolidaySet,
  countScheduledWorkingDaysInMonth,
  currentMonthISO,
  parseWorkingDays,
} from "@/lib/utils";
import {
  calculateSalaryRevision,
  normalizeChangeMode,
  normalizeRevisionType,
  parseSalaryRevision,
  type SalaryRevisionRecord,
} from "@/lib/salary-revisions";

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

async function resolvePolicyWorkMetrics(organizationId?: string | null): Promise<{
  workingHoursPerDay: number;
  monthlyWorkingDays: number;
}> {
  const month = currentMonthISO();
  const [y, m] = month.split("-").map(Number);

  const [orgPolicy, defaultPolicy, holidays] = await Promise.all([
    organizationId
      ? prisma.attendancePolicy.findUnique({ where: { id: organizationId } })
      : Promise.resolve(null),
    prisma.attendancePolicy.findUnique({ where: { id: "default" } }),
    prisma.holiday.findMany({ where: { date: { startsWith: `${month}-` } } }),
  ]);

  const policy = orgPolicy || defaultPolicy;
  const workingDays = parseWorkingDays(policy?.workingDays);
  const holidaySet = buildDeclaredHolidaySet(holidays);
  const monthlyWorkingDays = Math.max(
    1,
    countScheduledWorkingDaysInMonth(y, m, workingDays, holidaySet)
  );
  const workingHoursPerDay =
    policy?.weeklyWorkingHours && workingDays.length > 0
      ? round2(policy.weeklyWorkingHours / workingDays.length)
      : 8;

  return {
    workingHoursPerDay: workingHoursPerDay > 0 ? workingHoursPerDay : 8,
    monthlyWorkingDays,
  };
}

function scaleSalaryBreakdown(params: {
  newMonthlySalary: number;
  prevBasic: number;
  prevHra: number;
  prevSpecial: number;
}): { basicSalary: number; hraSalary: number; specialAllowance: number } {
  const target = Math.max(0, round2(params.newMonthlySalary));
  const prevSum =
    Math.max(0, params.prevBasic || 0) +
    Math.max(0, params.prevHra || 0) +
    Math.max(0, params.prevSpecial || 0);

  if (prevSum > 0) {
    const basicSalary = round2((Math.max(0, params.prevBasic) / prevSum) * target);
    const hraSalary = round2((Math.max(0, params.prevHra) / prevSum) * target);
    const specialAllowance = Math.max(
      0,
      round2(target - basicSalary - hraSalary)
    );
    return { basicSalary, hraSalary, specialAllowance };
  }

  const basicSalary = round2(target * 0.5);
  const hraSalary = round2(target * 0.3);
  const specialAllowance = Math.max(
    0,
    round2(target - basicSalary - hraSalary)
  );
  return { basicSalary, hraSalary, specialAllowance };
}

function computeRevisedTds(params: {
  previousMonthlySalary: number;
  newMonthlySalary: number;
  tdsMode: string | null | undefined;
  tdsPercent: number;
  tdsDeduction: number;
  isContractBased: boolean;
}): {
  tdsMode: "AMOUNT" | "PERCENT";
  tdsPercent: number;
  tdsDeduction: number;
} {
  const modeUpper = String(params.tdsMode || "AMOUNT").toUpperCase();
  if (modeUpper === "PERCENT") {
    return resolveTdsValues({
      monthlyCtc: params.newMonthlySalary,
      tdsMode: "PERCENT",
      tdsPercent: params.tdsPercent,
      fallbackMode: params.tdsMode || "PERCENT",
      fallbackPercent: params.tdsPercent,
      fallbackDeduction: params.tdsDeduction,
    });
  }

  if (!params.isContractBased) {
    const prevSlabTds = calculateIndianIncomeTax({
      annualGross: params.previousMonthlySalary * 12,
      regime: "NEW",
      isSalaried: true,
    }).monthlyTds;
    const nextSlabTds = calculateIndianIncomeTax({
      annualGross: params.newMonthlySalary * 12,
      regime: "NEW",
      isSalaried: true,
    }).monthlyTds;

    if (nextSlabTds > 0 || prevSlabTds > 0) {
      return resolveTdsValues({
        monthlyCtc: params.newMonthlySalary,
        tdsMode: "AMOUNT",
        tdsDeduction: nextSlabTds,
        fallbackMode: "AMOUNT",
        fallbackPercent: params.tdsPercent,
        fallbackDeduction: nextSlabTds,
      });
    }
  }

  return resolveTdsValues({
    monthlyCtc: params.newMonthlySalary,
    tdsMode: "AMOUNT",
    tdsDeduction: params.tdsDeduction,
    fallbackMode: params.tdsMode || "AMOUNT",
    fallbackPercent: params.tdsPercent,
    fallbackDeduction: params.tdsDeduction,
  });
}

function sortRevisionsNewestFirst(
  revisions: SalaryRevisionRecord[]
): SalaryRevisionRecord[] {
  return revisions.sort((a, b) => {
    const dateCmp = b.effectiveDate.localeCompare(a.effectiveDate);
    if (dateCmp !== 0) return dateCmp;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const subAccess = getSubItemAccess(
    ctx.moduleAccess,
    "payroll",
    "revisions",
    ctx.role
  );
  if (!ctx.isFullAccess && subAccess === "NONE") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const orgIdParam =
    req.nextUrl.searchParams.get("orgId") ||
    req.nextUrl.searchParams.get("organizationId");
  const employeeIdParam = req.nextUrl.searchParams.get("employeeId");

  const scoped = await resolveScopedEmployeeIds(ctx, orgIdParam);
  if (scoped.forbiddenOrg) {
    return NextResponse.json({ error: "Forbidden organization" }, { status: 403 });
  }

  const canSeeAll =
    ctx.isFullAccess ||
    canSeeAllOnModule(ctx.moduleAccess, "payroll", "revisions", ctx.role);
  const canWrite = ctx.isFullAccess || canWriteOnRoute(subAccess);

  if (!canSeeAll) {
    if (!ctx.selfEmployeeId) {
      return NextResponse.json({
        revisions: [],
        employees: [],
        canWrite: false,
      });
    }

    const ownRecords = await prisma.hrRecord.findMany({
      where: {
        module: "PAYROLL",
        category: "SALARY_REVISION",
        employeeId: ctx.selfEmployeeId,
      },
      include: {
        employee: {
          select: {
            id: true,
            empCode: true,
            name: true,
            department: true,
            designation: true,
          },
        },
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    });

    const revisions = sortRevisionsNewestFirst(
      ownRecords.map((rec) => parseSalaryRevision(rec))
    );

    return NextResponse.json({
      revisions,
      employees: [],
      canWrite: false,
    });
  }

  const allowedIds = Array.from(scoped.allowedOrgEmployeeIds);

  const [rawRecords, activeEmployees] = await Promise.all([
    prisma.hrRecord.findMany({
      where: {
        module: "PAYROLL",
        category: "SALARY_REVISION",
        ...(employeeIdParam ? { employeeId: employeeIdParam } : {}),
      },
      include: {
        employee: {
          select: {
            id: true,
            empCode: true,
            name: true,
            department: true,
            designation: true,
          },
        },
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    }),
    allowedIds.length > 0
      ? prisma.employee.findMany({
          where: {
            isActive: true,
            id: { in: allowedIds },
          },
          select: {
            id: true,
            empCode: true,
            name: true,
            department: true,
            designation: true,
            monthlySalary: true,
            salaryPerHour: true,
          },
          orderBy: { empCode: "asc" },
        })
      : Promise.resolve([]),
  ]);

  const scopedRecords = rawRecords.filter(
    (rec) => !rec.employeeId || scoped.allowedOrgEmployeeIds.has(rec.employeeId)
  );

  const revisions = sortRevisionsNewestFirst(
    scopedRecords.map((rec) => parseSalaryRevision(rec))
  );

  const employees = activeEmployees.map((emp) => ({
    id: emp.id,
    empCode: emp.empCode,
    name: emp.name,
    department: emp.department,
    designation: emp.designation,
    monthlySalary: emp.monthlySalary,
    hourlyRate: emp.salaryPerHour,
  }));

  return NextResponse.json({
    revisions,
    employees,
    canWrite,
  });
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const payrollAccess = getSubItemAccess(
    ctx.moduleAccess,
    "payroll",
    "revisions",
    ctx.role
  );
  if (!ctx.isFullAccess && !canWriteOnRoute(payrollAccess)) {
    return NextResponse.json(
      { error: "Forbidden — Insufficient permission to revise salaries" },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const employeeId = String(body.employeeId || "").trim();
  const revisionType = normalizeRevisionType(body.revisionType);
  const changeMode = normalizeChangeMode(body.changeMode);
  const changeValue = Number(body.changeValue);
  const effectiveDate = String(body.effectiveDate || "").trim();
  const reason = String(body.reason || "").trim();
  const notes = String(body.notes || "").trim();
  const cleanNewDesignation = body.newDesignation
    ? String(body.newDesignation).trim()
    : "";
  const cleanNewDepartment = body.newDepartment
    ? String(body.newDepartment).trim()
    : "";

  if (!employeeId) {
    return NextResponse.json(
      { error: "employeeId is required" },
      { status: 400 }
    );
  }
  if (!Number.isFinite(changeValue)) {
    return NextResponse.json(
      { error: "changeValue must be a valid number" },
      { status: 400 }
    );
  }
  if (!effectiveDate) {
    return NextResponse.json(
      { error: "effectiveDate is required" },
      { status: 400 }
    );
  }
  if (!reason) {
    return NextResponse.json({ error: "reason is required" }, { status: 400 });
  }

  const orgIdParam =
    (typeof body.orgId === "string" && body.orgId) ||
    (typeof body.organizationId === "string" && body.organizationId) ||
    req.nextUrl.searchParams.get("orgId") ||
    req.nextUrl.searchParams.get("organizationId");

  const scoped = await resolveScopedEmployeeIds(ctx, orgIdParam);
  if (scoped.forbiddenOrg) {
    return NextResponse.json(
      { error: "Forbidden organization" },
      { status: 403 }
    );
  }
  if (!scoped.allowedOrgEmployeeIds.has(employeeId)) {
    return NextResponse.json(
      { error: "Employee is outside your allowed organization scope" },
      { status: 403 }
    );
  }

  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    include: {
      user: { select: { role: true } },
    },
  });
  if (!employee) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  const previousMonthlySalary = round2(employee.monthlySalary);
  const previousDesignation = employee.designation;
  const previousDepartment = employee.department;

  const calc = calculateSalaryRevision({
    currentMonthlySalary: previousMonthlySalary,
    revisionType,
    changeMode,
    changeValue,
  });

  const { workingHoursPerDay, monthlyWorkingDays } =
    await resolvePolicyWorkMetrics(employee.organizationId);
  const standardHours =
    employee.standardHours > 0 ? employee.standardHours : workingHoursPerDay;
  const newHourlyRate = computeHourlyRate(
    calc.newMonthlySalary,
    standardHours,
    monthlyWorkingDays
  );

  const nextBreakdown = scaleSalaryBreakdown({
    newMonthlySalary: calc.newMonthlySalary,
    prevBasic: employee.basicSalary,
    prevHra: employee.hraSalary,
    prevSpecial: employee.specialAllowance,
  });

  let isContractRole = false;
  if (employee.user?.role) {
    const rp = await prisma.rolePermission.findUnique({
      where: { roleName: employee.user.role },
      select: { isContractBased: true },
    });
    isContractRole = Boolean(rp?.isContractBased);
  }
  const onContract = isContractBasedEmployment({
    employeeType: employee.employeeType,
    jobRole: employee.jobRole,
    roleName: employee.user?.role,
    isContractRole,
  });

  const resolvedTds = computeRevisedTds({
    previousMonthlySalary,
    newMonthlySalary: calc.newMonthlySalary,
    tdsMode: employee.tdsMode,
    tdsPercent: employee.tdsPercent,
    tdsDeduction: employee.tdsDeduction,
    isContractBased: onContract,
  });

  const nextPfDeduction =
    !onContract && employee.pfDeduction > 0
      ? Math.min(1800, Math.round(nextBreakdown.basicSalary * 0.12))
      : employee.pfDeduction;

  const nextDesignation = cleanNewDesignation || previousDesignation;
  const nextDepartment = cleanNewDepartment || previousDepartment;

  const updatedEmployee = await prisma.employee.update({
    where: { id: employeeId },
    data: {
      monthlySalary: calc.newMonthlySalary,
      salaryPerHour: newHourlyRate,
      basicSalary: nextBreakdown.basicSalary,
      hraSalary: nextBreakdown.hraSalary,
      specialAllowance: nextBreakdown.specialAllowance,
      pfDeduction: nextPfDeduction,
      tdsDeduction: resolvedTds.tdsDeduction,
      tdsPercent: resolvedTds.tdsPercent,
      ...(cleanNewDesignation ? { designation: cleanNewDesignation } : {}),
      ...(cleanNewDepartment ? { department: cleanNewDepartment } : {}),
    },
  });

  await syncEmployeeToContract(updatedEmployee, isContractRole);

  const typeLabel =
    revisionType === "INCREMENT"
      ? "Salary Increment"
      : revisionType === "DECREMENT"
      ? "Salary Decrement"
      : "Salary Adjustment";
  const sign = calc.deltaAmount >= 0 ? "+" : "";
  const subtitle = `₹${previousMonthlySalary.toLocaleString(
    "en-IN"
  )} → ₹${calc.newMonthlySalary.toLocaleString(
    "en-IN"
  )} (${sign}₹${calc.deltaAmount.toLocaleString("en-IN")} / ${sign}${
    calc.deltaPercent
  }%)`;

  const metaObj = {
    employeeId: employee.id,
    employeeName: employee.name,
    empCode: employee.empCode,
    department: nextDepartment,
    designation: nextDesignation,
    revisionType,
    changeMode,
    changeValue: round2(changeValue),
    previousMonthlySalary,
    newMonthlySalary: calc.newMonthlySalary,
    deltaAmount: calc.deltaAmount,
    deltaPercent: calc.deltaPercent,
    previousAnnualCtc: calc.previousAnnualCtc,
    newAnnualCtc: calc.newAnnualCtc,
    previousDesignation,
    newDesignation: nextDesignation,
    previousDepartment,
    newDepartment: nextDepartment,
    effectiveDate,
    reason,
    notes,
    appliedBy: ctx.userName,
    appliedByRole: ctx.role,
    // Internal fields for exact revert fidelity
    previousBasicSalary: employee.basicSalary,
    previousHraSalary: employee.hraSalary,
    previousSpecialAllowance: employee.specialAllowance,
    previousSalaryPerHour: employee.salaryPerHour,
    previousPfDeduction: employee.pfDeduction,
    previousTdsDeduction: employee.tdsDeduction,
    previousTdsPercent: employee.tdsPercent,
    previousTdsMode: employee.tdsMode,
  };

  const created = await prisma.hrRecord.create({
    data: {
      module: "PAYROLL",
      category: "SALARY_REVISION",
      title: `${typeLabel} — ${employee.name}`,
      subtitle,
      status: "APPLIED",
      employeeId: employee.id,
      amount: calc.newMonthlySalary,
      date: effectiveDate,
      metaJson: JSON.stringify(metaObj),
    },
    include: {
      employee: {
        select: {
          id: true,
          empCode: true,
          name: true,
          department: true,
          designation: true,
        },
      },
    },
  });

  return NextResponse.json(
    {
      revision: parseSalaryRevision(created),
      employee: {
        id: updatedEmployee.id,
        empCode: updatedEmployee.empCode,
        name: updatedEmployee.name,
        department: updatedEmployee.department,
        designation: updatedEmployee.designation,
        monthlySalary: updatedEmployee.monthlySalary,
        hourlyRate: updatedEmployee.salaryPerHour,
      },
    },
    { status: 201 }
  );
}

export async function DELETE(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const payrollAccess = getSubItemAccess(
    ctx.moduleAccess,
    "payroll",
    "revisions",
    ctx.role
  );
  if (!ctx.isFullAccess && !canWriteAllOnRoute(payrollAccess)) {
    return NextResponse.json(
      { error: "Forbidden — Insufficient permission to delete/revert revisions" },
      { status: 403 }
    );
  }

  const id = String(req.nextUrl.searchParams.get("id") || "").trim();
  const revert = req.nextUrl.searchParams.get("revert") === "true";

  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  const record = await prisma.hrRecord.findUnique({ where: { id } });
  if (
    !record ||
    record.module !== "PAYROLL" ||
    record.category !== "SALARY_REVISION"
  ) {
    return NextResponse.json(
      { error: "Salary revision record not found" },
      { status: 404 }
    );
  }

  const orgIdParam =
    req.nextUrl.searchParams.get("orgId") ||
    req.nextUrl.searchParams.get("organizationId");
  const scoped = await resolveScopedEmployeeIds(ctx, orgIdParam);
  if (scoped.forbiddenOrg) {
    return NextResponse.json(
      { error: "Forbidden organization" },
      { status: 403 }
    );
  }
  if (
    record.employeeId &&
    !scoped.allowedOrgEmployeeIds.has(record.employeeId)
  ) {
    return NextResponse.json(
      { error: "Revision is outside your allowed organization scope" },
      { status: 403 }
    );
  }

  let reverted = false;
  if (revert && record.employeeId) {
    const employee = await prisma.employee.findUnique({
      where: { id: record.employeeId },
      include: { user: { select: { role: true } } },
    });

    if (employee) {
      let meta: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(record.metaJson || "{}");
        if (parsed && typeof parsed === "object") {
          meta = parsed as Record<string, unknown>;
        }
      } catch {
        meta = {};
      }

      const prevMonthly = Math.max(
        0,
        round2(Number(meta.previousMonthlySalary ?? employee.monthlySalary))
      );
      const prevDesignation =
        typeof meta.previousDesignation === "string" &&
        meta.previousDesignation.trim()
          ? meta.previousDesignation.trim()
          : employee.designation;
      const prevDepartment =
        typeof meta.previousDepartment === "string" &&
        meta.previousDepartment.trim()
          ? meta.previousDepartment.trim()
          : employee.department;

      const { workingHoursPerDay, monthlyWorkingDays } =
        await resolvePolicyWorkMetrics(employee.organizationId);
      const standardHours =
        employee.standardHours > 0 ? employee.standardHours : workingHoursPerDay;
      const restoredHourlyRate = computeHourlyRate(
        prevMonthly,
        standardHours,
        monthlyWorkingDays
      );

      const hasExactPrevBreakdown =
        meta.previousBasicSalary !== undefined &&
        meta.previousHraSalary !== undefined &&
        meta.previousSpecialAllowance !== undefined;

      const restoredBreakdown = hasExactPrevBreakdown
        ? {
            basicSalary: Math.max(0, round2(Number(meta.previousBasicSalary))),
            hraSalary: Math.max(0, round2(Number(meta.previousHraSalary))),
            specialAllowance: Math.max(
              0,
              round2(Number(meta.previousSpecialAllowance))
            ),
          }
        : scaleSalaryBreakdown({
            newMonthlySalary: prevMonthly,
            prevBasic: employee.basicSalary,
            prevHra: employee.hraSalary,
            prevSpecial: employee.specialAllowance,
          });

      let isContractRole = false;
      if (employee.user?.role) {
        const rp = await prisma.rolePermission.findUnique({
          where: { roleName: employee.user.role },
          select: { isContractBased: true },
        });
        isContractRole = Boolean(rp?.isContractBased);
      }
      const onContract = isContractBasedEmployment({
        employeeType: employee.employeeType,
        jobRole: employee.jobRole,
        roleName: employee.user?.role,
        isContractRole,
      });

      const hasExactPrevTds =
        meta.previousTdsDeduction !== undefined &&
        Number.isFinite(Number(meta.previousTdsDeduction));
      const resolvedTds = hasExactPrevTds
        ? resolveTdsValues({
            monthlyCtc: prevMonthly,
            tdsMode:
              typeof meta.previousTdsMode === "string"
                ? meta.previousTdsMode
                : employee.tdsMode,
            tdsPercent:
              meta.previousTdsPercent !== undefined &&
              Number.isFinite(Number(meta.previousTdsPercent))
                ? Number(meta.previousTdsPercent)
                : employee.tdsPercent,
            tdsDeduction: Number(meta.previousTdsDeduction),
            fallbackMode: employee.tdsMode,
            fallbackPercent: employee.tdsPercent,
            fallbackDeduction: Number(meta.previousTdsDeduction),
          })
        : computeRevisedTds({
            previousMonthlySalary: employee.monthlySalary,
            newMonthlySalary: prevMonthly,
            tdsMode: employee.tdsMode,
            tdsPercent: employee.tdsPercent,
            tdsDeduction: employee.tdsDeduction,
            isContractBased: onContract,
          });

      const restoredPfDeduction =
        meta.previousPfDeduction !== undefined &&
        Number.isFinite(Number(meta.previousPfDeduction))
          ? Math.max(0, round2(Number(meta.previousPfDeduction)))
          : !onContract && employee.pfDeduction > 0
          ? Math.min(1800, Math.round(restoredBreakdown.basicSalary * 0.12))
          : employee.pfDeduction;

      const restoredEmployee = await prisma.employee.update({
        where: { id: employee.id },
        data: {
          monthlySalary: prevMonthly,
          salaryPerHour: restoredHourlyRate,
          basicSalary: restoredBreakdown.basicSalary,
          hraSalary: restoredBreakdown.hraSalary,
          specialAllowance: restoredBreakdown.specialAllowance,
          pfDeduction: restoredPfDeduction,
          tdsDeduction: resolvedTds.tdsDeduction,
          tdsPercent: resolvedTds.tdsPercent,
          designation: prevDesignation,
          department: prevDepartment,
        },
      });

      await syncEmployeeToContract(restoredEmployee, isContractRole);
      reverted = true;
    }
  }

  await prisma.hrRecord.delete({ where: { id } });

  return NextResponse.json({
    deleted: true,
    reverted,
    id,
  });
}
