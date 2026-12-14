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

  return { canManageAll, canUseOwn };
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

async function promoteNewestAgencyForOwner(ownerUserId: string) {
  const remaining = await prisma.hrRecord.findMany({
    where: {
      module: AGENCY_HR_MODULE,
      category: AGENCY_HR_CATEGORY,
      title: ownerUserId,
    },
    orderBy: { updatedAt: "desc" },
  });
  if (remaining.length === 0) return;

  const parsedList = remaining
    .map((rec) => parseSavedAgencyFromHrRecord(rec))
    .filter((item): item is SavedAgencyRecord => Boolean(item));
  if (parsedList.length === 0) return;

  const alreadyHasDefault = parsedList.some((item) => item.isDefault);
  if (alreadyHasDefault) return;

  const sorted = sortSavedAgencies(parsedList);
  const newest = sorted[0];
  const promoted: SavedAgencyRecord = {
    ...newest,
    isDefault: true,
    updatedAt: new Date().toISOString(),
  };
  await prisma.hrRecord.update({
    where: { id: newest.id },
    data: {
      metaJson: JSON.stringify(promoted),
    },
  });
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { error, ctx, perms } = await authorizeAgencyRequest();
  if (error || !ctx || !perms) return error;

  const { id } = await context.params;
  const record = await prisma.hrRecord.findFirst({
    where: {
      id,
      module: AGENCY_HR_MODULE,
      category: AGENCY_HR_CATEGORY,
    },
  });

  if (!record) {
    return NextResponse.json({ error: "Agency not found." }, { status: 404 });
  }

  const agency = parseSavedAgencyFromHrRecord(record);
  if (!agency) {
    return NextResponse.json({ error: "Agency not found." }, { status: 404 });
  }

  if (!perms.canManageAll && agency.ownerUserId !== ctx.userId) {
    return NextResponse.json(
      { error: "Forbidden: You can only view your own agencies." },
      { status: 403 }
    );
  }

  return NextResponse.json({ agency });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { error, ctx, perms } = await authorizeAgencyRequest();
  if (error || !ctx || !perms) return error;

  try {
    const { id } = await context.params;
    const record = await prisma.hrRecord.findFirst({
      where: {
        id,
        module: AGENCY_HR_MODULE,
        category: AGENCY_HR_CATEGORY,
      },
    });

    if (!record) {
      return NextResponse.json({ error: "Agency not found." }, { status: 404 });
    }

    const existing = parseSavedAgencyFromHrRecord(record);
    if (!existing) {
      return NextResponse.json({ error: "Agency not found." }, { status: 404 });
    }

    if (!perms.canManageAll && existing.ownerUserId !== ctx.userId) {
      return NextResponse.json(
        { error: "Forbidden: You can only edit your own agencies." },
        { status: 403 }
      );
    }

    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Invalid agency update payload." },
        { status: 400 }
      );
    }

    const raw = body as Record<string, unknown>;

    let nextOwnerUserId = existing.ownerUserId;
    let nextOwnerName = existing.ownerName;
    let nextOwnerEmail = existing.ownerEmail;

    if (
      perms.canManageAll &&
      typeof raw.ownerUserId === "string" &&
      raw.ownerUserId.trim() &&
      raw.ownerUserId.trim() !== existing.ownerUserId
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
      nextOwnerUserId = targetUser.id;
      nextOwnerName = targetUser.name;
      nextOwnerEmail = targetUser.email;
    }

    const mergedRaw: Record<string, unknown> = {
      ...existing,
      ...raw,
      bank:
        raw.bank && typeof raw.bank === "object" && !Array.isArray(raw.bank)
          ? { ...existing.bank, ...(raw.bank as Record<string, unknown>) }
          : existing.bank,
      signatureStyleConfig:
        raw.signatureStyleConfig &&
        typeof raw.signatureStyleConfig === "object" &&
        !Array.isArray(raw.signatureStyleConfig)
          ? raw.signatureStyleConfig
          : existing.signatureStyleConfig,
      isDefault:
        raw.isDefault !== undefined ? Boolean(raw.isDefault) : existing.isDefault,
    };

    const sanitized = sanitizeAgencyPayload(mergedRaw);
    const ownerChanged = nextOwnerUserId !== existing.ownerUserId;

    const targetOwnerOtherCount = await prisma.hrRecord.count({
      where: {
        module: AGENCY_HR_MODULE,
        category: AGENCY_HR_CATEGORY,
        title: nextOwnerUserId,
        id: { not: id },
      },
    });

    const nextIsDefault = sanitized.isDefault || targetOwnerOtherCount === 0;
    if (nextIsDefault && targetOwnerOtherCount > 0) {
      await clearOtherDefaultsForOwner(nextOwnerUserId, id);
    }

    const now = new Date().toISOString();
    const updatedAgency: SavedAgencyRecord = {
      id,
      ownerUserId: nextOwnerUserId,
      ownerName: nextOwnerName,
      ownerEmail: nextOwnerEmail,
      ...sanitized,
      isDefault: nextIsDefault,
      createdAt: existing.createdAt,
      updatedAt: now,
    };

    await prisma.hrRecord.update({
      where: { id },
      data: {
        title: nextOwnerUserId,
        subtitle: nextOwnerEmail,
        status: "ACTIVE",
        metaJson: JSON.stringify(updatedAgency),
      },
    });

    if (ownerChanged && existing.isDefault) {
      await promoteNewestAgencyForOwner(existing.ownerUserId);
    }

    return NextResponse.json({ agency: updatedAgency });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to update agency profile.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { error, ctx, perms } = await authorizeAgencyRequest();
  if (error || !ctx || !perms) return error;

  try {
    const { id } = await context.params;
    const record = await prisma.hrRecord.findFirst({
      where: {
        id,
        module: AGENCY_HR_MODULE,
        category: AGENCY_HR_CATEGORY,
      },
    });

    if (!record) {
      return NextResponse.json({ error: "Agency not found." }, { status: 404 });
    }

    const existing = parseSavedAgencyFromHrRecord(record);
    if (!existing) {
      return NextResponse.json({ error: "Agency not found." }, { status: 404 });
    }

    if (!perms.canManageAll && existing.ownerUserId !== ctx.userId) {
      return NextResponse.json(
        { error: "Forbidden: You can only delete your own agencies." },
        { status: 403 }
      );
    }

    await prisma.hrRecord.delete({ where: { id } });

    if (existing.isDefault) {
      await promoteNewestAgencyForOwner(existing.ownerUserId);
    }

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to delete agency profile.",
      },
      { status: 500 }
    );
  }
}
