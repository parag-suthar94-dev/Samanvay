/**
 * Indian Income Tax & Statutory TDS Rules Engine (FY 2025-26 / AY 2026-27 & FY 2026-27).
 *
 * Pure, browser- and server-safe calculation utilities implementing:
 * - New Tax Regime (Section 115BAC — Default from FY 2025-26, Finance Act 2025):
 *   - Standard Deduction (Salaried): ₹75,000
 *   - Slabs: 0–4L (0%), 4–8L (5%), 8–12L (10%), 12–16L (15%), 16–20L (20%), 20–24L (25%), >24L (30%)
 *   - Section 87A Rebate: Up to ₹60,000 for taxable income <= ₹12,00,000 (₹0 tax up to ₹12,75,000 gross salary)
 *   - Section 87A Marginal Relief: For taxable income > ₹12,00,000, pre-cess tax is capped at (taxableIncome - ₹12,00,000)
 *   - Surcharge (capped at 25%): >50L–1Cr (10%), >1Cr–2Cr (15%), >2Cr (25%) with marginal relief at every threshold
 *   - Health & Education Cess: 4% on (taxAfterRebate + surcharge)
 *
 * - Old Tax Regime (Opt-in):
 *   - Standard Deduction (Salaried): ₹50,000
 *   - Chapter VI-A / HRA / 80C / 80D / 24(b) exemptions allowed up to (gross - stdDed)
 *   - Slabs: 0–2.5L (0%), 2.5–5L (5%), 5–10L (20%), >10L (30%)
 *   - Section 87A Rebate: Up to ₹12,500 for taxable income <= ₹5,00,000
 *   - Surcharge: >50L–1Cr (10%), >1Cr–2Cr (15%), >2Cr–5Cr (25%), >5Cr (37%) with marginal relief at every threshold
 *   - Health & Education Cess: 4% on (taxAfterRebate + surcharge)
 */

export type IndianTaxRegime = "NEW" | "OLD";

export interface TaxSlabDefinition {
  label: string;
  from: number;
  to: number | null; // null = Infinity
  rate: number; // decimal, e.g. 0.05 for 5%
}

export interface TaxSlabBreakdownRow {
  label: string;
  from: number;
  to: number | null;
  ratePercent: number;
  taxableInSlab: number;
  tax: number;
}

export interface IndianTaxInput {
  annualGross: number;
  regime: IndianTaxRegime;
  /** Chapter VI-A / HRA / 80C / 80D / 24(b) exemptions (used only in OLD regime). */
  exemptions?: number;
  /** Salaried / pensioner status for Standard Deduction eligibility (default: true). */
  isSalaried?: boolean;
  /** Optional explicit override for standard deduction (₹). */
  standardDeductionOverride?: number;
  /** Optional explicit override for Health & Education Cess (%) — default 4%. */
  cessRatePercent?: number;
}

export interface IndianTaxResult {
  stdDed: number;
  extraDed: number;
  taxableIncome: number;
  slabTax: number;
  rebate87A: number;
  marginalRelief: number;
  surchargeMarginalRelief: number;
  taxAfterRebate: number;
  surcharge: number;
  surchargeRate: number;
  cess: number;
  totalAnnualTax: number;
  monthlyTds: number;
  effectiveTaxRate: number;
  slabBreakdown: TaxSlabBreakdownRow[];
}

export const NEW_REGIME_SLABS_FY2025_26: readonly TaxSlabDefinition[] = [
  { label: "₹0 – ₹4,00,000", from: 0, to: 4_00_000, rate: 0 },
  { label: "₹4,00,001 – ₹8,00,000", from: 4_00_000, to: 8_00_000, rate: 0.05 },
  { label: "₹8,00,001 – ₹12,00,000", from: 8_00_000, to: 12_00_000, rate: 0.1 },
  { label: "₹12,00,001 – ₹16,00,000", from: 12_00_000, to: 16_00_000, rate: 0.15 },
  { label: "₹16,00,001 – ₹20,00,000", from: 16_00_000, to: 20_00_000, rate: 0.2 },
  { label: "₹20,00,001 – ₹24,00,000", from: 20_00_000, to: 24_00_000, rate: 0.25 },
  { label: "Above ₹24,00,000", from: 24_00_000, to: null, rate: 0.3 },
];

