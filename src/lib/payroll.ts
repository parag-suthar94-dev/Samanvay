import {
  calculatePerDaySalary,
  countScheduledWorkingDaysInMonth,
  getDatesBetween,
  isScheduledWorkingDay,
  parseWorkingDays,
} from "@/lib/utils";
import {
  calculateFreeLeaveBalance,
  isFreePoolLeaveType,
  parseFreeLeaveCustomConfig,
  type FreeLeaveBalanceResult,
} from "@/lib/free-leave-policy";
import {
  isContractBasedEmployment,
  resolveTdsValues,
} from "@/lib/contract-rules";

export interface PolicyConfig {
  companyName: string;
  companyAddress: string;
  workingDays: string;
  weeklyWorkingHours?: number;
  salaryDivisorMode: string;
  defaultYearlyFreeLeave: number;
  maxFreeLeavePerMonth: number;
  maxConsecutiveFreeLeave: number;
  freeLeaveAccrualMode: string; // ANYTIME | EARNED_MONTHLY_CARRY | EARNED_MONTHLY_LAPSE | EARNED_PERIODIC | EARNED_BY_WORKDAYS | MONTHLY_ACCRUAL | AFTER_PROBATION
  freeLeaveConfigJson?: string | null;
  probationDays: number;
  allowHalfDayFreeLeave: boolean;
  excessFreeLeaveAction: string; // AUTO_UNPAID | BLOCK
  leaveDeductMode: string; // JUST_TAKEN | SANDWICH
  sandwichScope: string; // ALL_LEAVES | UNPAID_AND_ABSENT_ONLY
  sandwichBridgeSeparate: boolean;
}

export function computeSpanLeaveDays(params: {
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  workingDays: number[];
  holidaySet: Set<string>;
  deductMode: "JUST_TAKEN" | "SANDWICH";
}): {
  totalDays: number;
  workingDaysTaken: number;
  sandwichDaysAdded: number;
  sandwichedDates: string[];
} {
  const {
    startDate,
    endDate,
    isHalfDay,
    workingDays,
    holidaySet,
    deductMode,
  } = params;

  if (isHalfDay) {
    return {
      totalDays: 0.5,
      workingDaysTaken: 0.5,
      sandwichDaysAdded: 0,
      sandwichedDates: [],
    };
  }

  const dates = getDatesBetween(startDate, endDate);
  if (dates.length === 0) {
    return {
      totalDays: 0,
      workingDaysTaken: 0,
      sandwichDaysAdded: 0,
      sandwichedDates: [],
    };
  }

  if (dates.length === 1) {
    return {
      totalDays: 1,
      workingDaysTaken: 1,
      sandwichDaysAdded: 0,
      sandwichedDates: [],
    };
  }

  const scheduled = dates.filter((dt) =>
    isScheduledWorkingDay(dt, workingDays, holidaySet)
  );
  const nonScheduled = dates.filter(
    (dt) => !isScheduledWorkingDay(dt, workingDays, holidaySet)
  );

  const workingDaysTaken = scheduled.length > 0 ? scheduled.length : 1;

  if (deductMode === "SANDWICH" && scheduled.length >= 2) {
    const firstWork = scheduled[0];
    const lastWork = scheduled[scheduled.length - 1];
    // Any Weekly Off or Holiday strictly between the first and last working leave day is sandwiched
    const sandwichedDates = nonScheduled.filter(
      (dt) => dt > firstWork && dt < lastWork
    );
    const sandwichDaysAdded = sandwichedDates.length;
    return {
      totalDays: workingDaysTaken + sandwichDaysAdded,
      workingDaysTaken,
      sandwichDaysAdded,
      sandwichedDates,
    };
  }

  return {
    totalDays: workingDaysTaken,
    workingDaysTaken,
    sandwichDaysAdded: 0,
    sandwichedDates: [],
  };
}

