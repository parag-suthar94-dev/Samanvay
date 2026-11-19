import { amountInWordsINR } from "@/lib/payroll";

export type InvoiceThemePreset =
  | "CLASSIC_CORPORATE"
  | "MODERN_STRIPE"
  | "EXECUTIVE_DARK_BAND"
  | "MINIMAL_CLEAN"
  | "CREATIVE_SIDEBAR"
  | "COMPACT_GST";

export interface InvoiceLineItem {
  id: string;
  description: string;
  hsnSac: string;
  quantity: number;
  unit: string;
  rate: number;
  discountPercent: number;
  taxPercent: number;
}

export interface InvoiceBankDetails {
  bankName: string;
  accountName: string;
  accountNo: string;
  ifsc: string;
  branch: string;
  upiId: string;
}

export interface InvoiceStyleConfig {
  layoutPreset: InvoiceThemePreset;
  documentHeading: string;
  primaryColor: string;
  accentColor: string;
  headerBgColor: string;
  headerTextColor: string;
  tableHeaderBg: string;
  tableHeaderTextColor: string;
  fontFamily: string;
  fontScale: "SM" | "MD" | "LG";
  density: "COMPACT" | "COMFORTABLE" | "SPACIOUS";
  borderStyle: "SUBTLE" | "GRID" | "BOLD" | "MINIMAL";
  logoPosition: "LEFT" | "RIGHT" | "CENTER";
  logoWidthPx: number;
  watermarkText: string;
  watermarkOpacity: number;
  showLogo: boolean;
  showTagline: boolean;
  showGstin: boolean;
  showCin: boolean;
  showPan: boolean;
  showClientLogo: boolean;
  showPlaceOfSupply: boolean;
  showPoNumber: boolean;
  showSubject: boolean;
  showHsnSac: boolean;
  showDiscountCol: boolean;
  showTaxCol: boolean;
  showAmountInWords: boolean;
  showBankDetails: boolean;
  showUpiQrHint: boolean;
  showTerms: boolean;
  showNotes: boolean;
  showSignatory: boolean;
  showSignatureImage: boolean;
  showStampImage: boolean;
  zebraRows: boolean;
}

export interface InvoiceRecordData {
  id?: string;
  kind: "GENERATED" | "RAISED";
  invoiceNumber: string;
  status: string;
  issueDate: string;
  dueDate?: string | null;
  currency: string;
  clientId?: string | null;
  templateId?: string | null;
  billerName: string;
  billerCompany?: string | null;
  billerEmail?: string | null;
  billerPhone?: string | null;
  billerAddress?: string | null;
  billerGstin?: string | null;
  billerCin?: string | null;
  billerPan?: string | null;
  billerLogo?: string | null;
  recipientName: string;
  recipientCompany?: string | null;
  recipientEmail?: string | null;
  recipientPhone?: string | null;
  recipientAddress?: string | null;
  recipientGstin?: string | null;
  recipientCin?: string | null;
  recipientLogo?: string | null;
  placeOfSupply?: string | null;
  poNumber?: string | null;
  subject?: string | null;
  lineItemsJson: string;
  subtotal: number;
  discountTotal: number;
  taxMode: string;
  taxTotal: number;
  shippingAmount: number;
  tdsPercent: number;
  tdsAmount: number;
  grandTotal: number;
  amountPaid: number;
  bankDetailsJson: string;
  signatoryName?: string | null;
  signatoryDesignation?: string | null;
  signatureUrl?: string | null;
  stampUrl?: string | null;
  terms?: string | null;
  notes?: string | null;
  styleConfigJson: string;
  sourceMode: string;
  uploadedFileName?: string | null;
  uploadedMimeType?: string | null;
  uploadedFileDataUrl?: string | null;
  createdByName?: string | null;
  createdByEmail?: string | null;
  createdByRole?: string | null;
  lastSentAt?: string | null;
  lastReminderAt?: string | null;
  reminderCount?: number;
  activityLogJson?: string;
  createdAt?: string;
}

