import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  getAccessContext,
  resolveScopedEmployeeIds,
} from "@/lib/server-access";
import { currentMonthISO, parseWorkingDays, todayISO } from "@/lib/utils";
import { calculateMonthlyEmployeePayroll } from "@/lib/payroll";
import { ensureAutoYearlyHolidays } from "@/lib/holiday-rollover";
import {
  canApproveAllChangeRequests,
  canSeeAllOnModule,
  getEffectiveSectionAccess,
  MODULE_REGISTRY,
} from "@/lib/rbac";
import { doesEmployeeBelongToOrg } from "@/lib/organization-store";
import { loadCustomHolidayIconsFromDb } from "@/lib/holiday-icons-server";
import { normalizeHolidayIconId } from "@/lib/holiday-icons";
import {
  daysUntilExactDate,
  daysUntilNextOccurrence,
  defaultIconForMarkedCategory,
  doesEmployeeMatchCelebrationOrg,
  MARKED_DAY_CATEGORY_META,
  normalizeMarkedDayCategory,
  projectMonthDayToYear,
} from "@/lib/celebrations";
import { normalizeLoanStage } from "@/lib/loan-engine";

type DashboardNotificationCategory =
  | "APPROVALS"
  | "DOCUMENTS"
  | "LOANS_PAYROLL"
  | "ANNOUNCEMENTS";

interface DashboardNotificationItem {
  id: string;
  category: DashboardNotificationCategory;
  title: string;
  message: string;
  status: string;
  createdAt: string;
  href: string;
  actionLabel?: string;
  unread?: boolean;
}

function normalizeTargetRoles(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const item of input) {
    const role = String(item || "")
      .trim()
      .toUpperCase();
    if (role && !seen.has(role)) {
      seen.add(role);
      normalized.push(role);
    }
  }
  return normalized;
}

function parseTargetRolesJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    return normalizeTargetRoles(JSON.parse(raw));
  } catch {
    return [];
  }
}

