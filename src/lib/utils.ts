export function calculateHoursWorked(
  checkIn?: string | null,
  checkOut?: string | null
): number | null {
  if (!checkIn || !checkOut) return null;
  const [inH, inM] = checkIn.split(":").map(Number);
  const [outH, outM] = checkOut.split(":").map(Number);
  if (
    Number.isNaN(inH) ||
    Number.isNaN(inM) ||
    Number.isNaN(outH) ||
    Number.isNaN(outM)
  ) {
    return null;
  }
  let totalMinutes = outH * 60 + outM - (inH * 60 + inM);
  if (totalMinutes < 0) {
    totalMinutes += 24 * 60;
  }
  return Math.round((totalMinutes / 60) * 100) / 100;
}

export function formatHours(hours?: number | null): string {
  if (hours == null || Number.isNaN(hours)) return "—";
  const wholeHours = Math.floor(hours);
  const mins = Math.round((hours - wholeHours) * 60);
  if (mins === 60) return `${wholeHours + 1}h 00m`;
  return `${wholeHours}h ${String(mins).padStart(2, "0")}m`;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function getDatesBetween(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const [sy, sm, sd] = startDate.split("-").map(Number);
  const [ey, em, ed] = endDate.split("-").map(Number);
  const cur = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  if (cur > end) return [];

  while (cur <= end) {
    const y = cur.getUTCFullYear();
    const m = String(cur.getUTCMonth() + 1).padStart(2, "0");
    const d = String(cur.getUTCDate()).padStart(2, "0");
    dates.push(`${y}-${m}-${d}`);
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

export function parseWorkingDays(workingDaysStr?: string | null): number[] {
  if (!workingDaysStr) return [1, 2, 3, 4, 5, 6];
  const nums = workingDaysStr
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => !Number.isNaN(n) && n >= 0 && n <= 6);
  return nums.length > 0 ? Array.from(new Set(nums)).sort() : [1, 2, 3, 4, 5, 6];
}

export function getDayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).getDay();
}

const DOW_INFO: Record<
  number,
  { dayName: string; pluralName: string; shortName: string }
> = {
  0: { dayName: "Sunday", pluralName: "Sundays", shortName: "Sun" },
  1: { dayName: "Monday", pluralName: "Mondays", shortName: "Mon" },
  2: { dayName: "Tuesday", pluralName: "Tuesdays", shortName: "Tue" },
  3: { dayName: "Wednesday", pluralName: "Wednesdays", shortName: "Wed" },
  4: { dayName: "Thursday", pluralName: "Thursdays", shortName: "Thu" },
  5: { dayName: "Friday", pluralName: "Fridays", shortName: "Fri" },
  6: { dayName: "Saturday", pluralName: "Saturdays", shortName: "Sat" },
};

export function isDeclaredPublicHoliday(holiday: {
  type?: string | null;
}): boolean {
  return String(holiday.type || "PUBLIC").toUpperCase() !== "OPTIONAL";
}

export function buildDeclaredHolidaySet(
  holidays: Array<{ date: string; type?: string | null }>
): Set<string> {
  const set = new Set<string>();
  for (const h of holidays) {
    if (h?.date && isDeclaredPublicHoliday(h)) {
      set.add(h.date);
    }
  }
  return set;
}

export interface MonthlyWorkingDaysBreakdown {
  month: string;
  year: number;
  monthNumber: number;
  totalCalendarDays: number;
  workingDaysOfWeek: number[];
  offDaysOfWeek: number[];
  offDayCountsByDow: Array<{
    dow: number;
    dayName: string;
    pluralName: string;
    shortName: string;
    count: number;
  }>;
  totalWeeklyOffDays: number;
  declaredHolidaysInMonth: number;
  effectivePublicHolidaysDeducted: number;
  overlappingWeekendHolidays: number;
  effectiveHolidayDates: string[];
  workingDaysInMonth: number;
  weeklyWorkingHours: number;
  dailyWorkingHours: number;
  monthlyWorkingHours: number;
  formulaNumbers: string;
  formulaDetailed: string;
}

