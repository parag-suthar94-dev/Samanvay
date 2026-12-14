export interface SavedAgencyBank {
  bankName: string;
  accountName: string;
  accountNo: string;
  ifsc: string;
  branch: string;
  upiId: string;
}

export interface SavedAgencyRecord {
  id: string;
  ownerUserId: string;
  ownerName: string;
  ownerEmail: string;
  label: string;
  isDefault: boolean;
  billerName: string;
  billerCompany: string;
  billerEmail: string;
  billerPhone: string;
  billerGstin: string;
  billerPan: string;
  billerAddress: string;
  billerLogo: string;
  bank: SavedAgencyBank;
  signatoryName: string;
  signatoryDesignation: string;
  signatureUrl: string;
  stampUrl: string;
  signatureStyleConfig: Record<string, unknown>;
  notes: string;
  terms: string;
  defaultTdsPercent: string;
  defaultTaxMode: string;
  createdAt: string;
  updatedAt: string;
}

export interface SanitizedAgencyPayload {
  label: string;
  isDefault: boolean;
  billerName: string;
  billerCompany: string;
  billerEmail: string;
  billerPhone: string;
  billerGstin: string;
  billerPan: string;
  billerAddress: string;
  billerLogo: string;
  bank: SavedAgencyBank;
  signatoryName: string;
  signatoryDesignation: string;
  signatureUrl: string;
  stampUrl: string;
  signatureStyleConfig: Record<string, unknown>;
  notes: string;
  terms: string;
  defaultTdsPercent: string;
  defaultTaxMode: string;
}

export const AGENCY_HR_MODULE = "INVOICES";
export const AGENCY_HR_CATEGORY = "SAVED_AGENCY";
export const LEGACY_RAISE_PROFILE_CATEGORY = "RAISE_PROFILE";
const MAX_MEDIA_URL_LENGTH = 4 * 1024 * 1024; // 4MB base64 data URL cap

export const EMPTY_AGENCY_BANK: SavedAgencyBank = {
  bankName: "",
  accountName: "",
  accountNo: "",
  ifsc: "",
  branch: "",
  upiId: "",
};

export function legacyRaiseProfileKeyForUser(userId: string): string {
  return `raise_invoice_profile:${userId}`;
}

function cleanStr(val: unknown, maxLen = 500): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function cleanMediaUrl(val: unknown): string {
  if (typeof val !== "string") return "";
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > MAX_MEDIA_URL_LENGTH) return "";
  return trimmed;
}

export function sanitizeAgencyPayload(
  raw: Record<string, unknown>
): SanitizedAgencyPayload {
  const rawBank =
    raw.bank && typeof raw.bank === "object"
      ? (raw.bank as Record<string, unknown>)
      : {};
  const rawStyle =
    raw.signatureStyleConfig &&
    typeof raw.signatureStyleConfig === "object" &&
    !Array.isArray(raw.signatureStyleConfig)
      ? (raw.signatureStyleConfig as Record<string, unknown>)
      : {};

  const allowedTaxModes = new Set(["CGST_SGST", "IGST", "FLAT", "NONE"]);
  const rawTaxMode = cleanStr(raw.defaultTaxMode, 20).toUpperCase();
  const defaultTaxMode = allowedTaxModes.has(rawTaxMode)
    ? rawTaxMode
    : "CGST_SGST";

  const rawTds = raw.defaultTdsPercent;
  const tdsNum =
    rawTds === "" || rawTds === null || rawTds === undefined
      ? NaN
      : Number(rawTds);
  const defaultTdsPercent =
    Number.isFinite(tdsNum) && tdsNum >= 0 && tdsNum <= 100
      ? String(tdsNum)
      : "10";

  const billerName = cleanStr(raw.billerName, 200);
  const billerCompany = cleanStr(raw.billerCompany, 200);
  const explicitLabel = cleanStr(raw.label, 160);
  const label = explicitLabel || billerCompany || billerName || "Primary Agency";

  return {
    label,
    isDefault: Boolean(raw.isDefault),
    billerName,
    billerCompany,
    billerEmail: cleanStr(raw.billerEmail, 200),
    billerPhone: cleanStr(raw.billerPhone, 60),
    billerGstin: cleanStr(raw.billerGstin, 30).toUpperCase(),
    billerPan: cleanStr(raw.billerPan, 20).toUpperCase(),
    billerAddress: cleanStr(raw.billerAddress, 1000),
    billerLogo: cleanMediaUrl(raw.billerLogo),
    bank: {
      bankName: cleanStr(rawBank.bankName, 160),
      accountName: cleanStr(rawBank.accountName, 160),
      accountNo: cleanStr(rawBank.accountNo, 80),
      ifsc: cleanStr(rawBank.ifsc, 30).toUpperCase(),
      branch: cleanStr(rawBank.branch, 160),
      upiId: cleanStr(rawBank.upiId, 120),
    },
    signatoryName: cleanStr(raw.signatoryName, 160),
    signatoryDesignation: cleanStr(raw.signatoryDesignation, 160),
    signatureUrl: cleanMediaUrl(raw.signatureUrl),
    stampUrl: cleanMediaUrl(raw.stampUrl),
    signatureStyleConfig: rawStyle,
    notes: cleanStr(raw.notes, 2000),
    terms: cleanStr(raw.terms, 3000),
    defaultTdsPercent,
    defaultTaxMode,
  };
}

