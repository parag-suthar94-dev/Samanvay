import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { slugify } from "@/lib/utils";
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
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  const canSeeAll =
    !ctx ||
    canSeeAllOnModule(ctx.moduleAccess, "stock", "inventory", ctx.role);
  const ownFilter =
    ctx && !canSeeAll ? { createdByEmail: ctx.userEmail } : {};
  const categories = await prisma.stockCategory.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: {
      _count: {
        select: {
          items: ctx && !canSeeAll ? { where: ownFilter } : true,
        },
      },
    },
  });
  return NextResponse.json({ categories });
}

export async function POST(req: NextRequest) {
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
            "Read-Only and Request-Only roles cannot create stock labels.",
        },
        { status: 403 }
      );
    }
    const body = await req.json();
    const rawName = String(body.name || "").trim();
    const color = String(body.color || "indigo").trim();

    if (!rawName) {
      return NextResponse.json(
        { error: "Stock label name is required." },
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
        actionType: "CREATE_STOCK_CATEGORY",
        title: `Create new stock label "${rawName}"`,
        proposedData: { name: rawName, color },
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message: "Stock label submitted for Admin/Manager approval.",
        },
        { status: 202 }
      );
    }

    const slug = slugify(rawName);
    if (!slug) {
      return NextResponse.json(
        { error: "Invalid stock label name." },
        { status: 400 }
      );
    }

    const existing = await prisma.stockCategory.findFirst({
      where: {
        OR: [{ slug }, { name: rawName }],
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: "A stock label with this name already exists." },
        { status: 409 }
      );
    }

    const category = await prisma.stockCategory.create({
      data: {
        name: rawName,
        slug,
        color,
        isSystem: false,
        sortOrder: 50,
      },
      include: {
        _count: { select: { items: true } },
      },
    });

    return NextResponse.json({ category }, { status: 201 });
  } catch (err) {
    console.error("Create category error:", err);
    return NextResponse.json(
      { error: "Failed to create stock label." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const ctx = await getAccessContext();
  const stockAccess = ctx
    ? resolveCurrentRouteAccess(
        "/stock",
        "inventory",
        ctx.moduleAccess,
        ctx.role
      ).access
    : "NONE";
  if (
    !ctx ||
    (!ctx.isFullAccess &&
      !canWriteAllOnModule(ctx.moduleAccess, "stock", "inventory", ctx.role)) ||
    (!ctx.isFullAccess && !canWriteOnRoute(stockAccess))
  ) {
    return NextResponse.json(
      {
        error:
          "Only Admin, Manager, or roles with Full Stock Write access can delete stock labels.",
      },
      { status: 403 }
    );
  }
  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Category ID required." }, { status: 400 });
  }

  const category = await prisma.stockCategory.findUnique({
    where: { id },
    include: { _count: { select: { items: true } } },
  });

  if (!category) {
    return NextResponse.json({ error: "Label not found." }, { status: 404 });
  }

  if (category.isSystem) {
    return NextResponse.json(
      { error: "Built-in stock labels cannot be deleted." },
      { status: 400 }
    );
  }

  if (category._count.items > 0) {
    return NextResponse.json(
      {
        error: `Cannot delete "${category.name}" while it still contains ${category._count.items} item(s). Move or delete those items first.`,
      },
      { status: 400 }
    );
  }

  await prisma.stockCategory.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
