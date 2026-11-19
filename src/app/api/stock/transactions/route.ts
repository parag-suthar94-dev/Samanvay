import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  createChangeApprovalRequest,
  getAccessContext,
} from "@/lib/server-access";
import {
  canSeeAllOnModule,
  canWriteAllOnModule,
  canWriteOnRoute,
  resolveCurrentRouteAccess,
} from "@/lib/rbac";

export async function GET() {
  const ctx = await getAccessContext();
  const canSeeAll =
    !ctx ||
    canSeeAllOnModule(ctx.moduleAccess, "stock", "history", ctx.role) ||
    canSeeAllOnModule(ctx.moduleAccess, "stock", "inventory", ctx.role);
  const transactions = await prisma.stockTransaction.findMany({
    where:
      ctx && !canSeeAll ? { performedByEmail: ctx.userEmail } : undefined,
    take: 50,
    orderBy: { createdAt: "desc" },
    include: {
      item: {
        select: {
          id: true,
          name: true,
          unit: true,
          category: { select: { name: true, color: true } },
        },
      },
    },
  });
  return NextResponse.json({ transactions });
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const stockAccess = resolveCurrentRouteAccess(
      "/stock",
      null,
      ctx.moduleAccess,
      ctx.role
    ).access;
    if (!ctx.isFullAccess && !canWriteOnRoute(stockAccess)) {
      return NextResponse.json(
        {
          error:
            "Read & Request and Read-Only roles cannot record stock movements.",
        },
        { status: 403 }
      );
    }
    const body = await req.json();

    const itemId = String(body.itemId || "");
    const type = String(body.type || "IN").toUpperCase(); // IN | OUT | ADJUST
    const qty = Number(body.quantity);
    const reason = body.reason ? String(body.reason).trim() : null;

    if (!itemId || Number.isNaN(qty) || qty <= 0) {
      return NextResponse.json(
        { error: "Valid item and positive quantity are required." },
        { status: 400 }
      );
    }

    const item = await prisma.stockItem.findUnique({ where: { id: itemId } });
    if (!item) {
      return NextResponse.json({ error: "Stock item not found." }, { status: 404 });
    }

    if (
      !ctx.isFullAccess &&
      !canWriteAllOnModule(ctx.moduleAccess, "stock", "inventory", ctx.role)
    ) {
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "STOCK",
        actionType: "STOCK_TXN",
        targetId: itemId,
        title: `Stock ${type} (${qty} ${item.unit}) on "${item.name}"`,
        beforeData: { itemName: item.name, currentQty: item.quantity },
        proposedData: { itemId, type, quantity: qty, reason },
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message:
            "Stock movement submitted for Admin/Manager approval. Quantity will update once approved.",
        },
        { status: 202 }
      );
    }

    let newQty = item.quantity;
    if (type === "IN") {
      newQty = Math.round((item.quantity + qty) * 100) / 100;
    } else if (type === "OUT") {
      if (qty > item.quantity) {
        return NextResponse.json(
          {
            error: `Insufficient stock. Only ${item.quantity} ${item.unit} available.`,
          },
          { status: 400 }
        );
      }
      newQty = Math.round((item.quantity - qty) * 100) / 100;
    } else {
      newQty = Math.max(0, Math.round(qty * 100) / 100);
    }

    const [updatedItem, transaction] = await prisma.$transaction([
      prisma.stockItem.update({
        where: { id: itemId },
        data: { quantity: newQty },
        include: { category: true },
      }),
      prisma.stockTransaction.create({
        data: {
          itemId,
          type,
          quantity: qty,
          previousQty: item.quantity,
          newQty,
          reason:
            reason ||
            (type === "IN" ? "Stock received" : type === "OUT" ? "Stock issued" : "Stock adjusted"),
          performedBy: ctx.userName || "Admin",
          performedByEmail: ctx.userEmail,
        },
        include: {
          item: {
            select: {
              id: true,
              name: true,
              unit: true,
              category: { select: { name: true, color: true } },
            },
          },
        },
      }),
    ]);

    return NextResponse.json({ item: updatedItem, transaction }, { status: 201 });
  } catch (err) {
    console.error("Stock transaction error:", err);
    return NextResponse.json(
      { error: "Failed to record stock movement." },
      { status: 500 }
    );
  }
}
