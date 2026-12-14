import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext, type ServerAccessContext } from "@/lib/server-access";
import {
  canRequestOnRoute,
  isAllDataAccess,
  resolveCurrentRouteAccess,
} from "@/lib/rbac";
import {
  AGENCY_HR_CATEGORY,
  AGENCY_HR_MODULE,
  LEGACY_RAISE_PROFILE_CATEGORY,
  legacyRaiseProfileKeyForUser,
  parseSavedAgencyFromHrRecord,
  sanitizeAgencyPayload,
  sortSavedAgencies,
  type SavedAgencyRecord,
} from "@/lib/invoice-agencies";

function getAgencyPermissions(ctx: ServerAccessContext) {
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

  const roleUpper = ctx.role.toUpperCase();
  const canManageAll =
    ctx.isFullAccess ||
    roleUpper === "ADMIN" ||
    roleUpper === "MANAGER" ||
    isAllDataAccess(agencyAccess);
  const canUseOwn =
    canManageAll ||
    canRequestOnRoute(raiseAccess) ||
    canRequestOnRoute(agencyAccess);

  return { canManageAll, canUseOwn, raiseAccess, agencyAccess };
}

async function authorizeAgencyRequest() {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
      ctx: null,
      perms: null,
    };
  }

  const perms = getAgencyPermissions(ctx);
  if (!perms.canUseOwn) {
    return {
      error: NextResponse.json(
        { error: "Forbidden: Agency / Raise Invoice access required." },
        { status: 403 }
      ),
      ctx: null,
      perms: null,
    };
  }

  return { error: null, ctx, perms };
}