export const OLD_REGIME_SLABS: readonly TaxSlabDefinition[] = [
  { label: "₹0 – ₹2,50,000", from: 0, to: 2_50_000, rate: 0 },
  { label: "₹2,50,001 – ₹5,00,000", from: 2_50_000, to: 5_00_000, rate: 0.05 },
  { label: "₹5,00,001 – ₹10,00,000", from: 5_00_000, to: 10_00_000, rate: 0.2 },
  { label: "Above ₹10,00,000", from: 10_00_000, to: null, rate: 0.3 },
];

interface SurchargeTier {
  threshold: number;
  rate: number; // decimal
  prevRate: number; // decimal
}

const NEW_REGIME_SURCHARGE_TIERS: readonly SurchargeTier[] = [
  { threshold: 2_00_00_000, rate: 0.25, prevRate: 0.15 },
  { threshold: 1_00_00_000, rate: 0.15, prevRate: 0.1 },
  { threshold: 50_00_000, rate: 0.1, prevRate: 0 },
];

const OLD_REGIME_SURCHARGE_TIERS: readonly SurchargeTier[] = [
  { threshold: 5_00_00_000, rate: 0.37, prevRate: 0.25 },
  { threshold: 2_00_00_000, rate: 0.25, prevRate: 0.15 },
  { threshold: 1_00_00_000, rate: 0.15, prevRate: 0.1 },
  { threshold: 50_00_000, rate: 0.1, prevRate: 0 },
];

export const STANDARD_DEDUCTION_NEW_REGIME = 75_000;
export const STANDARD_DEDUCTION_OLD_REGIME = 50_000;
export const NEW_REGIME_87A_THRESHOLD = 12_00_000;
export const NEW_REGIME_87A_MAX_REBATE = 60_000;
export const OLD_REGIME_87A_THRESHOLD = 5_00_000;
export const OLD_REGIME_87A_MAX_REBATE = 12_500;
export const DEFAULT_CESS_RATE_PERCENT = 4;

function computeSlabTax(
  taxableIncome: number,
  regime: IndianTaxRegime
): { slabTax: number; slabBreakdown: TaxSlabBreakdownRow[] } {
  const slabs =
    regime === "NEW" ? NEW_REGIME_SLABS_FY2025_26 : OLD_REGIME_SLABS;
  let total = 0;
  const slabBreakdown: TaxSlabBreakdownRow[] = [];

  for (const slab of slabs) {
    const upper = slab.to ?? Infinity;
    const taxableInSlab =
      taxableIncome > slab.from
        ? Math.max(0, Math.min(taxableIncome, upper) - slab.from)
        : 0;
    const tax = taxableInSlab * slab.rate;
    total += tax;
    slabBreakdown.push({
      label: slab.label,
      from: slab.from,
      to: slab.to,
      ratePercent: Math.round(slab.rate * 100),
      taxableInSlab: Math.round(taxableInSlab),
      tax: Math.round(tax),
    });
  }

  return { slabTax: total, slabBreakdown };
}

