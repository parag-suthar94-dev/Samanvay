import { prisma } from "@/lib/prisma";
import { getActiveOrganizationContext } from "@/lib/organization-store";
import {
  parseLetterheadConfig,
  resolveDefaultLetterheadItem,
  type LetterheadConfig,
  type LetterheadTemplateItem,
  type OrganizationIdentity,
} from "@/lib/document-studio";

export class LetterheadStoreError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "LetterheadStoreError";
    this.status = status;
  }
}

interface StoredLetterheadMeta {
  name?: string;
  description?: string;
  organizationId?: string | null;
  isDefault?: boolean;
  config?: Partial<LetterheadConfig>;
}

export async function loadOrganizationIdentity(
  orgId?: string
): Promise<OrganizationIdentity> {
  const orgCtx = await getActiveOrganizationContext({ explicitOrgId: orgId });
  const org = orgCtx.activeOrganization;

  return {
    brandName: org.brandName || "OpsPulse",
    companyName: org.companyName || "OpsPulse Enterprises Pvt. Ltd.",
    companyTagline: org.companyTagline || "",
    companyAddress: org.companyAddress || "",
    companyLogo: org.companyLogo || null,
    companyEmail: org.companyEmail || "",
    companyPhone: org.companyPhone || "",
    companyWebsite: org.companyWebsite || "",
    companyTaxId: org.companyTaxId || "",
    companyNameColor: org.payslipConfig.companyNameColor,
    taglineColor: org.payslipConfig.taglineColor,
  };
}

async function syncLegacyLetterheadConfigRow(config: LetterheadConfig) {
  const existing = await prisma.hrRecord.findFirst({
    where: { module: "DOCUMENTS", category: "LETTERHEAD_CONFIG" },
    orderBy: { updatedAt: "desc" },
  });
  const payload = JSON.stringify(config);

  if (existing) {
    await prisma.hrRecord.update({
      where: { id: existing.id },
      data: {
        title: "Workspace Letterhead Configuration",
        metaJson: payload,
      },
    });
  } else {
    await prisma.hrRecord.create({
      data: {
        module: "DOCUMENTS",
        category: "LETTERHEAD_CONFIG",
        title: "Workspace Letterhead Configuration",
        status: "ACTIVE",
        metaJson: payload,
      },
    });
  }
}

function serializeMeta(
  name: string,
  description: string,
  isDefault: boolean,
  config: LetterheadConfig,
  organizationId?: string | null
): string {
  return JSON.stringify({
    name,
    description,
    organizationId: organizationId ? organizationId.trim() || null : null,
    isDefault,
    config,
  });
}

function parseTemplateRow(
  row: { id: string; title: string; metaJson: string | null; updatedAt: Date },
  organization: OrganizationIdentity
): { item: LetterheadTemplateItem; rawConfigPresent: boolean } {
  let meta: StoredLetterheadMeta = {};
  try {
    meta = JSON.parse(row.metaJson || "{}") as StoredLetterheadMeta;
  } catch {
    meta = {};
  }

  const rawCfg =
    meta.config && typeof meta.config === "object" ? meta.config : undefined;
  const config = parseLetterheadConfig(
    rawCfg ? JSON.stringify(rawCfg) : undefined,
    organization
  );

  return {
    item: {
      id: row.id,
      name: (meta.name || row.title || "Organization Letterhead").trim(),
      description: typeof meta.description === "string" ? meta.description : "",
      organizationId:
        typeof meta.organizationId === "string" && meta.organizationId.trim()
          ? meta.organizationId.trim()
          : null,
      isDefault: Boolean(meta.isDefault),
      config,
      updatedAt: row.updatedAt.toISOString(),
    },
    rawConfigPresent: Boolean(rawCfg),
  };
}

