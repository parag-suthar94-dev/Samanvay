import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrapped } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import {
  ACTIVE_ORG_COOKIE,
  getActiveOrganizationContext,
} from "@/lib/organization-store";
import { isSystemAdminRole } from "@/lib/rbac";

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const organizationId = String(body.organizationId || "").trim();
    if (!organizationId) {
      return NextResponse.json(
        { error: "Organization ID is required." },
        { status: 400 }
      );
    }

    const orgCtx = await getActiveOrganizationContext({ userId: session.id });
    const existsAnywhere = orgCtx.allOrganizations.some(
      (o) => o.id === organizationId
    );
    if (!existsAnywhere) {
      return NextResponse.json(
        { error: "Organization not found." },
        { status: 404 }
      );
    }

    const selected = orgCtx.organizations.find((o) => o.id === organizationId);
    if (!selected) {
      return NextResponse.json(
        { error: "You do not have access to this organization." },
        { status: 403 }
      );
    }

    if (!isSystemAdminRole(session.role) && orgCtx.organizations.length <= 1) {
      return NextResponse.json(
        {
          error:
            "Organization switching is only enabled when multiple organizations are assigned to your account.",
        },
        { status: 403 }
      );
    }

    const res = NextResponse.json({
      ok: true,
      activeOrganizationId: selected.id,
      organization: selected,
      organizations: orgCtx.organizations,
    });

    res.cookies.set(ACTIVE_ORG_COOKIE, selected.id, {
      path: "/",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
    });

    return res;
  } catch (err) {
    console.error("POST /api/organization/switch error:", err);
    return NextResponse.json(
      { error: "Failed to switch active organization." },
      { status: 500 }
    );
  }
}
