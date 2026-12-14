import fs from "fs";
import path from "path";
import zlib from "zlib";
import type { PrismaClient } from "@prisma/client";

export const DEMO_SNAPSHOT_RELATIVE_PATH = path.join(
  "prisma",
  "demo-snapshot.json.gz"
);

/**
 * Foreign-key safe insertion order across all 30 Prisma models:
 * - Tier 1: Root / parent tables with no mandatory parent references
 * - Tier 2: Tables depending on Tier 1 models
 * - Tier 3: Child ledger / transaction tables depending on Tier 2 models
 */
export const SNAPSHOT_TIERS = [
  [
    "rolePermission",
    "attendancePolicy",
    "holiday",
    "employee",
    "changeApprovalRequest",
    "announcement",
    "organizationPolicy",
    "stockCategory",
    "stockVendor",
    "stockExpense",
    "invoiceClient",
    "invoiceTemplate",
    "rentProperty",
    "holidayYearRollover",
    "holidayCustomIcon",
    "markedDay",
  ],
  [
    "user",
    "stockItem",
    "vendorBill",
    "workspaceInvoice",
    "employeeDocument",
    "hrRecord",
    "attendanceRecord",
    "leaveRecord",
    "payrollRecord",
    "employeeLoan",
    "rentDocument",
    "rentPayrollRecord",
  ],
  ["stockTransaction", "loanEmiInstallment"],
] as const;

export const ALL_SNAPSHOT_MODELS = SNAPSHOT_TIERS.flat();

const DATETIME_FIELDS = new Set<string>([
  "createdAt",
  "updatedAt",
  "inviteExpiresAt",
  "lastLoginAt",
  "reviewedAt",
  "eSignedAt",
  "lastSentAt",
  "lastReminderAt",
  "approvedAt",
  "closedAt",
  "proposedAt",
  "employeeDecisionAt",
  "employeeSignedAt",
  "disbursedAt",
  "recordedAt",
  "executedAt",
  "settledAt",
]);

export interface DemoSnapshotPayload {
  version: number;
  exportedAt: string;
  counts: Record<string, number>;
  models: Record<string, Array<Record<string, unknown>>>;
}

function hydrateRowDates(
  row: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...row };
  for (const key of DATETIME_FIELDS) {
    const val = out[key];
    if (typeof val === "string" && val.length >= 10) {
      const parsed = new Date(val);
      if (!Number.isNaN(parsed.getTime())) {
        out[key] = parsed;
      }
    }
  }
  return out;
}

function getDelegate(prisma: PrismaClient, modelName: string) {
  const delegate = (prisma as unknown as Record<string, unknown>)[modelName] as
    | {
        findMany?: () => Promise<Array<Record<string, unknown>>>;
        createMany?: (args: {
          data: Array<Record<string, unknown>>;
        }) => Promise<{ count: number }>;
        deleteMany?: () => Promise<{ count: number }>;
      }
    | undefined;
  return delegate;
}

export async function buildDatabaseSnapshot(
  prisma: PrismaClient
): Promise<DemoSnapshotPayload> {
  const models: Record<string, Array<Record<string, unknown>>> = {};
  const counts: Record<string, number> = {};

  for (const modelName of ALL_SNAPSHOT_MODELS) {
    const delegate = getDelegate(prisma, modelName);
    if (!delegate?.findMany) continue;
    const rows = await delegate.findMany();
    models[modelName] = rows;
    counts[modelName] = rows.length;
  }

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    counts,
    models,
  };
}

export async function exportDatabaseSnapshotToFile(
  prisma: PrismaClient,
  targetPath = path.join(process.cwd(), DEMO_SNAPSHOT_RELATIVE_PATH)
): Promise<{
  filePath: string;
  compressedBytes: number;
  rawBytes: number;
  counts: Record<string, number>;
}> {
  const payload = await buildDatabaseSnapshot(prisma);
  const json = JSON.stringify(payload);
  const gz = zlib.gzipSync(Buffer.from(json, "utf8"), { level: 9 });
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, gz);
  return {
    filePath: targetPath,
    compressedBytes: gz.byteLength,
    rawBytes: Buffer.byteLength(json, "utf8"),
    counts: payload.counts,
  };
}

export async function restoreDatabaseSnapshotIfEmpty(
  prisma: PrismaClient,
  options?: { force?: boolean; filePath?: string }
): Promise<{
  restored: boolean;
  reason?: string;
  insertedCounts?: Record<string, number>;
}> {
  const force = Boolean(options?.force);
  const targetPath =
    options?.filePath || path.join(process.cwd(), DEMO_SNAPSHOT_RELATIVE_PATH);

  let compressed: Buffer;
  try {
    if (!fs.existsSync(targetPath)) {
      return { restored: false, reason: "snapshot-file-missing" };
    }
    compressed = fs.readFileSync(targetPath);
  } catch {
    return { restored: false, reason: "snapshot-fs-unavailable" };
  }

  const existingUsers = await prisma.user.count();
  if (existingUsers > 0 && !force) {
    return { restored: false, reason: "database-already-populated" };
  }

  const jsonText = zlib.gunzipSync(compressed).toString("utf8");
  const parsed = JSON.parse(jsonText) as DemoSnapshotPayload;

  if (!parsed || typeof parsed !== "object" || !parsed.models) {
    return { restored: false, reason: "invalid-snapshot-payload" };
  }

  // Always wipe in reverse FK tier order when forcing or completing a partial empty DB
  for (const tier of [...SNAPSHOT_TIERS].reverse()) {
    for (const modelName of tier) {
      const delegate = getDelegate(prisma, modelName);
      if (delegate?.deleteMany) {
        await delegate.deleteMany();
      }
    }
  }

  const insertedCounts: Record<string, number> = {};

  for (const tier of SNAPSHOT_TIERS) {
    for (const modelName of tier) {
      const delegate = getDelegate(prisma, modelName);
      const rawRows = parsed.models[modelName];
      if (!delegate?.createMany || !Array.isArray(rawRows) || rawRows.length === 0) {
        insertedCounts[modelName] = 0;
        continue;
      }

      const hydrated = rawRows.map(hydrateRowDates);
      // Small chunks keep large base64 documents/letterheads well within cloud Postgres payload limits
      const chunkSize =
        modelName === "employeeDocument" || modelName === "hrRecord" ? 10 : 100;
      let totalInserted = 0;
      for (let i = 0; i < hydrated.length; i += chunkSize) {
        const chunk = hydrated.slice(i, i + chunkSize);
        const res = await delegate.createMany({ data: chunk });
        totalInserted += res.count;
      }
      insertedCounts[modelName] = totalInserted;
    }
  }

  return { restored: true, insertedCounts };
}
