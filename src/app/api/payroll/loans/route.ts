import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  getAccessContext,
  resolveScopedEmployeeIds,
  type ServerAccessContext,
} from "@/lib/server-access";
import {
  canRequestOnRoute,
  canSeeAllOnModule,
  canWriteAllOnRoute,
  getSubItemAccess,
} from "@/lib/rbac";
import {
  appendWorkflowHistory,
  computeLoanAmortization,
  normalizeLoanStage,
  normalizeMonthYYYYMM,
  PAYOUT_MODES,
  round2,
  type LoanPenaltyMode,
} from "@/lib/loan-engine";
import { syncOverdueActiveLoans } from "@/lib/loan-workflow";
import { issueLoanLetterToVault } from "@/lib/loan-letterhead";
import { loadLetterheadTemplates } from "@/lib/letterhead-store";
import { parseESignMeta } from "@/lib/pdf-esign-stamper";

function sanitizePayoutMode(raw: unknown): string {
  const s = String(raw || "").trim();
  if (!s) return PAYOUT_MODES[0];
  if (s.toLowerCase() === "cash") return PAYOUT_MODES[1];
  if (s.toLowerCase().includes("bank")) return PAYOUT_MODES[0];
  return PAYOUT_MODES[0];
}

function sanitizePenaltyConfig(
  body: Record<string, unknown>,
  isInterestFree: boolean
): {
  penaltyMode: LoanPenaltyMode;
  penaltyPercent: number;
  penaltyFixedAmount: number;
} {
  if (isInterestFree) {
    return { penaltyMode: "NONE", penaltyPercent: 0, penaltyFixedAmount: 0 };
  }
  const rawMode = String(body.penaltyMode || "NONE").trim().toUpperCase();
  const penaltyMode: LoanPenaltyMode =
    rawMode === "PERCENT" || rawMode === "FIXED" || rawMode === "LOWER_OF_BOTH"
      ? rawMode
      : "NONE";
  const penaltyPercent = Math.max(
    0,
    Math.min(100, round2(Number(body.penaltyPercent || 0)))
  );
  const penaltyFixedAmount = Math.max(
    0,
    round2(Number(body.penaltyFixedAmount || 0))
  );
  return { penaltyMode, penaltyPercent, penaltyFixedAmount };
}

async function generateUniqueLoanNumber(kind: string): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = kind === "SALARY_ADVANCE" ? `ADV/${year}/` : `LN/${year}/`;
  let seq = (await prisma.employeeLoan.count({ where: { kind } })) + 1;
  for (let i = 0; i < 50; i++) {
    const candidate = `${prefix}${String(seq).padStart(4, "0")}`;
    const exists = await prisma.employeeLoan.findUnique({
      where: { loanNumber: candidate },
      select: { id: true },
    });
    if (!exists) return candidate;
    seq++;
  }
  return `${prefix}${Date.now().toString().slice(-6)}`;
}

