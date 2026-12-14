import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext } from "@/lib/server-access";
import { getActiveOrganizationContext } from "@/lib/organization-store";
import {
  canRequestOnRoute,
  canWriteAllOnRoute,
  canWriteOnRoute,
  isAllDataAccess,
  resolveCurrentRouteAccess,
} from "@/lib/rbac";
import { suggestNextSequentialDocNumber } from "@/lib/invoice-studio";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const kindParam = (
    req.nextUrl.searchParams.get("kind") || "GENERATED"
  ).toUpperCase();
  const kind = kindParam === "RAISED" ? "RAISED" : "GENERATED";
  const subTab = kind === "RAISED" ? "raise-invoice" : "generator";
  const access = resolveCurrentRouteAccess(
    "/invoices",
    subTab,
    ctx.moduleAccess,
    ctx.role
  ).access;

  if (!ctx.isFullAccess && access === "NONE") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const whereClause: Record<string, unknown> = { kind };
  // Roles without ALL-data scope on Raise Invoice only see their own raised invoices;
  // Admin, Manager, and READ_ALL/WRITE_ALL roles see ALL raised invoices across the organization.
  if (kind === "RAISED" && !ctx.isFullAccess && !isAllDataAccess(access)) {
    whereClause.OR = [
      { createdByUserId: ctx.userId },
      { createdByEmail: ctx.userEmail },
    ];
  }

  const [invoices, orgCtx] = await Promise.all([
    prisma.workspaceInvoice.findMany({
      where: whereClause,
      orderBy: [{ createdAt: "desc" }],
      include: {
        client: {
          select: {
            id: true,
            clientName: true,
            companyName: true,
            logoUrl: true,
          },
        },
        template: {
          select: {
            id: true,
            name: true,
            companyName: true,
          },
        },
      },
    }),
    getActiveOrganizationContext({ userId: ctx.userId }),
  ]);

  const activeOrg = orgCtx.activeOrganization;
  const orgProfile = {
    id: activeOrg.id,
    brandName: activeOrg.brandName,
    companyName: activeOrg.companyName,
    companyTagline: activeOrg.companyTagline,
    companyLogo: activeOrg.companyLogo,
    companyAddress: activeOrg.companyAddress,
    companyEmail: activeOrg.companyEmail,
    companyPhone: activeOrg.companyPhone,
    companyWebsite: activeOrg.companyWebsite,
    cinNumber: activeOrg.companyTaxId || null,
    companyTaxId: activeOrg.companyTaxId || null,
    companyGstin: activeOrg.companyGstin || "",
    companyTan: activeOrg.companyTan || "",
    companyCin: activeOrg.companyCin || "",
    companyContacts: activeOrg.companyContacts || [],
  };

  return NextResponse.json({
    invoices: invoices.map((inv) => ({
      ...inv,
      recipientLogo: inv.client?.logoUrl || null,
    })),
    orgProfile,
    organizations: orgCtx.organizations.map((org) => ({
      id: org.id,
      isDefault: org.isDefault,
      brandName: org.brandName,
      companyName: org.companyName,
      companyTagline: org.companyTagline,
      companyLogo: org.companyLogo,
      companyAddress: org.companyAddress,
      companyEmail: org.companyEmail,
      companyPhone: org.companyPhone,
      companyWebsite: org.companyWebsite,
      cinNumber: org.companyTaxId || null,
      companyTaxId: org.companyTaxId || null,
      companyGstin: org.companyGstin || "",
      companyTan: org.companyTan || "",
      companyCin: org.companyCin || "",
      companyContacts: org.companyContacts || [],
    })),
  });
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const kind =
      String(body.kind || "GENERATED").toUpperCase() === "RAISED"
        ? "RAISED"
        : "GENERATED";
    const subTab = kind === "RAISED" ? "raise-invoice" : "generator";
    const access = resolveCurrentRouteAccess(
      "/invoices",
      subTab,
      ctx.moduleAccess,
      ctx.role
    ).access;

    const canCreate =
      kind === "RAISED"
        ? ctx.isFullAccess || canRequestOnRoute(access)
        : ctx.isFullAccess || canWriteOnRoute(access);

    if (!canCreate) {
      return NextResponse.json(
        { error: "You do not have permission to create this invoice." },
        { status: 403 }
      );
    }

    const billerName = String(body.billerName || "").trim();
    const recipientName = String(body.recipientName || "").trim();
    if (!billerName || !recipientName) {
      return NextResponse.json(
        { error: "Biller name and Recipient name are required." },
        { status: 400 }
      );
    }

    const docType =
      String(body.docType || "INV").toUpperCase() === "CRN" ? "CRN" : "INV";

    let invoiceNumber = String(body.invoiceNumber || "").trim();
    if (!invoiceNumber) {
      const yr = new Date().getFullYear();
      if (kind === "RAISED") {
        const count = await prisma.workspaceInvoice.count({ where: { kind } });
        const prefix =
          String(body.invoicePrefix || "").trim() || `RAISE/${yr}/`;
        invoiceNumber = `${prefix}${String(count + 1).padStart(4, "0")}`;
      } else if (docType === "CRN") {
        const existingDocs = await prisma.workspaceInvoice.findMany({
          where: { kind, docType: "CRN" },
          select: { invoiceNumber: true, docType: true },
        });
        invoiceNumber = suggestNextSequentialDocNumber(existingDocs, "CRN", yr);
      } else {
        const customPrefix = String(body.invoicePrefix || "").trim();
        if (customPrefix) {
          const count = await prisma.workspaceInvoice.count({
            where: { kind, docType: "INV" },
          });
          invoiceNumber = `${customPrefix}${String(count + 1).padStart(4, "0")}`;
        } else {
          const existingDocs = await prisma.workspaceInvoice.findMany({
            where: { kind, docType: "INV" },
            select: { invoiceNumber: true, docType: true },
          });
          invoiceNumber = suggestNextSequentialDocNumber(
            existingDocs,
            "INV",
            yr
          );
        }
      }
    }

    const initialLog = [
      {
        at: new Date().toISOString(),
        actor: ctx.userName,
        role: ctx.role,
        action: kind === "RAISED" ? "RAISED_INVOICE" : "GENERATED_INVOICE",
        note:
          body.sourceMode === "UPLOAD"
            ? `Uploaded ${body.uploadedFileName || "invoice file"}`
            : `Created invoice ${invoiceNumber}`,
      },
    ];

    const invoice = await prisma.workspaceInvoice.create({
      data: {
        kind,
        docType,
        invoiceNumber,
        gstMetaJson:
          typeof body.gstMetaJson === "string"
            ? body.gstMetaJson
            : JSON.stringify(body.gstMeta || {}),
        status: String(
          body.status || (kind === "RAISED" ? "SUBMITTED" : "SENT")
        ).toUpperCase(),
        issueDate:
          String(body.issueDate || "").trim() ||
          new Date().toISOString().slice(0, 10),
        dueDate: body.dueDate ? String(body.dueDate).trim() : null,
        currency: String(body.currency || "INR").trim().toUpperCase(),
        clientId: body.clientId ? String(body.clientId) : null,
        templateId: body.templateId ? String(body.templateId) : null,
        billerName,
        billerCompany: body.billerCompany
          ? String(body.billerCompany).trim()
          : null,
        billerEmail: body.billerEmail ? String(body.billerEmail).trim() : null,
        billerPhone: body.billerPhone ? String(body.billerPhone).trim() : null,
        billerAddress: body.billerAddress
          ? String(body.billerAddress).trim()
          : null,
        billerGstin: body.billerGstin
          ? String(body.billerGstin).trim().toUpperCase()
          : null,
        billerCin: body.billerCin
          ? String(body.billerCin).trim().toUpperCase()
          : null,
        billerPan: body.billerPan
          ? String(body.billerPan).trim().toUpperCase()
          : null,
        billerLogo: body.billerLogo ? String(body.billerLogo) : null,
        recipientName,
        recipientCompany: body.recipientCompany
          ? String(body.recipientCompany).trim()
          : null,
        recipientEmail: body.recipientEmail
          ? String(body.recipientEmail).trim()
          : null,
        recipientPhone: body.recipientPhone
          ? String(body.recipientPhone).trim()
          : null,
        recipientAddress: body.recipientAddress
          ? String(body.recipientAddress).trim()
          : null,
        recipientGstin: body.recipientGstin
          ? String(body.recipientGstin).trim().toUpperCase()
          : null,
        recipientCin: body.recipientCin
          ? String(body.recipientCin).trim().toUpperCase()
          : null,
        placeOfSupply: body.placeOfSupply
          ? String(body.placeOfSupply).trim()
          : null,
        poNumber: body.poNumber ? String(body.poNumber).trim() : null,
        subject: body.subject ? String(body.subject).trim() : null,
        lineItemsJson:
          typeof body.lineItemsJson === "string"
            ? body.lineItemsJson
            : JSON.stringify(body.lineItems || []),
        subtotal: Math.max(0, Number(body.subtotal || 0)),
        discountTotal: Math.max(0, Number(body.discountTotal || 0)),
        taxMode: String(body.taxMode || "CGST_SGST").toUpperCase(),
        taxTotal: Math.max(0, Number(body.taxTotal || 0)),
        shippingAmount: Math.max(0, Number(body.shippingAmount || 0)),
        tdsPercent: Math.max(0, Number(body.tdsPercent || 0)),
        tdsAmount: Math.max(0, Number(body.tdsAmount || 0)),
        grandTotal: Math.max(0, Number(body.grandTotal || 0)),
        amountPaid: Math.max(0, Number(body.amountPaid || 0)),
        bankDetailsJson:
          typeof body.bankDetailsJson === "string"
            ? body.bankDetailsJson
            : JSON.stringify(body.bankDetails || {}),
        signatoryName: body.signatoryName
          ? String(body.signatoryName).trim()
          : null,
        signatoryDesignation: body.signatoryDesignation
          ? String(body.signatoryDesignation).trim()
          : null,
        signatureUrl: body.signatureUrl ? String(body.signatureUrl) : null,
        stampUrl: body.stampUrl ? String(body.stampUrl) : null,
        terms: body.terms ? String(body.terms).trim() : null,
        notes: body.notes ? String(body.notes).trim() : null,
        styleConfigJson:
          typeof body.styleConfigJson === "string"
            ? body.styleConfigJson
            : JSON.stringify(body.styleConfig || {}),
        sourceMode:
          String(body.sourceMode || "BUILDER").toUpperCase() === "UPLOAD"
            ? "UPLOAD"
            : "BUILDER",
        uploadedFileName: body.uploadedFileName
          ? String(body.uploadedFileName).trim()
          : null,
        uploadedMimeType: body.uploadedMimeType
          ? String(body.uploadedMimeType).trim()
          : null,
        uploadedFileDataUrl: body.uploadedFileDataUrl
          ? String(body.uploadedFileDataUrl)
          : null,
        createdByUserId: ctx.userId,
        createdByName: ctx.userName,
        createdByEmail: ctx.userEmail,
        createdByRole: ctx.role,
        activityLogJson: JSON.stringify(initialLog),
      },
      include: {
        client: { select: { logoUrl: true } },
      },
    });

    return NextResponse.json(
      {
        invoice: {
          ...invoice,
          recipientLogo: invoice.client?.logoUrl || null,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/invoices error:", err);
    return NextResponse.json(
      { error: "Failed to save invoice." },
      { status: 500 }
    );
  }
}
