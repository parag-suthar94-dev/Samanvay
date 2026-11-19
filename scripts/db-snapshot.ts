import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import {
  exportDatabaseSnapshotToFile,
  restoreDatabaseSnapshotIfEmpty,
} from "../src/lib/demo-snapshot";

function switchSchemaProvider(target: "sqlite" | "postgresql") {
  const schemaPath = path.join(process.cwd(), "prisma", "schema.prisma");
  const content = fs.readFileSync(schemaPath, "utf8");
  const updated = content.replace(
    /(datasource\s+db\s*\{[\s\S]*?provider\s*=\s*")[^"]+(")/,
    `$1${target}$2`
  );
  if (updated === content && !content.includes(`provider = "${target}"`)) {
    throw new Error("Could not locate datasource provider in prisma/schema.prisma");
  }
  fs.writeFileSync(schemaPath, updated, "utf8");
  console.log(`Updated prisma/schema.prisma datasource provider -> "${target}"`);
}

async function main() {
  const cmd = (process.argv[2] || "").trim().toLowerCase();
  const force = process.argv.includes("--force");

  if (cmd === "use-postgres") {
    switchSchemaProvider("postgresql");
    return;
  }
  if (cmd === "use-sqlite") {
    switchSchemaProvider("sqlite");
    return;
  }

  const runtimeUrl =
    process.env.DATABASE_URL_POOLED ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.DATABASE_URL;
  const prisma = new PrismaClient(
    runtimeUrl ? { datasources: { db: { url: runtimeUrl } } } : undefined
  );

  try {
    if (cmd === "export") {
      const res = await exportDatabaseSnapshotToFile(prisma);
      console.log(
        `Exported snapshot to ${res.filePath} (${(
          res.compressedBytes / 1024
        ).toFixed(1)} KB gzip, ${(res.rawBytes / 1024).toFixed(1)} KB raw)`
      );
      console.log("Model row counts:", JSON.stringify(res.counts, null, 2));
      return;
    }

    if (cmd === "restore") {
      const res = await restoreDatabaseSnapshotIfEmpty(prisma, { force });
      console.log("Snapshot restore result:", JSON.stringify(res, null, 2));
      return;
    }

    console.error(
      "Usage: tsx scripts/db-snapshot.ts <export | restore [--force] | use-postgres | use-sqlite>"
    );
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("db-snapshot failed:", err);
  process.exit(1);
});