async function ensureSampleLoansSeeded() {
  const flag = await prisma.hrRecord.findFirst({
    where: { module: "SYSTEM", category: "LOAN_SEED_V1" },
  });
  if (flag) return;

  const existingCount = await prisma.employeeLoan.count();
  if (existingCount > 0) {
    await prisma.hrRecord.create({
      data: {
        module: "SYSTEM",
        category: "LOAN_SEED_V1",
        title: "Loan Module Seed Marker",
        status: "ACTIVE",
      },
    });
    return;
  }

  const employees = await prisma.employee.findMany({
    where: { isActive: true },
    orderBy: { empCode: "asc" },
    take: 4,
  });

  if (employees.length === 0) return;

  await prisma.hrRecord.create({
    data: {
      module: "SYSTEM",
      category: "LOAN_SEED_V1",
      title: "Loan Module Seed Marker",
      status: "ACTIVE",
    },
  });

  const now = new Date();
  const curMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}`;
  const prevDate = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 1, 1));
  const prevMonth = `${prevDate.getUTCFullYear()}-${String(
    prevDate.getUTCMonth() + 1
  ).padStart(2, "0")}`;
  const todayStr = now.toISOString().slice(0, 10);

  const borrower1 = employees[1] || employees[0];
  const amort1 = computeLoanAmortization({
    principalAmount: 30000,
    isInterestFree: false,
    interestRateAnnual: 12,
    interestType: "REDUCING",
    emiInputMode: "TENURE_MONTHS",
    tenureMonths: 3,
    emiStartMonth: prevMonth,
  });

  const firstEmi = amort1.installments[0]?.scheduledEmi || 0;
  const loan1 = await prisma.employeeLoan.create({
    data: {
      loanNumber: await generateUniqueLoanNumber("LOAN"),
      kind: "LOAN",
      employeeId: borrower1.id,
      title: "Home Renovation & Medical Support Loan",
      purposeNotes: "3-month reducing-balance employee loan facility",
      principalAmount: amort1.principalAmount,
      isInterestFree: false,
      interestRateAnnual: 12,
      interestType: "REDUCING",
      emiInputMode: "TENURE_MONTHS",
      tenureMonths: amort1.tenureMonths,
      monthlyEmiAmount: amort1.monthlyEmiAmount,
      totalInterestAmount: amort1.totalInterestAmount,
      totalPayableAmount: amort1.totalPayableAmount,
      totalCollectedAmount: firstEmi,
      remainingBalance: round2(amort1.totalPayableAmount - firstEmi),
      requestDate: `${prevMonth}-01`,
      disbursementDate: `${prevMonth}-02`,
      emiStartMonth: prevMonth,
      disbursementMode: PAYOUT_MODES[0],
      status: "ACTIVE",
      approvedByName: "System Administrator",
      approvedAt: now,
      proposedByName: "System Administrator",
      proposedAt: now,
      disbursedByName: "System Administrator",
      disbursedAt: now,
      sanctionLetterAutoIssue: true,
      sanctionLetterRequiresESign: true,
      closureLetterAutoIssue: true,
      closureLetterRequiresESign: true,
      createdByName: "System Administrator",
      createdByRole: "ADMIN",
      installments: {
        create: amort1.installments.map((ins, idx) => ({
          installmentNo: ins.installmentNo,
          month: ins.month,
          dueDate: ins.dueDate,
          openingBalance: ins.openingBalance,
          scheduledEmi: ins.scheduledEmi,
          principalComponent: ins.principalComponent,
          interestComponent: ins.interestComponent,
          penaltyAmount: 0,
          closingBalance: ins.closingBalance,
          collectionStatus: idx === 0 ? "COLLECTED" : "PENDING",
          collectedAmount: idx === 0 ? ins.scheduledEmi : 0,
          collectedDate: idx === 0 ? `${ins.month}-05` : null,
          paymentMethod: idx === 0 ? "Salary Deduction" : null,
          remarks: idx === 0 ? "Month 1 EMI collected via payroll" : null,
          recordedByName: idx === 0 ? "System Administrator" : null,
          recordedAt: idx === 0 ? now : null,
        })),
      },
    },
  });

  await issueLoanLetterToVault({
    loanId: loan1.id,
    docType: "SANCTION",
    uploadedByName: "System Administrator",
    uploadedByRole: "ADMIN",
  }).catch(() => {});

  const borrower2 = employees[2] || employees[0];
  const amort2 = computeLoanAmortization({
    principalAmount: 15000,
    isInterestFree: true,
    interestRateAnnual: 0,
    interestType: "FLAT",
    emiInputMode: "TENURE_MONTHS",
    tenureMonths: 3,
    emiStartMonth: curMonth,
  });

  await prisma.employeeLoan.create({
    data: {
      loanNumber: await generateUniqueLoanNumber("SALARY_ADVANCE"),
      kind: "SALARY_ADVANCE",
      employeeId: borrower2.id,
      title: "Family Event & Travel Salary Advance",
      purposeNotes: "Interest-free 3-month salary advance recovery",
      principalAmount: amort2.principalAmount,
      isInterestFree: true,
      interestRateAnnual: 0,
      interestType: "FLAT",
      emiInputMode: "TENURE_MONTHS",
      tenureMonths: amort2.tenureMonths,
      monthlyEmiAmount: amort2.monthlyEmiAmount,
      totalInterestAmount: 0,
      totalPayableAmount: amort2.totalPayableAmount,
      totalCollectedAmount: 0,
      remainingBalance: amort2.totalPayableAmount,
      requestDate: todayStr,
      emiStartMonth: curMonth,
      status: "REQUESTED",
      sanctionLetterAutoIssue: true,
      sanctionLetterRequiresESign: true,
      closureLetterAutoIssue: true,
      closureLetterRequiresESign: true,
      createdByName: borrower2.name,
      createdByRole: "EMPLOYEE",
      installments: {
        create: amort2.installments.map((ins) => ({
          ...ins,
          collectionStatus: "PENDING",
          collectedAmount: 0,
        })),
      },
    },
  });
}

function formatDocSummary(
  ctx: ServerAccessContext,
  doc:
    | {
        id: string;
        employeeId: string;
        title: string;
        category: string;
        fileName: string;
        mimeType: string;
        status: string;
        requiresESign: boolean;
        eSignAllowedRoles: string | null;
        eSignStatus: string;
        eSignLabel: string | null;
        eSignedAt: Date | null;
        eSignedByName: string | null;
        eSignedByRole: string | null;
        createdAt: Date;
      }
    | undefined
) {
  if (!doc) return null;
  const allowedRoles = parseESignMeta(doc.eSignAllowedRoles).roles;
  const canESign = Boolean(
    doc.requiresESign &&
      doc.eSignStatus !== "SIGNED" &&
      doc.status === "APPROVED" &&
      ctx.selfEmployeeId &&
      doc.employeeId === ctx.selfEmployeeId &&
      (ctx.isFullAccess || ctx.documentAccess.canESign !== false) &&
      (allowedRoles.length === 0 || allowedRoles.includes(ctx.role))
  );
  return {
    id: doc.id,
    title: doc.title,
    category: doc.category,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    requiresESign: doc.requiresESign,
    eSignStatus: doc.eSignStatus,
    eSignLabel: doc.eSignLabel,
    eSignedAt: doc.eSignedAt,
    eSignedByName: doc.eSignedByName,
    eSignedByRole: doc.eSignedByRole,
    canESign,
    createdAt: doc.createdAt,
  };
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
    "loans-advances",
    ctx.role
  );
  if (!ctx.isFullAccess && subAccess === "NONE") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await ensureSampleLoansSeeded();

  const kindParam = req.nextUrl.searchParams.get("kind");
  const statusParam = req.nextUrl.searchParams.get("status");
  const employeeIdParam = req.nextUrl.searchParams.get("employeeId");
  const orgIdParam =
    req.nextUrl.searchParams.get("orgId") ||
    req.nextUrl.searchParams.get("organizationId");

  const canSeeAll =
    ctx.isFullAccess ||
    canSeeAllOnModule(
      ctx.moduleAccess,
      "payroll",
      "loans-advances",
      ctx.role
    );
  const canWriteAll = ctx.isFullAccess || canWriteAllOnRoute(subAccess);
  const scope = canSeeAll
    ? await resolveScopedEmployeeIds(ctx, orgIdParam)
    : null;
  if (scope?.forbiddenOrg) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let empWhereFilter: Record<string, unknown> = {};
  if (!canSeeAll) {
    empWhereFilter = ctx.selfEmployeeId
      ? {
          OR: [
            { employeeId: ctx.selfEmployeeId },
            { createdByUserId: ctx.userId },
          ],
        }
      : { createdByUserId: ctx.userId };
  } else if (employeeIdParam) {
    if (
      scope &&
      !scope.isAdmin &&
      !scope.allowedOrgEmployeeIds.has(employeeIdParam)
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    empWhereFilter = { employeeId: employeeIdParam };
  } else if (scope && (!scope.isAdmin || (orgIdParam && orgIdParam !== "ALL"))) {
    empWhereFilter = {
      employeeId: { in: Array.from(scope.allowedOrgEmployeeIds) },
    };
  }

  const activeRowsToSync = await prisma.employeeLoan.findMany({
    where: {
      ...empWhereFilter,
      status: "ACTIVE",
    },
    select: { id: true },
  });
  if (activeRowsToSync.length > 0) {
    await syncOverdueActiveLoans(activeRowsToSync.map((r) => r.id));
  }

  const upperStatusFilter = statusParam ? statusParam.toUpperCase() : "ALL";
  const statusWhere =
    upperStatusFilter === "ALL"
      ? {}
      : upperStatusFilter === "REQUESTED" || upperStatusFilter === "PENDING"
      ? { status: { in: ["REQUESTED", "PENDING"] } }
      : upperStatusFilter === "PENDING_DISBURSEMENT" ||
        upperStatusFilter === "APPROVED"
      ? { status: { in: ["PENDING_DISBURSEMENT", "APPROVED"] } }
      : upperStatusFilter === "COMPLETED" || upperStatusFilter === "CLOSED"
      ? { status: { in: ["COMPLETED", "CLOSED"] } }
      : { status: upperStatusFilter };

  const loans = await prisma.employeeLoan.findMany({
    where: {
      ...empWhereFilter,
      ...(kindParam && kindParam !== "ALL"
        ? { kind: kindParam.toUpperCase() }
        : {}),
      ...statusWhere,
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
      installments: {
        orderBy: [{ installmentNo: "asc" }, { month: "asc" }],
      },
    },
    orderBy: [{ createdAt: "desc" }],
  });

  const docIds = loans
    .flatMap((l) => [l.sanctionDocumentId, l.closureDocumentId])
    .filter((id): id is string => Boolean(id));

  const docs =
    docIds.length > 0
      ? await prisma.employeeDocument.findMany({
          where: { id: { in: docIds } },
          select: {
            id: true,
            employeeId: true,
            title: true,
            category: true,
            fileName: true,
            mimeType: true,
            status: true,
            requiresESign: true,
            eSignAllowedRoles: true,
            eSignStatus: true,
            eSignLabel: true,
            eSignedAt: true,
            eSignedByName: true,
            eSignedByRole: true,
            createdAt: true,
          },
        })
      : [];
  const docMap = new Map(docs.map((d) => [d.id, d]));

  const [selfEmployee, employees, lhBundle] = await Promise.all([
    ctx.selfEmployeeId
      ? prisma.employee.findUnique({
          where: { id: ctx.selfEmployeeId },
          select: {
            id: true,
            empCode: true,
            name: true,
            department: true,
            designation: true,
            monthlySalary: true,
          },
        })
      : Promise.resolve(null),
    canSeeAll
      ? prisma.employee.findMany({
          where: {
            isActive: true,
            ...(scope &&
            (!scope.isAdmin || (orgIdParam && orgIdParam !== "ALL"))
              ? { id: { in: Array.from(scope.allowedOrgEmployeeIds) } }
              : {}),
          },
          select: {
            id: true,
            empCode: true,
            name: true,
            department: true,
            designation: true,
            monthlySalary: true,
          },
          orderBy: { empCode: "asc" },
        })
      : Promise.resolve([]),
    loadLetterheadTemplates(),
  ]);

  return NextResponse.json({
    isFullAccess: ctx.isFullAccess,
    isAdminOrManager: ctx.isFullAccess,
    userRole: ctx.role,
    canSeeAll,
    canWriteAll,
    selfEmployeeId: ctx.selfEmployeeId,
    selfEmployee,
    subAccess,
    employees:
      employees.length > 0 ? employees : selfEmployee ? [selfEmployee] : [],
    letterheadTemplates: lhBundle.templates.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description || "",
      organizationId: t.organizationId || null,
      isDefault: t.isDefault,
      isActiveOrgDefault: Boolean(t.isActiveOrgDefault),
    })),
    defaultLetterheadId: lhBundle.defaultTemplate.id,
    loans: loans.map((l) => ({
      ...l,
      status: normalizeLoanStage(l.status),
      sanctionDocument: l.sanctionDocumentId
        ? formatDocSummary(ctx, docMap.get(l.sanctionDocumentId))
        : null,
      closureDocument: l.closureDocumentId
        ? formatDocSummary(ctx, docMap.get(l.closureDocumentId))
        : null,
    })),
  });
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const subAccess = getSubItemAccess(
    ctx.moduleAccess,
    "payroll",
    "loans-advances",
    ctx.role
  );
  if (!ctx.isFullAccess && !canRequestOnRoute(subAccess)) {
    return NextResponse.json(
      { error: "Your role does not have permission to request a loan or advance." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();

    const canDirectWrite = ctx.isFullAccess || canWriteAllOnRoute(subAccess);
    const writeScope = canDirectWrite
      ? await resolveScopedEmployeeIds(ctx)
      : null;

    // Bulk CSV import (Admin/Manager/Write-All only)
    if (Array.isArray(body.items)) {
      if (!canDirectWrite) {
        return NextResponse.json(
          { error: "Only Admin, Manager, or Write-All roles can bulk import loans & advances." },
          { status: 403 }
        );
      }

      const employees = await prisma.employee.findMany({
        where:
          writeScope && !writeScope.isAdmin
            ? { id: { in: Array.from(writeScope.allowedOrgEmployeeIds) } }
            : undefined,
        select: { id: true, empCode: true, name: true },
      });
      const byCode = new Map(
        employees.map((e) => [e.empCode.trim().toLowerCase(), e.id])
      );
      const byName = new Map(
        employees.map((e) => [e.name.trim().toLowerCase(), e.id])
      );

      let createdCount = 0;
      const errors: string[] = [];

      for (let i = 0; i < body.items.length; i++) {
        const r = body.items[i] as Record<string, string>;
        const rawCode = String(
          r.EmpCode || r.empCode || r["Employee Code"] || ""
        ).trim();
        const rawEmpName = String(
          r.EmployeeName || r.employeeName || r["Employee Name"] || ""
        ).trim();
        const empId =
          byCode.get(rawCode.toLowerCase()) ||
          byName.get(rawEmpName.toLowerCase()) ||
          String(r.employeeId || "").trim();

        const title = String(
          r.Title || r.title || r["Loan Title / Purpose"] || ""
        ).trim();
        const principal = Number(
          r.PrincipalAmount || r.principalAmount || r["Principal Amount"] || 0
        );

        if (!empId || !title || principal <= 0) {
          errors.push(
            `Row ${i + 2}: Valid EmpCode/EmployeeName, Title, and PrincipalAmount > 0 are required.`
          );
          continue;
        }

        const kind =
          String(r.Kind || r.kind || "LOAN")
            .trim()
            .toUpperCase() === "SALARY_ADVANCE"
            ? "SALARY_ADVANCE"
            : "LOAN";
        const isFreeStr = String(
          r.IsInterestFree ?? r.isInterestFree ?? "true"
        ).toLowerCase();
        const rate = Number(r.InterestRateAnnual || r.interestRateAnnual || 0);
        const isInterestFree = isFreeStr === "true" || isFreeStr === "yes" || rate <= 0;
        const interestType =
          String(r.InterestType || "REDUCING").toUpperCase() === "FLAT"
            ? "FLAT"
            : "REDUCING";
        const tenureMonths = Number(r.TenureMonths || r.EmiMonths || 1);
        const emiAmt = Number(r.MonthlyEmiAmount || 0);
        const emiInputMode =
          String(r.EmiInputMode || "").toUpperCase() === "EMI_AMOUNT" ||
          (!r.TenureMonths && emiAmt > 0)
            ? "EMI_AMOUNT"
            : "TENURE_MONTHS";
        const emiStartMonth = normalizeMonthYYYYMM(
          r.EmiStartMonth || r.DisbursementDate
        );

        const amort = computeLoanAmortization({
          principalAmount: principal,
          isInterestFree,
          interestRateAnnual: rate,
          interestType,
          emiInputMode,
          tenureMonths,
          monthlyEmiAmount: emiAmt,
          emiStartMonth,
        });

        const statusRaw = String(r.Status || "APPROVED").toUpperCase();
        const status = ["PENDING", "APPROVED", "ACTIVE"].includes(statusRaw)
          ? statusRaw
          : "APPROVED";

        const created = await prisma.employeeLoan.create({
          data: {
            loanNumber: await generateUniqueLoanNumber(kind),
            kind,
            employeeId: empId,
            title,
            purposeNotes: r.PurposeNotes || r.Notes || null,
            principalAmount: amort.principalAmount,
            isInterestFree: amort.isInterestFree,
            interestRateAnnual: amort.interestRateAnnual,
            interestType: amort.interestType,
            emiInputMode: amort.emiInputMode,
            tenureMonths: amort.tenureMonths,
            monthlyEmiAmount: amort.monthlyEmiAmount,
            totalInterestAmount: amort.totalInterestAmount,
            totalPayableAmount: amort.totalPayableAmount,
            totalCollectedAmount: 0,
            remainingBalance: amort.totalPayableAmount,
            requestDate:
              r.RequestDate ||
              r.DisbursementDate ||
              new Date().toISOString().slice(0, 10),
            disbursementDate:
              r.DisbursementDate || new Date().toISOString().slice(0, 10),
            emiStartMonth: amort.emiStartMonth,
            disbursementMode: r.DisbursementMode || "Bank Transfer",
            status,
            approvedByName:
              status === "APPROVED" || status === "ACTIVE" ? ctx.userName : null,
            approvedAt:
              status === "APPROVED" || status === "ACTIVE" ? new Date() : null,
            sanctionLetterAutoIssue: true,
            sanctionLetterRequiresESign: true,
            closureLetterAutoIssue: true,
            closureLetterRequiresESign: true,
            createdByName: ctx.userName,
            createdByRole: ctx.role,
            installments: {
              create: amort.installments.map((ins) => ({
                ...ins,
                collectionStatus: "PENDING",
                collectedAmount: 0,
              })),
            },
          },
        });

        if (status === "APPROVED" || status === "ACTIVE") {
          await issueLoanLetterToVault({
            loanId: created.id,
            docType: "SANCTION",
            uploadedByName: ctx.userName,
            uploadedByRole: ctx.role,
          }).catch(() => {});
        }
        createdCount++;
      }

      return NextResponse.json({ createdCount, errors }, { status: 201 });
    }

    // Single create / request
    const isAdminOrManager = ctx.isFullAccess;
    const autoRequestDate = new Date().toISOString().slice(0, 10);
    const kind =
      String(body.kind || "LOAN").toUpperCase() === "SALARY_ADVANCE"
        ? "SALARY_ADVANCE"
        : "LOAN";
    const title = String(body.title || "").trim();
    const principalAmount = round2(Number(body.principalAmount || 0));

    if (!title || !Number.isFinite(principalAmount) || principalAmount <= 0) {
      return NextResponse.json(
        { error: "Loan / Advance title and principal amount > 0 are required." },
        { status: 400 }
      );
    }

    const canSeeAll =
      isAdminOrManager ||
      canSeeAllOnModule(
        ctx.moduleAccess,
        "payroll",
        "loans-advances",
        ctx.role
      );

    let targetEmployeeId = "";
    if (isAdminOrManager) {
      targetEmployeeId = String(body.employeeId || "").trim();
    } else if (ctx.selfEmployeeId) {
      targetEmployeeId = ctx.selfEmployeeId;
    } else if (canSeeAll && body.employeeId) {
      targetEmployeeId = String(body.employeeId).trim();
    }

    if (!targetEmployeeId) {
      return NextResponse.json(
        {
          error:
            "Your account is not linked to an Employee profile. Please ask Admin/HR to link your Employee profile.",
        },
        { status: 400 }
      );
    }

    if (
      canDirectWrite &&
      writeScope &&
      !writeScope.isAdmin &&
      !writeScope.allowedOrgEmployeeIds.has(targetEmployeeId)
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const empExists = await prisma.employee.findUnique({
      where: { id: targetEmployeeId },
      select: { id: true, name: true },
    });
    if (!empExists) {
      return NextResponse.json(
        { error: "Selected employee does not exist." },
        { status: 404 }
      );
    }

    const purposeNotes = body.purposeNotes
      ? String(body.purposeNotes).trim()
      : null;

    // Non-Admin/Manager submission -> always Stage 1 REQUESTED
    if (!isAdminOrManager) {
      const placeholderMonth = normalizeMonthYYYYMM(autoRequestDate);
      const placeholderAmort = computeLoanAmortization({
        principalAmount,
        isInterestFree: true,
        interestRateAnnual: 0,
        interestType: "REDUCING",
        emiInputMode: "TENURE_MONTHS",
        tenureMonths: 1,
        emiStartMonth: placeholderMonth,
      });

      const loan = await prisma.employeeLoan.create({
        data: {
          loanNumber: await generateUniqueLoanNumber(kind),
          kind,
          employeeId: targetEmployeeId,
          title,
          purposeNotes,
          principalAmount,
          isInterestFree: true,
          interestRateAnnual: 0,
          interestType: "REDUCING",
          emiInputMode: "TENURE_MONTHS",
          tenureMonths: 1,
          monthlyEmiAmount: principalAmount,
          totalInterestAmount: 0,
          totalPayableAmount: principalAmount,
          totalCollectedAmount: 0,
          remainingBalance: principalAmount,
          requestDate: autoRequestDate,
          disbursementDate: null,
          emiStartMonth: placeholderMonth,
          disbursementMode: null,
          disbursementRef: null,
          status: "REQUESTED",
          sanctionLetterAutoIssue: true,
          sanctionLetterRequiresESign: true,
          closureLetterAutoIssue: true,
          closureLetterRequiresESign: true,
          penaltyMode: "NONE",
          penaltyPercent: 0,
          penaltyFixedAmount: 0,
          totalPenaltyAmount: 0,
          createdByUserId: ctx.userId,
          createdByName: ctx.userName,
          createdByRole: ctx.role,
          workflowHistoryJson: appendWorkflowHistory("[]", {
            stage: "REQUESTED",
            action: `Submitted ${
              kind === "SALARY_ADVANCE" ? "Salary Advance" : "Employee Loan"
            } request`,
            actorName: ctx.userName,
            actorRole: ctx.role,
            note: title,
          }),
          installments: {
            create: placeholderAmort.installments.map((ins) => ({
              ...ins,
              collectionStatus: "PENDING",
              collectedAmount: 0,
            })),
          },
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
          installments: {
            orderBy: { installmentNo: "asc" },
          },
        },
      });

      return NextResponse.json(
        {
          loan: {
            ...loan,
            status: normalizeLoanStage(loan.status),
            sanctionDocument: null,
            closureDocument: null,
          },
        },
        { status: 201 }
      );
    }

    // Admin / Manager creation -> computes full terms & submits Stage 2 PROPOSED to applicant
    const isInterestFree = Boolean(body.isInterestFree);
    const interestRateAnnual = isInterestFree
      ? 0
      : Math.max(0, Number(body.interestRateAnnual || 0));
    const interestType =
      String(body.interestType || "REDUCING").toUpperCase() === "FLAT"
        ? "FLAT"
        : "REDUCING";
    const emiInputMode =
      String(body.emiInputMode || "TENURE_MONTHS").toUpperCase() === "EMI_AMOUNT"
        ? "EMI_AMOUNT"
        : "TENURE_MONTHS";
    const emiStartMonth = normalizeMonthYYYYMM(
      body.emiStartMonth || autoRequestDate
    );

    const amort = computeLoanAmortization({
      principalAmount,
      isInterestFree,
      interestRateAnnual,
      interestType,
      emiInputMode,
      tenureMonths: Number(body.tenureMonths || 1),
      monthlyEmiAmount: Number(body.monthlyEmiAmount || 0),
      emiStartMonth,
    });

    const penaltyCfg = sanitizePenaltyConfig(body, amort.isInterestFree);
    const payoutMode = sanitizePayoutMode(body.disbursementMode);
    const closureLetterRequiresESign =
      body.closureLetterRequiresESign !== false;

    const loan = await prisma.employeeLoan.create({
      data: {
        loanNumber: await generateUniqueLoanNumber(kind),
        kind,
        employeeId: targetEmployeeId,
        title,
        purposeNotes,
        principalAmount: amort.principalAmount,
        isInterestFree: amort.isInterestFree,
        interestRateAnnual: amort.interestRateAnnual,
        interestType: amort.interestType,
        emiInputMode: amort.emiInputMode,
        tenureMonths: amort.tenureMonths,
        monthlyEmiAmount: amort.monthlyEmiAmount,
        totalInterestAmount: amort.totalInterestAmount,
        totalPayableAmount: amort.totalPayableAmount,
        totalCollectedAmount: 0,
        remainingBalance: amort.totalPayableAmount,
        requestDate: autoRequestDate,
        disbursementDate: null,
        emiStartMonth: amort.emiStartMonth,
        disbursementMode: payoutMode,
        disbursementRef: null,
        status: "PROPOSED",
        proposedByName: ctx.userName,
        proposedAt: new Date(),
        sanctionLetterAutoIssue: true,
        sanctionLetterRequiresESign: true,
        closureLetterAutoIssue: true,
        closureLetterRequiresESign,
        penaltyMode: penaltyCfg.penaltyMode,
        penaltyPercent: penaltyCfg.penaltyPercent,
        penaltyFixedAmount: penaltyCfg.penaltyFixedAmount,
        totalPenaltyAmount: 0,
        createdByUserId: ctx.userId,
        createdByName: ctx.userName,
        createdByRole: ctx.role,
        workflowHistoryJson: appendWorkflowHistory("[]", {
          stage: "PROPOSED",
          action: "Proposed loan & EMI schedule",
          actorName: ctx.userName,
          actorRole: ctx.role,
          note: `${amort.tenureMonths} EMIs @ ${
            amort.isInterestFree ? "0% Free" : `${amort.interestRateAnnual}% p.a.`
          } • ${payoutMode}`,
        }),
        installments: {
          create: amort.installments.map((ins) => ({
            ...ins,
            collectionStatus: "PENDING",
            collectedAmount: 0,
          })),
        },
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
        installments: {
          orderBy: { installmentNo: "asc" },
        },
      },
    });

    return NextResponse.json(
      {
        loan: {
          ...loan,
          status: normalizeLoanStage(loan.status),
          sanctionDocument: null,
          closureDocument: null,
        },
        warning: amort.warning,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/payroll/loans error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to save loan / advance record.",
      },
      { status: 500 }
    );
  }
}
