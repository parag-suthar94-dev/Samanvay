import {
  DEFAULT_SIGNATURE_PLACEMENT,
  DEFAULT_STAMP_PLACEMENT,
  fitPlacementToRatio,
  getAssetRatio,
  normalizePlacement,
  type AssetPlacement,
  type SignAsset,
} from "@/lib/document-studio";
import { amountInWordsINR } from "@/lib/payroll";
import {
  INDIAN_GST_STATES,
  buildEInvoiceJsonV11,
  calculateGstDocument,
  extractGstinFromTaxId,
  extractPinFromAddress,
  getStateByCode,
  round2,
  suggestNextDocNumber,
  validateDocNumber,
  validateForEInvoiceJson,
  validateGstin,
  validateHsnSac,
  validatePinForState,
  type GstDocumentPayload,
  type GstLineItemInput,
} from "@/lib/gst-invoice-engine";

export type InvoiceThemePreset =
  | "CLASSIC_CORPORATE"
  | "MODERN_STRIPE"
  | "EXECUTIVE_DARK_BAND"
  | "MINIMAL_CLEAN"
  | "CREATIVE_SIDEBAR"
  | "COMPACT_GST";

export interface InvoiceGstMeta {
  gstEnabled?: boolean;
  showQrCode?: boolean;
  docType: "INV" | "CRN";
  reverseCharge: boolean;
  originalInvoiceId?: string;
  originalInvoiceNumber?: string;
  originalInvoiceDate?: string;
  creditNoteReason?: string; // "Sales Return" | "Post-Sale Discount" | "Deficiency in Services" | "Price Correction"
  sellerTradeName?: string;
  sellerStateCode?: string;
  sellerPinCode?: string;
  buyerSameAsBilling?: boolean;
  buyerShippingAddress?: string;
  buyerStateCode?: string;
  buyerPinCode?: string;
  enableRoundOff?: boolean;
  roundOff?: number;
  irnNumber?: string;
  irnAckNo?: string;
  irnAckDate?: string;
  signedQrCode?: string;
}

export const DEFAULT_INVOICE_GST_META: InvoiceGstMeta = {
  gstEnabled: true,
  showQrCode: true,
  docType: "INV",
  reverseCharge: false,
  buyerSameAsBilling: true,
  enableRoundOff: false,
};

export interface InvoiceLineItem {
  id: string;
  description: string;
  hsnSac: string;
  quantity: number;
  unit: string;
  rate: number;
  discountPercent: number;
  discountMode?: "PERCENT" | "AMOUNT";
  discountAmountInput?: number;
  taxPercent: number;
}

export interface InvoiceHsnSummaryRow {
  hsnSac: string;
  taxRate: number;
  quantity: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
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
  showQrCode: boolean;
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
  showForCompanyLine?: boolean;
  showSignatoryName?: boolean;
  showSignatoryDesignation?: boolean;
  showSignatureImage: boolean;
  showStampImage: boolean;
  signatureLibrary?: SignAsset[];
  activeSignatureId?: string | null;
  stampLibrary?: SignAsset[];
  activeStampId?: string | null;
  signaturePlacement?: AssetPlacement;
  stampPlacement?: AssetPlacement;
  signatureSpacePx?: number;
  zebraRows: boolean;
}

export type SignAssetPlacement = AssetPlacement;

