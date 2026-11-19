import { prisma } from "@/lib/prisma";
import { currentMonthISO } from "@/lib/utils";

export type RentItemType = "PROPERTY" | "ITEM";
export type RentTdsMode = "PERCENTAGE" | "AMOUNT";
export type PaidByParty = "ORGANIZATION" | "OWNER";
export type RentDocCategory =
  | "PHOTO"
  | "AGREEMENT"
  | "POLICE_VERIFICATION"
  | "OTHER"
  | "MAINTENANCE_SLIP"
  | "ELECTRICITY_BILL"
  | "MUNICIPAL_TAX_BILL";

export interface RentPayrollRowItem {
  id?: string;
  propertyId: string;
  organizationId: string;
  month: string;
  propertyTitle: string;
  itemType: string;
  ownerName: string;
  addressSummary: string;
  rentInDate: string;
  rentOutDate: string;
  isCurrentlyRenting: boolean;
  grossRent: number;
  tdsMode: string;
  tdsValue: number;
  tdsAmount: number;
  netRentPayable: number;
  maintenanceAmount: number;
  maintenancePaidBy: string;
  electricityPaidBy: string;
  municipalTaxPaidBy: string;
  status: string;
  paidDate: string;
  remarks: string;
}

export interface RentPayrollSummary {
  month: string;
  activeCount: number;
  pendingCount: number;
  paidCount: number;
  totalGrossRent: number;
  totalTdsAmount: number;
  totalNetRentPayable: number;
  totalMaintenanceAmount: number;
  rows: RentPayrollRowItem[];
}

