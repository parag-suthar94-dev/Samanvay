import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getAccessContext, resolveScopedEmployeeIds } from "@/lib/server-access";
import {
  canSeeAllOnModule,
  canWriteOnRoute,
  getSubItemAccess,
  type DocumentCategoryKey,
} from "@/lib/rbac";
import {
  DEFAULT_DOCUMENT_TEMPLATES,
  derivePanFromGstin,
  normalizeHeadingStyle,
  type DocumentTemplate,
  type OrganizationIdentity,
  type RecipientProfile,
} from "@/lib/document-studio";
import { getActiveOrganizationContext } from "@/lib/organization-store";
import {
  LetterheadStoreError,
  deleteLetterheadTemplate,
  duplicateLetterheadTemplate,
  loadLetterheadTemplates,
  saveLetterheadTemplate,
  setDefaultLetterheadTemplate,
} from "@/lib/letterhead-store";

async function loadMergedTemplates(): Promise<{
  templates: DocumentTemplate[];
  hasDeletedBuiltIns: boolean;
}> {
  const rows = await prisma.hrRecord.findMany({
    where: { module: "DOCUMENTS", category: "DOC_TEMPLATE" },
    orderBy: { createdAt: "asc" },
  });

  const overrideMap = new Map<
    string,
    { dbId: string; data: Partial<DocumentTemplate> & { deleted?: boolean }; updatedAt: string }
  >();
  const customList: DocumentTemplate[] = [];

  for (const r of rows) {
    let meta: Partial<DocumentTemplate> & { deleted?: boolean } = {};
    try {
      meta = JSON.parse(r.metaJson || "{}");
    } catch {
      meta = {};
    }
    const tplId = meta.id || r.id;
    const isBuiltInOverride = DEFAULT_DOCUMENT_TEMPLATES.some(
      (d) => d.id === tplId
    );
    if (isBuiltInOverride) {
      overrideMap.set(tplId, {
        dbId: r.id,
        data: meta,
        updatedAt: r.updatedAt.toISOString(),
      });
    } else if (!meta.deleted) {
      customList.push({
        id: r.id,
        name: meta.name || r.title,
        badge: meta.badge || r.subtitle || "Custom Template",
        vaultCategory:
          (meta.vaultCategory as DocumentCategoryKey) || "OTHER_DOC",
        documentTitle: meta.documentTitle || r.title.toUpperCase(),
        subjectLine: meta.subjectLine ?? "",
        refPrefix: meta.refPrefix || "HR/DOC",
        showRecipientBlock: Boolean(meta.showRecipientBlock ?? true),
        showCandidateAcceptance: Boolean(meta.showCandidateAcceptance ?? false),
        allowRecipientESign: Boolean(meta.allowRecipientESign ?? false),
        allowedESignRoles: Array.isArray(meta.allowedESignRoles)
          ? meta.allowedESignRoles.map(String)
          : [],
        acceptanceLabel:
          meta.acceptanceLabel || "Accepted & Signed By Recipient",
        headingStyle: meta.headingStyle
          ? normalizeHeadingStyle(meta.headingStyle)
          : undefined,
        letterheadId: meta.letterheadId ? String(meta.letterheadId) : "",
        showSignatoryBlock: meta.showSignatoryBlock !== false,
        signatureId: meta.signatureId || "",
        stampId: meta.stampId || "",
        customFields: Array.isArray(meta.customFields) ? meta.customFields : [],
        body: meta.body || "",
        isSystem: false,
        updatedAt: r.updatedAt.toISOString(),
      });
    }
  }

  let hasDeletedBuiltIns = false;
  const mergedBuiltIns: DocumentTemplate[] = [];
  for (const def of DEFAULT_DOCUMENT_TEMPLATES) {
    const ov = overrideMap.get(def.id);
    if (ov?.data?.deleted) {
      hasDeletedBuiltIns = true;
      continue;
    }
    if (ov) {
      mergedBuiltIns.push({
        ...def,
        ...ov.data,
        id: def.id,
        isSystem: true,
        updatedAt: ov.updatedAt,
      });
    } else {
      mergedBuiltIns.push(def);
    }
  }

  return {
    templates: [...mergedBuiltIns, ...customList],
    hasDeletedBuiltIns,
  };
}

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const studioAcc = getSubItemAccess(
    ctx.moduleAccess,
    "documents",
    "document-studio",
    ctx.role
  );
  const configAcc = getSubItemAccess(
    ctx.moduleAccess,
    "documents",
    "configuration",
    ctx.role
  );

  if (!ctx.isFullAccess && studioAcc === "NONE" && configAcc === "NONE") {
    return NextResponse.json(
      { error: "Your role does not have access to Document Studio." },
      { status: 403 }
    );
  }

  const explicitOrgId = req.nextUrl.searchParams.get("organizationId") || undefined;
  const canSeeStudioAll =
    ctx.isFullAccess ||
    canSeeAllOnModule(
      ctx.moduleAccess,
      "documents",
      "document-studio",
      ctx.role
    ) ||
    canWriteOnRoute(studioAcc);
  const scope = await resolveScopedEmployeeIds(ctx, explicitOrgId);
  if (scope.forbiddenOrg) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const orgCtx = await getActiveOrganizationContext({ explicitOrgId });
  const activeOrg = orgCtx.activeOrganization;
  const activeOrgContacts = Array.isArray(activeOrg.companyContacts)
    ? activeOrg.companyContacts.map((c) => ({
        id: c.id,
        role: c.label || undefined,
        label: c.label,
        name: c.name,
        phone: c.phone,
        email: c.email,
        isPrimary: c.isPrimary,
      }))
    : [];
  const primaryContact =
    activeOrgContacts.find((c) => c.isPrimary) || activeOrgContacts[0];
  const fallbackPhone =
    primaryContact?.phone ||
    activeOrgContacts.find((c) => c.phone)?.phone ||
    "";
  const fallbackEmail =
    primaryContact?.email ||
    activeOrgContacts.find((c) => c.email)?.email ||
    "";
  const cleanGstin = (activeOrg.companyGstin || "").trim().toUpperCase();
  const cleanTan = (activeOrg.companyTan || "").trim().toUpperCase();
  const rawCin =
    activeOrg.companyCin ||
    (activeOrg as unknown as { cinNumber?: string | null }).cinNumber ||
    "";
  const cleanCin = String(rawCin).trim().toUpperCase();
  const rawPan =
    (activeOrg as unknown as { companyPan?: string | null }).companyPan || "";
  const cleanPan =
    String(rawPan).trim().toUpperCase() || derivePanFromGstin(cleanGstin);

  const enrichedOrganization: OrganizationIdentity = {
    brandName: activeOrg.brandName || "Samanvay",
    companyName: activeOrg.companyName || "Samanvay Unified Operations",
    companyTagline: activeOrg.companyTagline || "",
    companyAddress: activeOrg.companyAddress || "",
    companyLogo: activeOrg.companyLogo || null,
    companyEmail: activeOrg.companyEmail || fallbackEmail,
    companyPhone: activeOrg.companyPhone || fallbackPhone,
    companyWebsite: activeOrg.companyWebsite || "",
    companyTaxId: activeOrg.companyTaxId || "",
    companyGstin: cleanGstin || null,
    companyTan: cleanTan || null,
    companyCin: cleanCin || null,
    companyPan: cleanPan || null,
    companyContacts: activeOrgContacts,
    companyNameColor: activeOrg.payslipConfig.companyNameColor,
    taglineColor: activeOrg.payslipConfig.taglineColor,
  };

  const [lhBundle, rolePerms, rawEmployees, rawUsers, tplData] =
    await Promise.all([
      loadLetterheadTemplates({ org: enrichedOrganization, explicitOrgId }),
      prisma.rolePermission.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.employee.findMany({
        orderBy: { empCode: "asc" },
        include: {
          user: {
            select: { id: true, role: true, email: true, name: true },
          },
        },
      }),
      prisma.user.findMany({
        where: { status: { not: "DISABLED" } },
        orderBy: { createdAt: "asc" },
      }),
      loadMergedTemplates(),
    ]);

  const employees = !canSeeStudioAll
    ? rawEmployees.filter((e) => e.id === ctx.selfEmployeeId)
    : !scope.isAdmin
    ? rawEmployees.filter((e) => scope.allowedOrgEmployeeIds.has(e.id))
    : rawEmployees;
  const users = !canSeeStudioAll
    ? rawUsers.filter((u) => u.id === ctx.userId)
    : !scope.isAdmin
    ? rawUsers.filter(
        (u) => !u.employeeId || scope.allowedOrgEmployeeIds.has(u.employeeId)
      )
    : rawUsers;

  const {
    organization,
    templates: letterheadTemplates,
    defaultTemplate: defaultLetterhead,
  } = lhBundle;

  const roleLabelMap = new Map<string, string>();
  roleLabelMap.set("ADMIN", "Admin");
  roleLabelMap.set("MANAGER", "Manager");
  roleLabelMap.set("EMPLOYEE", "Employee");
  for (const rp of rolePerms) {
    roleLabelMap.set(rp.roleName, rp.label || rp.roleName);
  }

  const empNameById = new Map<string, string>();
  for (const e of employees) {
    empNameById.set(e.id, e.name);
  }

  const linkedUserIds = new Set<string>();
  const recipients: RecipientProfile[] = [];

  for (const emp of employees) {
    if (emp.user?.id) linkedUserIds.add(emp.user.id);
    const roleCode = emp.user?.role || "EMPLOYEE";
    const nameParts = emp.name.trim().split(/\s+/);
    recipients.push({
      key: `emp:${emp.id}`,
      employeeId: emp.id,
      userId: emp.user?.id || null,
      empCode: emp.empCode,
      name: emp.name,
      firstName: emp.firstName || nameParts[0] || emp.name,
      lastName:
        emp.lastName ||
        (nameParts.length > 1 ? nameParts.slice(1).join(" ") : ""),
      role: roleCode,
      roleLabel: roleLabelMap.get(roleCode) || roleCode,
      gender: emp.gender || "",
      maritalStatus: emp.maritalStatus || "",
      designation: emp.designation || "Executive",
      department: emp.department || "Operations",
      employeeType: emp.employeeType || "Permanent",
      workType: emp.workType || "On-Site",
      shiftName: emp.shiftName || "General Shift",
      workLocation: emp.workLocation || "",
      managerName:
        (emp.managerId && empNameById.get(emp.managerId)) ||
        "Reporting Manager",
      email: emp.workEmail || emp.email || emp.user?.email || "",
      phone: emp.workPhone || emp.phone || "",
      address: emp.address || "",
      city: emp.city || "",
      state: emp.state || "",
      country: emp.country || "India",
      zip: emp.zip || "",
      dob: emp.dob || "",
      qualification: emp.qualification || "",
      experience: emp.experience || "",
      joinDate: emp.joinDate || "",
      contractEndDate: emp.contractEndDate || "",
      monthlySalary: emp.monthlySalary || 0,
      basicSalary: emp.basicSalary || 0,
      hraSalary: emp.hraSalary || 0,
      specialAllowance: emp.specialAllowance || 0,
      panNumber: emp.panNumber || "",
    });
  }

  // Also include any workspace User assigned a Role who doesn't have an Employee row yet
  for (const u of users) {
    if (linkedUserIds.has(u.id)) continue;
    const roleCode = u.role || "EMPLOYEE";
    const nameParts = u.name.trim().split(/\s+/);
    recipients.push({
      key: `user:${u.id}`,
      employeeId: u.employeeId || null,
      userId: u.id,
      empCode: `USR-${u.id.slice(-4).toUpperCase()}`,
      name: u.name,
      firstName: nameParts[0] || u.name,
      lastName: nameParts.length > 1 ? nameParts.slice(1).join(" ") : "",
      role: roleCode,
      roleLabel: roleLabelMap.get(roleCode) || roleCode,
      gender: "",
      maritalStatus: "",
      designation: roleLabelMap.get(roleCode) || roleCode,
      department: "Management & Operations",
      employeeType: "Permanent",
      workType: "On-Site",
      shiftName: "General Shift",
      workLocation: "",
      managerName: "Management",
      email: u.email,
      phone: "",
      address: "",
      city: "",
      state: "",
      country: "India",
      zip: "",
      dob: "",
      qualification: "",
      experience: "",
      joinDate: u.createdAt.toISOString().slice(0, 10),
      contractEndDate: "",
      monthlySalary: 0,
      basicSalary: 0,
      hraSalary: 0,
      specialAllowance: 0,
      panNumber: "",
    });
  }

  const availableRoles = Array.from(roleLabelMap.entries()).map(
    ([roleName, label]) => ({ roleName, label })
  );

  return NextResponse.json({
    organization,
    activeOrganizationId: lhBundle.activeOrganizationId,
    organizations: lhBundle.organizations,
    letterheadConfig: defaultLetterhead.config,
    defaultLetterheadId: defaultLetterhead.id,
    letterheadTemplates,
    templates: tplData.templates,
    hasDeletedBuiltIns: tplData.hasDeletedBuiltIns,
    recipients,
    roles: availableRoles,
  });
}

