import { getDatesBetween, isScheduledWorkingDay } from "@/lib/utils";

export type FreeLeaveAccrualMode =
  | "ANYTIME"
  | "EARNED_MONTHLY_CARRY"
  | "EARNED_MONTHLY_LAPSE"
  | "EARNED_PERIODIC"
  | "EARNED_BY_WORKDAYS";

export type FreeLeaveCreditTiming = "START_OF_MONTH" | "END_OF_MONTH";

export type FreeLeaveMidYearJoinRule =
  | "FROM_JOIN_MONTH"
  | "HALF_AFTER_15TH"
  | "NEXT_MONTH_AFTER_15TH"
  | "FULL_YEAR_JAN";

export type FreeLeaveProbationCondition =
  | "NONE"
  | "LOCK_USAGE_ACCRUE"
  | "START_AFTER_PROBATION";

export interface FreeLeaveCustomConfig {
  accrualMode: FreeLeaveAccrualMode;
  earnedPerMonth: number; // e.g. 1 leave per month
  deriveMonthlyFromYearlyQuota: boolean; // when true, employee earns (employeeYearlyQuota / 12) per month from Jan to Dec
  includeCasualAndSickInFreePool: boolean; // when true, allocated yearly Free Leave balance includes all Casual & Sick leaves
  accrualIntervalMonths: number; // e.g. 3 for quarterly when EARNED_PERIODIC
  earnedPerPeriod: number; // e.g. 3 leaves per 3-month period
  workdaysPerEarnedLeave: number; // e.g. 20 present days = 1 earned leave
  earnedPerWorkdayMilestone: number; // e.g. 1 leave per milestone
  creditTiming: FreeLeaveCreditTiming; // START_OF_MONTH | END_OF_MONTH
  carryForwardMonthly: boolean; // unused monthly earned leaves carry to next month
  maxAccumulatedBalance: number; // 0 = no cap (up to yearly cap), >0 = max balance at once
  carryForwardYearEnd: boolean; // carry unused Dec balance into Jan of next year
  maxYearEndCarryForward: number; // 0 = unlimited year-end carry, >0 = max rollover days
  midYearJoinRule: FreeLeaveMidYearJoinRule;
  probationCondition: FreeLeaveProbationCondition;
  probationDays: number;
  minAdvanceNoticeDays: number; // 0 = same-day/backdated ok, >0 = min notice days
}

export interface EmployeeFreeLeaveOverride {
  useCustomRule: boolean;
  accrualMode?: FreeLeaveAccrualMode;
  earnedPerMonth?: number;
  deriveMonthlyFromYearlyQuota?: boolean;
  carryForwardMonthly?: boolean;
  maxAccumulatedBalance?: number;
  carryForwardYearEnd?: boolean;
  maxYearEndCarryForward?: number;
}

export interface PolicyRowLike {
  defaultYearlyFreeLeave: number;
  maxFreeLeavePerMonth: number;
  maxConsecutiveFreeLeave: number;
  freeLeaveAccrualMode: string;
  freeLeaveConfigJson?: string | null;
  probationDays: number;
  allowHalfDayFreeLeave: boolean;
  excessFreeLeaveAction: string;
}

export interface FreeLeaveMonthlyLedgerItem {
  month: number; // 1..12
  openingCarry: number;
  earned: number;
  availableBeforeUse: number;
  used: number;
  lapsed: number;
  closingBalance: number;
}

export interface FreeLeaveBalanceResult {
  effectiveMode: FreeLeaveAccrualMode;
  carryForwardMonthly: boolean;
  deriveMonthlyFromYearlyQuota: boolean;
  includeCasualAndSickInFreePool: boolean;
  modeSummaryLabel: string;
  yearlyCap: number;
  earnedPerMonth: number;
  openingYearCarryForward: number;
  carriedFromPrevMonths: number;
  totalCarriedIntoMonth: number;
  earnedThisMonth: number;
  totalEarnedToDate: number;
  usedThisYear: number;
  usedBeforeThisMonth: number;
  usedThisMonth: number;
  lapsedThisYear: number;
  availableBeforeThisMonthUse: number;
  availableNow: number;
  remainingFutureToEarn: number;
  probationLocked: boolean;
  probationDaysCompleted: number;
  probationDaysRequired: number;
  monthlyLedger: FreeLeaveMonthlyLedgerItem[];
}

