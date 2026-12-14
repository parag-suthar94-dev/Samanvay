import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  buildDeclaredHolidaySet,
  calculateMonthlyWorkingDaysBreakdown,
  currentMonthISO,
  parseWorkingDays,
  todayISO,
} from "@/lib/utils";
import { calculateMonthlyEmployeePayroll } from "@/lib/payroll";
import { isContractBasedEmployment, resolveEffectiveCompensation } from "@/lib/contract-rules";
import {
  canSeeAllOnModule,
  canWriteAllOnRoute,
  canWriteOnRoute,
  getSubItemAccess,
  isSystemAdminRole,
  resolveCurrentRouteAccess,
} from "@/lib/rbac";
import { getScopedRentPayrollForMonth } from "@/lib/rent-payroll";
import { parsePayslipConfig } from "@/lib/payslip-config";
import {
  appendWorkflowHistory,
  type RebalanceInstallmentInput,
} from "@/lib/loan-engine";
import { persistRebalancedLoanTx } from "@/lib/loan-workflow";
import { issueLoanLetterToVault } from "@/lib/loan-letterhead";
import {
  doesEmployeeBelongToOrg,
  getActiveOrganizationContext,
} from "@/lib/organization-store";
import {
  createChangeApprovalRequest,
  getAccessContext,
  resolveScopedEmployeeIds,
} from "@/lib/server-access";
import {
  parseSalaryRevision,
  type SalaryRevisionRecord,
} from "@/lib/salary-revisions";

