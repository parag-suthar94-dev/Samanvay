import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext } from "@/lib/server-access";
import {
  canWriteOnRoute,
  isSystemAdminRole,
  resolveCurrentRouteAccess,
} from "@/lib/rbac";
import { getActiveOrganizationContext } from "@/lib/organization-store";
import { resolveDefaultInvoiceTemplate } from "@/lib/invoice-studio";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const invAccess = resolveCurrentRouteAccess(
    "/invoices",
    "generator",
    ctx.moduleAccess,
    ctx.role
  ).access;
  const tplAccess = resolveCurrentRouteAccess(
    "/invoices",
    "templates",
    ctx.moduleAccess,
    ctx.role
  ).access;
  const raiseAccess = resolveCurrentRouteAccess(
    "/invoices",
    "raise-invoice",
    ctx.moduleAccess,
    ctx.role
  ).access;

  if (
    !ctx.isFullAccess &&
    invAccess === "NONE" &&
    tplAccess === "NONE" &&
    raiseAccess === "NONE"
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const explicitOrgId = req.nextUrl.searchParams.get("organizationId") || undefined;
  const [orgCtx, templates] = await Promise.all([
    getActiveOrganizationContext({ explicitOrgId, userId: ctx.userId }),
    prisma.invoiceTemplate.findMany({
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
    }),
  ]);

  const resolvedDefault = resolveDefaultInvoiceTemplate(
    templates,
    orgCtx.activeOrganizationId
  );

  return NextResponse.json({
    templates,
    activeOrganizationId: orgCtx.activeOrganizationId,
    defaultTemplateId: resolvedDefault?.id || null,
    organizations: orgCtx.organizations,
  });
}

export async function POST(req: NextRequest) {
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
    return NextResponse.json(
      { error: "You do not have write permission for Invoice Templates." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const name = String(body.name || "").trim();
    const companyName = String(body.companyName || "").trim();
    if (!name || !companyName) {
      return NextResponse.json(
        { error: "Template Name and Brand Company Name are required." },
        { status: 400 }
      );
    }

    const organizationId = body.organizationId
      ? String(body.organizationId).trim() || null
      : null;
    if (organizationId && !isSystemAdminRole(ctx.role)) {
      const callerOrgCtx = await getActiveOrganizationContext({
        userId: ctx.userId,
      });
      if (!callerOrgCtx.organizations.some((o) => o.id === organizationId)) {
        return NextResponse.json(
          { error: "You can only create invoice templates for organizations assigned to you." },
          { status: 403 }
        );
      }
    }
    const existingScopeDefaults = await prisma.invoiceTemplate.count({
      where: { organizationId, isDefault: true },
    });
    const isDefault =
      body.isDefault === true ||
      (organizationId !== null &&
        existingScopeDefaults === 0 &&
        body.isDefault !== false);

    if (isDefault) {
      await prisma.invoiceTemplate.updateMany({
        where: { organizationId },
        data: { isDefault: false },
      });
    }

    const template = await prisma.invoiceTemplate.create({
      data: {
        name,
        description: body.description ? String(body.description).trim() : null,
        isDefault,
        organizationId,
        companyName,
        companyTagline: body.companyTagline
          ? String(body.companyTagline).trim()
          : null,
        companyLogo: body.companyLogo ? String(body.companyLogo) : null,
        companyAddress: body.companyAddress
          ? String(body.companyAddress).trim()
          : null,
        companyEmail: body.companyEmail
          ? String(body.companyEmail).trim()
          : null,
        companyPhone: body.companyPhone
          ? String(body.companyPhone).trim()
          : null,
        companyWebsite: body.companyWebsite
          ? String(body.companyWebsite).trim()
          : null,
        gstin: body.gstin ? String(body.gstin).trim().toUpperCase() : null,
        cin: body.cin ? String(body.cin).trim().toUpperCase() : null,
        pan: body.pan ? String(body.pan).trim().toUpperCase() : null,
        bankName: body.bankName ? String(body.bankName).trim() : null,
        bankAccountNo: body.bankAccountNo
          ? String(body.bankAccountNo).trim()
          : null,
        bankIfsc: body.bankIfsc
          ? String(body.bankIfsc).trim().toUpperCase()
          : null,
        bankBranch: body.bankBranch ? String(body.bankBranch).trim() : null,
        upiId: body.upiId ? String(body.upiId).trim() : null,
        signatoryName: body.signatoryName
          ? String(body.signatoryName).trim()
          : null,
        signatoryDesignation: body.signatoryDesignation
          ? String(body.signatoryDesignation).trim()
          : null,
        signatureUrl: body.signatureUrl ? String(body.signatureUrl) : null,
        stampUrl: body.stampUrl ? String(body.stampUrl) : null,
        invoicePrefix: body.invoicePrefix
          ? String(body.invoicePrefix).trim()
          : "INV/",
        defaultCurrency: body.defaultCurrency
          ? String(body.defaultCurrency).trim().toUpperCase()
          : "INR",
        defaultTerms: body.defaultTerms
          ? String(body.defaultTerms).trim()
          : null,
        defaultNotes: body.defaultNotes
          ? String(body.defaultNotes).trim()
          : null,
        styleConfigJson:
          typeof body.styleConfigJson === "string"
            ? body.styleConfigJson
            : JSON.stringify(body.styleConfig || {}),
      },
    });

    return NextResponse.json({ template }, { status: 201 });
  } catch (err) {
    console.error("POST /api/invoices/templates error:", err);
    return NextResponse.json(
      { error: "Failed to save invoice template." },
      { status: 500 }
    );
  }
}