export function evaluateFreeLeaveConditions(params: {
  requestedDays: number;
  isHalfDay: boolean;
  startDate: string;
  employeeJoinDate: string;
  employeeYearlyQuota: number;
  employeeMonthlyCap: number | null;
  employeeCustomJson?: string | null;
  usedFreeThisYear: number;
  usedFreeThisMonth: number;
  yearFreeUsageByMonth?: Record<number, number>;
  prevYearClosingCarry?: number;
  yearPresentWorkdaysByMonth?: Record<number, number>;
  appliedOnDate?: string;
  enforceAdvanceNotice?: boolean;
  policy: PolicyConfig;
}): {
  blocked: boolean;
  allowedFreeDays: number;
  excessUnpaidDays: number;
  violations: string[];
  balance: FreeLeaveBalanceResult;
} {
  const {
    requestedDays,
    isHalfDay,
    startDate,
    employeeJoinDate,
    employeeYearlyQuota,
    employeeMonthlyCap,
    employeeCustomJson,
    usedFreeThisYear,
    usedFreeThisMonth,
    yearFreeUsageByMonth,
    prevYearClosingCarry = 0,
    yearPresentWorkdaysByMonth,
    appliedOnDate,
    enforceAdvanceNotice = false,
    policy,
  } = params;

  const targetMonth = Math.min(
    12,
    Math.max(1, Number(startDate.split("-")[1] || 1))
  );

  // Build fallback month usage map if caller only passed totals
  let usageMap = yearFreeUsageByMonth;
  if (!usageMap) {
    usageMap = {};
    for (let m = 1; m <= 12; m++) usageMap[m] = 0;
    const priorUsed = Math.max(0, usedFreeThisYear - usedFreeThisMonth);
    if (targetMonth > 1) {
      usageMap[1] = priorUsed;
    }
    usageMap[targetMonth] =
      targetMonth === 1 ? usedFreeThisYear : usedFreeThisMonth;
  }

  const customCfg = parseFreeLeaveCustomConfig(policy);
  const balance = calculateFreeLeaveBalance({
    targetDate: startDate,
    employeeJoinDate,
    employeeYearlyQuota,
    employeeCustomJson,
    policy,
    yearFreeUsageByMonth: usageMap,
    prevYearClosingCarry,
    yearPresentWorkdaysByMonth,
  });

  const violations: string[] = [];
  let maxAllowedNow = requestedDays;

  // 1. Half-day rule
  if (isHalfDay && !policy.allowHalfDayFreeLeave) {
    violations.push("Half-day Free Leave is disabled by company policy");
    maxAllowedNow = 0;
  }

  // 2. Minimum Advance Notice rule (for employee self-service requests when configured)
  if (enforceAdvanceNotice && customCfg.minAdvanceNoticeDays > 0 && appliedOnDate) {
    const [ay, am, ad] = appliedOnDate.split("-").map(Number);
    const [sy, sm, sd] = startDate.split("-").map(Number);
    const appMs = Date.UTC(ay, am - 1, ad);
    const startMs = Date.UTC(sy, sm - 1, sd);
    const noticeDays = Math.floor((startMs - appMs) / 86400000);
    if (noticeDays < customCfg.minAdvanceNoticeDays) {
      violations.push(
        `Free Leave requires at least ${customCfg.minAdvanceNoticeDays} day(s) advance notice`
      );
      maxAllowedNow = 0;
    }
  }

  // 3. Probation rule
  if (balance.probationLocked) {
    violations.push(
      `Free Leave requires completing ${balance.probationDaysRequired} probation days (${balance.probationDaysCompleted} days completed)`
    );
    maxAllowedNow = 0;
  }

  // 4. Earned / Carry-Forward / Yearly Balance rule
  if (!balance.probationLocked && requestedDays > balance.availableNow) {
    if (balance.effectiveMode === "EARNED_MONTHLY_CARRY") {
      violations.push(
        `Exceeds available Earned Free Leave (${balance.availableNow}d available: ${balance.totalCarriedIntoMonth}d carried forward + ${balance.earnedThisMonth}d earned this month${
          balance.usedThisMonth > 0 ? ` − ${balance.usedThisMonth}d used` : ""
        })`
      );
    } else if (balance.effectiveMode === "EARNED_MONTHLY_LAPSE") {
      violations.push(
        `Exceeds this month's Earned Free Leave (${balance.availableNow}d left of ${balance.earnedThisMonth}d earned this month; unused monthly leaves do not carry forward)`
      );
    } else if (
      balance.effectiveMode === "EARNED_PERIODIC" ||
      balance.effectiveMode === "EARNED_BY_WORKDAYS"
    ) {
      violations.push(
        `Exceeds earned Free Leave balance (${balance.availableNow}d available up to this month)`
      );
    } else {
      violations.push(
        `Exceeds yearly Free Leave balance (${balance.availableNow}d left of ${balance.yearlyCap}/yr)`
      );
    }
    maxAllowedNow = Math.min(maxAllowedNow, balance.availableNow);
  }

  // 5. Monthly Cap rule (0 = allow full accumulated / available balance)
  const monthlyCap =
    employeeMonthlyCap !== null && employeeMonthlyCap !== undefined
      ? employeeMonthlyCap
      : policy.maxFreeLeavePerMonth;
  if (monthlyCap > 0) {
    const remainingMonth = Math.max(0, monthlyCap - balance.usedThisMonth);
    if (requestedDays > remainingMonth) {
      violations.push(
        `Exceeds monthly Free Leave usage cap of ${monthlyCap}d/month (${balance.usedThisMonth}d already used this month)`
      );
      maxAllowedNow = Math.min(maxAllowedNow, remainingMonth);
    }
  }

  // 6. Max Consecutive Days rule
  if (
    policy.maxConsecutiveFreeLeave > 0 &&
    requestedDays > policy.maxConsecutiveFreeLeave
  ) {
    violations.push(
      `Exceeds max consecutive Free Leave limit of ${policy.maxConsecutiveFreeLeave} days at a time`
    );
    maxAllowedNow = Math.min(maxAllowedNow, policy.maxConsecutiveFreeLeave);
  }

  const allowedFreeDays = Math.max(0, maxAllowedNow);
  const excessUnpaidDays = Math.max(
    0,
    Math.round((requestedDays - allowedFreeDays) * 100) / 100
  );

  if (excessUnpaidDays > 0 && policy.excessFreeLeaveAction === "BLOCK") {
    return {
      blocked: true,
      allowedFreeDays,
      excessUnpaidDays,
      violations,
      balance,
    };
  }

  return {
    blocked: false,
    allowedFreeDays,
    excessUnpaidDays,
    violations,
    balance,
  };
}

