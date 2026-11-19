import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  getAccessContext,
  resolveScopedEmployeeIds,
  type ServerAccessContext,
} from "@/lib/server-access";
import {
  canSeeAllOnModule,
  canWriteAllOnRoute,
  getSubItemAccess,
} from "@/lib/rbac";
import {
  appendWorkflowHistory,
  computeLoanAmortization,
  computeMissedEmiPenalty,
  normalizeLoanStage,
  normalizeMonthYYYYMM,
  PAYOUT_MODES,
  round2,
  type LoanPenaltyMode,
  type RebalanceInstallmentInput,
} from "@/lib/loan-engine";
import {
  persistRebalancedLoanTx,
  syncOverdueActiveLoans,
} from "@/lib/loan-workflow";
import {
  buildSanctionLetterPreviewPayload,
  issueLoanLetterToVault,
  signAndSaveSanctionLetterToVault,
} from "@/lib/loan-letterhead";
import { parseESignMeta } from "@/lib/pdf-esign-stamper";

function sanitizePayoutMode(raw: unknown, fallback?: string | null): string {
  const s = String(raw ?? fallback ?? "").trim();
  if (!s) return PAYOUT_MODES[0];
  if (s.toLowerCase() === "cash") return PAYOUT_MODES[1];
  return PAYOUT_MODES[0];
}