export function round2(value: number): number {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

export function normalizePaidBy(value: unknown, fallback: PaidByParty = "ORGANIZATION"): PaidByParty {
  return String(value || "").toUpperCase() === "OWNER" ? "OWNER" : value ? "ORGANIZATION" : fallback;
}

export function computeRentTdsAmount(
  rentAmount: number,
  tdsMode: string,
  tdsValue: number
): number {
  const safeRent = Math.max(0, Number(rentAmount || 0));
  const safeValue = Math.max(0, Number(tdsValue || 0));
  if (safeRent <= 0 || safeValue <= 0) return 0;

  if (String(tdsMode || "PERCENTAGE").toUpperCase() === "AMOUNT") {
    return round2(Math.min(safeValue, safeRent));
  }

  const pct = Math.min(safeValue, 100);
  return round2((safeRent * pct) / 100);
}

export function isRentPropertyActiveInMonth(
  property: {
    rentInDate: string;
    rentOutDate?: string | null;
    isCurrentlyRenting?: boolean | null;
  },
  month: string
): boolean {
  if (!/^\d{4}-\d{2}$/.test(month)) return true;
  const [year, monthNum] = month.split("-").map(Number);
  const daysInMonth = new Date(year, monthNum, 0).getDate();
  const monthStart = `${month}-01`;
  const monthEnd = `${month}-${String(daysInMonth).padStart(2, "0")}`;

  const rentIn = String(property.rentInDate || "").trim();
  if (rentIn && rentIn > monthEnd) return false;

  if (!property.isCurrentlyRenting) {
    const rentOut = String(property.rentOutDate || "").trim();
    if (rentOut && rentOut < monthStart) return false;
  }

  return true;
}

export function getScopedRentWhere(activeOrg: { id: string; isDefault?: boolean } | null) {
  if (!activeOrg) return {};
  if (activeOrg.isDefault || activeOrg.id === "org-default") {
    return {
      OR: [{ organizationId: activeOrg.id }, { organizationId: "org-default" }],
    };
  }
  return { organizationId: activeOrg.id };
}

export function formatRentAddressSummary(property: {
  addressLine?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  country?: string | null;
}): string {
  return [
    property.addressLine,
    property.city,
    property.state,
    property.pincode,
    property.country,
  ]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .join(", ");
}

export async function syncPendingRentPayrollRecords(property: {
  id: string;
  organizationId: string;
  title: string;
  itemType: string;
  ownerName: string;
  rentInDate: string;
  rentOutDate: string;
  isCurrentlyRenting: boolean;
  rentAmount: number;
  tdsMode: string;
  tdsValue: number;
  tdsAmount: number;
}) {
  const grossRent = round2(Math.max(0, Number(property.rentAmount || 0)));
  const tdsAmount = round2(Math.max(0, Number(property.tdsAmount || 0)));
  const netRentPayable = Math.max(0, round2(grossRent - tdsAmount));

  const existingPending = await prisma.rentPayrollRecord.findMany({
    where: {
      propertyId: property.id,
      status: "PENDING",
    },
  });

  for (const record of existingPending) {
    if (!isRentPropertyActiveInMonth(property, record.month)) {
      await prisma.rentPayrollRecord.delete({ where: { id: record.id } });
    } else {
      await prisma.rentPayrollRecord.update({
        where: { id: record.id },
        data: {
          organizationId: property.organizationId,
          propertyTitle: property.title,
          itemType: property.itemType,
          ownerName: property.ownerName,
          grossRent,
          tdsMode: property.tdsMode,
          tdsValue: round2(property.tdsValue),
          tdsAmount,
          netRentPayable,
        },
      });
    }
  }

  const curMonth = currentMonthISO();
  if (isRentPropertyActiveInMonth(property, curMonth)) {
    const curExisting = await prisma.rentPayrollRecord.findUnique({
      where: {
        propertyId_month: {
          propertyId: property.id,
          month: curMonth,
        },
      },
    });
    if (!curExisting) {
      await prisma.rentPayrollRecord.create({
        data: {
          propertyId: property.id,
          organizationId: property.organizationId,
          month: curMonth,
          propertyTitle: property.title,
          itemType: property.itemType,
          ownerName: property.ownerName,
          grossRent,
          tdsMode: property.tdsMode,
          tdsValue: round2(property.tdsValue),
          tdsAmount,
          netRentPayable,
          status: "PENDING",
        },
      });
    }
  }
}

export async function getScopedRentPayrollForMonth({
  month,
  activeOrg,
}: {
  month: string;
  activeOrg: { id: string; isDefault?: boolean } | null;
}): Promise<RentPayrollSummary> {
  const scopeWhere = getScopedRentWhere(activeOrg);

  const [properties, existingRecords] = await Promise.all([
    prisma.rentProperty.findMany({
      where: scopeWhere,
      orderBy: [{ createdAt: "desc" }],
    }),
    prisma.rentPayrollRecord.findMany({
      where: {
        month,
        ...scopeWhere,
      },
      orderBy: [{ createdAt: "desc" }],
    }),
  ]);

  const recordByPropertyId = new Map(existingRecords.map((rec) => [rec.propertyId, rec]));
  const rows: RentPayrollRowItem[] = [];
  const seenPropertyIds = new Set<string>();

  for (const prop of properties) {
    const activeInMonth = isRentPropertyActiveInMonth(prop, month);
    const existing = recordByPropertyId.get(prop.id);

    if (!activeInMonth && (!existing || existing.status !== "PAID")) {
      if (existing && existing.status === "PENDING") {
        await prisma.rentPayrollRecord.delete({ where: { id: existing.id } });
      }
      continue;
    }

    const grossRent = round2(Math.max(0, prop.rentAmount));
    const tdsAmount = round2(Math.max(0, prop.tdsAmount));
    const netRentPayable = Math.max(0, round2(grossRent - tdsAmount));

    let synced = existing;
    if (!synced) {
      synced = await prisma.rentPayrollRecord.upsert({
        where: {
          propertyId_month: {
            propertyId: prop.id,
            month,
          },
        },
        create: {
          propertyId: prop.id,
          organizationId: prop.organizationId,
          month,
          propertyTitle: prop.title,
          itemType: prop.itemType,
          ownerName: prop.ownerName,
          grossRent,
          tdsMode: prop.tdsMode,
          tdsValue: round2(prop.tdsValue),
          tdsAmount,
          netRentPayable,
          status: "PENDING",
        },
        update: {},
      });
    } else if (
      synced.status === "PENDING" &&
      (synced.grossRent !== grossRent ||
        synced.tdsMode !== prop.tdsMode ||
        synced.tdsValue !== round2(prop.tdsValue) ||
        synced.tdsAmount !== tdsAmount ||
        synced.netRentPayable !== netRentPayable ||
        synced.propertyTitle !== prop.title ||
        synced.ownerName !== prop.ownerName ||
        synced.itemType !== prop.itemType)
    ) {
      synced = await prisma.rentPayrollRecord.update({
        where: { id: synced.id },
        data: {
          propertyTitle: prop.title,
          itemType: prop.itemType,
          ownerName: prop.ownerName,
          grossRent,
          tdsMode: prop.tdsMode,
          tdsValue: round2(prop.tdsValue),
          tdsAmount,
          netRentPayable,
        },
      });
    }

    seenPropertyIds.add(prop.id);
    rows.push({
      id: synced.id,
      propertyId: prop.id,
      organizationId: synced.organizationId,
      month,
      propertyTitle: synced.propertyTitle,
      itemType: synced.itemType,
      ownerName: synced.ownerName,
      addressSummary: formatRentAddressSummary(prop),
      rentInDate: prop.rentInDate,
      rentOutDate: prop.rentOutDate,
      isCurrentlyRenting: prop.isCurrentlyRenting,
      grossRent: round2(synced.grossRent),
      tdsMode: synced.tdsMode,
      tdsValue: round2(synced.tdsValue),
      tdsAmount: round2(synced.tdsAmount),
      netRentPayable: round2(synced.netRentPayable),
      maintenanceAmount: round2(prop.maintenanceAmount),
      maintenancePaidBy: prop.maintenancePaidBy,
      electricityPaidBy: prop.electricityPaidBy,
      municipalTaxPaidBy: prop.municipalTaxPaidBy,
      status: synced.status,
      paidDate:
        synced.paidDate ||
        (synced.status === "PAID"
          ? synced.updatedAt.toISOString().slice(0, 10)
          : ""),
      remarks: synced.remarks || "",
    });
  }

  for (const extra of existingRecords) {
    if (seenPropertyIds.has(extra.propertyId)) continue;
    rows.push({
      id: extra.id,
      propertyId: extra.propertyId,
      organizationId: extra.organizationId,
      month,
      propertyTitle: extra.propertyTitle,
      itemType: extra.itemType,
      ownerName: extra.ownerName,
      addressSummary: "",
      rentInDate: "",
      rentOutDate: "",
      isCurrentlyRenting: false,
      grossRent: round2(extra.grossRent),
      tdsMode: extra.tdsMode,
      tdsValue: round2(extra.tdsValue),
      tdsAmount: round2(extra.tdsAmount),
      netRentPayable: round2(extra.netRentPayable),
      maintenanceAmount: 0,
      maintenancePaidBy: "ORGANIZATION",
      electricityPaidBy: "ORGANIZATION",
      municipalTaxPaidBy: "OWNER",
      status: extra.status,
      paidDate:
        extra.paidDate ||
        (extra.status === "PAID"
          ? extra.updatedAt.toISOString().slice(0, 10)
          : ""),
      remarks: extra.remarks || "",
    });
  }

  let pendingCount = 0;
  let paidCount = 0;
  let totalGrossRent = 0;
  let totalTdsAmount = 0;
  let totalNetRentPayable = 0;
  let totalMaintenanceAmount = 0;

  for (const row of rows) {
    if (row.status === "PAID") paidCount += 1;
    else pendingCount += 1;
    totalGrossRent += row.grossRent;
    totalTdsAmount += row.tdsAmount;
    totalNetRentPayable += row.netRentPayable;
    if (row.maintenancePaidBy === "ORGANIZATION") {
      totalMaintenanceAmount += row.maintenanceAmount;
    }
  }

  return {
    month,
    activeCount: rows.length,
    pendingCount,
    paidCount,
    totalGrossRent: round2(totalGrossRent),
    totalTdsAmount: round2(totalTdsAmount),
    totalNetRentPayable: round2(totalNetRentPayable),
    totalMaintenanceAmount: round2(totalMaintenanceAmount),
    rows,
  };
}