export async function loadLetterheadTemplates(
  orgOrOpts?:
    | OrganizationIdentity
    | { org?: OrganizationIdentity; explicitOrgId?: string | null }
) {
  const explicitOrgId =
    orgOrOpts && typeof orgOrOpts === "object" && "explicitOrgId" in orgOrOpts
      ? orgOrOpts.explicitOrgId?.trim() || undefined
      : undefined;
  const explicitIdentity =
    orgOrOpts && typeof orgOrOpts === "object" && "brandName" in orgOrOpts
      ? orgOrOpts
      : orgOrOpts && typeof orgOrOpts === "object" && "org" in orgOrOpts
      ? orgOrOpts.org
      : undefined;

  const orgCtx = await getActiveOrganizationContext({ explicitOrgId });
  const targetOrgId = explicitOrgId || orgCtx.activeOrganizationId;
  const orgRow = orgCtx.activeOrganization;
  const organization: OrganizationIdentity = explicitIdentity || {
    brandName: orgRow.brandName || "OpsPulse",
    companyName: orgRow.companyName || "OpsPulse Enterprises Pvt. Ltd.",
    companyTagline: orgRow.companyTagline || "",
    companyAddress: orgRow.companyAddress || "",
    companyLogo: orgRow.companyLogo || null,
    companyEmail: orgRow.companyEmail || "",
    companyPhone: orgRow.companyPhone || "",
    companyWebsite: orgRow.companyWebsite || "",
    companyTaxId: orgRow.companyTaxId || "",
    companyNameColor: orgRow.payslipConfig.companyNameColor,
    taglineColor: orgRow.payslipConfig.taglineColor,
  };

  const validOrgIds = new Set(orgCtx.allOrganizations.map((o) => o.id));

  let rows = await prisma.hrRecord.findMany({
    where: { module: "DOCUMENTS", category: "LETTERHEAD_TEMPLATE" },
    orderBy: { createdAt: "asc" },
  });

  if (rows.length === 0) {
    const legacyRow = await prisma.hrRecord.findFirst({
      where: { module: "DOCUMENTS", category: "LETTERHEAD_CONFIG" },
      orderBy: { updatedAt: "desc" },
    });
    const migratedConfig = parseLetterheadConfig(
      legacyRow?.metaJson,
      organization
    );
    const created = await prisma.hrRecord.create({
      data: {
        module: "DOCUMENTS",
        category: "LETTERHEAD_TEMPLATE",
        title: "Primary Organization Letterhead",
        status: "DEFAULT",
        metaJson: serializeMeta(
          "Primary Organization Letterhead",
          "Default organization letterhead configuration.",
          true,
          migratedConfig,
          null
        ),
      },
    });
    rows = [created];
  }

  const parsed = rows.map((row) => {
    const res = parseTemplateRow(row, organization);
    let staleOrgId = false;
    if (res.item.organizationId && !validOrgIds.has(res.item.organizationId)) {
      res.item.organizationId = null;
      staleOrgId = true;
    }
    return { row, ...res, staleOrgId };
  });

  // Enforce at most one default per organization scope (and one within global fallback if present).
  const byScope = new Map<string, typeof parsed>();
  for (const entry of parsed) {
    const scopeKey = entry.item.organizationId || "__GLOBAL__";
    const list = byScope.get(scopeKey) || [];
    list.push(entry);
    byScope.set(scopeKey, list);
  }

  const desiredDefaultIds = new Set<string>();
  for (const [scopeKey, entries] of byScope.entries()) {
    const defs = entries.filter((e) => e.item.isDefault);
    if (defs.length === 1) {
      desiredDefaultIds.add(defs[0].item.id);
    } else if (defs.length > 1) {
      const latest = [...defs].sort(
        (a, b) => b.row.updatedAt.getTime() - a.row.updatedAt.getTime()
      )[0];
      desiredDefaultIds.add(latest.item.id);
    } else if (scopeKey !== "__GLOBAL__" && entries.length > 0) {
      desiredDefaultIds.add(entries[0].item.id);
    }
  }

  if (desiredDefaultIds.size === 0 && parsed.length > 0) {
    const globalEntries = byScope.get("__GLOBAL__");
    desiredDefaultIds.add((globalEntries?.[0] || parsed[0]).item.id);
  }

  const fixes: Promise<unknown>[] = [];
  for (const entry of parsed) {
    const shouldBeDefault = desiredDefaultIds.has(entry.item.id);
    if (
      entry.item.isDefault !== shouldBeDefault ||
      !entry.rawConfigPresent ||
      entry.staleOrgId
    ) {
      entry.item.isDefault = shouldBeDefault;
      fixes.push(
        prisma.hrRecord.update({
          where: { id: entry.item.id },
          data: {
            title: entry.item.name,
            status: shouldBeDefault ? "DEFAULT" : "ACTIVE",
            metaJson: serializeMeta(
              entry.item.name,
              entry.item.description || "",
              shouldBeDefault,
              entry.item.config,
              entry.item.organizationId || null
            ),
          },
        })
      );
    }
  }
  if (fixes.length > 0) {
    await Promise.all(fixes);
  }

  const rawTemplates = parsed.map((p) => p.item);
  const resolvedDef =
    resolveDefaultLetterheadItem(rawTemplates, targetOrgId) || rawTemplates[0];
  const templates: LetterheadTemplateItem[] = rawTemplates.map((t) => ({
    ...t,
    isActiveOrgDefault: t.id === resolvedDef.id,
  }));
  const defaultTemplate =
    templates.find((t) => t.id === resolvedDef.id) || templates[0];

  return {
    organization,
    activeOrganizationId: targetOrgId,
    organizations: orgCtx.organizations,
    templates,
    defaultTemplate,
  };
}

