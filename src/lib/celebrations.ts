/**
 * Shared client & server helpers for Unified Celebrations, Milestones & Holidays Calendar:
 * - Company Founding Days / Company Birthdays
 * - Employee & Manual Birthdays
 * - Employee & Manual Work Anniversaries
 * - Organization Milestones & Special Celebrations
 * - Declared Public & Festival Holidays
 */

export type MarkedDayCategory =
  | "COMPANY_FOUNDING"
  | "BIRTHDAY"
  | "ANNIVERSARY"
  | "MILESTONE"
  | "CELEBRATION";

export type CalendarEventSource =
  | "PUBLIC_HOLIDAY"
  | "EMPLOYEE_BIRTHDAY"
  | "WORK_ANNIVERSARY"
  | "MARKED_DAY";

export interface MarkedDayRecord {
  id: string;
  organizationId: string;
  date: string;
  monthDay: string;
  originYear: number | null;
  title: string;
  category: MarkedDayCategory;
  personOrSubLabel: string;
  icon: string;
  notes: string | null;
  isRecurringYearly: boolean;
  createdBy: string | null;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

export interface UnifiedCalendarEvent {
  uid: string;
  source: CalendarEventSource;
  sourceId: string;
  date: string; // Projected YYYY-MM-DD in target year
  rawDate: string; // Original YYYY-MM-DD stored in DB
  monthDay: string; // MM-DD
  title: string;
  subtitle: string;
  badgeLabel: string;
  icon: string;
  photoUrl: string | null;
  isWorkOff: boolean;
  yearsCompleted: number | null;
  originYear: number | null;
  markedCategory: MarkedDayCategory | null;
  holidayType: string | null;
  isRecurringYearly: boolean;
  notes: string | null;
  canEdit: boolean;
  personOrSubLabel?: string;
}

export const MARKED_DAY_CATEGORIES: MarkedDayCategory[] = [
  "COMPANY_FOUNDING",
  "BIRTHDAY",
  "ANNIVERSARY",
  "MILESTONE",
  "CELEBRATION",
];

export const MARKED_DAY_CATEGORY_META: Record<
  MarkedDayCategory,
  {
    id: MarkedDayCategory;
    label: string;
    shortLabel: string;
    defaultIcon: string;
    defaultSubtitle: string;
    badgeClass: string;
    calendarPillClass: string;
    description: string;
    supportsOriginYear: boolean;
  }
> = {
  COMPANY_FOUNDING: {
    id: "COMPANY_FOUNDING",
    label: "Company Founding Day",
    shortLabel: "Company Founding",
    defaultIcon: "company-founding",
    defaultSubtitle: "Company Birthday & Founding Anniversary",
    badgeClass: "bg-indigo-50 text-indigo-800 border border-indigo-200",
    calendarPillClass: "bg-indigo-50 text-indigo-900 border-indigo-200",
    description: "Mark the date the company was founded (tracks years every year)",
    supportsOriginYear: true,
  },
  BIRTHDAY: {
    id: "BIRTHDAY",
    label: "Birthday (Manual)",
    shortLabel: "Marked Birthday",
    defaultIcon: "birthday-cake",
    defaultSubtitle: "Special Birthday Celebration",
    badgeClass: "bg-rose-50 text-rose-800 border border-rose-200",
    calendarPillClass: "bg-rose-50 text-rose-900 border-rose-200",
    description: "Add a founder, partner, client, or custom team birthday",
    supportsOriginYear: false,
  },
  ANNIVERSARY: {
    id: "ANNIVERSARY",
    label: "Anniversary (Manual)",
    shortLabel: "Marked Anniversary",
    defaultIcon: "special-anniversary",
    defaultSubtitle: "Special Anniversary Milestone",
    badgeClass: "bg-fuchsia-50 text-fuchsia-800 border border-fuchsia-200",
    calendarPillClass: "bg-fuchsia-50 text-fuchsia-900 border-fuchsia-200",
    description: "Mark branch opening, partnership, or custom anniversary",
    supportsOriginYear: true,
  },
  MILESTONE: {
    id: "MILESTONE",
    label: "Milestone / Launch",
    shortLabel: "Milestone",
    defaultIcon: "milestone-launch",
    defaultSubtitle: "Organization Launch & Growth Milestone",
    badgeClass: "bg-emerald-50 text-emerald-800 border border-emerald-200",
    calendarPillClass: "bg-emerald-50 text-emerald-900 border-emerald-200",
    description: "Highlight a product launch, office move, or historic win",
    supportsOriginYear: true,
  },
  CELEBRATION: {
    id: "CELEBRATION",
    label: "Celebration / Event",
    shortLabel: "Celebration",
    defaultIcon: "celebration-party",
    defaultSubtitle: "Special Marked Team Occasion",
    badgeClass: "bg-violet-50 text-violet-800 border border-violet-200",
    calendarPillClass: "bg-violet-50 text-violet-900 border-violet-200",
    description: "Mark Appreciation Day, Annual Gala, Townhall, or Cultural Day",
    supportsOriginYear: true,
  },
};

export function normalizeMarkedDayCategory(
  raw?: string | null
): MarkedDayCategory {
  const upper = String(raw || "").trim().toUpperCase();
  if (
    upper === "COMPANY_FOUNDING" ||
    upper === "BIRTHDAY" ||
    upper === "ANNIVERSARY" ||
    upper === "MILESTONE" ||
    upper === "CELEBRATION"
  ) {
    return upper;
  }
  return "CELEBRATION";
}

export function defaultIconForMarkedCategory(
  category: MarkedDayCategory
): string {
  return MARKED_DAY_CATEGORY_META[category]?.defaultIcon || "celebration-party";
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Projects a "MM-DD" string safely onto `targetYear` ("YYYY-MM-DD").
 * Clamps Feb 29 to Feb 28 in non-leap years so JS Date never overflows into March.
 */
export function projectMonthDayToYear(
  monthDay: string,
  targetYear: number
): string {
  const parts = String(monthDay || "").split("-").map(Number);
  const m = Math.max(1, Math.min(12, parts[0] || 1));
  let d = Math.max(1, Math.min(31, parts[1] || 1));
  if (m === 2 && d === 29 && !isLeapYear(targetYear)) {
    d = 28;
  } else {
    const maxDay = new Date(targetYear, m, 0).getDate();
    if (d > maxDay) d = maxDay;
  }
  return `${targetYear}-${String(m).padStart(2, "0")}-${String(d).padStart(
    2,
    "0"
  )}`;
}

export function formatOrdinal(n: number): string {
  const abs = Math.abs(Math.trunc(n));
  const mod100 = abs % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (abs % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function daysUntilNextOccurrence(
  monthDay: string,
  now: Date = new Date()
): { daysAway: number; nextYear: number; nextDateISO: string } | null {
  const parts = String(monthDay || "").split("-").map(Number);
  if (parts.length < 2 || !parts[0] || !parts[1]) return null;
  const todayStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
  const thisYearISO = projectMonthDayToYear(monthDay, now.getFullYear());
  const [ty, tm, td] = thisYearISO.split("-").map(Number);
  let target = new Date(ty, tm - 1, td);
  let nextYear = ty;
  let nextDateISO = thisYearISO;
  if (target < todayStart) {
    nextYear = now.getFullYear() + 1;
    nextDateISO = projectMonthDayToYear(monthDay, nextYear);
    const [ny, nm, nd] = nextDateISO.split("-").map(Number);
    target = new Date(ny, nm - 1, nd);
  }
  const daysAway = Math.round(
    (target.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24)
  );
  return { daysAway, nextYear, nextDateISO };
}

export function daysUntilExactDate(
  isoDate: string,
  now: Date = new Date()
): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  const todayStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
  const target = new Date(y, m - 1, d);
  return Math.round(
    (target.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24)
  );
}

export interface CelebrationOrgRef {
  id: string;
  isDefault: boolean;
  brandName: string;
  companyName: string;
}

/**
 * Matches employees assigned to `activeOrg`, plus unassigned legacy rows
 * (`organizationId == null` whose `company` text pre-dated an org rename)
 * onto the default organization unless explicitly matched to another org.
 */
export function doesEmployeeMatchCelebrationOrg<
  T extends { organizationId?: string | null; company?: string | null }
>(
  emp: T,
  activeOrg: CelebrationOrgRef,
  allOrgs: CelebrationOrgRef[],
  belongsFn: (emp: T, org: CelebrationOrgRef) => boolean
): boolean {
  if (belongsFn(emp, activeOrg)) return true;
  if (!activeOrg.isDefault || emp.organizationId) return false;
  return !allOrgs.some((o) => o.id !== activeOrg.id && belongsFn(emp, o));
}