export interface HrAgencyRecordLike {
  id: string;
  title: string;
  subtitle?: string | null;
  metaJson?: string | null;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

function toIsoString(val: unknown, fallback?: Date | string): string {
  if (typeof val === "string" && val.trim()) return val;
  if (fallback instanceof Date) return fallback.toISOString();
  if (typeof fallback === "string" && fallback.trim()) return fallback;
  return new Date().toISOString();
}

export function parseSavedAgencyFromHrRecord(
  rec: HrAgencyRecordLike
): SavedAgencyRecord | null {
  if (!rec || !rec.id) return null;
  try {
    const parsed = JSON.parse(rec.metaJson || "{}");
    if (!parsed || typeof parsed !== "object") return null;
    const raw = parsed as Record<string, unknown>;
    const sanitized = sanitizeAgencyPayload(raw);

    const ownerUserId = cleanStr(raw.ownerUserId, 120) || cleanStr(rec.title, 120);
    const ownerEmail =
      cleanStr(raw.ownerEmail, 200) || cleanStr(rec.subtitle || "", 200);
    const ownerName =
      cleanStr(raw.ownerName, 200) || ownerEmail || "Workspace User";

    return {
      id: rec.id,
      ownerUserId,
      ownerName,
      ownerEmail,
      ...sanitized,
      createdAt: toIsoString(raw.createdAt, rec.createdAt),
      updatedAt: toIsoString(raw.updatedAt, rec.updatedAt),
    };
  } catch {
    return null;
  }
}

export function sortSavedAgencies(
  list: SavedAgencyRecord[]
): SavedAgencyRecord[] {
  return [...list].sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return (b.updatedAt || "").localeCompare(a.updatedAt || "");
  });
}

export function toLegacyRaiseProfile(agency: SavedAgencyRecord) {
  return {
    billerName: agency.billerName,
    billerCompany: agency.billerCompany,
    billerEmail: agency.billerEmail,
    billerPhone: agency.billerPhone,
    billerGstin: agency.billerGstin,
    billerPan: agency.billerPan,
    billerAddress: agency.billerAddress,
    billerLogo: agency.billerLogo,
    bank: { ...EMPTY_AGENCY_BANK, ...agency.bank },
    signatoryName: agency.signatoryName,
    signatoryDesignation: agency.signatoryDesignation,
    signatureUrl: agency.signatureUrl,
    stampUrl: agency.stampUrl,
    signatureStyleConfig: agency.signatureStyleConfig || {},
    notes: agency.notes,
    terms: agency.terms,
    defaultTdsPercent: agency.defaultTdsPercent,
    defaultTaxMode: agency.defaultTaxMode,
    updatedAt: agency.updatedAt,
  };
}