function computeSurchargeWithMarginalRelief(
  taxableIncome: number,
  taxAfterRebate: number,
  regime: IndianTaxRegime
): {
  surcharge: number;
  surchargeRate: number;
  surchargeMarginalRelief: number;
} {
  if (taxAfterRebate <= 0) {
    return { surcharge: 0, surchargeRate: 0, surchargeMarginalRelief: 0 };
  }

  const tiers =
    regime === "NEW" ? NEW_REGIME_SURCHARGE_TIERS : OLD_REGIME_SURCHARGE_TIERS;
  const matched = tiers.find((t) => taxableIncome > t.threshold);

  if (!matched) {
    return { surcharge: 0, surchargeRate: 0, surchargeMarginalRelief: 0 };
  }

  const rawSurcharge = taxAfterRebate * matched.rate;
  const { slabTax: taxAtThreshold } = computeSlabTax(matched.threshold, regime);
  const taxPlusSurchargeAtThreshold = taxAtThreshold * (1 + matched.prevRate);
  const maxAllowedTaxPlusSurcharge =
    taxPlusSurchargeAtThreshold + (taxableIncome - matched.threshold);

  let effectiveSurcharge = rawSurcharge;
  let surchargeMarginalRelief = 0;

  if (taxAfterRebate + rawSurcharge > maxAllowedTaxPlusSurcharge) {
    effectiveSurcharge = Math.max(0, maxAllowedTaxPlusSurcharge - taxAfterRebate);
    surchargeMarginalRelief = Math.max(0, rawSurcharge - effectiveSurcharge);
  }

  return {
    surcharge: effectiveSurcharge,
    surchargeRate: Math.round(matched.rate * 100),
    surchargeMarginalRelief,
  };
}

/**
 * Computes annual Indian Income Tax and estimated monthly TDS under FY 2025-26 / FY 2026-27 rules.
 */
export function calculateIndianIncomeTax(input: IndianTaxInput): IndianTaxResult {
  const gross = Number.isFinite(input.annualGross)
    ? Math.max(0, input.annualGross)
    : 0;
  const regime: IndianTaxRegime = input.regime === "OLD" ? "OLD" : "NEW";
  const isSalaried = input.isSalaried !== false;

  const defaultStdDed = isSalaried
    ? regime === "NEW"
      ? STANDARD_DEDUCTION_NEW_REGIME
      : STANDARD_DEDUCTION_OLD_REGIME
    : 0;
  const rawStdDed =
    input.standardDeductionOverride !== undefined &&
    Number.isFinite(input.standardDeductionOverride)
      ? Math.max(0, input.standardDeductionOverride)
      : defaultStdDed;
  const stdDed = Math.min(gross, rawStdDed);

  const rawExemptions =
    input.exemptions !== undefined && Number.isFinite(input.exemptions)
      ? Math.max(0, input.exemptions)
      : 0;
  const extraDed =
    regime === "OLD" ? Math.min(rawExemptions, Math.max(0, gross - stdDed)) : 0;

  const taxableIncome = Math.max(0, gross - stdDed - extraDed);
  const { slabTax: rawSlabTax, slabBreakdown } = computeSlabTax(
    taxableIncome,
    regime
  );

  let rebate87A = 0;
  let marginalRelief = 0;
  let taxAfterRebate = rawSlabTax;

  if (regime === "NEW") {
    if (taxableIncome <= NEW_REGIME_87A_THRESHOLD) {
      rebate87A = Math.min(rawSlabTax, NEW_REGIME_87A_MAX_REBATE);
      taxAfterRebate = Math.max(0, rawSlabTax - rebate87A);
    } else {
      const excessIncome = taxableIncome - NEW_REGIME_87A_THRESHOLD;
      if (rawSlabTax > excessIncome) {
        taxAfterRebate = excessIncome;
        marginalRelief = rawSlabTax - excessIncome;
      }
    }
  } else if (taxableIncome <= OLD_REGIME_87A_THRESHOLD) {
    rebate87A = Math.min(rawSlabTax, OLD_REGIME_87A_MAX_REBATE);
    taxAfterRebate = Math.max(0, rawSlabTax - rebate87A);
  }

  const {
    surcharge: rawSurcharge,
    surchargeRate,
    surchargeMarginalRelief: rawSurchargeRelief,
  } = computeSurchargeWithMarginalRelief(taxableIncome, taxAfterRebate, regime);

  const cessPct =
    input.cessRatePercent !== undefined && Number.isFinite(input.cessRatePercent)
      ? Math.max(0, input.cessRatePercent)
      : DEFAULT_CESS_RATE_PERCENT;
  const rawCess = (taxAfterRebate + rawSurcharge) * (cessPct / 100);

  const roundedTaxAfterRebate = Math.round(taxAfterRebate);
  const roundedSurcharge = Math.round(rawSurcharge);
  const roundedCess = Math.round(rawCess);
  const totalAnnualTax = roundedTaxAfterRebate + roundedSurcharge + roundedCess;
  const monthlyTds = Math.round(totalAnnualTax / 12);
  const effectiveTaxRate =
    gross > 0 ? Math.round((totalAnnualTax / gross) * 10000) / 100 : 0;

  return {
    stdDed: Math.round(stdDed),
    extraDed: Math.round(extraDed),
    taxableIncome: Math.round(taxableIncome),
    slabTax: Math.round(rawSlabTax),
    rebate87A: Math.round(rebate87A),
    marginalRelief: Math.round(marginalRelief),
    surchargeMarginalRelief: Math.round(rawSurchargeRelief),
    taxAfterRebate: roundedTaxAfterRebate,
    surcharge: roundedSurcharge,
    surchargeRate,
    cess: roundedCess,
    totalAnnualTax,
    monthlyTds,
    effectiveTaxRate,
    slabBreakdown,
  };
}

