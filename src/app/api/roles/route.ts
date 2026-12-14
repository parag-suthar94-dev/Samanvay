import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import {
  buildAllModuleAccess,
  buildAllProfileAccess,
  canManageAccessSettings,
  getDefaultDocumentAccess,
  getDefaultRolePermissions,
  isAllDataAccess,
  isFullAccessRole,
  normalizeDocumentAccess,
  normalizeModuleAccess,
  normalizePolicyAccess,
  normalizeProfileAccess,
  normalizeRoleDataScope,
} from "@/lib/rbac";

export async function GET() {
  await ensureBootstrapped();
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const canManage = canManageAccessSettings(session.role);
  const rows = await prisma.rolePermission.findMany({
    where: canManage ? {} : { roleName: session.role },
    orderBy: { createdAt: "asc" },
  });

  const userCountsRaw = canManage
    ? await prisma.user.groupBy({
        by: ["role"],
        _count: { _all: true },
      })
    : [];
  const countMap = new Map(userCountsRaw.map((g) => [g.role, g._count._all]));

  const roles = rows.map((r) => {
    const moduleAccess = normalizeModuleAccess(r.moduleAccessJson, r.roleName);
    return {
      id: r.id,
      roleName: r.roleName,
      label: r.label,
      description: r.description || "",
      isSystem: r.isSystem,
      isContractBased: Boolean(r.isContractBased),
      userCount: countMap.get(r.roleName) || 0,
      dataScope: normalizeRoleDataScope(r.moduleAccessJson, moduleAccess, r.roleName),
      moduleAccess,
      profileAccess: normalizeProfileAccess(r.profileAccessJson, r.roleName),
      documentAccess: normalizeDocumentAccess(r.documentAccessJson, r.roleName),
      policyAccess: normalizePolicyAccess(r.policyAccess, r.roleName),
      updatedBy: r.updatedBy,
      updatedAt: r.updatedAt,
    };
  });

  return NextResponse.json({ roles, canManage });
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canManageAccessSettings(session.role)) {
    return NextResponse.json(
      { error: "Only Admin and Manager can create roles." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const label = String(body.label || "").trim();
    const rawCode = String(body.roleName || label)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, "_")
      .replace(/_+/g, "_");

    if (!label || !rawCode) {
      return NextResponse.json(
        { error: "Role name is required." },
        { status: 400 }
      );
    }

    const existing = await prisma.rolePermission.findUnique({
      where: { roleName: rawCode },
    });
    if (existing) {
      return NextResponse.json(
        { error: `Role '${rawCode}' already exists.` },
        { status: 409 }
      );
    }

    const baseRole = String(body.cloneFrom || "EMPLOYEE").toUpperCase();
    const defaults = getDefaultRolePermissions(baseRole);
    const rawModuleAccess = normalizeModuleAccess(
      JSON.stringify(body.moduleAccess || defaults.moduleAccess),
      rawCode
    );
    const nextDataScope =
      body.dataScope === "ALL" || body.dataScope === "OWN"
        ? body.dataScope
        : normalizeRoleDataScope(undefined, rawModuleAccess, rawCode);

    const created = await prisma.rolePermission.create({
      data: {
        roleName: rawCode,
        label,
        description: String(
          body.description ||
            `Custom role configured by ${session.name} (${session.role})`
        ),
        isSystem: false,
        isContractBased: Boolean(body.isContractBased),
        moduleAccessJson: JSON.stringify({
          ...rawModuleAccess,
          __dataScope: nextDataScope,
        }),
        profileAccessJson: JSON.stringify(
          body.profileAccess || defaults.profileAccess
        ),
        documentAccessJson: JSON.stringify(
          body.documentAccess || defaults.documentAccess
        ),
        policyAccess: body.policyAccess || defaults.policyAccess,
        updatedBy: session.email,
      },
    });

    return NextResponse.json(
      {
        role: {
          id: created.id,
          roleName: created.roleName,
          label: created.label,
          description: created.description,
          isSystem: created.isSystem,
          isContractBased: Boolean(created.isContractBased),
          dataScope: nextDataScope,
          moduleAccess: normalizeModuleAccess(
            created.moduleAccessJson,
            created.roleName
          ),
          profileAccess: normalizeProfileAccess(
            created.profileAccessJson,
            created.roleName
          ),
          documentAccess: normalizeDocumentAccess(
            created.documentAccessJson,
            created.roleName
          ),
          policyAccess: normalizePolicyAccess(
            created.policyAccess,
            created.roleName
          ),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/roles error:", err);
    return NextResponse.json(
      { error: "Failed to create custom role." },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  await ensureBootstrapped();
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canManageAccessSettings(session.role)) {
    return NextResponse.json(
      {
        error:
          "Only Admin and Manager can configure Role, Document & Policy Access.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const roleName = String(body.roleName || "").trim().toUpperCase();
    if (!roleName) {
      return NextResponse.json(
        { error: "roleName is required." },
        { status: 400 }
      );
    }

    if (roleName === "ADMIN") {
      const adminModules = buildAllModuleAccess("WRITE_ALL");
      const adminModulesJson = JSON.stringify({
        ...adminModules,
        __dataScope: "ALL",
      });
      const fullSaved = await prisma.rolePermission.upsert({
        where: { roleName },
        update: {
          moduleAccessJson: adminModulesJson,
          profileAccessJson: JSON.stringify(buildAllProfileAccess("WRITE")),
          documentAccessJson: JSON.stringify(getDefaultDocumentAccess(roleName)),
          policyAccess: "WRITE",
          updatedBy: session.email,
        },
        create: {
          roleName,
          label: "Administrator",
          isSystem: true,
          moduleAccessJson: adminModulesJson,
          profileAccessJson: JSON.stringify(buildAllProfileAccess("WRITE")),
          documentAccessJson: JSON.stringify(getDefaultDocumentAccess(roleName)),
          policyAccess: "WRITE",
          updatedBy: session.email,
        },
      });
      return NextResponse.json({
        ok: true,
        role: {
          roleName: fullSaved.roleName,
          label: fullSaved.label,
          dataScope: "ALL",
          moduleAccess: adminModules,
          profileAccess: buildAllProfileAccess("WRITE"),
          documentAccess: getDefaultDocumentAccess(roleName),
          policyAccess: "WRITE",
        },
      });
    }

    if (roleName === "MANAGER") {
      const existingMgr = await prisma.rolePermission.findUnique({
        where: { roleName: "MANAGER" },
      });
      const mgrProfileAccess = body.profileAccess
        ? normalizeProfileAccess(JSON.stringify(body.profileAccess), "MANAGER")
        : normalizeProfileAccess(existingMgr?.profileAccessJson, "MANAGER");
      const mgrModules = buildAllModuleAccess("WRITE_ALL");
      const mgrModulesJson = JSON.stringify({
        ...mgrModules,
        __dataScope: "ALL",
      });
      const fullSaved = await prisma.rolePermission.upsert({
        where: { roleName: "MANAGER" },
        update: {
          moduleAccessJson: mgrModulesJson,
          profileAccessJson: JSON.stringify(mgrProfileAccess),
          documentAccessJson: JSON.stringify(getDefaultDocumentAccess("MANAGER")),
          policyAccess: "WRITE",
          updatedBy: session.email,
        },
        create: {
          roleName: "MANAGER",
          label: "Manager",
          isSystem: true,
          moduleAccessJson: mgrModulesJson,
          profileAccessJson: JSON.stringify(mgrProfileAccess),
          documentAccessJson: JSON.stringify(getDefaultDocumentAccess("MANAGER")),
          policyAccess: "WRITE",
          updatedBy: session.email,
        },
      });
      return NextResponse.json({
        ok: true,
        role: {
          roleName: fullSaved.roleName,
          label: fullSaved.label,
          dataScope: "ALL",
          moduleAccess: mgrModules,
          profileAccess: mgrProfileAccess,
          documentAccess: getDefaultDocumentAccess("MANAGER"),
          policyAccess: "WRITE",
        },
      });
    }

    const existing = await prisma.rolePermission.findUnique({
      where: { roleName },
    });
    const def = getDefaultRolePermissions(roleName);

    const nextModuleAccess = body.moduleAccess
      ? normalizeModuleAccess(JSON.stringify(body.moduleAccess), roleName)
      : normalizeModuleAccess(existing?.moduleAccessJson, roleName);

    const nextProfileAccess = body.profileAccess
      ? normalizeProfileAccess(JSON.stringify(body.profileAccess), roleName)
      : normalizeProfileAccess(existing?.profileAccessJson, roleName);

    const nextDocumentAccess = body.documentAccess
      ? normalizeDocumentAccess(JSON.stringify(body.documentAccess), roleName)
      : normalizeDocumentAccess(existing?.documentAccessJson, roleName);

    const nextPolicyAccess =
      body.policyAccess !== undefined
        ? normalizePolicyAccess(String(body.policyAccess), roleName)
        : normalizePolicyAccess(existing?.policyAccess, roleName);

    const nextDataScope =
      body.dataScope === "ALL" || body.dataScope === "OWN"
        ? body.dataScope
        : body.moduleAccess
        ? normalizeRoleDataScope(undefined, nextModuleAccess, roleName)
        : normalizeRoleDataScope(
            existing?.moduleAccessJson,
            nextModuleAccess,
            roleName
          );

    // Keep moduleAccess["org-policies"] and moduleAccess["documents"] synced
    nextModuleAccess["org-policies"] =
      nextPolicyAccess === "HIDDEN" ? "NONE" : nextPolicyAccess;
    if (!nextDocumentAccess.canViewModule) {
      nextModuleAccess["documents"] = "NONE";
      nextModuleAccess["documents:my-docs"] = "NONE";
      nextModuleAccess["documents:tds-certificates"] = "NONE";
    } else if (nextModuleAccess["documents"] === "NONE") {
      const targetRead = nextDataScope === "ALL" ? "READ_ALL" : "READ";
      const targetReq = nextDataScope === "ALL" ? "WRITE_ALL" : "REQUEST";
      nextModuleAccess["documents"] = nextDocumentAccess.canUploadOwn
        ? targetReq
        : targetRead;
      nextModuleAccess["documents:my-docs"] = nextDocumentAccess.canUploadOwn
        ? targetReq
        : targetRead;
      if (
        !isAllDataAccess(nextModuleAccess["documents:tds-certificates"])
      ) {
        nextModuleAccess["documents:tds-certificates"] = targetRead;
      }
    }

    const persistedModuleAccessJson = JSON.stringify({
      ...nextModuleAccess,
      __dataScope: nextDataScope,
    });

    const updated = await prisma.rolePermission.upsert({
      where: { roleName },
      update: {
        ...(body.label ? { label: String(body.label).trim() } : {}),
        ...(body.description !== undefined
          ? { description: String(body.description) }
          : {}),
        ...(body.isContractBased !== undefined
          ? { isContractBased: Boolean(body.isContractBased) }
          : {}),
        moduleAccessJson: persistedModuleAccessJson,
        profileAccessJson: JSON.stringify(nextProfileAccess),
        documentAccessJson: JSON.stringify(nextDocumentAccess),
        policyAccess: nextPolicyAccess,
        updatedBy: session.email,
      },
      create: {
        roleName,
        label: body.label ? String(body.label).trim() : def.label,
        description: body.description ? String(body.description) : def.description,
        isSystem: def.isSystem,
        isContractBased: Boolean(body.isContractBased),
        moduleAccessJson: persistedModuleAccessJson,
        profileAccessJson: JSON.stringify(nextProfileAccess),
        documentAccessJson: JSON.stringify(nextDocumentAccess),
        policyAccess: nextPolicyAccess,
        updatedBy: session.email,
      },
    });

    return NextResponse.json({
      ok: true,
      role: {
        id: updated.id,
        roleName: updated.roleName,
        label: updated.label,
        description: updated.description || "",
        isSystem: updated.isSystem,
        isContractBased: Boolean(updated.isContractBased),
        dataScope: nextDataScope,
        moduleAccess: nextModuleAccess,
        profileAccess: nextProfileAccess,
        documentAccess: nextDocumentAccess,
        policyAccess: nextPolicyAccess,
      },
    });
  } catch (err) {
    console.error("PUT /api/roles error:", err);
    return NextResponse.json(
      { error: "Failed to save role permissions." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  await ensureBootstrapped();
  const session = await getSessionUser();
  if (!session || !canManageAccessSettings(session.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const roleName = (
      req.nextUrl.searchParams.get("roleName") || ""
    ).toUpperCase();
    if (!roleName) {
      return NextResponse.json({ error: "roleName required" }, { status: 400 });
    }

    const target = await prisma.rolePermission.findUnique({
      where: { roleName },
    });
    if (!target || target.isSystem) {
      return NextResponse.json(
        { error: "System roles (Admin, Manager, Employee) cannot be deleted." },
        { status: 400 }
      );
    }

    await prisma.user.updateMany({
      where: { role: roleName },
      data: { role: "EMPLOYEE" },
    });
    await prisma.rolePermission.delete({ where: { roleName } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/roles error:", err);
    return NextResponse.json(
      { error: "Failed to delete custom role." },
      { status: 500 }
    );
  }
}