export interface InvoiceRecordData {
  id?: string;
  kind: "GENERATED" | "RAISED";
  docType?: "INV" | "CRN" | string;
  invoiceNumber: string;
  gstMetaJson?: string;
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
  showQrCode: true,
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
  showForCompanyLine: true,
  showSignatoryName: true,
  showSignatoryDesignation: true,
  showSignatureImage: true,
  showStampImage: true,
  signatureLibrary: [],
  activeSignatureId: null,
  stampLibrary: [],
  activeStampId: null,
  signaturePlacement: { ...DEFAULT_SIGNATURE_PLACEMENT },
  stampPlacement: { ...DEFAULT_STAMP_PLACEMENT },
  signatureSpacePx: 60,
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
  const defaultCopy = (): InvoiceStyleConfig => ({
    ...DEFAULT_INVOICE_STYLE,
    signatureLibrary: [],
    stampLibrary: [],
    signaturePlacement: { ...DEFAULT_SIGNATURE_PLACEMENT },
    stampPlacement: { ...DEFAULT_STAMP_PLACEMENT },
  });
  if (!jsonStr) return defaultCopy();
  try {
    const parsed = JSON.parse(jsonStr);
    const rawSpace = Number(parsed.signatureSpacePx);
    const signatureSpacePx = Number.isFinite(rawSpace)
      ? Math.max(24, Math.min(140, Math.round(rawSpace)))
      : 60;
    const merged: InvoiceStyleConfig = {
      ...defaultCopy(),
      ...parsed,
      showQrCode: parsed.showQrCode !== false,
      showForCompanyLine: parsed.showForCompanyLine !== false,
      showSignatoryName: parsed.showSignatoryName !== false,
      showSignatoryDesignation: parsed.showSignatoryDesignation !== false,
      signatureLibrary: Array.isArray(parsed.signatureLibrary)
        ? parsed.signatureLibrary
        : [],
      activeSignatureId:
        typeof parsed.activeSignatureId === "string"
          ? parsed.activeSignatureId
          : null,
      stampLibrary: Array.isArray(parsed.stampLibrary)
        ? parsed.stampLibrary
        : [],
      activeStampId:
        typeof parsed.activeStampId === "string" ? parsed.activeStampId : null,
      signaturePlacement: normalizePlacement(
        parsed.signaturePlacement,
        DEFAULT_SIGNATURE_PLACEMENT
      ),
      stampPlacement: normalizePlacement(
        parsed.stampPlacement,
        DEFAULT_STAMP_PLACEMENT
      ),
      signatureSpacePx,
    };
    if (parsed.themePreset && !parsed.layoutPreset) {
      merged.layoutPreset = parsed.themePreset;
    }
    if (parsed.invoiceTitle && !parsed.documentHeading) {
      merged.documentHeading = parsed.invoiceTitle;
    }
    return merged;
  } catch {
    return defaultCopy();
  }
}

export function resolveInvoiceSignPlacements(style: InvoiceStyleConfig): {
  signatureAsset: SignAsset | null;
  stampAsset: SignAsset | null;
  signatureRatio: number | null;
  stampRatio: number | null;
  signaturePlacement: AssetPlacement;
  stampPlacement: AssetPlacement;
} {
  const sigLib = Array.isArray(style.signatureLibrary)
    ? style.signatureLibrary
    : [];
  const stampLib = Array.isArray(style.stampLibrary) ? style.stampLibrary : [];

  const signatureAsset =
    sigLib.find((a) => a.id === style.activeSignatureId) || sigLib[0] || null;
  const stampAsset =
    stampLib.find((a) => a.id === style.activeStampId) || stampLib[0] || null;

  const signatureRatio = getAssetRatio(signatureAsset);
  const stampRatio = getAssetRatio(stampAsset);

  const signaturePlacement = fitPlacementToRatio(
    normalizePlacement(
      signatureAsset?.placement || style.signaturePlacement,
      DEFAULT_SIGNATURE_PLACEMENT
    ),
    signatureRatio
  );
  const stampPlacement = fitPlacementToRatio(
    normalizePlacement(
      stampAsset?.placement || style.stampPlacement,
      DEFAULT_STAMP_PLACEMENT
    ),
    stampRatio
  );

  return {
    signatureAsset,
    stampAsset,
    signatureRatio,
    stampRatio,
    signaturePlacement,
    stampPlacement,
  };
}

