import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrapped, prisma } from "@/lib/prisma";
import {
  createChangeApprovalRequest,
  getAccessContext,
  resolveScopedEmployeeIds,
} from "@/lib/server-access";
import {
  canWriteAllOnRoute,
  canWriteOnRoute,
  getSubItemAccess,
} from "@/lib/rbac";
import { doesEmployeeBelongToOrg } from "@/lib/organization-store";
import { ensureAutoYearlyHolidays } from "@/lib/holiday-rollover";
import { loadCustomHolidayIconsFromDb } from "@/lib/holiday-icons-server";
import {
  getHolidayCategoryMeta,
  inferHolidayIconFromName,
  normalizeHolidayIconId,
} from "@/lib/holiday-icons";
import { parseWorkingDays } from "@/lib/utils";
import {
  defaultIconForMarkedCategory,
  doesEmployeeMatchCelebrationOrg,
  formatOrdinal,
  MARKED_DAY_CATEGORY_META,
  normalizeMarkedDayCategory,
  projectMonthDayToYear,
  type MarkedDayRecord,
  type UnifiedCalendarEvent,
} from "@/lib/celebrations";

function checkHolidaysWritePermissions(ctx: NonNullable<Awaited<ReturnType<typeof getAccessContext>>>) {
  const calAccess = getSubItemAccess(
    ctx.moduleAccess,
    "holidays",
    "celebrations-calendar",
    ctx.role
  );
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
  const canManage =
    ctx.isFullAccess ||
    canWriteOnRoute(calAccess) ||
    canWriteOnRoute(pubHolAccess) ||
    canWriteOnRoute(holCfgAccess);
  const canDirectWrite =
    ctx.isFullAccess ||
    canWriteAllOnRoute(calAccess) ||
    canWriteAllOnRoute(pubHolAccess) ||
    canWriteAllOnRoute(holCfgAccess);
  return { canManage, canDirectWrite };
}

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  await ensureAutoYearlyHolidays();

  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const yearParam = req.nextUrl.searchParams.get("year");
  const targetYear =
    yearParam && /^\d{4}$/.test(yearParam)
      ? Number(yearParam)
      : new Date().getFullYear();

  const explicitOrgId = req.nextUrl.searchParams.get("orgId");
  const scope = await resolveScopedEmployeeIds(ctx, explicitOrgId);
  if (scope.forbiddenOrg) {
    return NextResponse.json(
      { error: "You do not have access to this organization." },
      { status: 403 }
    );
  }

  const activeOrg = scope.orgCtx.activeOrganization;
  const activeOrgId = activeOrg.id || "default";
  const { canManage } = checkHolidaysWritePermissions(ctx);

  const [customIcons, holidays, markedRows, allActiveEmployees] =
    await Promise.all([
      loadCustomHolidayIconsFromDb(),
      prisma.holiday.findMany({
        where: { date: { startsWith: `${targetYear}-` } },
        orderBy: { date: "asc" },
      }),
      prisma.markedDay.findMany({
        where: {
          organizationId: { in: [activeOrgId, "ALL"] },
        },
        orderBy: [{ monthDay: "asc" }, { createdAt: "asc" }],
      }),
      prisma.employee.findMany({
        where: { isActive: true },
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
        orderBy: { name: "asc" },
      }),
    ]);

  // Scope employees to active organization (and allowed orgs if non-admin)
  const orgEmployees = allActiveEmployees.filter((emp) => {
    if (!scope.isAdmin && !scope.allowedOrgEmployeeIds.has(emp.id)) {
      return false;
    }
    return doesEmployeeMatchCelebrationOrg(
      emp,
      activeOrg,
      scope.orgCtx.organizations,
      doesEmployeeBelongToOrg
    );
  });

  const events: UnifiedCalendarEvent[] = [];

  // 1. Public & Festival Holidays
  for (const h of holidays) {
    const catMeta = getHolidayCategoryMeta(h.type);
    const resolvedIcon =
      normalizeHolidayIconId(h.icon) ?? inferHolidayIconFromName(h.name, h.type);
    events.push({
      uid: `holiday-${h.id}`,
      source: "PUBLIC_HOLIDAY",
      sourceId: h.id,
      date: h.date,
      rawDate: h.date,
      monthDay: h.date.slice(5),
      title: h.name,
      subtitle: (h.notes || "").trim() || catMeta.label,
      badgeLabel: catMeta.label,
      icon: resolvedIcon,
      photoUrl: null,
      isWorkOff: true,
      yearsCompleted: null,
      originYear: null,
      markedCategory: null,
      holidayType: h.type,
      isRecurringYearly: false,
      notes: h.notes || null,
      canEdit: canManage,
    });
  }

  // 2. Active Organization Employees' Birthdays
  for (const emp of orgEmployees) {
    if (emp.dob && /^\d{4}-\d{2}-\d{2}$/.test(emp.dob)) {
      const mmDd = emp.dob.slice(5);
      const projected = projectMonthDayToYear(mmDd, targetYear);
      events.push({
        uid: `emp-bday-${emp.id}-${targetYear}`,
        source: "EMPLOYEE_BIRTHDAY",
        sourceId: emp.id,
        date: projected,
        rawDate: emp.dob,
        monthDay: mmDd,
        title: `${emp.name}'s Birthday`,
        subtitle: `${emp.designation} • ${emp.department}`,
        badgeLabel: "Team Birthday",
        icon: "birthday-cake",
        photoUrl: emp.photoUrl || null,
        isWorkOff: false,
        yearsCompleted: null,
        originYear: null,
        markedCategory: null,
        holidayType: null,
        isRecurringYearly: true,
        notes: `${emp.empCode} • ${emp.department}`,
        canEdit: false,
      });
    }

    // 3. Active Organization Employees' Work Anniversaries
    if (emp.joinDate && /^\d{4}-\d{2}-\d{2}$/.test(emp.joinDate)) {
      const joinYear = Number(emp.joinDate.slice(0, 4));
      if (Number.isFinite(joinYear) && joinYear <= targetYear) {
        const mmDd = emp.joinDate.slice(5);
        const projected = projectMonthDayToYear(mmDd, targetYear);
        const years = targetYear - joinYear;
        events.push({
          uid: `emp-anniv-${emp.id}-${targetYear}`,
          source: "WORK_ANNIVERSARY",
          sourceId: emp.id,
          date: projected,
          rawDate: emp.joinDate,
          monthDay: mmDd,
          title:
            years >= 1
              ? `${emp.name} — ${formatOrdinal(years)} Work Anniversary`
              : `${emp.name} Joined Team`,
          subtitle: `${emp.designation} • ${emp.department} (Joined ${joinYear})`,
          badgeLabel:
            years >= 1
              ? `${formatOrdinal(years)} Work Anniversary`
              : `Joined ${joinYear}`,
          icon: "work-anniversary",
          photoUrl: emp.photoUrl || null,
          isWorkOff: false,
          yearsCompleted: years,
          originYear: joinYear,
          markedCategory: null,
          holidayType: null,
          isRecurringYearly: true,
          notes:
            years >= 1
              ? `Celebrating ${years} year${years === 1 ? "" : "s"} with ${
                  activeOrg.brandName || activeOrg.companyName
                }`
              : `First day with ${activeOrg.brandName || activeOrg.companyName}`,
          canEdit: false,
        });
      }
    }
  }

  // 4. Manually Marked Special Days (Company Founding Day, Birthdays, Anniversaries, Milestones)
  const serializedMarked: MarkedDayRecord[] = [];
  for (const row of markedRows) {
    const category = normalizeMarkedDayCategory(row.category);
    const meta = MARKED_DAY_CATEGORY_META[category];
    const resolvedIcon =
      normalizeHolidayIconId(row.icon) ?? defaultIconForMarkedCategory(category);

    serializedMarked.push({
      id: row.id,
      organizationId: row.organizationId,
      date: row.date,
      monthDay: row.monthDay,
      originYear: row.originYear ?? null,
      title: row.title,
      category,
      personOrSubLabel: row.personOrSubLabel || "",
      icon: resolvedIcon,
      notes: row.notes || null,
      isRecurringYearly: Boolean(row.isRecurringYearly),
      createdBy: row.createdBy || null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });

    if (row.isRecurringYearly) {
      if (
        row.originYear != null &&
        targetYear < row.originYear &&
        !row.date.startsWith(`${targetYear}-`)
      ) {
        continue;
      }
      const projected = projectMonthDayToYear(row.monthDay, targetYear);
      const years =
        row.originYear != null && targetYear >= row.originYear
          ? targetYear - row.originYear
          : null;

      let badgeLabel = meta.shortLabel;
      if (category === "COMPANY_FOUNDING") {
        badgeLabel =
          years != null && years >= 1
            ? `Company Founding • ${formatOrdinal(years)} Year`
            : row.originYear != null && years === 0
            ? `Company Founded (${row.originYear})`
            : "Company Founding Day";
      } else if (years != null && years >= 1) {
        badgeLabel = `${meta.shortLabel} • ${formatOrdinal(years)} Year`;
      }

      const subtitleParts: string[] = [];
      if (row.personOrSubLabel.trim()) {
        subtitleParts.push(row.personOrSubLabel.trim());
      }
      if (row.originYear != null) {
        subtitleParts.push(
          years != null && years >= 1
            ? `Since ${row.originYear} (${years} yr${years === 1 ? "" : "s"})`
            : `Started ${row.originYear}`
        );
      }
      if (row.notes?.trim()) {
        subtitleParts.push(row.notes.trim());
      }

      events.push({
        uid: `marked-${row.id}-${targetYear}`,
        source: "MARKED_DAY",
        sourceId: row.id,
        date: projected,
        rawDate: row.date,
        monthDay: row.monthDay,
        title: row.title,
        subtitle:
          subtitleParts.join(" • ") || meta.defaultSubtitle,
        badgeLabel,
        icon: resolvedIcon,
        photoUrl: null,
        isWorkOff: false,
        yearsCompleted: years,
        originYear: row.originYear ?? null,
        markedCategory: category,
        holidayType: null,
        isRecurringYearly: true,
        notes: row.notes || null,
        canEdit: canManage,
        personOrSubLabel: row.personOrSubLabel || "",
      });
    } else if (row.date.startsWith(`${targetYear}-`)) {
      const years =
        row.originYear != null && targetYear >= row.originYear
          ? targetYear - row.originYear
          : null;
      events.push({
        uid: `marked-${row.id}-${targetYear}`,
        source: "MARKED_DAY",
        sourceId: row.id,
        date: row.date,
        rawDate: row.date,
        monthDay: row.monthDay,
        title: row.title,
        subtitle:
          [row.personOrSubLabel.trim(), row.notes?.trim()]
            .filter(Boolean)
            .join(" • ") || meta.defaultSubtitle,
        badgeLabel:
          years != null && years >= 1
            ? `${meta.shortLabel} • ${formatOrdinal(years)} Year`
            : meta.shortLabel,
        icon: resolvedIcon,
        photoUrl: null,
        isWorkOff: false,
        yearsCompleted: years,
        originYear: row.originYear ?? null,
        markedCategory: category,
        holidayType: null,
        isRecurringYearly: false,
        notes: row.notes || null,
        canEdit: canManage,
        personOrSubLabel: row.personOrSubLabel || "",
      });
    }
  }

  const sourceOrder: Record<UnifiedCalendarEvent["source"], number> = {
    MARKED_DAY: 0,
    PUBLIC_HOLIDAY: 1,
    WORK_ANNIVERSARY: 2,
    EMPLOYEE_BIRTHDAY: 3,
  };

  events.sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    if (byDate !== 0) return byDate;
    const bySource = sourceOrder[a.source] - sourceOrder[b.source];
    if (bySource !== 0) return bySource;
    return a.title.localeCompare(b.title);
  });

  return NextResponse.json({
    year: targetYear,
    activeOrganizationId: activeOrgId,
    activeOrganizationName:
      activeOrg.companyName || activeOrg.brandName || "Workspace",
    canManage,
    workingDays: parseWorkingDays(scope.orgCtx.activePolicy.workingDays),
    events,
    markedDays: serializedMarked,
    customIcons,
  });
}

