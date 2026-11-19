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

  const access = resolveCurrentRouteAccess(
    "/invoices",
    "clients",
    ctx.moduleAccess,
    ctx.role
  ).access;
  if (!ctx.isFullAccess && !canWriteOnRoute(access)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const body = await req.json();

    const client = await prisma.invoiceClient.update({
      where: { id },
      data: {
        ...(body.clientName !== undefined
          ? { clientName: String(body.clientName).trim() }
          : {}),
        ...(body.companyName !== undefined
          ? { companyName: String(body.companyName).trim() }
          : {}),
        ...(body.email !== undefined
          ? { email: body.email ? String(body.email).trim() : null }
          : {}),
        ...(body.phone !== undefined
          ? { phone: body.phone ? String(body.phone).trim() : null }
          : {}),
        ...(body.logoUrl !== undefined
          ? { logoUrl: body.logoUrl ? String(body.logoUrl) : null }
          : {}),
        ...(body.billingAddress !== undefined
          ? {
              billingAddress: body.billingAddress
                ? String(body.billingAddress).trim()
                : null,
            }
          : {}),
        ...(body.shippingAddress !== undefined
          ? {
              shippingAddress: body.shippingAddress
                ? String(body.shippingAddress).trim()
                : null,
            }
          : {}),
        ...(body.city !== undefined
          ? { city: body.city ? String(body.city).trim() : null }
          : {}),
        ...(body.state !== undefined
          ? { state: body.state ? String(body.state).trim() : null }
          : {}),
        ...(body.country !== undefined
          ? { country: body.country ? String(body.country).trim() : "India" }
          : {}),
        ...(body.pincode !== undefined
          ? { pincode: body.pincode ? String(body.pincode).trim() : null }
          : {}),
        ...(body.gstin !== undefined
          ? {
              gstin: body.gstin
                ? String(body.gstin).trim().toUpperCase()
                : null,
            }
          : {}),
        ...(body.cin !== undefined
          ? {
              cin: body.cin ? String(body.cin).trim().toUpperCase() : null,
            }
          : {}),
        ...(body.pan !== undefined
          ? {
              pan: body.pan ? String(body.pan).trim().toUpperCase() : null,
            }
          : {}),
        ...(body.website !== undefined
          ? { website: body.website ? String(body.website).trim() : null }
          : {}),
        ...(body.currency !== undefined
          ? { currency: String(body.currency || "INR").trim().toUpperCase() }
          : {}),
        ...(body.paymentTerms !== undefined
          ? {
              paymentTerms: body.paymentTerms
                ? String(body.paymentTerms).trim()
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
        _count: { select: { invoices: true } },
      },
    });

    return NextResponse.json({ client });
  } catch (err) {
    console.error("PATCH /api/invoices/clients/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to update client." },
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

  const access = resolveCurrentRouteAccess(
    "/invoices",
    "clients",
    ctx.moduleAccess,
    ctx.role
  ).access;
  if (!ctx.isFullAccess && !canWriteOnRoute(access)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    await prisma.invoiceClient.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/invoices/clients/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to delete client." },
      { status: 500 }
    );
  }
}
