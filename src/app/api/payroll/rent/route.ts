import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  computeRentTdsAmount,
  getScopedRentPayrollForMonth,
  getScopedRentWhere,
  round2,
} from "@/lib/rent-payroll";
import { resolveRentRouteContext } from "@/lib/rent-server";
import { currentMonthISO, todayISO } from "@/lib/utils";

function normalizeIsoDate(val: unknown): string {
  if (typeof val !== "string") return "";
  const s = val.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

export async function GET(req: NextRequest) {
  const resolved = await resolveRentRouteContext(req, { section: "payroll" });
  if ("errorResponse" in resolved) return resolved.errorResponse;

  const month = req.nextUrl.searchParams.get("month") || currentMonthISO();
  const summary = await getScopedRentPayrollForMonth({
    month,
    activeOrg: resolved.activeOrg,
  });

  return NextResponse.json({
    month,
    summary,
    rows: summary.rows,
    activeOrganizationId: resolved.orgCtx.activeOrganizationId,
    organizations: resolved.orgCtx.organizations,
    canWrite: resolved.canWrite,
  });
}

export async function POST(req: NextRequest) {
  try {
    const resolved = await resolveRentRouteContext(req, {
      section: "payroll",
      requireWrite: true,
    });
    if ("errorResponse" in resolved) return resolved.errorResponse;

    const body = await req.json();
    const month = String(body.month || currentMonthISO());
    const status = String(body.status || "PAID").toUpperCase() === "PENDING" ? "PENDING" : "PAID";
    const defaultPaidDate =
      status === "PAID" ? normalizeIsoDate(body.paidDate) || todayISO() : "";
    const remarks =
      body.remarks !== undefined ? String(body.remarks || "").trim() : undefined;

    const initialSummary = await getScopedRentPayrollForMonth({
      month,
      activeOrg: resolved.activeOrg,
    });

    const overridesByProperty: Record<
      string,
      {
        grossRent?: number;
        tdsMode?: string;
        tdsValue?: number;
        status?: string;
        paidDate?: string;
        remarks?: string;
      }
    > =
      body.overridesByProperty && typeof body.overridesByProperty === "object"
        ? body.overridesByProperty
        : {};

    const explicitIds: string[] = Array.isArray(body.propertyIds)
      ? Array.from(
          new Set<string>(
            body.propertyIds
              .map((id: unknown) => String(id || "").trim())
              .filter((id: string): id is string => Boolean(id))
          )
        )
      : body.propertyId
      ? [String(body.propertyId).trim()]
      : Object.keys(overridesByProperty).length > 0
      ? Object.keys(overridesByProperty)
      : initialSummary.rows.map((r) => r.propertyId);

    const paidDatesByProperty: Record<string, unknown> =
      body.paidDatesByProperty && typeof body.paidDatesByProperty === "object"
        ? body.paidDatesByProperty
        : {};

    const scopeWhere = getScopedRentWhere(resolved.activeOrg);
    const matchingRecords = await prisma.rentPayrollRecord.findMany({
      where: {
        month,
        propertyId: { in: explicitIds },
        ...scopeWhere,
      },
    });

    for (const rec of matchingRecords) {
      const ov = overridesByProperty[rec.propertyId];
      const perDate = normalizeIsoDate(paidDatesByProperty[rec.propertyId]);
      const rowStatus = ov?.status
        ? String(ov.status).toUpperCase() === "PENDING"
          ? "PENDING"
          : "PAID"
        : status;
      const rowPaidDate =
        rowStatus === "PAID"
          ? normalizeIsoDate(ov?.paidDate) ||
            perDate ||
            normalizeIsoDate(rec.paidDate) ||
            defaultPaidDate
          : "";

      const hasFinancialEdit =
        ov !== undefined &&
        (ov.grossRent !== undefined ||
          ov.tdsMode !== undefined ||
          ov.tdsValue !== undefined);

      const nextGross = hasFinancialEdit
        ? round2(Math.max(0, Number(ov.grossRent ?? rec.grossRent)))
        : rec.grossRent;
      const nextMode = hasFinancialEdit
        ? ov.tdsMode
          ? String(ov.tdsMode).toUpperCase() === "AMOUNT"
            ? "AMOUNT"
            : "PERCENTAGE"
          : rec.tdsMode
        : rec.tdsMode;
      const nextVal = hasFinancialEdit
        ? ov.tdsValue !== undefined
          ? round2(Math.max(0, Number(ov.tdsValue)))
          : rec.tdsValue
        : rec.tdsValue;
      const nextTds = hasFinancialEdit
        ? computeRentTdsAmount(nextGross, nextMode, nextVal)
        : rec.tdsAmount;
      const nextNet = hasFinancialEdit
        ? Math.max(0, round2(nextGross - nextTds))
        : rec.netRentPayable;

      await prisma.rentPayrollRecord.update({
        where: { id: rec.id },
        data: {
          status: rowStatus,
          paidDate: rowPaidDate,
          ...(hasFinancialEdit
            ? {
                grossRent: nextGross,
                tdsMode: nextMode,
                tdsValue: nextVal,
                tdsAmount: nextTds,
                netRentPayable: nextNet,
              }
            : {}),
          ...(ov?.remarks !== undefined
            ? { remarks: String(ov.remarks || "").trim() }
            : remarks !== undefined
            ? { remarks }
            : {}),
        },
      });

      if (hasFinancialEdit && rowStatus === "PENDING") {
        await prisma.rentProperty.updateMany({
          where: { id: rec.propertyId, ...scopeWhere },
          data: {
            rentAmount: nextGross,
            tdsMode: nextMode,
            tdsValue: nextVal,
            tdsAmount: nextTds,
          },
        });
      }
    }

    const updatedSummary = await getScopedRentPayrollForMonth({
      month,
      activeOrg: resolved.activeOrg,
    });

    return NextResponse.json({
      month,
      summary: updatedSummary,
      rows: updatedSummary.rows,
    });
  } catch (err) {
    console.error("Failed to update rent payroll records:", err);
    return NextResponse.json(
      { error: "Failed to update rent payroll status." },
      { status: 500 }
    );
  }
}
