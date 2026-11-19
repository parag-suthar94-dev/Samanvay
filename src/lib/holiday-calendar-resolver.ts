import { inferHolidayIconFromName, resolveHolidayOption } from "@/lib/holiday-icons";

export interface HolidayRolloverSourceItem {
  id: string;
  date: string;
  name: string;
  type: string;
  icon?: string | null;
  notes?: string | null;
}

export interface HolidayRolloverPreviewItem {
  sourceId: string;
  sourceDate: string;
  targetDate: string;
  name: string;
  type: string;
  icon: string;
  notes: string | null;
  resolutionKind: "FESTIVAL_CALENDAR" | "FIXED_ANNUAL";
  resolutionLabel: string;
  status: "READY" | "ALREADY_EXISTS" | "MERGED_SAME_DATE";
  existingHolidayName?: string;
}

export interface HolidayRolloverCreatePayload {
  date: string;
  name: string;
  type: string;
  icon: string;
  notes: string | null;
  sourceYear: number;
}

export interface HolidayRolloverPlan {
  sourceYear: number;
  targetYear: number;
  preview: HolidayRolloverPreviewItem[];
  toCreate: HolidayRolloverCreatePayload[];
  readyCount: number;
  existingCount: number;
  mergedCount: number;
}

type MovableFestivalKey =
  | "makar-sankranti"
  | "vasant-panchami"
  | "maha-shivratri"
  | "holi"
  | "gudi-padwa"
  | "ram-navami"
  | "mahavir-jayanti"
  | "hanuman-jayanti"
  | "baisakhi"
  | "bihu"
  | "akshaya-tritiya"
  | "buddha-purnima"
  | "rath-yatra"
  | "guru-purnima"
  | "raksha-bandhan"
  | "janmashtami"
  | "ganesh-chaturthi"
  | "onam"
  | "navratri"
  | "dussehra"
  | "sharad-purnima"
  | "karwa-chauth"
  | "diwali"
  | "gujarati-new-year"
  | "bhai-dooj"
  | "labh-pancham"
  | "gurpurab"
  | "eid-fitr"
  | "eid-adha"
  | "muharram"
  | "milad-un-nabi"
  | "lunar-new-year"
  | "easter"
  | "thanksgiving";

interface FestivalResolutionSpec {
  kind: "MOVABLE" | "FIXED_SOLAR" | "FIXED_ANNUAL";
  festivalKey?: MovableFestivalKey;
  dayOffset?: number;
  fixedMonthDay?: string; // "MM-DD"
  calendarLabel: string;
}

/**
 * Verified Indian Panchang, Multi-Faith & Global Movable Festival dates (2025-2030).
 */
const VERIFIED_FESTIVAL_DATES: Partial<
  Record<MovableFestivalKey, Record<number, string>>
