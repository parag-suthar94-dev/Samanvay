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

  const tplAccess = resolveCurrentRouteAccess(
    "/invoices",
    "templates",
    ctx.moduleAccess,
    ctx.role
  ).access;
  if (!ctx.isFullAccess && !canWriteOnRoute(tplAccess)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const body = await req.json();

    const existing = await prisma.invoiceTemplate.findUnique({
      where: { id },
      select: { id: true, organizationId: true, isDefault: true },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Invoice template not found." },
        { status: 404 }
      );
    }

    const nextOrganizationId =
      body.organizationId !== undefined
        ? body.organizationId
          ? String(body.organizationId).trim() || null
          : null
        : existing.organizationId;
    const nextIsDefault =
      body.isDefault !== undefined
        ? Boolean(body.isDefault)
        : existing.isDefault;

    if (nextIsDefault) {
      await prisma.invoiceTemplate.updateMany({
        where: { id: { not: id }, organizationId: nextOrganizationId },
        data: { isDefault: false },
      });
    }

    const template = await prisma.invoiceTemplate.update({
      where: { id },
      data: {
        ...(body.name !== undefined
          ? { name: String(body.name).trim() }
          : {}),
        ...(body.description !== undefined
          ? {
              description: body.description
                ? String(body.description).trim()
                : null,
            }
          : {}),
        ...(body.organizationId !== undefined
          ? { organizationId: nextOrganizationId }
          : {}),
        ...(body.isDefault !== undefined
          ? { isDefault: nextIsDefault }
          : {}),
        ...(body.companyName !== undefined
          ? { companyName: String(body.companyName).trim() }
          : {}),
        ...(body.companyTagline !== undefined
          ? {
              companyTagline: body.companyTagline
                ? String(body.companyTagline).trim()
                : null,
            }
          : {}),
        ...(body.companyLogo !== undefined
          ? { companyLogo: body.companyLogo ? String(body.companyLogo) : null }
          : {}),
        ...(body.companyAddress !== undefined
          ? {
              companyAddress: body.companyAddress
                ? String(body.companyAddress).trim()
                : null,
            }
          : {}),
        ...(body.companyEmail !== undefined
          ? {
              companyEmail: body.companyEmail
                ? String(body.companyEmail).trim()
                : null,
            }
          : {}),
        ...(body.companyPhone !== undefined
          ? {
              companyPhone: body.companyPhone
                ? String(body.companyPhone).trim()
                : null,
            }
          : {}),
        ...(body.companyWebsite !== undefined
          ? {
              companyWebsite: body.companyWebsite
                ? String(body.companyWebsite).trim()
                : null,
            }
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
        ...(body.bankName !== undefined
          ? { bankName: body.bankName ? String(body.bankName).trim() : null }
          : {}),
        ...(body.bankAccountNo !== undefined
          ? {
              bankAccountNo: body.bankAccountNo
                ? String(body.bankAccountNo).trim()
                : null,
            }
          : {}),
        ...(body.bankIfsc !== undefined
          ? {
              bankIfsc: body.bankIfsc
                ? String(body.bankIfsc).trim().toUpperCase()
                : null,
            }
          : {}),
        ...(body.bankBranch !== undefined
          ? {
              bankBranch: body.bankBranch
                ? String(body.bankBranch).trim()
                : null,
            }
          : {}),
        ...(body.upiId !== undefined
          ? { upiId: body.upiId ? String(body.upiId).trim() : null }
          : {}),
        ...(body.signatoryName !== undefined
          ? {
              signatoryName: body.signatoryName
                ? String(body.signatoryName).trim()
                : null,
            }
          : {}),
        ...(body.signatoryDesignation !== undefined
          ? {
              signatoryDesignation: body.signatoryDesignation
                ? String(body.signatoryDesignation).trim()
                : null,
            }
          : {}),
        ...(body.signatureUrl !== undefined
          ? {
              signatureUrl: body.signatureUrl ? String(body.signatureUrl) : null,
            }
          : {}),
        ...(body.stampUrl !== undefined
          ? { stampUrl: body.stampUrl ? String(body.stampUrl) : null }
          : {}),
        ...(body.invoicePrefix !== undefined
          ? {
              invoicePrefix: String(body.invoicePrefix || "INV/").trim(),
            }
          : {}),
        ...(body.defaultCurrency !== undefined
          ? {
              defaultCurrency: String(body.defaultCurrency || "INR")
                .trim()
                .toUpperCase(),
            }
          : {}),
        ...(body.defaultTerms !== undefined
          ? {
              defaultTerms: body.defaultTerms
                ? String(body.defaultTerms).trim()
                : null,
            }
          : {}),
        ...(body.defaultNotes !== undefined
          ? {
              defaultNotes: body.defaultNotes
                ? String(body.defaultNotes).trim()
                : null,
            }
          : {}),
        ...(body.styleConfigJson !== undefined
          ? { styleConfigJson: String(body.styleConfigJson) }
          : body.styleConfig !== undefined
          ? { styleConfigJson: JSON.stringify(body.styleConfig) }
          : {}),
      },
    });

    return NextResponse.json({ template });
  } catch (err) {
    console.error("PATCH /api/invoices/templates/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to update template." },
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

  const tplAccess = resolveCurrentRouteAccess(
    "/invoices",
    "templates",
    ctx.moduleAccess,
    ctx.role
  ).access;
  if (!ctx.isFullAccess && !canWriteOnRoute(tplAccess)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    await prisma.invoiceTemplate.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/invoices/templates/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to delete template." },
      { status: 500 }
    );
  }
}
