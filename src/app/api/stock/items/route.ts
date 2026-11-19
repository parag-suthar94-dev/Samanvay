import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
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

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  const categoryId = req.nextUrl.searchParams.get("categoryId");

  const canSeeAllItems =
    !ctx ||
    canSeeAllOnModule(ctx.moduleAccess, "stock", "inventory", ctx.role);
  const canSeeAllTxns =
    !ctx ||
    canSeeAllItems ||
    canSeeAllOnModule(ctx.moduleAccess, "stock", "history", ctx.role);

  const ownFilter =
    ctx && !canSeeAllItems ? { createdByEmail: ctx.userEmail } : {};
  const ownTxnFilter =
    ctx && !canSeeAllTxns ? { performedByEmail: ctx.userEmail } : {};

  const items = await prisma.stockItem.findMany({
    where: {
      ...(categoryId && categoryId !== "ALL" ? { categoryId } : {}),
      ...ownFilter,
    },
    include: {
      category: true,
    },
    orderBy: [{ updatedAt: "desc" }, { name: "asc" }],
  });

  const categories = await prisma.stockCategory.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: {
      _count: {
        select: {
          items: ctx && !canSeeAllItems ? { where: ownFilter } : true,
        },
      },
    },
  });

  const transactions = await prisma.stockTransaction.findMany({
    where: ownTxnFilter,
    take: 40,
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

  return NextResponse.json({ items, categories, transactions });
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
            "Read & Request and Read-Only roles cannot add or modify stock items.",
        },
        { status: 403 }
      );
    }
    const body = await req.json();

    // Bulk CSV Import
    if (Array.isArray(body.items)) {
      if (
        !ctx.isFullAccess &&
        !canWriteAllOnModule(ctx.moduleAccess, "stock", "inventory", ctx.role)
      ) {
        return NextResponse.json(
          { error: "Only Admin, Manager, or Full-Write stock roles can bulk import stock items." },
          { status: 403 }
        );
      }
      const existingCats = await prisma.stockCategory.findMany();
      const catByName = new Map(
        existingCats.map((c) => [c.name.trim().toLowerCase(), c.id])
      );
      let defaultCatId = existingCats[0]?.id || "";

      let createdCount = 0;
      for (const row of body.items) {
        const name = String(row.name || row["Item Name"] || "").trim();
        if (!name) continue;
        const catName = String(
          row.categoryName || row.Category || "General Stock"
        ).trim();
        let catId = catByName.get(catName.toLowerCase()) || "";
        if (!catId) {
          if (catName) {
            const baseSlug =
              catName
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, "") || `cat-${Date.now()}`;
            const slug = existingCats.some((c) => c.slug === baseSlug)
              ? `${baseSlug}-${Date.now()}`
              : baseSlug;
            const createdCat = await prisma.stockCategory.create({
              data: { name: catName, slug, color: "indigo" },
            });
            existingCats.push(createdCat);
            catId = createdCat.id;
            catByName.set(catName.toLowerCase(), catId);
            if (!defaultCatId) defaultCatId = catId;
          } else {
            catId = defaultCatId;
          }
        }
        if (!catId) continue;

        const qty = Math.max(0, Number(row.quantity ?? row.Quantity ?? 0));
        const unitCost = Math.max(
          0,
          Number(row.unitCost ?? row["Unit Cost"] ?? 0)
        );
        const minThreshold = Math.max(
          0,
          Number(row.minThreshold ?? row["Min Threshold"] ?? 5)
        );

        const created = await prisma.stockItem.create({
          data: {
            name,
            sku: String(row.sku || row.SKU || "").trim() || null,
            categoryId: catId,
            quantity: qty,
            unit: String(row.unit || row.Unit || "pcs").trim() || "pcs",
            minThreshold,
            unitCost,
            location:
              String(row.location || row.Location || "").trim() || null,
            supplier:
              String(row.supplier || row.Supplier || "").trim() || null,
            notes: String(row.notes || row.Notes || "").trim() || null,
            createdByEmail: ctx.userEmail,
          },
        });
        if (qty > 0) {
          await prisma.stockTransaction.create({
            data: {
              itemId: created.id,
              type: "IN",
              quantity: qty,
              previousQty: 0,
              newQty: qty,
              reason: "Bulk CSV import opening stock",
              performedBy: ctx.userName || "Admin",
              performedByEmail: ctx.userEmail,
            },
          });
        }
        createdCount++;
      }
      return NextResponse.json({ createdCount }, { status: 201 });
    }

    const name = String(body.name || "").trim();
    const categoryId = String(body.categoryId || "").trim();
    const sku = body.sku ? String(body.sku).trim() : null;
    const quantity = Math.max(0, Number(body.quantity ?? 0));
    const unit = String(body.unit || "pcs").trim();
    const minThreshold = Math.max(0, Number(body.minThreshold ?? 5));
    const unitCost = Math.max(0, Number(body.unitCost ?? 0));
    const location = body.location ? String(body.location).trim() : null;
    const supplier = body.supplier ? String(body.supplier).trim() : null;
    const notes = body.notes ? String(body.notes).trim() : null;

    if (!name || !categoryId) {
      return NextResponse.json(
        { error: "Item name and stock label are required." },
        { status: 400 }
      );
    }

    if (
      !ctx.isFullAccess &&
      !canWriteAllOnModule(ctx.moduleAccess, "stock", "inventory", ctx.role)
    ) {
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "STOCK",
        actionType: "CREATE_STOCK",
        title: `Add stock item "${name}" (${quantity} ${unit})`,
        proposedData: {
          name,
          sku,
          categoryId,
          quantity,
          unit,
          minThreshold,
          unitCost,
          location,
          supplier,
          notes,
        },
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message:
            "Stock item submitted for Admin/Manager approval. It will appear once approved.",
        },
        { status: 202 }
      );
    }

    const item = await prisma.stockItem.create({
      data: {
        name,
        sku,
        categoryId,
        quantity,
        unit,
        minThreshold,
        unitCost,
        location,
        supplier,
        notes,
        createdByEmail: ctx.userEmail,
      },
      include: { category: true },
    });

    if (quantity > 0) {
      await prisma.stockTransaction.create({
        data: {
          itemId: item.id,
          type: "IN",
          quantity,
          previousQty: 0,
          newQty: quantity,
          reason: "Initial stock entry",
          performedBy: ctx.userName || "Admin",
          performedByEmail: ctx.userEmail,
        },
      });
    }

    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    console.error("Create stock item error:", err);
    return NextResponse.json(
      { error: "Failed to create stock item." },
      { status: 500 }
    );
  }
}
