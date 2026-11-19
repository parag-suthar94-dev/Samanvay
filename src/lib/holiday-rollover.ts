import { prisma } from "@/lib/prisma";
import {
  buildHolidayRolloverPreview,
  type HolidayRolloverPlan,
} from "@/lib/holiday-calendar-resolver";

const globalForRollover = globalThis as unknown as {
  holidayRolloverState?: {
    checkedAutoYear?: number;
    inFlightAutoSync?: Promise<AutoRolloverResult> | null;
    schedulerStarted?: boolean;
  };
};

function getRolloverState() {
  if (!globalForRollover.holidayRolloverState) {
    globalForRollover.holidayRolloverState = {};
  }
  return globalForRollover.holidayRolloverState;
}

export interface AutoRolloverResult {
  executed: boolean;
  skipped: boolean;
  reason?: string;
  targetYear: number;
  sourceYear?: number;
  syncedCount: number;
}

export function invalidateHolidayRolloverCache(): void {
  const state = getRolloverState();
  state.checkedAutoYear = undefined;
}

export async function getAutoSyncHolidayFlag(): Promise<boolean> {
  const defaultPolicy = await prisma.attendancePolicy.findFirst({
    where: { isDefault: true, isActive: true },
    select: { autoSyncYearlyHolidays: true },
  });
  if (defaultPolicy) {
    return defaultPolicy.autoSyncYearlyHolidays;
  }
  const anyActive = await prisma.attendancePolicy.findFirst({
    where: { isActive: true },
    orderBy: { createdAt: "asc" },
    select: { autoSyncYearlyHolidays: true },
  });
  return anyActive ? anyActive.autoSyncYearlyHolidays : true;
}

export async function setAutoSyncHolidayFlag(enabled: boolean): Promise<void> {
  await prisma.attendancePolicy.updateMany({
    where: { isActive: true },
    data: { autoSyncYearlyHolidays: Boolean(enabled) },
  });
  if (enabled) {
    invalidateHolidayRolloverCache();
  }
}

async function findSourceHolidaysForTargetYear(targetYear: number): Promise<{
  sourceYear: number;
  sourceHolidays: Awaited<ReturnType<typeof prisma.holiday.findMany>>;
}> {
  const prevYear = targetYear - 1;
  const directPrev = await prisma.holiday.findMany({
    where: { date: { startsWith: `${prevYear}-` } },
    orderBy: { date: "asc" },
  });
  if (directPrev.length > 0) {
    return { sourceYear: prevYear, sourceHolidays: directPrev };
  }

  // Fallback to the most recent prior year that has declared holidays
  const latestPrior = await prisma.holiday.findFirst({
    where: { date: { lt: `${targetYear}-01-01` } },
    orderBy: { date: "desc" },
    select: { date: true },
  });
  if (!latestPrior) {
    return { sourceYear: prevYear, sourceHolidays: [] };
  }
  const fallbackYear = Number(latestPrior.date.slice(0, 4));
  if (!Number.isFinite(fallbackYear) || fallbackYear >= targetYear) {
    return { sourceYear: prevYear, sourceHolidays: [] };
  }
  const priorHolidays = await prisma.holiday.findMany({
    where: { date: { startsWith: `${fallbackYear}-` } },
    orderBy: { date: "asc" },
  });
  return { sourceYear: fallbackYear, sourceHolidays: priorHolidays };
}

async function runAutoRolloverForYear(
  targetYear: number,
  markCache: boolean
): Promise<AutoRolloverResult> {
  const state = getRolloverState();
  const autoEnabled = await getAutoSyncHolidayFlag();
  if (!autoEnabled) {
    if (markCache) state.checkedAutoYear = targetYear;
    return {
      executed: false,
      skipped: true,
      reason: "AUTO_SYNC_DISABLED",
      targetYear,
      syncedCount: 0,
    };
  }

  // Idempotency guard: never overwrite or re-seed a year that already rolled over
  const existingRollover = await prisma.holidayYearRollover.findUnique({
    where: { targetYear },
  });
  if (existingRollover) {
    if (markCache) state.checkedAutoYear = targetYear;
    return {
      executed: false,
      skipped: true,
      reason: "ALREADY_ROLLED_OVER",
      targetYear,
      sourceYear: existingRollover.sourceYear,
      syncedCount: 0,
    };
  }

  const { sourceYear, sourceHolidays } = await findSourceHolidaysForTargetYear(
    targetYear
  );
  if (sourceHolidays.length === 0) {
    // Do NOT write HolidayYearRollover so later additions to sourceYear still roll over cleanly
    if (markCache) state.checkedAutoYear = targetYear;
    return {
      executed: false,
      skipped: true,
      reason: "NO_SOURCE_HOLIDAYS",
      targetYear,
      sourceYear,
      syncedCount: 0,
    };
  }

  const existingTargetHolidays = await prisma.holiday.findMany({
    where: { date: { startsWith: `${targetYear}-` } },
    select: { date: true, name: true },
  });

  const plan = buildHolidayRolloverPreview(
    sourceHolidays,
    targetYear,
    existingTargetHolidays,
    sourceYear
  );

  let createdCount = 0;
  for (const item of plan.toCreate) {
    const existingOnDate = await prisma.holiday.findUnique({
      where: { date: item.date },
    });
    if (existingOnDate) continue;
    await prisma.holiday.create({
      data: {
        date: item.date,
        name: item.name,
        type: item.type,
        icon: item.icon,
        notes: item.notes,
        sourceYear: item.sourceYear,
      },
    });
    createdCount++;
  }

  await prisma.holidayYearRollover.upsert({
    where: { targetYear },
    update: {
      sourceYear: plan.sourceYear,
      triggerMode: "AUTO_JAN_1",
      syncedCount: createdCount,
      summaryJson: JSON.stringify(plan.toCreate),
    },
    create: {
      targetYear,
      sourceYear: plan.sourceYear,
      triggerMode: "AUTO_JAN_1",
      syncedCount: createdCount,
      summaryJson: JSON.stringify(plan.toCreate),
    },
  });

  if (markCache) state.checkedAutoYear = targetYear;

  return {
    executed: true,
    skipped: false,
    targetYear,
    sourceYear: plan.sourceYear,
    syncedCount: createdCount,
  };
}