export const DEFAULT_INVOICE_STYLE: InvoiceStyleConfig = {
  layoutPreset: "CLASSIC_CORPORATE",
  documentHeading: "TAX INVOICE",
  primaryColor: "#1e3a8a",
  accentColor: "#0ea5e9",
  headerBgColor: "#f8fafc",
  headerTextColor: "#0f172a",
  tableHeaderBg: "#1e3a8a",
  tableHeaderTextColor: "#ffffff",
  fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
  fontScale: "MD",
  density: "COMFORTABLE",
  borderStyle: "SUBTLE",
  logoPosition: "LEFT",
  logoWidthPx: 112,
  watermarkText: "",
  watermarkOpacity: 0.06,
  showLogo: true,
  showTagline: true,
  showGstin: true,
  showCin: true,
  showPan: true,
  showClientLogo: true,
  showPlaceOfSupply: true,
  showPoNumber: true,
  showSubject: true,
  showHsnSac: true,
  showDiscountCol: true,
  showTaxCol: true,
  showAmountInWords: true,
  showBankDetails: true,
  showUpiQrHint: true,
  showTerms: true,
  showNotes: true,
  showSignatory: true,
  showSignatureImage: true,
  showStampImage: true,
  zebraRows: true,
};

export const THEME_PRESETS: Array<{
  id: InvoiceThemePreset;
  label: string;
  desc: string;
  colors: Partial<InvoiceStyleConfig>;
}> = [
  {
    id: "CLASSIC_CORPORATE",
    label: "Classic Corporate",
    desc: "Structured GST header, royal navy accent & clean grids",
    colors: {
      primaryColor: "#1e3a8a",
      accentColor: "#0ea5e9",
      headerBgColor: "#f8fafc",
      headerTextColor: "#0f172a",
      tableHeaderBg: "#1e3a8a",
      tableHeaderTextColor: "#ffffff",
      borderStyle: "SUBTLE",
    },
  },
  {
    id: "MODERN_STRIPE",
    label: "Modern Studio Stripe",
    desc: "Bold colored top ribbon, slate contrast & modern typography",
    colors: {
      primaryColor: "#0f766e",
      accentColor: "#10b981",
      headerBgColor: "#ecfdf5",
      headerTextColor: "#064e3b",
      tableHeaderBg: "#0f172a",
      tableHeaderTextColor: "#ffffff",
      borderStyle: "SUBTLE",
    },
  },
  {
    id: "EXECUTIVE_DARK_BAND",
    label: "Executive Dark Band",
    desc: "Full-bleed dark slate masthead with crisp white header text",
    colors: {
      primaryColor: "#312e81",
      accentColor: "#6366f1",
      headerBgColor: "#0f172a",
      headerTextColor: "#ffffff",
      tableHeaderBg: "#1e293b",
      tableHeaderTextColor: "#ffffff",
      borderStyle: "SUBTLE",
    },
  },
  {
    id: "MINIMAL_CLEAN",
    label: "Minimal Scandinavian",
    desc: "Airy white canvas, subtle hairlines & monochrome clarity",
    colors: {
      primaryColor: "#18181b",
      accentColor: "#71717a",
      headerBgColor: "#ffffff",
      headerTextColor: "#18181b",
      tableHeaderBg: "#f4f4f5",
      tableHeaderTextColor: "#18181b",
      borderStyle: "MINIMAL",
    },
  },
  {
    id: "CREATIVE_SIDEBAR",
    label: "Left Accent Bar",
    desc: "Vertical brand bar along left margin with vibrant violet highlights",
    colors: {
      primaryColor: "#6d28d9",
      accentColor: "#ec4899",
      headerBgColor: "#faf5ff",
      headerTextColor: "#3b0764",
      tableHeaderBg: "#6d28d9",
      tableHeaderTextColor: "#ffffff",
      borderStyle: "SUBTLE",
    },
  },
  {
    id: "COMPACT_GST",
    label: "Boxed GST Ledger",
    desc: "Full-bordered Indian GST tax invoice ledger with compact rows",
    colors: {
      primaryColor: "#b45309",
      accentColor: "#d97706",
      headerBgColor: "#fffbeb",
      headerTextColor: "#451a03",
      tableHeaderBg: "#78350f",
      tableHeaderTextColor: "#ffffff",
      borderStyle: "GRID",
      density: "COMPACT",
    },
  },
];

