import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { ensureHrRecordsSeeded } from "@/lib/hr-seed";
import { syncContractToEmployee } from "@/lib/contract-sync";
import { todayISO } from "@/lib/utils";
import {
  createChangeApprovalRequest,
  getAccessContext,
  resolveScopedEmployeeIds,
} from "@/lib/server-access";
import {
  canWriteAllOnRoute,
  isAllDataAccess,
  isReadOnlyAccess,
  isRequestableHrCategory,
  resolveHrRecordCategoryAccess,
} from "@/lib/rbac";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  await ensureHrRecordsSeeded();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const mod = req.nextUrl.searchParams.get("module");
  const category = req.nextUrl.searchParams.get("category");
  const employeeIdParam = req.nextUrl.searchParams.get("employeeId");
  const orgIdParam = req.nextUrl.searchParams.get("orgId");

  const categoryFilter = category
    ? category.includes(",")
      ? {
          in: category
            .split(",")
            .map((c) => c.trim().toUpperCase())
            .filter(Boolean),
        }
      : category.toUpperCase()
    : undefined;

  const cats = category
    ? category
        .split(",")
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean)
    : ["REQUEST"];
  const canSeeAll =
    ctx.isFullAccess ||
    cats.some((c) =>
      isAllDataAccess(
        resolveHrRecordCategoryAccess(
          ctx.moduleAccess,
          mod || "EMPLOYEE",
          c,
          ctx.role
        )
      )
    );

  let effectiveEmpFilter: Record<string, unknown> = {};
  if (!canSeeAll) {
    effectiveEmpFilter = { employeeId: ctx.selfEmployeeId || "__none__" };
  } else {
    const scope = await resolveScopedEmployeeIds(ctx, orgIdParam);
    if (scope.forbiddenOrg) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (employeeIdParam) {
      if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(employeeIdParam)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      effectiveEmpFilter = { employeeId: employeeIdParam };
    } else if (!scope.isAdmin || (orgIdParam && orgIdParam !== "ALL")) {
      effectiveEmpFilter = {
        OR: [
          { employeeId: null },
          { employeeId: { in: Array.from(scope.allowedOrgEmployeeIds) } },
        ],
      };
    }
  }

  const records = await prisma.hrRecord.findMany({
    where: {
      ...(mod ? { module: mod.toUpperCase() } : {}),
      ...(categoryFilter ? { category: categoryFilter } : {}),
      ...effectiveEmpFilter,
    },
    include: {
      employee: {
        select: {
          id: true,
          empCode: true,
          name: true,
          department: true,
          designation: true,
        },
      },
    },
    orderBy: [{ createdAt: "desc" }],
  });

  const parsed = records.map((r) => {
    let meta: Record<string, unknown> = {};
    try {
      meta = JSON.parse(r.metaJson || "{}");
    } catch {
      meta = {};
    }
    return { ...r, meta };
  });

  return NextResponse.json({ records: parsed });
}

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();

    const mod = String(body.module || "EMPLOYEE").toUpperCase();
    const category = String(body.category || "REQUEST").toUpperCase();
    const title = String(body.title || "").trim();

    const categoryAccess = resolveHrRecordCategoryAccess(
      ctx.moduleAccess,
      mod,
      category,
      ctx.role
    );
    if (categoryAccess === "NONE" || isReadOnlyAccess(categoryAccess)) {
      return NextResponse.json(
        {
          error:
            "Read-Only access cannot create records or submit requests in this module.",
        },
        { status: 403 }
      );
    }
    if (categoryAccess === "REQUEST" && !isRequestableHrCategory(category)) {
      return NextResponse.json(
        {
          error:
            "Read & Request access only allows submitting requests, not creating administrative records.",
        },
        { status: 403 }
      );
    }

    if (!title) {
      return NextResponse.json(
        { error: "Title / Name is required." },
        { status: 400 }
      );
    }

    const subtitle = body.subtitle ? String(body.subtitle).trim() : null;
    const status = body.status
      ? String(body.status).toUpperCase()
      : "ACTIVE";
    const canDirectWrite =
      ctx.isFullAccess || canWriteAllOnRoute(categoryAccess);
    const isRequestOnlySubmission =
      !canDirectWrite || categoryAccess === "REQUEST";
    const employeeId = !isRequestOnlySubmission
      ? body.employeeId
        ? String(body.employeeId)
        : null
      : ctx.selfEmployeeId;
    if (!isRequestOnlySubmission && employeeId) {
      const scope = await resolveScopedEmployeeIds(ctx);
      if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(employeeId)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }
    const amount =
      body.amount !== undefined && body.amount !== null && body.amount !== ""
        ? Number(body.amount)
        : null;
    const date = body.date ? String(body.date) : todayISO();
    const endDate = body.endDate ? String(body.endDate) : null;
    const metaJson =
      typeof body.meta === "object" && body.meta !== null
        ? JSON.stringify(body.meta)
        : typeof body.metaJson === "string"
        ? body.metaJson
        : "{}";

    // Read & Request or non-Admin/Manager submissions go into ChangeApprovalRequest until Admin/Manager approves!
    if (isRequestOnlySubmission) {
      const approval = await createChangeApprovalRequest({
        ctx,
        module: mod,
        actionType: "CREATE_HR_RECORD",
        title: `New ${category.replace(/_/g, " ")}: ${title}`,
        proposedData: {
          module: mod,
          category,
          title,
          subtitle,
          approvedStatus: "APPROVED",
          employeeId,
          amount,
          date,
          endDate,
          metaJson,
        },
      });

      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message:
            "Submitted for Admin / Manager approval! Your entry will appear once approved.",
        },
        { status: 202 }
      );
    }

    const created = await prisma.hrRecord.create({
      data: {
        module: mod,
        category,
        title,
        subtitle,
        status,
        employeeId,
        amount,
        date,
        endDate,
        metaJson,
      },
      include: {
        employee: {
          select: {
            id: true,
            empCode: true,
            name: true,
            department: true,
            designation: true,
          },
        },
      },
    });

    if (
      (category === "COMP_OFF" || category === "LEAVE_ALLOCATION") &&
      status === "APPROVED" &&
      employeeId &&
      amount &&
      amount > 0
    ) {
      await prisma.employee.update({
        where: { id: employeeId },
        data: { freeLeaveQuota: { increment: amount } },
      });
    }

    if (category === "ASSET_ALLOCATION" && status === "APPROVED") {
      await prisma.hrRecord.create({
        data: {
          module: "ASSETS",
          category: "ASSET_HISTORY",
          title: `Allocated: ${title}`,
          subtitle: subtitle || "Approved allocation request",
          status: "ASSIGNED",
          employeeId,
          date: todayISO(),
          metaJson,
        },
      });
    }

    if (category === "CONTRACT" && employeeId) {
      let parsedMeta: Record<string, unknown> = {};
      try {
        parsedMeta = JSON.parse(metaJson || "{}");
      } catch {
        parsedMeta = {};
      }
      await syncContractToEmployee({
        employeeId,
        meta: parsedMeta,
        amount,
        date,
        endDate,
      });
    }

    let parsedCreatedMeta: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(created.metaJson || "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        parsedCreatedMeta = parsed as Record<string, unknown>;
      }
    } catch {
      parsedCreatedMeta = {};
    }

    return NextResponse.json(
      { record: { ...created, meta: parsedCreatedMeta } },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create HR record error:", err);
    return NextResponse.json(
      { error: "Failed to create record." },
      { status: 500 }
    );
  }
}