interface PayrollMonthRevision {
  id: string;
  revisionType: "INCREMENT" | "DECREMENT" | "ADJUSTMENT";
  effectiveDate: string; // YYYY-MM-DD
  previousMonthlySalary: number;
  newMonthlySalary: number;
  deltaAmount: number;
  deltaPercent: number;
  reason: string;
  count: number;
}

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  const context = (req.nextUrl.searchParams.get("context") || "").toLowerCase();
  const canSeeAll = ctx
    ? ctx.isFullAccess ||
      (context === "salary-slip"
        ? canSeeAllOnModule(ctx.moduleAccess, "salary-slip", "payslips", ctx.role)
        : canSeeAllOnModule(ctx.moduleAccess, "payroll", "dashboard", ctx.role))
    : false;

  const selfEmployeeFilter: { id?: string } =
    ctx && !canSeeAll ? { id: ctx.selfEmployeeId || "__none__" } : !ctx ? { id: "__none__" } : {};

  const month = req.nextUrl.searchParams.get("month") || currentMonthISO();
  const requestedOrgId = req.nextUrl.searchParams.get("organizationId");
  const overrideParam = req.nextUrl.searchParams.get("deductMode");
  const overrideDeductMode =
    overrideParam === "SANDWICH"
      ? "SANDWICH"
      : overrideParam === "JUST_TAKEN"
      ? "JUST_TAKEN"
      : undefined;

  const orgCtx = await getActiveOrganizationContext({
    explicitOrgId:
      requestedOrgId && requestedOrgId !== "ALL" ? requestedOrgId : null,
    userId: ctx?.userId || null,
  });
  if (
    ctx &&
    requestedOrgId &&
    requestedOrgId !== "ALL" &&
    !orgCtx.explicitOrgAllowed
  ) {
    return NextResponse.json(
      { error: "You do not have access to this organization." },
      { status: 403 }
    );
  }
  const policy = orgCtx.activePolicy;

  const [year, monthNum] = month.split("-").map(Number);
  const daysInMonth = new Date(year, monthNum, 0).getDate();
  const monthStart = `${month}-01`;
  const monthEnd = `${month}-${String(daysInMonth).padStart(2, "0")}`;

  const [
    holidays,
    allEmployees,
    savedRecords,
    contractRoles,
    monthRevisionRecords,
  ] = await Promise.all([
    prisma.holiday.findMany({
      where: { date: { startsWith: `${month}-` } },
    }),
    prisma.employee.findMany({
      where: { isActive: true, ...selfEmployeeFilter },
      orderBy: { empCode: "asc" },
      include: {
        user: { select: { role: true } },
        attendances: {
          where: { date: { startsWith: `${month}-` } },
        },
        leaves: {
          where: {
            status: "APPROVED",
            startDate: { lte: monthEnd },
            endDate: { gte: monthStart },
          },
        },
      },
    }),
    prisma.payrollRecord.findMany({
      where: { month },
    }),
    prisma.rolePermission.findMany({
      where: { isContractBased: true },
      select: { roleName: true },
    }),
    prisma.hrRecord.findMany({
      where: {
        module: "PAYROLL",
        category: "SALARY_REVISION",
        date: { startsWith: `${month}-` },
      },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    }),
  ]);
  const revisionsByEmpId = new Map<string, SalaryRevisionRecord[]>();
  for (const rec of monthRevisionRecords) {
    const parsed = parseSalaryRevision(rec);
    if (!parsed.employeeId || !parsed.effectiveDate.startsWith(`${month}-`)) {
      continue;
    }
    const list = revisionsByEmpId.get(parsed.employeeId) || [];
    list.push(parsed);
    revisionsByEmpId.set(parsed.employeeId, list);
  }
  const contractRoleSet = new Set(contractRoles.map((r) => r.roleName.toUpperCase()));
  const isAdminCaller = isSystemAdminRole(ctx?.role);
  const employees =
    requestedOrgId && requestedOrgId !== "ALL" && canSeeAll
      ? allEmployees.filter((emp) =>
          doesEmployeeBelongToOrg(
            emp,
            orgCtx.activeOrganization,
            orgCtx.allOrganizations
          )
        )
      : canSeeAll && !isAdminCaller
      ? allEmployees.filter((emp) =>
          orgCtx.organizations.some((org) =>
            doesEmployeeBelongToOrg(emp, org, orgCtx.allOrganizations)
          )
        )
      : allEmployees;

  const holidaySet = buildDeclaredHolidaySet(holidays);
  const workingDaysBreakdown = calculateMonthlyWorkingDaysBreakdown({
    year,
    monthNum,
    workingDays: parseWorkingDays(policy.workingDays),
    holidays,
    weeklyWorkingHours: policy.weeklyWorkingHours,
  });
  const savedByEmpId = new Map(savedRecords.map((r) => [r.employeeId, r]));

  const activeLoansForMonth =
    employees.length > 0
      ? await prisma.employeeLoan.findMany({
          where: {
            status: "ACTIVE",
            employeeId: { in: employees.map((e) => e.id) },
          },
          select: {
            employeeId: true,
            installments: {
              where: { month, collectionStatus: "PENDING" },
              select: { scheduledEmi: true },
            },
          },
        })
      : [];
  const scheduledLoanEmiByEmpId = new Map<string, number>();
  for (const ln of activeLoansForMonth) {
    const sum = ln.installments.reduce((s, ins) => s + ins.scheduledEmi, 0);
    if (sum > 0) {
      scheduledLoanEmiByEmpId.set(
        ln.employeeId,
        (scheduledLoanEmiByEmpId.get(ln.employeeId) || 0) + sum
      );
    }
  }

  const rows = employees.map((emp) => {
    const saved = savedByEmpId.get(emp.id);
    const isContractRole = Boolean(
      emp.user?.role && contractRoleSet.has(emp.user.role.toUpperCase())
    );
    const onContract = isContractBasedEmployment({
      employeeType: emp.employeeType,
      jobRole: emp.jobRole,
      roleName: emp.user?.role,
      isContractRole,
    });
    const comp = resolveEffectiveCompensation({
      isContractBased: onContract,
      monthlySalary: emp.monthlySalary,
      basicSalary: emp.basicSalary,
      hraSalary: emp.hraSalary,
      specialAllowance: emp.specialAllowance,
      pfDeduction: emp.pfDeduction,
      ptDeduction: emp.ptDeduction,
      tdsMode: emp.tdsMode,
      tdsPercent: emp.tdsPercent,
      tdsDeduction: emp.tdsDeduction,
    });

    const calc = calculateMonthlyEmployeePayroll({
      employee: {
        ...emp,
        roleName: emp.user?.role || null,
        isContractRole,
        monthlySalary: comp.monthlySalary,
        pfDeduction: comp.pfDeduction,
        ptDeduction: comp.ptDeduction,
        tdsDeduction: comp.tdsDeduction,
        tdsMode: comp.tdsMode,
        tdsPercent: comp.tdsPercent,
      },
      month,
      attendances: emp.attendances,
      leavesInMonth: emp.leaves,
      policy,
      holidaySet,
      overrideDeductMode:
        overrideDeductMode ||
        (saved?.deductModeApplied as "JUST_TAKEN" | "SANDWICH" | undefined),
      bonusAmount: saved?.bonusAmount ?? 0,
      otherDeduction:
        saved?.otherDeduction ?? scheduledLoanEmiByEmpId.get(emp.id) ?? 0,
    });

    const { attendances: _a, leaves: _l, user: _u, ...empClean } = emp;

    const empRevs = revisionsByEmpId.get(emp.id);
    let monthRevision: PayrollMonthRevision | null = null;
    if (empRevs && empRevs.length > 0) {
      const first = empRevs[0];
      const last = empRevs[empRevs.length - 1];
      const deltaAmount =
        Math.round((last.newMonthlySalary - first.previousMonthlySalary) * 100) /
        100;
      const deltaPercent =
        first.previousMonthlySalary > 0
          ? Math.round(
              ((last.newMonthlySalary - first.previousMonthlySalary) /
                first.previousMonthlySalary) *
                10000
            ) / 100
          : 0;
      monthRevision = {
        id: last.id,
        revisionType:
          deltaAmount > 0
            ? "INCREMENT"
            : deltaAmount < 0
            ? "DECREMENT"
            : last.revisionType,
        effectiveDate: last.effectiveDate,
        previousMonthlySalary: first.previousMonthlySalary,
        newMonthlySalary: last.newMonthlySalary,
        deltaAmount,
        deltaPercent,
        reason: last.reason,
        count: empRevs.length,
      };
    }

    return {
      employee: {
        ...empClean,
        isContractBased: onContract,
        monthlySalary: comp.monthlySalary,
        pfDeduction: comp.pfDeduction,
        ptDeduction: comp.ptDeduction,
        tdsDeduction: comp.tdsDeduction,
        tdsMode: comp.tdsMode,
        tdsPercent: comp.tdsPercent,
      },
      payroll: {
        id: saved?.id || null,
        month,
        ...calc,
        status: saved?.status || "DRAFT",
        paidDate:
          saved?.paidDate ||
          (saved?.status === "PAID"
            ? saved.updatedAt.toISOString().slice(0, 10)
            : null),
        remarks: saved?.remarks || "",
      },
      monthRevision,
    };
  });

  const isSalarySlipContext = context === "salary-slip";
  if (isSalarySlipContext) {
    const paidRows = rows.filter((r) => r.payroll.status === "PAID");
    const unpaidRows = rows.filter((r) => r.payroll.status !== "PAID");
    return NextResponse.json({
      month,
      workingDaysBreakdown,
      policy: {
        ...policy,
        payslipConfig: parsePayslipConfig(policy.payslipConfigJson),
      },
      organizations: orgCtx.organizations,
      holidays,
      rows: paidRows,
      payrollGateSummary: {
        totalScopedCount: rows.length,
        paidCount: paidRows.length,
        unpaidCount: unpaidRows.length,
        allMarkedPaid: rows.length > 0 && unpaidRows.length === 0,
        unpaidEmployees: unpaidRows.map((r) => ({
          id: r.employee.id,
          empCode: r.employee.empCode,
          name: r.employee.name,
          department: r.employee.department,
          status: r.payroll.status,
        })),
      },
    });
  }

  const canReadRentPayroll = ctx
    ? ctx.isFullAccess ||
      resolveCurrentRouteAccess(
        "/payroll",
        "rent",
        ctx.moduleAccess,
        ctx.role
      ).access !== "NONE"
    : false;

  const rentPayroll = canReadRentPayroll
    ? await getScopedRentPayrollForMonth({
        month,
        activeOrg: {
          id: policy.id,
          isDefault: Boolean(policy.isDefault),
        },
      })
    : null;

  return NextResponse.json({
    month,
    workingDaysBreakdown,
    policy: {
      ...policy,
      payslipConfig: parsePayslipConfig(policy.payslipConfigJson),
    },
    organizations: orgCtx.organizations,
    holidays,
    rows,
    rentPayroll,
  });
}