export function detectMonthlyBridgeSandwichDays(params: {
  year: number;
  monthNum: number;
  workingDays: number[];
  holidaySet: Set<string>;
  attendanceByDate: Record<
    string,
    { status: string; leaveType?: string | null; deductSalary?: boolean }
  >;
  alreadyCountedDates: Set<string>;
  sandwichScope: string; // ALL_LEAVES | UNPAID_AND_ABSENT_ONLY
}): number {
  const {
    year,
    monthNum,
    workingDays,
    holidaySet,
    attendanceByDate,
    alreadyCountedDates,
    sandwichScope,
  } = params;

  const daysInMonth = new Date(year, monthNum, 0).getDate();
  const mStr = String(monthNum).padStart(2, "0");
  const allDates: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    allDates.push(`${year}-${mStr}-${String(d).padStart(2, "0")}`);
  }

  function triggersSandwich(dt: string): boolean {
    const rec = attendanceByDate[dt];
    if (!rec) return false;
    if (rec.status === "ABSENT") return true;
    if (rec.status === "ON_LEAVE") {
      if (sandwichScope === "UNPAID_AND_ABSENT_ONLY") {
        return Boolean(rec.deductSalary || rec.leaveType === "UNPAID");
      }
      return true;
    }
    return false;
  }

  let extraSandwich = 0;
  let i = 0;
  while (i < allDates.length) {
    const dt = allDates[i];
    if (!isScheduledWorkingDay(dt, workingDays, holidaySet)) {
      const blockStart = i;
      while (
        i < allDates.length &&
        !isScheduledWorkingDay(allDates[i], workingDays, holidaySet)
      ) {
        i++;
      }
      const blockEnd = i - 1;
      const prevWorkIdx = blockStart - 1;
      const nextWorkIdx = i;

      if (prevWorkIdx >= 0 && nextWorkIdx < allDates.length) {
        const prevDate = allDates[prevWorkIdx];
        const nextDate = allDates[nextWorkIdx];
        if (triggersSandwich(prevDate) && triggersSandwich(nextDate)) {
          for (let k = blockStart; k <= blockEnd; k++) {
            const nonWorkDt = allDates[k];
            if (
              !alreadyCountedDates.has(nonWorkDt) &&
              !attendanceByDate[nonWorkDt]
            ) {
              extraSandwich += 1;
            }
          }
        }
      }
    } else {
      i++;
    }
  }

  return extraSandwich;
}

