import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext } from "@/lib/server-access";
import { canWriteOnRoute, resolveCurrentRouteAccess } from "@/lib/rbac";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const vendorAccess = resolveCurrentRouteAccess(
    "/stock",
    "vendors",
    ctx.moduleAccess,
    ctx.role
  ).access;
  if (!ctx.isFullAccess && !canWriteOnRoute(vendorAccess)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const body = await req.json();

    const existing = await prisma.stockVendor.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Vendor not found." }, { status: 404 });
    }

    const vendor = await prisma.stockVendor.update({
      where: { id },
      data: {
        ...(body.companyName !== undefined
          ? { companyName: String(body.companyName).trim() }
          : {}),
        ...(body.vendorName !== undefined
          ? { vendorName: String(body.vendorName).trim() }
          : {}),
        ...(body.phone !== undefined
          ? { phone: body.phone ? String(body.phone).trim() : null }
          : {}),
        ...(body.email !== undefined
          ? { email: body.email ? String(body.email).trim() : null }
          : {}),
        ...(body.gstin !== undefined
          ? { gstin: body.gstin ? String(body.gstin).trim() : null }
          : {}),
        ...(body.category !== undefined
          ? { category: body.category ? String(body.category).trim() : null }
          : {}),
        ...(body.address !== undefined
          ? { address: body.address ? String(body.address).trim() : null }
          : {}),
        ...(body.visitingCardUrl !== undefined
          ? {
              visitingCardUrl: body.visitingCardUrl
                ? String(body.visitingCardUrl)
                : null,
            }
          : {}),
        ...(body.notes !== undefined
          ? { notes: body.notes ? String(body.notes).trim() : null }
          : {}),
        ...(body.isActive !== undefined
          ? { isActive: Boolean(body.isActive) }
          : {}),
      },
      include: {
        bills: {
          orderBy: [{ billDate: "desc" }, { createdAt: "desc" }],
        },
      },
    });

    return NextResponse.json({ vendor });
  } catch (err) {
    console.error("PATCH /api/stock/vendors/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to update vendor." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const vendorAccess = resolveCurrentRouteAccess(
    "/stock",
    "vendors",
    ctx.moduleAccess,
    ctx.role
  ).access;
  if (!ctx.isFullAccess && !canWriteOnRoute(vendorAccess)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    await prisma.stockVendor.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/stock/vendors/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to delete vendor." },
      { status: 500 }
    );
  }
}