export const DEFAULT_FREE_LEAVE_CUSTOM_CONFIG: FreeLeaveCustomConfig = {
  accrualMode: "ANYTIME",
  earnedPerMonth: 1,
  deriveMonthlyFromYearlyQuota: false,
  includeCasualAndSickInFreePool: false,
  accrualIntervalMonths: 3,
  earnedPerPeriod: 3,
  workdaysPerEarnedLeave: 20,
  earnedPerWorkdayMilestone: 1,
  creditTiming: "START_OF_MONTH",
  carryForwardMonthly: true,
  maxAccumulatedBalance: 0,
  carryForwardYearEnd: false,
  maxYearEndCarryForward: 0,
  midYearJoinRule: "FROM_JOIN_MONTH",
  probationCondition: "NONE",
  probationDays: 90,
  minAdvanceNoticeDays: 0,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function isFreePoolLeaveType(
  leaveType: string | null | undefined,
  includeCasualAndSickInFreePool: boolean
): boolean {
  const t = String(leaveType || "").toUpperCase();
  if (t === "FREE") return true;
  if (includeCasualAndSickInFreePool && (t === "CASUAL" || t === "SICK")) {
    return true;
  }
  return false;
}

export function normalizeAccrualMode(
  rawMode: string | undefined | null,
  carryForwardHint?: boolean
): {
  accrualMode: FreeLeaveAccrualMode;
  legacyAfterProbation: boolean;
} {
  const m = String(rawMode || "ANYTIME").toUpperCase();
  if (m === "EARNED_MONTHLY_CARRY") {
    return { accrualMode: "EARNED_MONTHLY_CARRY", legacyAfterProbation: false };
  }
  if (m === "EARNED_MONTHLY_LAPSE") {
    return { accrualMode: "EARNED_MONTHLY_LAPSE", legacyAfterProbation: false };
  }
  if (m === "MONTHLY_ACCRUAL") {
    return {
      accrualMode:
        carryForwardHint === false
          ? "EARNED_MONTHLY_LAPSE"
          : "EARNED_MONTHLY_CARRY",
      legacyAfterProbation: false,
    };
  }
  if (m === "EARNED_PERIODIC") {
    return { accrualMode: "EARNED_PERIODIC", legacyAfterProbation: false };
  }
  if (m === "EARNED_BY_WORKDAYS") {
    return { accrualMode: "EARNED_BY_WORKDAYS", legacyAfterProbation: false };
  }
  if (m === "AFTER_PROBATION") {
    return { accrualMode: "ANYTIME", legacyAfterProbation: true };
  }
  return { accrualMode: "ANYTIME", legacyAfterProbation: false };
}

export function parseFreeLeaveCustomConfig(
  policy: Partial<PolicyRowLike> | null | undefined
): FreeLeaveCustomConfig {
  let parsed: Record<string, unknown> = {};
  if (policy?.freeLeaveConfigJson) {
    try {
      const obj = JSON.parse(policy.freeLeaveConfigJson);
      if (obj && typeof obj === "object") {
        parsed = obj as Record<string, unknown>;
      }
    } catch {
      // ignore malformed json
    }
  }

  const rawCarryMonthly =
    typeof parsed.carryForwardMonthly === "boolean"
      ? parsed.carryForwardMonthly
      : undefined;

  const { accrualMode, legacyAfterProbation } = normalizeAccrualMode(
    (parsed.accrualMode as string) || policy?.freeLeaveAccrualMode,
    rawCarryMonthly
  );

  const defaultYearly = Math.max(
    0,
    Number(policy?.defaultYearlyFreeLeave ?? 12)
  );
  const fallbackMonthly =
    defaultYearly > 0 ? round2(defaultYearly / 12) : 1;

  const deriveMonthlyFromYearlyQuota =
    typeof parsed.deriveMonthlyFromYearlyQuota === "boolean"
      ? parsed.deriveMonthlyFromYearlyQuota
      : false;

  const includeCasualAndSickInFreePool = Boolean(
    parsed.includeCasualAndSickInFreePool
  );

  const earnedPerMonth = deriveMonthlyFromYearlyQuota
    ? fallbackMonthly
    : parsed.earnedPerMonth !== undefined &&
      Number.isFinite(Number(parsed.earnedPerMonth))
    ? Math.max(0, Number(parsed.earnedPerMonth))
    : fallbackMonthly;

  const accrualIntervalMonths =
    parsed.accrualIntervalMonths !== undefined &&
    Number(parsed.accrualIntervalMonths) >= 1
      ? Math.min(12, Math.round(Number(parsed.accrualIntervalMonths)))
      : 3;

  const earnedPerPeriod =
    parsed.earnedPerPeriod !== undefined &&
    Number.isFinite(Number(parsed.earnedPerPeriod))
      ? Math.max(0, Number(parsed.earnedPerPeriod))
      : round2(earnedPerMonth * accrualIntervalMonths);

  const workdaysPerEarnedLeave =
    parsed.workdaysPerEarnedLeave !== undefined &&
    Number(parsed.workdaysPerEarnedLeave) >= 1
      ? Math.max(1, Number(parsed.workdaysPerEarnedLeave))
      : 20;

  const earnedPerWorkdayMilestone =
    parsed.earnedPerWorkdayMilestone !== undefined &&
    Number.isFinite(Number(parsed.earnedPerWorkdayMilestone))
      ? Math.max(0.5, Number(parsed.earnedPerWorkdayMilestone))
      : 1;

  const creditTiming: FreeLeaveCreditTiming =
    parsed.creditTiming === "END_OF_MONTH" ? "END_OF_MONTH" : "START_OF_MONTH";

  const carryForwardMonthly =
    accrualMode === "EARNED_MONTHLY_LAPSE"
      ? false
      : accrualMode === "EARNED_MONTHLY_CARRY"
      ? true
      : rawCarryMonthly ?? true;

  const maxAccumulatedBalance =
    parsed.maxAccumulatedBalance !== undefined &&
    Number.isFinite(Number(parsed.maxAccumulatedBalance))
      ? Math.max(0, Number(parsed.maxAccumulatedBalance))
      : 0;

  const carryForwardYearEnd = Boolean(parsed.carryForwardYearEnd);
  const maxYearEndCarryForward =
    parsed.maxYearEndCarryForward !== undefined &&
    Number.isFinite(Number(parsed.maxYearEndCarryForward))
      ? Math.max(0, Number(parsed.maxYearEndCarryForward))
      : 0;

  const allowedJoinRules: FreeLeaveMidYearJoinRule[] = [
    "FROM_JOIN_MONTH",
    "HALF_AFTER_15TH",
    "NEXT_MONTH_AFTER_15TH",
    "FULL_YEAR_JAN",
  ];
  const midYearJoinRule: FreeLeaveMidYearJoinRule = allowedJoinRules.includes(
    parsed.midYearJoinRule as FreeLeaveMidYearJoinRule
  )
    ? (parsed.midYearJoinRule as FreeLeaveMidYearJoinRule)
    : "FROM_JOIN_MONTH";

  const allowedProbRules: FreeLeaveProbationCondition[] = [
    "NONE",
    "LOCK_USAGE_ACCRUE",
    "START_AFTER_PROBATION",
  ];
  const probationCondition: FreeLeaveProbationCondition =
    allowedProbRules.includes(
      parsed.probationCondition as FreeLeaveProbationCondition
    )
      ? (parsed.probationCondition as FreeLeaveProbationCondition)
      : legacyAfterProbation
      ? "LOCK_USAGE_ACCRUE"
      : "NONE";

  const probationDays = Math.max(
    0,
    Math.round(
      Number(parsed.probationDays ?? policy?.probationDays ?? 90)
    )
  );

  const minAdvanceNoticeDays =
    parsed.minAdvanceNoticeDays !== undefined &&
    Number.isFinite(Number(parsed.minAdvanceNoticeDays))
      ? Math.max(0, Math.round(Number(parsed.minAdvanceNoticeDays)))
      : 0;

  return {
    accrualMode,
    earnedPerMonth,
    deriveMonthlyFromYearlyQuota,
    includeCasualAndSickInFreePool,
    accrualIntervalMonths,
    earnedPerPeriod,
    workdaysPerEarnedLeave,
    earnedPerWorkdayMilestone,
    creditTiming,
    carryForwardMonthly,
    maxAccumulatedBalance,
    carryForwardYearEnd,
    maxYearEndCarryForward,
    midYearJoinRule,
    probationCondition,
    probationDays,
    minAdvanceNoticeDays,
  };
}

export function parseEmployeeFreeLeaveOverride(
  rawJson: string | null | undefined
): EmployeeFreeLeaveOverride {
  if (!rawJson) return { useCustomRule: false };
  try {
    const obj = JSON.parse(rawJson);
    if (!obj || typeof obj !== "object" || !obj.useCustomRule) {
      return { useCustomRule: false };
    }
    const { accrualMode } = normalizeAccrualMode(
      obj.accrualMode,
      obj.carryForwardMonthly
    );
    return {
      useCustomRule: true,
      accrualMode,
      earnedPerMonth:
        obj.earnedPerMonth !== undefined &&
        Number.isFinite(Number(obj.earnedPerMonth))
          ? Math.max(0, Number(obj.earnedPerMonth))
          : undefined,
      deriveMonthlyFromYearlyQuota:
        typeof obj.deriveMonthlyFromYearlyQuota === "boolean"
          ? obj.deriveMonthlyFromYearlyQuota
          : undefined,
      carryForwardMonthly:
        typeof obj.carryForwardMonthly === "boolean"
          ? obj.carryForwardMonthly
          : accrualMode === "EARNED_MONTHLY_LAPSE"
          ? false
          : true,
      maxAccumulatedBalance:
        obj.maxAccumulatedBalance !== undefined &&
        Number.isFinite(Number(obj.maxAccumulatedBalance))
          ? Math.max(0, Number(obj.maxAccumulatedBalance))
          : undefined,
      carryForwardYearEnd:
        typeof obj.carryForwardYearEnd === "boolean"
          ? obj.carryForwardYearEnd
          : undefined,
      maxYearEndCarryForward:
        obj.maxYearEndCarryForward !== undefined &&
        Number.isFinite(Number(obj.maxYearEndCarryForward))
          ? Math.max(0, Number(obj.maxYearEndCarryForward))
          : undefined,
    };
  } catch {
    return { useCustomRule: false };
  }
}

export function collectMonthlyFreeLeaveUsage(params: {
  year: number;
  leaves: Array<{
    leaveType: string;
    startDate: string;
    endDate: string;
    isHalfDay?: boolean;
    daysCount: number;
    paidPortionDays: number;
    unpaidPortionDays: number;
    deductSalary: boolean;
    deductModeUsed?: string;
    status?: string;
  }>;
  directAttendances: Array<{
    date: string;
    status: string;
    leaveType: string | null;
    deductSalary: boolean;
    leaveRecordId?: string | null;
  }>;
  workingDays?: number[];
  holidaySet?: Set<string>;
  excludeAttendanceDate?: string;
  includeCasualAndSick?: boolean;
}): Record<number, number> {
  const {
    year,
    leaves,
    directAttendances,
    workingDays,
    holidaySet,
    excludeAttendanceDate,
    includeCasualAndSick = false,
  } = params;
  const yearPrefix = `${year}-`;
  const usage: Record<number, number> = {};
  for (let m = 1; m <= 12; m++) usage[m] = 0;

  for (const lv of leaves) {
    if (lv.status && lv.status !== "APPROVED") continue;
    if (!isFreePoolLeaveType(lv.leaveType, includeCasualAndSick)) continue;
    const freeUsed =
      lv.paidPortionDays > 0 || lv.unpaidPortionDays > 0
        ? lv.paidPortionDays
        : lv.deductSalary
        ? 0
        : lv.daysCount;
    if (freeUsed <= 0) continue;

    // Fast path when start & end are in the same month
    if (lv.startDate.slice(0, 7) === lv.endDate.slice(0, 7)) {
      if (lv.startDate.startsWith(yearPrefix)) {
        const m = Number(lv.startDate.slice(5, 7));
        if (m >= 1 && m <= 12) usage[m] = round2(usage[m] + freeUsed);
      }
      continue;
    }

    // Multi-month leave: attribute free days chronologically to dates in target year
    const allDates = getDatesBetween(lv.startDate, lv.endDate);
    const eligibleDates =
      workingDays && holidaySet && allDates.length > 1 && lv.deductModeUsed !== "SANDWICH"
        ? allDates.filter((d) => isScheduledWorkingDay(d, workingDays, holidaySet))
        : allDates;
    const datesToUse = eligibleDates.length > 0 ? eligibleDates : allDates;
    let remainingFree = freeUsed;
    for (const dt of datesToUse) {
      if (remainingFree <= 0) break;
      const step = Math.min(1, remainingFree);
      if (dt.startsWith(yearPrefix)) {
        const m = Number(dt.slice(5, 7));
        if (m >= 1 && m <= 12) usage[m] = round2(usage[m] + step);
      }
      remainingFree = round2(remainingFree - step);
    }
  }

  for (const att of directAttendances) {
    if (att.leaveRecordId) continue;
    if (excludeAttendanceDate && att.date === excludeAttendanceDate) continue;
    if (!att.date.startsWith(yearPrefix)) continue;
    if (
      !isFreePoolLeaveType(att.leaveType, includeCasualAndSick) ||
      att.deductSalary
    )
      continue;
    if (att.status !== "ON_LEAVE" && att.status !== "HALF_DAY") continue;
    const m = Number(att.date.slice(5, 7));
    const d = att.status === "HALF_DAY" ? 0.5 : 1;
    if (m >= 1 && m <= 12) usage[m] = round2(usage[m] + d);
  }

  return usage;
}

function getEmploymentMonthFactor(params: {
  year: number;
  month: number;
  employeeJoinDate: string;
  midYearJoinRule: FreeLeaveMidYearJoinRule;
  probationCondition: FreeLeaveProbationCondition;
  probationDays: number;
}): number {
  const {
    year,
    month,
    employeeJoinDate,
    midYearJoinRule,
    probationCondition,
    probationDays,
  } = params;

  const [jy, jm, jd] = (employeeJoinDate || "2020-01-01")
    .split("-")
    .map((v) => Number(v));
  if (!jy || !jm) return 1;

  // Determine effective eligibility start date if START_AFTER_PROBATION
  let effYear = jy;
  let effMonth = jm;
  let effDay = jd || 1;
  if (probationCondition === "START_AFTER_PROBATION" && probationDays > 0) {
    const dt = new Date(Date.UTC(jy, jm - 1, effDay + probationDays));
    effYear = dt.getUTCFullYear();
    effMonth = dt.getUTCMonth() + 1;
    effDay = dt.getUTCDate();
  }

  if (midYearJoinRule === "FULL_YEAR_JAN" && probationCondition !== "START_AFTER_PROBATION") {
    return jy > year ? 0 : 1;
  }

  if (year < effYear) return 0;
  if (year > effYear) return 1;

  // Same year as join / eligibility year
  if (month < effMonth) return 0;
  if (month > effMonth) return 1;

  // Exact join / eligibility month
  if (midYearJoinRule === "HALF_AFTER_15TH") {
    return effDay > 15 ? 0.5 : 1;
  }
  if (midYearJoinRule === "NEXT_MONTH_AFTER_15TH") {
    return effDay > 15 ? 0 : 1;
  }
  return 1;
}

export function formatFreeLeaveModeSummary(
  cfg: FreeLeaveCustomConfig,
  yearlyCap: number
): string {
  const effectiveMonthly =
    cfg.deriveMonthlyFromYearlyQuota && yearlyCap > 0
      ? round2(yearlyCap / 12)
      : cfg.earnedPerMonth;
  const poolSuffix = cfg.includeCasualAndSickInFreePool
    ? " • Includes Casual & Sick"
    : "";

  switch (cfg.accrualMode) {
    case "EARNED_MONTHLY_CARRY":
      return cfg.deriveMonthlyFromYearlyQuota
        ? `${yearlyCap}d/yr Allocated → Earn ${effectiveMonthly}d/mo • Carry Forward${
            cfg.maxAccumulatedBalance > 0
              ? ` (Max ${cfg.maxAccumulatedBalance}d)`
              : ""
          }${poolSuffix}`
        : `Earned ${effectiveMonthly}d/mo • Carry Forward${
            cfg.maxAccumulatedBalance > 0
              ? ` (Max ${cfg.maxAccumulatedBalance}d)`
              : ""
          }${poolSuffix}`;
    case "EARNED_MONTHLY_LAPSE":
      return cfg.deriveMonthlyFromYearlyQuota
        ? `${yearlyCap}d/yr Allocated → Earn ${effectiveMonthly}d/mo • Monthly Reset${poolSuffix}`
        : `Earned ${effectiveMonthly}d/mo • Monthly Reset (No Carry)${poolSuffix}`;
    case "EARNED_PERIODIC":
      return `Earned ${cfg.earnedPerPeriod}d / ${cfg.accrualIntervalMonths}mo${
        cfg.carryForwardMonthly ? " • Carry Forward" : " • Period Reset"
      }${poolSuffix}`;
    case "EARNED_BY_WORKDAYS":
      return `Earned ${cfg.earnedPerWorkdayMilestone}d per ${cfg.workdaysPerEarnedLeave} Workdays${poolSuffix}`;
    default:
      return `Upfront ${yearlyCap}d/yr${poolSuffix}`;
  }
}

export function calculateFreeLeaveBalance(params: {
  targetDate: string; // YYYY-MM-DD
  employeeJoinDate: string;
  employeeYearlyQuota: number;
  employeeCustomJson?: string | null;
  policy: PolicyRowLike;
  yearFreeUsageByMonth: Record<number, number>;
  prevYearClosingCarry?: number;
  yearPresentWorkdaysByMonth?: Record<number, number>;
}): FreeLeaveBalanceResult {
  const {
    targetDate,
    employeeJoinDate,
    employeeYearlyQuota,
    employeeCustomJson,
    policy,
    yearFreeUsageByMonth,
    prevYearClosingCarry = 0,
    yearPresentWorkdaysByMonth = {},
  } = params;

  const baseCfg = parseFreeLeaveCustomConfig(policy);
  const empOverride = parseEmployeeFreeLeaveOverride(employeeCustomJson);

  const cfg: FreeLeaveCustomConfig = empOverride.useCustomRule
    ? {
        ...baseCfg,
        accrualMode: empOverride.accrualMode ?? baseCfg.accrualMode,
        earnedPerMonth: empOverride.earnedPerMonth ?? baseCfg.earnedPerMonth,
        deriveMonthlyFromYearlyQuota:
          empOverride.deriveMonthlyFromYearlyQuota ??
          (empOverride.earnedPerMonth !== undefined
            ? false
            : baseCfg.deriveMonthlyFromYearlyQuota),
        carryForwardMonthly:
          empOverride.accrualMode === "EARNED_MONTHLY_LAPSE"
            ? false
            : empOverride.accrualMode === "EARNED_MONTHLY_CARRY"
            ? true
            : empOverride.carryForwardMonthly ?? baseCfg.carryForwardMonthly,
        maxAccumulatedBalance:
          empOverride.maxAccumulatedBalance ?? baseCfg.maxAccumulatedBalance,
        carryForwardYearEnd:
          empOverride.carryForwardYearEnd ?? baseCfg.carryForwardYearEnd,
        maxYearEndCarryForward:
          empOverride.maxYearEndCarryForward ?? baseCfg.maxYearEndCarryForward,
      }
    : baseCfg;

  const [tYear, tMonth, tDay] = targetDate.split("-").map(Number);
  const year = tYear || new Date().getFullYear();
  const targetMonth = Math.min(12, Math.max(1, tMonth || 1));

  // Probation check as of targetDate
  const [jy, jm, jd] = (employeeJoinDate || "2020-01-01")
    .split("-")
    .map(Number);
  const joinMs = Date.UTC(jy || 2020, (jm || 1) - 1, jd || 1);
  const targetMs = Date.UTC(year, targetMonth - 1, tDay || 1);
  const probationDaysCompleted = Math.max(
    0,
    Math.floor((targetMs - joinMs) / 86400000)
  );
  const probationLocked =
    cfg.probationCondition !== "NONE" &&
    cfg.probationDays > 0 &&
    probationDaysCompleted < cfg.probationDays;

  const yearlyCap = Math.max(0, Number(employeeYearlyQuota ?? 0));

  const openingYearCarryForward = cfg.carryForwardYearEnd
    ? cfg.maxYearEndCarryForward > 0
      ? Math.min(Math.max(0, prevYearClosingCarry), cfg.maxYearEndCarryForward)
      : Math.max(0, prevYearClosingCarry)
    : 0;

  const monthlyLedger: FreeLeaveMonthlyLedgerItem[] = [];

  // Mode 1: ANYTIME (Full yearly quota available upfront)
  if (cfg.accrualMode === "ANYTIME") {
    let runningCarry = round2(openingYearCarryForward + yearlyCap);
    if (cfg.maxAccumulatedBalance > 0) {
      runningCarry = Math.min(runningCarry, cfg.maxAccumulatedBalance);
    }

    for (let m = 1; m <= 12; m++) {
      const openingCarry = m === 1 ? openingYearCarryForward : runningCarry;
      const earned = m === 1 ? yearlyCap : 0;
      let availableBeforeUse = round2(openingCarry + earned);
      if (cfg.maxAccumulatedBalance > 0) {
        availableBeforeUse = Math.min(
          availableBeforeUse,
          cfg.maxAccumulatedBalance
        );
      }
      const used = round2(yearFreeUsageByMonth[m] || 0);
      const closingBalance = Math.max(0, round2(availableBeforeUse - used));
      monthlyLedger.push({
        month: m,
        openingCarry,
        earned,
        availableBeforeUse,
        used,
        lapsed: 0,
        closingBalance,
      });
      runningCarry = closingBalance;
    }

    const usedThisYear = round2(
      Object.values(yearFreeUsageByMonth).reduce((s, v) => s + (v || 0), 0)
    );
    const usedBeforeThisMonth = round2(
      monthlyLedger
        .slice(0, targetMonth - 1)
        .reduce((s, x) => s + x.used, 0)
    );
    const usedThisMonth = round2(yearFreeUsageByMonth[targetMonth] || 0);
    const totalPool = round2(openingYearCarryForward + yearlyCap);
    const availableBeforeThisMonthUse = Math.max(
      0,
      round2(totalPool - usedBeforeThisMonth)
    );
    const rawAvailableNow = Math.max(0, round2(totalPool - usedThisYear));

    return {
      effectiveMode: cfg.accrualMode,
      carryForwardMonthly: true,
      deriveMonthlyFromYearlyQuota: cfg.deriveMonthlyFromYearlyQuota,
      includeCasualAndSickInFreePool: cfg.includeCasualAndSickInFreePool,
      modeSummaryLabel: formatFreeLeaveModeSummary(cfg, yearlyCap),
      yearlyCap,
      earnedPerMonth: round2(yearlyCap / 12),
      openingYearCarryForward,
      carriedFromPrevMonths: 0,
      totalCarriedIntoMonth: openingYearCarryForward,
      earnedThisMonth: targetMonth === 1 ? yearlyCap : 0,
      totalEarnedToDate: yearlyCap,
      usedThisYear,
      usedBeforeThisMonth,
      usedThisMonth,
      lapsedThisYear: 0,
      availableBeforeThisMonthUse: probationLocked
        ? 0
        : availableBeforeThisMonthUse,
      availableNow: probationLocked ? 0 : rawAvailableNow,
      remainingFutureToEarn: 0,
      probationLocked,
      probationDaysCompleted,
      probationDaysRequired: cfg.probationDays,
      monthlyLedger,
    };
  }

  // Earned Modes: EARNED_MONTHLY_CARRY | EARNED_MONTHLY_LAPSE | EARNED_PERIODIC | EARNED_BY_WORKDAYS
  // When deriveMonthlyFromYearlyQuota is true, the employee's assigned yearlyCap (e.g. 12) is earned monthly at (yearlyCap / 12) from Jan to Dec.
  const effectiveEarnedPerMonth =
    empOverride.useCustomRule && empOverride.earnedPerMonth !== undefined
      ? empOverride.earnedPerMonth
      : cfg.deriveMonthlyFromYearlyQuota
      ? round2(yearlyCap / 12)
      : cfg.earnedPerMonth;

  const policyDefaultYearly = Math.max(
    0,
    Number(policy.defaultYearlyFreeLeave ?? 12)
  );
  const bonusAllocation =
    !empOverride.useCustomRule &&
    !cfg.deriveMonthlyFromYearlyQuota &&
    yearlyCap > policyDefaultYearly
      ? round2(yearlyCap - policyDefaultYearly)
      : 0;

  let carry = round2(openingYearCarryForward + bonusAllocation);
  let cumulativeEarnedInYear = bonusAllocation;
  let cumulativeWorkdaysRemainder = 0;

  for (let m = 1; m <= 12; m++) {
    const empFactor = getEmploymentMonthFactor({
      year,
      month: m,
      employeeJoinDate,
      midYearJoinRule: cfg.midYearJoinRule,
      probationCondition: cfg.probationCondition,
      probationDays: cfg.probationDays,
    });

    let rawEarnedForMonth = 0;

    if (
      cfg.accrualMode === "EARNED_MONTHLY_CARRY" ||
      cfg.accrualMode === "EARNED_MONTHLY_LAPSE"
    ) {
      if (cfg.creditTiming === "END_OF_MONTH") {
        // At start/during month m, you receive the credit from completing month (m - 1)
        const prevFactor =
          m > 1
            ? getEmploymentMonthFactor({
                year,
                month: m - 1,
                employeeJoinDate,
                midYearJoinRule: cfg.midYearJoinRule,
                probationCondition: cfg.probationCondition,
                probationDays: cfg.probationDays,
              })
            : 0;
        rawEarnedForMonth = round2(effectiveEarnedPerMonth * prevFactor);
      } else {
        rawEarnedForMonth = round2(effectiveEarnedPerMonth * empFactor);
        // Ensure full-year Jan–Dec rounding (e.g., 10/12 = 0.83/mo) lands on exact yearlyCap in December
        if (
          m === 12 &&
          cfg.deriveMonthlyFromYearlyQuota &&
          empFactor === 1 &&
          yearlyCap > 0 &&
          Math.abs(yearlyCap - (cumulativeEarnedInYear + rawEarnedForMonth)) <= 0.1
        ) {
          rawEarnedForMonth = Math.max(
            0,
            round2(yearlyCap - cumulativeEarnedInYear)
          );
        }
      }
    } else if (cfg.accrualMode === "EARNED_PERIODIC") {
      const interval = Math.max(1, cfg.accrualIntervalMonths);
      const isCreditMonth =
        cfg.creditTiming === "END_OF_MONTH"
          ? m % interval === 0
          : (m - 1) % interval === 0;
      if (isCreditMonth) {
        rawEarnedForMonth = round2(cfg.earnedPerPeriod * empFactor);
      }
    } else if (cfg.accrualMode === "EARNED_BY_WORKDAYS") {
      const presentInM = Math.max(0, Number(yearPresentWorkdaysByMonth[m] || 0));
      const totalDaysPool = cumulativeWorkdaysRemainder + presentInM;
      const milestones = Math.floor(totalDaysPool / cfg.workdaysPerEarnedLeave);
      rawEarnedForMonth = round2(milestones * cfg.earnedPerWorkdayMilestone);
      cumulativeWorkdaysRemainder =
        totalDaysPool - milestones * cfg.workdaysPerEarnedLeave;
    }

    // Cap cumulative earned within the year by yearlyCap (when yearlyCap > 0)
    const remainingYearlyRoom = Math.max(
      0,
      round2(yearlyCap - cumulativeEarnedInYear)
    );
    const earned =
      yearlyCap > 0
        ? Math.min(rawEarnedForMonth, remainingYearlyRoom)
        : rawEarnedForMonth;
    cumulativeEarnedInYear = round2(cumulativeEarnedInYear + earned);

    const openingCarry = carry;
    let availableBeforeUse = round2(openingCarry + earned);
    if (cfg.maxAccumulatedBalance > 0) {
      availableBeforeUse = Math.min(
        availableBeforeUse,
        cfg.maxAccumulatedBalance
      );
    }

    const used = round2(yearFreeUsageByMonth[m] || 0);
    const remainingAfterUse = Math.max(0, round2(availableBeforeUse - used));

    const shouldCarry =
      cfg.accrualMode === "EARNED_MONTHLY_LAPSE"
        ? false
        : cfg.carryForwardMonthly;

    const lapsed = shouldCarry || m === 12 ? 0 : remainingAfterUse;
    const closingBalance = shouldCarry ? remainingAfterUse : 0;

    monthlyLedger.push({
      month: m,
      openingCarry,
      earned,
      availableBeforeUse,
      used,
      lapsed,
      closingBalance: m === targetMonth ? remainingAfterUse : closingBalance,
    });

    carry = closingBalance;
  }

  const targetEntry = monthlyLedger[targetMonth - 1];
  const totalEarnedToDate = round2(
    bonusAllocation +
      monthlyLedger.slice(0, targetMonth).reduce((s, x) => s + x.earned, 0)
  );
  const totalFullYearEarnable = round2(
    bonusAllocation + monthlyLedger.reduce((s, x) => s + x.earned, 0)
  );
  const remainingFutureToEarn = Math.max(
    0,
    round2(totalFullYearEarnable - totalEarnedToDate)
  );

  const usedThisYear = round2(
    Object.values(yearFreeUsageByMonth).reduce((s, v) => s + (v || 0), 0)
  );
  const usedBeforeThisMonth = round2(
    monthlyLedger.slice(0, targetMonth - 1).reduce((s, x) => s + x.used, 0)
  );
  const usedThisMonth = round2(yearFreeUsageByMonth[targetMonth] || 0);
  const lapsedThisYear = round2(
    monthlyLedger.slice(0, targetMonth - 1).reduce((s, x) => s + x.lapsed, 0)
  );

  // Separate previous-year rollover from intra-year monthly carry-forward for clarity
  const totalCarriedIntoMonth = targetEntry.openingCarry;
  const carriedFromPrevMonths = Math.max(
    0,
    round2(totalCarriedIntoMonth - openingYearCarryForward)
  );

  // Account for any Free Leave already booked in future months (> targetMonth) so total year cap isn't exceeded
  const usedInFutureMonths = round2(
    monthlyLedger.slice(targetMonth).reduce((s, x) => s + x.used, 0)
  );
  const maxRemainingYearCap = Math.max(
    0,
    round2(openingYearCarryForward + yearlyCap - usedThisYear)
  );

  const rawAvailableBeforeThisMonthUse = Math.min(
    targetEntry.availableBeforeUse,
    round2(maxRemainingYearCap + usedThisMonth + usedInFutureMonths)
  );
  const rawAvailableNow = Math.min(
    Math.max(0, round2(targetEntry.availableBeforeUse - usedThisMonth)),
    maxRemainingYearCap
  );

  return {
    effectiveMode: cfg.accrualMode,
    carryForwardMonthly:
      cfg.accrualMode === "EARNED_MONTHLY_LAPSE"
        ? false
        : cfg.carryForwardMonthly,
    deriveMonthlyFromYearlyQuota: cfg.deriveMonthlyFromYearlyQuota,
    includeCasualAndSickInFreePool: cfg.includeCasualAndSickInFreePool,
    modeSummaryLabel: formatFreeLeaveModeSummary(cfg, yearlyCap),
    yearlyCap,
    earnedPerMonth: effectiveEarnedPerMonth,
    openingYearCarryForward,
    carriedFromPrevMonths,
    totalCarriedIntoMonth,
    earnedThisMonth: targetEntry.earned,
    totalEarnedToDate,
    usedThisYear,
    usedBeforeThisMonth,
    usedThisMonth,
    lapsedThisYear,
    availableBeforeThisMonthUse: probationLocked
      ? 0
      : rawAvailableBeforeThisMonthUse,
    availableNow: probationLocked ? 0 : rawAvailableNow,
    remainingFutureToEarn,
    probationLocked,
    probationDaysCompleted,
    probationDaysRequired: cfg.probationDays,
    monthlyLedger,
  };
}

export function collectMonthlyPresentWorkdays(
  year: number,
  attendances: Array<{ date: string; status: string }>
): Record<number, number> {
  const yearPrefix = `${year}-`;
  const map: Record<number, number> = {};
  for (let m = 1; m <= 12; m++) map[m] = 0;
  for (const a of attendances) {
    if (!a.date.startsWith(yearPrefix)) continue;
    const m = Number(a.date.slice(5, 7));
    if (m < 1 || m > 12) continue;
    if (a.status === "PRESENT" || a.status === "LATE") {
      map[m] = round2(map[m] + 1);
    } else if (a.status === "HALF_DAY") {
      map[m] = round2(map[m] + 0.5);
    }
  }
  return map;
}

export function computePrevYearClosingCarry(params: {
  prevYear: number;
  employeeJoinDate: string;
  employeeYearlyQuota: number;
  employeeCustomJson?: string | null;
  policy: PolicyRowLike;
  prevYearLeaves: Array<{
    leaveType: string;
    startDate: string;
    endDate: string;
    isHalfDay?: boolean;
    daysCount: number;
    paidPortionDays: number;
    unpaidPortionDays: number;
    deductSalary: boolean;
    deductModeUsed?: string;
    status?: string;
  }>;
  prevYearAttendances: Array<{
    date: string;
    status: string;
    leaveType: string | null;
    deductSalary: boolean;
    leaveRecordId?: string | null;
  }>;
  workingDays?: number[];
  holidaySet?: Set<string>;
}): number {
  const {
    prevYear,
    employeeJoinDate,
    employeeYearlyQuota,
    employeeCustomJson,
    policy,
    prevYearLeaves,
    prevYearAttendances,
    workingDays,
    holidaySet,
  } = params;

  const [jy] = (employeeJoinDate || "2020-01-01").split("-").map(Number);
  if (jy && jy > prevYear) return 0;

  const baseCfg = parseFreeLeaveCustomConfig(policy);
  const prevUsage = collectMonthlyFreeLeaveUsage({
    year: prevYear,
    leaves: prevYearLeaves,
    directAttendances: prevYearAttendances,
    workingDays,
    holidaySet,
    includeCasualAndSick: baseCfg.includeCasualAndSickInFreePool,
  });
  const prevWorkdays = collectMonthlyPresentWorkdays(
    prevYear,
    prevYearAttendances
  );
  const dec31 = calculateFreeLeaveBalance({
    targetDate: `${prevYear}-12-31`,
    employeeJoinDate,
    employeeYearlyQuota,
    employeeCustomJson,
    policy: {
      ...policy,
      freeLeaveConfigJson: JSON.stringify({
        ...baseCfg,
        carryForwardYearEnd: false,
      }),
    },
    yearFreeUsageByMonth: prevUsage,
    prevYearClosingCarry: 0,
    yearPresentWorkdaysByMonth: prevWorkdays,
  });

  // If monthly carry-forward is disabled (lapse mode), only Dec's unused could ever be left on Dec 31
  return Math.max(0, dec31.availableNow);
}

export function buildLeaveDateAllocations(params: {
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  leaveType: string;
  paidPortionDays: number;
  unpaidPortionDays: number;
  deductSalary: boolean;
  deductModeUsed: "JUST_TAKEN" | "SANDWICH" | string;
  workingDays: number[];
  holidaySet: Set<string>;
}): Array<{
  date: string;
  status: "ON_LEAVE" | "HALF_DAY";
  leaveType: string;
  deductSalary: boolean;
}> {
  const {
    startDate,
    endDate,
    isHalfDay,
    leaveType,
    paidPortionDays,
    unpaidPortionDays,
    deductSalary,
    deductModeUsed,
    workingDays,
    holidaySet,
  } = params;

  const dates = getDatesBetween(startDate, isHalfDay ? startDate : endDate);
  const targetDates = dates.filter((dateStr) => {
    if (dates.length === 1) return true;
    if (deductModeUsed === "SANDWICH") return true;
    return isScheduledWorkingDay(dateStr, workingDays, holidaySet);
  });
  const effectiveDates = targetDates.length > 0 ? targetDates : dates.slice(0, 1);

  if (isHalfDay) {
    const dt = effectiveDates[0] || startDate;
    const isUnpaid =
      leaveType === "UNPAID" ||
      unpaidPortionDays >= 0.5 ||
      (paidPortionDays <= 0 && deductSalary);
    return [
      {
        date: dt,
        status: "HALF_DAY",
        leaveType: isUnpaid ? "UNPAID" : leaveType,
        deductSalary: isUnpaid,
      },
    ];
  }

  // Pure unpaid leave
  if (
    leaveType === "UNPAID" ||
    (paidPortionDays <= 0 && (unpaidPortionDays > 0 || deductSalary))
  ) {
    return effectiveDates.map((dt) => ({
      date: dt,
      status: "ON_LEAVE",
      leaveType: "UNPAID",
      deductSalary: true,
    }));
  }

  // Split Free-Pool (FREE / CASUAL / SICK) + Unpaid leave:
  // First paidPortionDays are paid under leaveType, trailing unpaidPortionDays are UNPAID
  if (
    (leaveType === "FREE" || leaveType === "CASUAL" || leaveType === "SICK") &&
    unpaidPortionDays > 0 &&
    paidPortionDays > 0
  ) {
    let freeWholeDaysLeft = Math.round(paidPortionDays);
    return effectiveDates.map((dt) => {
      if (freeWholeDaysLeft > 0) {
        freeWholeDaysLeft -= 1;
        return {
          date: dt,
          status: "ON_LEAVE",
          leaveType,
          deductSalary: false,
        };
      }
      return {
        date: dt,
        status: "ON_LEAVE",
        leaveType: "UNPAID",
        deductSalary: true,
      };
    });
  }

  // Pure Free / Casual / Sick / Paid leave
  const shouldDeduct =
    leaveType === "FREE" || paidPortionDays > 0 ? false : Boolean(deductSalary);
  return effectiveDates.map((dt) => ({
    date: dt,
    status: "ON_LEAVE",
    leaveType,
    deductSalary: shouldDeduct,
  }));
}