export async function GET() {
  await ensureBootstrapped();
  await ensureAutoYearlyHolidays();
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const today = todayISO();
  const month = currentMonthISO();
  const now = new Date();
  const currentYear = now.getFullYear();

  const scope = await resolveScopedEmployeeIds(ctx);
  const scopedEmpIds = scope.isAdmin
    ? null
    : Array.from(scope.allowedOrgEmployeeIds);
  const orgEmployeeFilter =
    scopedEmpIds !== null ? { id: { in: scopedEmpIds } } : {};
  const orgRelatedFilter =
    scopedEmpIds !== null ? { employeeId: { in: scopedEmpIds } } : {};

  // 1. Announcements & Available Roles
  const [rawAnnouncements, availableRoles] = await Promise.all([
    prisma.announcement.findMany({
      where: {
        isActive: true,
        OR: [
          { expiresAt: null },
          { expiresAt: "" },
          { expiresAt: { gte: today } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.rolePermission.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        roleName: true,
        label: true,
      },
    }),
  ]);

  const userRoleUpper = String(ctx.role || "").trim().toUpperCase();
  const isAdminUser = userRoleUpper === "ADMIN";
  const announcements = rawAnnouncements
    .map((ann) => ({
      ...ann,
      targetRoles: parseTargetRolesJson(ann.targetRolesJson),
    }))
    .filter((ann) => {
      if (isAdminUser) return true;
      return (
        ann.targetRoles.length === 0 || ann.targetRoles.includes(userRoleUpper)
      );
    })
    .slice(0, 10);

  // 2. Birthday, Employee Work Anniversary & Manually Marked Day Reminders
  const activeOrg = scope.orgCtx.activeOrganization;
  const activeOrgId = activeOrg.id || "default";

  const [activeStaff, markedDayRows, customIcons] = await Promise.all([
    prisma.employee.findMany({
      where: { isActive: true, ...orgEmployeeFilter },
      select: {
        id: true,
        empCode: true,
        name: true,
        department: true,
        designation: true,
        photoUrl: true,
        dob: true,
        joinDate: true,
        organizationId: true,
        company: true,
      },
    }),
    prisma.markedDay.findMany({
      where: { organizationId: { in: [activeOrgId, "ALL"] } },
      orderBy: [{ monthDay: "asc" }, { createdAt: "asc" }],
    }),
    loadCustomHolidayIconsFromDb(),
  ]);

  const orgCelebrationStaff = activeStaff.filter((emp) =>
    doesEmployeeMatchCelebrationOrg(
      emp,
      activeOrg,
      scope.orgCtx.organizations,
      doesEmployeeBelongToOrg
    )
  );

  const birthdays: Array<{
    id: string;
    name: string;
    department: string;
    designation: string;
    photoUrl: string | null;
    dateLabel: string;
    daysAway: number;
  }> = [];

  const anniversaries: Array<{
    id: string;
    name: string;
    department: string;
    designation: string;
    photoUrl: string | null;
    dateLabel: string;
    daysAway: number;
    yearsCompleted: number;
  }> = [];

  for (const emp of orgCelebrationStaff) {
    if (emp.dob && /^\d{4}-\d{2}-\d{2}$/.test(emp.dob)) {
      const mmDd = emp.dob.slice(5);
      const occ = daysUntilNextOccurrence(mmDd, now);
      if (occ !== null && occ.daysAway <= 45) {
        const [, m, d] = occ.nextDateISO.split("-").map(Number);
        const dtLabel = new Date(occ.nextYear, m - 1, d).toLocaleDateString(
          "en-US",
          { month: "short", day: "numeric" }
        );
        birthdays.push({
          id: emp.id,
          name: emp.name,
          department: emp.department,
          designation: emp.designation,
          photoUrl: emp.photoUrl,
          dateLabel: dtLabel,
          daysAway: occ.daysAway,
        });
      }
    }

    if (emp.joinDate && /^\d{4}-\d{2}-\d{2}$/.test(emp.joinDate)) {
      const joinYear = Number(emp.joinDate.slice(0, 4));
      const mmDd = emp.joinDate.slice(5);
      const occ = daysUntilNextOccurrence(mmDd, now);
      if (occ !== null) {
        const years = occ.nextYear - joinYear;
        if (occ.daysAway <= 45 && years >= 1) {
          const [, m, d] = occ.nextDateISO.split("-").map(Number);
          const dtLabel = new Date(occ.nextYear, m - 1, d).toLocaleDateString(
            "en-US",
            { month: "short", day: "numeric" }
          );
          anniversaries.push({
            id: emp.id,
            name: emp.name,
            department: emp.department,
            designation: emp.designation,
            photoUrl: emp.photoUrl,
            dateLabel: dtLabel,
            daysAway: occ.daysAway,
            yearsCompleted: years,
          });
        }
      }
    }
  }

  birthdays.sort((a, b) => a.daysAway - b.daysAway);
  anniversaries.sort((a, b) => a.daysAway - b.daysAway);

  const markedDays: Array<{
    id: string;
    title: string;
    category: string;
    categoryLabel: string;
    icon: string;
    date: string;
    dateLabel: string;
    daysAway: number;
    originYear: number | null;
    yearsCompleted: number | null;
    personOrSubLabel: string;
    notes: string | null;
    isRecurringYearly: boolean;
  }> = [];

  for (const row of markedDayRows) {
    const category = normalizeMarkedDayCategory(row.category);
    const meta = MARKED_DAY_CATEGORY_META[category];
    const resolvedIcon =
      normalizeHolidayIconId(row.icon) ?? defaultIconForMarkedCategory(category);

    let targetDateISO = row.date;
    let daysAway: number | null = null;
    let targetYear = currentYear;

    if (row.isRecurringYearly) {
      const occ = daysUntilNextOccurrence(row.monthDay, now);
      if (!occ) continue;
      targetDateISO = projectMonthDayToYear(row.monthDay, occ.nextYear);
      daysAway = occ.daysAway;
      targetYear = occ.nextYear;
    } else {
      daysAway = daysUntilExactDate(row.date, now);
      if (daysAway === null || daysAway < -7) continue;
      targetYear = Number(row.date.slice(0, 4)) || currentYear;
    }

    if (category !== "COMPANY_FOUNDING" && daysAway > 60) {
      continue;
    }

    const yearsCompleted =
      row.originYear != null && targetYear >= row.originYear
        ? targetYear - row.originYear
        : null;
    const [, m, d] = targetDateISO.split("-").map(Number);
    const dtLabel = new Date(targetYear, m - 1, d).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });

    markedDays.push({
      id: row.id,
      title: row.title,
      category,
      categoryLabel: meta.shortLabel,
      icon: resolvedIcon,
      date: targetDateISO,
      dateLabel: dtLabel,
      daysAway,
      originYear: row.originYear ?? null,
      yearsCompleted,
      personOrSubLabel: row.personOrSubLabel || "",
      notes: row.notes || null,
      isRecurringYearly: Boolean(row.isRecurringYearly),
    });
  }

  markedDays.sort((a, b) => {
    if (a.daysAway === 0 && b.daysAway !== 0) return -1;
    if (b.daysAway === 0 && a.daysAway !== 0) return 1;
    if (a.category === "COMPANY_FOUNDING" && b.category !== "COMPANY_FOUNDING")
      return -1;
    if (b.category === "COMPANY_FOUNDING" && a.category !== "COMPANY_FOUNDING")
      return 1;
    return a.daysAway - b.daysAway;
  });

  // 3. Approval Requests Summary
  const canApproveAll = canApproveAllChangeRequests(
    ctx.moduleAccess,
    ctx.role
  );
  const pendingApprovals = await prisma.changeApprovalRequest.findMany({
    where: canApproveAll
      ? { status: "PENDING" }
      : { requesterId: ctx.userId },
    orderBy: { createdAt: "desc" },
    take: 8,
  });

  // Helper to check if a module is visible to this role
  const hasMod = (modId: string) => {
    const def = MODULE_REGISTRY.find((m) => m.id === modId);
    if (!def) return false;
    return (
      getEffectiveSectionAccess(
        ctx.moduleAccess,
        def,
        ctx.role,
        ctx.policyAccess,
        ctx.documentAccess
      ) !== "NONE"
    );
  };

  const widgets: Record<string, unknown> = {};

  // 4. Attendance & Leave Widget
  if (hasMod("attendance")) {
    const canSeeAttendanceAll =
      ctx.isFullAccess ||
      canSeeAllOnModule(ctx.moduleAccess, "attendance", "dashboard", ctx.role) ||
      canSeeAllOnModule(ctx.moduleAccess, "attendance", "attendances", ctx.role);
    if (canSeeAttendanceAll) {
      const [todayRecords, pendingLeaves] = await Promise.all([
        prisma.attendanceRecord.findMany({
          where: { date: today, ...orgRelatedFilter },
        }),
        prisma.leaveRecord.count({
          where: { status: "PENDING", ...orgRelatedFilter },
        }),
      ]);
      widgets.attendance = {
        scope: "ALL",
        totalEmployees: activeStaff.length,
        presentToday: todayRecords.filter(
          (r) => r.status === "PRESENT" || r.status === "LATE"
        ).length,
        onLeaveToday: todayRecords.filter(
          (r) => r.status === "ON_LEAVE" || r.status === "HALF_DAY"
        ).length,
        pendingLeaves,
      };
    } else if (ctx.selfEmployeeId) {
      const [selfEmp, monthAtt, todayAtt, myLeaves] = await Promise.all([
        prisma.employee.findUnique({ where: { id: ctx.selfEmployeeId } }),
        prisma.attendanceRecord.findMany({
          where: {
            employeeId: ctx.selfEmployeeId,
            date: { startsWith: `${month}-` },
          },
        }),
        prisma.attendanceRecord.findUnique({
          where: {
            employeeId_date: { employeeId: ctx.selfEmployeeId, date: today },
          },
        }),
        prisma.leaveRecord.findMany({
          where: { employeeId: ctx.selfEmployeeId },
          orderBy: { createdAt: "desc" },
          take: 4,
        }),
      ]);
      widgets.attendance = {
        scope: "SELF",
        todayStatus: todayAtt?.status || "NOT_MARKED",
        todayCheckIn: todayAtt?.checkIn || null,
        presentThisMonth: monthAtt.filter(
          (r) => r.status === "PRESENT" || r.status === "LATE"
        ).length,
        freeLeaveQuota: selfEmp?.freeLeaveQuota ?? 12,
        recentLeaves: myLeaves,
      };
    }
  }

  // 5. Payroll / Salary Slip Widget
  if (hasMod("salary-slip") || hasMod("payroll")) {
    const [policy, monthHolidays] = await Promise.all([
      prisma.attendancePolicy.upsert({
        where: { id: "default" },
        update: {},
        create: { id: "default" },
      }),
      prisma.holiday.findMany({ where: { date: { startsWith: `${month}-` } } }),
    ]);
    const holidaySet = new Set(monthHolidays.map((h) => h.date));

    const canSeePayrollAll =
      ctx.isFullAccess ||
      canSeeAllOnModule(ctx.moduleAccess, "payroll", "dashboard", ctx.role) ||
      canSeeAllOnModule(ctx.moduleAccess, "salary-slip", "payslips", ctx.role);

    if (canSeePayrollAll) {
      const [totalCtc, paidCount] = await Promise.all([
        prisma.employee.aggregate({
          where: { isActive: true, ...orgEmployeeFilter },
          _sum: { monthlySalary: true },
        }),
        prisma.payrollRecord.count({
          where: { month, status: "PAID", ...orgRelatedFilter },
        }),
      ]);
      widgets.salarySlip = {
        scope: "ALL",
        month,
        employeeCount: activeStaff.length,
        paidCount,
        monthlyPayrollPool: totalCtc._sum.monthlySalary || 0,
      };
    } else if (ctx.selfEmployeeId) {
      const emp = await prisma.employee.findUnique({
        where: { id: ctx.selfEmployeeId },
        include: {
          attendances: { where: { date: { startsWith: `${month}-` } } },
          leaves: {
            where: {
              status: "APPROVED",
              startDate: { lte: `${month}-31` },
              endDate: { gte: `${month}-01` },
            },
          },
        },
      });
      if (emp) {
        const saved = await prisma.payrollRecord.findUnique({
          where: {
            employeeId_month: { employeeId: emp.id, month },
          },
        });
        const calc = calculateMonthlyEmployeePayroll({
          employee: emp,
          month,
          attendances: emp.attendances,
          leavesInMonth: emp.leaves,
          policy,
          holidaySet,
          bonusAmount: saved?.bonusAmount ?? 0,
          otherDeduction: saved?.otherDeduction ?? 0,
        });
        widgets.salarySlip = {
          scope: "SELF",
          month,
          netPayable: calc.netPayable,
          grossSalary: calc.grossSalary,
          status: saved?.status || "DRAFT",
          paidDate: saved?.status === "PAID" ? saved?.paidDate || null : null,
          canGenerateSlip: saved?.status === "PAID",
        };
      }
    }
  }

  // 6. Documents & TDS Certificates Widget
  if (ctx.documentAccess.canViewModule) {
    const canSeeDocsAll =
      ctx.isFullAccess ||
      canSeeAllOnModule(ctx.moduleAccess, "documents", "vault", ctx.role) ||
      canSeeAllOnModule(ctx.moduleAccess, "documents", "my-docs", ctx.role);
    if (canSeeDocsAll) {
      const [totalDocs, tdsDocs, ndaDocs] = await Promise.all([
        prisma.employeeDocument.count({ where: orgRelatedFilter }),
        prisma.employeeDocument.count({
          where: { category: "TDS_CERTIFICATE", ...orgRelatedFilter },
        }),
        prisma.employeeDocument.count({
          where: { category: "NDA_AGREEMENT", ...orgRelatedFilter },
        }),
      ]);
      widgets.documents = {
        scope: "ALL",
        totalDocs,
        tdsDocs,
        ndaDocs,
      };
    } else if (ctx.selfEmployeeId) {
      const allowedCats = Object.entries(ctx.documentAccess.categories)
        .filter(([, p]) => p.view)
        .map(([k]) => k);
      const myDocs = await prisma.employeeDocument.findMany({
        where: {
          employeeId: ctx.selfEmployeeId,
          status: "APPROVED",
          category: { in: allowedCats },
        },
        select: { id: true, category: true, title: true },
      });
      widgets.documents = {
        scope: "SELF",
        totalDocs: myDocs.length,
        tdsDocs: myDocs.filter((d) => d.category === "TDS_CERTIFICATE").length,
        ndaUploaded: myDocs.some((d) => d.category === "NDA_AGREEMENT"),
      };
    }
  }

  // 7. Organization Policies Widget
  if (ctx.policyAccess !== "HIDDEN") {
    const policies = await prisma.organizationPolicy.findMany({
      where: { isPublished: true },
      orderBy: { updatedAt: "desc" },
      take: 4,
    });
    widgets.policies = {
      access: ctx.policyAccess,
      count: policies.length,
      items: policies.map((p) => {
        let ackList: Array<{ userId: string }> = [];
        try {
          ackList = JSON.parse(p.acknowledgedByJson || "[]");
        } catch {}
        return {
          id: p.id,
          title: p.title,
          category: p.category,
          version: p.version,
          acknowledged: ackList.some((a) => a.userId === ctx.userId),
        };
      }),
    };
  }

  // 8. Assets Widget
  if (hasMod("assets")) {
    const canSeeAssetsAll =
      ctx.isFullAccess ||
      canSeeAllOnModule(ctx.moduleAccess, "assets", undefined, ctx.role);
    const assetRecords = await prisma.hrRecord.findMany({
      where: {
        module: "ASSETS",
        ...(canSeeAssetsAll
          ? orgRelatedFilter
          : { employeeId: ctx.selfEmployeeId || "__none__" }),
      },
      take: 5,
      orderBy: { createdAt: "desc" },
    });
    widgets.assets = {
      scope: canSeeAssetsAll ? "ALL" : "SELF",
      count: assetRecords.length,
      items: assetRecords.map((a) => ({
        id: a.id,
        title: a.title,
        status: a.status,
        category: a.category,
      })),
    };
  }

  // 9. Stock Widget
  if (hasMod("stock")) {
    const canSeeStockAll =
      ctx.isFullAccess ||
      canSeeAllOnModule(ctx.moduleAccess, "stock", "inventory", ctx.role);
    const stockItems = await prisma.stockItem.findMany({
      where: canSeeStockAll ? undefined : { createdByEmail: ctx.userEmail },
    });
    widgets.stock = {
      scope: canSeeStockAll ? "ALL" : "SELF",
      totalItems: stockItems.length,
      lowStockCount: stockItems.filter((i) => i.quantity <= i.minThreshold)
        .length,
    };
  }

  // 10. Upcoming Public Holidays Widget
  if (hasMod("holidays")) {
    const upcomingHolidays = await prisma.holiday.findMany({
      where: { date: { gte: today } },
      orderBy: { date: "asc" },
      take: 5,
    });
    if (upcomingHolidays.length < 4) {
      const yearPrefix = today.slice(0, 4);
      const recentHolidays = await prisma.holiday.findMany({
        where: { date: { gte: `${yearPrefix}-01-01`, lt: today } },
        orderBy: { date: "desc" },
        take: 4 - upcomingHolidays.length,
      });
      const seen = new Set(upcomingHolidays.map((h) => h.id));
      widgets.holidays = [
        ...upcomingHolidays,
        ...recentHolidays.reverse().filter((h) => !seen.has(h.id)),
      ];
    } else {
      widgets.holidays = upcomingHolidays;
    }
  }

  const policyRow = await prisma.attendancePolicy.findUnique({
    where: { id: "default" },
  });

  // 11. Unified Role-Scoped Notifications Feed (capped at 40, newest-first)
  const notifications: DashboardNotificationItem[] = [];

  // 11a. APPROVALS notifications (pending + recent decisions for approvers, own history for employees)
  if (canApproveAll) {
    const [pendingReqRows, recentReviewedRows] = await Promise.all([
      prisma.changeApprovalRequest.findMany({
        where: { status: "PENDING" },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      prisma.changeApprovalRequest.findMany({
        where: { status: { in: ["APPROVED", "REJECTED"] } },
        orderBy: { reviewedAt: "desc" },
        take: 6,
      }),
    ]);
    for (const r of [...pendingReqRows, ...recentReviewedRows]) {
      const isPending = r.status === "PENDING";
      notifications.push({
        id: `approval-${r.id}`,
        category: "APPROVALS",
        title: r.title,
        message: isPending
          ? `Submitted by ${r.requesterName} (${r.requesterRole}) • ${r.module} (${r.actionType})`
          : `${r.status === "APPROVED" ? "Approved" : "Rejected"}${
              r.reviewedBy ? ` by ${r.reviewedBy}` : ""
            }${r.reviewNote ? ` — "${r.reviewNote}"` : ""}`,
        status: r.status,
        createdAt: (r.reviewedAt || r.createdAt).toISOString(),
        href: "/dashboard#approvals",
        actionLabel: isPending ? "Review" : "Open",
        unread: isPending,
      });
    }
  } else {
    const myReqRows = await prisma.changeApprovalRequest.findMany({
      where: { requesterId: ctx.userId },
      orderBy: { createdAt: "desc" },
      take: 12,
    });
    for (const r of myReqRows) {
      const isPending = r.status === "PENDING";
      notifications.push({
        id: `approval-${r.id}`,
        category: "APPROVALS",
        title: r.title,
        message: isPending
          ? `Pending Admin / Manager review • ${r.module} (${r.actionType})`
          : `${r.status === "APPROVED" ? "Approved" : "Rejected"}${
              r.reviewedBy ? ` by ${r.reviewedBy}` : ""
            }${r.reviewNote ? ` — "${r.reviewNote}"` : ""}`,
        status: r.status,
        createdAt: (r.reviewedAt || r.createdAt).toISOString(),
        href: "/dashboard#approvals",
        actionLabel: "Open",
        unread: !isPending && !r.requesterNotified,
      });
    }
  }

  // 11b. DOCUMENTS notifications (pending e-sign + recently issued vault documents)
  if (ctx.documentAccess.canViewModule) {
    const canSeeDocsAll =
      ctx.isFullAccess ||
      canSeeAllOnModule(ctx.moduleAccess, "documents", "vault", ctx.role) ||
      canSeeAllOnModule(ctx.moduleAccess, "documents", "my-docs", ctx.role);

    const allowedCats = Object.entries(ctx.documentAccess.categories)
      .filter(([, p]) => p.view)
      .map(([k]) => k);

    const docBaseWhere = canSeeDocsAll
      ? { ...orgRelatedFilter }
      : ctx.selfEmployeeId && allowedCats.length > 0
      ? {
          employeeId: ctx.selfEmployeeId,
          status: "APPROVED",
          category: { in: allowedCats },
        }
      : null;

    if (docBaseWhere) {
      const [pendingESignDocs, recentVaultDocs] = await Promise.all([
        prisma.employeeDocument.findMany({
          where: {
            ...docBaseWhere,
            requiresESign: true,
            eSignStatus: { not: "SIGNED" },
          },
          include: { employee: { select: { name: true } } },
          orderBy: { createdAt: "desc" },
          take: 8,
        }),
        prisma.employeeDocument.findMany({
          where: docBaseWhere,
          include: { employee: { select: { name: true } } },
          orderBy: { createdAt: "desc" },
          take: 6,
        }),
      ]);

      const seenDocIds = new Set<string>();
      for (const doc of pendingESignDocs) {
        seenDocIds.add(doc.id);
        const catLabel = doc.category.replace(/_/g, " ");
        notifications.push({
          id: `doc-esign-${doc.id}`,
          category: "DOCUMENTS",
          title: `E-Sign Required: ${doc.title}`,
          message: `${doc.employee?.name ? `${doc.employee.name} • ` : ""}${catLabel}${
            doc.eSignLabel ? ` • ${doc.eSignLabel}` : " • Awaiting digital signature"
          }`,
          status: "ACTION_REQUIRED",
          createdAt: doc.createdAt.toISOString(),
          href: "/documents",
          actionLabel: "Sign Now",
          unread: true,
        });
      }

      for (const doc of recentVaultDocs) {
        if (seenDocIds.has(doc.id)) continue;
        const catLabel = doc.category.replace(/_/g, " ");
        notifications.push({
          id: `doc-vault-${doc.id}`,
          category: "DOCUMENTS",
          title: doc.title,
          message: `${doc.employee?.name ? `${doc.employee.name} • ` : ""}${catLabel} • Issued by ${doc.uploadedByName}`,
          status: doc.eSignStatus === "SIGNED" ? "APPROVED" : "INFO",
          createdAt: doc.createdAt.toISOString(),
          href: "/documents",
          actionLabel: "Open",
          unread: false,
        });
      }
    }
  }

  // 11c. LOANS_PAYROLL notifications (actionable loans + latest PAID salary slip)
  if (hasMod("payroll") || hasMod("salary-slip")) {
    const canSeePayrollAll =
      ctx.isFullAccess ||
      canSeeAllOnModule(ctx.moduleAccess, "payroll", "dashboard", ctx.role) ||
      canSeeAllOnModule(ctx.moduleAccess, "salary-slip", "payslips", ctx.role);

    const loanWhere = canSeePayrollAll
      ? {
          ...orgRelatedFilter,
          status: {
            in: [
              "REQUESTED",
              "PENDING",
              "PROPOSED",
              "AWAITING_ESIGN",
              "PENDING_DISBURSEMENT",
              "APPROVED",
            ],
          },
        }
      : ctx.selfEmployeeId
      ? {
          employeeId: ctx.selfEmployeeId,
          status: {
            in: [
              "PROPOSED",
              "AWAITING_ESIGN",
              "REQUESTED",
              "PENDING",
              "PENDING_DISBURSEMENT",
              "APPROVED",
            ],
          },
        }
      : null;

    if (loanWhere) {
      const actionableLoans = await prisma.employeeLoan.findMany({
        where: loanWhere,
        include: { employee: { select: { name: true } } },
        orderBy: { updatedAt: "desc" },
        take: 8,
      });

      for (const loan of actionableLoans) {
        const stage = normalizeLoanStage(loan.status);
        const kindLabel =
          loan.kind === "SALARY_ADVANCE" ? "Salary Advance" : "Employee Loan";
        const amountLabel = `₹${(loan.principalAmount || 0).toLocaleString("en-IN")}`;
        const empPrefix = loan.employee?.name ? `${loan.employee.name} • ` : "";

        if (stage === "PROPOSED" || stage === "AWAITING_ESIGN") {
          const isSelfLoan = loan.employeeId === ctx.selfEmployeeId;
          notifications.push({
            id: `loan-${loan.id}`,
            category: "LOANS_PAYROLL",
            title: `${kindLabel} Proposal: ${loan.title}`,
            message: `${empPrefix}${amountLabel} (${loan.loanNumber}) — ${
              stage === "AWAITING_ESIGN"
                ? "Awaiting digital e-sign on sanction letter"
                : "Awaiting requester decision & sanction e-sign"
            }`,
            status: "ACTION_REQUIRED",
            createdAt: (loan.proposedAt || loan.updatedAt || loan.createdAt).toISOString(),
            href: "/payroll?tab=loans-advances",
            actionLabel:
              stage === "AWAITING_ESIGN" && isSelfLoan ? "Sign Now" : "Review",
            unread: true,
          });
        } else if (stage === "REQUESTED") {
          notifications.push({
            id: `loan-${loan.id}`,
            category: "LOANS_PAYROLL",
            title: `${kindLabel} Request: ${loan.title}`,
            message: `${empPrefix}${amountLabel} (${loan.loanNumber}) — ${
              canSeePayrollAll
                ? "Awaiting Admin / Manager review & proposal"
                : "Submitted for Admin / Manager review"
            }`,
            status: canSeePayrollAll ? "ACTION_REQUIRED" : "PENDING",
            createdAt: (loan.updatedAt || loan.createdAt).toISOString(),
            href: "/payroll?tab=loans-advances",
            actionLabel: canSeePayrollAll ? "Review" : "Open",
            unread: canSeePayrollAll,
          });
        } else if (stage === "PENDING_DISBURSEMENT") {
          notifications.push({
            id: `loan-${loan.id}`,
            category: "LOANS_PAYROLL",
            title: `Ready for Disbursement: ${loan.title}`,
            message: `${empPrefix}${amountLabel} (${loan.loanNumber}) — Sanction signed & queued for payout`,
            status: canSeePayrollAll ? "ACTION_REQUIRED" : "PENDING",
            createdAt: (loan.employeeSignedAt || loan.updatedAt || loan.createdAt).toISOString(),
            href: "/payroll?tab=loans-advances",
            actionLabel: canSeePayrollAll ? "Review" : "Open",
            unread: canSeePayrollAll,
          });
        }
      }
    }

    // Latest PAID PayrollRecord salary slip notification(s)
    const seenPayrollIds = new Set<string>();
    if (ctx.selfEmployeeId) {
      const latestSelfPaid = await prisma.payrollRecord.findMany({
        where: { employeeId: ctx.selfEmployeeId, status: "PAID" },
        orderBy: [{ month: "desc" }, { updatedAt: "desc" }],
        take: 2,
      });
      for (const pr of latestSelfPaid) {
        seenPayrollIds.add(pr.id);
        notifications.push({
          id: `payroll-${pr.id}`,
          category: "LOANS_PAYROLL",
          title: `Salary Slip Paid (${pr.month})`,
          message: `Net payable ₹${(pr.netPayable || 0).toLocaleString("en-IN", {
            maximumFractionDigits: 2,
          })}${pr.paidDate ? ` • Paid on ${pr.paidDate}` : ""}`,
          status: "PAID",
          createdAt: (pr.updatedAt || pr.createdAt).toISOString(),
          href: "/salary-slips",
          actionLabel: "View Slip",
          unread: false,
        });
      }
    }

    if (canSeePayrollAll) {
      const recentOrgPaid = await prisma.payrollRecord.findMany({
        where: { status: "PAID", ...orgRelatedFilter },
        include: { employee: { select: { name: true } } },
        orderBy: { updatedAt: "desc" },
        take: 4,
      });
      for (const pr of recentOrgPaid) {
        if (seenPayrollIds.has(pr.id)) continue;
        seenPayrollIds.add(pr.id);
        notifications.push({
          id: `payroll-${pr.id}`,
          category: "LOANS_PAYROLL",
          title: `Salary Slip Paid: ${pr.employee?.name || "Employee"} (${pr.month})`,
          message: `Net payable ₹${(pr.netPayable || 0).toLocaleString("en-IN", {
            maximumFractionDigits: 2,
          })}${pr.paidDate ? ` • Paid on ${pr.paidDate}` : ""}`,
          status: "PAID",
          createdAt: (pr.updatedAt || pr.createdAt).toISOString(),
          href: "/salary-slips",
          actionLabel: "View Slip",
          unread: false,
        });
      }
    }
  }

  // 11d. ANNOUNCEMENTS notifications (deduplicated active announcements + upcoming 7d birthdays/anniversaries/holidays)
  const seenAnnKeys = new Set<string>();
  for (const ann of announcements) {
    const key = `${(ann.title || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")}::${(ann.message || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")}`;
    if (seenAnnKeys.has(key)) continue;
    seenAnnKeys.add(key);
    notifications.push({
      id: `ann-${ann.id}`,
      category: "ANNOUNCEMENTS",
      title: ann.title,
      message: `${ann.message}${ann.createdBy ? ` — ${ann.createdBy}` : ""}`,
      status: ann.priority === "IMPORTANT" ? "ACTION_REQUIRED" : "INFO",
      createdAt: ann.createdAt.toISOString(),
      href: "/dashboard",
      actionLabel: "Open",
      unread: ann.priority === "IMPORTANT",
    });
  }

  for (const b of birthdays) {
    if (b.daysAway >= 0 && b.daysAway <= 7) {
      notifications.push({
        id: `bday-${b.id}`,
        category: "ANNOUNCEMENTS",
        title: `Birthday: ${b.name}`,
        message: `${
          b.daysAway === 0
            ? "Celebrating today!"
            : b.daysAway === 1
            ? "Tomorrow"
            : `In ${b.daysAway} days (${b.dateLabel})`
        } • ${b.designation} (${b.department})`,
        status: "INFO",
        createdAt: now.toISOString(),
        href: "/holidays?tab=celebrations-calendar",
        actionLabel: "Open",
        unread: b.daysAway === 0,
      });
    }
  }

  for (const a of anniversaries) {
    if (a.daysAway >= 0 && a.daysAway <= 7) {
      notifications.push({
        id: `anniv-${a.id}`,
        category: "ANNOUNCEMENTS",
        title: `Work Anniversary: ${a.name} (${a.yearsCompleted} Yr${
          a.yearsCompleted === 1 ? "" : "s"
        })`,
        message: `${
          a.daysAway === 0
            ? "Celebrating today!"
            : a.daysAway === 1
            ? "Tomorrow"
            : `In ${a.daysAway} days (${a.dateLabel})`
        } • ${a.designation} (${a.department})`,
        status: "INFO",
        createdAt: now.toISOString(),
        href: "/holidays?tab=celebrations-calendar",
        actionLabel: "Open",
        unread: a.daysAway === 0,
      });
    }
  }

  if (hasMod("holidays")) {
    const upcomingSevenDayHolidays = await prisma.holiday.findMany({
      where: { date: { gte: today } },
      orderBy: { date: "asc" },
      take: 10,
    });
    for (const h of upcomingSevenDayHolidays) {
      const daysAway = daysUntilExactDate(h.date, now);
      if (daysAway !== null && daysAway >= 0 && daysAway <= 7) {
        notifications.push({
          id: `holiday-${h.id}`,
          category: "ANNOUNCEMENTS",
          title: `Upcoming Holiday: ${h.name}`,
          message: `${
            daysAway === 0
              ? "Today"
              : daysAway === 1
              ? "Tomorrow"
              : `In ${daysAway} days`
          } (${h.date})${h.notes ? ` • ${h.notes}` : ""}`,
          status: "INFO",
          createdAt: now.toISOString(),
          href: "/holidays?tab=public-holidays",
          actionLabel: "Open",
          unread: daysAway === 0,
        });
      }
    }
  }

  notifications.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const cappedNotifications = notifications.slice(0, 40);

  return NextResponse.json({
    user: {
      name: ctx.userName,
      role: ctx.role,
      isFullAccess: ctx.isFullAccess,
      dataScope: ctx.dataScope,
    },
    workingDays: parseWorkingDays(policyRow?.workingDays),
    availableRoles,
    announcements,
    celebrations: {
      birthdays,
      anniversaries,
      markedDays,
    },
    customIcons,
    approvals: pendingApprovals.map((r) => ({
      id: r.id,
      requesterName: r.requesterName,
      requesterRole: r.requesterRole,
      module: r.module,
      actionType: r.actionType,
      title: r.title,
      status: r.status,
      createdAt: r.createdAt,
    })),
    notifications: cappedNotifications,
    widgets,
  });
}

// Create Announcement (Admin & Manager Only)
export async function POST(req: NextRequest) {
  const ctx = await getAccessContext();
  if (!ctx || !ctx.isFullAccess) {
    return NextResponse.json(
      { error: "Only Admin and Manager can post announcements." },
      { status: 403 }
    );
  }
  const body = await req.json();
  const title = String(body.title || "").trim();
  const message = String(body.message || "").trim();
  const priority = ["INFO", "IMPORTANT", "CELEBRATION"].includes(
    String(body.priority || "").toUpperCase()
  )
    ? String(body.priority).toUpperCase()
    : "INFO";
  const expiresAt = body.expiresAt ? String(body.expiresAt) : null;
  const targetRoles = normalizeTargetRoles(body.targetRoles);

  if (!title || !message) {
    return NextResponse.json(
      { error: "Title and announcement message are required." },
      { status: 400 }
    );
  }

  const created = await prisma.announcement.create({
    data: {
      title,
      message,
      priority,
      targetRolesJson: JSON.stringify(targetRoles),
      expiresAt,
      isActive: true,
      createdBy: `${ctx.userName} (${ctx.role})`,
    },
  });

  return NextResponse.json(
    {
      announcement: {
        ...created,
        targetRoles,
      },
    },
    { status: 201 }
  );
}

export async function DELETE(req: NextRequest) {
  const ctx = await getAccessContext();
  if (!ctx || !ctx.isFullAccess) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Announcement ID required" }, { status: 400 });
  }
  await prisma.announcement.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