export function calculateMonthlyWorkingDaysBreakdown(params: {
  year: number;
  monthNum: number;
  workingDays: number[];
  holidays:
    | Array<{ date: string; name?: string; type?: string | null }>
    | Set<string>;
  weeklyWorkingHours?: number | null;
}): MonthlyWorkingDaysBreakdown {
  const { year, monthNum } = params;
  const workingSet = new Set(
    params.workingDays.length > 0 ? params.workingDays : [1, 2, 3, 4, 5, 6]
  );
  const workingDaysOfWeek = Array.from(workingSet).sort((a, b) => a - b);

  // Order off days naturally with Saturday before Sunday (Mon..Sat..Sun: 1,2,3,4,5,6,0)
  const naturalOrder = [1, 2, 3, 4, 5, 6, 0];
  const offDaysOfWeek = naturalOrder.filter((d) => !workingSet.has(d));

  const mStr = String(monthNum).padStart(2, "0");
  const monthPrefix = `${year}-${mStr}`;
  const totalCalendarDays = new Date(year, monthNum, 0).getDate();

  let declaredSet: Set<string>;
  if (params.holidays instanceof Set) {
    declaredSet = new Set(
      Array.from(params.holidays).filter((dt) => dt.startsWith(`${monthPrefix}-`))
    );
  } else {
    declaredSet = new Set<string>();
    for (const h of params.holidays) {
      if (
        h?.date &&
        h.date.startsWith(`${monthPrefix}-`) &&
        isDeclaredPublicHoliday(h)
      ) {
        declaredSet.add(h.date);
      }
    }
  }

  const dowCounter = new Map<number, number>();
  for (const d of offDaysOfWeek) dowCounter.set(d, 0);

  let totalWeeklyOffDays = 0;
  let effectivePublicHolidaysDeducted = 0;
  let overlappingWeekendHolidays = 0;
  const effectiveHolidayDates: string[] = [];

  for (let day = 1; day <= totalCalendarDays; day++) {
    const dt = `${monthPrefix}-${String(day).padStart(2, "0")}`;
    const dow = getDayOfWeek(dt);
    const isWorkingDow = workingSet.has(dow);
    const isDeclaredHoliday = declaredSet.has(dt);

    if (!isWorkingDow) {
      totalWeeklyOffDays += 1;
      dowCounter.set(dow, (dowCounter.get(dow) || 0) + 1);
      if (isDeclaredHoliday) {
        overlappingWeekendHolidays += 1;
      }
    } else if (isDeclaredHoliday) {
      effectivePublicHolidaysDeducted += 1;
      effectiveHolidayDates.push(dt);
    }
  }

  const offDayCountsByDow = offDaysOfWeek.map((dow) => ({
    dow,
    dayName: DOW_INFO[dow].dayName,
    pluralName: DOW_INFO[dow].pluralName,
    shortName: DOW_INFO[dow].shortName,
    count: dowCounter.get(dow) || 0,
  }));

  const workingDaysInMonth = Math.max(
    0,
    totalCalendarDays - totalWeeklyOffDays - effectivePublicHolidaysDeducted
  );

  const resolvedWeeklyHours =
    params.weeklyWorkingHours && params.weeklyWorkingHours > 0
      ? Math.round(Number(params.weeklyWorkingHours) * 100) / 100
      : workingDaysOfWeek.length * 8;
  const dailyWorkingHours =
    Math.round(
      (resolvedWeeklyHours / Math.max(1, workingDaysOfWeek.length)) * 100
    ) / 100;
  const monthlyWorkingHours =
    Math.round(workingDaysInMonth * dailyWorkingHours * 100) / 100;

  const numParts: string[] = [String(totalCalendarDays)];
  const detailParts: string[] = [`${totalCalendarDays} Month Days`];

  for (const item of offDayCountsByDow) {
    if (item.count > 0) {
      numParts.push(String(item.count));
      detailParts.push(
        `${item.count} ${item.count === 1 ? item.dayName : item.pluralName}`
      );
    }
  }

  if (effectivePublicHolidaysDeducted > 0 || declaredSet.size > 0) {
    numParts.push(String(effectivePublicHolidaysDeducted));
    detailParts.push(
      `${effectivePublicHolidaysDeducted} Public ${
        effectivePublicHolidaysDeducted === 1 ? "Holiday" : "Holidays"
      }`
    );
  }

  const formulaNumbers = `${numParts.join(" − ")} = ${workingDaysInMonth}`;
  const formulaDetailed = `${detailParts.join(
    " − "
  )} = ${workingDaysInMonth} Working Days`;

  return {
    month: monthPrefix,
    year,
    monthNumber: monthNum,
    totalCalendarDays,
    workingDaysOfWeek,
    offDaysOfWeek,
    offDayCountsByDow,
    totalWeeklyOffDays,
    declaredHolidaysInMonth: declaredSet.size,
    effectivePublicHolidaysDeducted,
    overlappingWeekendHolidays,
    effectiveHolidayDates,
    workingDaysInMonth,
    weeklyWorkingHours: resolvedWeeklyHours,
    dailyWorkingHours,
    monthlyWorkingHours,
    formulaNumbers,
    formulaDetailed,
  };
}

export function isScheduledWorkingDay(
  dateStr: string,
  workingDays: number[],
  holidayDates: Set<string>
): boolean {
  if (holidayDates.has(dateStr)) return false;
  const dow = getDayOfWeek(dateStr);
  return workingDays.includes(dow);
}

export function countScheduledWorkingDaysInMonth(
  year: number,
  monthNum: number,
  workingDays: number[],
  holidayDates: Set<string>
): number {
  const daysInMonth = new Date(year, monthNum, 0).getDate();
  const mStr = String(monthNum).padStart(2, "0");
  let count = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = `${year}-${mStr}-${String(d).padStart(2, "0")}`;
    if (isScheduledWorkingDay(dt, workingDays, holidayDates)) {
      count += 1;
    }
  }
  return count;
}

export function calculatePerDaySalary(
  monthlySalary: number,
  dateStr: string,
  salaryDivisorMode: string,
  workingDays: number[],
  holidayDates: Set<string>
): number {
  if (!monthlySalary || monthlySalary <= 0) return 0;
  const [y, m] = dateStr.split("-").map(Number);
  if (salaryDivisorMode === "CALENDAR_30") {
    return monthlySalary / 30;
  }
  if (salaryDivisorMode === "MONTH_DAYS") {
    const daysInMonth = new Date(y, m, 0).getDate();
    return monthlySalary / Math.max(1, daysInMonth);
  }
  // Default: WORKING_DAYS (Month Days − Weekly Offs − Declared Public Holidays)
  const workDays = countScheduledWorkingDaysInMonth(
    y,
    m,
    workingDays,
    holidayDates
  );
  return monthlySalary / Math.max(1, workDays);
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function currentMonthISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}
