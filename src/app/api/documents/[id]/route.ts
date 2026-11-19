import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getAccessContext,
  resolveScopedEmployeeIds,
  type ServerAccessContext,
} from "@/lib/server-access";
import {
  canSeeAllOnModule,
  canWriteAllOnModule,
  type DocumentCategoryKey,
} from "@/lib/rbac";
import { embedRecipientESignatureIntoDataUrl } from "@/lib/document-studio";
import { appendWorkflowHistory } from "@/lib/loan-engine";
import {
  parseESignMeta,
  stampESignatureIntoPdfDataUrl,
} from "@/lib/pdf-esign-stamper";

function parseAllowedRoles(raw?: string | null): string[] {
  return parseESignMeta(raw).roles;
}

function canRecipientESign(
  ctx: ServerAccessContext,
  doc: {
    employeeId: string;
    requiresESign: boolean;
    eSignStatus: string;
    eSignAllowedRoles: string | null;
    status: string;
  }
): boolean {
  if (!doc.requiresESign || doc.eSignStatus === "SIGNED") return false;
  if (doc.status !== "APPROVED") return false;
  if (!ctx.selfEmployeeId || doc.employeeId !== ctx.selfEmployeeId) return false;
  if (!ctx.isFullAccess && ctx.documentAccess.canESign === false) return false;
  const allowedRoles = parseAllowedRoles(doc.eSignAllowedRoles);
  if (allowedRoles.length > 0 && !allowedRoles.includes(ctx.role)) {
    return false;
  }
  return true;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const mode = req.nextUrl.searchParams.get("mode") || "view"; // view | download

  const doc = await prisma.employeeDocument.findUnique({
    where: { id },
  });
  if (!doc) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  const canSeeVaultAll =
    ctx.isFullAccess ||
    canSeeAllOnModule(ctx.moduleAccess, "documents", "vault", ctx.role) ||
    canSeeAllOnModule(ctx.moduleAccess, "documents", "my-docs", ctx.role) ||
    (doc.category === "TDS_CERTIFICATE" &&
      canSeeAllOnModule(
        ctx.moduleAccess,
        "documents",
        "tds-certificates",
        ctx.role
      ));

  if (!canSeeVaultAll) {
    if (doc.employeeId !== ctx.selfEmployeeId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const catPerm =
      ctx.documentAccess.categories[doc.category as DocumentCategoryKey];
    if (!ctx.documentAccess.canViewModule || !catPerm?.view) {
      return NextResponse.json(
        { error: "Your role is not permitted to view this document category." },
        { status: 403 }
      );
    }
    if (mode === "download" && (!catPerm.download || doc.allowDownload === false)) {
      return NextResponse.json(
        {
          error:
            "Download is disabled for this document or category under your role access policy.",
        },
        { status: 403 }
      );
    }
  } else if (!ctx.isFullAccess) {
    const scope = await resolveScopedEmployeeIds(ctx);
    if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(doc.employeeId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const catPerm =
      ctx.documentAccess.categories[doc.category as DocumentCategoryKey];
    const canWriteVault = canWriteAllOnModule(
      ctx.moduleAccess,
      "documents",
      "vault",
      ctx.role
    );
    if (
      mode === "download" &&
      !canWriteVault &&
      doc.allowDownload === false
    ) {
      return NextResponse.json(
        {
          error:
            "Download is disabled for this document under your role access policy.",
        },
        { status: 403 }
      );
    }
    void catPerm;
  }

  const catPerm =
    ctx.documentAccess.categories[doc.category as DocumentCategoryKey];
  const canDownload =
    ctx.isFullAccess ||
    canWriteAllOnModule(ctx.moduleAccess, "documents", "vault", ctx.role)
      ? true
      : canSeeVaultAll
      ? doc.allowDownload !== false
      : Boolean(catPerm?.download && doc.allowDownload !== false);

  return NextResponse.json({
    id: doc.id,
    title: doc.title,
    category: doc.category,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    canDownload,
    requiresESign: doc.requiresESign,
    eSignStatus: doc.eSignStatus,
    eSignLabel: doc.eSignLabel,
    eSignedAt: doc.eSignedAt,
    eSignedByName: doc.eSignedByName,
    eSignedByRole: doc.eSignedByRole,
    eSignatureDataUrl: doc.eSignatureDataUrl,
    canESign: canRecipientESign(ctx, doc),
    fileDataUrl: doc.fileDataUrl,
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const doc = await prisma.employeeDocument.findUnique({ where: { id } });
  if (!doc) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  if (!canRecipientESign(ctx, doc)) {
    return NextResponse.json(
      {
        error:
          "You do not have permission to e-sign this document, or it has already been signed.",
      },
      { status: 403 }
    );
  }

  const body = await req.json();
  const signatureDataUrl = String(body.signatureDataUrl || "").trim();
  const signerName =
    String(body.signerName || ctx.userName || "").trim() || ctx.userName;

  if (!signatureDataUrl.startsWith("data:image/")) {
    return NextResponse.json(
      { error: "A valid electronic signature image is required." },
      { status: 400 }
    );
  }
  if (signatureDataUrl.length > 2 * 1024 * 1024) {
    return NextResponse.json(
      { error: "Signature image is too large." },
      { status: 400 }
    );
  }

  const signedAt = new Date();
  const meta = parseESignMeta(doc.eSignAllowedRoles);
  const isPdfDoc =
    doc.mimeType === "application/pdf" ||
    doc.fileDataUrl.startsWith("data:application/pdf");

  const pdfStamped = isPdfDoc
    ? stampESignatureIntoPdfDataUrl(doc.fileDataUrl, {
        signatureDataUrl,
        signedByName: signerName,
        signedByRole: ctx.role,
        signedByEmail: ctx.userEmail,
        signedAtIso: signedAt.toISOString(),
        label: doc.eSignLabel || "Accepted & Signed By Recipient",
        slot: meta.slot,
      })
    : null;

  const embedded =
    pdfStamped ||
    embedRecipientESignatureIntoDataUrl(doc.fileDataUrl, doc.mimeType, {
      signatureDataUrl,
      signedByName: signerName,
      signedByRole: ctx.role,
      signedByEmail: ctx.userEmail,
      signedAtIso: signedAt.toISOString(),
      label: doc.eSignLabel || "Accepted & Signed By Recipient",
    });

  const updated = await prisma.employeeDocument.update({
    where: { id: doc.id },
    data: {
      fileDataUrl: embedded.fileDataUrl,
      fileSize: embedded.fileSizeBytes,
      mimeType: embedded.mimeType,
      eSignStatus: "SIGNED",
      eSignedAt: signedAt,
      eSignedByName: signerName,
      eSignedByEmail: ctx.userEmail,
      eSignedByRole: ctx.role,
      eSignatureDataUrl: signatureDataUrl,
    },
  });

  if (doc.category === "LOAN_ADVANCE_DOC") {
    const linkedLoans = await prisma.employeeLoan.findMany({
      where: {
        sanctionDocumentId: doc.id,
        status: { in: ["PROPOSED", "AWAITING_ESIGN", "APPROVED"] },
      },
      select: {
        id: true,
        employeeDecisionAt: true,
        workflowHistoryJson: true,
      },
    });
    for (const ln of linkedLoans) {
      await prisma.employeeLoan.update({
        where: { id: ln.id },
        data: {
          status: "PENDING_DISBURSEMENT",
          employeeDecisionAt: ln.employeeDecisionAt || signedAt,
          employeeSignedAt: signedAt,
          workflowHistoryJson: appendWorkflowHistory(ln.workflowHistoryJson, {
            stage: "PENDING_DISBURSEMENT",
            action: `Sanction Letter e-signed in Document Vault by ${signerName}`,
            actorName: signerName,
            actorRole: ctx.role,
          }),
        },
      });
    }
  }

  return NextResponse.json({
    ok: true,
    eSignStatus: updated.eSignStatus,
    eSignedAt: updated.eSignedAt,
    eSignedByName: updated.eSignedByName,
    eSignedByRole: updated.eSignedByRole,
    fileDataUrl: updated.fileDataUrl,
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAccessContext();
  const canManageVault = Boolean(
    ctx &&
      (ctx.isFullAccess ||
        canWriteAllOnModule(ctx.moduleAccess, "documents", "vault", ctx.role))
  );
  if (!ctx || !canManageVault) {
    return NextResponse.json(
      { error: "You do not have permission to update document download locks." },
      { status: 403 }
    );
  }

  const { id } = await params;
  const existing = await prisma.employeeDocument.findUnique({
    where: { id },
    select: { employeeId: true },
  });
  if (existing) {
    const scope = await resolveScopedEmployeeIds(ctx);
    if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(existing.employeeId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }
  const body = await req.json();

  const updated = await prisma.employeeDocument.update({
    where: { id },
    data: {
      allowDownload:
        body.allowDownload === true
          ? true
          : body.allowDownload === false
          ? false
          : null,
    },
  });

  return NextResponse.json({ ok: true, allowDownload: updated.allowDownload });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAccessContext();
  const canManageVault = Boolean(
    ctx &&
      (ctx.isFullAccess ||
        canWriteAllOnModule(ctx.moduleAccess, "documents", "vault", ctx.role))
  );
  if (!ctx || !canManageVault) {
    return NextResponse.json(
      { error: "You do not have permission to delete vault documents." },
      { status: 403 }
    );
  }
  const { id } = await params;
  const existing = await prisma.employeeDocument.findUnique({
    where: { id },
    select: { employeeId: true },
  });
  if (existing) {
    const scope = await resolveScopedEmployeeIds(ctx);
    if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(existing.employeeId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }
  await prisma.employeeDocument.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