export async function resolveLetterheadByIdOrDefault(
  letterheadId?: string | null,
  org?: OrganizationIdentity,
  explicitOrgId?: string | null
) {
  const { organization, templates, defaultTemplate, activeOrganizationId } =
    await loadLetterheadTemplates({ org, explicitOrgId });
  const cleanId = (letterheadId || "").trim();
  const matched = cleanId
    ? templates.find((t) => t.id === cleanId)
    : undefined;
  return {
    organization,
    activeOrganizationId,
    template: matched || defaultTemplate,
    defaultTemplate,
    templates,
    matchedRequested: Boolean(matched),
  };
}

export async function saveLetterheadTemplate(params: {
  letterheadId?: string;
  name?: string;
  description?: string;
  organizationId?: string | null;
  isDefault?: boolean;
  saveAsNew?: boolean;
  config: LetterheadConfig;
}) {
  const { organization, organizations, templates } =
    await loadLetterheadTemplates();
  const validOrgIds = new Set(organizations.map((o) => o.id));

  const requestedId = (params.letterheadId || "").trim();
  const isNewRequest =
    Boolean(params.saveAsNew) || !requestedId || requestedId === "__NEW__";

  let nextOrgId: string | null = null;
  if (params.organizationId !== undefined) {
    const cleanOrg = params.organizationId
      ? String(params.organizationId).trim()
      : "";
    nextOrgId = cleanOrg && validOrgIds.has(cleanOrg) ? cleanOrg : null;
  } else if (!isNewRequest) {
    const existingRow = templates.find((t) => t.id === requestedId);
    nextOrgId = existingRow?.organizationId || null;
  }

  const targetOrgIdentity = nextOrgId
    ? await loadOrganizationIdentity(nextOrgId)
    : organization;

  const normalizedConfig = parseLetterheadConfig(
    JSON.stringify(params.config),
    targetOrgIdentity
  );

  if (isNewRequest) {
    const cleanName =
      (params.name || "").trim() ||
      `Letterhead Template ${templates.length + 1}`;
    const cleanDesc = (params.description || "").trim();
    const sameScopeTemplates = templates.filter(
      (t) => (t.organizationId || null) === nextOrgId
    );
    const shouldBeDefault =
      templates.length === 0
        ? true
        : nextOrgId !== null && sameScopeTemplates.length === 0
        ? params.isDefault !== false
        : Boolean(params.isDefault);

    if (shouldBeDefault) {
      await Promise.all(
        sameScopeTemplates
          .filter((t) => t.isDefault)
          .map((t) =>
            prisma.hrRecord.update({
              where: { id: t.id },
              data: {
                status: "ACTIVE",
                metaJson: serializeMeta(
                  t.name,
                  t.description || "",
                  false,
                  t.config,
                  t.organizationId || null
                ),
              },
            })
          )
      );
    }

    const created = await prisma.hrRecord.create({
      data: {
        module: "DOCUMENTS",
        category: "LETTERHEAD_TEMPLATE",
        title: cleanName,
        status: shouldBeDefault ? "DEFAULT" : "ACTIVE",
        metaJson: serializeMeta(
          cleanName,
          cleanDesc,
          shouldBeDefault,
          normalizedConfig,
          nextOrgId
        ),
      },
    });

    if (shouldBeDefault && !nextOrgId) {
      await syncLegacyLetterheadConfigRow(normalizedConfig);
    }

    const refreshed = await loadLetterheadTemplates();
    const saved =
      refreshed.templates.find((t) => t.id === created.id) ||
      refreshed.defaultTemplate;

    return {
      ...refreshed,
      saved,
    };
  }

  const existing = templates.find((t) => t.id === requestedId);
  if (!existing) {
    throw new LetterheadStoreError("Letterhead template not found.", 404);
  }

  const cleanName = (params.name || "").trim() || existing.name;
  const cleanDesc =
    typeof params.description === "string"
      ? params.description.trim()
      : existing.description || "";

  let nextIsDefault = existing.isDefault;
  if (typeof params.isDefault === "boolean") {
    nextIsDefault = params.isDefault;
  }

  // Clear other defaults ONLY within the same organization scope.
  if (nextIsDefault) {
    await Promise.all(
      templates
        .filter(
          (t) =>
            t.id !== existing.id &&
            t.isDefault &&
            (t.organizationId || null) === nextOrgId
        )
        .map((t) =>
          prisma.hrRecord.update({
            where: { id: t.id },
            data: {
              status: "ACTIVE",
              metaJson: serializeMeta(
                t.name,
                t.description || "",
                false,
                t.config,
                t.organizationId || null
              ),
            },
          })
        )
    );
  }

  await prisma.hrRecord.update({
    where: { id: existing.id },
    data: {
      title: cleanName,
      status: nextIsDefault ? "DEFAULT" : "ACTIVE",
      metaJson: serializeMeta(
        cleanName,
        cleanDesc,
        nextIsDefault,
        normalizedConfig,
        nextOrgId
      ),
    },
  });

  if (nextIsDefault && !nextOrgId) {
    await syncLegacyLetterheadConfigRow(normalizedConfig);
  }

  const refreshed = await loadLetterheadTemplates();
  const saved =
    refreshed.templates.find((t) => t.id === existing.id) ||
    refreshed.defaultTemplate;

  return {
    ...refreshed,
    saved,
  };
}