/**
 * Automatically rolls over prior year's declared public & festival holidays
 * starting on January 1st (>= YYYY-01-01) of each new calendar year.
 * Pass `referenceDate` only for deterministic date testing.
 */
export async function ensureAutoYearlyHolidays(
  referenceDate?: Date
): Promise<AutoRolloverResult> {
  const ref = referenceDate ?? new Date();
  const targetYear = ref.getFullYear();
  const useCache = !referenceDate;
  const state = getRolloverState();

  if (useCache && state.checkedAutoYear === targetYear) {
    return {
      executed: false,
      skipped: true,
      reason: "MEMORY_CACHE_HIT",
      targetYear,
      syncedCount: 0,
    };
  }

  if (useCache && state.inFlightAutoSync) {
    return state.inFlightAutoSync;
  }

  const task = runAutoRolloverForYear(targetYear, useCache).catch((err) => {
    console.error("ensureAutoYearlyHolidays error:", err);
    return {
      executed: false,
      skipped: true,
      reason: "ERROR",
      targetYear,
      syncedCount: 0,
    };
  });

  if (useCache) {
    state.inFlightAutoSync = task;
    try {
      return await task;
    } finally {
      state.inFlightAutoSync = null;
    }
  }

  return task;
}

export async function getYearRolloverPreview(targetYear: number): Promise<
  HolidayRolloverPlan & {
    autoSyncEnabled: boolean;
    rolloverRecord: Awaited<
      ReturnType<typeof prisma.holidayYearRollover.findUnique>
    >;
  }
> {
  const [{ sourceYear, sourceHolidays }, existingTargetHolidays, rolloverRecord, autoSyncEnabled] =
    await Promise.all([
      findSourceHolidaysForTargetYear(targetYear),
      prisma.holiday.findMany({
        where: { date: { startsWith: `${targetYear}-` } },
        select: { date: true, name: true },
      }),
      prisma.holidayYearRollover.findUnique({
        where: { targetYear },
      }),
      getAutoSyncHolidayFlag(),
    ]);

  const plan = buildHolidayRolloverPreview(
    sourceHolidays,
    targetYear,
    existingTargetHolidays,
    sourceYear
  );

  return {
    ...plan,
    autoSyncEnabled,
    rolloverRecord,
  };
}

export async function executeManualHolidayRollover({
  targetYear,
  sourceYear,
}: {
  targetYear: number;
  sourceYear?: number;
}) {
  let sourceHolidays = [];
  let resolvedSourceYear = sourceYear ?? targetYear - 1;
  if (sourceYear) {
    sourceHolidays = await prisma.holiday.findMany({
      where: { date: { startsWith: `${sourceYear}-` } },
      orderBy: { date: "asc" },
    });
  } else {
    const found = await findSourceHolidaysForTargetYear(targetYear);
    sourceHolidays = found.sourceHolidays;
    resolvedSourceYear = found.sourceYear;
  }

  const existingTargetHolidays = await prisma.holiday.findMany({
    where: { date: { startsWith: `${targetYear}-` } },
    select: { date: true, name: true },
  });

  const plan = buildHolidayRolloverPreview(
    sourceHolidays,
    targetYear,
    existingTargetHolidays,
    resolvedSourceYear
  );

  const createdHolidays = [];
  for (const item of plan.toCreate) {
    const existingOnDate = await prisma.holiday.findUnique({
      where: { date: item.date },
    });
    if (existingOnDate) continue;
    const row = await prisma.holiday.create({
      data: {
        date: item.date,
        name: item.name,
        type: item.type,
        icon: item.icon,
        notes: item.notes,
        sourceYear: item.sourceYear,
      },
    });
    createdHolidays.push(row);
  }

  const existingRollover = await prisma.holidayYearRollover.findUnique({
    where: { targetYear },
  });

  const rolloverRecord = await prisma.holidayYearRollover.upsert({
    where: { targetYear },
    update: {
      sourceYear: plan.sourceYear,
      triggerMode: "MANUAL_SYNC",
      syncedCount: (existingRollover?.syncedCount || 0) + createdHolidays.length,
      summaryJson: JSON.stringify(plan.toCreate),
    },
    create: {
      targetYear,
      sourceYear: plan.sourceYear,
      triggerMode: "MANUAL_SYNC",
      syncedCount: createdHolidays.length,
      summaryJson: JSON.stringify(plan.toCreate),
    },
  });

  return {
    createdHolidays,
    plan,
    rolloverRecord,
  };
}

// Background Jan 1st rollover monitor (checks every 15 minutes in server process without keeping Node open)
function ensureJan1RolloverScheduler() {
  if (typeof window !== "undefined") return;
  const state = getRolloverState();
  if (state.schedulerStarted) return;
  state.schedulerStarted = true;

  const timer = setInterval(() => {
    const nowYear = new Date().getFullYear();
    if (state.checkedAutoYear !== nowYear) {
      ensureAutoYearlyHolidays().catch((err) => {
        console.error("Scheduled Jan 1st holiday rollover check failed:", err);
      });
    }
  }, 15 * 60 * 1000);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

ensureJan1RolloverScheduler();
