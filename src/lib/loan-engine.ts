export type LoanKind = "LOAN" | "SALARY_ADVANCE";
export type LoanInterestType = "REDUCING" | "FLAT";
export type LoanEmiInputMode = "TENURE_MONTHS" | "EMI_AMOUNT";
export type LoanPenaltyMode = "NONE" | "PERCENT" | "FIXED" | "LOWER_OF_BOTH";
export type LoanStatus =
  | "REQUESTED"
  | "PENDING"
  | "PROPOSED"
  | "AWAITING_ESIGN"
  | "PENDING_DISBURSEMENT"
  | "APPROVED"
  | "ACTIVE"
  | "COMPLETED"
  | "CLOSED"
  | "CLOSED_BY_REQUESTER"
  | "REJECTED";
export type InstallmentCollectionStatus =
  | "PENDING"
  | "COLLECTED"
  | "SKIPPED"
  | "PARTIAL";

export const PAYOUT_MODES = [
  "Bank (Via IMPS, RTGS or UPI)",
  "Cash",
] as const;

export interface LoanWorkflowHistoryEntry {
  stage: string;
  action: string;
  actorName: string;
  actorRole: string;
  note?: string;
  at: string;
}

export interface ScheduledInstallmentDraft {
  installmentNo: number;
  month: string; // YYYY-MM
  dueDate: string;
  openingBalance: number;
  scheduledEmi: number;
  principalComponent: number;
  interestComponent: number;
  penaltyAmount: number;
  closingBalance: number;
}

export interface LoanAmortizationResult {
  principalAmount: number;
  isInterestFree: boolean;
  interestRateAnnual: number;
  interestType: LoanInterestType;
  emiInputMode: LoanEmiInputMode;
  tenureMonths: number;
  monthlyEmiAmount: number;
  totalInterestAmount: number;
  totalPayableAmount: number;
  emiStartMonth: string;
  installments: ScheduledInstallmentDraft[];
  warning?: string;
}

export function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function normalizeMonthYYYYMM(raw?: string | null): string {
  const s = String(raw || "").trim();
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 7);
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function addMonthsYYYYMM(startMonth: string, offset: number): string {
  const norm = normalizeMonthYYYYMM(startMonth);
  const [yStr, mStr] = norm.split("-");
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || 1;
  const totalMonths = y * 12 + (m - 1) + offset;
  const ny = Math.floor(totalMonths / 12);
  const nm = ((totalMonths % 12) + 12) % 12 + 1;
  return `${ny}-${String(nm).padStart(2, "0")}`;
}

