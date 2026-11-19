import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext } from "@/lib/server-access";
import { canWriteOnRoute, resolveCurrentRouteAccess } from "@/lib/rbac";

export async function GET() {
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

  const vendors = await prisma.stockVendor.findMany({
    orderBy: [{ createdAt: "desc" }, { companyName: "asc" }],
    include: {
      bills: {
        orderBy: [{ billDate: "desc" }, { createdAt: "desc" }],
      },
    },
  });

  return NextResponse.json({ vendors });
}

export async function POST(req: NextRequest) {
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
    return NextResponse.json(
      { error: "You do not have write permission to manage stock vendors." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();

    // Bulk CSV Import
    if (Array.isArray(body.items)) {
      let createdCount = 0;
      for (const row of body.items) {
        const companyName = String(
          row.companyName || row["Company Name"] || ""
        ).trim();
        const vendorName = String(
          row.vendorName || row["Vendor Name"] || companyName
        ).trim();
        if (!companyName) continue;

        await prisma.stockVendor.create({
          data: {
            companyName,
            vendorName: vendorName || companyName,
            phone:
              String(row.phone || row.Phone || "").trim() || null,
            email:
              String(row.email || row.Email || "").trim() || null,
            gstin:
              String(row.gstin || row.GSTIN || "").trim() || null,
            category:
              String(
                row.category || row["Supply Category"] || ""
              ).trim() || null,
            address:
              String(row.address || row.Address || "").trim() || null,
            notes:
              String(row.notes || row.Notes || "").trim() || null,
            isActive: true,
          },
        });
        createdCount++;
      }
      return NextResponse.json({ createdCount }, { status: 201 });
    }

    const companyName = String(body.companyName || "").trim();
    const vendorName = String(body.vendorName || "").trim();
    if (!companyName || !vendorName) {
      return NextResponse.json(
        { error: "Vendor company name and vendor contact name are required." },
        { status: 400 }
      );
    }

    const initialBills: Array<Record<string, unknown>> = Array.isArray(
      body.bills
    )
      ? body.bills
      : [];

    const vendor = await prisma.stockVendor.create({
      data: {
        companyName,
        vendorName,
        phone: body.phone ? String(body.phone).trim() : null,
        email: body.email ? String(body.email).trim() : null,
        gstin: body.gstin ? String(body.gstin).trim() : null,
        category: body.category ? String(body.category).trim() : null,
        address: body.address ? String(body.address).trim() : null,
        visitingCardUrl: body.visitingCardUrl
          ? String(body.visitingCardUrl)
          : null,
        notes: body.notes ? String(body.notes).trim() : null,
        isActive: body.isActive !== false,
        ...(initialBills.length > 0
          ? {
              bills: {
                create: initialBills
                  .filter((b) => b.fileDataUrl && b.fileName)
                  .map((b, idx) => ({
                    billNumber:
                      String(b.billNumber || "").trim() ||
                      `BILL-${Date.now()}-${idx + 1}`,
                    billDate:
                      String(b.billDate || "").trim() ||
                      new Date().toISOString().slice(0, 10),
                    dueDate: b.dueDate ? String(b.dueDate).trim() : null,
                    amount: Math.max(0, Number(b.amount || 0)),
                    taxAmount: Math.max(0, Number(b.taxAmount || 0)),
                    status: String(b.status || "PAID").toUpperCase(),
                    fileName: String(b.fileName),
                    mimeType: String(b.mimeType || "application/pdf"),
                    fileSize: Math.max(0, Number(b.fileSize || 0)),
                    fileDataUrl: String(b.fileDataUrl),
                    notes: b.notes ? String(b.notes).trim() : null,
                    uploadedBy: ctx.userName,
                  })),
              },
            }
          : {}),
      },
      include: {
        bills: {
          orderBy: [{ billDate: "desc" }, { createdAt: "desc" }],
        },
      },
    });

    return NextResponse.json({ vendor }, { status: 201 });
  } catch (err) {
    console.error("POST /api/stock/vendors error:", err);
    return NextResponse.json(
      { error: "Failed to save vendor." },
      { status: 500 }
    );
  }
}
