import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  createChangeApprovalRequest,
  getAccessContext,
} from "@/lib/server-access";
import {
  canWriteAllOnModule,
  canWriteOnRoute,
  resolveCurrentRouteAccess,
} from "@/lib/rbac";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const stockAccess = resolveCurrentRouteAccess(
      "/stock",
      "inventory",
      ctx.moduleAccess,
      ctx.role
    ).access;
    if (!ctx.isFullAccess && !canWriteOnRoute(stockAccess)) {
      return NextResponse.json(
        {
          error:
            "Read-Only and Request-Only roles cannot modify stock items.",
        },
        { status: 403 }
      );
    }
    const canDirectWrite =
      ctx.isFullAccess ||
      canWriteAllOnModule(ctx.moduleAccess, "stock", "inventory", ctx.role);

    const { id } = await params;
    const body = await req.json();

    const existing = await prisma.stockItem.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Item not found." }, { status: 404 });
    }
    if (!canDirectWrite && existing.createdByEmail !== ctx.userEmail) {
      return NextResponse.json(
        { error: "You can only update your own stock items." },
        { status: 403 }
      );
    }

    const newQuantity =
      body.quantity !== undefined
        ? Math.max(0, Number(body.quantity))
        : existing.quantity;

    const patchData = {
      name: body.name !== undefined ? String(body.name).trim() : existing.name,
      sku:
        body.sku !== undefined
          ? body.sku
            ? String(body.sku).trim()
            : null
          : existing.sku,
      categoryId:
        body.categoryId !== undefined
          ? String(body.categoryId)
          : existing.categoryId,
      quantity: newQuantity,
      unit: body.unit !== undefined ? String(body.unit).trim() : existing.unit,
      minThreshold:
        body.minThreshold !== undefined
          ? Math.max(0, Number(body.minThreshold))
          : existing.minThreshold,
      unitCost:
        body.unitCost !== undefined
          ? Math.max(0, Number(body.unitCost))
          : existing.unitCost,
      location:
        body.location !== undefined
          ? body.location
            ? String(body.location).trim()
            : null
          : existing.location,
      supplier:
        body.supplier !== undefined
          ? body.supplier
            ? String(body.supplier).trim()
            : null
          : existing.supplier,
      notes:
        body.notes !== undefined
          ? body.notes
            ? String(body.notes).trim()
            : null
          : existing.notes,
    };

    if (!canDirectWrite) {
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "STOCK",
        actionType: "UPDATE_STOCK",
        targetId: id,
        title: `Update stock item "${existing.name}"`,
        beforeData: { name: existing.name, quantity: existing.quantity },
        proposedData: patchData,
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message: "Stock update submitted for Admin/Manager approval.",
        },
        { status: 202 }
      );
    }

    const updated = await prisma.stockItem.update({
      where: { id },
      data: patchData,
      include: { category: true },
    });

    if (newQuantity !== existing.quantity) {
      await prisma.stockTransaction.create({
        data: {
          itemId: id,
          type: "ADJUST",
          quantity: Math.abs(newQuantity - existing.quantity),
          previousQty: existing.quantity,
          newQty: newQuantity,
          reason: "Manual quantity edit",
          performedBy: ctx.userName || "Admin",
          performedByEmail: ctx.userEmail,
        },
      });
    }

    return NextResponse.json({ item: updated });
  } catch (err) {
    console.error("Update stock item error:", err);
    return NextResponse.json(
      { error: "Failed to update stock item." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const stockAccess = resolveCurrentRouteAccess(
      "/stock",
      "inventory",
      ctx.moduleAccess,
      ctx.role
    ).access;
    if (!ctx.isFullAccess && !canWriteOnRoute(stockAccess)) {
      return NextResponse.json(
        {
          error:
            "Read-Only and Request-Only roles cannot delete stock items.",
        },
        { status: 403 }
      );
    }
    const canDirectWrite =
      ctx.isFullAccess ||
      canWriteAllOnModule(ctx.moduleAccess, "stock", "inventory", ctx.role);

    const { id } = await params;
    const existing = await prisma.stockItem.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Item not found." }, { status: 404 });
    }
    if (!canDirectWrite) {
      if (existing.createdByEmail !== ctx.userEmail) {
        return NextResponse.json(
          { error: "You can only request deletion of your own stock items." },
          { status: 403 }
        );
      }
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "STOCK",
        actionType: "DELETE_STOCK",
        targetId: id,
        title: `Delete stock item "${existing.name}"`,
        beforeData: existing,
        proposedData: { id },
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message: "Stock deletion submitted for Admin/Manager approval.",
        },
        { status: 202 }
      );
    }
    await prisma.stockItem.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Delete stock item error:", err);
    return NextResponse.json(
      { error: "Failed to delete stock item." },
      { status: 500 }
    );
  }
}
