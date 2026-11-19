import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  computeRentTdsAmount,
  normalizePaidBy,
  round2,
  syncPendingRentPayrollRecords,
} from "@/lib/rent-payroll";
import {
  isOrgScopedMatch,
  resolveRentRouteContext,
  serializeRentDocumentMeta,
} from "@/lib/rent-server";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const resolved = await resolveRentRouteContext(req, { section: "invoices" });
  if ("errorResponse" in resolved) return resolved.errorResponse;

  const { id } = await context.params;
  const prop = await prisma.rentProperty.findUnique({
    where: { id },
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
      },
    },
  });

  if (!prop || !isOrgScopedMatch(prop.organizationId, resolved.activeOrg)) {
    return NextResponse.json({ error: "Rent record not found." }, { status: 404 });
  }

  return NextResponse.json({
    property: {
      ...prop,
      netRentPayable: Math.max(0, round2(prop.rentAmount - prop.tdsAmount)),
      documents: prop.documents.map(serializeRentDocumentMeta),
    },
  });
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const resolved = await resolveRentRouteContext(req, {
      section: "invoices",
      requireWrite: true,
    });
    if ("errorResponse" in resolved) return resolved.errorResponse;

    const { id } = await context.params;
    const existing = await prisma.rentProperty.findUnique({ where: { id } });
    if (!existing || !isOrgScopedMatch(existing.organizationId, resolved.activeOrg)) {
      return NextResponse.json({ error: "Rent record not found." }, { status: 404 });
    }

    const body = await req.json();
    const title = body.title !== undefined ? String(body.title).trim() : existing.title;
    const rentInDate =
      body.rentInDate !== undefined ? String(body.rentInDate).trim() : existing.rentInDate;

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
      body.isCurrentlyRenting !== undefined
        ? Boolean(body.isCurrentlyRenting)
        : existing.isCurrentlyRenting;
    const rentOutDate = isCurrentlyRenting
      ? ""
      : body.rentOutDate !== undefined
      ? String(body.rentOutDate || "").trim()
      : existing.rentOutDate;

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

    const itemType =
      body.itemType !== undefined
        ? String(body.itemType).toUpperCase() === "ITEM"
          ? "ITEM"
          : "PROPERTY"
        : existing.itemType;
    const rentAmount =
      body.rentAmount !== undefined
        ? round2(Math.max(0, Number(body.rentAmount || 0)))
        : existing.rentAmount;
    const tdsMode =
      body.tdsMode !== undefined
        ? String(body.tdsMode).toUpperCase() === "AMOUNT"
          ? "AMOUNT"
          : "PERCENTAGE"
        : existing.tdsMode;
    const tdsValue =
      body.tdsValue !== undefined
        ? round2(Math.max(0, Number(body.tdsValue || 0)))
        : existing.tdsValue;
    const tdsAmount = computeRentTdsAmount(rentAmount, tdsMode, tdsValue);

    const updated = await prisma.rentProperty.update({
      where: { id },
      data: {
        itemType,
        title,
        ownerName:
          body.ownerName !== undefined
            ? String(body.ownerName || "").trim()
            : existing.ownerName,
        ownerPhone:
          body.ownerPhone !== undefined
            ? String(body.ownerPhone || "").trim()
            : existing.ownerPhone,
        ownerPan:
          body.ownerPan !== undefined
            ? String(body.ownerPan || "").trim().toUpperCase()
            : existing.ownerPan,
        addressLine:
          body.addressLine !== undefined
            ? String(body.addressLine || "").trim()
            : existing.addressLine,
        city: body.city !== undefined ? String(body.city || "").trim() : existing.city,
        state: body.state !== undefined ? String(body.state || "").trim() : existing.state,
        country:
          body.country !== undefined
            ? String(body.country || "India").trim() || "India"
            : existing.country,
        pincode:
          body.pincode !== undefined ? String(body.pincode || "").trim() : existing.pincode,
        rentInDate,
        rentOutDate,
        isCurrentlyRenting,
        rentAmount,
        tdsMode,
        tdsValue,
        tdsAmount,
        maintenanceAmount:
          body.maintenanceAmount !== undefined
            ? round2(Math.max(0, Number(body.maintenanceAmount || 0)))
            : existing.maintenanceAmount,
        maintenancePaidBy:
          body.maintenancePaidBy !== undefined
            ? normalizePaidBy(body.maintenancePaidBy, "ORGANIZATION")
            : existing.maintenancePaidBy,
        electricityPaidBy:
          body.electricityPaidBy !== undefined
            ? normalizePaidBy(body.electricityPaidBy, "ORGANIZATION")
            : existing.electricityPaidBy,
        municipalTaxPaidBy:
          body.municipalTaxPaidBy !== undefined
            ? normalizePaidBy(body.municipalTaxPaidBy, "OWNER")
            : existing.municipalTaxPaidBy,
        securityDeposit:
          body.securityDeposit !== undefined
            ? round2(Math.max(0, Number(body.securityDeposit || 0)))
            : existing.securityDeposit,
        notes: body.notes !== undefined ? String(body.notes || "").trim() : existing.notes,
        status: isCurrentlyRenting ? "ACTIVE" : "ENDED",
      },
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
        },
      },
    });

    await syncPendingRentPayrollRecords(updated);

    return NextResponse.json({
      property: {
        ...updated,
        netRentPayable: Math.max(0, round2(updated.rentAmount - updated.tdsAmount)),
        documents: updated.documents.map(serializeRentDocumentMeta),
      },
    });
  } catch (err) {
    console.error("Failed to update rent property:", err);
    return NextResponse.json(
      { error: "Failed to update rented property or item." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const resolved = await resolveRentRouteContext(req, {
      section: "invoices",
      requireWrite: true,
    });
    if ("errorResponse" in resolved) return resolved.errorResponse;

    const { id } = await context.params;
    const existing = await prisma.rentProperty.findUnique({ where: { id } });
    if (!existing || !isOrgScopedMatch(existing.organizationId, resolved.activeOrg)) {
      return NextResponse.json({ error: "Rent record not found." }, { status: 404 });
    }

    await prisma.rentProperty.delete({ where: { id } });
    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    console.error("Failed to delete rent property:", err);
    return NextResponse.json(
      { error: "Failed to delete rent property." },
      { status: 500 }
    );
  }
}
