import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import {
  ACTIVE_ORG_COOKIE,
  createOrganization,
  deleteOrganization,
  duplicateOrganization,
  getActiveOrganizationContext,
  normalizeOrganizationContacts,
  OrganizationStoreError,
  parseOrganizationContacts,
  setDefaultOrganization,
  updateOrganization,
} from "@/lib/organization-store";
import { parsePayslipConfig } from "@/lib/payslip-config";
import { parsePortalThemeConfig } from "@/lib/portal-theme";
import { isSystemAdminRole } from "@/lib/rbac";
import {
  createChangeApprovalRequest,
  getAccessContext,
} from "@/lib/server-access";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const requestedId = req.nextUrl.searchParams.get("id");
  const session = await getSessionUser();
  const orgCtx = await getActiveOrganizationContext({
    explicitOrgId: requestedId,
    userId: session?.id,
  });

  if (session && requestedId) {
    if (!orgCtx.explicitOrgExists) {
      return NextResponse.json(
        { error: "Organization not found." },
        { status: 404 }
      );
    }
    if (!orgCtx.explicitOrgAllowed) {
      return NextResponse.json(
        { error: "You do not have access to this organization." },
        { status: 403 }
      );
    }
  }

  if (!session) {
    // Public safe branding for Login & Invite screens
    const active = orgCtx.activeOrganization;
    return NextResponse.json({
      id: active.id,
      isDefault: active.isDefault,
      brandName: active.brandName,
      companyName: active.companyName,
      companyTagline: active.companyTagline,
      companyLogo: active.companyLogo,
      portalTheme: active.portalTheme,
      payslipConfig: {
        sidebarTitleSource: active.payslipConfig.sidebarTitleSource,
        showSidebarTagline: active.payslipConfig.showSidebarTagline,
        faviconSource: active.payslipConfig.faviconSource,
        customFaviconUrl: active.payslipConfig.customFaviconUrl,
        brandNameColor: active.payslipConfig.brandNameColor,
        companyNameColor: active.payslipConfig.companyNameColor,
        taglineColor: active.payslipConfig.taglineColor,
      },
      activeOrganizationId: orgCtx.activeOrganizationId,
      organizations: orgCtx.organizations.map((o) => ({
        id: o.id,
        isDefault: o.isDefault,
        brandName: o.brandName,
        companyName: o.companyName,
        companyTagline: o.companyTagline,
        companyLogo: o.companyLogo,
        portalTheme: o.portalTheme,
        payslipConfig: {
          sidebarTitleSource: o.payslipConfig.sidebarTitleSource,
          showSidebarTagline: o.payslipConfig.showSidebarTagline,
          faviconSource: o.payslipConfig.faviconSource,
          customFaviconUrl: o.payslipConfig.customFaviconUrl,
          brandNameColor: o.payslipConfig.brandNameColor,
          companyNameColor: o.payslipConfig.companyNameColor,
          taglineColor: o.payslipConfig.taglineColor,
        },
      })),
    });
  }

  const [emps, users] = await Promise.all([
    prisma.employee.findMany({
      where: { isActive: true },
      select: { organizationId: true, company: true },
    }),
    prisma.user.findMany({
      select: { organizationId: true },
    }),
  ]);

  const enrichedOrgs = orgCtx.organizations.map((org) => {
    const companyLower = org.companyName.trim().toLowerCase();
    const brandLower = org.brandName.trim().toLowerCase();
    const employeeCount = emps.filter((e) => {
      if (e.organizationId) return e.organizationId === org.id;
      const empComp = (e.company || "").trim().toLowerCase();
      if (empComp) return empComp === companyLower || empComp === brandLower;
      return org.isDefault;
    }).length;
    const userCount = users.filter((u) => u.organizationId === org.id).length;
    return {
      ...org,
      employeeCount,
      userCount,
    };
  });

  const active = orgCtx.activeOrganization;
  return NextResponse.json({
    id: active.id,
    isDefault: active.isDefault,
    brandName: active.brandName,
    companyName: active.companyName,
    companyTagline: active.companyTagline,
    companyAddress: active.companyAddress,
    companyLogo: active.companyLogo,
    companyEmail: active.companyEmail,
    companyPhone: active.companyPhone,
    companyWebsite: active.companyWebsite,
    companyTaxId: active.companyTaxId,
    companyGstin: active.companyGstin,
    companyTan: active.companyTan,
    companyCin: active.companyCin,
    companyContacts: active.companyContacts,
    payslipConfig: active.payslipConfig,
    portalTheme: active.portalTheme,
    activeOrganizationId: orgCtx.activeOrganizationId,
    organizations: enrichedOrgs,
  });
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSystemAdminRole(ctx.role)) {
    return NextResponse.json(
      { error: "Only Admin can create new organizations." },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const created = await createOrganization(body);

    const res = NextResponse.json(
      {
        ok: true,
        organization: created.organization,
        organizations: created.organizations,
        activeOrganizationId: created.activeOrganizationId,
      },
      { status: 201 }
    );

    if (body.switchActive !== false) {
      res.cookies.set(ACTIVE_ORG_COOKIE, created.organization.id, {
        path: "/",
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 365,
      });
    }

    return res;
  } catch (err) {
    if (err instanceof OrganizationStoreError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("POST /api/organization error:", err);
    return NextResponse.json(
      { error: "Failed to create organization." },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const orgCtx = await getActiveOrganizationContext({ userId: ctx.userId });
    const targetId = body.id
      ? String(body.id).trim()
      : orgCtx.activeOrganizationId;

    if (!isSystemAdminRole(ctx.role)) {
      const existsAnywhere = orgCtx.allOrganizations.some(
        (o) => o.id === targetId
      );
      if (!existsAnywhere) {
        return NextResponse.json(
          { error: "Organization not found." },
          { status: 404 }
        );
      }
      const isAssigned = orgCtx.organizations.some((o) => o.id === targetId);
      if (!isAssigned) {
        return NextResponse.json(
          { error: "You can only edit organizations assigned to you." },
          { status: 403 }
        );
      }
    }

    if (!ctx.isFullAccess) {
      const approvalPatch: Record<string, unknown> = {};
      if (body.brandName !== undefined) {
        approvalPatch.brandName = String(body.brandName).trim() || "Samanvay";
      }
      if (body.companyName !== undefined) {
        approvalPatch.companyName =
          String(body.companyName).trim() || "Samanvay Unified Operations";
      }
      if (body.companyTagline !== undefined) {
        approvalPatch.companyTagline = String(body.companyTagline).trim();
      }
      if (body.companyAddress !== undefined) {
        approvalPatch.companyAddress = String(body.companyAddress);
      }
      if (body.companyLogo !== undefined) {
        approvalPatch.companyLogo = body.companyLogo
          ? String(body.companyLogo)
          : null;
      }
      if (body.companyEmail !== undefined) {
        approvalPatch.companyEmail = String(body.companyEmail).trim();
      }
      if (body.companyPhone !== undefined) {
        approvalPatch.companyPhone = String(body.companyPhone).trim();
      }
      if (body.companyWebsite !== undefined) {
        approvalPatch.companyWebsite = String(body.companyWebsite).trim();
      }
      const hasSeparateTaxInBody =
        body.companyGstin !== undefined ||
        body.companyTan !== undefined ||
        body.companyCin !== undefined;
      if (body.companyGstin !== undefined) {
        approvalPatch.companyGstin = String(body.companyGstin || "")
          .trim()
          .toUpperCase();
      }
      if (body.companyTan !== undefined) {
        approvalPatch.companyTan = String(body.companyTan || "")
          .trim()
          .toUpperCase();
      }
      if (body.companyCin !== undefined) {
        approvalPatch.companyCin = String(body.companyCin || "")
          .trim()
          .toUpperCase();
      }
      if (!hasSeparateTaxInBody && body.companyTaxId !== undefined) {
        approvalPatch.companyTaxId = String(body.companyTaxId || "").trim();
      }
      if (body.companyContacts !== undefined) {
        approvalPatch.companyContacts = normalizeOrganizationContacts(
          body.companyContacts
        );
      } else if (typeof body.companyContactsJson === "string") {
        approvalPatch.companyContactsJson = JSON.stringify(
          parseOrganizationContacts(body.companyContactsJson)
        );
      }
      if (body.payslipConfig !== undefined) {
        approvalPatch.payslipConfigJson = JSON.stringify(
          parsePayslipConfig(JSON.stringify(body.payslipConfig))
        );
      }
      if (body.portalTheme !== undefined) {
        approvalPatch.portalThemeJson = JSON.stringify(
          parsePortalThemeConfig(body.portalTheme as Record<string, unknown>)
        );
      }

      const approval = await createChangeApprovalRequest({
        ctx,
        module: body.payslipConfig !== undefined ? "SALARY_SLIP" : "ORGANIZATION",
        actionType: "UPDATE_ORGANIZATION",
        targetId,
        title:
          body.payslipConfig !== undefined
            ? "Update Payslip Layout & Branding Configuration"
            : "Update Organization Details",
        proposedData: approvalPatch,
      });
      return NextResponse.json(
        {
          ok: true,
          pendingApproval: true,
          approvalId: approval.id,
          message:
            "Your configuration update has been submitted for Admin/Manager approval. Showing last approved settings until approved.",
        },
        { status: 202 }
      );
    }

    const safeBody = isSystemAdminRole(ctx.role)
      ? body
      : { ...body, isDefault: undefined };
    const result = await updateOrganization(targetId, safeBody);
    const refreshedCtx = await getActiveOrganizationContext({
      explicitOrgId: targetId,
      userId: ctx.userId,
    });

    return NextResponse.json({
      ok: true,
      organization: result.organization,
      organizations: refreshedCtx.organizations,
      activeOrganizationId: refreshedCtx.activeOrganizationId,
    });
  } catch (err) {
    if (err instanceof OrganizationStoreError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("PUT /api/organization error:", err);
    return NextResponse.json(
      { error: "Failed to save organization details." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSystemAdminRole(ctx.role)) {
    return NextResponse.json(
      { error: "Only Admin can duplicate organizations or change the default organization." },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const action = String(body.action || "").toUpperCase();
    const id = String(body.id || "").trim();
    if (!id) {
      return NextResponse.json(
        { error: "Organization ID is required." },
        { status: 400 }
      );
    }

    if (action === "SET_DEFAULT") {
      const result = await setDefaultOrganization(id);
      return NextResponse.json({
        ok: true,
        organization: result.organization,
        organizations: result.organizations,
        activeOrganizationId: result.activeOrganizationId,
      });
    }

    if (action === "DUPLICATE") {
      const customCompanyName =
        typeof body.companyName === "string" ? body.companyName : undefined;
      const result = await duplicateOrganization(id, customCompanyName);
      return NextResponse.json({
        ok: true,
        organization: result.organization,
        organizations: result.organizations,
        activeOrganizationId: result.activeOrganizationId,
      });
    }

    return NextResponse.json(
      { error: "Unsupported organization action." },
      { status: 400 }
    );
  } catch (err) {
    if (err instanceof OrganizationStoreError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("PATCH /api/organization error:", err);
    return NextResponse.json(
      { error: "Failed to update organization." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSystemAdminRole(ctx.role)) {
    return NextResponse.json(
      { error: "Only Admin can delete organizations." },
      { status: 403 }
    );
  }

  const id = req.nextUrl.searchParams.get("id")?.trim() || "";
  if (!id) {
    return NextResponse.json(
      { error: "Organization ID is required." },
      { status: 400 }
    );
  }

  try {
    const result = await deleteOrganization(id);
    const res = NextResponse.json({
      ok: true,
      organizations: result.organizations,
      activeOrganizationId: result.activeOrganizationId,
      organization: result.organization,
    });

    const currentCookie = req.cookies.get(ACTIVE_ORG_COOKIE)?.value;
    if (currentCookie === id) {
      res.cookies.set(ACTIVE_ORG_COOKIE, result.activeOrganizationId, {
        path: "/",
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 365,
      });
    }

    return res;
  } catch (err) {
    if (err instanceof OrganizationStoreError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("DELETE /api/organization error:", err);
    return NextResponse.json(
      { error: "Failed to delete organization." },
      { status: 500 }
    );
  }
}