export async function PUT(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const configAcc = getSubItemAccess(
    ctx.moduleAccess,
    "documents",
    "configuration",
    ctx.role
  );
  if (!ctx.isFullAccess && !canWriteOnRoute(configAcc)) {
    return NextResponse.json(
      {
        error:
          "Read & Write access on Documents Configuration is required to save letterhead settings.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const action = typeof body.action === "string" ? body.action.trim() : "";

    if (action === "SET_DEFAULT_LETTERHEAD") {
      const targetId = String(body.letterheadId || "").trim();
      if (!targetId) {
        return NextResponse.json(
          { error: "letterheadId is required." },
          { status: 400 }
        );
      }
      const result = await setDefaultLetterheadTemplate(targetId);
      return NextResponse.json({
        ok: true,
        letterheadConfig: result.defaultTemplate.config,
        defaultLetterheadId: result.defaultTemplate.id,
        letterheadTemplates: result.templates,
      });
    }

    if (action === "DUPLICATE_LETTERHEAD") {
      const sourceId = String(body.letterheadId || "").trim();
      if (!sourceId) {
        return NextResponse.json(
          { error: "letterheadId is required." },
          { status: 400 }
        );
      }
      const result = await duplicateLetterheadTemplate(
        sourceId,
        typeof body.name === "string" ? body.name : undefined
      );
      return NextResponse.json({
        ok: true,
        createdId: result.created.id,
        letterheadConfig: result.defaultTemplate.config,
        defaultLetterheadId: result.defaultTemplate.id,
        letterheadTemplates: result.templates,
      });
    }

    const incomingConfig = body.letterheadConfig;
    if (!incomingConfig || typeof incomingConfig !== "object") {
      return NextResponse.json(
        { error: "Valid letterheadConfig object is required." },
        { status: 400 }
      );
    }

    const result = await saveLetterheadTemplate({
      letterheadId:
        typeof body.letterheadId === "string" ? body.letterheadId : undefined,
      name: typeof body.name === "string" ? body.name : undefined,
      description:
        typeof body.description === "string" ? body.description : undefined,
      organizationId:
        body.organizationId !== undefined
          ? body.organizationId
            ? String(body.organizationId).trim()
            : null
          : undefined,
      isDefault:
        typeof body.isDefault === "boolean" ? body.isDefault : undefined,
      saveAsNew: Boolean(body.saveAsNew),
      config: incomingConfig,
    });

    return NextResponse.json({
      ok: true,
      savedId: result.saved.id,
      letterheadConfig: result.defaultTemplate.config,
      defaultLetterheadId: result.defaultTemplate.id,
      letterheadTemplates: result.templates,
    });
  } catch (err) {
    if (err instanceof LetterheadStoreError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status }
      );
    }
    throw err;
  }
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const configAcc = getSubItemAccess(
    ctx.moduleAccess,
    "documents",
    "configuration",
    ctx.role
  );
  if (!ctx.isFullAccess && !canWriteOnRoute(configAcc)) {
    return NextResponse.json(
      {
        error:
          "Read & Write access on Documents Configuration is required to manage templates.",
      },
      { status: 403 }
    );
  }

  const body = await req.json();

  if (body.action === "RESTORE_BUILTINS") {
    const allRows = await prisma.hrRecord.findMany({
      where: { module: "DOCUMENTS", category: "DOC_TEMPLATE" },
    });
    for (const r of allRows) {
      try {
        const meta = JSON.parse(r.metaJson || "{}");
        if (meta.deleted) {
          await prisma.hrRecord.delete({ where: { id: r.id } });
        }
      } catch {}
    }
    const refreshed = await loadMergedTemplates();
    return NextResponse.json({
      ok: true,
      templates: refreshed.templates,
      hasDeletedBuiltIns: refreshed.hasDeletedBuiltIns,
    });
  }

  const tpl = body.template as Partial<DocumentTemplate> | undefined;
  if (!tpl || !String(tpl.name || "").trim() || !String(tpl.body || "").trim()) {
    return NextResponse.json(
      { error: "Template name and template body are required." },
      { status: 400 }
    );
  }

  const cleanName = String(tpl.name).trim();
  const cleanBadge = String(tpl.badge || "Custom Template").trim();
  const cleanTitle =
    String(tpl.documentTitle || cleanName).trim() || cleanName.toUpperCase();
  const targetId = tpl.id ? String(tpl.id).trim() : "";

  const isBuiltInId = DEFAULT_DOCUMENT_TEMPLATES.some((d) => d.id === targetId);

  const payload: DocumentTemplate = {
    id: targetId || `custom_${Date.now()}`,
    name: cleanName,
    badge: cleanBadge,
    vaultCategory: (tpl.vaultCategory as DocumentCategoryKey) || "OTHER_DOC",
    documentTitle: cleanTitle,
    subjectLine: String(tpl.subjectLine ?? "").trim(),
    refPrefix: String(tpl.refPrefix || "HR/DOC").trim(),
    showRecipientBlock: Boolean(tpl.showRecipientBlock ?? true),
    showCandidateAcceptance: Boolean(
      tpl.showCandidateAcceptance || tpl.allowRecipientESign
    ),
    allowRecipientESign: Boolean(tpl.allowRecipientESign ?? false),
    allowedESignRoles: Array.isArray(tpl.allowedESignRoles)
      ? tpl.allowedESignRoles.map((r) => String(r).trim()).filter(Boolean)
      : [],
    acceptanceLabel:
      String(tpl.acceptanceLabel || "Accepted & Signed By Recipient").trim(),
    headingStyle: normalizeHeadingStyle(tpl.headingStyle),
    letterheadId: tpl.letterheadId ? String(tpl.letterheadId).trim() : "",
    showSignatoryBlock: tpl.showSignatoryBlock !== false,
    signatureId: tpl.signatureId ? String(tpl.signatureId) : "",
    stampId: tpl.stampId ? String(tpl.stampId) : "",
    customFields: Array.isArray(tpl.customFields) ? tpl.customFields : [],
    body: String(tpl.body),
    isSystem: isBuiltInId,
  };

  if (isBuiltInId) {
    const allRows = await prisma.hrRecord.findMany({
      where: { module: "DOCUMENTS", category: "DOC_TEMPLATE" },
    });
    const existingOverride = allRows.find((r) => {
      try {
        return JSON.parse(r.metaJson || "{}").id === targetId;
      } catch {
        return false;
      }
    });
    if (existingOverride) {
      await prisma.hrRecord.update({
        where: { id: existingOverride.id },
        data: {
          title: cleanName,
          subtitle: cleanBadge,
          metaJson: JSON.stringify(payload),
        },
      });
    } else {
      await prisma.hrRecord.create({
        data: {
          module: "DOCUMENTS",
          category: "DOC_TEMPLATE",
          title: cleanName,
          subtitle: cleanBadge,
          status: "ACTIVE",
          metaJson: JSON.stringify(payload),
        },
      });
    }
  } else if (targetId) {
    const existingCustom = await prisma.hrRecord.findUnique({
      where: { id: targetId },
    });
    if (existingCustom && existingCustom.category === "DOC_TEMPLATE") {
      payload.id = existingCustom.id;
      await prisma.hrRecord.update({
        where: { id: existingCustom.id },
        data: {
          title: cleanName,
          subtitle: cleanBadge,
          metaJson: JSON.stringify(payload),
        },
      });
    } else {
      const created = await prisma.hrRecord.create({
        data: {
          module: "DOCUMENTS",
          category: "DOC_TEMPLATE",
          title: cleanName,
          subtitle: cleanBadge,
          status: "ACTIVE",
          metaJson: JSON.stringify(payload),
        },
      });
      payload.id = created.id;
      await prisma.hrRecord.update({
        where: { id: created.id },
        data: { metaJson: JSON.stringify(payload) },
      });
    }
  } else {
    const created = await prisma.hrRecord.create({
      data: {
        module: "DOCUMENTS",
        category: "DOC_TEMPLATE",
        title: cleanName,
        subtitle: cleanBadge,
        status: "ACTIVE",
        metaJson: JSON.stringify(payload),
      },
    });
    payload.id = created.id;
    await prisma.hrRecord.update({
      where: { id: created.id },
      data: { metaJson: JSON.stringify(payload) },
    });
  }

  const refreshed = await loadMergedTemplates();
  return NextResponse.json({
    ok: true,
    savedId: payload.id,
    templates: refreshed.templates,
    hasDeletedBuiltIns: refreshed.hasDeletedBuiltIns,
  });
}

