// Single source of truth for Organization Policy categories (pure; safe for client + server).

export const CANONICAL_POLICY_CATEGORIES = [
  "HR Handbook",
  "NDA & Confidentiality",
  "Leave & Attendance",
  "Code of Conduct",
  "IT & Data Security",
  "POSH & Compliance",
] as const;

const squash = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const ALIASES: Record<string, string> = {
  [squash("Leave & Attendance Policy")]: "Leave & Attendance",
  [squash("Leave and Attendance")]: "Leave & Attendance",
  [squash("Leave & Attendance Policies")]: "Leave & Attendance",
  [squash("IT & Security")]: "IT & Data Security",
  [squash("IT Security")]: "IT & Data Security",
  [squash("IT & Data Security Policy")]: "IT & Data Security",
  [squash("Data Security")]: "IT & Data Security",
  [squash("HR Handbook Policy")]: "HR Handbook",
  [squash("NDA and Confidentiality")]: "NDA & Confidentiality",
  [squash("Code of Conduct Policy")]: "Code of Conduct",
  [squash("POSH and Compliance")]: "POSH & Compliance",
};

/** Maps legacy/duplicate/case-variant names to the canonical name. Unknown custom names are trimmed only. */
export function normalizePolicyCategory(raw: string | null | undefined): string {
  const trimmed = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!trimmed) return "HR Handbook";
  const key = squash(trimmed);
  for (const c of CANONICAL_POLICY_CATEGORIES) {
    if (squash(c) === key) return c;
  }
  return ALIASES[key] || trimmed;
}

/** De-duplicated (case/alias-insensitive) list of normalised categories, order preserved. */
export function dedupeCategories(list: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    if (!raw || !String(raw).trim()) continue;
    const n = normalizePolicyCategory(raw);
    const k = n.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(n);
  }
  return out;
}