async function ensureLegacyAgencyMigrated(ctx: ServerAccessContext) {
  const existingCount = await prisma.hrRecord.count({
    where: {
      module: AGENCY_HR_MODULE,
      category: AGENCY_HR_CATEGORY,
      title: ctx.userId,
    },
  });
  if (existingCount > 0) return;

  const legacy = await prisma.hrRecord.findFirst({
    where: {
      module: AGENCY_HR_MODULE,
      category: LEGACY_RAISE_PROFILE_CATEGORY,
      title: legacyRaiseProfileKeyForUser(ctx.userId),
    },
    orderBy: { updatedAt: "desc" },
  });
  if (!legacy) return;

  try {
    const parsed = JSON.parse(legacy.metaJson || "{}");
    if (!parsed || typeof parsed !== "object") return;
    const raw = parsed as Record<string, unknown>;
    const sanitized = sanitizeAgencyPayload(raw);

    const hasMeaningfulData = Boolean(
      sanitized.billerName ||
        sanitized.billerCompany ||
        sanitized.billerEmail ||
        sanitized.billerPhone ||
        sanitized.billerGstin ||
        sanitized.billerPan ||
        sanitized.billerAddress ||
        sanitized.bank.bankName ||
        sanitized.bank.accountNo ||
        sanitized.bank.upiId ||
        sanitized.signatoryName
    );
    if (!hasMeaningfulData) return;

    const now = new Date().toISOString();
    const recordPayload = {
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

    await prisma.hrRecord.create({
      data: {
        module: AGENCY_HR_MODULE,
        category: AGENCY_HR_CATEGORY,
        title: ctx.userId,
        subtitle: ctx.userEmail,
        status: "ACTIVE",
        metaJson: JSON.stringify(recordPayload),
      },
    });
  } catch {
    // Ignore malformed legacy JSON
  }
}

async function clearOtherDefaultsForOwner(
  ownerUserId: string,
  excludeId?: string
) {
  const ownerRecords = await prisma.hrRecord.findMany({
    where: {
      module: AGENCY_HR_MODULE,
      category: AGENCY_HR_CATEGORY,
      title: ownerUserId,
    },
  });

  for (const rec of ownerRecords) {
    if (excludeId && rec.id === excludeId) continue;
    const parsed = parseSavedAgencyFromHrRecord(rec);
    if (!parsed || !parsed.isDefault) continue;
    const updated: SavedAgencyRecord = {
      ...parsed,
      isDefault: false,
    };
    await prisma.hrRecord.update({
      where: { id: rec.id },
      data: {
        metaJson: JSON.stringify(updated),
      },
    });
  }
}

export async function GET(req: NextRequest) {
  const { error, ctx, perms } = await authorizeAgencyRequest();
  if (error || !ctx || !perms) return error;

  try {
    await ensureLegacyAgencyMigrated(ctx);

    const scope = (req.nextUrl.searchParams.get("scope") || "")
      .trim()
      .toLowerCase();
    const filterMine = scope === "mine" || !perms.canManageAll;

    const records = await prisma.hrRecord.findMany({
      where: {
        module: AGENCY_HR_MODULE,
        category: AGENCY_HR_CATEGORY,
        ...(filterMine ? { title: ctx.userId } : {}),
      },
      orderBy: { updatedAt: "desc" },
    });

    const parsedList = records
      .map((rec) => parseSavedAgencyFromHrRecord(rec))
      .filter((item): item is SavedAgencyRecord => {
        if (!item) return false;
        if (filterMine && item.ownerUserId !== ctx.userId) return false;
        return true;
      });

    const agencies = sortSavedAgencies(parsedList);

    const assignableUsers = perms.canManageAll
      ? await prisma.user.findMany({
          where: { status: "ACTIVE" },
          select: { id: true, name: true, email: true, role: true },
          orderBy: { name: "asc" },
        })
      : [];

    return NextResponse.json({
      agencies,
      canManageAll: perms.canManageAll,
      currentUserId: ctx.userId,
      assignableUsers,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to load saved agencies.",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const { error, ctx, perms } = await authorizeAgencyRequest();
  if (error || !ctx || !perms) return error;

  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Invalid agency payload." },
        { status: 400 }
      );
    }

    const raw = body as Record<string, unknown>;

    let ownerUserId = ctx.userId;
    let ownerName = ctx.userName;
    let ownerEmail = ctx.userEmail;

    if (
      perms.canManageAll &&
      typeof raw.ownerUserId === "string" &&
      raw.ownerUserId.trim() &&
      raw.ownerUserId.trim() !== ctx.userId
    ) {
      const targetUser = await prisma.user.findUnique({
        where: { id: raw.ownerUserId.trim() },
        select: { id: true, name: true, email: true },
      });
      if (!targetUser) {
        return NextResponse.json(
          { error: "Selected owner user not found." },
          { status: 404 }
        );
      }
      ownerUserId = targetUser.id;
      ownerName = targetUser.name;
      ownerEmail = targetUser.email;
    }

    const sanitized = sanitizeAgencyPayload(raw);

    const existingOwnerCount = await prisma.hrRecord.count({
      where: {
        module: AGENCY_HR_MODULE,
        category: AGENCY_HR_CATEGORY,
        title: ownerUserId,
      },
    });

    const isDefault = sanitized.isDefault || existingOwnerCount === 0;
    if (isDefault && existingOwnerCount > 0) {
      await clearOtherDefaultsForOwner(ownerUserId);
    }

    const now = new Date().toISOString();
    const metaPayload = {
      ownerUserId,
      ownerName,
      ownerEmail,
      ...sanitized,
      isDefault,
      createdAt: now,
      updatedAt: now,
    };

    const created = await prisma.hrRecord.create({
      data: {
        module: AGENCY_HR_MODULE,
        category: AGENCY_HR_CATEGORY,
        title: ownerUserId,
        subtitle: ownerEmail,
        status: "ACTIVE",
        metaJson: JSON.stringify(metaPayload),
      },
    });

    const agency: SavedAgencyRecord = {
      id: created.id,
      ...metaPayload,
    };

    return NextResponse.json({ agency }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to save agency profile.",
      },
      { status: 500 }
    );
  }
}
