export interface OrgLabelSource {
  brandName?: string | null;
  companyName?: string | null;
  isDefault?: boolean | null;
}

/** Short single-line label for native <select> options. */
export function orgShortLabel(org: OrgLabelSource): string {
  const base = (org.brandName || "").trim() || (org.companyName || "").trim() || "Organization";
  return org.isDefault ? `${base} ★` : base;
}

/** Full "Brand — Company legal name" text for tooltips (title attributes). */
export function orgFullLabel(org: OrgLabelSource): string {
  const brand = (org.brandName || "").trim();
  const company = (org.companyName || "").trim();
  const base = brand && company && brand !== company ? `${brand} — ${company}` : brand || company || "Organization";
  return org.isDefault ? `${base} (Default)` : base;
}
