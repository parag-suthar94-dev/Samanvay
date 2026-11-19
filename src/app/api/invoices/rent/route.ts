import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  computeRentTdsAmount,
  getScopedRentWhere,
  normalizePaidBy,
  round2,
  syncPendingRentPayrollRecords,
} from "@/lib/rent-payroll";
import {
  resolveRentRouteContext,
  serializeRentDocumentMeta,
} from "@/lib/rent-server";

export async function GET(req: NextRequest) {
  const resolved = await resolveRentRouteContext(req, { section: "invoices" });
  if ("errorResponse" in resolved) return resolved.errorResponse;

  const scopeWhere = getScopedRentWhere(resolved.activeOrg);
  const properties = await prisma.rentProperty.findMany({
    where: scopeWhere,
    orderBy: [{ createdAt: "desc" }],
    include: {
      documents: {
        select: {
          id: true,
          propertyId: true,
          organizationId: true,
          category: true,
          title: true,
          billingMonth: true,
          billAmount: true,
          paidBy: true,
          fileName: true,
          mimeType: true,
          fileSize: true,
          notes: true,
          uploadedByName: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: [{ billingMonth: "desc" }, { createdAt: "desc" }],
      },
      payrollRecords: {
        orderBy: [{ month: "desc" }],
        take: 12,
      },
    },
  });

  const serialized = properties.map((prop) => {
    const netRentPayable = Math.max(0, round2(prop.rentAmount - prop.tdsAmount));
    return {
      ...prop,
      netRentPayable,
      documents: prop.documents.map(serializeRentDocumentMeta),
    };
  });

  const activeList = serialized.filter((p) => p.isCurrentlyRenting && p.status !== "ENDED");
  const summary = {
    totalProperties: serialized.length,
    activeCount: activeList.length,
    totalMonthlyRent: round2(activeList.reduce((acc, p) => acc + p.rentAmount, 0)),
    totalMonthlyTds: round2(activeList.reduce((acc, p) => acc + p.tdsAmount, 0)),
    totalNetPayable: round2(activeList.reduce((acc, p) => acc + p.netRentPayable, 0)),
    totalMaintenanceAmount: round2(
      activeList.reduce((acc, p) => acc + p.maintenanceAmount, 0)
    ),
    documentCount: serialized.reduce((acc, p) => acc + p.documents.length, 0),
  };

  return NextResponse.json({
    properties: serialized,
    summary,
    activeOrganizationId: resolved.orgCtx.activeOrganizationId,
    organizations: resolved.orgCtx.organizations,
    canWrite: resolved.canWrite,
  });
}

export async function POST(req: NextRequest) {
  try {
    const resolved = await resolveRentRouteContext(req, {
      section: "invoices",
      requireWrite: true,
    });
    if ("errorResponse" in resolved) return resolved.errorResponse;

    const body = await req.json();
    const title = String(body.title || "").trim();
    const rentInDate = String(body.rentInDate || "").trim();

    if (!title) {
      return NextResponse.json(
        { error: "Property or rented item name is required." },
        { status: 400 }
      );
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rentInDate)) {
      return NextResponse.json(
        { error: "Valid Rent In Date (YYYY-MM-DD) is required." },
        { status: 400 }
      );
    }

    const isCurrentlyRenting =
      body.isCurrentlyRenting !== undefined ? Boolean(body.isCurrentlyRenting) : true;
    const rentOutDate = isCurrentlyRenting ? "" : String(body.rentOutDate || "").trim();
    if (!isCurrentlyRenting && !/^\d{4}-\d{2}-\d{2}$/.test(rentOutDate)) {
      return NextResponse.json(
        { error: "Rent Out Date is required when not currently renting in present." },
        { status: 400 }
      );
    }
    if (!isCurrentlyRenting && rentOutDate && rentOutDate < rentInDate) {
      return NextResponse.json(
        { error: "Rent Out Date cannot be earlier than Rent In Date." },
        { status: 400 }
      );
    }

    const itemType = String(body.itemType || "PROPERTY").toUpperCase() === "ITEM" ? "ITEM" : "PROPERTY";
    const rentAmount = round2(Math.max(0, Number(body.rentAmount || 0)));
    const tdsMode =
      String(body.tdsMode || "PERCENTAGE").toUpperCase() === "AMOUNT"
        ? "AMOUNT"
        : "PERCENTAGE";
    const tdsValue = round2(Math.max(0, Number(body.tdsValue || 0)));
    const tdsAmount = computeRentTdsAmount(rentAmount, tdsMode, tdsValue);
    const maintenanceAmount = round2(Math.max(0, Number(body.maintenanceAmount || 0)));
    const securityDeposit = round2(Math.max(0, Number(body.securityDeposit || 0)));

    const created = await prisma.rentProperty.create({
      data: {
        organizationId: resolved.activeOrg.id,
        itemType,
        title,
        ownerName: String(body.ownerName || "").trim(),
        ownerPhone: String(body.ownerPhone || "").trim(),
        ownerPan: String(body.ownerPan || "").trim().toUpperCase(),
        addressLine: String(body.addressLine || "").trim(),
        city: String(body.city || "").trim(),
        state: String(body.state || "").trim(),
        country: String(body.country || "India").trim() || "India",
        pincode: String(body.pincode || "").trim(),
        rentInDate,
        rentOutDate,
        isCurrentlyRenting,
        rentAmount,
        tdsMode,
        tdsValue,
        tdsAmount,
        maintenanceAmount,
        maintenancePaidBy: normalizePaidBy(body.maintenancePaidBy, "ORGANIZATION"),
        electricityPaidBy: normalizePaidBy(body.electricityPaidBy, "ORGANIZATION"),
        municipalTaxPaidBy: normalizePaidBy(body.municipalTaxPaidBy, "OWNER"),
        securityDeposit,
        notes: String(body.notes || "").trim(),
        status: isCurrentlyRenting ? "ACTIVE" : "ENDED",
      },
    });

    await syncPendingRentPayrollRecords(created);

    return NextResponse.json(
      {
        property: {
          ...created,
          netRentPayable: Math.max(0, round2(created.rentAmount - created.tdsAmount)),
          documents: [],
          payrollRecords: [],
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Failed to create rent property:", err);
    return NextResponse.json(
      { error: "Failed to save rented property or item." },
      { status: 500 }
    );
  }
}