export function parseGstMeta(
  jsonStr?: string | null,
  fallbackDocType?: string | null,
  fallbackTaxMode?: string | null
): InvoiceGstMeta {
  const baseDocType: "INV" | "CRN" =
    String(fallbackDocType || "INV").toUpperCase() === "CRN" ? "CRN" : "INV";
  const fallbackGstEnabled =
    String(fallbackTaxMode || "").toUpperCase() === "NONE" ? false : true;
  const base: InvoiceGstMeta = {
    ...DEFAULT_INVOICE_GST_META,
    gstEnabled: fallbackGstEnabled,
    docType: baseDocType,
  };
  if (!jsonStr) return base;
  try {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== "object") return base;
    const docType: "INV" | "CRN" =
      String(parsed.docType || baseDocType).toUpperCase() === "CRN"
        ? "CRN"
        : "INV";
    const gstEnabled =
      typeof parsed.gstEnabled === "boolean"
        ? parsed.gstEnabled
        : fallbackGstEnabled;
    const showQrCode =
      typeof parsed.showQrCode === "boolean" ? parsed.showQrCode : true;
    return {
      ...base,
      gstEnabled,
      showQrCode,
      docType,
      reverseCharge: Boolean(parsed.reverseCharge),
      ...(parsed.originalInvoiceId
        ? { originalInvoiceId: String(parsed.originalInvoiceId) }
        : {}),
      ...(parsed.originalInvoiceNumber
        ? { originalInvoiceNumber: String(parsed.originalInvoiceNumber) }
        : {}),
      ...(parsed.originalInvoiceDate
        ? { originalInvoiceDate: String(parsed.originalInvoiceDate) }
        : {}),
      ...(parsed.creditNoteReason
        ? { creditNoteReason: String(parsed.creditNoteReason) }
        : {}),
      ...(parsed.sellerTradeName
        ? { sellerTradeName: String(parsed.sellerTradeName) }
        : {}),
      ...(parsed.sellerStateCode
        ? { sellerStateCode: String(parsed.sellerStateCode) }
        : {}),
      ...(parsed.sellerPinCode
        ? { sellerPinCode: String(parsed.sellerPinCode) }
        : {}),
      buyerSameAsBilling:
        parsed.buyerSameAsBilling !== undefined
          ? Boolean(parsed.buyerSameAsBilling)
          : true,
      ...(parsed.buyerShippingAddress
        ? { buyerShippingAddress: String(parsed.buyerShippingAddress) }
        : {}),
      ...(parsed.buyerStateCode
        ? { buyerStateCode: String(parsed.buyerStateCode) }
        : {}),
      ...(parsed.buyerPinCode
        ? { buyerPinCode: String(parsed.buyerPinCode) }
        : {}),
      enableRoundOff: Boolean(parsed.enableRoundOff),
      ...(parsed.roundOff !== undefined && Number.isFinite(Number(parsed.roundOff))
        ? { roundOff: Number(parsed.roundOff) }
        : {}),
      ...(parsed.irnNumber ? { irnNumber: String(parsed.irnNumber) } : {}),
      ...(parsed.irnAckNo ? { irnAckNo: String(parsed.irnAckNo) } : {}),
      ...(parsed.irnAckDate ? { irnAckDate: String(parsed.irnAckDate) } : {}),
      ...(parsed.signedQrCode
        ? { signedQrCode: String(parsed.signedQrCode) }
        : {}),
    };
  } catch {
    return base;
  }
}