export function calculateMonthlyEmployeePayroll(params: {
  employee: {
    id: string;
    employeeType?: string | null;
    jobRole?: string | null;
    isContractRole?: boolean | null;
    roleName?: string | null;
    monthlySalary: number;
    basicSalary: number;
    hraSalary: number;
    specialAllowance: number;
    pfDeduction: number;
    ptDeduction: number;
    tdsDeduction?: number;
    tdsMode?: string;
    tdsPercent?: number;
  };
  month: string; // YYYY-MM
  attendances: Array<{
    date: string;
    status: string;
    leaveType: string | null;
    deductSalary: boolean;
    leaveRecordId: string | null;
  }>;
  leavesInMonth: Array<{
    id: string;
    startDate: string;
    endDate: string;
    leaveType: string;
    daysCount: number;
    sandwichDaysAdded: number;
    paidPortionDays?: number;
    unpaidPortionDays: number;
    deductModeUsed: string;
    deductSalary: boolean;
    status: string;
  }>;
  policy: PolicyConfig;
  holidaySet: Set<string>;
  overrideDeductMode?: "JUST_TAKEN" | "SANDWICH";
  bonusAmount?: number;
  otherDeduction?: number;
}) {
  const {
    employee,
    month,
    attendances,
    leavesInMonth,
    policy,
    holidaySet,
    overrideDeductMode,
    bonusAmount = 0,
    otherDeduction = 0,
  } = params;

  const [year, monthNum] = month.split("-").map(Number);
  const totalCalendarDays = new Date(year, monthNum, 0).getDate();
  const workingDays = parseWorkingDays(policy.workingDays);
  const scheduledWorkDays = countScheduledWorkingDaysInMonth(
    year,
    monthNum,
    workingDays,
    holidaySet
  );

  const deductMode: "JUST_TAKEN" | "SANDWICH" =
    overrideDeductMode ||
    (policy.leaveDeductMode === "SANDWICH" ? "SANDWICH" : "JUST_TAKEN");

  const customCfg = parseFreeLeaveCustomConfig(policy);
  const unifiedPool = customCfg.includeCasualAndSickInFreePool;

  let presentDays = 0;
  let paidLeaveDays = 0;
  let freeLeaveDays = 0;
  let unpaidLeaveDays = 0;
  let absentDays = 0;

  const attendanceByDate: Record<
    string,
    { status: string; leaveType?: string | null; deductSalary?: boolean }
  > = {};

  for (const att of attendances) {
    attendanceByDate[att.date] = att;
    if (att.status === "PRESENT" || att.status === "LATE") {
      presentDays += 1;
    } else if (att.status === "HALF_DAY") {
      presentDays += 0.5;
      if (att.deductSalary || att.leaveType === "UNPAID") {
        unpaidLeaveDays += 0.5;
      } else {
        paidLeaveDays += 0.5;
        if (isFreePoolLeaveType(att.leaveType, unifiedPool)) {
          freeLeaveDays += 0.5;
        }
      }
    } else if (att.status === "ON_LEAVE") {
      if (att.deductSalary || att.leaveType === "UNPAID") {
        unpaidLeaveDays += 1;
      } else {
        paidLeaveDays += 1;
        if (isFreePoolLeaveType(att.leaveType, unifiedPool)) {
          freeLeaveDays += 1;
        }
      }
    } else if (att.status === "ABSENT") {
      absentDays += 1;
    }
  }

  // Also check if any approved Free-Pool Leave in this month had an auto-split unpaidPortionDays
  // (e.g., 5 days requested in April where 4 were Earned Free Pool and 1 auto-converted to Unpaid)
  const alreadySandwichedDates = new Set<string>();
  let spanSandwichLopDays = 0;

  for (const lv of leavesInMonth) {
    if (lv.status !== "APPROVED") continue;

    // Reconcile 0.5-day fractional auto-split if paidPortionDays has a half-day fraction on full-day span
    if (
      isFreePoolLeaveType(lv.leaveType, unifiedPool) &&
      (lv.paidPortionDays ?? 0) > 0 &&
      lv.unpaidPortionDays > 0 &&
      (lv.paidPortionDays ?? 0) % 1 !== 0 &&
      lv.startDate.slice(0, 7) === month &&
      lv.endDate.slice(0, 7) === month
    ) {
      const roundedPaid = Math.round(lv.paidPortionDays ?? 0);
      const diff = roundedPaid - (lv.paidPortionDays ?? 0); // e.g. +0.5
      if (diff !== 0) {
        freeLeaveDays = Math.max(0, Math.round((freeLeaveDays - diff) * 100) / 100);
        paidLeaveDays = Math.max(0, Math.round((paidLeaveDays - diff) * 100) / 100);
        unpaidLeaveDays = Math.max(0, Math.round((unpaidLeaveDays + diff) * 100) / 100);
      }
    }

    const clampedStart =
      lv.startDate < `${month}-01` ? `${month}-01` : lv.startDate;
    const monthEndStr = `${month}-${String(totalCalendarDays).padStart(2, "0")}`;
    const clampedEnd = lv.endDate > monthEndStr ? monthEndStr : lv.endDate;

    const spanCalc = computeSpanLeaveDays({
      startDate: clampedStart,
      endDate: clampedEnd,
      isHalfDay: false,
      workingDays,
      holidaySet,
      deductMode,
    });

    if (deductMode === "SANDWICH" && spanCalc.sandwichDaysAdded > 0) {
      for (const sd of spanCalc.sandwichedDates) {
        alreadySandwichedDates.add(sd);
      }
      const applies =
        policy.sandwichScope === "ALL_LEAVES" ||
        lv.deductSalary ||
        lv.leaveType === "UNPAID";
      if (applies) {
        spanSandwichLopDays += spanCalc.sandwichDaysAdded;
      }
    }
  }

  let bridgeSandwichDays = 0;
  if (deductMode === "SANDWICH" && policy.sandwichBridgeSeparate) {
    bridgeSandwichDays = detectMonthlyBridgeSandwichDays({
      year,
      monthNum,
      workingDays,
      holidaySet,
      attendanceByDate,
      alreadyCountedDates: alreadySandwichedDates,
      sandwichScope: policy.sandwichScope,
    });
  }

  const sandwichExtraDays = spanSandwichLopDays + bridgeSandwichDays;
  const totalLopDays = unpaidLeaveDays + absentDays + sandwichExtraDays;

  const onContract = isContractBasedEmployment({
    employeeType: employee.employeeType,
    jobRole: employee.jobRole,
    roleName: employee.roleName,
    isContractRole: employee.isContractRole,
  });

  // For Contract-based personnel: count strictly from Salary (from the contract)
  // For all non-contract personnel: count strictly from Monthly Salary Breakdown & Statutory Deductions
  const rawComponentsSum =
    Math.max(0, employee.basicSalary || 0) +
    Math.max(0, employee.hraSalary || 0) +
    Math.max(0, employee.specialAllowance || 0);

  let effectiveBaseSalary = employee.monthlySalary;
  let basicEarned = 0;
  let hraEarned = 0;
  let allowanceEarned = 0;

  if (onContract) {
    effectiveBaseSalary = Math.max(0, employee.monthlySalary || 0);
    basicEarned =
      employee.basicSalary > 0
        ? Math.min(employee.basicSalary, effectiveBaseSalary)
        : effectiveBaseSalary;
    hraEarned = 0;
    allowanceEarned = Math.max(
      0,
      Math.round((effectiveBaseSalary - basicEarned) * 100) / 100
    );
  } else {
    effectiveBaseSalary =
      rawComponentsSum > 0 ? rawComponentsSum : Math.max(0, employee.monthlySalary || 0);
    const scale =
      rawComponentsSum > 0 ? effectiveBaseSalary / rawComponentsSum : 1;
    basicEarned = Math.round(employee.basicSalary * scale * 100) / 100;
    hraEarned = Math.round(employee.hraSalary * scale * 100) / 100;
    allowanceEarned =
      Math.round((effectiveBaseSalary - basicEarned - hraEarned) * 100) / 100;
  }

  const safeBonusAmount = Number.isFinite(bonusAmount)
    ? Math.max(0, Math.round(bonusAmount * 100) / 100)
    : 0;
  const safeOtherDeduction = Number.isFinite(otherDeduction)
    ? Math.max(0, Math.round(otherDeduction * 100) / 100)
    : 0;

  const grossSalary =
    Math.round((effectiveBaseSalary + safeBonusAmount) * 100) / 100;

  const perDayRate = calculatePerDaySalary(
    effectiveBaseSalary,
    `${month}-01`,
    policy.salaryDivisorMode,
    workingDays,
    holidaySet
  );

  const lopDeduction = Math.round(totalLopDays * perDayRate * 100) / 100;
  const pfDeduction = onContract
    ? 0
    : Math.max(
        0,
        Math.round(
          (Number.isFinite(employee.pfDeduction) ? employee.pfDeduction : 0) *
            100
        ) / 100
      );
  const ptDeduction = onContract
    ? 0
    : Math.max(
        0,
        Math.round(
          (Number.isFinite(employee.ptDeduction) ? employee.ptDeduction : 0) *
            100
        ) / 100
      );
  const tdsResolved = resolveTdsValues({
    monthlyCtc: effectiveBaseSalary,
    tdsMode: employee.tdsMode,
    tdsPercent: employee.tdsPercent,
    tdsDeduction: employee.tdsDeduction,
  });
  const tdsDeduction = tdsResolved.tdsDeduction;
  const totalDeductions =
    Math.round(
      (lopDeduction +
        pfDeduction +
        ptDeduction +
        tdsDeduction +
        safeOtherDeduction) *
        100
    ) / 100;
  const netPayable = Math.max(
    0,
    Math.round((grossSalary - totalDeductions) * 100) / 100
  );

  return {
    totalCalendarDays,
    scheduledWorkDays,
    presentDays,
    paidLeaveDays,
    freeLeaveDays,
    unpaidLeaveDays,
    absentDays,
    sandwichExtraDays,
    totalLopDays,
    basicEarned,
    hraEarned,
    allowanceEarned,
    bonusAmount: safeBonusAmount,
    grossSalary,
    lopDeduction,
    pfDeduction,
    ptDeduction,
    tdsDeduction,
    otherDeduction: safeOtherDeduction,
    totalDeductions,
    netPayable,
    deductModeApplied: deductMode,
  };
}

export function amountInWordsINR(amount: number): string {
  const num = Math.round(Math.max(0, amount));
  if (num === 0) return "Rupees Zero Only";

  const ones = [
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
  ];
  const tens = [
    "",
    "",
    "Twenty",
    "Thirty",
    "Forty",
    "Fifty",
    "Sixty",
    "Seventy",
    "Eighty",
    "Ninety",
  ];

  function twoDigits(n: number): string {
    if (n < 20) return ones[n];
    const t = Math.floor(n / 10);
    const o = n % 10;
    return `${tens[t]}${o ? " " + ones[o] : ""}`;
  }

  function threeDigits(n: number): string {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    if (h === 0) return twoDigits(rem);
    return `${ones[h]} Hundred${rem ? " " + twoDigits(rem) : ""}`;
  }

  const parts: string[] = [];
  let rem = num;

  const crore = Math.floor(rem / 10000000);
  rem %= 10000000;
  if (crore > 0) parts.push(`${threeDigits(crore)} Crore`);

  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);

  const thousand = Math.floor(rem / 1000);
  rem %= 1000;
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);

  if (rem > 0) parts.push(threeDigits(rem));

  return `Rupees ${parts.join(" ")} Only`;
}
