import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext, type ServerAccessContext } from "@/lib/server-access";
import { canRequestOnRoute, resolveCurrentRouteAccess } from "@/lib/rbac";
import {
  AGENCY_HR_CATEGORY,
  AGENCY_HR_MODULE,
  LEGACY_RAISE_PROFILE_CATEGORY,
  legacyRaiseProfileKeyForUser,
  parseSavedAgencyFromHrRecord,
  sanitizeAgencyPayload,
  sortSavedAgencies,
  toLegacyRaiseProfile,
  type SavedAgencyRecord,
} from "@/lib/invoice-agencies";

export interface RaiseInvoiceAgencyProfile {
  billerName: string;
  billerCompany: string;
  billerEmail: string;
  billerPhone: string;
  billerGstin: string;
  billerPan: string;
  billerAddress: string;
  billerLogo: string;
  bank: {
    bankName: string;
    accountName: string;
    accountNo: string;
    ifsc: string;
    branch: string;
    upiId: string;
  };
  signatoryName: string;
  signatoryDesignation: string;
  signatureUrl: string;
  stampUrl: string;
  signatureStyleConfig: Record<string, unknown>;
  notes: string;
  terms: string;
  defaultTdsPercent: string;
  defaultTaxMode: string;
  updatedAt: string;
}

async function authorizeRaiseInvoiceUser() {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
      ctx: null,
    };
  }

  const raiseAccess = resolveCurrentRouteAccess(
    "/invoices",
    "raise-invoice",
    ctx.moduleAccess,
    ctx.role
  ).access;
  const agencyAccess = resolveCurrentRouteAccess(
    "/invoices",
    "agencies",
    ctx.moduleAccess,
    ctx.role
  ).access;

  const hasRaiseAccess =
    ctx.isFullAccess ||
    canRequestOnRoute(raiseAccess) ||
    canRequestOnRoute(agencyAccess);
  if (!hasRaiseAccess) {
    return {
      error: NextResponse.json(
        { error: "Forbidden: Raise Invoice access required." },
        { status: 403 }
      ),
      ctx: null,
    };
  }

  return { error: null, ctx };
}

async function getOrMigrateDefaultAgency(
  ctx: ServerAccessContext
): Promise<SavedAgencyRecord | null> {
  const existingRecords = await prisma.hrRecord.findMany({
    where: {
      module: AGENCY_HR_MODULE,
      category: AGENCY_HR_CATEGORY,
      title: ctx.userId,
    },
    orderBy: { updatedAt: "desc" },
  });

  if (existingRecords.length > 0) {
    const parsed = existingRecords
      .map((rec) => parseSavedAgencyFromHrRecord(rec))
      .filter((item): item is SavedAgencyRecord => Boolean(item));
    const sorted = sortSavedAgencies(parsed);
    return sorted[0] || null;
  }

  // Auto-promote legacy RAISE_PROFILE if present
  const legacy = await prisma.hrRecord.findFirst({
    where: {
      module: AGENCY_HR_MODULE,
      category: LEGACY_RAISE_PROFILE_CATEGORY,
      title: legacyRaiseProfileKeyForUser(ctx.userId),
    },
    orderBy: { updatedAt: "desc" },
  });
  if (!legacy) return null;

  try {
    const parsed = JSON.parse(legacy.metaJson || "{}");
    if (!parsed || typeof parsed !== "object") return null;
    const raw = parsed as Record<string, unknown>;
    const sanitized = sanitizeAgencyPayload(raw);
    const now = new Date().toISOString();

    const metaPayload = {
      ownerUserId: ctx.userId,
      ownerName: ctx.userName,
      ownerEmail: ctx.userEmail,
      ...sanitized,
      isDefault: true,
      createdAt: legacy.createdAt.toISOString(),
      updatedAt:
        typeof raw.updatedAt === "string" && raw.updatedAt.trim()
          ? raw.updatedAt
          : now,
    };

    const created = await prisma.hrRecord.create({
      data: {
        module: AGENCY_HR_MODULE,
        category: AGENCY_HR_CATEGORY,
        title: ctx.userId,
        subtitle: ctx.userEmail,
        status: "ACTIVE",
        metaJson: JSON.stringify(metaPayload),
      },
    });

    return {
      id: created.id,
      ...metaPayload,
    };
  } catch {
    return null;
  }
}

export async function GET() {
  const { error, ctx } = await authorizeRaiseInvoiceUser();
  if (error || !ctx) return error;

  const defaultAgency = await getOrMigrateDefaultAgency(ctx);
  if (!defaultAgency) {
    return NextResponse.json({ profile: null });
  }

  return NextResponse.json({
    profile: toLegacyRaiseProfile(defaultAgency),
  });
}

export async function PUT(req: NextRequest) {
  const { error, ctx } = await authorizeRaiseInvoiceUser();
  if (error || !ctx) return error;

  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Invalid profile payload." },
        { status: 400 }
      );
    }

    const existingDefault = await getOrMigrateDefaultAgency(ctx);
    const sanitized = sanitizeAgencyPayload(body as Record<string, unknown>);
    const now = new Date().toISOString();

    let saved: SavedAgencyRecord;
    if (existingDefault) {
      saved = {
        ...existingDefault,
        ...sanitized,
        label:
          typeof (body as Record<string, unknown>).label === "string" &&
          String((body as Record<string, unknown>).label).trim()
            ? sanitized.label
            : existingDefault.label || sanitized.label,
        isDefault: true,
        updatedAt: now,
      };
      await prisma.hrRecord.update({
        where: { id: existingDefault.id },
        data: {
          subtitle: ctx.userEmail,
          status: "ACTIVE",
          metaJson: JSON.stringify(saved),
        },
      });
    } else {
      const metaPayload = {
        ownerUserId: ctx.userId,
        ownerName: ctx.userName,
        ownerEmail: ctx.userEmail,
        ...sanitized,
        isDefault: true,
        createdAt: now,
        updatedAt: now,
      };
      const created = await prisma.hrRecord.create({
        data: {
          module: AGENCY_HR_MODULE,
          category: AGENCY_HR_CATEGORY,
          title: ctx.userId,
          subtitle: ctx.userEmail,
          status: "ACTIVE",
          metaJson: JSON.stringify(metaPayload),
        },
      });
      saved = {
        id: created.id,
        ...metaPayload,
      };
    }

    return NextResponse.json({
      profile: toLegacyRaiseProfile(saved),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to save agency profile.",
      },
      { status: 500 }
    );
  }
}