function sanitizePenaltyConfig(
  body: Record<string, unknown>,
  isInterestFree: boolean,
  fallback?: {
    penaltyMode: string;
    penaltyPercent: number;
    penaltyFixedAmount: number;
  }
): {
  penaltyMode: LoanPenaltyMode;
  penaltyPercent: number;
  penaltyFixedAmount: number;
} {
  if (isInterestFree) {
    return { penaltyMode: "NONE", penaltyPercent: 0, penaltyFixedAmount: 0 };
  }
  const rawMode = String(
    body.penaltyMode ?? fallback?.penaltyMode ?? "NONE"
  )
    .trim()
    .toUpperCase();
  const penaltyMode: LoanPenaltyMode =
    rawMode === "PERCENT" || rawMode === "FIXED" || rawMode === "LOWER_OF_BOTH"
      ? rawMode
      : "NONE";
  const penaltyPercent = Math.max(
    0,
    Math.min(
      100,
      round2(Number(body.penaltyPercent ?? fallback?.penaltyPercent ?? 0))
    )
  );
  const penaltyFixedAmount = Math.max(
    0,
    round2(Number(body.penaltyFixedAmount ?? fallback?.penaltyFixedAmount ?? 0))
  );
  return { penaltyMode, penaltyPercent, penaltyFixedAmount };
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

async function loadLoanWithDocs(loanId: string, ctx: ServerAccessContext) {
  const loan = await prisma.employeeLoan.findUnique({
    where: { id: loanId },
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
  });
  if (!loan) return null;

  const docIds = [loan.sanctionDocumentId, loan.closureDocumentId].filter(
    (id): id is string => Boolean(id)
  );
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

  return {
    ...loan,
    status: normalizeLoanStage(loan.status),
    sanctionDocument: loan.sanctionDocumentId
      ? formatDocSummary(ctx, docMap.get(loan.sanctionDocumentId))
      : null,
    closureDocument: loan.closureDocumentId
      ? formatDocSummary(ctx, docMap.get(loan.closureDocumentId))
      : null,
  };
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const subAccess = getSubItemAccess(
    ctx.moduleAccess,
    "payroll",
    "loans-advances",
    ctx.role
  );
  if (!ctx.isFullAccess && subAccess === "NONE") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const canSeeAll =
    ctx.isFullAccess ||
    canSeeAllOnModule(
      ctx.moduleAccess,
      "payroll",
      "loans-advances",
      ctx.role
    );

  await syncOverdueActiveLoans([id]);

  const loan = await loadLoanWithDocs(id, ctx);
  if (!loan) {
    return NextResponse.json({ error: "Loan not found." }, { status: 404 });
  }
  const isCreator = Boolean(
    loan.createdByUserId && loan.createdByUserId === ctx.userId
  );
  if (!canSeeAll && loan.employeeId !== ctx.selfEmployeeId && !isCreator) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (canSeeAll && !ctx.isFullAccess) {
    const scope = await resolveScopedEmployeeIds(ctx);
    if (
      !scope.isAdmin &&
      !scope.allowedOrgEmployeeIds.has(loan.employeeId) &&
      !isCreator
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }
  return NextResponse.json({ loan });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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

  try {
    const { id } = await context.params;
    const existing = await prisma.employeeLoan.findUnique({
      where: { id },
      include: {
        installments: {
          orderBy: [{ installmentNo: "asc" }, { month: "asc" }],
        },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Loan not found." }, { status: 404 });
    }

    const isAdminOrManager = ctx.isFullAccess;
    const isApplicant = Boolean(
      (ctx.selfEmployeeId && existing.employeeId === ctx.selfEmployeeId) ||
        (existing.createdByUserId && existing.createdByUserId === ctx.userId)
    );

    if (isAdminOrManager) {
      const scope = await resolveScopedEmployeeIds(ctx);
      if (
        !scope.isAdmin &&
        !scope.allowedOrgEmployeeIds.has(existing.employeeId)
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const body = await req.json();
    const action = String(body.action || "UPDATE").toUpperCase();
    const todayStr = new Date().toISOString().slice(0, 10);
    const letterheadId = body.letterheadId
      ? String(body.letterheadId).trim()
      : undefined;
    const stage = normalizeLoanStage(existing.status);

    // ─────────────────────────────────────────────────────────────────────
    // APPLICANT / REQUESTER ACTIONS ON PROPOSED LOAN
    // ─────────────────────────────────────────────────────────────────────
    if (action === "REQUESTER_DENY") {
      if (!isApplicant && !isAdminOrManager) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (stage !== "PROPOSED" && stage !== "AWAITING_ESIGN") {
        return NextResponse.json(
          { error: "Only proposed terms awaiting decision can be denied." },
          { status: 400 }
        );
      }
      const note = body.reason
        ? String(body.reason).trim()
        : `Proposal denied & closed by ${ctx.userName}`;
      await prisma.employeeLoan.update({
        where: { id },
        data: {
          status: "CLOSED_BY_REQUESTER",
          employeeDecisionAt: new Date(),
          rejectionReason: note,
          workflowHistoryJson: appendWorkflowHistory(
            existing.workflowHistoryJson,
            {
              stage: "CLOSED_BY_REQUESTER",
              action: `Closed by ${ctx.userName}`,
              actorName: ctx.userName,
              actorRole: ctx.role,
              note,
            }
          ),
        },
      });
      const updated = await loadLoanWithDocs(id, ctx);
      return NextResponse.json({ loan: updated });
    }

    if (action === "REQUESTER_APPROVE") {
      if (!isApplicant && !isAdminOrManager) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (stage !== "PROPOSED" && stage !== "AWAITING_ESIGN") {
        return NextResponse.json(
          { error: "Proposal is no longer awaiting applicant approval." },
          { status: 400 }
        );
      }
      if (stage !== "AWAITING_ESIGN") {
        await prisma.employeeLoan.update({
          where: { id },
          data: {
            status: "AWAITING_ESIGN",
            employeeDecisionAt: new Date(),
            workflowHistoryJson: appendWorkflowHistory(
              existing.workflowHistoryJson,
              {
                stage: "AWAITING_ESIGN",
                action: `Proposal accepted by ${ctx.userName} — Sanction Letter ready for E-Sign`,
                actorName: ctx.userName,
                actorRole: ctx.role,
              }
            ),
          },
        });
      }
      const [updated, sanctionPreview] = await Promise.all([
        loadLoanWithDocs(id, ctx),
        buildSanctionLetterPreviewPayload({ loanId: id, letterheadId }),
      ]);
      return NextResponse.json({ loan: updated, sanctionPreview });
    }

    if (action === "REQUESTER_SIGN_SANCTION") {
      if (!isApplicant && !isAdminOrManager) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (stage !== "PROPOSED" && stage !== "AWAITING_ESIGN") {
        return NextResponse.json(
          { error: "Sanction Letter e-sign is not pending on this loan." },
          { status: 400 }
        );
      }
      const signatureDataUrl = String(body.signatureDataUrl || "").trim();
      const signerName =
        String(body.signerName || ctx.userName || "").trim() || ctx.userName;
      if (!signatureDataUrl.startsWith("data:image/")) {
        return NextResponse.json(
          { error: "A valid electronic signature image is required." },
          { status: 400 }
        );
      }
      if (signatureDataUrl.length > 2 * 1024 * 1024) {
        return NextResponse.json(
          { error: "Signature image is too large." },
          { status: 400 }
        );
      }

      const signedDoc = await signAndSaveSanctionLetterToVault({
        loanId: id,
        signatureDataUrl,
        signerName,
        signerEmail: ctx.userEmail,
        signerRole: ctx.role,
        letterheadId,
      });

      const signedAt = new Date();
      await prisma.employeeLoan.update({
        where: { id },
        data: {
          status: "PENDING_DISBURSEMENT",
          employeeDecisionAt: existing.employeeDecisionAt || signedAt,
          employeeSignedAt: signedAt,
          sanctionDocumentId: signedDoc.id,
          workflowHistoryJson: appendWorkflowHistory(
            existing.workflowHistoryJson,
            {
              stage: "PENDING_DISBURSEMENT",
              action: `Sanction Letter approved & e-signed by ${signerName} (Saved to Vault)`,
              actorName: signerName,
              actorRole: ctx.role,
              note: signedDoc.title,
            }
          ),
        },
      });

      const updated = await loadLoanWithDocs(id, ctx);
      return NextResponse.json({
        loan: updated,
        signedDocument: formatDocSummary(ctx, signedDoc),
      });
    }

    // ─────────────────────────────────────────────────────────────────────
    // ALL REMAINING ACTIONS REQUIRE ADMIN / MANAGER
    // ─────────────────────────────────────────────────────────────────────
    if (!isAdminOrManager) {
      return NextResponse.json(
        { error: "Only Admin or Manager can perform this loan action." },
        { status: 403 }
      );
    }

    // 1. REJECT
    if (action === "REJECT") {
      const reason = body.rejectionReason
        ? String(body.rejectionReason).trim()
        : "Declined by Admin/Manager";
      await prisma.employeeLoan.update({
        where: { id },
        data: {
          status: "REJECTED",
          rejectionReason: reason,
          workflowHistoryJson: appendWorkflowHistory(
            existing.workflowHistoryJson,
            {
              stage: "REJECTED",
              action: `Rejected by ${ctx.userName}`,
              actorName: ctx.userName,
              actorRole: ctx.role,
              note: reason,
            }
          ),
        },
      });
      const updated = await loadLoanWithDocs(id, ctx);
      return NextResponse.json({ loan: updated });
    }

    // 2. PROPOSE (Admin/Manager edits full terms & proposes to requester; requestDate stays locked)
    if (action === "PROPOSE" || action === "APPROVE") {
      if (stage !== "REQUESTED" && stage !== "PROPOSED") {
        return NextResponse.json(
          {
            error:
              "Only REQUESTED or PROPOSED requests can be edited and proposed.",
          },
          { status: 400 }
        );
      }

      const kind =
        body.kind !== undefined
          ? String(body.kind).toUpperCase() === "SALARY_ADVANCE"
            ? "SALARY_ADVANCE"
            : "LOAN"
          : existing.kind;
      const employeeId =
        body.employeeId !== undefined && String(body.employeeId).trim()
          ? String(body.employeeId).trim()
          : existing.employeeId;

      if (employeeId !== existing.employeeId) {
        const scope = await resolveScopedEmployeeIds(ctx);
        if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(employeeId)) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }

      const principalAmount =
        body.principalAmount !== undefined
          ? round2(Number(body.principalAmount))
          : existing.principalAmount;
      if (!Number.isFinite(principalAmount) || principalAmount <= 0) {
        return NextResponse.json(
          { error: "Principal amount > 0 is required." },
          { status: 400 }
        );
      }

      const isInterestFree =
        body.isInterestFree !== undefined
          ? Boolean(body.isInterestFree)
          : existing.isInterestFree;
      const interestRateAnnual = isInterestFree
        ? 0
        : body.interestRateAnnual !== undefined
        ? Number(body.interestRateAnnual)
        : existing.interestRateAnnual;
      const interestType =
        body.interestType !== undefined
          ? String(body.interestType).toUpperCase() === "FLAT"
            ? "FLAT"
            : "REDUCING"
          : existing.interestType;
      const emiInputMode =
        body.emiInputMode !== undefined
          ? String(body.emiInputMode).toUpperCase() === "EMI_AMOUNT"
            ? "EMI_AMOUNT"
            : "TENURE_MONTHS"
          : existing.emiInputMode;
      const tenureMonths =
        body.tenureMonths !== undefined
          ? Number(body.tenureMonths)
          : existing.tenureMonths;
      const monthlyEmiAmount =
        body.monthlyEmiAmount !== undefined
          ? Number(body.monthlyEmiAmount)
          : existing.monthlyEmiAmount;
      const emiStartMonth = normalizeMonthYYYYMM(
        body.emiStartMonth || existing.emiStartMonth
      );

      const amort = computeLoanAmortization({
        principalAmount,
        isInterestFree,
        interestRateAnnual,
        interestType,
        emiInputMode,
        tenureMonths,
        monthlyEmiAmount,
        emiStartMonth,
      });

      const payoutMode = sanitizePayoutMode(
        body.disbursementMode,
        existing.disbursementMode
      );
      const penaltyCfg = sanitizePenaltyConfig(body, amort.isInterestFree, {
        penaltyMode: existing.penaltyMode,
        penaltyPercent: existing.penaltyPercent,
        penaltyFixedAmount: existing.penaltyFixedAmount,
      });
      const closureESign =
        body.closureLetterRequiresESign !== undefined
          ? Boolean(body.closureLetterRequiresESign)
          : existing.closureLetterRequiresESign;

      await prisma.$transaction(async (tx) => {
        await tx.loanEmiInstallment.deleteMany({ where: { loanId: id } });
        await tx.loanEmiInstallment.createMany({
          data: amort.installments.map((ins) => ({
            loanId: id,
            ...ins,
            collectionStatus: "PENDING",
            collectedAmount: 0,
          })),
        });

        await tx.employeeLoan.update({
          where: { id },
          data: {
            kind,
            employeeId,
            title: body.title ? String(body.title).trim() : existing.title,
            purposeNotes:
              body.purposeNotes !== undefined
                ? body.purposeNotes
                  ? String(body.purposeNotes).trim()
                  : null
                : existing.purposeNotes,
            principalAmount: amort.principalAmount,
            isInterestFree: amort.isInterestFree,
            interestRateAnnual: amort.interestRateAnnual,
            interestType: amort.interestType,
            emiInputMode: amort.emiInputMode,
            tenureMonths: amort.tenureMonths,
            monthlyEmiAmount: amort.monthlyEmiAmount,
            totalInterestAmount: amort.totalInterestAmount,
            totalPayableAmount: amort.totalPayableAmount,
            totalPenaltyAmount: 0,
            totalCollectedAmount: 0,
            remainingBalance: amort.totalPayableAmount,
            emiStartMonth: amort.emiStartMonth,
            disbursementMode: payoutMode,
            disbursementDate: null,
            disbursementRef: null,
            penaltyMode: penaltyCfg.penaltyMode,
            penaltyPercent: penaltyCfg.penaltyPercent,
            penaltyFixedAmount: penaltyCfg.penaltyFixedAmount,
            closureLetterRequiresESign: closureESign,
            status: "PROPOSED",
            proposedByName: ctx.userName,
            proposedAt: new Date(),
            rejectionReason: null,
            workflowHistoryJson: appendWorkflowHistory(
              existing.workflowHistoryJson,
              {
                stage: "PROPOSED",
                action: `Proposed terms by ${ctx.userName}`,
                actorName: ctx.userName,
                actorRole: ctx.role,
                note: `${formatINRNote(amort.principalAmount)} • ${
                  amort.tenureMonths
                } EMIs @ ${
                  amort.isInterestFree
                    ? "0% Free"
                    : `${amort.interestRateAnnual}% p.a.`
                } • ${payoutMode}`,
              }
            ),
          },
        });
      });

      const updated = await loadLoanWithDocs(id, ctx);
      return NextResponse.json({ loan: updated, warning: amort.warning });
    }

    // 3. DISBURSE (Admin/Manager records Disbursement Date & UTR after Sanction E-Sign; terms locked)
    if (action === "DISBURSE") {
      if (stage !== "PENDING_DISBURSEMENT") {
        return NextResponse.json(
          {
            error:
              "Loan must be approved & e-signed by applicant before Disbursement.",
          },
          { status: 400 }
        );
      }
      const rawDate = String(body.disbursementDate || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
        return NextResponse.json(
          { error: "Valid Disbursement Date (YYYY-MM-DD) is required." },
          { status: 400 }
        );
      }
      const refStr = body.disbursementRef
        ? String(body.disbursementRef).trim()
        : null;

      await prisma.employeeLoan.update({
        where: { id },
        data: {
          disbursementDate: rawDate,
          disbursementRef: refStr,
          disbursedByName: ctx.userName,
          disbursedAt: new Date(),
          approvedByName: existing.approvedByName || ctx.userName,
          approvedAt: existing.approvedAt || new Date(),
          status: "ACTIVE",
          workflowHistoryJson: appendWorkflowHistory(
            existing.workflowHistoryJson,
            {
              stage: "ACTIVE",
              action: `Disbursed by ${ctx.userName}`,
              actorName: ctx.userName,
              actorRole: ctx.role,
              note: `Date: ${rawDate}${refStr ? ` • UTR/Ref: ${refStr}` : ""}`,
            }
          ),
        },
      });

      const updated = await loadLoanWithDocs(id, ctx);
      return NextResponse.json({ loan: updated });
    }

    // 4. RECORD_EMI (Manual monthly entry: COLLECTED | SKIPPED | PARTIAL | PENDING)
    if (action === "RECORD_EMI") {
      const targetId = body.installmentId ? String(body.installmentId) : "";
      const targetMonth = body.month
        ? normalizeMonthYYYYMM(String(body.month))
        : "";
      const rawStatus = String(body.collectionStatus || "COLLECTED").toUpperCase();
      const nextCollectionStatus = [
        "COLLECTED",
        "SKIPPED",
        "PARTIAL",
        "PENDING",
      ].includes(rawStatus)
        ? rawStatus
        : "COLLECTED";

      const workingRows: RebalanceInstallmentInput[] = existing.installments.map(
        (ins) => ({
          id: ins.id,
          installmentNo: ins.installmentNo,
          month: ins.month,
          dueDate: ins.dueDate,
          scheduledEmi: ins.scheduledEmi,
          principalComponent: ins.principalComponent,
          interestComponent: ins.interestComponent,
          penaltyAmount: ins.penaltyAmount,
          collectionStatus: ins.collectionStatus,
          collectedAmount: ins.collectedAmount,
          collectedDate: ins.collectedDate,
          paymentMethod: ins.paymentMethod,
          referenceNo: ins.referenceNo,
          remarks: ins.remarks,
          recordedByName: ins.recordedByName,
          recordedAt: ins.recordedAt,
        })
      );

      let targetRow = targetId
        ? workingRows.find((r) => r.id === targetId)
        : targetMonth
        ? workingRows.find((r) => normalizeMonthYYYYMM(r.month) === targetMonth)
        : workingRows.find((r) => r.collectionStatus === "PENDING");

      const defaultAmt = targetRow?.scheduledEmi || existing.monthlyEmiAmount;
      const enteredAmt =
        nextCollectionStatus === "SKIPPED" || nextCollectionStatus === "PENDING"
          ? 0
          : body.collectedAmount !== undefined && body.collectedAmount !== ""
          ? Math.max(0, round2(Number(body.collectedAmount)))
          : defaultAmt;

      let computedPenalty = 0;
      if (nextCollectionStatus === "SKIPPED") {
        if (existing.isInterestFree) {
          computedPenalty = 0;
        } else if (
          body.penaltyAmount !== undefined &&
          body.penaltyAmount !== "" &&
          !body.penaltyMode
        ) {
          computedPenalty = Math.max(0, round2(Number(body.penaltyAmount)));
        } else {
          const effPenaltyCfg = sanitizePenaltyConfig(
            body,
            false,
            existing
          );
          computedPenalty = computeMissedEmiPenalty({
            isInterestFree: false,
            baseAmount: defaultAmt,
            penaltyMode: effPenaltyCfg.penaltyMode,
            penaltyPercent: effPenaltyCfg.penaltyPercent,
            penaltyFixedAmount: effPenaltyCfg.penaltyFixedAmount,
          }).penaltyAmount;
        }
      } else if (
        (nextCollectionStatus === "COLLECTED" ||
          nextCollectionStatus === "PARTIAL") &&
        !existing.isInterestFree &&
        body.penaltyAmount !== undefined &&
        body.penaltyAmount !== ""
      ) {
        computedPenalty = Math.max(0, round2(Number(body.penaltyAmount)));
      }

      const patchFields = {
        collectionStatus: nextCollectionStatus,
        collectedAmount: enteredAmt,
        penaltyAmount: computedPenalty,
        collectedDate:
          nextCollectionStatus === "PENDING"
            ? null
            : body.collectedDate
            ? String(body.collectedDate)
            : todayStr,
        paymentMethod:
          nextCollectionStatus === "PENDING"
            ? null
            : nextCollectionStatus === "SKIPPED"
            ? "Not Paid This Month"
            : body.paymentMethod
            ? String(body.paymentMethod).trim()
            : "Salary Deduction",
        referenceNo:
          nextCollectionStatus === "PENDING"
            ? null
            : body.referenceNo
            ? String(body.referenceNo).trim()
            : null,
        remarks:
          nextCollectionStatus === "PENDING"
            ? null
            : body.remarks !== undefined
            ? body.remarks
              ? String(body.remarks).trim()
              : null
            : nextCollectionStatus === "SKIPPED"
            ? existing.isInterestFree
              ? "Not paid this month — schedule shifted without interest"
              : `Not paid this month — interest & penalty (₹${computedPenalty}) applied`
            : null,
        recordedByName:
          nextCollectionStatus === "PENDING" ? null : ctx.userName,
        recordedAt: nextCollectionStatus === "PENDING" ? null : new Date(),
      };

      if (targetRow) {
        Object.assign(targetRow, patchFields);
      } else if (targetMonth) {
        const added: RebalanceInstallmentInput = {
          installmentNo: workingRows.length + 1,
          month: targetMonth,
          dueDate: `${targetMonth}-05`,
          scheduledEmi: existing.monthlyEmiAmount,
          principalComponent: existing.monthlyEmiAmount,
          interestComponent: 0,
          ...patchFields,
        };
        workingRows.push(added);
        targetRow = added;
      } else {
        return NextResponse.json(
          { error: "Installment row or month is required." },
          { status: 400 }
        );
      }

      const closureESignOverride =
        typeof body.closureLetterRequiresESign === "boolean"
          ? body.closureLetterRequiresESign
          : existing.closureLetterRequiresESign;

      const monthLbl = targetRow.month;
      const historyNote =
        nextCollectionStatus === "SKIPPED"
          ? `Month ${monthLbl} marked Not Paid${
              computedPenalty > 0 ? ` (Penalty: ₹${computedPenalty})` : ""
            }`
          : nextCollectionStatus === "PENDING"
          ? `Month ${monthLbl} reset to Pending`
          : `Month ${monthLbl} ${nextCollectionStatus}: ₹${enteredAmt}`;

      const nextHistory = appendWorkflowHistory(existing.workflowHistoryJson, {
        stage: existing.status,
        action: historyNote,
        actorName: ctx.userName,
        actorRole: ctx.role,
      });

      const txRes = await prisma.$transaction(async (tx) => {
        return persistRebalancedLoanTx(tx, existing, workingRows, {
          closureLetterRequiresESign: closureESignOverride,
          nextWorkflowHistoryJson: nextHistory,
          fallbackActiveStatus: "ACTIVE",
        });
      });

      if (txRes.rebalanced.isFullyRepaid && existing.closureLetterAutoIssue) {
        const completedHistory = appendWorkflowHistory(nextHistory, {
          stage: "COMPLETED",
          action: "Loan Completed — Closure & No-Dues Certificate (NOC) issued to Vault",
          actorName: ctx.userName,
          actorRole: ctx.role,
        });
        await prisma.employeeLoan.update({
          where: { id },
          data: { workflowHistoryJson: completedHistory },
        });
        await issueLoanLetterToVault({
          loanId: id,
          docType: "CLOSURE",
          uploadedByName: ctx.userName,
          uploadedByRole: ctx.role,
          overrideRequiresESign: closureESignOverride,
          letterheadId,
        });
      }

      const updated = await loadLoanWithDocs(id, ctx);
      return NextResponse.json({
        loan: updated,
        autoClosedAndIssuedNoc:
          txRes.rebalanced.isFullyRepaid && existing.closureLetterAutoIssue,
      });
    }

    // 5. CLOSE_LOAN (Manual foreclosure / full settlement -> COMPLETED + Closure NOC)
    if (action === "CLOSE_LOAN") {
      const recordFinalPayment = body.recordFinalPayment !== false;
      const closureRemarks = body.closureRemarks
        ? String(body.closureRemarks).trim()
        : "Full & Final Settlement Recorded";
      const closureESignOverride =
        typeof body.closureLetterRequiresESign === "boolean"
          ? body.closureLetterRequiresESign
          : existing.closureLetterRequiresESign;

      await prisma.$transaction(async (tx) => {
        if (recordFinalPayment && existing.remainingBalance > 0.01) {
          const pendingRows = existing.installments.filter(
            (i) => i.collectionStatus === "PENDING"
          );
          if (pendingRows.length > 0) {
            const firstPending = pendingRows[0];
            await tx.loanEmiInstallment.update({
              where: { id: firstPending.id },
              data: {
                collectionStatus: "COLLECTED",
                collectedAmount: existing.remainingBalance,
                collectedDate: todayStr,
                paymentMethod: body.paymentMethod
                  ? String(body.paymentMethod)
                  : "Full & Final Settlement",
                remarks: closureRemarks,
                recordedByName: ctx.userName,
                recordedAt: new Date(),
                closingBalance: 0,
              },
            });
            if (pendingRows.length > 1) {
              await tx.loanEmiInstallment.deleteMany({
                where: { id: { in: pendingRows.slice(1).map((p) => p.id) } },
              });
            }
          } else {
            await tx.loanEmiInstallment.create({
              data: {
                loanId: id,
                installmentNo: existing.installments.length + 1,
                month: normalizeMonthYYYYMM(todayStr),
                dueDate: todayStr,
                openingBalance: existing.remainingBalance,
                scheduledEmi: existing.remainingBalance,
                principalComponent: existing.remainingBalance,
                interestComponent: 0,
                penaltyAmount: 0,
                closingBalance: 0,
                collectionStatus: "COLLECTED",
                collectedAmount: existing.remainingBalance,
                collectedDate: todayStr,
                paymentMethod: body.paymentMethod
                  ? String(body.paymentMethod)
                  : "Full & Final Settlement",
                remarks: closureRemarks,
                recordedByName: ctx.userName,
                recordedAt: new Date(),
              },
            });
          }
        }

        const totalCollected = recordFinalPayment
          ? existing.totalPayableAmount
          : existing.totalCollectedAmount;

        await tx.employeeLoan.update({
          where: { id },
          data: {
            status: "COMPLETED",
            totalCollectedAmount: totalCollected,
            remainingBalance: 0,
            closedAt: new Date(),
            closureRemarks,
            closureLetterRequiresESign: closureESignOverride,
            workflowHistoryJson: appendWorkflowHistory(
              existing.workflowHistoryJson,
              {
                stage: "COMPLETED",
                action: "Settled & Completed — Closure NOC issued to Vault",
                actorName: ctx.userName,
                actorRole: ctx.role,
                note: closureRemarks,
              }
            ),
          },
        });
      });

      if (existing.closureLetterAutoIssue || body.issueLetter !== false) {
        await issueLoanLetterToVault({
          loanId: id,
          docType: "CLOSURE",
          uploadedByName: ctx.userName,
          uploadedByRole: ctx.role,
          overrideRequiresESign: closureESignOverride,
          letterheadId,
        });
      }

      const updated = await loadLoanWithDocs(id, ctx);
      return NextResponse.json({ loan: updated });
    }

    // 6. ISSUE_LETTER
    if (action === "ISSUE_LETTER") {
      const docType =
        String(body.docType || "SANCTION").toUpperCase() === "CLOSURE"
          ? "CLOSURE"
          : "SANCTION";
      await issueLoanLetterToVault({
        loanId: id,
        docType,
        uploadedByName: ctx.userName,
        uploadedByRole: ctx.role,
        overrideRequiresESign:
          typeof body.requiresESign === "boolean"
            ? body.requiresESign
            : undefined,
        letterheadId,
      });
      const updated = await loadLoanWithDocs(id, ctx);
      return NextResponse.json({ loan: updated });
    }

    // 7. UPDATE metadata (never alters requestDate)
    await prisma.employeeLoan.update({
      where: { id },
      data: {
        title: body.title ? String(body.title).trim() : existing.title,
        purposeNotes:
          body.purposeNotes !== undefined
            ? body.purposeNotes
              ? String(body.purposeNotes).trim()
              : null
            : existing.purposeNotes,
        disbursementDate:
          body.disbursementDate !== undefined
            ? body.disbursementDate || null
            : existing.disbursementDate,
        disbursementMode:
          body.disbursementMode !== undefined
            ? sanitizePayoutMode(body.disbursementMode, existing.disbursementMode)
            : existing.disbursementMode,
        disbursementRef:
          body.disbursementRef !== undefined
            ? body.disbursementRef || null
            : existing.disbursementRef,
      },
    });

    const updated = await loadLoanWithDocs(id, ctx);
    return NextResponse.json({ loan: updated });
  } catch (err) {
    console.error("PATCH /api/payroll/loans/[id] error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update loan record.",
      },
      { status: 500 }
    );
  }
}

function formatINRNote(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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
  if (!ctx.isFullAccess && !canWriteAllOnRoute(subAccess)) {
    return NextResponse.json(
      { error: "You do not have permission to delete loan records." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const existing = await prisma.employeeLoan.findUnique({
    where: { id },
    select: { employeeId: true },
  });
  if (existing) {
    const scope = await resolveScopedEmployeeIds(ctx);
    if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(existing.employeeId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }
  await prisma.employeeLoan.delete({ where: { id } }).catch(() => {});
  return NextResponse.json({ ok: true });
}
