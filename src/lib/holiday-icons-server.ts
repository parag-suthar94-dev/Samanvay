import type { HolidayCustomIcon } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  getHolidayThemeByKey,
  setRuntimeHolidayIconCustomizations,
  type CustomHolidayIconRecord,
  type HolidayArtMode,
  type HolidayIconCategory,
} from "@/lib/holiday-icons";

const VALID_CATEGORIES = new Set<HolidayIconCategory>([
  "INDIAN_FESTIVAL",
  "REGIONAL_HARVEST",
  "NATIONAL_CIVIC",
  "SPIRITUAL_FAITH",
  "GLOBAL_OTHER",
  "COMPANY_SPECIAL",
]);

const VALID_TYPES = new Set<"PUBLIC" | "FESTIVAL" | "COMPANY" | "OPTIONAL">([
  "PUBLIC",
  "FESTIVAL",
  "COMPANY",
  "OPTIONAL",
]);

export function serializeCustomHolidayIconRow(
  row: HolidayCustomIcon
): CustomHolidayIconRecord {
  let keywords: string[] = [];
  try {
    const parsed = JSON.parse(row.keywordsJson || "[]");
    if (Array.isArray(parsed)) {
      keywords = parsed.map((k) => String(k || "").trim()).filter(Boolean);
    }
  } catch {
    keywords = [];
  }

  const category = VALID_CATEGORIES.has(row.category as HolidayIconCategory)
    ? (row.category as HolidayIconCategory)
    : "INDIAN_FESTIVAL";

  const upperType = String(row.defaultType || "FESTIVAL").toUpperCase();
  const defaultType = VALID_TYPES.has(
    upperType as "PUBLIC" | "FESTIVAL" | "COMPANY" | "OPTIONAL"
  )
    ? (upperType as "PUBLIC" | "FESTIVAL" | "COMPANY" | "OPTIONAL")
    : "FESTIVAL";

  const artMode: HolidayArtMode =
    row.artMode === "emoji" || row.artMode === "image" ? row.artMode : "svg";

  return {
    id: row.id,
    label: row.label,
    category,
    defaultType,
    defaultSubtitle: row.defaultSubtitle,
    keywords,
    themeKey: getHolidayThemeByKey(row.themeKey).key,
    artMode,
    artValue: row.artValue || "diwali",
    isBuiltinOverride: Boolean(row.isBuiltinOverride),
  };
}

export async function loadCustomHolidayIconsFromDb(): Promise<
  CustomHolidayIconRecord[]
> {
  const rows = await prisma.holidayCustomIcon.findMany({
    orderBy: [{ updatedAt: "desc" }],
  });
  const records = rows.map(serializeCustomHolidayIconRow);
  setRuntimeHolidayIconCustomizations(records);
  return records;
}
