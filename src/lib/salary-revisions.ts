export type SalaryRevisionType = "INCREMENT" | "DECREMENT" | "ADJUSTMENT";
export type SalaryChangeMode = "PERCENT" | "AMOUNT" | "SET_NEW";

export interface SalaryRevisionRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  empCode: string;
  department: string;
  designation: string;
  revisionType: SalaryRevisionType;
  changeMode: SalaryChangeMode;
  changeValue: number;
  previousMonthlySalary: number;
  newMonthlySalary: number;
  deltaAmount: number;
  deltaPercent: number;
  previousAnnualCtc: number;
  newAnnualCtc: number;
  previousDesignation: string;
  newDesignation: string;
  previousDepartment: string;
  newDepartment: string;
  effectiveDate: string;
  reason: string;
  notes: string;
  appliedBy: string;
  appliedByRole: string;
  createdAt: string;
}

export interface CalculateSalaryRevisionInput {
  currentMonthlySalary: number;
  revisionType: SalaryRevisionType;
  changeMode: SalaryChangeMode;
  changeValue: number;
}

export interface CalculateSalaryRevisionResult {
  newMonthlySalary: number;
  deltaAmount: number;
  deltaPercent: number;
  previousAnnualCtc: number;
  newAnnualCtc: number;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function safeNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeRevisionType(raw: unknown): SalaryRevisionType {
  const upper = String(raw || "").trim().toUpperCase();
  if (upper === "DECREMENT") return "DECREMENT";
  if (upper === "ADJUSTMENT") return "ADJUSTMENT";
  return "INCREMENT";
}

export function normalizeChangeMode(raw: unknown): SalaryChangeMode {
  const upper = String(raw || "").trim().toUpperCase();
  if (upper === "AMOUNT") return "AMOUNT";
  if (upper === "SET_NEW") return "SET_NEW";
  return "PERCENT";
}

/**
 * Pure salary revision calculation helper.
 * Clamps the resulting monthly salary to >= 0 and rounds all currency/percent figures cleanly.
 */
export function calculateSalaryRevision(
  input: CalculateSalaryRevisionInput
): CalculateSalaryRevisionResult {
  const current = Math.max(0, round2(safeNumber(input.currentMonthlySalary, 0)));
  const val = safeNumber(input.changeValue, 0);
  const revisionType = normalizeRevisionType(input.revisionType);
  const changeMode = normalizeChangeMode(input.changeMode);

  let rawNew = current;

  if (changeMode === "SET_NEW") {
    rawNew = Math.max(0, val);
  } else if (changeMode === "PERCENT") {
    if (revisionType === "INCREMENT") {
      rawNew = current * (1 + Math.abs(val) / 100);
    } else if (revisionType === "DECREMENT") {
      rawNew = current * (1 - Math.abs(val) / 100);
    } else {
      rawNew = current * (1 + val / 100);
    }
  } else {
    // AMOUNT
    if (revisionType === "INCREMENT") {
      rawNew = current + Math.abs(val);
    } else if (revisionType === "DECREMENT") {
      rawNew = current - Math.abs(val);
    } else {
      rawNew = current + val;
    }
  }

  const newMonthlySalary = Math.max(0, round2(rawNew));
  const deltaAmount = round2(newMonthlySalary - current);
  const deltaPercent =
    current > 0
      ? round2((deltaAmount / current) * 100)
      : newMonthlySalary > 0
      ? 100
      : 0;
  const previousAnnualCtc = round2(current * 12);
  const newAnnualCtc = round2(newMonthlySalary * 12);

  return {
    newMonthlySalary,
    deltaAmount,
    deltaPercent,
    previousAnnualCtc,
    newAnnualCtc,
  };
}

export interface HrRecordLikeForRevision {
  id: string;
  employeeId?: string | null;
  title?: string | null;
  subtitle?: string | null;
  amount?: number | null;
  date?: string | null;
  metaJson?: string | null;
  createdAt?: Date | string | null;
  employee?: {
    id: string;
    name: string;
    empCode: string;
    department: string;
    designation: string;
  } | null;
}

export function parseSalaryRevision(
  hrRecord: HrRecordLikeForRevision
): SalaryRevisionRecord {
  let meta: Record<string, unknown> = {};
  if (hrRecord.metaJson) {
    try {
      const parsed = JSON.parse(hrRecord.metaJson);
      if (parsed && typeof parsed === "object") {
        meta = parsed as Record<string, unknown>;
      }
    } catch {
      meta = {};
    }
  }

  const previousMonthlySalary = Math.max(
    0,
    round2(safeNumber(meta.previousMonthlySalary, 0))
  );
  const newMonthlySalary = Math.max(
    0,
    round2(
      safeNumber(
        meta.newMonthlySalary,
        hrRecord.amount !== null && hrRecord.amount !== undefined
          ? hrRecord.amount
          : previousMonthlySalary
      )
    )
  );
  const deltaAmount =
    meta.deltaAmount !== undefined
      ? round2(safeNumber(meta.deltaAmount, newMonthlySalary - previousMonthlySalary))
      : round2(newMonthlySalary - previousMonthlySalary);
  const deltaPercent =
    meta.deltaPercent !== undefined
      ? round2(safeNumber(meta.deltaPercent, 0))
      : previousMonthlySalary > 0
      ? round2((deltaAmount / previousMonthlySalary) * 100)
      : newMonthlySalary > 0
      ? 100
      : 0;
  const previousAnnualCtc =
    meta.previousAnnualCtc !== undefined
      ? round2(safeNumber(meta.previousAnnualCtc, previousMonthlySalary * 12))
      : round2(previousMonthlySalary * 12);
  const newAnnualCtc =
    meta.newAnnualCtc !== undefined
      ? round2(safeNumber(meta.newAnnualCtc, newMonthlySalary * 12))
      : round2(newMonthlySalary * 12);

  const employeeId = String(
    hrRecord.employeeId || meta.employeeId || hrRecord.employee?.id || ""
  );
  const employeeName = String(
    meta.employeeName || hrRecord.employee?.name || "Employee"
  );
  const empCode = String(meta.empCode || hrRecord.employee?.empCode || "");
  const previousDepartment = String(
    meta.previousDepartment ||
      meta.department ||
      hrRecord.employee?.department ||
      ""
  );
  const newDepartment = String(
    meta.newDepartment || previousDepartment || hrRecord.employee?.department || ""
  );
  const previousDesignation = String(
    meta.previousDesignation ||
      meta.designation ||
      hrRecord.employee?.designation ||
      ""
  );
  const newDesignation = String(
    meta.newDesignation ||
      previousDesignation ||
      hrRecord.employee?.designation ||
      ""
  );

  const createdAt =
    hrRecord.createdAt instanceof Date
      ? hrRecord.createdAt.toISOString()
      : typeof hrRecord.createdAt === "string"
      ? hrRecord.createdAt
      : new Date().toISOString();

  const effectiveDate = String(
    hrRecord.date || meta.effectiveDate || createdAt.slice(0, 10)
  );

  return {
    id: hrRecord.id,
    employeeId,
    employeeName,
    empCode,
    department: newDepartment,
    designation: newDesignation,
    revisionType: normalizeRevisionType(meta.revisionType),
    changeMode: normalizeChangeMode(meta.changeMode),
    changeValue: round2(safeNumber(meta.changeValue, 0)),
    previousMonthlySalary,
    newMonthlySalary,
    deltaAmount,
    deltaPercent,
    previousAnnualCtc,
    newAnnualCtc,
    previousDesignation,
    newDesignation,
    previousDepartment,
    newDepartment,
    effectiveDate,
    reason: String(meta.reason || hrRecord.title || ""),
    notes: String(meta.notes || ""),
    appliedBy: String(meta.appliedBy || ""),
    appliedByRole: String(meta.appliedByRole || ""),
    createdAt,
  };
}