export function parseLineItems(jsonStr?: string | null): InvoiceLineItem[] {
  if (!jsonStr) return [];
  try {
    const parsed = JSON.parse(jsonStr);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item, idx) => {
      const discMode =
        item.discountMode === "AMOUNT"
          ? "AMOUNT"
          : item.discountMode === "PERCENT"
          ? "PERCENT"
          : undefined;
      const discAmtInput =
        item.discountAmountInput !== undefined &&
        item.discountAmountInput !== null &&
        Number.isFinite(Number(item.discountAmountInput))
          ? Math.max(0, Number(item.discountAmountInput))
          : undefined;
      return {
        id: String(item.id || `li-${idx + 1}`),
        description: String(item.description || ""),
        hsnSac: String(item.hsnSac || ""),
        quantity: Math.max(0, Number(item.quantity ?? 1)),
        unit: String(item.unit || "Nos"),
        rate: Math.max(0, Number(item.rate ?? 0)),
        discountPercent: Math.max(
          0,
          Math.min(100, Number(item.discountPercent ?? 0))
        ),
        ...(discMode ? { discountMode: discMode } : {}),
        ...(discAmtInput !== undefined
          ? { discountAmountInput: discAmtInput }
          : {}),
        taxPercent: Math.max(0, Math.min(100, Number(item.taxPercent ?? 0))),
      };
    });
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
  enableRoundOff?: boolean;
}) {
  const shipping = Math.max(0, Number(params.shippingAmount || 0));
  const tdsPct = Math.max(0, Math.min(100, Number(params.tdsPercent || 0)));
  const paid = Math.max(0, Number(params.amountPaid || 0));
  const taxMode = String(params.taxMode || "CGST_SGST").toUpperCase();

  let subtotal = 0;
  let discountTotal = 0;
  let taxTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;
  const hsnMap = new Map<string, InvoiceHsnSummaryRow>();

  const computedRows = params.items.map((item) => {
    const qty = Math.max(0, Number(item.quantity || 0));
    const rate = Math.max(0, Number(item.rate || 0));
    const gross = round2(qty * rate);
    const discPct = Math.max(0, Math.min(100, Number(item.discountPercent || 0)));
    const discAmt =
      item.discountMode === "AMOUNT"
        ? round2(
            Math.min(gross, Math.max(0, Number(item.discountAmountInput || 0)))
          )
        : round2((gross * discPct) / 100);
    const taxable = round2(Math.max(0, gross - discAmt));
    const tPct =
      taxMode === "NONE"
        ? 0
        : Math.max(0, Math.min(100, Number(item.taxPercent || 0)));

    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;
    let taxAmt = 0;

    if (taxMode === "CGST_SGST" && tPct > 0) {
      const halfRate = tPct / 2;
      cgstAmount = round2((taxable * halfRate) / 100);
      sgstAmount = round2((taxable * halfRate) / 100);
      taxAmt = round2(cgstAmount + sgstAmount);
    } else if (taxMode === "IGST" && tPct > 0) {
      igstAmount = round2((taxable * tPct) / 100);
      taxAmt = igstAmount;
    } else if (taxMode === "FLAT" && tPct > 0) {
      taxAmt = round2((taxable * tPct) / 100);
    }

    const lineTotal = round2(taxable + taxAmt);

    subtotal = round2(subtotal + gross);
    discountTotal = round2(discountTotal + discAmt);
    cgstTotal = round2(cgstTotal + cgstAmount);
    sgstTotal = round2(sgstTotal + sgstAmount);
    igstTotal = round2(igstTotal + igstAmount);
    taxTotal = round2(taxTotal + taxAmt);

    const hsnSac = String(item.hsnSac || "").trim() || "N/A";
    const hsnKey = `${hsnSac}__${tPct}`;
    const existingHsn = hsnMap.get(hsnKey);
    if (existingHsn) {
      existingHsn.quantity = round2(existingHsn.quantity + qty);
      existingHsn.taxableAmount = round2(existingHsn.taxableAmount + taxable);
      existingHsn.cgst = round2(existingHsn.cgst + cgstAmount);
      existingHsn.sgst = round2(existingHsn.sgst + sgstAmount);
      existingHsn.igst = round2(existingHsn.igst + igstAmount);
      existingHsn.totalTax = round2(existingHsn.totalTax + taxAmt);
    } else {
      hsnMap.set(hsnKey, {
        hsnSac,
        taxRate: tPct,
        quantity: qty,
        taxableAmount: taxable,
        cgst: cgstAmount,
        sgst: sgstAmount,
        igst: igstAmount,
        totalTax: taxAmt,
      });
    }

    return {
      ...item,
      gross,
      discountAmount: discAmt,
      taxableAmount: taxable,
      cgstAmount,
      sgstAmount,
      igstAmount,
      taxAmount: taxAmt,
      lineTotal,
    };
  });

  const taxableBase = round2(Math.max(0, subtotal - discountTotal));
  const cgst = taxMode === "CGST_SGST" ? cgstTotal : 0;
  const sgst = taxMode === "CGST_SGST" ? sgstTotal : 0;
  const igst = taxMode === "IGST" ? igstTotal : 0;

  const tdsAmount = round2((taxableBase * tdsPct) / 100);
  const rawGrandTotal = Math.max(
    0,
    round2(taxableBase + taxTotal + shipping - tdsAmount)
  );
  const roundOff = params.enableRoundOff
    ? round2(Math.round(rawGrandTotal) - rawGrandTotal)
    : 0;
  const grandTotal = params.enableRoundOff
    ? Math.round(rawGrandTotal)
    : rawGrandTotal;
  const balanceDue = Math.max(0, round2(grandTotal - paid));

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
    roundOff,
    grandTotal,
    amountPaid: paid,
    balanceDue,
    hsnSummary: Array.from(hsnMap.values()),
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

export function suggestNextSequentialDocNumber(
  existingInvoices: Array<{ invoiceNumber: string; docType?: string | null }>,
  docType: "INV" | "CRN",
  year = new Date().getFullYear()
): string {
  return suggestNextDocNumber(
    docType,
    existingInvoices.map((inv) => {
      const inferredType =
        inv.docType && String(inv.docType).trim()
          ? String(inv.docType).trim().toUpperCase()
          : String(inv.invoiceNumber || "").trim().toUpperCase().startsWith("CRN-")
          ? "CRN"
          : "INV";
      return {
        docType: inferredType,
        docNumber: inv.invoiceNumber,
      };
    }),
    year
  );
}

function resolveGstStateCode(
  rawStateOrPlace?: string | null,
  gstin?: string | null
): string {
  const raw = String(rawStateOrPlace || "").trim();
  if (raw) {
    const prefixMatch = raw.match(/^(\d{2})(?:\b|[-–\s])/);
    if (prefixMatch && getStateByCode(prefixMatch[1])) {
      return prefixMatch[1];
    }
    const lower = raw.toLowerCase();
    const byName = INDIAN_GST_STATES.find(
      (s) =>
        s.name.toLowerCase() === lower || lower.includes(s.name.toLowerCase())
    );
    if (byName) return byName.code;
  }
  const cleanGstin = String(gstin || "").trim().toUpperCase();
  if (cleanGstin.length >= 2) {
    const code = cleanGstin.slice(0, 2);
    if (getStateByCode(code)) return code;
  }
  return "";
}

function buildGstDocumentAdapter(invoice: InvoiceRecordData): {
  meta: InvoiceGstMeta;
  items: InvoiceLineItem[];
  sellerStateCode: string;
  buyerStateCode: string;
  sellerPin: string;
  buyerPin: string;
  sellerGstin: string;
  buyerGstin: string;
  gstDoc: GstDocumentPayload;
  gstItems: GstLineItemInput[];
} {
  const meta = parseGstMeta(
    invoice.gstMetaJson,
    invoice.docType,
    invoice.taxMode
  );
  const items = parseLineItems(invoice.lineItemsJson);
  const bank = parseBankDetails(invoice.bankDetailsJson);

  const sellerGstin = (
    invoice.billerGstin ||
    extractGstinFromTaxId(invoice.billerCin) ||
    ""
  )
    .trim()
    .toUpperCase();
  const buyerGstin = String(invoice.recipientGstin || "")
    .trim()
    .toUpperCase();

  const sellerStateCode = resolveGstStateCode(meta.sellerStateCode, sellerGstin);
  const buyerStateCode = resolveGstStateCode(
    meta.buyerStateCode || invoice.placeOfSupply,
    buyerGstin
  );

  const sellerPin = String(
    meta.sellerPinCode || extractPinFromAddress(invoice.billerAddress) || ""
  ).trim();
  const buyerPin = String(
    meta.buyerPinCode || extractPinFromAddress(invoice.recipientAddress) || ""
  ).trim();

  const gstItems: GstLineItemInput[] = items.map((it) => ({
    id: it.id,
    description: it.description,
    hsnCode: it.hsnSac,
    quantity: it.quantity,
    unit: (it.unit || "NOS").toUpperCase(),
    rate: it.rate,
    discountMode: it.discountMode === "AMOUNT" ? "AMOUNT" : "PERCENT",
    discountValue:
      it.discountMode === "AMOUNT"
        ? Number(it.discountAmountInput || 0)
        : Number(it.discountPercent || 0),
    gstRate: it.taxPercent,
  }));

  const gstDoc: GstDocumentPayload = {
    id: invoice.id,
    docType: meta.docType,
    docNumber: invoice.invoiceNumber,
    docDate: invoice.issueDate,
    dueDate: invoice.dueDate || "",
    status: "ISSUED",
    reverseCharge: meta.reverseCharge,
    originalInvoiceId: meta.originalInvoiceId || null,
    originalInvoiceNumber: meta.originalInvoiceNumber || "",
    originalInvoiceDate: meta.originalInvoiceDate || "",
    creditNoteReason: meta.creditNoteReason || "",
    seller: {
      legalName: (invoice.billerCompany || invoice.billerName || "").trim(),
      tradeName: (
        meta.sellerTradeName ||
        invoice.billerCompany ||
        invoice.billerName ||
        ""
      ).trim(),
      gstin: sellerGstin,
      address: (invoice.billerAddress || "").trim(),
      city: "",
      stateCode: sellerStateCode,
      pincode: sellerPin,
      phone: (invoice.billerPhone || "").trim(),
      email: (invoice.billerEmail || "").trim(),
      logoUrl: invoice.billerLogo || undefined,
      bankName: bank.bankName,
      accountNumber: bank.accountNo,
      ifsc: bank.ifsc,
      branch: bank.branch,
      upiId: bank.upiId,
      signatoryName: invoice.signatoryName || "",
      signatoryDesignation: invoice.signatoryDesignation || "",
      signatureImageUrl: invoice.signatureUrl || undefined,
    },
    buyer: {
      clientId: invoice.clientId || undefined,
      name: (invoice.recipientCompany || invoice.recipientName || "").trim(),
      gstin: buyerGstin,
      billingAddress: (invoice.recipientAddress || "").trim(),
      shippingAddress:
        meta.buyerSameAsBilling !== false
          ? (invoice.recipientAddress || "").trim()
          : (meta.buyerShippingAddress || "").trim(),
      sameAsBilling: meta.buyerSameAsBilling !== false,
      city: "",
      placeOfSupplyCode: buyerStateCode,
      pincode: buyerPin,
      phone: (invoice.recipientPhone || "").trim(),
      email: (invoice.recipientEmail || "").trim(),
    },
    items: gstItems,
    notes: invoice.notes || "",
    terms: invoice.terms || "",
    irnNumber: meta.irnNumber || null,
    irnAckNo: meta.irnAckNo || null,
    irnAckDate: meta.irnAckDate || null,
    signedQrCode: meta.signedQrCode || null,
  };

  return {
    meta,
    items,
    sellerStateCode,
    buyerStateCode,
    sellerPin,
    buyerPin,
    sellerGstin,
    buyerGstin,
    gstDoc,
    gstItems,
  };
}

export function validateWorkspaceInvoiceGst(invoice: InvoiceRecordData): {
  errors: string[];
  warnings: string[];
  isB2B: boolean;
  isInterState: boolean;
} {
  const gstMeta = parseGstMeta(
    invoice.gstMetaJson,
    invoice.docType,
    invoice.taxMode
  );
  if (
    gstMeta.gstEnabled === false ||
    String(invoice.taxMode || "").toUpperCase() === "NONE"
  ) {
    return { errors: [], warnings: [], isB2B: false, isInterState: false };
  }

  const {
    meta,
    items,
    sellerStateCode,
    buyerStateCode,
    sellerPin,
    buyerPin,
    sellerGstin,
    buyerGstin,
  } = buildGstDocumentAdapter(invoice);

  const errors: string[] = [];
  const warnings: string[] = [];

  const isB2B = Boolean(buyerGstin);
  const isInterState =
    String(invoice.taxMode || "").toUpperCase() === "IGST" ||
    Boolean(sellerStateCode && buyerStateCode && sellerStateCode !== buyerStateCode);

  const docNumErr = validateDocNumber(invoice.invoiceNumber);
  if (docNumErr) {
    errors.push(docNumErr);
  }

  if (sellerGstin) {
    const sellerErr = validateGstin(
      sellerGstin,
      sellerStateCode || undefined,
      false
    );
    if (sellerErr) errors.push(`Seller: ${sellerErr}`);
  } else {
    warnings.push(
      "Seller GST is not set (recommended for GST compliance and required for e-Invoice JSON)."
    );
  }

  if (sellerPin) {
    if (sellerStateCode) {
      const pinErr = validatePinForState(
        sellerPin,
        sellerStateCode,
        "Seller PIN code"
      );
      if (pinErr) errors.push(pinErr);
    } else if (!/^\d{6}$/.test(sellerPin)) {
      errors.push("Seller PIN code must be a 6-digit number.");
    }
  } else {
    warnings.push("Seller 6-digit PIN code is not set.");
  }

  if (buyerGstin) {
    const buyerErr = validateGstin(buyerGstin, undefined, false);
    if (buyerErr) errors.push(`Buyer: ${buyerErr}`);
  } else {
    warnings.push(
      "Buyer GST is empty (treated as B2C supply; B2B e-Invoice export requires Buyer GST)."
    );
  }

  if (buyerPin) {
    if (buyerStateCode) {
      const pinErr = validatePinForState(
        buyerPin,
        buyerStateCode,
        "Buyer PIN code"
      );
      if (pinErr) errors.push(pinErr);
    } else if (!/^\d{6}$/.test(buyerPin)) {
      errors.push("Buyer PIN code must be a 6-digit number.");
    }
  } else {
    warnings.push("Buyer 6-digit PIN code is not set.");
  }

  if (sellerStateCode && buyerStateCode) {
    const mode = String(invoice.taxMode || "").toUpperCase();
    if (sellerStateCode !== buyerStateCode && mode === "CGST_SGST") {
      warnings.push(
        `Inter-state supply (${sellerStateCode} → ${buyerStateCode}) typically uses IGST instead of CGST + SGST.`
      );
    } else if (sellerStateCode === buyerStateCode && mode === "IGST") {
      warnings.push(
        `Intra-state supply (${sellerStateCode}) typically uses CGST + SGST instead of IGST.`
      );
    }
  }

  if (meta.docType === "CRN") {
    if (!String(meta.originalInvoiceNumber || "").trim()) {
      errors.push("Original Invoice Number is required for a Credit Note.");
    }
    if (!String(meta.originalInvoiceDate || "").trim()) {
      errors.push("Original Invoice Date is required for a Credit Note.");
    }
    if (!String(meta.creditNoteReason || "").trim()) {
      errors.push("Reason for Credit Note is required.");
    }
  }

  if (items.length === 0) {
    errors.push("Add at least one line item.");
  } else {
    items.forEach((item, idx) => {
      const row = idx + 1;
      if (!item.description.trim()) {
        errors.push(`Item #${row}: Description is required.`);
      }
      const hsnErr = validateHsnSac(item.hsnSac);
      if (hsnErr) {
        errors.push(`Item #${row}: ${hsnErr}`);
      }
    });
  }

  return { errors, warnings, isB2B, isInterState };
}

export function buildWorkspaceInvoiceIrpJson(invoice: InvoiceRecordData):
  | { ok: true; payload: Record<string, unknown>; fileName: string }
  | { ok: false; errors: string[] } {
  const gstMeta = parseGstMeta(
    invoice.gstMetaJson,
    invoice.docType,
    invoice.taxMode
  );
  if (
    gstMeta.gstEnabled === false ||
    String(invoice.taxMode || "").toUpperCase() === "NONE"
  ) {
    return {
      ok: false,
      errors: [
        "e-Invoice JSON (NIC IRP v1.1) is only applicable to GST Invoices. Switch to 'GST Invoice' mode first.",
      ],
    };
  }

  const { meta, sellerStateCode, buyerStateCode, gstDoc, gstItems } =
    buildGstDocumentAdapter(invoice);

  const issues = validateForEInvoiceJson(gstDoc);
  if (issues.length > 0) {
    return {
      ok: false,
      errors: issues.map((i) => i.message),
    };
  }

  const gstTotals = calculateGstDocument({
    sellerStateCode,
    placeOfSupplyCode: buyerStateCode,
    items: gstItems,
  });

  if (!meta.enableRoundOff) {
    gstTotals.roundOff = 0;
    gstTotals.grandTotal = gstTotals.preRoundTotal;
  }

  const payload = buildEInvoiceJsonV11(gstDoc, gstTotals);
  const safeNum = String(invoice.invoiceNumber || "DOC")
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, "_");
  const fileName = `${meta.docType}_${safeNum}_IRP_v1.1.json`;

  return {
    ok: true,
    payload,
    fileName,
  };
}