export async function setDefaultLetterheadTemplate(letterheadId: string) {
  const { templates } = await loadLetterheadTemplates();
  const target = templates.find((t) => t.id === letterheadId);
  if (!target) {
    throw new LetterheadStoreError("Letterhead template not found.", 404);
  }

  const scopeOrgId = target.organizationId || null;

  await Promise.all(
    templates
      .filter((t) => (t.organizationId || null) === scopeOrgId)
      .filter((t) => t.isDefault !== (t.id === letterheadId))
      .map((t) => {
        const nextDef = t.id === letterheadId;
        return prisma.hrRecord.update({
          where: { id: t.id },
          data: {
            status: nextDef ? "DEFAULT" : "ACTIVE",
            metaJson: serializeMeta(
              t.name,
              t.description || "",
              nextDef,
              t.config,
              t.organizationId || null
            ),
          },
        });
      })
  );

  if (!scopeOrgId) {
    await syncLegacyLetterheadConfigRow(target.config);
  }

  return loadLetterheadTemplates();
}

export async function duplicateLetterheadTemplate(
  letterheadId: string,
  customName?: string
) {
  const { templates } = await loadLetterheadTemplates();
  const source = templates.find((t) => t.id === letterheadId);
  if (!source) {
    throw new LetterheadStoreError("Letterhead template not found.", 404);
  }

  const baseName = customName?.trim() || `${source.name} (Copy)`;
  const created = await prisma.hrRecord.create({
    data: {
      module: "DOCUMENTS",
      category: "LETTERHEAD_TEMPLATE",
      title: baseName,
      status: "ACTIVE",
      metaJson: serializeMeta(
        baseName,
        source.description || "",
        false,
        source.config,
        source.organizationId || null
      ),
    },
  });

  const refreshed = await loadLetterheadTemplates();
  const duplicated =
    refreshed.templates.find((t) => t.id === created.id) ||
    refreshed.templates[refreshed.templates.length - 1];

  return {
    ...refreshed,
    created: duplicated,
  };
}

export async function deleteLetterheadTemplate(letterheadId: string) {
  const { templates } = await loadLetterheadTemplates();
  const target = templates.find((t) => t.id === letterheadId);
  if (!target) {
    throw new LetterheadStoreError("Letterhead template not found.", 404);
  }
  if (templates.length <= 1) {
    throw new LetterheadStoreError(
      "Cannot delete the last remaining letterhead template. Every workspace requires at least one letterhead.",
      400
    );
  }

  await prisma.hrRecord.delete({ where: { id: target.id } });

  if (target.isDefault) {
    const scopeOrgId = target.organizationId || null;
    const nextPrimary =
      templates.find(
        (t) => t.id !== target.id && (t.organizationId || null) === scopeOrgId
      ) || templates.find((t) => t.id !== target.id);
    if (nextPrimary) {
      await prisma.hrRecord.update({
        where: { id: nextPrimary.id },
        data: {
          status: "DEFAULT",
          metaJson: serializeMeta(
            nextPrimary.name,
            nextPrimary.description || "",
            true,
            nextPrimary.config,
            nextPrimary.organizationId || null
          ),
        },
      });
      if (!nextPrimary.organizationId) {
        await syncLegacyLetterheadConfigRow(nextPrimary.config);
      }
    }
  }

  return loadLetterheadTemplates();
}