> = {
  "makar-sankranti": {
    2025: "2025-01-14",
    2026: "2026-01-14",
    2027: "2027-01-15",
    2028: "2028-01-15",
    2029: "2029-01-14",
    2030: "2030-01-14",
  },
  "vasant-panchami": {
    2025: "2025-02-02",
    2026: "2026-01-23",
    2027: "2027-02-11",
    2028: "2028-02-01",
    2029: "2029-01-19",
    2030: "2030-02-07",
  },
  "maha-shivratri": {
    2025: "2025-02-26",
    2026: "2026-02-15",
    2027: "2027-03-06",
    2028: "2028-02-23",
    2029: "2029-02-11",
    2030: "2030-03-02",
  },
  holi: {
    2025: "2025-03-14",
    2026: "2026-03-04",
    2027: "2027-03-22",
    2028: "2028-03-11",
    2029: "2029-03-01",
    2030: "2030-03-20",
  },
  "gudi-padwa": {
    2025: "2025-03-30",
    2026: "2026-03-19",
    2027: "2027-04-07",
    2028: "2028-03-26",
    2029: "2029-03-15",
    2030: "2030-04-03",
  },
  "ram-navami": {
    2025: "2025-04-06",
    2026: "2026-03-26",
    2027: "2027-04-15",
    2028: "2028-04-03",
    2029: "2029-03-23",
    2030: "2030-04-12",
  },
  "mahavir-jayanti": {
    2025: "2025-04-10",
    2026: "2026-03-31",
    2027: "2027-04-19",
    2028: "2028-04-07",
    2029: "2029-04-26",
    2030: "2030-04-16",
  },
  "hanuman-jayanti": {
    2025: "2025-04-12",
    2026: "2026-04-02",
    2027: "2027-04-20",
    2028: "2028-04-09",
    2029: "2029-04-28",
    2030: "2030-04-18",
  },
  baisakhi: {
    2025: "2025-04-13",
    2026: "2026-04-14",
    2027: "2027-04-14",
    2028: "2028-04-13",
    2029: "2029-04-14",
    2030: "2030-04-14",
  },
  bihu: {
    2025: "2025-04-14",
    2026: "2026-04-14",
    2027: "2027-04-15",
    2028: "2028-04-14",
    2029: "2029-04-14",
    2030: "2030-04-15",
  },
  "akshaya-tritiya": {
    2025: "2025-04-30",
    2026: "2026-04-19",
    2027: "2027-05-09",
    2028: "2028-04-27",
    2029: "2029-04-16",
    2030: "2030-05-05",
  },
  "buddha-purnima": {
    2025: "2025-05-12",
    2026: "2026-05-01",
    2027: "2027-05-20",
    2028: "2028-05-08",
    2029: "2029-05-27",
    2030: "2030-05-17",
  },
  "rath-yatra": {
    2025: "2025-06-27",
    2026: "2026-07-16",
    2027: "2027-07-05",
    2028: "2028-06-24",
    2029: "2029-07-13",
    2030: "2030-07-02",
  },
  "guru-purnima": {
    2025: "2025-07-10",
    2026: "2026-07-29",
    2027: "2027-07-18",
    2028: "2028-07-06",
    2029: "2029-07-25",
    2030: "2030-07-15",
  },
  "raksha-bandhan": {
    2025: "2025-08-09",
    2026: "2026-08-28",
    2027: "2027-08-17",
    2028: "2028-08-05",
    2029: "2029-08-23",
    2030: "2030-08-13",
  },
  janmashtami: {
    2025: "2025-08-16",
    2026: "2026-09-04",
    2027: "2027-08-25",
    2028: "2028-08-13",
    2029: "2029-09-01",
    2030: "2030-08-21",
  },
  "ganesh-chaturthi": {
    2025: "2025-08-27",
    2026: "2026-09-14",
    2027: "2027-09-04",
    2028: "2028-08-23",
    2029: "2029-09-11",
    2030: "2030-09-01",
  },
  onam: {
    2025: "2025-09-05",
    2026: "2026-08-26",
    2027: "2027-09-12",
    2028: "2028-09-01",
    2029: "2029-08-22",
    2030: "2030-09-09",
  },
  navratri: {
    2025: "2025-09-22",
    2026: "2026-10-11",
    2027: "2027-09-30",
    2028: "2028-09-19",
    2029: "2029-10-08",
    2030: "2030-09-28",
  },
  dussehra: {
    2025: "2025-10-02",
    2026: "2026-10-20",
    2027: "2027-10-09",
    2028: "2028-09-27",
    2029: "2029-10-16",
    2030: "2030-10-06",
  },
  "sharad-purnima": {
    2025: "2025-10-06",
    2026: "2026-10-25",
    2027: "2027-10-15",
    2028: "2028-10-03",
    2029: "2029-10-22",
    2030: "2030-10-11",
  },
  "karwa-chauth": {
    2025: "2025-10-10",
    2026: "2026-10-29",
    2027: "2027-10-18",
    2028: "2028-10-07",
    2029: "2029-10-26",
    2030: "2030-10-15",
  },
  diwali: {
    2025: "2025-10-20",
    2026: "2026-11-08",
    2027: "2027-10-29",
    2028: "2028-10-17",
    2029: "2029-11-05",
    2030: "2030-10-26",
  },
  "gujarati-new-year": {
    2025: "2025-10-22",
    2026: "2026-11-10",
    2027: "2027-10-30",
    2028: "2028-10-18",
    2029: "2029-11-06",
    2030: "2030-10-27",
  },
  "bhai-dooj": {
    2025: "2025-10-23",
    2026: "2026-11-11",
    2027: "2027-10-31",
    2028: "2028-10-19",
    2029: "2029-11-07",
    2030: "2030-10-28",
  },
  "labh-pancham": {
    2025: "2025-10-26",
    2026: "2026-11-14",
    2027: "2027-11-03",
    2028: "2028-10-22",
    2029: "2029-11-10",
    2030: "2030-10-31",
  },
  gurpurab: {
    2025: "2025-11-05",
    2026: "2026-11-24",
    2027: "2027-11-14",
    2028: "2028-11-02",
    2029: "2029-11-20",
    2030: "2030-11-10",
  },
  "eid-fitr": {
    2025: "2025-03-31",
    2026: "2026-03-21",
    2027: "2027-03-10",
    2028: "2028-02-27",
    2029: "2029-02-15",
    2030: "2030-02-05",
  },
  "eid-adha": {
    2025: "2025-06-07",
    2026: "2026-05-28",
    2027: "2027-05-17",
    2028: "2028-05-05",
    2029: "2029-04-24",
    2030: "2030-04-14",
  },
  muharram: {
    2025: "2025-07-06",
    2026: "2026-06-26",
    2027: "2027-06-16",
    2028: "2028-06-03",
    2029: "2029-05-23",
    2030: "2030-05-14",
  },
  "milad-un-nabi": {
    2025: "2025-09-05",
    2026: "2026-08-26",
    2027: "2027-08-15",
    2028: "2028-08-03",
    2029: "2029-07-24",
    2030: "2030-07-13",
  },
  "lunar-new-year": {
    2025: "2025-01-29",
    2026: "2026-02-17",
    2027: "2027-02-06",
    2028: "2028-01-26",
    2029: "2029-02-13",
    2030: "2030-02-03",
  },
};

