/**
 * Pure client/server-safe Date & Time formatting helpers.
 * ZERO server-only imports so RootLayout, AppShell, PayslipRenderer,
 * and all module views can format dates & times consistently.
 */

export type DateFormatPattern =
  | "DD/MM/YYYY"
  | "DD-MM-YYYY"
  | "DD MMM YYYY"
  | "MMM DD, YYYY"
  | "MM/DD/YYYY"
  | "YYYY-MM-DD";

export type TimeFormatPattern = "12h" | "24h";

export const DEFAULT_DATE_FORMAT: DateFormatPattern = "DD/MM/YYYY";
export const DEFAULT_TIME_FORMAT: TimeFormatPattern = "12h";

export const DATE_FORMAT_OPTIONS: Array<{
  id: DateFormatPattern;
  label: string;
  description: string;
}> = [
  {
    id: "DD/MM/YYYY",
    label: "DD/MM/YYYY",
    description: "Day / Month / Year (India, UK, EU standard)",
  },
  {
    id: "DD-MM-YYYY",
    label: "DD-MM-YYYY",
    description: "Hyphenated Day-Month-Year",
  },
  {
    id: "DD MMM YYYY",
    label: "DD MMM YYYY",
    description: "Day + Short Month Name + Year (Compact readable)",
  },
  {
    id: "MMM DD, YYYY",
    label: "MMM DD, YYYY",
    description: "Short Month Name + Day, Year (Editorial style)",
  },
  {
    id: "MM/DD/YYYY",
    label: "MM/DD/YYYY",
    description: "Month / Day / Year (US standard)",
  },
  {
    id: "YYYY-MM-DD",
    label: "YYYY-MM-DD",
    description: "ISO-8601 International sortable format",
  },
];

export const TIME_FORMAT_OPTIONS: Array<{
  id: TimeFormatPattern;
  label: string;
  description: string;
}> = [
  {
    id: "12h",
    label: "12-Hour (AM / PM)",
    description: "e.g. 09:30 AM, 06:15 PM",
  },
  {
    id: "24h",
    label: "24-Hour Clock",
    description: "e.g. 09:30, 18:15",
  },
];

const VALID_DATE_FORMATS = new Set<DateFormatPattern>(
  DATE_FORMAT_OPTIONS.map((o) => o.id)
);

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function pad2(n: number): string {
  return String(Math.trunc(n)).padStart(2, "0");
}

export function normalizeDateFormat(
  val: unknown,
  fallback: DateFormatPattern = DEFAULT_DATE_FORMAT
): DateFormatPattern {
  if (typeof val === "string") {
    const trimmed = val.trim() as DateFormatPattern;
    if (VALID_DATE_FORMATS.has(trimmed)) {
      return trimmed;
    }
  }
  return fallback;
}

export function normalizeTimeFormat(
  val: unknown,
  fallback: TimeFormatPattern = DEFAULT_TIME_FORMAT
): TimeFormatPattern {
  if (val === "12h" || val === "24h") {
    return val;
  }
  if (typeof val === "string") {
    const clean = val.trim().toLowerCase();
    if (clean === "12h" || clean === "24h") {
      return clean;
    }
  }
  return fallback;
}

function formatYmdParts(
  year: number,
  month: number,
  day: number,
  pattern: DateFormatPattern
): string {
  const yyyy = String(year).padStart(4, "0");
  const mm = pad2(month);
  const dd = pad2(day);
  const mmm = SHORT_MONTHS[month - 1] || mm;

  switch (pattern) {
    case "DD/MM/YYYY":
      return `${dd}/${mm}/${yyyy}`;
    case "DD-MM-YYYY":
      return `${dd}-${mm}-${yyyy}`;
    case "DD MMM YYYY":
      return `${dd} ${mmm} ${yyyy}`;
    case "MMM DD, YYYY":
      return `${mmm} ${dd}, ${yyyy}`;
    case "MM/DD/YYYY":
      return `${mm}/${dd}/${yyyy}`;
    case "YYYY-MM-DD":
      return `${yyyy}-${mm}-${dd}`;
    default:
      return `${dd}/${mm}/${yyyy}`;
  }
}

export function formatDateWithPattern(
  value: string | Date | number | null | undefined,
  pattern: DateFormatPattern = DEFAULT_DATE_FORMAT,
  fallback = "—"
): string {
  if (value === null || value === undefined) return fallback;

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed === "—") return fallback;

    const isoDateMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoDateMatch) {
      const year = Number(isoDateMatch[1]);
      const month = Number(isoDateMatch[2]);
      const day = Number(isoDateMatch[3]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return formatYmdParts(year, month, day, pattern);
      }
      return trimmed;
    }

    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return formatYmdParts(
        parsed.getFullYear(),
        parsed.getMonth() + 1,
        parsed.getDate(),
        pattern
      );
    }

    return trimmed;
  }

  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) {
    return fallback;
  }

  return formatYmdParts(
    d.getFullYear(),
    d.getMonth() + 1,
    d.getDate(),
    pattern
  );
}

function formatHmParts(
  hours24: number,
  minutes: number,
  pattern: TimeFormatPattern
): string {
  if (pattern === "24h") {
    return `${pad2(hours24)}:${pad2(minutes)}`;
  }
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 || 12;
  return `${pad2(hours12)}:${pad2(minutes)} ${period}`;
}

export function formatTimeWithPattern(
  value: string | Date | number | null | undefined,
  pattern: TimeFormatPattern = DEFAULT_TIME_FORMAT,
  fallback = "—"
): string {
  if (value === null || value === undefined) return fallback;

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed === "—") return fallback;

    const match12 = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (match12) {
      let h = Number(match12[1]);
      const m = Number(match12[2]);
      const mer = match12[3].toUpperCase();
      if (h >= 1 && h <= 12 && m >= 0 && m <= 59) {
        if (mer === "AM") {
          h = h === 12 ? 0 : h;
        } else {
          h = h === 12 ? 12 : h + 12;
        }
        return formatHmParts(h, m, pattern);
      }
      return trimmed;
    }

    const match24 = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (match24) {
      const h = Number(match24[1]);
      const m = Number(match24[2]);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        return formatHmParts(h, m, pattern);
      }
      return trimmed;
    }

    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return formatHmParts(parsed.getHours(), parsed.getMinutes(), pattern);
    }

    return trimmed;
  }

  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) {
    return fallback;
  }

  return formatHmParts(d.getHours(), d.getMinutes(), pattern);
}

export function formatDateTimeWithPattern(
  value: string | Date | number | null | undefined,
  dateFormat: DateFormatPattern = DEFAULT_DATE_FORMAT,
  timeFormat: TimeFormatPattern = DEFAULT_TIME_FORMAT,
  fallback = "—"
): string {
  if (value === null || value === undefined) return fallback;

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed === "—") return fallback;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return formatDateWithPattern(trimmed, dateFormat, fallback);
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      return fallback;
    }
    return `${formatDateWithPattern(parsed, dateFormat, fallback)}, ${formatTimeWithPattern(parsed, timeFormat, fallback)}`;
  }

  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) {
    return fallback;
  }

  return `${formatDateWithPattern(d, dateFormat, fallback)}, ${formatTimeWithPattern(d, timeFormat, fallback)}`;
}