export function parseStyleConfig(
  jsonStr?: string | null
): InvoiceStyleConfig {
  if (!jsonStr) return { ...DEFAULT_INVOICE_STYLE };
  try {
    const parsed = JSON.parse(jsonStr);
    const merged: InvoiceStyleConfig = {
      ...DEFAULT_INVOICE_STYLE,
      ...parsed,
    };
    if (parsed.themePreset && !parsed.layoutPreset) {
      merged.layoutPreset = parsed.themePreset;
    }
    if (parsed.invoiceTitle && !parsed.documentHeading) {
      merged.documentHeading = parsed.invoiceTitle;
    }
    return merged;
  } catch {
    return { ...DEFAULT_INVOICE_STYLE };
  }
}

export function parseLineItems(jsonStr?: string | null): InvoiceLineItem[] {
  if (!jsonStr) return [];
  try {
    const parsed = JSON.parse(jsonStr);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item, idx) => ({
      id: String(item.id || `li-${idx + 1}`),
      description: String(item.description || ""),
      hsnSac: String(item.hsnSac || ""),
      quantity: Math.max(0, Number(item.quantity ?? 1)),
      unit: String(item.unit || "Nos"),
      rate: Math.max(0, Number(item.rate ?? 0)),
      discountPercent: Math.max(0, Math.min(100, Number(item.discountPercent ?? 0))),
      taxPercent: Math.max(0, Math.min(100, Number(item.taxPercent ?? 0))),
    }));
  } catch {
    return [];
  }
}

export function parseBankDetails(
  jsonStr?: string | null
): InvoiceBankDetails {
  const empty: InvoiceBankDetails = {
    bankName: "",
    accountName: "",
    accountNo: "",
    ifsc: "",
    branch: "",
    upiId: "",
  };
  if (!jsonStr) return empty;
  try {
    const p = JSON.parse(jsonStr);
    return {
      bankName: String(p.bankName || ""),
      accountName: String(p.accountName || ""),
      accountNo: String(p.accountNo || ""),
      ifsc: String(p.ifsc || p.bankIfsc || ""),
      branch: String(p.branch || p.bankBranch || ""),
      upiId: String(p.upiId || ""),
    };
  } catch {
    return empty;
  }
}

