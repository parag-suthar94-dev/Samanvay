import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import { AUTH_COOKIE, signSessionToken } from "@/lib/auth";
import {
  canApproveAllChangeRequests,
  canApproveProfileAndEmailRequests,
  canApproveSpecificRequest,
  hasAnyApprovalReviewAccess,
  isSystemAdminRole,
} from "@/lib/rbac";
import { getAccessContext } from "@/lib/server-access";
import { inferHolidayIconFromName, normalizeHolidayIconId } from "@/lib/holiday-icons";
import {
  defaultIconForMarkedCategory,
  normalizeMarkedDayCategory,
} from "@/lib/celebrations";
import { loadCustomHolidayIconsFromDb } from "@/lib/holiday-icons-server";
import { buildDeclaredHolidaySet, calculateHoursWorked, calculatePerDaySalary, currentMonthISO, parseWorkingDays, slugify, todayISO } from "@/lib/utils";
import { syncEmployeeToContract } from "@/lib/contract-sync";
import {
  getActiveOrganizationContext,
  updateOrganization,
} from "@/lib/organization-store";
import { calculateMonthlyEmployeePayroll, evaluateFreeLeaveConditions } from "@/lib/payroll";
import {
  buildLeaveDateAllocations,
  collectMonthlyFreeLeaveUsage,
  collectMonthlyPresentWorkdays,
  computePrevYearClosingCarry,
  isFreePoolLeaveType,
  parseFreeLeaveCustomConfig,
} from "@/lib/free-leave-policy";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const statusFilter = req.nextUrl.searchParams.get("status");
  const canAll = canApproveAllChangeRequests(ctx.moduleAccess, ctx.role);
  const canProfile = canApproveProfileAndEmailRequests(
    ctx.moduleAccess,
    ctx.role
  );

  const scopeWhere = canAll
    ? {}
    : canProfile
    ? {
        OR: [
          { requesterId: ctx.userId },
          { module: { in: ["PROFILE", "EMPLOYEE"] } },
          { actionType: "CHANGE_LOGIN_EMAIL" },
        ],
      }
    : { requesterId: ctx.userId };

  const rows = await prisma.changeApprovalRequest.findMany({
    where: {
      ...scopeWhere,
      ...(statusFilter && statusFilter !== "ALL"
        ? { status: statusFilter.toUpperCase() }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }],
    take: 100,
  });

  const requests = rows.map((r) => {
    let beforeData: Record<string, unknown> = {};
    let proposedData: Record<string, unknown> = {};
    try {
      beforeData = JSON.parse(r.beforeDataJson || "{}");
    } catch {}
    try {
      proposedData = JSON.parse(r.proposedDataJson || "{}");
    } catch {}
    // Strip large base64 blobs from list summary preview if present
    const cleanProposed = { ...proposedData };
    if (typeof cleanProposed.fileDataUrl === "string") {
      cleanProposed.fileDataUrl = "[Attached Document]";
    }
    const canReview =
      canApproveSpecificRequest(
        ctx.moduleAccess,
        ctx.role,
        r.module,
        r.actionType
      ) &&
      (ctx.role === "ADMIN" || r.requesterId !== ctx.userId);

    return {
      id: r.id,
      requesterId: r.requesterId,
      requesterName: r.requesterName,
      requesterEmail: r.requesterEmail,
      requesterRole: r.requesterRole,
      employeeId: r.employeeId,
      module: r.module,
      actionType: r.actionType,
      targetId: r.targetId,
      title: r.title,
      beforeData,
      proposedData: cleanProposed,
      status: r.status,
      canReview,
      reviewedBy: r.reviewedBy,
      reviewedByRole: r.reviewedByRole,
      reviewNote: r.reviewNote,
      reviewedAt: r.reviewedAt,
      requesterNotified: r.requesterNotified,
      createdAt: r.createdAt,
    };
  });

  return NextResponse.json({
    isFullAccess: ctx.isFullAccess,
    canReviewApprovals: hasAnyApprovalReviewAccess(ctx.moduleAccess, ctx.role),
    requests,
  });
}