export function formatMonthLabel(ym: string): string {
  const norm = normalizeMonthYYYYMM(ym);
  const [yStr, mStr] = norm.split("-");
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1));
  return d.toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatINR(amount: number): string {
  const num = round2(Number(amount || 0));
  return `₹${num.toLocaleString("en-IN", {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function computeLoanAmortization(input: {
  principalAmount: number;
  isInterestFree?: boolean;
  interestRateAnnual?: number;
  interestType?: LoanInterestType | string;
  emiInputMode?: LoanEmiInputMode | string;
  tenureMonths?: number;
  monthlyEmiAmount?: number;
  emiStartMonth?: string;
}): LoanAmortizationResult {
  const P = Math.max(0, round2(Number(input.principalAmount || 0)));
  const isFree =
    Boolean(input.isInterestFree) || Number(input.interestRateAnnual || 0) <= 0;
  const rate = isFree
    ? 0
    : Math.max(0, Math.min(60, round2(Number(input.interestRateAnnual || 0))));
  const interestType: LoanInterestType =
    String(input.interestType || "REDUCING").toUpperCase() === "FLAT"
      ? "FLAT"
      : "REDUCING";
  const emiInputMode: LoanEmiInputMode =
    String(input.emiInputMode || "TENURE_MONTHS").toUpperCase() === "EMI_AMOUNT"
      ? "EMI_AMOUNT"
      : "TENURE_MONTHS";
  const emiStartMonth = normalizeMonthYYYYMM(input.emiStartMonth);

  if (P <= 0) {
    return {
      principalAmount: 0,
      isInterestFree: true,
      interestRateAnnual: 0,
      interestType,
      emiInputMode,
      tenureMonths: 1,
      monthlyEmiAmount: 0,
      totalInterestAmount: 0,
      totalPayableAmount: 0,
      emiStartMonth,
      installments: [
        {
          installmentNo: 1,
          month: emiStartMonth,
          dueDate: `${emiStartMonth}-05`,
          openingBalance: 0,
          scheduledEmi: 0,
          principalComponent: 0,
          interestComponent: 0,
          penaltyAmount: 0,
          closingBalance: 0,
        },
      ],
    };
  }

  // Case 1: Interest-Free (0%)
  if (isFree || rate <= 0) {
    let n = 1;
    let baseEmi = P;
    if (emiInputMode === "EMI_AMOUNT") {
      baseEmi = Math.max(1, Math.min(P, round2(Number(input.monthlyEmiAmount || P))));
      n = Math.max(1, Math.min(240, Math.ceil(P / baseEmi)));
    } else {
      n = Math.max(1, Math.min(240, Math.round(Number(input.tenureMonths || 1))));
      baseEmi = round2(P / n);
    }

    const installments: ScheduledInstallmentDraft[] = [];
    let bal = P;
    for (let i = 0; i < n; i++) {
      const month = addMonthsYYYYMM(emiStartMonth, i);
      const isLast = i === n - 1;
      const prin = isLast ? round2(bal) : Math.min(round2(bal), baseEmi);
      const nextBal = Math.max(0, round2(bal - prin));
      installments.push({
        installmentNo: i + 1,
        month,
        dueDate: `${month}-05`,
        openingBalance: round2(bal),
        scheduledEmi: prin,
        principalComponent: prin,
        interestComponent: 0,
        penaltyAmount: 0,
        closingBalance: nextBal,
      });
      bal = nextBal;
      if (bal <= 0.005) break;
    }

    return {
      principalAmount: P,
      isInterestFree: true,
      interestRateAnnual: 0,
      interestType,
      emiInputMode,
      tenureMonths: installments.length,
      monthlyEmiAmount: installments[0]?.scheduledEmi || baseEmi,
      totalInterestAmount: 0,
      totalPayableAmount: P,
      emiStartMonth,
      installments,
    };
  }

  // Case 2: Flat Rate Interest
  if (interestType === "FLAT") {
    let warning: string | undefined;
    let n = 1;
    let totalInterest = 0;
    let totalPayable = P;
    let emi = P;

    if (emiInputMode === "EMI_AMOUNT") {
      const monthlyFlatInterest = round2((P * (rate / 100)) / 12);
      let enteredEmi = round2(Number(input.monthlyEmiAmount || 0));
      const minSensibleEmi = round2(monthlyFlatInterest + Math.max(100, P / 60));
      if (enteredEmi <= monthlyFlatInterest) {
        warning = `Entered EMI must exceed monthly flat interest (${formatINR(
          monthlyFlatInterest
        )}). Adjusted automatically to ${formatINR(minSensibleEmi)}.`;
        enteredEmi = minSensibleEmi;
      }
      const monthlyPrincipal = enteredEmi - monthlyFlatInterest;
      n = Math.max(1, Math.min(240, Math.ceil(P / monthlyPrincipal)));
      totalInterest = round2(P * (rate / 100) * (n / 12));
      totalPayable = round2(P + totalInterest);
      emi = round2(totalPayable / n);
    } else {
      n = Math.max(1, Math.min(240, Math.round(Number(input.tenureMonths || 1))));
      totalInterest = round2(P * (rate / 100) * (n / 12));
      totalPayable = round2(P + totalInterest);
      emi = round2(totalPayable / n);
    }

    const installments: ScheduledInstallmentDraft[] = [];
    let remPayable = totalPayable;
    let remPrincipal = P;
    let remInterest = totalInterest;
    const perMonthInt = round2(totalInterest / n);

    for (let i = 0; i < n; i++) {
      const month = addMonthsYYYYMM(emiStartMonth, i);
      const isLast = i === n - 1;
      const interest = isLast ? round2(remInterest) : Math.min(remInterest, perMonthInt);
      const scheduledEmi = isLast ? round2(remPayable) : emi;
      const principal = isLast
        ? round2(remPrincipal)
        : Math.max(0, round2(scheduledEmi - interest));
      const opening = round2(remPrincipal);
      remInterest = Math.max(0, round2(remInterest - interest));
      remPrincipal = Math.max(0, round2(remPrincipal - principal));
      remPayable = Math.max(0, round2(remPayable - scheduledEmi));

      installments.push({
        installmentNo: i + 1,
        month,
        dueDate: `${month}-05`,
        openingBalance: opening,
        scheduledEmi,
        principalComponent: principal,
        interestComponent: interest,
        penaltyAmount: 0,
        closingBalance: round2(remPrincipal),
      });
    }

    return {
      principalAmount: P,
      isInterestFree: false,
      interestRateAnnual: rate,
      interestType: "FLAT",
      emiInputMode,
      tenureMonths: installments.length,
      monthlyEmiAmount: installments[0]?.scheduledEmi || emi,
      totalInterestAmount: totalInterest,
      totalPayableAmount: totalPayable,
      emiStartMonth,
      installments,
      warning,
    };
  }

  // Case 3: Reducing Balance Interest (standard bank amortization)
  const r = rate / 12 / 100;
  let warning: string | undefined;
  let targetEmi = P;
  let maxMonths = 240;

  if (emiInputMode === "EMI_AMOUNT") {
    const firstMonthInterest = round2(P * r);
    let enteredEmi = round2(Number(input.monthlyEmiAmount || 0));
    const minSensibleEmi = round2(firstMonthInterest + Math.max(100, P / 60));
    if (enteredEmi <= firstMonthInterest) {
      warning = `Entered EMI must exceed first-month interest (${formatINR(
        firstMonthInterest
      )}). Adjusted automatically to ${formatINR(minSensibleEmi)}.`;
      enteredEmi = minSensibleEmi;
    }
    targetEmi = enteredEmi;
  } else {
    const n = Math.max(1, Math.min(240, Math.round(Number(input.tenureMonths || 1))));
    maxMonths = n;
    const pow = Math.pow(1 + r, n);
    targetEmi = round2((P * r * pow) / (pow - 1));
  }

  const rawSteps: Array<{
    month: string;
    openingPrincipal: number;
    principal: number;
    interest: number;
    scheduledEmi: number;
    closingPrincipal: number;
  }> = [];
  let remPrin = P;
  let totalInt = 0;

  for (let i = 0; i < 240 && remPrin > 0.005; i++) {
    const month = addMonthsYYYYMM(emiStartMonth, i);
    const openingPrincipal = round2(remPrin);
    const interest = round2(openingPrincipal * r);
    const isTenureFinal =
      emiInputMode === "TENURE_MONTHS" && i === maxMonths - 1;
    let principal = 0;
    let scheduledEmi = 0;

    if (isTenureFinal || openingPrincipal + interest <= targetEmi + 0.02) {
      principal = round2(openingPrincipal);
      scheduledEmi = round2(principal + interest);
    } else {
      principal = Math.max(0.01, round2(targetEmi - interest));
      if (principal > openingPrincipal) {
        principal = round2(openingPrincipal);
        scheduledEmi = round2(principal + interest);
      } else {
        scheduledEmi = targetEmi;
      }
    }

    remPrin = Math.max(0, round2(openingPrincipal - principal));
    totalInt = round2(totalInt + interest);
    rawSteps.push({
      month,
      openingPrincipal,
      principal,
      interest,
      scheduledEmi,
      closingPrincipal: remPrin,
    });
  }

  const totalPayable = round2(P + totalInt);
  const installments: ScheduledInstallmentDraft[] = rawSteps.map((s, idx) => ({
    installmentNo: idx + 1,
    month: s.month,
    dueDate: `${s.month}-05`,
    openingBalance: s.openingPrincipal,
    scheduledEmi: s.scheduledEmi,
    principalComponent: s.principal,
    interestComponent: s.interest,
    penaltyAmount: 0,
    closingBalance: s.closingPrincipal,
  }));

  return {
    principalAmount: P,
    isInterestFree: false,
    interestRateAnnual: rate,
    interestType: "REDUCING",
    emiInputMode,
    tenureMonths: installments.length,
    monthlyEmiAmount: installments[0]?.scheduledEmi || targetEmi,
    totalInterestAmount: totalInt,
    totalPayableAmount: totalPayable,
    emiStartMonth,
    installments,
    warning,
  };
}

export function computeMissedEmiPenalty(params: {
  isInterestFree: boolean;
  baseAmount: number;
  penaltyMode?: string | null;
  penaltyPercent?: number | null;
  penaltyFixedAmount?: number | null;
}): {
  penaltyAmount: number;
  percentComponent: number;
  fixedComponent: number;
} {
  if (params.isInterestFree || params.baseAmount <= 0) {
    return { penaltyAmount: 0, percentComponent: 0, fixedComponent: 0 };
  }
  const base = Math.max(0, round2(Number(params.baseAmount || 0)));
  const pct = Math.max(0, round2(Number(params.penaltyPercent || 0)));
  const fixedComponent = Math.max(
    0,
    round2(Number(params.penaltyFixedAmount || 0))
  );
  const percentComponent = round2((base * pct) / 100);
  const mode = String(params.penaltyMode || "NONE").toUpperCase();

  let penaltyAmount = 0;
  if (mode === "PERCENT") {
    penaltyAmount = percentComponent;
  } else if (mode === "FIXED") {
    penaltyAmount = fixedComponent;
  } else if (mode === "LOWER_OF_BOTH") {
    penaltyAmount = round2(Math.min(percentComponent, fixedComponent));
  }
  return { penaltyAmount, percentComponent, fixedComponent };
}

export function normalizeLoanStage(raw?: string | null): LoanStatus {
  const upper = String(raw || "REQUESTED").trim().toUpperCase();
  switch (upper) {
    case "PENDING":
      return "REQUESTED";
    case "APPROVED":
      return "PENDING_DISBURSEMENT";
    case "CLOSED":
      return "COMPLETED";
    case "REQUESTED":
    case "PROPOSED":
    case "AWAITING_ESIGN":
    case "PENDING_DISBURSEMENT":
    case "ACTIVE":
    case "COMPLETED":
    case "CLOSED_BY_REQUESTER":
    case "REJECTED":
      return upper as LoanStatus;
    default:
      return "REQUESTED";
  }
}

export function parseWorkflowHistory(
  rawJson?: string | null
): LoanWorkflowHistoryEntry[] {
  if (!rawJson) return [];
  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => x && typeof x === "object")
      .map((x) => ({
        stage: String(x.stage || ""),
        action: String(x.action || ""),
        actorName: String(x.actorName || "System"),
        actorRole: String(x.actorRole || "SYSTEM"),
        note: x.note ? String(x.note) : undefined,
        at: String(x.at || new Date().toISOString()),
      }));
  } catch {
    return [];
  }
}

export function appendWorkflowHistory(
  existingJson: string | null | undefined,
  entry: {
    stage: string;
    action: string;
    actorName: string;
    actorRole: string;
    note?: string;
    at?: string;
  }
): string {
  const list = parseWorkflowHistory(existingJson);
  list.push({
    stage: entry.stage,
    action: entry.action,
    actorName: entry.actorName,
    actorRole: entry.actorRole,
    ...(entry.note ? { note: entry.note } : {}),
    at: entry.at || new Date().toISOString(),
  });
  return JSON.stringify(list);
}

export interface RebalanceInstallmentInput {
  id?: string;
  installmentNo: number;
  month: string;
  dueDate?: string | null;
  scheduledEmi: number;
  principalComponent: number;
  interestComponent: number;
  penaltyAmount?: number | null;
  collectionStatus: InstallmentCollectionStatus | string;
  collectedAmount: number;
  collectedDate?: string | null;
  paymentMethod?: string | null;
  referenceNo?: string | null;
  remarks?: string | null;
  recordedByName?: string | null;
  recordedAt?: Date | string | null;
}

export interface RebalancedInstallmentRow extends RebalanceInstallmentInput {
  openingBalance: number;
  closingBalance: number;
  penaltyAmount: number;
  collectionStatus: InstallmentCollectionStatus;
}

/**
 * Recomputes running principal/interest/penalty balances across recorded
 * (COLLECTED / SKIPPED / PARTIAL) installments and automatically re-projects
 * remaining PENDING months like a live bank statement until balance hits 0.
 *
 * - Interest-Free loans shift unpaid/skipped months cleanly with ₹0 interest & ₹0 penalty.
 * - Interest-Bearing loans accrue monthly interest & configured missed-EMI penalty
 *   (%, fixed ₹, or lower of both) and re-amortize future months automatically.
 */
export function rebalanceLoanSchedule(params: {
  principalAmount?: number;
  totalPayableAmount?: number;
  isInterestFree?: boolean;
  interestRateAnnual?: number;
  interestType?: LoanInterestType | string;
  penaltyMode?: LoanPenaltyMode | string | null;
  penaltyPercent?: number | null;
  penaltyFixedAmount?: number | null;
  monthlyEmiAmount: number;
  existingInstallments: RebalanceInstallmentInput[];
}): {
  installments: RebalancedInstallmentRow[];
  totalInterestAmount: number;
  totalPenaltyAmount: number;
  totalPayableAmount: number;
  totalCollectedAmount: number;
  remainingBalance: number;
  isFullyRepaid: boolean;
} {
  const principalAmt = Math.max(
    0,
    round2(Number(params.principalAmount ?? params.totalPayableAmount ?? 0))
  );
  const rate = Math.max(0, round2(Number(params.interestRateAnnual || 0)));
  const isFree = Boolean(params.isInterestFree) || rate <= 0;
  const interestType: LoanInterestType =
    String(params.interestType || "REDUCING").toUpperCase() === "FLAT"
      ? "FLAT"
      : "REDUCING";
  const fallbackEmi = Math.max(
    100,
    round2(params.monthlyEmiAmount || principalAmt || 100)
  );

  const sorted = [...params.existingInstallments].sort((a, b) => {
    const cmp = normalizeMonthYYYYMM(a.month).localeCompare(
      normalizeMonthYYYYMM(b.month)
    );
    if (cmp !== 0) return cmp;
    return a.installmentNo - b.installmentNo;
  });

  const existingPending = sorted.filter(
    (r) => String(r.collectionStatus || "PENDING").toUpperCase() === "PENDING"
  );

  // Branch A: Interest-Free (0% interest, 0% penalty, pure principal balance shift)
  if (isFree) {
    const totalPayable = principalAmt;
    const recorded: RebalancedInstallmentRow[] = [];
    let runningBal = totalPayable;
    let totalCollected = 0;

    for (const row of sorted) {
      const st = String(row.collectionStatus || "PENDING").toUpperCase();
      if (st === "PENDING") continue;

      const statusNormalized: InstallmentCollectionStatus =
        st === "COLLECTED"
          ? "COLLECTED"
          : st === "SKIPPED"
          ? "SKIPPED"
          : st === "PARTIAL"
          ? "PARTIAL"
          : "PENDING";

      const collected =
        statusNormalized === "SKIPPED"
          ? 0
          : Math.max(0, round2(Number(row.collectedAmount || 0)));

      const opening = round2(runningBal);
      const closing = Math.max(0, round2(opening - collected));
      runningBal = closing;
      totalCollected = round2(totalCollected + collected);

      recorded.push({
        ...row,
        collectionStatus: statusNormalized,
        collectedAmount: collected,
        openingBalance: opening,
        principalComponent: collected,
        interestComponent: 0,
        penaltyAmount: 0,
        closingBalance: closing,
      });
    }

    const remainingBalance = Math.max(0, round2(runningBal));
    if (remainingBalance <= 0.01) {
      return {
        installments: recorded.map((r, i) => ({ ...r, installmentNo: i + 1 })),
        totalInterestAmount: 0,
        totalPenaltyAmount: 0,
        totalPayableAmount: totalCollected,
        totalCollectedAmount: totalCollected,
        remainingBalance: 0,
        isFullyRepaid: true,
      };
    }

    const recordedMonths = new Set(
      recorded.map((r) => normalizeMonthYYYYMM(r.month))
    );
    const candidateMonths: string[] = [];
    for (const p of existingPending) {
      const ym = normalizeMonthYYYYMM(p.month);
      if (!recordedMonths.has(ym) && !candidateMonths.includes(ym)) {
        candidateMonths.push(ym);
      }
    }

    const lastKnownMonth =
      candidateMonths[candidateMonths.length - 1] ||
      recorded[recorded.length - 1]?.month ||
      normalizeMonthYYYYMM();

    const projectedPending: RebalancedInstallmentRow[] = [];
    let projRem = remainingBalance;
    let extraOffset = 1;
    let safety = 0;

    while (projRem > 0.01 && safety < 240) {
      safety++;
      let targetMonth = candidateMonths[projectedPending.length];
      if (!targetMonth) {
        targetMonth = addMonthsYYYYMM(lastKnownMonth, extraOffset);
        while (recordedMonths.has(targetMonth)) {
          extraOffset++;
          targetMonth = addMonthsYYYYMM(lastKnownMonth, extraOffset);
        }
        extraOffset++;
      }

      const matchedExisting = existingPending.find(
        (p) => normalizeMonthYYYYMM(p.month) === targetMonth
      );
      const refEmi =
        matchedExisting && matchedExisting.scheduledEmi > 0
          ? round2(matchedExisting.scheduledEmi)
          : fallbackEmi;

      const scheduled = projRem <= refEmi + 0.5 ? round2(projRem) : refEmi;
      const opening = round2(projRem);
      const closing = Math.max(0, round2(opening - scheduled));
      projRem = closing;

      projectedPending.push({
        id: matchedExisting?.id,
        installmentNo: 0,
        month: targetMonth,
        dueDate: matchedExisting?.dueDate || `${targetMonth}-05`,
        openingBalance: opening,
        scheduledEmi: scheduled,
        principalComponent: scheduled,
        interestComponent: 0,
        penaltyAmount: 0,
        closingBalance: closing,
        collectionStatus: "PENDING",
        collectedAmount: 0,
        collectedDate: null,
        paymentMethod: null,
        referenceNo: null,
        remarks: matchedExisting?.remarks || null,
        recordedByName: null,
        recordedAt: null,
      });
    }

    const merged = [...recorded, ...projectedPending]
      .sort((a, b) =>
        normalizeMonthYYYYMM(a.month).localeCompare(
          normalizeMonthYYYYMM(b.month)
        )
      )
      .map((r, idx) => ({
        ...r,
        installmentNo: idx + 1,
      }));

    return {
      installments: merged,
      totalInterestAmount: 0,
      totalPenaltyAmount: 0,
      totalPayableAmount: round2(totalCollected + remainingBalance),
      totalCollectedAmount: totalCollected,
      remainingBalance,
      isFullyRepaid: false,
    };
  }

  // Branch B: Interest-Bearing (accrues monthly interest + missed-EMI penalty)
  const r = rate / 12 / 100;
  const flatMonthlyInt = round2((principalAmt * (rate / 100)) / 12);
  const recorded: RebalancedInstallmentRow[] = [];
  let runningPrincipal = principalAmt;
  let totalCollected = 0;
  let totalInterest = 0;
  let totalPenalty = 0;

  for (const row of sorted) {
    const st = String(row.collectionStatus || "PENDING").toUpperCase();
    if (st === "PENDING") continue;

    const statusNormalized: InstallmentCollectionStatus =
      st === "COLLECTED"
        ? "COLLECTED"
        : st === "SKIPPED"
        ? "SKIPPED"
        : st === "PARTIAL"
        ? "PARTIAL"
        : "PENDING";

    const opening = round2(runningPrincipal);
    const monthInterest =
      opening <= 0.005
        ? 0
        : interestType === "FLAT"
        ? flatMonthlyInt
        : round2(opening * r);

    const collected =
      statusNormalized === "SKIPPED"
        ? 0
        : Math.max(0, round2(Number(row.collectedAmount || 0)));

    let penalty = 0;
    if (statusNormalized === "SKIPPED") {
      if (row.penaltyAmount !== undefined && row.penaltyAmount !== null) {
        penalty = Math.max(0, round2(Number(row.penaltyAmount)));
      } else {
        penalty = computeMissedEmiPenalty({
          isInterestFree: false,
          baseAmount: row.scheduledEmi || fallbackEmi,
          penaltyMode: params.penaltyMode,
          penaltyPercent: params.penaltyPercent,
          penaltyFixedAmount: params.penaltyFixedAmount,
        }).penaltyAmount;
      }
    } else {
      penalty = Math.max(0, round2(Number(row.penaltyAmount || 0)));
    }

    const totalDueThisMonth = round2(opening + monthInterest + penalty);
    const closing = Math.max(0, round2(totalDueThisMonth - collected));
    const principalPaid =
      statusNormalized === "SKIPPED"
        ? 0
        : closing === 0
        ? opening
        : Math.max(0, round2(collected - monthInterest - penalty));

    runningPrincipal = closing;
    totalCollected = round2(totalCollected + collected);
    totalInterest = round2(totalInterest + monthInterest);
    totalPenalty = round2(totalPenalty + penalty);

    recorded.push({
      ...row,
      collectionStatus: statusNormalized,
      collectedAmount: collected,
      openingBalance: opening,
      principalComponent: principalPaid,
      interestComponent: monthInterest,
      penaltyAmount: penalty,
      closingBalance: closing,
    });
  }

  if (runningPrincipal <= 0.01) {
    const finalRows = recorded.map((rRow, i) => ({
      ...rRow,
      installmentNo: i + 1,
    }));
    return {
      installments: finalRows,
      totalInterestAmount: totalInterest,
      totalPenaltyAmount: totalPenalty,
      totalPayableAmount: totalCollected,
      totalCollectedAmount: totalCollected,
      remainingBalance: 0,
      isFullyRepaid: true,
    };
  }

  const recordedMonths = new Set(
    recorded.map((row) => normalizeMonthYYYYMM(row.month))
  );
  const candidateMonths: string[] = [];
  for (const p of existingPending) {
    const ym = normalizeMonthYYYYMM(p.month);
    if (!recordedMonths.has(ym) && !candidateMonths.includes(ym)) {
      candidateMonths.push(ym);
    }
  }

  const lastKnownMonth =
    candidateMonths[candidateMonths.length - 1] ||
    recorded[recorded.length - 1]?.month ||
    normalizeMonthYYYYMM();

  const firstFutureInt =
    interestType === "FLAT" ? flatMonthlyInt : round2(runningPrincipal * r);
  const minSensibleEmi = round2(
    firstFutureInt + Math.max(100, principalAmt / 60)
  );
  const targetEmi = Math.max(fallbackEmi, minSensibleEmi);

  const projectedPending: RebalancedInstallmentRow[] = [];
  let projPrin = runningPrincipal;
  let extraOffset = 1;
  let safety = 0;

  while (projPrin > 0.01 && safety < 240) {
    safety++;
    let targetMonth = candidateMonths[projectedPending.length];
    if (!targetMonth) {
      targetMonth = addMonthsYYYYMM(lastKnownMonth, extraOffset);
      while (recordedMonths.has(targetMonth)) {
        extraOffset++;
        targetMonth = addMonthsYYYYMM(lastKnownMonth, extraOffset);
      }
      extraOffset++;
    }

    const matchedExisting = existingPending.find(
      (p) => normalizeMonthYYYYMM(p.month) === targetMonth
    );

    const opening = round2(projPrin);
    let interest = 0;
    let principal = 0;
    let scheduled = 0;

    if (interestType === "FLAT") {
      const typicalPrincipalPart = Math.max(
        1,
        round2(targetEmi - flatMonthlyInt)
      );
      if (opening <= typicalPrincipalPart + 0.02) {
        principal = opening;
        interest =
          opening >= typicalPrincipalPart * 0.9
            ? flatMonthlyInt
            : round2(flatMonthlyInt * (opening / typicalPrincipalPart));
        scheduled = round2(principal + interest);
      } else {
        interest = flatMonthlyInt;
        principal = typicalPrincipalPart;
        scheduled = targetEmi;
      }
    } else {
      interest = round2(opening * r);
      if (opening + interest <= targetEmi + 0.02) {
        principal = opening;
        scheduled = round2(principal + interest);
      } else {
        principal = Math.max(0.01, round2(targetEmi - interest));
        if (principal > opening) {
          principal = opening;
          scheduled = round2(principal + interest);
        } else {
          scheduled = targetEmi;
        }
      }
    }

    const closing = Math.max(0, round2(opening - principal));
    projPrin = closing;
    totalInterest = round2(totalInterest + interest);

    projectedPending.push({
      id: matchedExisting?.id,
      installmentNo: 0,
      month: targetMonth,
      dueDate: matchedExisting?.dueDate || `${targetMonth}-05`,
      openingBalance: opening,
      scheduledEmi: scheduled,
      principalComponent: principal,
      interestComponent: interest,
      penaltyAmount: 0,
      closingBalance: closing,
      collectionStatus: "PENDING",
      collectedAmount: 0,
      collectedDate: null,
      paymentMethod: null,
      referenceNo: null,
      remarks: matchedExisting?.remarks || null,
      recordedByName: null,
      recordedAt: null,
    });
  }

  const remainingBalance = round2(
    projectedPending.reduce((sum, row) => sum + row.scheduledEmi, 0)
  );
  const totalPayable = round2(totalCollected + remainingBalance);

  const merged = [...recorded, ...projectedPending]
    .sort((a, b) =>
      normalizeMonthYYYYMM(a.month).localeCompare(normalizeMonthYYYYMM(b.month))
    )
    .map((row, idx) => ({
      ...row,
      installmentNo: idx + 1,
    }));

  return {
    installments: merged,
    totalInterestAmount: totalInterest,
    totalPenaltyAmount: totalPenalty,
    totalPayableAmount: totalPayable,
    totalCollectedAmount: totalCollected,
    remainingBalance,
    isFullyRepaid: false,
  };
}

export const rebalanceInstallmentsAfterManualUpdate = rebalanceLoanSchedule;
