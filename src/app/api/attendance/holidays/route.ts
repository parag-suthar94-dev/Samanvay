import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureBootstrapped } from "@/lib/prisma";
import {
  createChangeApprovalRequest,
  getAccessContext,
} from "@/lib/server-access";
import { canWriteAllOnRoute, canWriteOnRoute, getSubItemAccess } from "@/lib/rbac";
import {
  inferHolidayIconFromName,
  normalizeHolidayIconId,
} from "@/lib/holiday-icons";
import { loadCustomHolidayIconsFromDb } from "@/lib/holiday-icons-server";
import {
  ensureAutoYearlyHolidays,
  getAutoSyncHolidayFlag,
} from "@/lib/holiday-rollover";

export async function GET(req: NextRequest) {
  await ensureBootstrapped();
  await ensureAutoYearlyHolidays();
  const year = req.nextUrl.searchParams.get("year");

  const [holidays, customIcons] = await Promise.all([
    prisma.holiday.findMany({
      where: year ? { date: { startsWith: `${year}-` } } : undefined,
      orderBy: { date: "asc" },
    }),
    loadCustomHolidayIconsFromDb(),
  ]);

  let rollover: {
    autoSyncYearlyHolidays: boolean;
    rolloverRecord: Awaited<
      ReturnType<typeof prisma.holidayYearRollover.findUnique>
    >;
    prevYearCount: number;
  } | null = null;

  if (year && /^\d{4}$/.test(year)) {
    const targetYr = Number(year);
    const [autoSyncYearlyHolidays, rolloverRecord, prevYearCount] =
      await Promise.all([
        getAutoSyncHolidayFlag(),
        prisma.holidayYearRollover.findUnique({
          where: { targetYear: targetYr },
        }),
        prisma.holiday.count({
          where: { date: { startsWith: `${targetYr - 1}-` } },
        }),
      ]);
    rollover = {
      autoSyncYearlyHolidays,
      rolloverRecord,
      prevYearCount,
    };
  }

  return NextResponse.json({ holidays, rollover, customIcons });
}

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    await loadCustomHolidayIconsFromDb();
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
            "Read & Request and Read-Only roles cannot add or update holidays.",
        },
        { status: 403 }
      );
    }
    const body = await req.json();
    const canDirectWrite =
      ctx.isFullAccess ||
      canWriteAllOnRoute(pubHolAccess) ||
      canWriteAllOnRoute(holCfgAccess) ||
      canWriteAllOnRoute(attCfgAccess);
    if (!canDirectWrite) {
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "HOLIDAYS",
        actionType: "UPSERT_HOLIDAY",
        title: `Add/update holiday "${body.name || "Holiday List"}"`,
        proposedData: body,
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message: "Holiday update submitted for Admin/Manager approval.",
        },
        { status: 202 }
      );
    }

    // Support bulk array `holidays: [...]` OR single holiday object
    const items: Array<{
      id?: string;
      date: string;
      name: string;
      type?: string;
      icon?: string | null;
      notes?: string | null;
    }> = Array.isArray(body.holidays) ? body.holidays : [body];

    const created = [];
    for (const item of items) {
      const itemId = item.id ? String(item.id).trim() : "";
      const date = String(item.date || "").trim();
      const name = String(item.name || "").trim();
      const type = String(item.type || "PUBLIC").toUpperCase();
      const notes = item.notes ? String(item.notes).trim() : null;
      const icon =
        normalizeHolidayIconId(item.icon) ?? inferHolidayIconFromName(name, type);

      if (!date || !name) continue;

      if (itemId) {
        const existingById = await prisma.holiday.findUnique({
          where: { id: itemId },
        });
        if (existingById) {
          if (date !== existingById.date) {
            const conflicting = await prisma.holiday.findUnique({
              where: { date },
            });
            if (conflicting && conflicting.id !== itemId) {
              return NextResponse.json(
                { error: "Another holiday already exists on this date." },
                { status: 400 }
              );
            }
          }
          const updated = await prisma.holiday.update({
            where: { id: itemId },
            data: { date, name, type, icon, notes },
          });
          created.push(updated);
          continue;
        }
      }

      const upserted = await prisma.holiday.upsert({
        where: { date },
        update: { name, type, icon, notes },
        create: { date, name, type, icon, notes },
      });
      created.push(upserted);
    }

    if (created.length === 0) {
      return NextResponse.json(
        { error: "Holiday date and name are required." },
        { status: 400 }
      );
    }

    return NextResponse.json({ holidays: created }, { status: 201 });
  } catch (err) {
    console.error("Create holiday error:", err);
    return NextResponse.json(
      { error: "Failed to save holiday." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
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
            "Read & Request and Read-Only roles cannot delete holidays.",
        },
        { status: 403 }
      );
    }
    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { error: "Holiday ID required." },
        { status: 400 }
      );
    }
    const canDirectWrite =
      ctx.isFullAccess ||
      canWriteAllOnRoute(pubHolAccess) ||
      canWriteAllOnRoute(holCfgAccess) ||
      canWriteAllOnRoute(attCfgAccess);
    if (!canDirectWrite) {
      const existing = await prisma.holiday.findUnique({ where: { id } });
      const approval = await createChangeApprovalRequest({
        ctx,
        module: "HOLIDAYS",
        actionType: "DELETE_HOLIDAY",
        targetId: id,
        title: `Remove Public Holiday: ${existing?.name || id} (${existing?.date || ""})`,
        proposedData: { id, name: existing?.name || id, date: existing?.date || "" },
      });
      return NextResponse.json(
        {
          pendingApproval: true,
          approvalId: approval.id,
          message:
            "Holiday removal submitted for Admin/Manager approval. Showing last approved holiday list until approved.",
        },
        { status: 202 }
      );
    }
    await prisma.holiday.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Delete holiday error:", err);
    return NextResponse.json(
      { error: "Failed to delete holiday." },
      { status: 500 }
    );
  }
}
