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

  const clientAccess = resolveCurrentRouteAccess(
    "/invoices",
    "clients",
    ctx.moduleAccess,
    ctx.role
  ).access;
  const genAccess = resolveCurrentRouteAccess(
    "/invoices",
    "generator",
    ctx.moduleAccess,
    ctx.role
  ).access;
  if (
    !ctx.isFullAccess &&
    clientAccess === "NONE" &&
    genAccess === "NONE"
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const clients = await prisma.invoiceClient.findMany({
    orderBy: [{ createdAt: "desc" }, { companyName: "asc" }],
    include: {
      _count: { select: { invoices: true } },
    },
  });

  return NextResponse.json({ clients });
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const clientAccess = resolveCurrentRouteAccess(
    "/invoices",
    "clients",
    ctx.moduleAccess,
    ctx.role
  ).access;
  if (!ctx.isFullAccess && !canWriteOnRoute(clientAccess)) {
    return NextResponse.json(
      { error: "You do not have write permission to manage invoice clients." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();

    // Bulk CSV import
    if (Array.isArray(body.items)) {
      let existingCount = await prisma.invoiceClient.count();
      let created = 0;
      let updated = 0;

      for (const row of body.items) {
        const companyName = String(
          row.companyName || row["Company Name"] || ""
        ).trim();
        const clientName = String(
          row.clientName || row["Client Name"] || companyName
        ).trim();
        if (!companyName && !clientName) continue;

        const rawCode = String(
          row.clientCode || row["Client Code"] || ""
        ).trim();
        const clientCode =
          rawCode || `CL-${String(++existingCount).padStart(3, "0")}`;

        const data = {
          clientCode,
          clientName: clientName || companyName,
          companyName: companyName || clientName,
          email: String(row.email || row.Email || "").trim() || null,
          phone:
            String(row.phone || row.Phone || row.Number || "").trim() || null,
          billingAddress:
            String(
              row.billingAddress ||
                row["Billing Address"] ||
                row.Address ||
                ""
            ).trim() || null,
          shippingAddress:
            String(
              row.shippingAddress || row["Shipping Address"] || ""
            ).trim() || null,
          city: String(row.city || row.City || "").trim() || null,
          state: String(row.state || row.State || "").trim() || null,
          country:
            String(row.country || row.Country || "India").trim() || "India",
          pincode: String(row.pincode || row.Pincode || "").trim() || null,
          gstin:
            String(row.gstin || row.GSTIN || row.GST || "").trim() || null,
          cin: String(row.cin || row.CIN || "").trim() || null,
          pan: String(row.pan || row.PAN || "").trim() || null,
          website: String(row.website || row.Website || "").trim() || null,
          currency:
            String(row.currency || row.Currency || "INR")
              .trim()
              .toUpperCase() || "INR",
          paymentTerms:
            String(
              row.paymentTerms || row["Payment Terms"] || "Net 15 Days"
            ).trim() || "Net 15 Days",
          notes: String(row.notes || row.Notes || "").trim() || null,
          isActive: true,
        };

        const existing = await prisma.invoiceClient.findUnique({
          where: { clientCode },
        });
        if (existing) {
          await prisma.invoiceClient.update({
            where: { id: existing.id },
            data,
          });
          updated++;
        } else {
          await prisma.invoiceClient.create({ data });
          created++;
        }
      }

      return NextResponse.json({ created, updated }, { status: 201 });
    }

    const companyName = String(body.companyName || "").trim();
    const clientName = String(body.clientName || "").trim();
    if (!companyName || !clientName) {
      return NextResponse.json(
        { error: "Client Name and Company Name are required." },
        { status: 400 }
      );
    }

    const totalClients = await prisma.invoiceClient.count();
    const clientCode =
      String(body.clientCode || "").trim() ||
      `CL-${String(totalClients + 1).padStart(3, "0")}-${String(
        Date.now()
      ).slice(-3)}`;

    const client = await prisma.invoiceClient.create({
      data: {
        clientCode,
        clientName,
        companyName,
        email: body.email ? String(body.email).trim() : null,
        phone: body.phone ? String(body.phone).trim() : null,
        logoUrl: body.logoUrl ? String(body.logoUrl) : null,
        billingAddress: body.billingAddress
          ? String(body.billingAddress).trim()
          : null,
        shippingAddress: body.shippingAddress
          ? String(body.shippingAddress).trim()
          : null,
        city: body.city ? String(body.city).trim() : null,
        state: body.state ? String(body.state).trim() : null,
        country: body.country ? String(body.country).trim() : "India",
        pincode: body.pincode ? String(body.pincode).trim() : null,
        gstin: body.gstin ? String(body.gstin).trim().toUpperCase() : null,
        cin: body.cin ? String(body.cin).trim().toUpperCase() : null,
        pan: body.pan ? String(body.pan).trim().toUpperCase() : null,
        website: body.website ? String(body.website).trim() : null,
        currency: body.currency
          ? String(body.currency).trim().toUpperCase()
          : "INR",
        paymentTerms: body.paymentTerms
          ? String(body.paymentTerms).trim()
          : "Net 15 Days",
        notes: body.notes ? String(body.notes).trim() : null,
        isActive: body.isActive !== false,
      },
      include: {
        _count: { select: { invoices: true } },
      },
    });

    return NextResponse.json({ client }, { status: 201 });
  } catch (err) {
    console.error("POST /api/invoices/clients error:", err);
    return NextResponse.json(
      { error: "Failed to save invoice client." },
      { status: 500 }
    );
  }
}
