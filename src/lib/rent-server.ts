import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrapped } from "@/lib/prisma";
import { getActiveOrganizationContext } from "@/lib/organization-store";
import { canWriteOnRoute, resolveCurrentRouteAccess } from "@/lib/rbac";
import { getAccessContext } from "@/lib/server-access";

export async function resolveRentRouteContext(
  req: NextRequest,
  options: {
    section: "invoices" | "payroll";
    requireWrite?: boolean;
  }
) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return {
      errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const routePath = options.section === "invoices" ? "/invoices" : "/payroll";
  const access = resolveCurrentRouteAccess(
    routePath,
    "rent",
    ctx.moduleAccess,
    ctx.role
  ).access;

  if (!ctx.isFullAccess && access === "NONE") {
    return {
      errorResponse: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  if (options.requireWrite && !ctx.isFullAccess && !canWriteOnRoute(access)) {
    return {
      errorResponse: NextResponse.json(
        { error: "Read-Only roles cannot modify rent records." },
        { status: 403 }
      ),
    };
  }

  const explicitOrgId = req.nextUrl.searchParams.get("organizationId");
  const orgCtx = await getActiveOrganizationContext({
    explicitOrgId:
      explicitOrgId && explicitOrgId !== "ALL" ? explicitOrgId : undefined,
    userId: ctx.userId,
  });

  if (
    explicitOrgId &&
    explicitOrgId !== "ALL" &&
    !orgCtx.explicitOrgAllowed
  ) {
    return {
      errorResponse: NextResponse.json(
        { error: "You do not have access to this organization." },
        { status: 403 }
      ),
    };
  }

  const activeOrg = {
    id: orgCtx.activePolicy.id,
    isDefault: Boolean(orgCtx.activePolicy.isDefault),
  };

  return {
    ctx,
    orgCtx,
    activeOrg,
    access,
    canWrite: ctx.isFullAccess || canWriteOnRoute(access),
  };
}

export function serializeRentDocumentMeta<
  T extends {
    id: string;
    propertyId: string;
    organizationId: string;
    category: string;
    title: string;
    billingMonth: string;
    billAmount: number;
    paidBy: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    notes: string;
    uploadedByName: string;
    createdAt: Date;
    updatedAt: Date;
  }
>(doc: T) {
  return {
    id: doc.id,
    propertyId: doc.propertyId,
    organizationId: doc.organizationId,
    category: doc.category,
    title: doc.title,
    billingMonth: doc.billingMonth,
    billAmount: doc.billAmount,
    paidBy: doc.paidBy,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    fileSize: doc.fileSize,
    notes: doc.notes,
    uploadedByName: doc.uploadedByName,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    isImage: doc.mimeType.toLowerCase().startsWith("image/"),
    isPdf:
      doc.mimeType.toLowerCase().includes("pdf") ||
      doc.fileName.toLowerCase().endsWith(".pdf"),
    previewUrl: `/api/invoices/rent/documents/${doc.id}?inline=1`,
    downloadUrl: `/api/invoices/rent/documents/${doc.id}?download=1`,
    pdfDownloadUrl: `/api/invoices/rent/documents/${doc.id}?format=pdf`,
  };
}

export function isOrgScopedMatch(
  recordOrgId: string,
  activeOrg: { id: string; isDefault?: boolean }
): boolean {
  if (activeOrg.isDefault || activeOrg.id === "org-default") {
    return recordOrgId === activeOrg.id || recordOrgId === "org-default";
  }
  return recordOrgId === activeOrg.id;
}
