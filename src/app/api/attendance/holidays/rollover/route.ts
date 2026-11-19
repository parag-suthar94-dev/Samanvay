import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrapped } from "@/lib/prisma";
import {
  createChangeApprovalRequest,
  getAccessContext,
} from "@/lib/server-access";
import {
  canWriteAllOnRoute,
  canWriteOnRoute,
  getSubItemAccess,
} from "@/lib/rbac";
import {
  executeManualHolidayRollover,
  getYearRolloverPreview,
  setAutoSyncHolidayFlag,
} from "@/lib/holiday-rollover";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const pubHolAccess = getSubItemAccess(
    ctx.moduleAccess,
    "holidays",
    "public-holidays",
    ctx.role
  );
  const holCfgAccess = getSubItemAccess(
    ctx.moduleAccess,
    "holidays",
    "configuration",
    ctx.role
  );
  const attCfgAccess = getSubItemAccess(
    ctx.moduleAccess,
    "attendance",
    "configuration",
    ctx.role
  );

  if (
    !ctx.isFullAccess &&
    !canWriteOnRoute(pubHolAccess) &&
    !canWriteOnRoute(holCfgAccess) &&
    !canWriteOnRoute(attCfgAccess)
  ) {
    return NextResponse.json(
      { error: "Forbidden: Holiday rollover preview requires edit access." },
      { status: 403 }
    );
  }

  const rawYear = Number(req.nextUrl.searchParams.get("targetYear"));
  const targetYear =
    Number.isFinite(rawYear) && rawYear >= 2000 && rawYear <= 2100
      ? Math.round(rawYear)
      : new Date().getFullYear() + 1;

  const data = await getYearRolloverPreview(targetYear);
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const pubHolAccess = getSubItemAccess(
      ctx.moduleAccess,
      "holidays",
      "public-holidays",
      ctx.role
    );
    const holCfgAccess = getSubItemAccess(
      ctx.moduleAccess,
      "holidays",
      "configuration",
      ctx.role
    );
    const attCfgAccess = getSubItemAccess(
      ctx.moduleAccess,
      "attendance",
      "configuration",
      ctx.role
    );

    if (
      !ctx.isFullAccess &&
      !canWriteOnRoute(pubHolAccess) &&
      !canWriteOnRoute(holCfgAccess) &&
      !canWriteOnRoute(attCfgAccess)
    ) {
      return NextResponse.json(
        {
          error:
            "Read & Request and Read-Only roles cannot modify yearly holiday rollover.",
        },
        { status: 403 }
      );
    }

    const canDirectWrite =
      ctx.isFullAccess ||
      canWriteAllOnRoute(pubHolAccess) ||
      canWriteAllOnRoute(holCfgAccess) ||
      canWriteAllOnRoute(attCfgAccess);

    const body = await req.json();
    const action = String(body.action || "").toUpperCase();

    if (action === "TOGGLE_AUTO_SYNC") {
      const enabled = Boolean(body.enabled);
      if (!canDirectWrite) {
        const approval = await createChangeApprovalRequest({
          ctx,
          module: "CONFIGURATION",
          actionType: "UPDATE_SETTINGS",
          title: `${enabled ? "Enable" : "Disable"} Jan 1st auto holiday rollover`,
          proposedData: { autoSyncYearlyHolidays: enabled },
        });
        return NextResponse.json(
          {
            pendingApproval: true,
            approvalId: approval.id,
            message:
              "Auto-rollover toggle change submitted for Admin/Manager approval.",
          },
          { status: 202 }
        );
      }

      await setAutoSyncHolidayFlag(enabled);
      return NextResponse.json({
        success: true,
        autoSyncEnabled: enabled,
      });
    }

    if (action === "SYNC_YEAR") {
      const targetYear = Number(body.targetYear);
      if (!Number.isFinite(targetYear) || targetYear < 2000 || targetYear > 2100) {
        return NextResponse.json(
          { error: "Valid targetYear is required." },
          { status: 400 }
        );
      }
      const sourceYear = body.sourceYear ? Number(body.sourceYear) : undefined;

      if (!canDirectWrite) {
        const previewData = await getYearRolloverPreview(targetYear);
        const approval = await createChangeApprovalRequest({
          ctx,
          module: "HOLIDAYS",
          actionType: "UPSERT_HOLIDAY",
          title: `Grab ${previewData.toCreate.length} holidays into ${targetYear}`,
          proposedData: { holidays: previewData.toCreate },
        });
        return NextResponse.json(
          {
            pendingApproval: true,
            approvalId: approval.id,
            message: `Rollover for ${targetYear} submitted for Admin/Manager approval.`,
          },
          { status: 202 }
        );
      }

      const result = await executeManualHolidayRollover({
        targetYear,
        sourceYear,
      });
      return NextResponse.json({
        success: true,
        syncedCount: result.createdHolidays.length,
        holidays: result.createdHolidays,
        rolloverRecord: result.rolloverRecord,
        plan: result.plan,
      });
    }

    return NextResponse.json(
      { error: "Unsupported rollover action." },
      { status: 400 }
    );
  } catch (err) {
    console.error("Holiday rollover POST error:", err);
    return NextResponse.json(
      { error: "Failed to process yearly holiday rollover." },
      { status: 500 }
    );
  }
}
