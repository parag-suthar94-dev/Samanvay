import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getAccessContext,
  resolveScopedEmployeeIds,
} from "@/lib/server-access";
import { canWriteAllOnRoute, getSubItemAccess } from "@/lib/rbac";
import { buildDeclaredHolidaySet, parseWorkingDays } from "@/lib/utils";
import { buildLeaveDateAllocations } from "@/lib/free-leave-policy";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAccessContext();
    const leaveAccess = ctx
      ? getSubItemAccess(ctx.moduleAccess, "attendance", "leave-requests", ctx.role)
      : "NONE";
    if (!ctx || (!ctx.isFullAccess && !canWriteAllOnRoute(leaveAccess))) {
      return NextResponse.json(
        { error: "You do not have permission to approve or modify leave records." },
        { status: 403 }
      );
    }
    const { id } = await params;
    const body = await req.json();

    const existing = await prisma.leaveRecord.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Leave record not found." },
        { status: 404 }
      );
    }
    const scope = await resolveScopedEmployeeIds(ctx);
    if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(existing.employeeId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const status = String(body.status || existing.status).toUpperCase();
    const rejectionReason =
      body.rejectionReason !== undefined
        ? body.rejectionReason
          ? String(body.rejectionReason).trim()
          : null
        : status === "APPROVED"
        ? null
        : existing.rejectionReason;

    const updated = await prisma.leaveRecord.update({
      where: { id },
      data: {
        status,
        rejectionReason,
        approvedBy: status === "APPROVED" ? ctx.userName || "Admin" : null,
      },
      include: {
        employee: {
          select: {
            id: true,
            empCode: true,
            name: true,
            department: true,
            designation: true,
            monthlySalary: true,
          },
        },
      },
    });

    if (status === "APPROVED") {
      const [policy, holidays] = await Promise.all([
        prisma.attendancePolicy.findUnique({ where: { id: "default" } }),
        prisma.holiday.findMany(),
      ]);
      const workingDays = parseWorkingDays(policy?.workingDays);
      const holidaySet = buildDeclaredHolidaySet(holidays);

      const allocations = buildLeaveDateAllocations({
        startDate: updated.startDate,
        endDate: updated.endDate,
        isHalfDay: updated.isHalfDay,
        leaveType: updated.leaveType,
        paidPortionDays: updated.paidPortionDays,
        unpaidPortionDays: updated.unpaidPortionDays,
        deductSalary: updated.deductSalary,
        deductModeUsed: updated.deductModeUsed,
        workingDays,
        holidaySet,
      });

      for (const alloc of allocations) {
        await prisma.attendanceRecord.upsert({
          where: {
            employeeId_date: {
              employeeId: updated.employeeId,
              date: alloc.date,
            },
          },
          update: {
            status: alloc.status,
            leaveType: alloc.leaveType,
            deductSalary: alloc.deductSalary,
            leaveRecordId: updated.id,
            notes: updated.reason,
            markedBy: ctx.userName || "Admin",
          },
          create: {
            employeeId: updated.employeeId,
            date: alloc.date,
            status: alloc.status,
            leaveType: alloc.leaveType,
            deductSalary: alloc.deductSalary,
            leaveRecordId: updated.id,
            notes: updated.reason,
            markedBy: ctx.userName || "Admin",
          },
        });
      }
    } else {
      await prisma.attendanceRecord.deleteMany({
        where: { leaveRecordId: id },
      });
    }

    return NextResponse.json({ leave: updated });
  } catch (err) {
    console.error("Update leave error:", err);
    return NextResponse.json(
      { error: "Failed to update leave record." },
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
    const leaveAccess = ctx
      ? getSubItemAccess(ctx.moduleAccess, "attendance", "leave-requests", ctx.role)
      : "NONE";
    if (!ctx || (!ctx.isFullAccess && !canWriteAllOnRoute(leaveAccess))) {
      return NextResponse.json(
        { error: "You do not have permission to delete leave records." },
        { status: 403 }
      );
    }
    const { id } = await params;
    const existing = await prisma.leaveRecord.findUnique({ where: { id } });
    if (existing) {
      const scope = await resolveScopedEmployeeIds(ctx);
      if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(existing.employeeId)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }
    await prisma.attendanceRecord.deleteMany({ where: { leaveRecordId: id } });
    await prisma.leaveRecord.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Delete leave error:", err);
    return NextResponse.json(
      { error: "Failed to delete leave record." },
      { status: 500 }
    );
  }
}