export async function DELETE(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const configAcc = getSubItemAccess(
    ctx.moduleAccess,
    "documents",
    "configuration",
    ctx.role
  );
  if (!ctx.isFullAccess && !canWriteOnRoute(configAcc)) {
    return NextResponse.json(
      {
        error:
          "Read & Write access on Documents Configuration is required to delete templates.",
      },
      { status: 403 }
    );
  }

  const letterheadId = req.nextUrl.searchParams.get("letterheadId") || "";
  if (letterheadId) {
    try {
      const result = await deleteLetterheadTemplate(letterheadId);
      return NextResponse.json({
        ok: true,
        letterheadConfig: result.defaultTemplate.config,
        defaultLetterheadId: result.defaultTemplate.id,
        letterheadTemplates: result.templates,
      });
    } catch (err) {
      if (err instanceof LetterheadStoreError) {
        return NextResponse.json(
          { error: err.message },
          { status: err.status }
        );
      }
      throw err;
    }
  }

  const templateId = req.nextUrl.searchParams.get("templateId") || "";
  const mode = req.nextUrl.searchParams.get("mode") || "delete"; // "delete" | "reset"
  if (!templateId) {
    return NextResponse.json(
      { error: "templateId is required." },
      { status: 400 }
    );
  }

  const isBuiltIn = DEFAULT_DOCUMENT_TEMPLATES.some((d) => d.id === templateId);

  if (isBuiltIn) {
    const allRows = await prisma.hrRecord.findMany({
      where: { module: "DOCUMENTS", category: "DOC_TEMPLATE" },
    });
    const existingOverride = allRows.find((r) => {
      try {
        return JSON.parse(r.metaJson || "{}").id === templateId;
      } catch {
        return false;
      }
    });

    if (mode === "reset") {
      if (existingOverride) {
        await prisma.hrRecord.delete({ where: { id: existingOverride.id } });
      }
    } else {
      const tombstone = JSON.stringify({ id: templateId, deleted: true });
      if (existingOverride) {
        await prisma.hrRecord.update({
          where: { id: existingOverride.id },
          data: { metaJson: tombstone },
        });
      } else {
        await prisma.hrRecord.create({
          data: {
            module: "DOCUMENTS",
            category: "DOC_TEMPLATE",
            title: templateId,
            status: "DELETED",
            metaJson: tombstone,
          },
        });
      }
    }
  } else {
    await prisma.hrRecord.deleteMany({
      where: {
        id: templateId,
        module: "DOCUMENTS",
        category: "DOC_TEMPLATE",
      },
    });
  }

  const refreshed = await loadMergedTemplates();
  return NextResponse.json({
    ok: true,
    templates: refreshed.templates,
    hasDeletedBuiltIns: refreshed.hasDeletedBuiltIns,
  });
}
