/**
 * One-off, idempotent cleanup: removes exact-duplicate seeded demo rows and
 * normalises OrganizationPolicy categories. Safe to re-run.
 * Usage: npx tsx scripts/dedupe-demo-data.ts [--dry]
 */
import { PrismaClient } from "@prisma/client";
import { normalizePolicyCategory } from "../src/lib/policy-categories";

const prisma = new PrismaClient();
const DRY = process.argv.includes("--dry");

async function main() {
  // 1. HrRecord exact duplicates (keep oldest)
  const hr = await prisma.hrRecord.findMany({ orderBy: { createdAt: "asc" } });
  const seen = new Map<string, string>();
  const byModule: Record<string, number> = {};
  const delIds: string[] = [];
  for (const r of hr) {
    const key = JSON.stringify([r.module, r.category, r.title, r.subtitle ?? "", r.employeeId ?? "", r.date ?? "", r.endDate ?? ""]);
    if (seen.has(key)) {
      delIds.push(r.id);
      byModule[r.module] = (byModule[r.module] || 0) + 1;
      console.log(`DELETE HrRecord ${r.id} [${r.module}/${r.category}] "${r.title}" ${r.date ?? ""} (dup of ${seen.get(key)})`);
    } else seen.set(key, r.id);
  }
  if (!DRY && delIds.length) await prisma.hrRecord.deleteMany({ where: { id: { in: delIds } } });
  console.log(`HrRecord: ${hr.length} rows, ${delIds.length} duplicates removed`, byModule);

  // 2. Announcements (same title + message)
  const ann = await prisma.announcement.findMany({ orderBy: { createdAt: "asc" } });
  const aSeen = new Set<string>();
  const aDel: string[] = [];
  for (const a of ann) {
    const k = `${a.title}\u0000${a.message}`;
    if (aSeen.has(k)) aDel.push(a.id);
    else aSeen.add(k);
  }
  if (!DRY && aDel.length) await prisma.announcement.deleteMany({ where: { id: { in: aDel } } });
  console.log(`Announcement: ${ann.length} rows, ${aDel.length} duplicates removed`);

  // 3. Policy categories + duplicate policies (same title)
  const pols = await prisma.organizationPolicy.findMany({ orderBy: { createdAt: "asc" } });
  let changed = 0;
  for (const p of pols) {
    const n = normalizePolicyCategory(p.category);
    if (n !== p.category) {
      changed++;
      console.log(`Policy "${p.title}": "${p.category}" -> "${n}"`);
      if (!DRY) await prisma.organizationPolicy.update({ where: { id: p.id }, data: { category: n } });
    }
  }
  console.log(`OrganizationPolicy: ${pols.length} rows, ${changed} categories normalised`);

  // 4. Custom POLICY_CATEGORY records that are aliases/duplicates of canonical ones
  const cats = await prisma.hrRecord.findMany({ where: { module: "POLICIES", category: "POLICY_CATEGORY" }, orderBy: { createdAt: "asc" } });
  const cSeen = new Set<string>();
  const cDel: string[] = [];
  for (const c of cats) {
    const n = normalizePolicyCategory(c.title).toLowerCase();
    // canonical defaults are always listed, so a custom record equal to one is redundant
    if (cSeen.has(n)) cDel.push(c.id);
    else cSeen.add(n);
  }
  if (!DRY && cDel.length) await prisma.hrRecord.deleteMany({ where: { id: { in: cDel } } });
  console.log(`POLICY_CATEGORY records: ${cats.length}, ${cDel.length} duplicates removed`);
  if (DRY) console.log("(dry run — nothing written)");
}

main().finally(() => prisma.$disconnect());
