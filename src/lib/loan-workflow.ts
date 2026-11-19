import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  appendWorkflowHistory,
  computeMissedEmiPenalty,
  normalizeMonthYYYYMM,
  rebalanceLoanSchedule,
  type RebalanceInstallmentInput,
} from "@/lib/loan-engine";
import { currentMonthISO } from "@/lib/utils";

export interface LoanRebalanceSource {
  id: string;
  principalAmount: number;
  isInterestFree: boolean;
  interestRateAnnual: number;
  interestType: string;
  monthlyEmiAmount: number;
  penaltyMode: string;
  penaltyPercent: number;
  penaltyFixedAmount: number;
  status: string;
  workflowHistoryJson: string;
  installments: Array<{
    id: string;
    installmentNo: number;
    month: string;
    dueDate: string | null;
    scheduledEmi: number;
    principalComponent: number;
    interestComponent: number;
    penaltyAmount: number;
    collectionStatus: string;
    collectedAmount: number;
    collectedDate: string | null;
    paymentMethod: string | null;
    referenceNo: string | null;
    remarks: string | null;
    recordedByName: string | null;
    recordedAt: Date | null;
  }>;
}

export async function persistRebalancedLoanTx(
  tx: Prisma.TransactionClient,
  existing: LoanRebalanceSource,
  workingRows: RebalanceInstallmentInput[],
  options?: {
    closureLetterRequiresESign?: boolean;
    nextWorkflowHistoryJson?: string;
    fallbackActiveStatus?: string;
  }
) {
  const rebalanced = rebalanceLoanSchedule({
    principalAmount: existing.principalAmount,
    isInterestFree: existing.isInterestFree,
    interestRateAnnual: existing.interestRateAnnual,
    interestType: existing.interestType,
    penaltyMode: existing.penaltyMode,
    penaltyPercent: existing.penaltyPercent,
    penaltyFixedAmount: existing.penaltyFixedAmount,
    monthlyEmiAmount: existing.monthlyEmiAmount,
    existingInstallments: workingRows,
  });

  const nextLoanStatus = rebalanced.isFullyRepaid
    ? "COMPLETED"
    : existing.status === "COMPLETED" || existing.status === "CLOSED"
    ? options?.fallbackActiveStatus || "ACTIVE"
    : existing.status;

  const keptIds = new Set(
    rebalanced.installments.map((r) => r.id).filter(Boolean) as string[]
  );
  const toDelete = existing.installments
    .filter((ins) => !keptIds.has(ins.id))
    .map((ins) => ins.id);
  if (toDelete.length > 0) {
    await tx.loanEmiInstallment.deleteMany({
      where: { id: { in: toDelete } },
    });
  }

  for (const r of rebalanced.installments) {
    const dataPayload = {
      installmentNo: r.installmentNo,
      month: r.month,
      dueDate: r.dueDate || `${r.month}-05`,
      openingBalance: r.openingBalance,
      scheduledEmi: r.scheduledEmi,
      principalComponent: r.principalComponent,
      interestComponent: r.interestComponent,
      penaltyAmount: r.penaltyAmount,
      closingBalance: r.closingBalance,
      collectionStatus: r.collectionStatus,
      collectedAmount: r.collectedAmount,
      collectedDate: r.collectedDate || null,
      paymentMethod: r.paymentMethod || null,
      referenceNo: r.referenceNo || null,
      remarks: r.remarks || null,
      recordedByName: r.recordedByName || null,
      recordedAt: r.recordedAt ? new Date(r.recordedAt) : null,
    };
    if (r.id) {
      await tx.loanEmiInstallment.update({
        where: { id: r.id },
        data: dataPayload,
      });
    } else {
      await tx.loanEmiInstallment.create({
        data: { loanId: existing.id, ...dataPayload },
      });
    }
  }

  await tx.employeeLoan.update({
    where: { id: existing.id },
    data: {
      tenureMonths: rebalanced.installments.length,
      totalInterestAmount: rebalanced.totalInterestAmount,
      totalPenaltyAmount: rebalanced.totalPenaltyAmount,
      totalPayableAmount: rebalanced.totalPayableAmount,
      totalCollectedAmount: rebalanced.totalCollectedAmount,
      remainingBalance: rebalanced.remainingBalance,
      status: nextLoanStatus,
      closedAt: rebalanced.isFullyRepaid ? new Date() : null,
      ...(typeof options?.closureLetterRequiresESign === "boolean"
        ? { closureLetterRequiresESign: options.closureLetterRequiresESign }
        : {}),
      ...(options?.nextWorkflowHistoryJson
        ? { workflowHistoryJson: options.nextWorkflowHistoryJson }
        : {}),
    },
  });

  return { rebalanced, nextLoanStatus };
}

/**
 * Automatically adjusts live repayment schedules for ACTIVE loans whenever
 * a scheduled past-month installment (month < current YYYY-MM) remained PENDING.
 */
export async function syncOverdueActiveLoans(loanIds?: string[]) {
  const curMonth = currentMonthISO();
  const activeLoans = await prisma.employeeLoan.findMany({
    where: {
      status: "ACTIVE",
      ...(loanIds && loanIds.length > 0 ? { id: { in: loanIds } } : {}),
    },
    include: {
      installments: {
        orderBy: [{ installmentNo: "asc" }, { month: "asc" }],
      },
    },
  });

  const todayStr = new Date().toISOString().slice(0, 10);

  for (const loan of activeLoans) {
    const overduePending = loan.installments.filter(
      (ins) =>
        ins.collectionStatus === "PENDING" &&
        normalizeMonthYYYYMM(ins.month) < curMonth
    );
    if (overduePending.length === 0) continue;

    const workingRows: RebalanceInstallmentInput[] = loan.installments.map(
      (ins) => {
        const isOverdue =
          ins.collectionStatus === "PENDING" &&
          normalizeMonthYYYYMM(ins.month) < curMonth;
        if (!isOverdue) {
          return { ...ins };
        }
        const penalty = loan.isInterestFree
          ? 0
          : computeMissedEmiPenalty({
              isInterestFree: false,
              baseAmount: ins.scheduledEmi || loan.monthlyEmiAmount,
              penaltyMode: loan.penaltyMode,
              penaltyPercent: loan.penaltyPercent,
              penaltyFixedAmount: loan.penaltyFixedAmount,
            }).penaltyAmount;
        return {
          ...ins,
          collectionStatus: "SKIPPED",
          collectedAmount: 0,
          collectedDate: todayStr,
          paymentMethod: "Auto Unpaid Month",
          penaltyAmount: penalty,
          remarks: loan.isInterestFree
            ? "Unpaid scheduled month — schedule shifted automatically (0% interest)"
            : `Unpaid scheduled month — interest & penalty (₹${penalty}) applied`,
          recordedByName: "System Auto-Sync",
          recordedAt: new Date(),
        };
      }
    );

    const overdueMonthsList = overduePending.map((o) => o.month).join(", ");
    const nextHistory = appendWorkflowHistory(loan.workflowHistoryJson, {
      stage: "ACTIVE",
      action: `Auto-adjusted schedule for unpaid month(s): ${overdueMonthsList}`,
      actorName: "System Auto-Sync",
      actorRole: "SYSTEM",
      note: loan.isInterestFree
        ? "0% interest-free shift applied without charges"
        : `Accrued monthly interest & missed-EMI penalty (${loan.penaltyMode})`,
    });

    await prisma.$transaction(async (tx) => {
      await persistRebalancedLoanTx(tx, loan, workingRows, {
        nextWorkflowHistoryJson: nextHistory,
      });
    });
  }
}
