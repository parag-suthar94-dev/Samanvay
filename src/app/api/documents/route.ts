import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  createChangeApprovalRequest,
  getAccessContext,
  resolveScopedEmployeeIds,
  type ServerAccessContext,
} from "@/lib/server-access";
import {
  canRequestOnRoute,
  canSeeAllOnModule,
  canWriteAllOnModule,
  canWriteAllOnRoute,
  canWriteOnRoute,
  DOCUMENT_CATEGORIES,
  getSubItemAccess,
  type DocumentCategoryKey,
} from "@/lib/rbac";
import {
  parseESignMeta,
  serializeESignMeta,
  type ESignSlotRect,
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

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const categoryParam = req.nextUrl.searchParams.get("category");
  const empParam = req.nextUrl.searchParams.get("employeeId");
  const orgIdParam = req.nextUrl.searchParams.get("orgId");

  const canSeeVaultAll =
    ctx.isFullAccess ||
    canSeeAllOnModule(ctx.moduleAccess, "documents", "vault", ctx.role) ||
    canSeeAllOnModule(ctx.moduleAccess, "documents", "my-docs", ctx.role) ||
    (categoryParam === "TDS_CERTIFICATE" &&
      canSeeAllOnModule(
        ctx.moduleAccess,
        "documents",
        "tds-certificates",
        ctx.role
      ));
  const canWriteVaultAll =
    ctx.isFullAccess ||
    canWriteAllOnModule(ctx.moduleAccess, "documents", "vault", ctx.role);

  if (!ctx.isFullAccess && !ctx.documentAccess.canViewModule && !canSeeVaultAll) {
    return NextResponse.json(
      { error: "Your role does not have permission to view Documents." },
      { status: 403 }
    );
  }

  const scope = canSeeVaultAll
    ? await resolveScopedEmployeeIds(ctx, orgIdParam)
    : null;
  if (scope?.forbiddenOrg) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const allowedViewCategories =
    ctx.isFullAccess || canSeeVaultAll
      ? DOCUMENT_CATEGORIES.map((c) => c.key)
      : DOCUMENT_CATEGORIES.filter(
          (c) => ctx.documentAccess.categories[c.key]?.view
        ).map((c) => c.key);

  const effectiveCatFilter = categoryParam
    ? allowedViewCategories.includes(categoryParam as DocumentCategoryKey)
      ? [categoryParam]
      : []
    : allowedViewCategories;

  let docEmpWhere: Record<string, unknown> = {
    employeeId: ctx.selfEmployeeId || "__none__",
    status: "APPROVED",
  };
  if (canSeeVaultAll) {
    if (empParam) {
      if (scope && !scope.isAdmin && !scope.allowedOrgEmployeeIds.has(empParam)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      docEmpWhere = { employeeId: empParam };
    } else if (scope && (!scope.isAdmin || (orgIdParam && orgIdParam !== "ALL"))) {
      docEmpWhere = {
        employeeId: { in: Array.from(scope.allowedOrgEmployeeIds) },
      };
    } else {
      docEmpWhere = {};
    }
  }

  const docsRaw = await prisma.employeeDocument.findMany({
    where: {
      ...docEmpWhere,
      category: { in: effectiveCatFilter },
    },
    include: {
      employee: {
        select: {
          id: true,
          empCode: true,
          name: true,
          department: true,
          designation: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const documents = docsRaw.map((doc) => {
    const catKey = doc.category as DocumentCategoryKey;
    const roleCatPerm = ctx.documentAccess.categories[catKey] || {
      view: false,
      download: false,
    };
    const canDownload =
      ctx.isFullAccess || canWriteVaultAll
        ? true
        : canSeeVaultAll
        ? doc.allowDownload !== false
        : Boolean(
            roleCatPerm.view &&
              roleCatPerm.download &&
              doc.allowDownload !== false
          );

    // Omit raw fileDataUrl from list response; fetched via /api/documents/[id] with view/download check
    return {
      id: doc.id,
      employeeId: doc.employeeId,
      employee: doc.employee,
      category: doc.category,
      title: doc.title,
      description: doc.description,
      financialYear: doc.financialYear,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      fileSize: doc.fileSize,
      allowDownload: doc.allowDownload,
      canDownload,
      uploadedByName: doc.uploadedByName,
      uploadedByRole: doc.uploadedByRole,
      status: doc.status,
      requiresESign: doc.requiresESign,
      eSignStatus: doc.eSignStatus,
      eSignLabel: doc.eSignLabel,
      eSignAllowedRoles: parseAllowedRoles(doc.eSignAllowedRoles),
      eSignedAt: doc.eSignedAt,
      eSignedByName: doc.eSignedByName,
      eSignedByEmail: doc.eSignedByEmail,
      eSignedByRole: doc.eSignedByRole,
      canESign: canRecipientESign(ctx, doc),
      createdAt: doc.createdAt,
    };
  });

  const employees = canSeeVaultAll
    ? await prisma.employee.findMany({
        where: {
          isActive: true,
          ...(scope && (!scope.isAdmin || (orgIdParam && orgIdParam !== "ALL"))
            ? { id: { in: Array.from(scope.allowedOrgEmployeeIds) } }
            : {}),
        },
        select: {
          id: true,
          empCode: true,
          name: true,
          department: true,
          designation: true,
        },
        orderBy: { empCode: "asc" },
      })
    : [];

  return NextResponse.json({
    isFullAccess: ctx.isFullAccess,
    canSeeAll: canSeeVaultAll,
    canWriteAll: canWriteVaultAll,
    selfEmployeeId: ctx.selfEmployeeId,
    documentAccess: ctx.documentAccess,
    documents,
    employees,
  });
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const studioAccess = getSubItemAccess(
    ctx.moduleAccess,
    "documents",
    "document-studio",
    ctx.role
  );
  const vaultAccess = getSubItemAccess(
    ctx.moduleAccess,
    "documents",
    "vault",
    ctx.role
  );
  const tdsAccess = getSubItemAccess(
    ctx.moduleAccess,
    "documents",
    "tds-certificates",
    ctx.role
  );
  const hasStudioIssueAccess = canWriteOnRoute(studioAccess);
  const hasVaultWriteAll =
    canWriteAllOnRoute(vaultAccess) || canWriteAllOnRoute(studioAccess);

  if (
    !ctx.isFullAccess &&
    !hasStudioIssueAccess &&
    !canWriteAllOnRoute(vaultAccess) &&
    !ctx.documentAccess.canUploadOwn
  ) {
    return NextResponse.json(
      { error: "Your role does not have permission to upload documents." },
      { status: 403 }
    );
  }
  const myDocsAccess = getSubItemAccess(
    ctx.moduleAccess,
    "documents",
    "my-docs",
    ctx.role
  );
  if (
    !ctx.isFullAccess &&
    !hasStudioIssueAccess &&
    !canWriteAllOnRoute(vaultAccess) &&
    !canRequestOnRoute(myDocsAccess)
  ) {
    return NextResponse.json(
      { error: "Read-Only access cannot upload documents." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const category = String(body.category || "OTHER_DOC").toUpperCase();
    const title = String(body.title || "").trim();
    const rawDescription = body.description ? String(body.description).trim() : "";
    const revisionNumber =
      typeof body.revisionNumber === "number" && Number.isFinite(body.revisionNumber)
        ? Math.floor(body.revisionNumber)
        : typeof body.revisionNumber === "string" && /^\d+$/.test(body.revisionNumber.trim())
        ? Number.parseInt(body.revisionNumber.trim(), 10)
        : undefined;
    const supersedesDocumentId =
      typeof body.supersedesDocumentId === "string" && body.supersedesDocumentId.trim()
        ? body.supersedesDocumentId.trim()
        : undefined;
    let description: string | null = rawDescription || null;
    if (revisionNumber && revisionNumber > 1) {
      const revPrefix = `[Rev v${revisionNumber}]`;
      if (!/\[Rev\s+v\d+\]/i.test(rawDescription)) {
        description = rawDescription ? `${revPrefix} ${rawDescription}` : revPrefix;
      }
    }
    const financialYear = body.financialYear
      ? String(body.financialYear).trim()
      : null;
    const fileName = String(body.fileName || "document.pdf").trim();
    const mimeType = String(body.mimeType || "application/pdf");
    const fileSize = Number(body.fileSize || 0);
    const fileDataUrl = String(body.fileDataUrl || "");
    const allowDownload =
      body.allowDownload === true
        ? true
        : body.allowDownload === false
        ? false
        : null;
    const requiresESign = Boolean(body.requiresESign);
    const eSignAllowedRoles = Array.isArray(body.eSignAllowedRoles)
      ? body.eSignAllowedRoles.map((r: unknown) => String(r).trim()).filter(Boolean)
      : [];
    const eSignSlot: ESignSlotRect | null =
      body.eSignSlot && typeof body.eSignSlot === "object"
        ? (body.eSignSlot as ESignSlotRect)
        : null;
    const eSignLabel = body.eSignLabel
      ? String(body.eSignLabel).trim()
      : requiresESign
      ? "Accepted & Signed By Recipient"
      : null;

    if (!title || !fileDataUrl) {
      return NextResponse.json(
        { error: "Document title and uploaded file are required." },
        { status: 400 }
      );
    }

    // TDS Certificates require Admin, Manager, or Write (All Data) on TDS/Vault
    if (
      !ctx.isFullAccess &&
      !canWriteAllOnRoute(tdsAccess) &&
      !canWriteAllOnRoute(vaultAccess) &&
      category === "TDS_CERTIFICATE"
    ) {
      return NextResponse.json(
        {
          error:
            "TDS Certificates (Form 16 / 16A) can only be issued & uploaded by Admin, Manager, or roles with Write-All access.",
        },
        { status: 403 }
      );
    }

    const canIssueToAnyEmployee =
      ctx.isFullAccess || hasStudioIssueAccess || hasVaultWriteAll;
    const targetEmpId = canIssueToAnyEmployee
      ? String(body.employeeId || ctx.selfEmployeeId || "")
      : String(ctx.selfEmployeeId || "");

    if (canIssueToAnyEmployee && targetEmpId) {
      const scope = await resolveScopedEmployeeIds(ctx);
      if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(targetEmpId)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    if (!targetEmpId) {
      return NextResponse.json(
        { error: "Target employee profile is required." },
        { status: 400 }
      );
    }

    const empExists = await prisma.employee.findUnique({
      where: { id: targetEmpId },
      select: { id: true },
    });
    if (!empExists) {
      return NextResponse.json(
        { error: "Selected recipient does not have an active Employee record in Employee Directory." },
        { status: 400 }
      );
    }

    // Non-Admin / Non-Manager self-uploads (without Studio WRITE permission) require approval first!
    if (!canIssueToAnyEmployee) {
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "DOCUMENTS",
        actionType: "UPLOAD_DOCUMENT",
        title: `Upload Document (${category}): ${title}`,
        proposedData: {
          employeeId: targetEmpId,
          category,
          title,
          description,
          financialYear,
          fileName,
          mimeType,
          fileSize,
          fileDataUrl,
        },
      });

      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message:
            "Your document upload request has been submitted for Admin/Manager approval. It will appear in your vault once approved.",
        },
        { status: 202 }
      );
    }

    const created = await prisma.employeeDocument.create({
      data: {
        employeeId: targetEmpId,
        category,
        title,
        description,
        financialYear,
        fileName,
        mimeType,
        fileSize,
        fileDataUrl,
        allowDownload,
        requiresESign,
        eSignAllowedRoles: requiresESign
          ? serializeESignMeta(eSignAllowedRoles, eSignSlot)
          : null,
        eSignStatus: requiresESign ? "PENDING" : "NONE",
        eSignLabel,
        uploadedByName: ctx.userName,
        uploadedByRole: ctx.role,
        status: "APPROVED",
      },
    });

    return NextResponse.json(
      {
        document: created,
        ...(revisionNumber ? { revisionNumber } : {}),
        ...(supersedesDocumentId ? { supersedesDocumentId } : {}),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Upload document error:", err);
    const detail = err instanceof Error ? err.message : "";
    return NextResponse.json(
      {
        error: detail
          ? `Failed to upload document: ${detail.slice(0, 180)}`
          : "Failed to upload document.",
      },
      { status: 500 }
    );
  }
}