function formatISODateParts(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(
    2,
    "0"
  )}`;
}

function addDaysToISO(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + deltaDays));
  return formatISODateParts(
    dt.getUTCFullYear(),
    dt.getUTCMonth() + 1,
    dt.getUTCDate()
  );
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Anonymous Gregorian Computus algorithm for Western Easter Sunday.
 */
function computeEasterISO(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return formatISODateParts(year, month, day);
}

function computeNthWeekdayOfMonth(
  year: number,
  month1to12: number,
  targetDow0to6: number,
  nth: number
): string {
  const firstDow = new Date(Date.UTC(year, month1to12 - 1, 1)).getUTCDay();
  const offset = (targetDow0to6 - firstDow + 7) % 7;
  const day = 1 + offset + (nth - 1) * 7;
  return formatISODateParts(year, month1to12, day);
}

/**
 * Resolve Islamic Hijri festivals for arbitrary years using Intl's Umm al-Qura calendar + 1 day India crescent offset.
 */
function computeIslamicFestivalISO(
  year: number,
  targetHijriMonth: number,
  targetHijriDay: number
): string | null {
  try {
    const fmt = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
      timeZone: "UTC",
      month: "numeric",
      day: "numeric",
    });
    const daysInYear = isLeapYear(year) ? 366 : 365;
    for (let dayOfYear = 0; dayOfYear < daysInYear; dayOfYear++) {
      const dt = new Date(Date.UTC(year, 0, 1 + dayOfYear, 12, 0, 0));
      const parts = fmt.formatToParts(dt);
      const mVal = Number(parts.find((p) => p.type === "month")?.value || 0);
      const dVal = Number(parts.find((p) => p.type === "day")?.value || 0);
      if (mVal === targetHijriMonth && dVal === targetHijriDay) {
        const baseISO = formatISODateParts(
          dt.getUTCFullYear(),
          dt.getUTCMonth() + 1,
          dt.getUTCDate()
        );
        return addDaysToISO(baseISO, 1);
      }
    }
  } catch {
    // Runtime without ICU islamic-umalqura support falls through to null
  }
  return null;
}

/**
 * Resolve Chinese Lunar New Year (first day of first lunar month) for arbitrary years via Intl.
 */
function computeLunarNewYearISO(year: number): string | null {
  try {
    const fmt = new Intl.DateTimeFormat("en-u-ca-chinese", {
      timeZone: "UTC",
      month: "numeric",
      day: "numeric",
    });
    for (let day = 20; day <= 52; day++) {
      const dt = new Date(Date.UTC(year, 0, day, 12, 0, 0));
      const parts = fmt.formatToParts(dt);
      const mVal = Number(parts.find((p) => p.type === "month")?.value || 0);
      const dVal = Number(parts.find((p) => p.type === "day")?.value || 0);
      if (mVal === 1 && dVal === 1) {
        return formatISODateParts(
          dt.getUTCFullYear(),
          dt.getUTCMonth() + 1,
          dt.getUTCDate()
        );
      }
    }
  } catch {
    // Fallback below
  }
  return null;
}

// --- Low-precision Meeus solar/lunar ephemeris for arbitrary years (> 2030 or < 2025) ---

const RAD = Math.PI / 180;

function normalizeDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

function julianDayAtUTC(
  year: number,
  month: number,
  day: number,
  utcHour: number
): number {
  const ms = Date.UTC(year, month - 1, day, 0, 0, 0) + utcHour * 3600 * 1000;
  return ms / 86400000 + 2440587.5;
}

function getSolarAndLunarSidereal(jd: number): {
  solarSidereal: number;
  lunarElongation: number;
  tithi: number;
} {
  const d = jd - 2451545.0; // days from J2000.0
  const T = d / 36525.0;

  // Solar longitude (Meeus Ch. 25 low-precision)
  const L0 = normalizeDeg(280.46646 + 36000.76983 * T);
  const M = normalizeDeg(357.52911 + 35999.05029 * T);
  const C =
    (1.914602 - 0.004817 * T) * Math.sin(M * RAD) +
    0.019993 * Math.sin(2 * M * RAD) +
    0.000289 * Math.sin(3 * M * RAD);
  const sunLon = normalizeDeg(L0 + C);

  // Lunar longitude (Meeus Ch. 47 main periodic terms)
  const Lp = normalizeDeg(218.3164477 + 481267.88123421 * T);
  const D = normalizeDeg(297.8501921 + 445267.1114034 * T);
  const Mp = normalizeDeg(134.9633964 + 477198.8675055 * T);
  const F = normalizeDeg(93.272095 + 483202.0175233 * T);

  const moonLon = normalizeDeg(
    Lp +
      6.289 * Math.sin(Mp * RAD) +
      1.274 * Math.sin((2 * D - Mp) * RAD) +
      0.658 * Math.sin(2 * D * RAD) +
      0.214 * Math.sin(2 * Mp * RAD) -
      0.186 * Math.sin(M * RAD) -
      0.114 * Math.sin(2 * F * RAD)
  );

  // Lahiri Ayanamsa (~23.854 deg at J2000 + ~50.29"/year)
  const ayanamsa = 23.854 + (d / 365.2422) * (50.29 / 3600);
  const solarSidereal = normalizeDeg(sunLon - ayanamsa);
  const lunarElongation = normalizeDeg(moonLon - sunLon);
  const tithi = Math.floor(lunarElongation / 12) + 1;

  return { solarSidereal, lunarElongation, tithi };
}

/**
 * Find exact day within a Gregorian window when a Hindu/Solar festival occurs.
 */
function findArbitraryYearHinduFestival(
  key: MovableFestivalKey,
  year: number
): string {
  // Solar sidereal Makar Sankranti (~270° around Jan 14-15)
  if (key === "makar-sankranti") {
    for (let day = 13; day <= 17; day++) {
      // Check daytime IST (~12:30 UTC = 18:00 IST)
      const { solarSidereal } = getSolarAndLunarSidereal(
        julianDayAtUTC(year, 1, day, 12.5)
      );
      if (solarSidereal >= 270 && solarSidereal < 275) {
        return formatISODateParts(year, 1, day);
      }
    }
    return formatISODateParts(year, 1, 14);
  }

  // Solar Mesha Sankranti (~0° around Apr 13-15)
  if (key === "baisakhi" || key === "bihu") {
    for (let day = 12; day <= 16; day++) {
      const { solarSidereal } = getSolarAndLunarSidereal(
        julianDayAtUTC(year, 4, day, 6.5)
      );
      if (solarSidereal >= 0 && solarSidereal < 5) {
        return formatISODateParts(
          year,
          4,
          key === "bihu" ? Math.min(15, day + 1) : day
        );
      }
    }
    return formatISODateParts(year, 4, 14);
  }

  if (key === "gujarati-new-year") {
    return addDaysToISO(findArbitraryYearHinduFestival("diwali", year), 1);
  }
  if (key === "bhai-dooj") {
    return addDaysToISO(findArbitraryYearHinduFestival("diwali", year), 2);
  }
  if (key === "labh-pancham") {
    return addDaysToISO(findArbitraryYearHinduFestival("diwali", year), 5);
  }

  // Map lunisolar festivals to [startMonth, startDay, daysWindow, targetTithi, utcHourCheck]
  // utcHourCheck: 0.5 = IST sunrise (06:00 IST), 18.0 = Nishita (~23:30 IST), 12.5 = Pradosh/Evening (18:00 IST)
  const rules: Partial<
    Record<MovableFestivalKey, [number, number, number, number, number]>
  > = {
    "vasant-panchami": [1, 16, 36, 5, 4.5], // Magha Shukla 5
    "maha-shivratri": [2, 10, 32, 29, 18.0], // Phalguna Krishna 14 (Nishita)
    holi: [2, 25, 34, 15, 13.0], // Phalguna Purnima (Dhulandi day after Pradosh Purnima -> add 1 if matched night before)
    "gudi-padwa": [3, 12, 34, 1, 1.0], // Chaitra Shukla 1
    "ram-navami": [3, 20, 35, 9, 6.5], // Chaitra Shukla 9 (Madhyahna)
    "mahavir-jayanti": [3, 25, 35, 13, 1.0], // Chaitra Shukla 13
    "hanuman-jayanti": [3, 27, 36, 15, 1.0], // Chaitra Purnima
    "akshaya-tritiya": [4, 15, 34, 3, 6.5], // Vaisakha Shukla 3
    "buddha-purnima": [4, 24, 35, 15, 1.0], // Vaisakha Purnima
    "rath-yatra": [6, 10, 42, 2, 1.0], // Ashadha Shukla 2
    "guru-purnima": [6, 28, 38, 15, 1.0], // Ashadha Purnima
    "raksha-bandhan": [7, 25, 36, 15, 1.0], // Shravana Purnima
    janmashtami: [8, 4, 36, 23, 18.0], // Bhadrapada/Shravana Krishna 8 (Nishita)
    "ganesh-chaturthi": [8, 16, 36, 4, 6.5], // Bhadrapada Shukla 4 (Madhyahna)
    onam: [8, 15, 36, 12, 6.5], // Chingam Onam (~Shukla 12/Sravana)
    navratri: [9, 12, 36, 1, 1.0], // Ashwin Shukla 1
    dussehra: [9, 20, 38, 10, 6.5], // Ashwin Shukla 10
    "sharad-purnima": [9, 28, 36, 15, 12.5], // Ashwin Purnima
    "karwa-chauth": [10, 1, 36, 19, 14.5], // Kartik Krishna 4 (Moonrise ~20:00 IST)
    diwali: [10, 12, 38, 30, 13.0], // Kartik Amavasya (Pradosh)
    gurpurab: [10, 26, 38, 15, 1.0], // Kartik Purnima
  };

  const rule = rules[key];
  if (rule) {
    const [startM, startD, windowDays, targetTithi, utcHour] = rule;
    const baseMs = Date.UTC(year, startM - 1, startD);
    for (let offset = 0; offset < windowDays; offset++) {
      const dt = new Date(baseMs + offset * 86400000);
      const y = dt.getUTCFullYear();
      const m = dt.getUTCMonth() + 1;
      const d = dt.getUTCDate();
      const { tithi } = getSolarAndLunarSidereal(
        julianDayAtUTC(y, m, d, utcHour)
      );
      if (tithi === targetTithi) {
        const iso = formatISODateParts(y, m, d);
        return key === "holi" ? addDaysToISO(iso, 1) : iso;
      }
    }
  }

  return formatISODateParts(year, 1, 1);
}

function resolveMovableAnchorDate(key: MovableFestivalKey, year: number): string {
  const verified = VERIFIED_FESTIVAL_DATES[key]?.[year];
  if (verified) return verified;

  if (key === "easter") return computeEasterISO(year);
  if (key === "thanksgiving") return computeNthWeekdayOfMonth(year, 11, 4, 4);

  if (key === "eid-fitr") {
    return computeIslamicFestivalISO(year, 10, 1) ?? formatISODateParts(year, 3, 21);
  }
  if (key === "eid-adha") {
    return computeIslamicFestivalISO(year, 12, 10) ?? formatISODateParts(year, 5, 28);
  }
  if (key === "muharram") {
    return computeIslamicFestivalISO(year, 1, 10) ?? formatISODateParts(year, 6, 26);
  }
  if (key === "milad-un-nabi") {
    return computeIslamicFestivalISO(year, 3, 12) ?? formatISODateParts(year, 8, 26);
  }
  if (key === "lunar-new-year") {
    return computeLunarNewYearISO(year) ?? formatISODateParts(year, 2, 6);
  }

  return findArbitraryYearHinduFestival(key, year);
}

/**
 * Inspect holiday name (first for specific sub-day observances and transliterations)
 * and resolved icon to determine whether it moves yearly or repeats on a fixed MM-DD.
 */
function detectFestivalResolutionSpec(
  holiday: Pick<HolidayRolloverSourceItem, "name" | "type" | "icon">
): FestivalResolutionSpec {
  const cleanName = String(holiday.name || "").trim();

  // 1. Explicit sub-day / regional observances matched by name first
  if (
    /\b(vasi\s*uttarayan|vasi\s*uttrayan|vasi\s*utrayan|mattu\s*pongal|mattupongal|kanuma)\b/i.test(
      cleanName
    )
  ) {
    return {
      kind: "MOVABLE",
      festivalKey: "makar-sankranti",
      dayOffset: 1,
      calendarLabel: "Solar Sankranti (+1d)",
    };
  }
  if (/\b(lohri|bhogi)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "makar-sankranti",
      dayOffset: -1,
      calendarLabel: "Solar Sankranti (-1d)",
    };
  }
  if (
    /\b(uttarayan|uttrayan|utrayan|makar\s*sankranti|sankranti|thai\s*pongal|pongal|maghi)\b/i.test(
      cleanName
    )
  ) {
    return {
      kind: "MOVABLE",
      festivalKey: "makar-sankranti",
      dayOffset: 0,
      calendarLabel: "Solar Sankranti Calendar",
    };
  }
  if (/\b(holika\s*dahan|chhoti\s*holi|choti\s*holi)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "holi",
      dayOffset: -1,
      calendarLabel: "Hindu Panchang (Holika Dahan)",
    };
  }
  if (/\b(dhanteras|dhantrayodashi|dhanvantari)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "diwali",
      dayOffset: -2,
      calendarLabel: "Hindu Panchang (Dhanteras)",
    };
  }
  if (
    /\b(choti\s*diwali|chhoti\s*diwali|narak\s*chaturdashi|kali\s*chaudas|kalichaudas|roop\s*chaudas)\b/i.test(
      cleanName
    )
  ) {
    return {
      kind: "MOVABLE",
      festivalKey: "diwali",
      dayOffset: -1,
      calendarLabel: "Hindu Panchang (-1d Diwali)",
    };
  }
  if (/\b(padatar|padtar|dhoko|diwali\s*gap)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "diwali",
      dayOffset: 1,
      calendarLabel: "Hindu Panchang (Padatar Divas)",
    };
  }
  if (
    /\b(bestu\s*varas|besatu\s*varas|guja?rati\s*new\s*year|nutan\s*varsh\w*|vikram\s*samvat)\b/i.test(
      cleanName
    )
  ) {
    return {
      kind: "MOVABLE",
      festivalKey: "gujarati-new-year",
      dayOffset: 0,
      calendarLabel: "Gujarati Vikram Samvat (Kartik Ekam)",
    };
  }
  if (
    /\b(govardhan|annakut|annakoot|bali\s*pratipada)\b/i.test(
      cleanName
    )
  ) {
    return {
      kind: "MOVABLE",
      festivalKey: "gujarati-new-year",
      dayOffset: 0,
      calendarLabel: "Hindu Panchang (Kartik Pratipada)",
    };
  }
  if (/\b(bhai\s*dooj|bhaidooj|bhau\s*beej|bhaubeej|bhai\s*bij|yama\s*dwitiya)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "bhai-dooj",
      dayOffset: 0,
      calendarLabel: "Hindu Panchang (Kartik Bij)",
    };
  }
  if (/\b(labh\s*pancham\w*|labhpancham|saubhagya\s*panchami|gyan\s*panchami)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "labh-pancham",
      dayOffset: 0,
      calendarLabel: "Gujarati Panchang (Kartik Sud Pancham)",
    };
  }
  if (/\b(dev\s*diwali|dev\s*deepawali|dev\s*dipawali|kartik\s*purnima|tripurari\s*purnima)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "gurpurab",
      dayOffset: 0,
      calendarLabel: "Kartik Purnima Calendar",
    };
  }
  if (/\b(akshaya?\s*tritiya|akha\s*trij)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "akshaya-tritiya",
      dayOffset: 0,
      calendarLabel: "Hindu Panchang (Akshaya Tritiya)",
    };
  }
  if (/\b(guru\s*purnima|vyasa\s*purnima)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "guru-purnima",
      dayOffset: 0,
      calendarLabel: "Hindu Panchang (Ashadha Purnima)",
    };
  }
  if (/\b(sharad\s*purnima|kojagiri|raas\s*purnima)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "sharad-purnima",
      dayOffset: 0,
      calendarLabel: "Hindu Panchang (Ashwin Purnima)",
    };
  }
  if (/\b(chhath|surya\s*shashthi)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "diwali",
      dayOffset: 6,
      calendarLabel: "Hindu Panchang (+6d Diwali)",
    };
  }
  if (/\b(maha\s*saptami)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "dussehra",
      dayOffset: -3,
      calendarLabel: "Hindu Panchang (Saptami)",
    };
  }
  if (/\b(maha\s*ashtami|durga\s*ashtami|durga\s*puja)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "dussehra",
      dayOffset: -2,
      calendarLabel: "Hindu Panchang (Ashtami)",
    };
  }
  if (/\b(maha\s*navami|mahanavami)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "dussehra",
      dayOffset: -1,
      calendarLabel: "Hindu Panchang (Navami)",
    };
  }
  if (/\b(dahi\s*handi)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "janmashtami",
      dayOffset: 1,
      calendarLabel: "Hindu Panchang (+1d Janmashtami)",
    };
  }
  if (/\b(anant\s*chaturdashi|ganesh\s*visarjan)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "ganesh-chaturthi",
      dayOffset: 10,
      calendarLabel: "Hindu Panchang (+10d Ganesh)",
    };
  }
  if (/\b(maundy\s*thursday)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "easter",
      dayOffset: -3,
      calendarLabel: "Easter Lunar Cycle",
    };
  }
  if (/\b(good\s*friday)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "easter",
      dayOffset: -2,
      calendarLabel: "Easter Lunar Cycle",
    };
  }
  if (/\b(easter\s*monday)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "easter",
      dayOffset: 1,
      calendarLabel: "Easter Lunar Cycle",
    };
  }
  if (/\b(muharram|ashura)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "muharram",
      dayOffset: 0,
      calendarLabel: "Islamic Hijri Calendar",
    };
  }
  if (/\b(milad|nabi|mawlid)\b/i.test(cleanName)) {
    return {
      kind: "MOVABLE",
      festivalKey: "milad-un-nabi",
      dayOffset: 0,
      calendarLabel: "Islamic Hijri Calendar",
    };
  }
  if (/\b(vishu|puthandu)\b/i.test(cleanName)) {
    return {
      kind: "FIXED_SOLAR",
      fixedMonthDay: "04-14",
      calendarLabel: "Solar Meshadi (Apr 14)",
    };
  }
  if (/\b(pohela\s*boishakh)\b/i.test(cleanName)) {
    return {
      kind: "FIXED_SOLAR",
      fixedMonthDay: "04-15",
      calendarLabel: "Bengali Solar New Year",
    };
  }

  // 2. Fall back to resolved icon ID (covers both explicit icons and name-inferred icons)
  const resolvedId = resolveHolidayOption({
    name: holiday.name,
    type: holiday.type,
    icon: holiday.icon,
  }).id;

  const iconToMovable: Partial<
    Record<string, { key: MovableFestivalKey; offset?: number; label: string }>
  > = {
    "makar-sankranti": { key: "makar-sankranti", label: "Solar Sankranti Calendar" },
    "vasi-uttarayan": { key: "makar-sankranti", offset: 1, label: "Solar Sankranti (+1d)" },
    pongal: { key: "makar-sankranti", label: "Solar Pongal Calendar" },
    lohri: { key: "makar-sankranti", offset: -1, label: "Solar Sankranti (-1d)" },
    "vasant-panchami": { key: "vasant-panchami", label: "Hindu Panchang" },
    "maha-shivratri": { key: "maha-shivratri", label: "Hindu Panchang" },
    "holika-dahan": { key: "holi", offset: -1, label: "Hindu Panchang (Holika Dahan)" },
    holi: { key: "holi", label: "Hindu Panchang" },
    "gudi-padwa": { key: "gudi-padwa", label: "Hindu Panchang" },
    "ram-navami": { key: "ram-navami", label: "Hindu Panchang" },
    "mahavir-jayanti": { key: "mahavir-jayanti", label: "Jain Panchang" },
    "hanuman-jayanti": { key: "hanuman-jayanti", label: "Hindu Panchang" },
    "akshaya-tritiya": { key: "akshaya-tritiya", label: "Hindu Panchang (Akshaya Tritiya)" },
    baisakhi: { key: "baisakhi", label: "Solar Mesha Sankranti" },
    bihu: { key: "bihu", label: "Assamese Solar Calendar" },
    "buddha-purnima": { key: "buddha-purnima", label: "Vesak Purnima Calendar" },
    "rath-yatra": { key: "rath-yatra", label: "Hindu Panchang" },
    "guru-purnima": { key: "guru-purnima", label: "Hindu Panchang (Guru Purnima)" },
    "raksha-bandhan": { key: "raksha-bandhan", label: "Hindu Panchang" },
    janmashtami: { key: "janmashtami", label: "Hindu Panchang" },
    "ganesh-chaturthi": { key: "ganesh-chaturthi", label: "Hindu Panchang" },
    onam: { key: "onam", label: "Malayalam Chingam Calendar" },
    navratri: { key: "navratri", label: "Hindu Panchang" },
    "durga-puja": { key: "dussehra", offset: -2, label: "Hindu Panchang" },
    dussehra: { key: "dussehra", label: "Hindu Panchang" },
    "sharad-purnima": { key: "sharad-purnima", label: "Hindu Panchang (Sharad Purnima)" },
    "karwa-chauth": { key: "karwa-chauth", label: "Hindu Panchang" },
    dhanteras: { key: "diwali", offset: -2, label: "Hindu Panchang (Dhanteras)" },
    "kali-chaudas": { key: "diwali", offset: -1, label: "Hindu Panchang (Kali Chaudas)" },
    diwali: { key: "diwali", label: "Hindu Panchang" },
    "padatar-divas": { key: "diwali", offset: 1, label: "Hindu Panchang (Padatar Divas)" },
    "gujarati-new-year": { key: "gujarati-new-year", label: "Gujarati Vikram Samvat (Kartik Ekam)" },
    "bhai-dooj": { key: "bhai-dooj", label: "Hindu Panchang (Kartik Bij)" },
    "govardhan-bhaidooj": { key: "gujarati-new-year", label: "Hindu Panchang (Kartik Pratipada)" },
    "labh-pancham": { key: "labh-pancham", label: "Gujarati Panchang (Labh Pancham)" },
    "chhath-puja": { key: "diwali", offset: 6, label: "Hindu Panchang (+6d Diwali)" },
    "dev-diwali": { key: "gurpurab", label: "Kartik Purnima Calendar" },
    gurpurab: { key: "gurpurab", label: "Kartik Purnima Calendar" },
    "eid-fitr": { key: "eid-fitr", label: "Islamic Hijri Calendar" },
    "eid-adha": { key: "eid-adha", label: "Islamic Hijri Calendar" },
    "milad-muharram": { key: "milad-un-nabi", label: "Islamic Hijri Calendar" },
    "lunar-new-year": { key: "lunar-new-year", label: "Chinese Lunar Calendar" },
    "good-friday": { key: "easter", offset: -2, label: "Easter Lunar Cycle" },
    easter: { key: "easter", label: "Easter Lunar Cycle" },
    thanksgiving: { key: "thanksgiving", label: "4th Thursday of November" },
  };

  const mapped = iconToMovable[resolvedId];
  if (mapped) {
    return {
      kind: "MOVABLE",
      festivalKey: mapped.key,
      dayOffset: mapped.offset ?? 0,
      calendarLabel: mapped.label,
    };
  }

  return {
    kind: "FIXED_ANNUAL",
    calendarLabel: "Annual Fixed Date",
  };
}

export function resolveHolidayDateForYear(
  holiday: Pick<HolidayRolloverSourceItem, "date" | "name" | "type" | "icon">,
  targetYear: number
): {
  targetDate: string;
  resolutionKind: "FESTIVAL_CALENDAR" | "FIXED_ANNUAL";
  resolutionLabel: string;
} {
  const spec = detectFestivalResolutionSpec(holiday);

  if (spec.kind === "MOVABLE" && spec.festivalKey) {
    const anchorDate = resolveMovableAnchorDate(spec.festivalKey, targetYear);
    const resolvedDate =
      spec.dayOffset && spec.dayOffset !== 0
        ? addDaysToISO(anchorDate, spec.dayOffset)
        : anchorDate;
    return {
      targetDate: resolvedDate,
      resolutionKind: "FESTIVAL_CALENDAR",
      resolutionLabel: spec.calendarLabel,
    };
  }

  if (spec.kind === "FIXED_SOLAR" && spec.fixedMonthDay) {
    return {
      targetDate: `${targetYear}-${spec.fixedMonthDay}`,
      resolutionKind: "FESTIVAL_CALENDAR",
      resolutionLabel: spec.calendarLabel,
    };
  }

  // Fixed annual holiday preserves source MM-DD (clamp Feb 29 -> Feb 28 in non-leap years)
  const parts = String(holiday.date || `${targetYear}-01-01`)
    .split("-")
    .map(Number);
  const m = Math.max(1, Math.min(12, parts[1] || 1));
  let d = Math.max(1, Math.min(31, parts[2] || 1));
  if (m === 2 && d === 29 && !isLeapYear(targetYear)) {
    d = 28;
  }
  return {
    targetDate: formatISODateParts(targetYear, m, d),
    resolutionKind: "FIXED_ANNUAL",
    resolutionLabel: spec.calendarLabel,
  };
}

export function buildHolidayRolloverPreview(
  sourceHolidays: HolidayRolloverSourceItem[],
  targetYear: number,
  existingTargetHolidays: Array<{ date: string; name: string }>,
  explicitSourceYear?: number
): HolidayRolloverPlan {
  const firstSourceYear = sourceHolidays[0]?.date
    ? Number(sourceHolidays[0].date.slice(0, 4))
    : NaN;
  const sourceYear =
    explicitSourceYear ??
    (Number.isFinite(firstSourceYear) && firstSourceYear > 0
      ? firstSourceYear
      : targetYear - 1);

  const existingByDate = new Map<string, string>();
  for (const h of existingTargetHolidays) {
    if (h.date) existingByDate.set(h.date, h.name);
  }

  const resolvedRows: Array<{
    item: HolidayRolloverPreviewItem;
    isAlreadyExisting: boolean;
  }> = [];

  for (const src of sourceHolidays) {
    const resolvedIcon =
      src.icon || inferHolidayIconFromName(src.name, src.type);
    const { targetDate, resolutionKind, resolutionLabel } =
      resolveHolidayDateForYear(
        {
          date: src.date,
          name: src.name,
          type: src.type,
          icon: resolvedIcon,
        },
        targetYear
      );

    const existingName = existingByDate.get(targetDate);
    resolvedRows.push({
      item: {
        sourceId: src.id,
        sourceDate: src.date,
        targetDate,
        name: src.name,
        type: String(src.type || "PUBLIC").toUpperCase(),
        icon: resolvedIcon,
        notes: src.notes ?? null,
        resolutionKind,
        resolutionLabel,
        status: existingName ? "ALREADY_EXISTS" : "READY",
        existingHolidayName: existingName,
      },
      isAlreadyExisting: Boolean(existingName),
    });
  }

  // Group creatable holidays by resolved targetDate so unique date constraint is never violated
  const groupedByDate = new Map<string, HolidayRolloverPreviewItem[]>();
  for (const row of resolvedRows) {
    if (row.isAlreadyExisting) continue;
    const list = groupedByDate.get(row.item.targetDate) || [];
    list.push(row.item);
    groupedByDate.set(row.item.targetDate, list);
  }

  const toCreate: HolidayRolloverCreatePayload[] = [];
  for (const [date, items] of groupedByDate.entries()) {
    if (items.length === 1) {
      const only = items[0];
      toCreate.push({
        date,
        name: only.name,
        type: only.type,
        icon: only.icon,
        notes: only.notes,
        sourceYear,
      });
    } else {
      // Mark duplicates beyond the first as MERGED_SAME_DATE in preview
      for (let i = 1; i < items.length; i++) {
        items[i].status = "MERGED_SAME_DATE";
      }
      const primary = items[0];
      const mergedNames = Array.from(
        new Set(items.map((x) => x.name.trim()).filter(Boolean))
      ).join(" & ");
      const mergedNotes = items
        .map((x) => (x.notes || "").trim())
        .filter(Boolean)
        .join(" • ");
      toCreate.push({
        date,
        name: mergedNames,
        type: items.some((x) => x.type === "PUBLIC")
          ? "PUBLIC"
          : primary.type,
        icon: primary.icon,
        notes:
          mergedNotes ||
          `Combined holiday (${sourceYear} auto-rollover)`,
        sourceYear,
      });
    }
  }

  toCreate.sort((a, b) => a.date.localeCompare(b.date));

  const preview = resolvedRows
    .map((r) => r.item)
    .sort((a, b) => a.targetDate.localeCompare(b.targetDate));

  return {
    sourceYear,
    targetYear,
    preview,
    toCreate,
    readyCount: preview.filter((p) => p.status === "READY").length,
    existingCount: preview.filter((p) => p.status === "ALREADY_EXISTS").length,
    mergedCount: preview.filter((p) => p.status === "MERGED_SAME_DATE").length,
  };
}