export function calculateInvoiceTotals(params: {
  items: InvoiceLineItem[];
  taxMode: string;
  shippingAmount?: number;
  tdsPercent?: number;
  amountPaid?: number;
}) {
  const shipping = Math.max(0, Number(params.shippingAmount || 0));
  const tdsPct = Math.max(0, Math.min(100, Number(params.tdsPercent || 0)));
  const paid = Math.max(0, Number(params.amountPaid || 0));
  const taxMode = String(params.taxMode || "CGST_SGST").toUpperCase();

  let subtotal = 0;
  let discountTotal = 0;
  let taxTotal = 0;

  const computedRows = params.items.map((item) => {
    const qty = Math.max(0, Number(item.quantity || 0));
    const rate = Math.max(0, Number(item.rate || 0));
    const gross = qty * rate;
    const discPct = Math.max(0, Math.min(100, Number(item.discountPercent || 0)));
    const discAmt = Math.round(((gross * discPct) / 100) * 100) / 100;
    const taxable = Math.max(0, gross - discAmt);
    const tPct =
      taxMode === "NONE"
        ? 0
        : Math.max(0, Math.min(100, Number(item.taxPercent || 0)));
    const taxAmt = Math.round(((taxable * tPct) / 100) * 100) / 100;
    const lineTotal = Math.round((taxable + taxAmt) * 100) / 100;

    subtotal += gross;
    discountTotal += discAmt;
    taxTotal += taxAmt;

    return {
      ...item,
      gross: Math.round(gross * 100) / 100,
      discountAmount: discAmt,
      taxableAmount: Math.round(taxable * 100) / 100,
      taxAmount: taxAmt,
      lineTotal,
    };
  });

  subtotal = Math.round(subtotal * 100) / 100;
  discountTotal = Math.round(discountTotal * 100) / 100;
  taxTotal = Math.round(taxTotal * 100) / 100;

  const taxableBase = Math.max(0, subtotal - discountTotal);
  const cgst = taxMode === "CGST_SGST" ? Math.round((taxTotal / 2) * 100) / 100 : 0;
  const sgst = taxMode === "CGST_SGST" ? Math.round((taxTotal - cgst) * 100) / 100 : 0;
  const igst = taxMode === "IGST" ? taxTotal : 0;

  const tdsAmount = Math.round(((taxableBase * tdsPct) / 100) * 100) / 100;
  const grandTotal = Math.max(
    0,
    Math.round((taxableBase + taxTotal + shipping - tdsAmount) * 100) / 100
  );
  const balanceDue = Math.max(0, Math.round((grandTotal - paid) * 100) / 100);

  return {
    rows: computedRows,
    subtotal,
    discountTotal,
    taxableBase,
    taxTotal,
    cgst,
    sgst,
    igst,
    shippingAmount: shipping,
    tdsAmount,
    grandTotal,
    amountPaid: paid,
    balanceDue,
  };
}

export function formatInvoiceMoney(amount: number, currency = "INR"): string {
  const num = Number.isFinite(amount) ? amount : 0;
  const code = String(currency || "INR").toUpperCase();
  const symbols: Record<string, string> = {
    INR: "₹",
    USD: "$",
    EUR: "€",
    GBP: "£",
    AED: "AED ",
    SGD: "S$",
  };
  const sym = symbols[code] ?? `${code} `;
  return `${sym}${num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function invoiceAmountInWords(
  amount: number,
  currency = "INR"
): string {
  const code = String(currency || "INR").toUpperCase();
  if (code === "INR") {
    return amountInWordsINR(amount);
  }
  return `${code} ${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} Only`;
}

export function resolveDefaultInvoiceTemplate<
  T extends { id: string; isDefault: boolean; organizationId?: string | null }
>(templates: T[], activeOrgId?: string | null): T | undefined {
  if (!Array.isArray(templates) || templates.length === 0) return undefined;
  const cleanOrgId = (activeOrgId || "").trim();
  if (cleanOrgId) {
    const orgDefault = templates.find(
      (t) => t.organizationId === cleanOrgId && t.isDefault
    );
    if (orgDefault) return orgDefault;
    const anyTaggedToOrg = templates.find(
      (t) => t.organizationId === cleanOrgId
    );
    if (anyTaggedToOrg) return anyTaggedToOrg;
  }
  const globalDefault = templates.find((t) => !t.organizationId && t.isDefault);
  if (globalDefault) return globalDefault;
  return templates.find((t) => t.isDefault) || templates[0];
}

export const SAMPLE_INVOICE_LINE_ITEMS: InvoiceLineItem[] = [
  {
    id: "sample-1",
    description: "Enterprise Operations & Attendance Software Retainer",
    hsnSac: "998314",
    quantity: 1,
    unit: "Month",
    rate: 45000,
    discountPercent: 0,
    taxPercent: 18,
  },
  {
    id: "sample-2",
    description: "Custom Workflow Integration & Onboarding Support",
    hsnSac: "998313",
    quantity: 10,
    unit: "Hours",
    rate: 1500,
    discountPercent: 5,
    taxPercent: 18,
  },
];