export async function POST(req: NextRequest) {
  await ensureBootstrapped();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const id = String(body.id || body.requestId || "");
    const decision =
      String(body.decision || "").toUpperCase() === "APPROVE"
        ? "APPROVE"
        : "REJECT";
    const reviewNote = body.reviewNote ? String(body.reviewNote).trim() : null;

    const reqRow = await prisma.changeApprovalRequest.findUnique({
      where: { id },
    });
    if (!reqRow) {
      return NextResponse.json(
        { error: "Approval request not found." },
        { status: 404 }
      );
    }

    if (
      !canApproveSpecificRequest(
        ctx.moduleAccess,
        ctx.role,
        reqRow.module,
        reqRow.actionType
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Only Admin, Manager, or roles with approval permission can review this request.",
        },
        { status: 403 }
      );
    }

    if (reqRow.requesterId === ctx.userId && ctx.role !== "ADMIN") {
      return NextResponse.json(
        {
          error:
            "You cannot approve or reject your own request. Another Admin, Manager, or authorized approver must review it.",
        },
        { status: 403 }
      );
    }

    if (reqRow.status !== "PENDING") {
      return NextResponse.json(
        { error: "This request has already been processed." },
        { status: 400 }
      );
    }

    if (decision === "REJECT") {
      const rejected = await prisma.changeApprovalRequest.update({
        where: { id },
        data: {
          status: "REJECTED",
          reviewedBy: `${ctx.userName} (${ctx.role})`,
          reviewedByRole: ctx.role,
          reviewNote,
          reviewedAt: new Date(),
          requesterNotified: false,
        },
      });
      return NextResponse.json({ ok: true, request: rejected });
    }

    // APPLY APPROVED CHANGE TO LIVE DATABASE
    const proposed = JSON.parse(reqRow.proposedDataJson || "{}");

    if (
      reqRow.actionType === "UPDATE_PROFILE" ||
      reqRow.actionType === "UPDATE_EMPLOYEE"
    ) {
      const targetEmpId = reqRow.targetId || reqRow.employeeId;
      if (targetEmpId) {
        const updatedEmp = await prisma.employee.update({
          where: { id: targetEmpId },
          data: proposed,
          include: { user: { select: { role: true } } },
        });
        if (proposed.organizationId !== undefined) {
          await prisma.user.updateMany({
            where: { employeeId: targetEmpId },
            data: { organizationId: updatedEmp.organizationId },
          });
        }
        const linkedRolePerm = updatedEmp.user?.role
          ? await prisma.rolePermission.findUnique({
              where: { roleName: updatedEmp.user.role },
              select: { isContractBased: true },
            })
          : null;
        await syncEmployeeToContract(
          updatedEmp,
          Boolean(linkedRolePerm?.isContractBased)
        );
      }
    } else if (reqRow.actionType === "MARK_ATTENDANCE") {
      const entries = Array.isArray(proposed.entries) ? proposed.entries : [];
      for (const entry of entries) {
        const hoursWorked = calculateHoursWorked(entry.checkIn, entry.checkOut);
        await prisma.attendanceRecord.upsert({
          where: {
            employeeId_date: {
              employeeId: String(entry.employeeId),
              date: String(entry.date),
            },
          },
          update: {
            status: String(entry.status || "PRESENT"),
            checkIn: entry.checkIn || null,
            checkOut: entry.checkOut || null,
            hoursWorked,
            overtimeHours: Number(entry.overtimeHours || 0),
            isValidated: true,
            leaveType: entry.leaveType || null,
            deductSalary: Boolean(entry.deductSalary),
            notes: entry.notes || null,
            markedBy: `${reqRow.requesterName} (Approved by ${ctx.userName})`,
          },
          create: {
            employeeId: String(entry.employeeId),
            date: String(entry.date),
            status: String(entry.status || "PRESENT"),
            checkIn: entry.checkIn || null,
            checkOut: entry.checkOut || null,
            hoursWorked,
            overtimeHours: Number(entry.overtimeHours || 0),
            isValidated: true,
            leaveType: entry.leaveType || null,
            deductSalary: Boolean(entry.deductSalary),
            notes: entry.notes || null,
            markedBy: `${reqRow.requesterName} (Approved by ${ctx.userName})`,
          },
        });
      }
    } else if (
      reqRow.module === "ATTENDANCE" &&
      reqRow.actionType === "REGULARIZATION_REQUEST"
    ) {
      const empId = String(proposed.employeeId || reqRow.employeeId || "").trim();
      const dt = String(proposed.date || "").trim();
      if (empId && /^\d{4}-\d{2}-\d{2}$/.test(dt)) {
        const checkIn = proposed.checkIn ? String(proposed.checkIn).trim() : null;
        const checkOut = proposed.checkOut ? String(proposed.checkOut).trim() : null;
        const hoursWorked = calculateHoursWorked(checkIn, checkOut);
        const reason = proposed.reason ? String(proposed.reason).trim() : "";
        const notes = reason
          ? `Approved regularization: ${reason}`
          : "Approved regularization";
        const nextStatus = String(proposed.status || "PRESENT").toUpperCase();
        await prisma.attendanceRecord.upsert({
          where: {
            employeeId_date: {
              employeeId: empId,
              date: dt,
            },
          },
          update: {
            status: nextStatus,
            checkIn,
            checkOut,
            hoursWorked,
            isValidated: true,
            notes,
            markedBy: `${reqRow.requesterName} (Approved by ${ctx.userName})`,
          },
          create: {
            employeeId: empId,
            date: dt,
            status: nextStatus,
            checkIn,
            checkOut,
            hoursWorked,
            isValidated: true,
            notes,
            markedBy: `${reqRow.requesterName} (Approved by ${ctx.userName})`,
          },
        });
      }
    } else if (reqRow.actionType === "CREATE_LEAVE") {
      const empId = String(proposed.employeeId);
      const startDate = String(proposed.startDate);
      const endDate = String(proposed.endDate);
      const isHalfDay = Boolean(proposed.isHalfDay);
      const daysCount = Number(proposed.daysCount || 1);
      const deductModeUsed = String(proposed.deductModeUsed || "JUST_TAKEN");

      const [empObj, holidays] = await Promise.all([
        prisma.employee.findUnique({ where: { id: empId } }),
        prisma.holiday.findMany(),
      ]);
      const policyRow = (
        await getActiveOrganizationContext({
          explicitOrgId: empObj?.organizationId ?? undefined,
          userId: reqRow.requesterId,
        })
      ).activePolicy;
      const workingDays = parseWorkingDays(policyRow.workingDays);
      const holidaySet = buildDeclaredHolidaySet(holidays);

      const customCfg = parseFreeLeaveCustomConfig(policyRow);
      const unifiedPool = customCfg.includeCasualAndSickInFreePool;

      let finalLeaveType = String(proposed.leaveType || "FREE");
      const requestedPoolType =
        unifiedPool &&
        (proposed.requestedPoolType === "CASUAL" ||
          proposed.requestedPoolType === "SICK" ||
          finalLeaveType === "CASUAL" ||
          finalLeaveType === "SICK")
          ? proposed.requestedPoolType === "CASUAL" || finalLeaveType === "CASUAL"
            ? "CASUAL"
            : "SICK"
          : "FREE";
      let finalPaidDays = Number(proposed.paidPortionDays || 0);
      let finalUnpaidDays = Number(proposed.unpaidPortionDays || 0);
      let finalDeductSalary = Boolean(proposed.deductSalary);
      let finalDeductionAmount = Number(proposed.deductionAmount || 0);
      let finalReason = proposed.reason ? String(proposed.reason) : null;

      // Re-verify live Free Leave balance at approval time for auto-split / Free-pool leave requests
      if (
        empObj &&
        (proposed.autoSplitRequest ||
          isFreePoolLeaveType(finalLeaveType, unifiedPool))
      ) {
        const yearNum = Number(startDate.slice(0, 4)) || new Date().getFullYear();
        const yearPrefix = `${yearNum}-`;
        const prevYearPrefix = `${yearNum - 1}-`;
        const [empLeaves, empAtt] = await Promise.all([
          prisma.leaveRecord.findMany({
            where: {
              employeeId: empId,
              status: "APPROVED",
              leaveType: { in: ["FREE", "CASUAL", "SICK"] },
              OR: [
                { startDate: { startsWith: yearPrefix } },
                { endDate: { startsWith: yearPrefix } },
                { startDate: { startsWith: prevYearPrefix } },
              ],
            },
          }),
          prisma.attendanceRecord.findMany({
            where: {
              employeeId: empId,
              OR: [
                { date: { startsWith: yearPrefix } },
                { date: { startsWith: prevYearPrefix } },
              ],
            },
          }),
        ]);

        const yearAtt = empAtt.filter((a) => a.date.startsWith(yearPrefix));
        const prevAtt = empAtt.filter((a) => a.date.startsWith(prevYearPrefix));
        const prevLeaves = empLeaves.filter((l) =>
          l.startDate.startsWith(prevYearPrefix)
        );
        const usageByMonth = collectMonthlyFreeLeaveUsage({
          year: yearNum,
          leaves: empLeaves,
          directAttendances: yearAtt,
          workingDays,
          holidaySet,
          includeCasualAndSick: unifiedPool,
        });
        const workdaysByMonth = collectMonthlyPresentWorkdays(yearNum, yearAtt);
        const prevCarry = computePrevYearClosingCarry({
          prevYear: yearNum - 1,
          employeeJoinDate: empObj.joinDate,
          employeeYearlyQuota: empObj.freeLeaveQuota,
          employeeCustomJson: empObj.freeLeaveCustomJson,
          policy: policyRow,
          prevYearLeaves: prevLeaves,
          prevYearAttendances: prevAtt,
          workingDays,
          holidaySet,
        });

        const mNum = Number(startDate.slice(5, 7)) || 1;
        const check = evaluateFreeLeaveConditions({
          requestedDays: daysCount,
          isHalfDay,
          startDate,
          employeeJoinDate: empObj.joinDate,
          employeeYearlyQuota: empObj.freeLeaveQuota,
          employeeMonthlyCap: empObj.freeLeavePerMonthCap,
          employeeCustomJson: empObj.freeLeaveCustomJson,
          usedFreeThisYear: Object.values(usageByMonth).reduce(
            (s, v) => s + (v || 0),
            0
          ),
          usedFreeThisMonth: usageByMonth[mNum] || 0,
          yearFreeUsageByMonth: usageByMonth,
          prevYearClosingCarry: prevCarry,
          yearPresentWorkdaysByMonth: workdaysByMonth,
          policy: { ...policyRow, excessFreeLeaveAction: "AUTO_UNPAID" },
        });

        finalPaidDays = check.allowedFreeDays;
        finalUnpaidDays = check.excessUnpaidDays;
        if (finalPaidDays <= 0 && finalUnpaidDays > 0) {
          finalLeaveType = "UNPAID";
          finalDeductSalary = true;
        } else if (finalUnpaidDays > 0) {
          finalLeaveType = requestedPoolType;
          finalDeductSalary = true;
        } else {
          finalLeaveType = requestedPoolType;
          finalDeductSalary = false;
        }
        const perDay = calculatePerDaySalary(
          empObj.monthlySalary,
          startDate,
          policyRow.salaryDivisorMode,
          workingDays,
          holidaySet
        );
        finalDeductionAmount =
          finalUnpaidDays > 0
            ? Math.round(finalUnpaidDays * perDay * 100) / 100
            : 0;
        const poolLabel =
          requestedPoolType === "CASUAL"
            ? "Casual (Free Pool)"
            : requestedPoolType === "SICK"
            ? "Sick (Free Pool)"
            : "Free Leave";
        // Strip any stale auto-split note and append fresh split summary if applicable
        const cleanBase = (finalReason || "")
          .replace(/\s*\[(?:Auto-Split|Auto-Calculated|Policy Auto-Split):[^\]]*\]/g, "")
          .trim();
        if (finalPaidDays > 0 && finalUnpaidDays > 0) {
          const tag = `[Auto-Split: ${finalPaidDays}d ${poolLabel} + ${finalUnpaidDays}d Unpaid Leave]`;
          finalReason = cleanBase ? `${cleanBase}\n\n${tag}` : tag;
        } else if (finalPaidDays <= 0 && finalUnpaidDays > 0) {
          const tag = `[Auto-Calculated: 0d ${poolLabel} available → ${finalUnpaidDays}d Unpaid Leave]`;
          finalReason = cleanBase ? `${cleanBase}\n\n${tag}` : tag;
        } else {
          finalReason = cleanBase || null;
        }
      }

      const createdLeave = await prisma.leaveRecord.create({
        data: {
          employeeId: empId,
          leaveType: finalLeaveType,
          startDate,
          endDate,
          isHalfDay,
          daysCount,
          workingDaysTaken: Number(proposed.workingDaysTaken || daysCount),
          sandwichDaysAdded: Number(proposed.sandwichDaysAdded || 0),
          deductModeUsed,
          paidPortionDays: finalPaidDays,
          unpaidPortionDays: finalUnpaidDays,
          deductSalary: finalDeductSalary,
          deductionAmount: finalDeductionAmount,
          reason: finalReason,
          status: "APPROVED",
          approvedBy: ctx.userName,
        },
      });

      // Sync approved leave to daily attendance (splitting Free vs Unpaid dates accurately)
      const allocations = buildLeaveDateAllocations({
        startDate: createdLeave.startDate,
        endDate: createdLeave.endDate,
        isHalfDay: createdLeave.isHalfDay,
        leaveType: createdLeave.leaveType,
        paidPortionDays: createdLeave.paidPortionDays,
        unpaidPortionDays: createdLeave.unpaidPortionDays,
        deductSalary: createdLeave.deductSalary,
        deductModeUsed: createdLeave.deductModeUsed,
        workingDays,
        holidaySet,
      });

      for (const alloc of allocations) {
        await prisma.attendanceRecord.upsert({
          where: {
            employeeId_date: {
              employeeId: createdLeave.employeeId,
              date: alloc.date,
            },
          },
          update: {
            status: alloc.status,
            leaveType: alloc.leaveType,
            deductSalary: alloc.deductSalary,
            leaveRecordId: createdLeave.id,
            notes: createdLeave.reason,
            markedBy: ctx.userName,
          },
          create: {
            employeeId: createdLeave.employeeId,
            date: alloc.date,
            status: alloc.status,
            leaveType: alloc.leaveType,
            deductSalary: alloc.deductSalary,
            leaveRecordId: createdLeave.id,
            notes: createdLeave.reason,
            markedBy: ctx.userName,
          },
        });
      }
    } else if (reqRow.actionType === "CREATE_HR_RECORD") {
      const rec = await prisma.hrRecord.create({
        data: {
          module: String(proposed.module || "EMPLOYEE"),
          category: String(proposed.category || "REQUEST"),
          title: String(proposed.title || ""),
          subtitle: proposed.subtitle ? String(proposed.subtitle) : null,
          status: String(proposed.approvedStatus || "APPROVED"),
          employeeId: proposed.employeeId ? String(proposed.employeeId) : null,
          amount:
            proposed.amount !== null && proposed.amount !== undefined
              ? Number(proposed.amount)
              : null,
          date: proposed.date ? String(proposed.date) : todayISO(),
          endDate: proposed.endDate ? String(proposed.endDate) : null,
          metaJson: String(proposed.metaJson || "{}"),
        },
      });

      if (
        (rec.category === "COMP_OFF" || rec.category === "LEAVE_ALLOCATION") &&
        rec.employeeId &&
        rec.amount &&
        rec.amount > 0
      ) {
        await prisma.employee.update({
          where: { id: rec.employeeId },
          data: { freeLeaveQuota: { increment: rec.amount } },
        });
      }
    } else if (reqRow.actionType === "UPDATE_HR_RECORD" && reqRow.targetId) {
      await prisma.hrRecord.update({
        where: { id: reqRow.targetId },
        data: proposed,
      });
    } else if (reqRow.actionType === "DELETE_HR_RECORD" && reqRow.targetId) {
      await prisma.hrRecord
        .delete({ where: { id: reqRow.targetId } })
        .catch(() => {});
    } else if (reqRow.actionType === "CREATE_STOCK") {
      const item = await prisma.stockItem.create({
        data: {
          name: String(proposed.name),
          sku: proposed.sku || null,
          categoryId: String(proposed.categoryId),
          quantity: Number(proposed.quantity || 0),
          unit: String(proposed.unit || "pcs"),
          minThreshold: Number(proposed.minThreshold || 5),
          unitCost: Number(proposed.unitCost || 0),
          location: proposed.location || null,
          supplier: proposed.supplier || null,
          notes: proposed.notes || null,
          createdByEmail: reqRow.requesterEmail,
        },
      });
      if (item.quantity > 0) {
        await prisma.stockTransaction.create({
          data: {
            itemId: item.id,
            type: "IN",
            quantity: item.quantity,
            previousQty: 0,
            newQty: item.quantity,
            reason: "Initial stock entry (Approved)",
            performedBy: reqRow.requesterName,
            performedByEmail: reqRow.requesterEmail,
          },
        });
      }
    } else if (reqRow.actionType === "UPDATE_STOCK" && reqRow.targetId) {
      await prisma.stockItem.update({
        where: { id: reqRow.targetId },
        data: proposed,
      });
    } else if (reqRow.actionType === "DELETE_STOCK" && reqRow.targetId) {
      await prisma.stockItem
        .delete({ where: { id: reqRow.targetId } })
        .catch(() => {});
    } else if (reqRow.actionType === "STOCK_TXN") {
      const stockItem = await prisma.stockItem.findUnique({
        where: { id: String(proposed.itemId) },
      });
      if (stockItem) {
        const type = String(proposed.type || "IN");
        const qty = Number(proposed.quantity || 0);
        const newQty =
          type === "IN"
            ? stockItem.quantity + qty
            : type === "OUT"
            ? Math.max(0, stockItem.quantity - qty)
            : Math.max(0, qty);
        await prisma.$transaction([
          prisma.stockItem.update({
            where: { id: stockItem.id },
            data: { quantity: newQty },
          }),
          prisma.stockTransaction.create({
            data: {
              itemId: stockItem.id,
              type,
              quantity: qty,
              previousQty: stockItem.quantity,
              newQty,
              reason: proposed.reason || "Approved stock movement",
              performedBy: reqRow.requesterName,
              performedByEmail: reqRow.requesterEmail,
            },
          }),
        ]);
      }
    } else if (reqRow.actionType === "UPLOAD_DOCUMENT") {
      await prisma.employeeDocument.create({
        data: {
          employeeId: String(proposed.employeeId),
          category: String(proposed.category),
          title: String(proposed.title),
          description: proposed.description || null,
          financialYear: proposed.financialYear || null,
          fileName: String(proposed.fileName),
          mimeType: String(proposed.mimeType || "application/pdf"),
          fileSize: Number(proposed.fileSize || 0),
          fileDataUrl: String(proposed.fileDataUrl),
          uploadedByName: reqRow.requesterName,
          uploadedByRole: reqRow.requesterRole,
          status: "APPROVED",
        },
      });
    } else if (reqRow.actionType === "ADD_POLICY_CATEGORY") {
      const catName = String(proposed.name || "").trim();
      if (catName) {
        const existingCats = await prisma.hrRecord.findMany({
          where: { module: "POLICIES", category: "POLICY_CATEGORY" },
        });
        const dup = existingCats.some(
          (r) => r.title.trim().toLowerCase() === catName.toLowerCase()
        );
        if (!dup) {
          await prisma.hrRecord.create({
            data: {
              module: "POLICIES",
              category: "POLICY_CATEGORY",
              title: catName,
              status: "ACTIVE",
            },
          });
        }
      }
    } else if (reqRow.actionType === "SAVE_POLICY") {
      const savedCat = String(proposed.category || "HR Handbook").trim();
      if (savedCat) {
        const existingCats = await prisma.hrRecord.findMany({
          where: { module: "POLICIES", category: "POLICY_CATEGORY" },
        });
        const builtIns = [
          "hr handbook",
          "nda & confidentiality",
          "leave & attendance",
          "code of conduct",
          "it & security",
          "posh & compliance",
        ];
        if (
          !builtIns.includes(savedCat.toLowerCase()) &&
          !existingCats.some(
            (r) => r.title.trim().toLowerCase() === savedCat.toLowerCase()
          )
        ) {
          await prisma.hrRecord.create({
            data: {
              module: "POLICIES",
              category: "POLICY_CATEGORY",
              title: savedCat,
              status: "ACTIVE",
            },
          });
        }
      }
      if (reqRow.targetId) {
        await prisma.organizationPolicy.update({
          where: { id: reqRow.targetId },
          data: {
            title: String(proposed.title),
            category: String(proposed.category || "HR Handbook"),
            version: String(proposed.version || "v1.0"),
            effectiveDate: proposed.effectiveDate || null,
            summary: proposed.summary || null,
            content: String(proposed.content || ""),
            ...(proposed.fileDataUrl !== undefined
              ? {
                  fileName: proposed.fileName || null,
                  fileDataUrl: proposed.fileDataUrl || null,
                }
              : {}),
            updatedBy: `${reqRow.requesterName} (Approved by ${ctx.userName})`,
          },
        });
      } else {
        await prisma.organizationPolicy.create({
          data: {
            title: String(proposed.title),
            category: String(proposed.category || "HR Handbook"),
            version: String(proposed.version || "v1.0"),
            effectiveDate: proposed.effectiveDate || null,
            summary: proposed.summary || null,
            content: String(proposed.content || ""),
            fileName: proposed.fileName || null,
            fileDataUrl: proposed.fileDataUrl || null,
            isPublished: true,
            updatedBy: `${reqRow.requesterName} (Approved by ${ctx.userName})`,
          },
        });
      }
    } else if (reqRow.actionType === "UPSERT_HOLIDAY") {
      await loadCustomHolidayIconsFromDb();
      const items = Array.isArray(proposed.holidays)
        ? proposed.holidays
        : [proposed];
      for (const item of items) {
        const dt = String(item.date || "").trim();
        const nm = String(item.name || "").trim();
        if (!dt || !nm) continue;
        const tp = String(item.type || "PUBLIC").toUpperCase();
        const icon =
          normalizeHolidayIconId(item.icon) ?? inferHolidayIconFromName(nm, tp);
        const notesVal = item.notes ? String(item.notes) : null;
        const sourceYearVal = item.sourceYear ? Number(item.sourceYear) : null;
        const itemId = item.id ? String(item.id).trim() : "";

        if (itemId) {
          const existingById = await prisma.holiday.findUnique({
            where: { id: itemId },
          });
          if (existingById) {
            const conflictingByDate =
              existingById.date !== dt
                ? await prisma.holiday.findUnique({ where: { date: dt } })
                : null;
            if (!conflictingByDate) {
              await prisma.holiday.update({
                where: { id: itemId },
                data: {
                  date: dt,
                  name: nm,
                  type: tp,
                  icon,
                  notes: notesVal,
                },
              });
              continue;
            }
          }
        }

        await prisma.holiday.upsert({
          where: { date: dt },
          update: {
            name: nm,
            type: tp,
            icon,
            notes: notesVal,
          },
          create: {
            date: dt,
            name: nm,
            type: tp,
            icon,
            notes: notesVal,
            sourceYear:
              sourceYearVal && Number.isFinite(sourceYearVal)
                ? sourceYearVal
                : null,
          },
        });
      }
    } else if (reqRow.actionType === "UPSERT_MARKED_DAY") {
      await loadCustomHolidayIconsFromDb();
      const dt = String(proposed.date || "").trim();
      const title = String(proposed.title || "").trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(dt) && title) {
        const category = normalizeMarkedDayCategory(proposed.category);
        const monthDay = String(proposed.monthDay || dt.slice(5)).trim();
        const originYear =
          proposed.originYear !== undefined &&
          proposed.originYear !== null &&
          Number.isFinite(Number(proposed.originYear))
            ? Math.trunc(Number(proposed.originYear))
            : null;
        const icon =
          normalizeHolidayIconId(proposed.icon) ??
          defaultIconForMarkedCategory(category);
        const dataPayload = {
          organizationId: String(proposed.organizationId || "default"),
          date: dt,
          monthDay,
          originYear,
          title,
          category,
          personOrSubLabel: String(proposed.personOrSubLabel || "").trim(),
          icon,
          notes: proposed.notes ? String(proposed.notes).trim() : null,
          isRecurringYearly:
            proposed.isRecurringYearly === undefined
              ? true
              : Boolean(proposed.isRecurringYearly),
        };
        const targetId = reqRow.targetId || (proposed.id ? String(proposed.id) : "");
        if (targetId) {
          const exists = await prisma.markedDay.findUnique({
            where: { id: targetId },
          });
          if (exists) {
            await prisma.markedDay.update({
              where: { id: targetId },
              data: dataPayload,
            });
          } else {
            await prisma.markedDay.create({
              data: {
                ...dataPayload,
                createdBy: `${reqRow.requesterName} (Approved by ${ctx.userName})`,
              },
            });
          }
        } else {
          await prisma.markedDay.create({
            data: {
              ...dataPayload,
              createdBy: `${reqRow.requesterName} (Approved by ${ctx.userName})`,
            },
          });
        }
      }
    } else if (reqRow.actionType === "DELETE_MARKED_DAY") {
      const targetId = reqRow.targetId || (proposed.id ? String(proposed.id) : "");
      if (targetId) {
        await prisma.markedDay.deleteMany({ where: { id: targetId } });
      }
    } else if (reqRow.actionType === "CREATE_STOCK_CATEGORY") {
      const nm = String(proposed.name || "").trim();
      const sl = slugify(nm);
      if (nm && sl) {
        const exists = await prisma.stockCategory.findFirst({
          where: { OR: [{ slug: sl }, { name: nm }] },
        });
        if (!exists) {
          await prisma.stockCategory.create({
            data: {
              name: nm,
              slug: sl,
              color: String(proposed.color || "indigo"),
              isSystem: false,
              sortOrder: 50,
            },
          });
        }
      }
    } else if (reqRow.actionType === "UPDATE_SETTINGS") {
      const targetPolCtx = await getActiveOrganizationContext({
        explicitOrgId:
          reqRow.targetId ||
          (proposed.organizationId ? String(proposed.organizationId) : undefined),
        userId: reqRow.requesterId,
      });
      const existingPol = targetPolCtx.activePolicy;
      if (!isSystemAdminRole(ctx.role)) {
        const reviewerOrgCtx = await getActiveOrganizationContext({
          userId: ctx.userId,
        });
        if (!reviewerOrgCtx.organizations.some((o) => o.id === existingPol.id)) {
          return NextResponse.json(
            {
              error:
                "You can only approve configuration changes for organizations assigned to you.",
            },
            { status: 403 }
          );
        }
      }
      const patchPol: Record<string, unknown> = {};
      if (Array.isArray(proposed.workingDays)) {
        const valid = proposed.workingDays
          .map(Number)
          .filter((n: number) => !Number.isNaN(n) && n >= 0 && n <= 6)
          .sort();
        if (valid.length > 0) patchPol.workingDays = Array.from(new Set(valid)).join(",");
      } else if (typeof proposed.workingDays === "string") {
        patchPol.workingDays = parseWorkingDays(proposed.workingDays).join(",");
      }
      if (proposed.weeklyWorkingHours !== undefined && proposed.weeklyWorkingHours !== null && proposed.weeklyWorkingHours !== "") {
        patchPol.weeklyWorkingHours = Math.max(1, Math.round(Number(proposed.weeklyWorkingHours) * 100) / 100);
      }
      if (proposed.salaryDivisorMode) patchPol.salaryDivisorMode = String(proposed.salaryDivisorMode);
      if (proposed.defaultYearlyFreeLeave !== undefined) patchPol.defaultYearlyFreeLeave = Math.max(0, Number(proposed.defaultYearlyFreeLeave));
      if (proposed.probationDays !== undefined) patchPol.probationDays = Math.max(0, Math.round(Number(proposed.probationDays)));
      if (proposed.freeLeaveAccrualMode !== undefined) patchPol.freeLeaveAccrualMode = String(proposed.freeLeaveAccrualMode);
      if (proposed.freeLeaveCustomConfig !== undefined) {
        patchPol.freeLeaveConfigJson =
          typeof proposed.freeLeaveCustomConfig === "string"
            ? proposed.freeLeaveCustomConfig
            : JSON.stringify(proposed.freeLeaveCustomConfig);
      }
      if (proposed.maxConsecutiveFreeLeave !== undefined) {
        patchPol.maxConsecutiveFreeLeave = Math.max(0, Number(proposed.maxConsecutiveFreeLeave));
      }
      if (proposed.allowHalfDayFreeLeave !== undefined) {
        patchPol.allowHalfDayFreeLeave = Boolean(proposed.allowHalfDayFreeLeave);
      }
      if (proposed.excessFreeLeaveAction !== undefined) {
        patchPol.excessFreeLeaveAction = String(proposed.excessFreeLeaveAction);
      }
      if (proposed.leaveDeductMode !== undefined) patchPol.leaveDeductMode = String(proposed.leaveDeductMode);
      if (proposed.sandwichScope !== undefined) patchPol.sandwichScope = String(proposed.sandwichScope);
      if (proposed.sandwichBridgeSeparate !== undefined) patchPol.sandwichBridgeSeparate = Boolean(proposed.sandwichBridgeSeparate);
      if (proposed.autoSyncYearlyHolidays !== undefined) patchPol.autoSyncYearlyHolidays = Boolean(proposed.autoSyncYearlyHolidays);
      if (proposed.maxFreeLeavePerMonth !== undefined && proposed.maxFreeLeavePerMonth !== null && proposed.maxFreeLeavePerMonth !== "") {
        patchPol.maxFreeLeavePerMonth = Math.max(0, Number(proposed.maxFreeLeavePerMonth));
      }
      if (proposed.brandName !== undefined) patchPol.brandName = String(proposed.brandName).trim() || existingPol.brandName;
      if (proposed.companyName !== undefined) patchPol.companyName = String(proposed.companyName).trim() || existingPol.companyName;
      if (proposed.companyAddress !== undefined) patchPol.companyAddress = String(proposed.companyAddress).trim();
      if (proposed.companyLogo !== undefined) patchPol.companyLogo = proposed.companyLogo ? String(proposed.companyLogo) : null;
      if (proposed.companyEmail !== undefined) patchPol.companyEmail = String(proposed.companyEmail).trim();
      if (proposed.companyPhone !== undefined) patchPol.companyPhone = String(proposed.companyPhone).trim();
      if (proposed.companyWebsite !== undefined) patchPol.companyWebsite = String(proposed.companyWebsite).trim();
      if (proposed.companyTaxId !== undefined) patchPol.companyTaxId = String(proposed.companyTaxId).trim();
      if (proposed.payslipConfig !== undefined) patchPol.payslipConfigJson = JSON.stringify(proposed.payslipConfig);

      if (Object.keys(patchPol).length > 0) {
        await prisma.attendancePolicy.update({
          where: { id: existingPol.id },
          data: patchPol,
        });
      }
      if (proposed.applyYearlyFreeLeaveToAll && proposed.defaultYearlyFreeLeave !== undefined) {
        await prisma.employee.updateMany({
          data: { freeLeaveQuota: Math.max(0, Number(proposed.defaultYearlyFreeLeave)) },
        });
      }
    } else if (reqRow.actionType === "UPDATE_ORGANIZATION") {
      const orgCtx = await getActiveOrganizationContext({
        explicitOrgId: reqRow.targetId || undefined,
        userId: reqRow.requesterId,
      });
      const targetOrgId = reqRow.targetId || orgCtx.defaultPolicy.id;
      if (!isSystemAdminRole(ctx.role)) {
        const reviewerOrgCtx = await getActiveOrganizationContext({
          userId: ctx.userId,
        });
        if (!reviewerOrgCtx.organizations.some((o) => o.id === targetOrgId)) {
          return NextResponse.json(
            {
              error:
                "You can only approve configuration changes for organizations assigned to you.",
            },
            { status: 403 }
          );
        }
      }
      await updateOrganization(
        targetOrgId,
        isSystemAdminRole(ctx.role) ? proposed : { ...proposed, isDefault: undefined }
      );
    } else if (reqRow.actionType === "UPDATE_PAYROLL") {
      const month = String(proposed.month || currentMonthISO());
      const deductMode: "JUST_TAKEN" | "SANDWICH" | undefined =
        proposed.deductMode === "SANDWICH"
          ? "SANDWICH"
          : proposed.deductMode === "JUST_TAKEN"
          ? "JUST_TAKEN"
          : undefined;
      const [year, monthNum] = month.split("-").map(Number);
      const daysInMonth = new Date(year, monthNum, 0).getDate();
      const monthStart = `${month}-01`;
      const monthEnd = `${month}-${String(daysInMonth).padStart(2, "0")}`;

      const [payrollOrgCtx, holidays, existingRecords] = await Promise.all([
        getActiveOrganizationContext({ userId: reqRow.requesterId }),
        prisma.holiday.findMany({ where: { date: { startsWith: `${month}-` } } }),
        prisma.payrollRecord.findMany({ where: { month } }),
      ]);
      const policy = payrollOrgCtx.activePolicy;
      const holidaySet = buildDeclaredHolidaySet(holidays);
      const existingMap = new Map(existingRecords.map((r) => [r.employeeId, r]));
      const perEmpMap = new Map<
        string,
        {
          paidDate?: string | null;
          bonusAmount?: number;
          otherDeduction?: number;
          status?: string;
          remarks?: string;
        }
      >();
      const cleanDate = (v: unknown): string | null =>
        typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())
          ? v.trim()
          : null;
      if (
        proposed.paidDatesByEmployee &&
        typeof proposed.paidDatesByEmployee === "object" &&
        !Array.isArray(proposed.paidDatesByEmployee)
      ) {
        for (const [eid, rawD] of Object.entries(
          proposed.paidDatesByEmployee as Record<string, unknown>
        )) {
          if (eid) perEmpMap.set(eid, { paidDate: cleanDate(rawD) });
        }
      }
      if (Array.isArray(proposed.payments)) {
        for (const rawItem of proposed.payments) {
          if (!rawItem || typeof rawItem !== "object") continue;
          const p = rawItem as Record<string, unknown>;
          const eid = String(p.employeeId || "").trim();
          if (!eid) continue;
          const cur = perEmpMap.get(eid) || {};
          perEmpMap.set(eid, {
            ...cur,
            ...(p.paidDate !== undefined ? { paidDate: cleanDate(p.paidDate) } : {}),
            ...(p.bonusAmount !== undefined
              ? { bonusAmount: Math.max(0, Number(p.bonusAmount)) }
              : {}),
            ...(p.otherDeduction !== undefined
              ? { otherDeduction: Math.max(0, Number(p.otherDeduction)) }
              : {}),
            ...(p.status !== undefined ? { status: String(p.status) } : {}),
            ...(p.remarks !== undefined ? { remarks: String(p.remarks) } : {}),
          });
        }
      }
      const targetIds: string[] | undefined =
        Array.isArray(proposed.payments) && proposed.payments.length > 0
          ? Array.from(
              new Set(
                proposed.payments
                  .map((x: unknown) =>
                    x && typeof x === "object"
                      ? String((x as Record<string, unknown>).employeeId || "").trim()
                      : ""
                  )
                  .filter(Boolean)
              )
            )
          : Array.isArray(proposed.employeeIds) && proposed.employeeIds.length > 0
          ? Array.from(
              new Set(
                proposed.employeeIds
                  .map((x: unknown) => String(x || "").trim())
                  .filter(Boolean)
              )
            )
          : proposed.employeeId
          ? [String(proposed.employeeId)]
          : undefined;
      const emps = await prisma.employee.findMany({
        where: targetIds ? { id: { in: targetIds } } : { isActive: true },
        include: {
          attendances: { where: { date: { startsWith: `${month}-` } } },
          leaves: { where: { status: "APPROVED", startDate: { lte: monthEnd }, endDate: { gte: monthStart } } },
        },
      });
      for (const emp of emps) {
        const prev = existingMap.get(emp.id);
        const ov = perEmpMap.get(emp.id);
        const bonusAmount =
          ov?.bonusAmount !== undefined
            ? Math.max(0, Number(ov.bonusAmount))
            : proposed.bonusAmount !== undefined
            ? Math.max(0, Number(proposed.bonusAmount))
            : prev?.bonusAmount ?? 0;
        const otherDeduction =
          ov?.otherDeduction !== undefined
            ? Math.max(0, Number(ov.otherDeduction))
            : proposed.otherDeduction !== undefined
            ? Math.max(0, Number(proposed.otherDeduction))
            : prev?.otherDeduction ?? 0;
        const nextStatus = ov?.status
          ? String(ov.status).toUpperCase()
          : proposed.status
          ? String(proposed.status).toUpperCase()
          : prev?.status || "FINALIZED";
        const paidDate =
          nextStatus === "PAID"
            ? cleanDate(ov?.paidDate) || cleanDate(proposed.paidDate) || prev?.paidDate || todayISO()
            : null;
        const remarks =
          ov?.remarks !== undefined
            ? String(ov.remarks)
            : proposed.remarks !== undefined
            ? String(proposed.remarks)
            : prev?.remarks || null;
        const calc = calculateMonthlyEmployeePayroll({
          employee: emp,
          month,
          attendances: emp.attendances,
          leavesInMonth: emp.leaves,
          policy,
          holidaySet,
          overrideDeductMode: deductMode,
          bonusAmount,
          otherDeduction,
        });
        await prisma.payrollRecord.upsert({
          where: { employeeId_month: { employeeId: emp.id, month } },
          update: { ...calc, status: nextStatus, paidDate, remarks },
          create: { employeeId: emp.id, month, ...calc, status: nextStatus, paidDate, remarks },
        });
      }
    } else if (reqRow.actionType === "DELETE_HOLIDAY" && reqRow.targetId) {
      await prisma.holiday.delete({ where: { id: reqRow.targetId } }).catch(() => {});
    } else if (reqRow.actionType === "CREATE_EMPLOYEE") {
      const createdEmp = await prisma.employee.create({
        data: proposed,
      });
      await syncEmployeeToContract(createdEmp);
    } else if (reqRow.actionType === "DELETE_EMPLOYEE" && reqRow.targetId) {
      await prisma.employee.delete({ where: { id: reqRow.targetId } }).catch(() => {});
    } else if (reqRow.actionType === "CHANGE_LOGIN_EMAIL") {
      const targetUserId = reqRow.targetId || reqRow.requesterId;
      const newEmail = String(proposed.loginEmail || "").trim().toLowerCase();
      if (!newEmail) {
        return NextResponse.json(
          { error: "Proposed login email is missing." },
          { status: 400 }
        );
      }

      const targetUser = await prisma.user.findUnique({
        where: { id: targetUserId },
      });
      if (!targetUser) {
        return NextResponse.json(
          { error: "Target user account not found." },
          { status: 404 }
        );
      }

      const conflict = await prisma.user.findUnique({
        where: { email: newEmail },
      });
      if (conflict && conflict.id !== targetUserId) {
        return NextResponse.json(
          {
            error:
              "Cannot approve: this email address is already used by another portal account.",
          },
          { status: 409 }
        );
      }

      const updatedUser = await prisma.user.update({
        where: { id: targetUserId },
        data: { email: newEmail },
      });

      if (
        updatedUser.employeeId &&
        (proposed.syncWorkEmail || proposed.syncPersonalEmail)
      ) {
        await prisma.employee.update({
          where: { id: updatedUser.employeeId },
          data: {
            ...(proposed.syncWorkEmail ? { workEmail: newEmail } : {}),
            ...(proposed.syncPersonalEmail ? { email: newEmail } : {}),
          },
        });
      }

      const approvedEmailRow = await prisma.changeApprovalRequest.update({
        where: { id },
        data: {
          status: "APPROVED",
          reviewedBy: `${ctx.userName} (${ctx.role})`,
          reviewedByRole: ctx.role,
          reviewNote,
          reviewedAt: new Date(),
          requesterNotified: false,
        },
      });

      const res = NextResponse.json({ ok: true, request: approvedEmailRow });
      if (targetUserId === ctx.userId) {
        const token = await signSessionToken({
          id: updatedUser.id,
          name: updatedUser.name,
          email: updatedUser.email,
          role: updatedUser.role,
          employeeId: updatedUser.employeeId,
        });
        res.cookies.set(AUTH_COOKIE, token, {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          maxAge: 60 * 60 * 24 * 7,
        });
      }
      return res;
    }

    const approvedRow = await prisma.changeApprovalRequest.update({
      where: { id },
      data: {
        status: "APPROVED",
        reviewedBy: `${ctx.userName} (${ctx.role})`,
        reviewedByRole: ctx.role,
        reviewNote,
        reviewedAt: new Date(),
        requesterNotified: false,
      },
    });

    return NextResponse.json({ ok: true, request: approvedRow });
  } catch (err) {
    console.error("Process approval error:", err);
    return NextResponse.json(
      { error: "Failed to apply approval decision." },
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

  try {
    const body = await req.json();
    if (body.markAllRead) {
      await prisma.changeApprovalRequest.updateMany({
        where: {
          requesterId: ctx.userId,
          requesterNotified: false,
        },
        data: { requesterNotified: true },
      });
      return NextResponse.json({ ok: true });
    }

    const id = String(body.id || "");
    if (!id) {
      return NextResponse.json({ error: "Notification ID required." }, { status: 400 });
    }
    await prisma.changeApprovalRequest.updateMany({
      where: {
        id,
        requesterId: ctx.userId,
      },
      data: { requesterNotified: true },
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to update notification state." }, { status: 500 });
  }
}
