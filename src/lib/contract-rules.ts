/**
 * Browser- & server-safe compensation, Contract Salary visibility, and TDS rules.
 *
 * Business Rule:
 * - "Salary (from the contract)" applies ONLY when the employee/person/role is
 *   on a Contract basis (`employeeType` is Contract/Contractor/Consultant/Freelancer/Retainer,
 *   OR linked role has `isContractBased = true`, OR role code is CONTRACTOR/CONSULTANT/FREELANCER).
 * - For all non-contract employees (Permanent, Probation, Intern, Part-Time, etc.),
 *   monthly salary & TDS are calculated strictly from the
 *   "Salary & Tax Deduction — Monthly Salary Breakdown & Statutory Deductions" block
 *   (Monthly Gross = Basic Salary + HRA + Special Allowance, TDS calculated against that block).
 */

export function isContractBasedEmployment(params: {
  employeeType?: string | null;
  roleName?: string | null;
  jobRole?: string | null;
  isContractRole?: boolean | null;
}): boolean {
  if (params.isContractRole) return true;
  const et = String(params.employeeType || "").trim().toLowerCase();
  if (
    et === "contract" ||
    et.includes("contract") ||
    et === "contractor" ||
    et === "consultant" ||
    et === "freelance" ||
    et === "freelancer" ||
    et === "retainer"
  ) {
    return true;
  }
  const rn = String(params.roleName || "").trim().toUpperCase();
  if (
    rn === "CONTRACTOR" ||
    rn === "CONTRACT" ||
    rn.startsWith("CONTRACT_") ||
    rn === "CONSULTANT" ||
    rn === "FREELANCER"
  ) {
    return true;
  }
  const jr = String(params.jobRole || "").trim().toLowerCase();
  if (jr === "contractor" || jr === "freelancer" || jr === "contract consultant") {
    return true;
  }
  return false;
}

export function computeHourlyRate(
  monthlyCtc: number,
  standardHours = 8,
  monthlyWorkingDays = 26
): number {
  const monthlyHours = Math.max(
    1,
    standardHours * Math.max(1, monthlyWorkingDays)
  );
  return Math.round((monthlyCtc / monthlyHours) * 100) / 100;
}

export function resolveTdsValues(params: {
  monthlyCtc: number;
  tdsMode?: unknown;
  tdsPercent?: unknown;
  tdsDeduction?: unknown;
  fallbackMode?: string;
  fallbackPercent?: number;
  fallbackDeduction?: number;
}): {
  tdsMode: "AMOUNT" | "PERCENT";
  tdsPercent: number;
  tdsDeduction: number;
} {
  const ctc = Math.max(0, Number(params.monthlyCtc || 0));
  const rawMode =
    params.tdsMode !== undefined && params.tdsMode !== null && params.tdsMode !== ""
      ? String(params.tdsMode).toUpperCase()
      : (params.fallbackMode || "AMOUNT").toUpperCase();
  const tdsMode: "AMOUNT" | "PERCENT" =
    rawMode === "PERCENT" ? "PERCENT" : "AMOUNT";

  if (tdsMode === "PERCENT") {
    const rawPct =
      params.tdsPercent !== undefined &&
      params.tdsPercent !== null &&
      params.tdsPercent !== ""
        ? Number(params.tdsPercent)
        : Number(params.fallbackPercent ?? 0);
    const tdsPercent = Math.max(
      0,
      Math.min(100, Math.round((Number.isFinite(rawPct) ? rawPct : 0) * 100) / 100)
    );
    const tdsDeduction =
      Math.round(((ctc * tdsPercent) / 100) * 100) / 100;
    return { tdsMode, tdsPercent, tdsDeduction };
  }

  const rawAmt =
    params.tdsDeduction !== undefined &&
    params.tdsDeduction !== null &&
    params.tdsDeduction !== ""
      ? Number(params.tdsDeduction)
      : Number(params.fallbackDeduction ?? 0);
  const tdsDeduction = Math.max(
    0,
    Math.round((Number.isFinite(rawAmt) ? rawAmt : 0) * 100) / 100
  );
  const tdsPercent =
    ctc > 0 ? Math.round(((tdsDeduction / ctc) * 100) * 100) / 100 : 0;
  return { tdsMode, tdsPercent, tdsDeduction };
}

export function resolveEffectiveCompensation(params: {
  isContractBased: boolean;
  monthlySalary: number;
  basicSalary: number;
  hraSalary: number;
  specialAllowance: number;
  pfDeduction: number;
  ptDeduction: number;
  tdsMode?: unknown;
  tdsPercent?: unknown;
  tdsDeduction?: unknown;
  fallbackTdsMode?: string;
  fallbackTdsPercent?: number;
  fallbackTdsDeduction?: number;
  breakdownExplicitlyProvided?: boolean;
}) {
  if (params.isContractBased) {
    const ctc = Math.max(0, Number(params.monthlySalary || 0));
    const basic = Math.max(0, Number(params.basicSalary || 0));
    const resolvedTds = resolveTdsValues({
      monthlyCtc: ctc,
      tdsMode: params.tdsMode,
      tdsPercent: params.tdsPercent,
      tdsDeduction: params.tdsDeduction,
      fallbackMode: params.fallbackTdsMode,
      fallbackPercent: params.fallbackTdsPercent,
      fallbackDeduction: params.fallbackTdsDeduction,
    });
    return {
      isContractBased: true,
      monthlySalary: ctc,
      basicSalary: basic > 0 ? Math.min(basic, ctc) : ctc,
      hraSalary: Math.max(0, Number(params.hraSalary || 0)),
      specialAllowance: Math.max(0, Number(params.specialAllowance || 0)),
      pfDeduction: 0,
      ptDeduction: 0,
      ...resolvedTds,
    };
  }

  // Non-contract: count strictly from Monthly Salary Breakdown (Basic + HRA + Special)
  // & Statutory Deductions + TDS of that block
  const basic = Math.max(0, Number(params.basicSalary || 0));
  const hra = Math.max(0, Number(params.hraSalary || 0));
  const special = Math.max(0, Number(params.specialAllowance || 0));
  const breakdownSum = Math.round((basic + hra + special) * 100) / 100;
  const effectiveGross =
    params.breakdownExplicitlyProvided || breakdownSum > 0
      ? breakdownSum
      : Math.max(0, Number(params.monthlySalary || 0));

  const resolvedTds = resolveTdsValues({
    monthlyCtc: effectiveGross,
    tdsMode: params.tdsMode,
    tdsPercent: params.tdsPercent,
    tdsDeduction: params.tdsDeduction,
    fallbackMode: params.fallbackTdsMode,
    fallbackPercent: params.fallbackTdsPercent,
    fallbackDeduction: params.fallbackTdsDeduction,
  });

  return {
    isContractBased: false,
    monthlySalary: effectiveGross,
    basicSalary: basic,
    hraSalary: hra,
    specialAllowance: special,
    pfDeduction: Math.max(0, Number(params.pfDeduction || 0)),
    ptDeduction: Math.max(0, Number(params.ptDeduction || 0)),
    ...resolvedTds,
  };
}
