import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext } from "@/lib/server-access";
import { canWriteOnRoute, resolveCurrentRouteAccess } from "@/lib/rbac";

export async function GET(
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
  if (!ctx.isFullAccess && vendorAccess === "NONE") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const bills = await prisma.vendorBill.findMany({
    where: { vendorId: id },
    orderBy: [{ billDate: "desc" }, { createdAt: "desc" }],
  });

  return NextResponse.json({ bills });
}

export async function POST(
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
    const { id: vendorId } = await context.params;
    const vendor = await prisma.stockVendor.findUnique({
      where: { id: vendorId },
    });
    if (!vendor) {
      return NextResponse.json({ error: "Vendor not found." }, { status: 404 });
    }

    const body = await req.json();
    const rawList: Array<Record<string, unknown>> = Array.isArray(body.bills)
      ? body.bills
      : [body];

    const created = [];
    for (let i = 0; i < rawList.length; i++) {
      const b = rawList[i];
      const fileDataUrl = String(b.fileDataUrl || "");
      const fileName = String(b.fileName || "").trim();
      if (!fileDataUrl || !fileName) continue;

      const bill = await prisma.vendorBill.create({
        data: {
          vendorId,
          billNumber:
            String(b.billNumber || "").trim() ||
            `BILL-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}${
              rawList.length > 1 ? `-${i + 1}` : ""
            }`,
          billDate:
            String(b.billDate || "").trim() ||
            new Date().toISOString().slice(0, 10),
          dueDate: b.dueDate ? String(b.dueDate).trim() : null,
          amount: Math.max(0, Number(b.amount || 0)),
          taxAmount: Math.max(0, Number(b.taxAmount || 0)),
          status: String(b.status || "PAID").toUpperCase(),
          fileName,
          mimeType: String(b.mimeType || "application/pdf"),
          fileSize: Math.max(0, Number(b.fileSize || 0)),
          fileDataUrl,
          notes: b.notes ? String(b.notes).trim() : null,
          uploadedBy: ctx.userName,
        },
      });
      created.push(bill);
    }

    if (created.length === 0) {
      return NextResponse.json(
        { error: "At least one valid PDF or image bill file is required." },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { bills: created, bill: created[0] },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/stock/vendors/[id]/bills error:", err);
    return NextResponse.json(
      { error: "Failed to upload vendor bill." },
      { status: 500 }
    );
  }
}

export async function DELETE(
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
    const { id: vendorId } = await context.params;
    const billId = req.nextUrl.searchParams.get("billId");
    if (!billId) {
      return NextResponse.json(
        { error: "billId query parameter is required." },
        { status: 400 }
      );
    }
    await prisma.vendorBill.deleteMany({
      where: { id: billId, vendorId },
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/stock/vendors/[id]/bills error:", err);
    return NextResponse.json(
      { error: "Failed to delete vendor bill." },
      { status: 500 }
    );
  }
}