function normalizeIsoDate(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const s = val.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await req.json();
    const month = String(body.month || currentMonthISO());
    const payAccess = getSubItemAccess(
      ctx.moduleAccess,
      "payroll",
      "dashboard",
      ctx.role
    );
    if (!ctx.isFullAccess && !canWriteOnRoute(payAccess)) {
      return NextResponse.json(
        {
          error:
            "Read-Only and Read & Request roles cannot modify payroll records.",
        },
        { status: 403 }
      );
    }

    const perEmpMap = new Map<
      string,
      {
        paidDate?: string | null;
        bonusAmount?: number;
        otherDeduction?: number;
        status?: string;
        remarks?: string;
      }
    >();
    if (
      body.paidDatesByEmployee &&
      typeof body.paidDatesByEmployee === "object" &&
      !Array.isArray(body.paidDatesByEmployee)
    ) {
      for (const [eid, rawDate] of Object.entries(
        body.paidDatesByEmployee as Record<string, unknown>
      )) {
        const cleanId = String(eid || "").trim();
        if (!cleanId) continue;
        perEmpMap.set(cleanId, {
          paidDate: normalizeIsoDate(rawDate),
        });
      }
    }
    if (Array.isArray(body.payments)) {
      for (const rawItem of body.payments) {
        if (!rawItem || typeof rawItem !== "object") continue;
        const p = rawItem as Record<string, unknown>;
        const eid = String(p.employeeId || "").trim();
        if (!eid) continue;
        const prevOv = perEmpMap.get(eid) || {};
        perEmpMap.set(eid, {
          ...prevOv,
          ...(p.paidDate !== undefined
            ? { paidDate: normalizeIsoDate(p.paidDate) }
            : {}),
          ...(p.bonusAmount !== undefined
            ? { bonusAmount: Math.max(0, Number(p.bonusAmount)) }
            : {}),
          ...(p.otherDeduction !== undefined
            ? { otherDeduction: Math.max(0, Number(p.otherDeduction)) }
            : {}),
          ...(p.status !== undefined ? { status: String(p.status) } : {}),
          ...(p.remarks !== undefined ? { remarks: String(p.remarks) } : {}),
        });
      }
    }

    const targetEmployeeIds: string[] | undefined =
      Array.isArray(body.payments) && body.payments.length > 0
        ? Array.from(
            new Set(
              body.payments
                .map((x: unknown) =>
                  x && typeof x === "object"
                    ? String((x as Record<string, unknown>).employeeId || "").trim()
                    : ""
                )
                .filter(Boolean)
            )
          )
        : Array.isArray(body.employeeIds) && body.employeeIds.length > 0
        ? Array.from(
            new Set(
              body.employeeIds
                .map((x: unknown) => String(x || "").trim())
                .filter(Boolean)
            )
          )
        : body.employeeId
        ? [String(body.employeeId)]
        : undefined;

    const canDirectWrite = ctx.isFullAccess || canWriteAllOnRoute(payAccess);
    if (!canDirectWrite) {
      if (
        (body.employeeId &&
          ctx.selfEmployeeId &&
          String(body.employeeId) !== ctx.selfEmployeeId) ||
        (targetEmployeeIds &&
          ctx.selfEmployeeId &&
          targetEmployeeIds.some((id) => id !== ctx.selfEmployeeId))
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "PAYROLL",
        actionType: "UPDATE_PAYROLL",
        targetId: ctx.selfEmployeeId
          ? ctx.selfEmployeeId
          : body.employeeId
          ? String(body.employeeId)
          : null,
        title: `Payroll update request for ${month}${
          body.status ? ` (${body.status})` : ""
        }`,
        proposedData: body,
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message:
            "Payroll update request submitted for Admin/Manager approval. Showing last approved values until approved.",
        },
        { status: 202 }
      );
    }
    const deductMode: "JUST_TAKEN" | "SANDWICH" | undefined =
      body.deductMode === "SANDWICH"
        ? "SANDWICH"
        : body.deductMode === "JUST_TAKEN"
        ? "JUST_TAKEN"
        : undefined;

    const [year, monthNum] = month.split("-").map(Number);
    const daysInMonth = new Date(year, monthNum, 0).getDate();
    const monthStart = `${month}-01`;
    const monthEnd = `${month}-${String(daysInMonth).padStart(2, "0")}`;

    const requestedWriteOrgId = body.organizationId
      ? String(body.organizationId)
      : null;
    const orgCtx = await getActiveOrganizationContext({
      explicitOrgId:
        requestedWriteOrgId && requestedWriteOrgId !== "ALL"
          ? requestedWriteOrgId
          : null,
      userId: ctx.userId,
    });
    if (
      !isSystemAdminRole(ctx.role) &&
      requestedWriteOrgId &&
      requestedWriteOrgId !== "ALL" &&
      !orgCtx.explicitOrgAllowed
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const policy = orgCtx.activePolicy;

    const [holidays, contractRoles] = await Promise.all([
      prisma.holiday.findMany({
        where: { date: { startsWith: `${month}-` } },
      }),
      prisma.rolePermission.findMany({
        where: { isContractBased: true },
        select: { roleName: true },
      }),
    ]);
    const contractRoleSet = new Set(contractRoles.map((r) => r.roleName.toUpperCase()));
    const holidaySet = buildDeclaredHolidaySet(holidays);

    // Supports updating a single employee, subset, or bulk-processing all active employees
    const rawTargetEmployees = await prisma.employee.findMany({
      where: targetEmployeeIds
        ? { id: { in: targetEmployeeIds } }
        : { isActive: true },
      include: {
        user: { select: { role: true } },
        attendances: {
          where: { date: { startsWith: `${month}-` } },
        },
        leaves: {
          where: {
            status: "APPROVED",
            startDate: { lte: monthEnd },
            endDate: { gte: monthStart },
          },
        },
      },
    });
    const isAdminWrite = isSystemAdminRole(ctx.role);
    const employees = isAdminWrite
      ? requestedWriteOrgId && requestedWriteOrgId !== "ALL"
        ? rawTargetEmployees.filter((e) =>
            doesEmployeeBelongToOrg(
              e,
              orgCtx.activeOrganization,
              orgCtx.allOrganizations
            )
          )
        : rawTargetEmployees
      : rawTargetEmployees.filter((e) =>
          requestedWriteOrgId && requestedWriteOrgId !== "ALL"
            ? doesEmployeeBelongToOrg(
                e,
                orgCtx.activeOrganization,
                orgCtx.allOrganizations
              )
            : orgCtx.organizations.some((org) =>
                doesEmployeeBelongToOrg(e, org, orgCtx.allOrganizations)
              )
        );
    if (!isAdminWrite && targetEmployeeIds && employees.length === 0 && rawTargetEmployees.length > 0) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existingRecords = await prisma.payrollRecord.findMany({
      where: { month },
    });
    const existingMap = new Map(existingRecords.map((r) => [r.employeeId, r]));

    const activeLoansBatch =
      employees.length > 0
        ? await prisma.employeeLoan.findMany({
            where: {
              status: "ACTIVE",
              employeeId: { in: employees.map((e) => e.id) },
            },
            include: {
              installments: {
                orderBy: [{ installmentNo: "asc" }, { month: "asc" }],
              },
            },
          })
        : [];
    const activeLoansByEmp = new Map<string, typeof activeLoansBatch>();
    for (const ln of activeLoansBatch) {
      const arr = activeLoansByEmp.get(ln.employeeId) || [];
      arr.push(ln);
      activeLoansByEmp.set(ln.employeeId, arr);
    }

    const upserted = [];
    for (const emp of employees) {
      const prev = existingMap.get(emp.id);
      const ov = perEmpMap.get(emp.id);
      const empActiveLoans = activeLoansByEmp.get(emp.id) || [];
      const scheduledMonthEmiTotal = empActiveLoans.reduce(
        (s, ln) =>
          s +
          ln.installments
            .filter((ins) => ins.month === month && ins.collectionStatus === "PENDING")
            .reduce((si, ins) => si + ins.scheduledEmi, 0),
        0
      );

      const bonusAmount =
        ov?.bonusAmount !== undefined
          ? Math.max(0, Number(ov.bonusAmount))
          : body.bonusAmount !== undefined
          ? Math.max(0, Number(body.bonusAmount))
          : prev?.bonusAmount ?? 0;
      const otherDeduction =
        ov?.otherDeduction !== undefined
          ? Math.max(0, Number(ov.otherDeduction))
          : body.otherDeduction !== undefined
          ? Math.max(0, Number(body.otherDeduction))
          : prev?.otherDeduction ?? scheduledMonthEmiTotal;
      const nextStatus = ov?.status
        ? String(ov.status).toUpperCase()
        : body.status
        ? String(body.status).toUpperCase()
        : prev?.status || "FINALIZED";
      const paidDate =
        nextStatus === "PAID"
          ? normalizeIsoDate(ov?.paidDate) ||
            normalizeIsoDate(body.paidDate) ||
            prev?.paidDate ||
            todayISO()
          : null;
      const remarks =
        ov?.remarks !== undefined
          ? String(ov.remarks)
          : body.remarks !== undefined
          ? String(body.remarks)
          : prev?.remarks || null;

      const isContractRole = Boolean(
        emp.user?.role && contractRoleSet.has(emp.user.role.toUpperCase())
      );
      const calc = calculateMonthlyEmployeePayroll({
        employee: {
          ...emp,
          roleName: emp.user?.role || null,
          isContractRole,
        },
        month,
        attendances: emp.attendances,
        leavesInMonth: emp.leaves,
        policy,
        holidaySet,
        overrideDeductMode: deductMode,
        bonusAmount,
        otherDeduction,
      });

      const saved = await prisma.payrollRecord.upsert({
        where: {
          employeeId_month: {
            employeeId: emp.id,
            month,
          },
        },
        update: {
          ...calc,
          status: nextStatus,
          paidDate,
          remarks,
        },
        create: {
          employeeId: emp.id,
          month,
          ...calc,
          status: nextStatus,
          paidDate,
          remarks,
        },
      });
      upserted.push(saved);

      // Auto-record ACTIVE loan EMIs on PAID payroll & issue Closure NOC when final EMI settles
      if (nextStatus === "PAID" && empActiveLoans.length > 0) {
        let remainingRecoverBudget = saved.otherDeduction;
        for (const loan of empActiveLoans) {
          const pendingIns = loan.installments.find(
            (ins) => ins.month === month && ins.collectionStatus === "PENDING"
          );
          if (!pendingIns) continue;
          if (remainingRecoverBudget + 0.01 < pendingIns.scheduledEmi) continue;
          remainingRecoverBudget = Math.max(
            0,
            remainingRecoverBudget - pendingIns.scheduledEmi
          );

          const workingRows: RebalanceInstallmentInput[] =
            loan.installments.map((ins) =>
              ins.id === pendingIns.id
                ? {
                    ...ins,
                    collectionStatus: "COLLECTED",
                    collectedAmount: pendingIns.scheduledEmi,
                    collectedDate: paidDate || todayISO(),
                    paymentMethod: "Auto Payroll Salary Deduction",
                    referenceNo: saved.id,
                    remarks: `Auto-recovered via Paid Payroll (${month})`,
                    recordedByName: ctx.userName,
                    recordedAt: new Date(),
                  }
                : { ...ins }
            );

          let nextHistory = appendWorkflowHistory(loan.workflowHistoryJson, {
            stage: "ACTIVE",
            action: `Month ${month} EMI (₹${pendingIns.scheduledEmi}) auto-recovered via Paid Payroll`,
            actorName: ctx.userName,
            actorRole: ctx.role,
          });

          const txRes = await prisma.$transaction(async (tx) =>
            persistRebalancedLoanTx(tx, loan, workingRows, {
              nextWorkflowHistoryJson: nextHistory,
              fallbackActiveStatus: "ACTIVE",
            })
          );

          if (txRes.rebalanced.isFullyRepaid && loan.closureLetterAutoIssue) {
            nextHistory = appendWorkflowHistory(nextHistory, {
              stage: "COMPLETED",
              action:
                "Final EMI recovered via Paid Payroll — Loan Completed & NOC issued to Vault",
              actorName: ctx.userName,
              actorRole: ctx.role,
            });
            await prisma.employeeLoan.update({
              where: { id: loan.id },
              data: { workflowHistoryJson: nextHistory },
            });
            await issueLoanLetterToVault({
              loanId: loan.id,
              docType: "CLOSURE",
              uploadedByName: ctx.userName,
              uploadedByRole: ctx.role,
              overrideRequiresESign: loan.closureLetterRequiresESign,
            });
          }
        }
      }
    }

    return NextResponse.json({ records: upserted });
  } catch (err) {
    console.error("Save payroll error:", err);
    return NextResponse.json(
      { error: "Failed to process payroll." },
      { status: 500 }
    );
  }
}