async function handleUpsertMarkedDay(req: NextRequest) {
  try {
    await ensureBootstrapped();
    await loadCustomHolidayIconsFromDb();

    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { canManage, canDirectWrite } = checkHolidaysWritePermissions(ctx);
    if (!canManage) {
      return NextResponse.json(
        {
          error:
            "Read-Only roles cannot mark or edit special days.",
        },
        { status: 403 }
      );
    }

    const body = await req.json();
    const id = body.id ? String(body.id).trim() : "";
    const date = String(body.date || "").trim();
    const title = String(body.title || "").trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json(
        { error: "Valid date (YYYY-MM-DD) is required." },
        { status: 400 }
      );
    }
    if (!title) {
      return NextResponse.json(
        { error: "Day title is required." },
        { status: 400 }
      );
    }

    const scope = await resolveScopedEmployeeIds(
      ctx,
      body.organizationId ? String(body.organizationId) : undefined
    );
    if (scope.forbiddenOrg) {
      return NextResponse.json(
        { error: "You do not have access to this organization." },
        { status: 403 }
      );
    }
    const organizationId = scope.orgCtx.activeOrganization.id || "default";

    const category = normalizeMarkedDayCategory(body.category);
    const monthDay = date.slice(5);
    const dateYear = Number(date.slice(0, 4));
    const currentYear = new Date().getFullYear();

    let originYear: number | null = null;
    if (body.originYear === null) {
      originYear = null;
    } else if (body.originYear !== undefined && String(body.originYear).trim() !== "") {
      const parsedOrigin = Number(body.originYear);
      if (
        Number.isFinite(parsedOrigin) &&
        parsedOrigin >= 1800 &&
        parsedOrigin <= 2100
      ) {
        originYear = Math.trunc(parsedOrigin);
      }
    } else if (
      (category === "COMPANY_FOUNDING" || category === "ANNIVERSARY") &&
      Number.isFinite(dateYear) &&
      dateYear <= currentYear
    ) {
      originYear = dateYear;
    }

    const personOrSubLabel = String(body.personOrSubLabel || "").trim();
    const notes = body.notes ? String(body.notes).trim() : null;
    const isRecurringYearly =
      body.isRecurringYearly === undefined
        ? true
        : Boolean(body.isRecurringYearly);
    const icon =
      normalizeHolidayIconId(body.icon) ?? defaultIconForMarkedCategory(category);

    const payload = {
      id: id || undefined,
      organizationId,
      date,
      monthDay,
      originYear,
      title,
      category,
      personOrSubLabel,
      icon,
      notes,
      isRecurringYearly,
    };

    if (!canDirectWrite) {
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "HOLIDAYS",
        actionType: "UPSERT_MARKED_DAY",
        targetId: id || null,
        title: `${id ? "Update" : "Mark"} Special Day: ${title} (${date})`,
        proposedData: payload,
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message: "Special Day update submitted for Admin/Manager approval.",
        },
        { status: 202 }
      );
    }

    if (id) {
      const existing = await prisma.markedDay.findUnique({ where: { id } });
      if (!existing) {
        return NextResponse.json(
          { error: "Marked day record not found." },
          { status: 404 }
        );
      }
      const updated = await prisma.markedDay.update({
        where: { id },
        data: {
          date,
          monthDay,
          originYear,
          title,
          category,
          personOrSubLabel,
          icon,
          notes,
          isRecurringYearly,
        },
      });
      return NextResponse.json({ markedDay: updated }, { status: 200 });
    }

    const created = await prisma.markedDay.create({
      data: {
        organizationId,
        date,
        monthDay,
        originYear,
        title,
        category,
        personOrSubLabel,
        icon,
        notes,
        isRecurringYearly,
        createdBy: `${ctx.userName} (${ctx.role})`,
      },
    });
    return NextResponse.json({ markedDay: created }, { status: 201 });
  } catch (err) {
    console.error("Save marked day error:", err);
    return NextResponse.json(
      { error: "Failed to save marked special day." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  return handleUpsertMarkedDay(req);
}

export async function PUT(req: NextRequest) {
  return handleUpsertMarkedDay(req);
}

export async function DELETE(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const ctx = await getAccessContext();
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { canManage, canDirectWrite } = checkHolidaysWritePermissions(ctx);
    if (!canManage) {
      return NextResponse.json(
        { error: "Read-Only roles cannot remove special days." },
        { status: 403 }
      );
    }

    const id = req.nextUrl.searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json(
        { error: "Marked day ID is required." },
        { status: 400 }
      );
    }

    const existing = await prisma.markedDay.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Marked day not found." },
        { status: 404 }
      );
    }

    if (!canDirectWrite) {
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "HOLIDAYS",
        actionType: "DELETE_MARKED_DAY",
        targetId: id,
        title: `Remove Marked Special Day: ${existing.title} (${existing.date})`,
        proposedData: { id, title: existing.title, date: existing.date },
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message:
            "Marked Day removal submitted for Admin/Manager approval.",
        },
        { status: 202 }
      );
    }

    await prisma.markedDay.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Delete marked day error:", err);
    return NextResponse.json(
      { error: "Failed to delete marked special day." },
      { status: 500 }
    );
  }
}