export interface IndianTdsSectionRef {
  section: string;
  natureOfPayment: string;
  rate: string;
  threshold: string;
  notes: string;
}

/**
 * Statutory TDS Sections Quick Reference (FY 2025-26 / Finance Act 2025).
 */
export const INDIAN_TDS_SECTIONS_FY2025_26: readonly IndianTdsSectionRef[] = [
  {
    section: "192",
    natureOfPayment: "Salary (Salaried Employees)",
    rate: "Average Slab Rate",
    threshold: "₹12,75,000 gross (New Regime w/ 87A)",
    notes:
      "Deducted monthly based on estimated annual taxable income; New Regime (115BAC) is default unless Old Regime opted.",
  },
  {
    section: "194J(b)",
    natureOfPayment: "Fees for Professional Services",
    rate: "10%",
    threshold: "₹50,000 / FY",
    notes:
      "Threshold revised from ₹30,000 to ₹50,000/FY under Finance Act 2025. Applies to legal, medical, CA, architecture & consultancy.",
  },
  {
    section: "194J(a)",
    natureOfPayment: "Fees for Technical Services / Call Centres",
    rate: "2%",
    threshold: "₹50,000 / FY",
    notes:
      "Threshold revised from ₹30,000 to ₹50,000/FY under Finance Act 2025. Applies to technical services (non-professional) & royalty for cinema.",
  },
  {
    section: "194C",
    natureOfPayment: "Payments to Contractors / Sub-Contractors",
    rate: "1% (Ind/HUF) / 2% (Others)",
    threshold: "₹30,000 single or ₹1,00,000 / FY",
    notes:
      "1% for Individual/HUF payees; 2% for Companies, Firms & other entities. 20% u/s 206AA if PAN is not furnished.",
  },
  {
    section: "194I",
    natureOfPayment: "Rent (Land/Building vs Plant & Machinery)",
    rate: "10% (Land/Bldg) / 2% (Plant/Mach.)",
    threshold: "₹50,000 / month",
    notes:
      "Threshold revised from ₹2,40,000/FY to ₹50,000/month under Finance Act 2025.",
  },
  {
    section: "194H",
    natureOfPayment: "Commission or Brokerage",
    rate: "2%",
    threshold: "₹20,000 / FY",
    notes:
      "Rate reduced to 2% and threshold revised from ₹15,000 to ₹20,000/FY under Finance Act 2025.",
  },
];
