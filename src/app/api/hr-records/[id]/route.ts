import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncContractToEmployee } from "@/lib/contract-sync";
import { todayISO } from "@/lib/utils";
import {
  createChangeApprovalRequest,
  getAccessContext,
  resolveScopedEmployeeIds,
} from "@/lib/server-access";
import {
  canWriteAllOnRoute,
  canWriteOnRoute,
  resolveHrRecordCategoryAccess,
} from "@/lib/rbac";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json();

    const existing = await prisma.hrRecord.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Record not found." }, { status: 404 });
    }

    const categoryAccess = resolveHrRecordCategoryAccess(
      ctx.moduleAccess,
      existing.module,
      existing.category,
      ctx.role
    );
    if (!canWriteOnRoute(categoryAccess)) {
      return NextResponse.json(
        {
          error:
            "Read & Request or Read-Only access cannot edit or update records.",
        },
        { status: 403 }
      );
    }

    const canDirectWrite =
      ctx.isFullAccess || canWriteAllOnRoute(categoryAccess);
    if (canDirectWrite) {
      const scope = await resolveScopedEmployeeIds(ctx);
      if (
        !scope.isAdmin &&
        existing.employeeId &&
        !scope.allowedOrgEmployeeIds.has(existing.employeeId)
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (
        !scope.isAdmin &&
        body.employeeId !== undefined &&
        body.employeeId &&
        !scope.allowedOrgEmployeeIds.has(String(body.employeeId))
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    if (!canDirectWrite) {
      if (existing.employeeId !== ctx.selfEmployeeId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const proposedPatch: Record<string, unknown> = {};
      if (body.title !== undefined) proposedPatch.title = String(body.title).trim();
      if (body.subtitle !== undefined)
        proposedPatch.subtitle = body.subtitle
          ? String(body.subtitle).trim()
          : null;
      if (body.amount !== undefined)
        proposedPatch.amount =
          body.amount === null || body.amount === ""
            ? null
            : Number(body.amount);
      if (body.date !== undefined) proposedPatch.date = body.date || null;
      if (body.endDate !== undefined) proposedPatch.endDate = body.endDate || null;
      if (body.employeeId !== undefined)
        proposedPatch.employeeId = body.employeeId ? String(body.employeeId) : null;
      if (body.meta !== undefined)
        proposedPatch.metaJson =
          typeof body.meta === "object" && body.meta !== null
            ? JSON.stringify(body.meta)
            : "{}";
      else if (typeof body.metaJson === "string")
        proposedPatch.metaJson = body.metaJson;

      const approval = await createChangeApprovalRequest({
        ctx,
        module: existing.module,
        actionType: "UPDATE_HR_RECORD",
        targetId: id,
        title: `Update ${existing.category}: ${existing.title}`,
        beforeData: {
          title: existing.title,
          subtitle: existing.subtitle,
          amount: existing.amount,
          date: existing.date,
        },
        proposedData: proposedPatch,
      });

      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message:
            "Your update request has been submitted for Admin/Manager approval.",
        },
        { status: 202 }
      );
    }

    const nextStatus =
      body.status !== undefined
        ? String(body.status).toUpperCase()
        : existing.status;

    const updated = await prisma.hrRecord.update({
      where: { id },
      data: {
        title:
          body.title !== undefined ? String(body.title).trim() : existing.title,
        subtitle:
          body.subtitle !== undefined
            ? body.subtitle
              ? String(body.subtitle).trim()
              : null
            : existing.subtitle,
        status: nextStatus,
        employeeId:
          body.employeeId !== undefined
            ? body.employeeId
              ? String(body.employeeId)
              : null
            : existing.employeeId,
        amount:
          body.amount !== undefined
            ? body.amount === null || body.amount === ""
              ? null
              : Number(body.amount)
            : existing.amount,
        date: body.date !== undefined ? body.date || null : existing.date,
        endDate:
          body.endDate !== undefined ? body.endDate || null : existing.endDate,
        metaJson:
          body.meta !== undefined
            ? typeof body.meta === "object" && body.meta !== null
              ? JSON.stringify(body.meta)
              : "{}"
            : typeof body.metaJson === "string"
            ? body.metaJson
            : existing.metaJson,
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
      existing.status !== "APPROVED" &&
      nextStatus === "APPROVED" &&
      (existing.category === "COMP_OFF" ||
        existing.category === "LEAVE_ALLOCATION") &&
      updated.employeeId &&
      updated.amount &&
      updated.amount > 0
    ) {
      await prisma.employee.update({
        where: { id: updated.employeeId },
        data: { freeLeaveQuota: { increment: updated.amount } },
      });
    }

    if (
      existing.category === "ASSET_ALLOCATION" &&
      existing.status !== nextStatus &&
      (nextStatus === "APPROVED" ||
        nextStatus === "ALLOCATED" ||
        nextStatus === "RETURNED")
    ) {
      await prisma.hrRecord.create({
        data: {
          module: "ASSETS",
          category: "ASSET_HISTORY",
          title: `${
            nextStatus === "RETURNED" ? "Returned" : "Allocated"
          }: ${updated.title}`,
          subtitle: updated.subtitle,
          status: nextStatus === "RETURNED" ? "RETURNED" : "ASSIGNED",
          employeeId: updated.employeeId,
          date: todayISO(),
          metaJson: updated.metaJson,
        },
      });
    }

    if (
      existing.status !== "APPROVED" &&
      nextStatus === "APPROVED" &&
      (existing.category === "SHIFT_REQUEST" ||
        existing.category === "SHIFT_ALLOCATION") &&
      updated.employeeId
    ) {
      await prisma.employee.update({
        where: { id: updated.employeeId },
        data: { shiftName: updated.title },
      });
    }

    if (
      existing.status !== "APPROVED" &&
      nextStatus === "APPROVED" &&
      existing.category === "WORK_TYPE_REQUEST" &&
      updated.employeeId
    ) {
      const targetWorkType = updated.title.includes("Remote")
        ? "Remote"
        : updated.title.includes("Hybrid")
        ? "Hybrid"
        : updated.title.includes("On-Site")
        ? "On-Site"
        : updated.title;
      await prisma.employee.update({
        where: { id: updated.employeeId },
        data: { workType: targetWorkType },
      });
    }

    if (
      existing.category === "CANDIDATE" &&
      existing.status !== "HIRED" &&
      nextStatus === "HIRED"
    ) {
      const alreadyOnboarding = await prisma.hrRecord.findFirst({
        where: {
          module: "ONBOARDING",
          category: "ONBOARDING_CANDIDATE",
          title: { contains: updated.title },
        },
      });
      if (!alreadyOnboarding) {
        await prisma.hrRecord.create({
          data: {
            module: "ONBOARDING",
            category: "ONBOARDING_CANDIDATE",
            title: updated.title,
            subtitle: updated.subtitle || "Auto-transferred from Recruitment Pipeline",
            status: "IN_PROGRESS",
            amount: 25,
            date: todayISO(),
            metaJson: updated.metaJson,
          },
        });
      }
    }

    if (updated.category === "CONTRACT" && updated.employeeId) {
      let parsedMeta: Record<string, unknown> = {};
      try {
        parsedMeta = JSON.parse(updated.metaJson || "{}");
      } catch {
        parsedMeta = {};
      }
      await syncContractToEmployee({
        employeeId: updated.employeeId,
        meta: parsedMeta,
        amount: updated.amount,
        date: updated.date,
        endDate: updated.endDate,
      });
    }

    let parsedUpdatedMeta: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(updated.metaJson || "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        parsedUpdatedMeta = parsed as Record<string, unknown>;
      }
    } catch {
      parsedUpdatedMeta = {};
    }

    return NextResponse.json({
      record: { ...updated, meta: parsedUpdatedMeta },
    });
  } catch (err) {
    console.error("Update HR record error:", err);
    return NextResponse.json(
      { error: "Failed to update record." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const existing = await prisma.hrRecord.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Record not found" }, { status: 404 });
    }

    const categoryAccess = resolveHrRecordCategoryAccess(
      ctx.moduleAccess,
      existing.module,
      existing.category,
      ctx.role
    );
    if (!canWriteOnRoute(categoryAccess)) {
      return NextResponse.json(
        {
          error:
            "Read & Request or Read-Only access cannot delete records.",
        },
        { status: 403 }
      );
    }

    const canDirectWrite =
      ctx.isFullAccess || canWriteAllOnRoute(categoryAccess);
    if (canDirectWrite) {
      const scope = await resolveScopedEmployeeIds(ctx);
      if (
        !scope.isAdmin &&
        existing.employeeId &&
        !scope.allowedOrgEmployeeIds.has(existing.employeeId)
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    if (!canDirectWrite) {
      if (existing.employeeId !== ctx.selfEmployeeId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const approval = await createChangeApprovalRequest({
        ctx,
        module: existing.module,
        actionType: "DELETE_HR_RECORD",
        targetId: id,
        title: `Delete ${existing.category}: ${existing.title}`,
        beforeData: { title: existing.title, status: existing.status },
        proposedData: { deleted: true },
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message: "Deletion request submitted for Admin/Manager approval.",
        },
        { status: 202 }
      );
    }

    await prisma.hrRecord.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Delete HR record error:", err);
    return NextResponse.json(
      { error: "Failed to delete record." },
      { status: 500 }
    );
  }
}
