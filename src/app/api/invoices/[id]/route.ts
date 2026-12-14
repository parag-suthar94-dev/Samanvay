import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext } from "@/lib/server-access";
import {
  canRequestOnRoute,
  canWriteAllOnRoute,
  canWriteOnRoute,
  isAllDataAccess,
  resolveCurrentRouteAccess,
} from "@/lib/rbac";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const invoice = await prisma.workspaceInvoice.findUnique({
    where: { id },
    include: {
      client: { select: { logoUrl: true } },
    },
  });
  if (!invoice) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }

  const subTab = invoice.kind === "RAISED" ? "raise-invoice" : "generator";
  const viewAccess = resolveCurrentRouteAccess(
    "/invoices",
    subTab,
    ctx.moduleAccess,
    ctx.role
  ).access;

  if (
    !ctx.isFullAccess &&
    invoice.kind === "RAISED" &&
    !isAllDataAccess(viewAccess) &&
    invoice.createdByUserId !== ctx.userId &&
    invoice.createdByEmail !== ctx.userEmail
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json({
    invoice: {
      ...invoice,
      recipientLogo: invoice.client?.logoUrl || null,
    },
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const existing = await prisma.workspaceInvoice.findUnique({
      where: { id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }

    const subTab =
      existing.kind === "RAISED" ? "raise-invoice" : "generator";
    const access = resolveCurrentRouteAccess(
      "/invoices",
      subTab,
      ctx.moduleAccess,
      ctx.role
    ).access;

    const isOwner =
      existing.createdByUserId === ctx.userId ||
      existing.createdByEmail === ctx.userEmail;
    const canManageRaisedAll =
      ctx.isFullAccess || canWriteAllOnRoute(access);
    const canModify =
      ctx.isFullAccess ||
      (existing.kind === "RAISED"
        ? canManageRaisedAll || (canRequestOnRoute(access) && isOwner)
        : canWriteOnRoute(access));

    if (!canModify) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();

    // Admin, Manager, or WRITE_ALL on raise-invoice can APPROVE / REJECT / mark PAID on RAISED invoices
    if (
      body.status !== undefined &&
      existing.kind === "RAISED" &&
      !canManageRaisedAll
    ) {
      const targetSt = String(body.status).toUpperCase();
      if (["APPROVED", "PAID", "REJECTED"].includes(targetSt)) {
        return NextResponse.json(
          { error: "Only Admin or Manager can approve, reject, or mark raised invoices paid." },
          { status: 403 }
        );
      }
    }

    let prevLog: Array<Record<string, unknown>> = [];
    try {
      prevLog = JSON.parse(existing.activityLogJson || "[]");
    } catch {
      prevLog = [];
    }
    if (body.status && String(body.status).toUpperCase() !== existing.status) {
      prevLog.unshift({
        at: new Date().toISOString(),
        actor: ctx.userName,
        role: ctx.role,
        action: `STATUS_${String(body.status).toUpperCase()}`,
        note: `Updated status from ${existing.status} to ${String(
          body.status
        ).toUpperCase()}`,
      });
    }

    const updated = await prisma.workspaceInvoice.update({
      where: { id },
      data: {
        ...(body.docType !== undefined
          ? {
              docType:
                String(body.docType).toUpperCase() === "CRN" ? "CRN" : "INV",
            }
          : {}),
        ...(body.invoiceNumber !== undefined
          ? { invoiceNumber: String(body.invoiceNumber).trim() }
          : {}),
        ...(body.gstMetaJson !== undefined
          ? { gstMetaJson: String(body.gstMetaJson) }
          : body.gstMeta !== undefined
          ? { gstMetaJson: JSON.stringify(body.gstMeta || {}) }
          : {}),
        ...(body.status !== undefined
          ? { status: String(body.status).toUpperCase() }
          : {}),
        ...(body.issueDate !== undefined
          ? { issueDate: String(body.issueDate).trim() }
          : {}),
        ...(body.dueDate !== undefined
          ? { dueDate: body.dueDate ? String(body.dueDate).trim() : null }
          : {}),
        ...(body.currency !== undefined
          ? { currency: String(body.currency).trim().toUpperCase() }
          : {}),
        ...(body.clientId !== undefined
          ? { clientId: body.clientId ? String(body.clientId) : null }
          : {}),
        ...(body.templateId !== undefined
          ? { templateId: body.templateId ? String(body.templateId) : null }
          : {}),
        ...(body.billerName !== undefined
          ? { billerName: String(body.billerName).trim() }
          : {}),
        ...(body.billerCompany !== undefined
          ? {
              billerCompany: body.billerCompany
                ? String(body.billerCompany).trim()
                : null,
            }
          : {}),
        ...(body.billerEmail !== undefined
          ? {
              billerEmail: body.billerEmail
                ? String(body.billerEmail).trim()
                : null,
            }
          : {}),
        ...(body.billerPhone !== undefined
          ? {
              billerPhone: body.billerPhone
                ? String(body.billerPhone).trim()
                : null,
            }
          : {}),
        ...(body.billerAddress !== undefined
          ? {
              billerAddress: body.billerAddress
                ? String(body.billerAddress).trim()
                : null,
            }
          : {}),
        ...(body.billerGstin !== undefined
          ? {
              billerGstin: body.billerGstin
                ? String(body.billerGstin).trim().toUpperCase()
                : null,
            }
          : {}),
        ...(body.billerCin !== undefined
          ? {
              billerCin: body.billerCin
                ? String(body.billerCin).trim().toUpperCase()
                : null,
            }
          : {}),
        ...(body.billerPan !== undefined
          ? {
              billerPan: body.billerPan
                ? String(body.billerPan).trim().toUpperCase()
                : null,
            }
          : {}),
        ...(body.billerLogo !== undefined
          ? { billerLogo: body.billerLogo ? String(body.billerLogo) : null }
          : {}),
        ...(body.recipientName !== undefined
          ? { recipientName: String(body.recipientName).trim() }
          : {}),
        ...(body.recipientCompany !== undefined
          ? {
              recipientCompany: body.recipientCompany
                ? String(body.recipientCompany).trim()
                : null,
            }
          : {}),
        ...(body.recipientEmail !== undefined
          ? {
              recipientEmail: body.recipientEmail
                ? String(body.recipientEmail).trim()
                : null,
            }
          : {}),
        ...(body.recipientPhone !== undefined
          ? {
              recipientPhone: body.recipientPhone
                ? String(body.recipientPhone).trim()
                : null,
            }
          : {}),
        ...(body.recipientAddress !== undefined
          ? {
              recipientAddress: body.recipientAddress
                ? String(body.recipientAddress).trim()
                : null,
            }
          : {}),
        ...(body.recipientGstin !== undefined
          ? {
              recipientGstin: body.recipientGstin
                ? String(body.recipientGstin).trim().toUpperCase()
                : null,
            }
          : {}),
        ...(body.recipientCin !== undefined
          ? {
              recipientCin: body.recipientCin
                ? String(body.recipientCin).trim().toUpperCase()
                : null,
            }
          : {}),
        ...(body.placeOfSupply !== undefined
          ? {
              placeOfSupply: body.placeOfSupply
                ? String(body.placeOfSupply).trim()
                : null,
            }
          : {}),
        ...(body.poNumber !== undefined
          ? { poNumber: body.poNumber ? String(body.poNumber).trim() : null }
          : {}),
        ...(body.subject !== undefined
          ? { subject: body.subject ? String(body.subject).trim() : null }
          : {}),
        ...(body.lineItemsJson !== undefined
          ? { lineItemsJson: String(body.lineItemsJson) }
          : {}),
        ...(body.subtotal !== undefined
          ? { subtotal: Math.max(0, Number(body.subtotal)) }
          : {}),
        ...(body.discountTotal !== undefined
          ? { discountTotal: Math.max(0, Number(body.discountTotal)) }
          : {}),
        ...(body.taxMode !== undefined
          ? { taxMode: String(body.taxMode).toUpperCase() }
          : {}),
        ...(body.taxTotal !== undefined
          ? { taxTotal: Math.max(0, Number(body.taxTotal)) }
          : {}),
        ...(body.shippingAmount !== undefined
          ? { shippingAmount: Math.max(0, Number(body.shippingAmount)) }
          : {}),
        ...(body.tdsPercent !== undefined
          ? { tdsPercent: Math.max(0, Number(body.tdsPercent)) }
          : {}),
        ...(body.tdsAmount !== undefined
          ? { tdsAmount: Math.max(0, Number(body.tdsAmount)) }
          : {}),
        ...(body.grandTotal !== undefined
          ? { grandTotal: Math.max(0, Number(body.grandTotal)) }
          : {}),
        ...(body.amountPaid !== undefined
          ? { amountPaid: Math.max(0, Number(body.amountPaid)) }
          : {}),
        ...(body.bankDetailsJson !== undefined
          ? { bankDetailsJson: String(body.bankDetailsJson) }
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
        ...(body.terms !== undefined
          ? { terms: body.terms ? String(body.terms).trim() : null }
          : {}),
        ...(body.notes !== undefined
          ? { notes: body.notes ? String(body.notes).trim() : null }
          : {}),
        ...(body.styleConfigJson !== undefined
          ? { styleConfigJson: String(body.styleConfigJson) }
          : {}),
        ...(body.uploadedFileName !== undefined
          ? {
              uploadedFileName: body.uploadedFileName
                ? String(body.uploadedFileName).trim()
                : null,
            }
          : {}),
        ...(body.uploadedMimeType !== undefined
          ? {
              uploadedMimeType: body.uploadedMimeType
                ? String(body.uploadedMimeType).trim()
                : null,
            }
          : {}),
        ...(body.uploadedFileDataUrl !== undefined
          ? {
              uploadedFileDataUrl: body.uploadedFileDataUrl
                ? String(body.uploadedFileDataUrl)
                : null,
            }
          : {}),
        activityLogJson: JSON.stringify(prevLog.slice(0, 30)),
      },
      include: {
        client: { select: { logoUrl: true } },
      },
    });

    return NextResponse.json({
      invoice: {
        ...updated,
        recipientLogo: updated.client?.logoUrl || null,
      },
    });
  } catch (err) {
    console.error("PATCH /api/invoices/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to update invoice." },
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

  try {
    const { id } = await context.params;
    const existing = await prisma.workspaceInvoice.findUnique({
      where: { id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const subTab =
      existing.kind === "RAISED" ? "raise-invoice" : "generator";
    const access = resolveCurrentRouteAccess(
      "/invoices",
      subTab,
      ctx.moduleAccess,
      ctx.role
    ).access;
    const isOwner =
      existing.createdByUserId === ctx.userId ||
      existing.createdByEmail === ctx.userEmail;
    const canDelete =
      ctx.isFullAccess ||
      canWriteAllOnRoute(access) ||
      (existing.kind === "RAISED"
        ? canRequestOnRoute(access) &&
          isOwner &&
          existing.status === "SUBMITTED"
        : canWriteOnRoute(access));
    if (!canDelete) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await prisma.workspaceInvoice.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/invoices/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to delete invoice." },
      { status: 500 }
    );
  }
}
