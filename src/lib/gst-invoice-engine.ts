export type GstDocType = "INV" | "CRN";

export type GstDocStatus =
  | "DRAFT"
  | "ISSUED"
  | "IRN_GENERATED"
  | "CANCELLED_24H";

export type CreditNoteReason =
  | "Sales Return"
  | "Post-Sale Discount"
  | "Deficiency in Services"
  | "Price Correction";

export const CREDIT_NOTE_REASONS: CreditNoteReason[] = [
  "Sales Return",
  "Post-Sale Discount",
  "Deficiency in Services",
  "Price Correction",
];

export const GST_DOC_STATUS_OPTIONS: Array<{
  value: GstDocStatus;
  label: string;
}> = [
  { value: "DRAFT", label: "Draft" },
  { value: "ISSUED", label: "Issued" },
  { value: "IRN_GENERATED", label: "IRN Generated" },
  { value: "CANCELLED_24H", label: "Cancelled within 24h" },
];

export const GST_UNITS = [
  "NOS",
  "PCS",
  "KGS",
  "MTR",
  "BOX",
  "LTR",
  "SET",
  "HRS",
  "BAG",
  "PKT",
  "SQF",
  "SQM",
] as const;

export type GstUnit = (typeof GST_UNITS)[number];

export const GST_RATES = [0, 5, 12, 18, 28] as const;
export type GstRate = (typeof GST_RATES)[number];

export interface IndianGstState {
  code: string;
  name: string;
  pinPrefixes: string[];
}

// All 37 Indian GST State & Union Territory codes (01-27, 29-38)
export const INDIAN_GST_STATES: IndianGstState[] = [
  { code: "01", name: "Jammu & Kashmir", pinPrefixes: ["18", "19"] },
  { code: "02", name: "Himachal Pradesh", pinPrefixes: ["17"] },
  { code: "03", name: "Punjab", pinPrefixes: ["14", "15", "16"] },
  { code: "04", name: "Chandigarh", pinPrefixes: ["160"] },
  { code: "05", name: "Uttarakhand", pinPrefixes: ["24", "26"] },
  { code: "06", name: "Haryana", pinPrefixes: ["12", "13"] },
  { code: "07", name: "Delhi", pinPrefixes: ["11"] },
  { code: "08", name: "Rajasthan", pinPrefixes: ["30", "31", "32", "33", "34"] },
  {
    code: "09",
    name: "Uttar Pradesh",
    pinPrefixes: ["20", "21", "22", "23", "24", "25", "26", "27", "28"],
  },
  { code: "10", name: "Bihar", pinPrefixes: ["80", "81", "82", "83", "84", "85"] },
  { code: "11", name: "Sikkim", pinPrefixes: ["737"] },
  { code: "12", name: "Arunachal Pradesh", pinPrefixes: ["790", "791", "792"] },
  { code: "13", name: "Nagaland", pinPrefixes: ["797", "798"] },
  { code: "14", name: "Manipur", pinPrefixes: ["795"] },
  { code: "15", name: "Mizoram", pinPrefixes: ["796"] },
  { code: "16", name: "Tripura", pinPrefixes: ["799"] },
  { code: "17", name: "Meghalaya", pinPrefixes: ["793", "794"] },
  { code: "18", name: "Assam", pinPrefixes: ["78"] },
  { code: "19", name: "West Bengal", pinPrefixes: ["70", "71", "72", "73", "74"] },
  { code: "20", name: "Jharkhand", pinPrefixes: ["81", "82", "83"] },
  { code: "21", name: "Odisha", pinPrefixes: ["75", "76", "77"] },
  { code: "22", name: "Chhattisgarh", pinPrefixes: ["49"] },
  { code: "23", name: "Madhya Pradesh", pinPrefixes: ["45", "46", "47", "48"] },
  { code: "24", name: "Gujarat", pinPrefixes: ["36", "37", "38", "39"] },
  { code: "25", name: "Daman & Diu (Legacy)", pinPrefixes: ["396", "362"] },
  {
    code: "26",
    name: "Dadra & Nagar Haveli and Daman & Diu",
    pinPrefixes: ["396", "362"],
  },
  {
    code: "27",
    name: "Maharashtra",
    pinPrefixes: ["40", "41", "42", "43", "44"],
  },
  { code: "29", name: "Karnataka", pinPrefixes: ["56", "57", "58", "59"] },
  { code: "30", name: "Goa", pinPrefixes: ["403"] },
  { code: "31", name: "Lakshadweep", pinPrefixes: ["682"] },
  { code: "32", name: "Kerala", pinPrefixes: ["67", "68", "69"] },
  {
    code: "33",
    name: "Tamil Nadu",
    pinPrefixes: ["60", "61", "62", "63", "64"],
  },
  { code: "34", name: "Puducherry", pinPrefixes: ["605", "609", "533", "673"] },
  { code: "35", name: "Andaman & Nicobar Islands", pinPrefixes: ["744"] },
  { code: "36", name: "Telangana", pinPrefixes: ["50"] },
  { code: "37", name: "Andhra Pradesh", pinPrefixes: ["51", "52", "53"] },
  { code: "38", name: "Ladakh", pinPrefixes: ["194"] },
];

export const GST_STATE_MAP = new Map<string, IndianGstState>(
  INDIAN_GST_STATES.map((s) => [s.code, s])
);

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
// Rule 46: Max 16 chars, alphanumeric/hyphen/slash only, NO leading zero
export const GST_DOC_NUMBER_REGEX = /^[A-Za-z1-9][A-Za-z0-9/-]{0,15}$/;
export const HSN_SAC_6_REGEX = /^\d{6}$/;
export const PIN_6_REGEX = /^\d{6}$/;

export interface GstSellerProfile {
  legalName: string;
  tradeName: string;
  gstin: string;
  address: string;
  city: string;
  stateCode: string;
  pincode: string;
  phone: string;
  email: string;
  logoUrl?: string;
  bankName: string;
  accountNumber: string;
  ifsc: string;
  branch: string;
  upiId: string;
  signatoryName: string;
  signatoryDesignation: string;
  signatureImageUrl?: string;
}

export interface GstBuyerDetails {
  clientId?: string;
  name: string;
  gstin: string;
  billingAddress: string;
  shippingAddress: string;
  sameAsBilling: boolean;
  city: string;
  placeOfSupplyCode: string;
  pincode: string;
  phone: string;
  email: string;
}

export interface GstLineItemInput {
  id: string;
  description: string;
  hsnCode: string;
  quantity: number;
  unit: string;
  rate: number;
  discountMode: "AMOUNT" | "PERCENT";
  discountValue: number;
  gstRate: number;
}

export interface GstCalculatedLineItem extends GstLineItemInput {
  grossAmount: number;
  discountAmount: number;
  taxableValue: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTax: number;
  lineTotal: number;
}

export interface GstHsnSummaryRow {
  hsnCode: string;
  gstRate: number;
  totalQuantity: number;
  taxableValue: number;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  totalTax: number;
}

export interface GstTotalsSummary {
  isInterState: boolean;
  items: GstCalculatedLineItem[];
  hsnSummary: GstHsnSummaryRow[];
  subtotal: number;
  totalDiscount: number;
  totalTaxableValue: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalTax: number;
  preRoundTotal: number;
  roundOff: number;
  grandTotal: number;
  amountInWords: string;
}

export interface GstDocumentPayload {
  id?: string;
  organizationId?: string | null;
  docType: GstDocType;
  docNumber: string;
  docDate: string;
  dueDate: string;
  status: GstDocStatus;
  reverseCharge: boolean;
  originalInvoiceId?: string | null;
  originalInvoiceNumber: string;
  originalInvoiceDate: string;
  creditNoteReason: CreditNoteReason | string;
  seller: GstSellerProfile;
  buyer: GstBuyerDetails;
  items: GstLineItemInput[];
  notes: string;
  terms: string;
  irnNumber?: string | null;
  irnAckNo?: string | null;
  irnAckDate?: string | null;
  signedQrCode?: string | null;
  createdAt?: string;
  updatedAt?: string;
  createdByEmail?: string | null;
  createdByName?: string | null;
}

export interface GstValidationIssue {
  field: string;
  message: string;
}

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function getStateByCode(code?: string | null): IndianGstState | undefined {
  if (!code) return undefined;
  return GST_STATE_MAP.get(String(code).trim().padStart(2, "0"));
}

export function formatStateLabel(code?: string | null): string {
  const st = getStateByCode(code);
  return st ? `${st.code}-${st.name}` : code || "—";
}

export function validateGstin(
  rawGstin: string,
  expectedStateCode?: string,
  required = true
): string | null {
  const gstin = String(rawGstin || "").trim().toUpperCase();
  if (!gstin) {
    return required ? "GSTIN is required." : null;
  }
  if (!GSTIN_REGEX.test(gstin)) {
    return "Invalid 15-character GSTIN format (expected e.g. 24AABCU9603R1ZM).";
  }
  const statePrefix = gstin.slice(0, 2);
  const stateObj = getStateByCode(statePrefix);
  if (!stateObj) {
    return `GSTIN state prefix "${statePrefix}" is not a valid Indian GST state/UT code.`;
  }
  if (expectedStateCode && statePrefix !== expectedStateCode.trim()) {
    const exp = getStateByCode(expectedStateCode);
    return `GSTIN prefix (${statePrefix}-${stateObj.name}) mismatches selected state (${expectedStateCode}${exp ? `-${exp.name}` : ""}).`;
  }
  return null;
}

export function validatePinForState(
  rawPin: string,
  stateCode: string,
  label = "PIN code"
): string | null {
  const pin = String(rawPin || "").trim();
  if (!pin) {
    return `${label} is required.`;
  }
  if (!PIN_6_REGEX.test(pin)) {
    return `${label} must be a 6-digit number.`;
  }
  const st = getStateByCode(stateCode);
  if (!st) {
    return `Select a valid state to validate ${label}.`;
  }
  if (st.pinPrefixes.length > 0) {
    const matches = st.pinPrefixes.some((prefix) => pin.startsWith(prefix));
    if (!matches) {
      return `${label} ${pin} does not match ${st.code}-${st.name} (expected prefixes: ${st.pinPrefixes.join(", ")}).`;
    }
  }
  return null;
}

export function validateDocNumber(rawDocNumber: string): string | null {
  const val = String(rawDocNumber || "").trim();
  if (!val) return "Document Number is required.";
  if (val.length > 16) {
    return "Rule 46: Document Number cannot exceed 16 characters.";
  }
  if (val.startsWith("0")) {
    return "Rule 46: Document Number must not start with a leading zero (0).";
  }
  if (!GST_DOC_NUMBER_REGEX.test(val)) {
    return "Rule 46: Use only letters, digits, hyphens (-), or slashes (/), with no leading zero.";
  }
  return null;
}

export function validateHsnSac(rawHsn: string): string | null {
  const hsn = String(rawHsn || "").trim();
  if (!hsn) return "6-digit HSN/SAC code is required.";
  if (!HSN_SAC_6_REGEX.test(hsn)) {
    return "HSN/SAC must be exactly 6 numeric digits.";
  }
  return null;
}

export function calculateGstDocument(params: {
  sellerStateCode: string;
  placeOfSupplyCode: string;
  items: GstLineItemInput[];
}): GstTotalsSummary {
  const sellerCode = String(params.sellerStateCode || "").trim();
  const posCode = String(params.placeOfSupplyCode || "").trim();
  const isInterState = Boolean(sellerCode && posCode && sellerCode !== posCode);

  const calculatedItems: GstCalculatedLineItem[] = params.items.map((item) => {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const rate = Math.max(0, Number(item.rate) || 0);
    const rawDisc = Math.max(0, Number(item.discountValue) || 0);
    const gstRate = Math.max(0, Number(item.gstRate) || 0);

    const grossAmount = round2(qty * rate);
    const discountAmount =
      item.discountMode === "PERCENT"
        ? round2(grossAmount * (Math.min(100, rawDisc) / 100))
        : round2(Math.min(grossAmount, rawDisc));
    const taxableValue = round2(Math.max(0, grossAmount - discountAmount));

    let cgstRate = 0;
    let sgstRate = 0;
    let igstRate = 0;
    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;

    if (isInterState) {
      igstRate = gstRate;
      igstAmount = round2((taxableValue * gstRate) / 100);
    } else {
      const half = gstRate / 2;
      cgstRate = half;
      sgstRate = half;
      cgstAmount = round2((taxableValue * half) / 100);
      sgstAmount = round2((taxableValue * half) / 100);
    }

    const totalTax = round2(cgstAmount + sgstAmount + igstAmount);
    const lineTotal = round2(taxableValue + totalTax);

    return {
      ...item,
      quantity: qty,
      rate,
      discountValue: rawDisc,
      gstRate,
      grossAmount,
      discountAmount,
      taxableValue,
      cgstRate,
      sgstRate,
      igstRate,
      cgstAmount,
      sgstAmount,
      igstAmount,
      totalTax,
      lineTotal,
    };
  });

  const subtotal = round2(
    calculatedItems.reduce((acc, it) => acc + it.grossAmount, 0)
  );
  const totalDiscount = round2(
    calculatedItems.reduce((acc, it) => acc + it.discountAmount, 0)
  );
  const totalTaxableValue = round2(
    calculatedItems.reduce((acc, it) => acc + it.taxableValue, 0)
  );
  const totalCgst = round2(
    calculatedItems.reduce((acc, it) => acc + it.cgstAmount, 0)
  );
  const totalSgst = round2(
    calculatedItems.reduce((acc, it) => acc + it.sgstAmount, 0)
  );
  const totalIgst = round2(
    calculatedItems.reduce((acc, it) => acc + it.igstAmount, 0)
  );
  const totalTax = round2(totalCgst + totalSgst + totalIgst);
  const preRoundTotal = round2(totalTaxableValue + totalTax);
  const grandTotal = Math.round(preRoundTotal);
  const roundOff = round2(grandTotal - preRoundTotal);

  // HSN/SAC Summary grouped by HSN + GST Rate
  const hsnBuckets = new Map<string, GstHsnSummaryRow>();
  for (const item of calculatedItems) {
    const cleanHsn = (item.hsnCode || "").trim() || "UNSPECIFIED";
    const key = `${cleanHsn}__${item.gstRate}`;
    const existing = hsnBuckets.get(key);
    if (existing) {
      existing.totalQuantity = round2(existing.totalQuantity + item.quantity);
      existing.taxableValue = round2(existing.taxableValue + item.taxableValue);
      existing.cgstAmount = round2(existing.cgstAmount + item.cgstAmount);
      existing.sgstAmount = round2(existing.sgstAmount + item.sgstAmount);
      existing.igstAmount = round2(existing.igstAmount + item.igstAmount);
      existing.totalTax = round2(existing.totalTax + item.totalTax);
    } else {
      hsnBuckets.set(key, {
        hsnCode: cleanHsn,
        gstRate: item.gstRate,
        totalQuantity: item.quantity,
        taxableValue: item.taxableValue,
        cgstRate: item.cgstRate,
        cgstAmount: item.cgstAmount,
        sgstRate: item.sgstRate,
        sgstAmount: item.sgstAmount,
        igstRate: item.igstRate,
        igstAmount: item.igstAmount,
        totalTax: item.totalTax,
      });
    }
  }

  return {
    isInterState,
    items: calculatedItems,
    hsnSummary: Array.from(hsnBuckets.values()),
    subtotal,
    totalDiscount,
    totalTaxableValue,
    totalCgst,
    totalSgst,
    totalIgst,
    totalTax,
    preRoundTotal,
    roundOff,
    grandTotal,
    amountInWords: numberToIndianWords(grandTotal),
  };
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigitsToWords(num: number): string {
  if (num === 0) return "";
  if (num < 20) return ONES[num];
  const t = Math.floor(num / 10);
  const o = num % 10;
  return o > 0 ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function threeDigitsToWords(num: number): string {
  const h = Math.floor(num / 100);
  const rem = num % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(`${ONES[h]} Hundred`);
  if (rem > 0) parts.push(twoDigitsToWords(rem));
  return parts.join(" ");
}

function integerToIndianSystemWords(n: number): string {
  if (n === 0) return "Zero";
  const parts: string[] = [];
  let rem = Math.floor(Math.abs(n));

  const crores = Math.floor(rem / 10000000);
  rem %= 10000000;
  if (crores > 0) {
    parts.push(`${integerToIndianSystemWords(crores)} Crore`);
  }

  const lakhs = Math.floor(rem / 100000);
  rem %= 100000;
  if (lakhs > 0) {
    parts.push(`${twoDigitsToWords(lakhs)} Lakh`);
  }

  const thousands = Math.floor(rem / 1000);
  rem %= 1000;
  if (thousands > 0) {
    parts.push(`${twoDigitsToWords(thousands)} Thousand`);
  }

  if (rem > 0) {
    parts.push(threeDigitsToWords(rem));
  }

  return parts.join(" ").replace(/\s+/g, " ").trim();
}

export function numberToIndianWords(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return "Rupees Zero Only";
  }
  const rounded = round2(amount);
  const rupees = Math.floor(rounded);
  const paise = Math.round((rounded - rupees) * 100);

  const rupeeWords = integerToIndianSystemWords(rupees);
  if (paise > 0) {
    return `Rupees ${rupeeWords} and Paise ${twoDigitsToWords(paise)} Only`;
  }
  return `Rupees ${rupeeWords} Only`;
}

export function formatInr(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function suggestNextDocNumber(
  docType: GstDocType,
  existingDocs: Array<{ docType: string; docNumber: string }>,
  year = new Date().getFullYear()
): string {
  const prefix = `${docType}-${year}-`;
  let maxSeq = 0;
  for (const doc of existingDocs) {
    if (String(doc.docType).toUpperCase() !== docType) continue;
    const num = String(doc.docNumber || "").trim().toUpperCase();
    if (num.startsWith(prefix)) {
      const tail = num.slice(prefix.length);
      if (/^\d+$/.test(tail)) {
        const parsed = parseInt(tail, 10);
        if (parsed > maxSeq) maxSeq = parsed;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
}

export function extractGstinFromTaxId(taxId?: string | null): string {
  const raw = String(taxId || "").trim().toUpperCase();
  if (!raw) return "";
  const match = raw.match(/[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]/);
  return match ? match[0] : "";
}

export function extractPinFromAddress(address?: string | null): string {
  const raw = String(address || "");
  const match = raw.match(/\b([1-9]\d{5})\b/);
  return match ? match[1] : "";
}

export function validateGstDocumentFields(
  doc: GstDocumentPayload
): GstValidationIssue[] {
  const issues: GstValidationIssue[] = [];

  const docNumErr = validateDocNumber(doc.docNumber);
  if (docNumErr) {
    issues.push({ field: "docNumber", message: docNumErr });
  }

  if (!doc.docDate || !/^\d{4}-\d{2}-\d{2}$/.test(doc.docDate)) {
    issues.push({ field: "docDate", message: "Valid Document Date is required." });
  }

  if (!doc.seller.legalName.trim()) {
    issues.push({ field: "seller.legalName", message: "Seller Legal Name is required." });
  }

  const sellerGstinErr = validateGstin(
    doc.seller.gstin,
    doc.seller.stateCode,
    true
  );
  if (sellerGstinErr) {
    issues.push({ field: "seller.gstin", message: `Seller: ${sellerGstinErr}` });
  }

  if (!getStateByCode(doc.seller.stateCode)) {
    issues.push({
      field: "seller.stateCode",
      message: "Select a valid Seller State / UT code.",
    });
  }

  const sellerPinErr = validatePinForState(
    doc.seller.pincode,
    doc.seller.stateCode,
    "Seller PIN code"
  );
  if (sellerPinErr) {
    issues.push({ field: "seller.pincode", message: sellerPinErr });
  }

  if (!doc.buyer.name.trim()) {
    issues.push({ field: "buyer.name", message: "Buyer Name is required." });
  }

  if (!doc.buyer.billingAddress.trim()) {
    issues.push({
      field: "buyer.billingAddress",
      message: "Buyer Billing Address is required.",
    });
  }

  if (!getStateByCode(doc.buyer.placeOfSupplyCode)) {
    issues.push({
      field: "buyer.placeOfSupplyCode",
      message: "Select a valid Place of Supply State / UT code.",
    });
  }

  // Buyer GSTIN optional for B2C; if entered, validate format + state code
  if (doc.buyer.gstin.trim()) {
    const buyerGstinErr = validateGstin(doc.buyer.gstin, undefined, false);
    if (buyerGstinErr) {
      issues.push({ field: "buyer.gstin", message: `Buyer: ${buyerGstinErr}` });
    }
  }

  if (doc.buyer.pincode.trim()) {
    const buyerPinErr = validatePinForState(
      doc.buyer.pincode,
      doc.buyer.placeOfSupplyCode,
      "Buyer PIN code"
    );
    if (buyerPinErr) {
      issues.push({ field: "buyer.pincode", message: buyerPinErr });
    }
  }

  if (doc.docType === "CRN") {
    if (!doc.originalInvoiceNumber.trim()) {
      issues.push({
        field: "originalInvoiceNumber",
        message: "Original Invoice Number is required for a Credit Note.",
      });
    }
    if (!doc.originalInvoiceDate.trim()) {
      issues.push({
        field: "originalInvoiceDate",
        message: "Original Invoice Date is required for a Credit Note.",
      });
    }
    if (!doc.creditNoteReason.trim()) {
      issues.push({
        field: "creditNoteReason",
        message: "Reason for Credit Note is required.",
      });
    }
  }

  if (!doc.items || doc.items.length === 0) {
    issues.push({ field: "items", message: "Add at least one line item." });
  } else {
    doc.items.forEach((item, idx) => {
      const row = idx + 1;
      if (!item.description.trim()) {
        issues.push({
          field: `items.${idx}.description`,
          message: `Item #${row}: Description is required.`,
        });
      }
      const hsnErr = validateHsnSac(item.hsnCode);
      if (hsnErr) {
        issues.push({
          field: `items.${idx}.hsnCode`,
          message: `Item #${row}: ${hsnErr}`,
        });
      }
      if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
        issues.push({
          field: `items.${idx}.quantity`,
          message: `Item #${row}: Quantity must be greater than 0.`,
        });
      }
      if (!Number.isFinite(item.rate) || item.rate < 0) {
        issues.push({
          field: `items.${idx}.rate`,
          message: `Item #${row}: Rate cannot be negative.`,
        });
      }
    });
  }

  return issues;
}

export function validateForEInvoiceJson(
  doc: GstDocumentPayload
): GstValidationIssue[] {
  const issues: GstValidationIssue[] = [];

  const docNumErr = validateDocNumber(doc.docNumber);
  if (docNumErr) {
    issues.push({ field: "docNumber", message: docNumErr });
  }

  if (!doc.docDate || !/^\d{4}-\d{2}-\d{2}$/.test(doc.docDate)) {
    issues.push({ field: "docDate", message: "Valid Document Date is required." });
  } else {
    const docMs = new Date(`${doc.docDate}T00:00:00Z`).getTime();
    const today = new Date();
    const todayUtcMs = Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth(),
      today.getUTCDate()
    );
    const diffDays = Math.floor((todayUtcMs - docMs) / (1000 * 60 * 60 * 24));
    if (diffDays > 30) {
      issues.push({
        field: "docDate",
        message: `Document date (${doc.docDate}) is ${diffDays} days old. NIC e-Invoice IRP blocks reporting documents older than 30 days.`,
      });
    }
  }

  const sellerGstinErr = validateGstin(
    doc.seller.gstin,
    doc.seller.stateCode,
    true
  );
  if (sellerGstinErr) {
    issues.push({
      field: "seller.gstin",
      message: `Seller GSTIN invalid: ${sellerGstinErr}`,
    });
  }

  if (!doc.seller.legalName.trim() || !doc.seller.address.trim()) {
    issues.push({
      field: "seller.address",
      message: "Seller Legal Name and Address are mandatory for e-Invoice JSON.",
    });
  }

  const sellerPinErr = validatePinForState(
    doc.seller.pincode,
    doc.seller.stateCode,
    "Seller PIN code"
  );
  if (sellerPinErr) {
    issues.push({ field: "seller.pincode", message: sellerPinErr });
  }

  // Buyer GSTIN is mandatory for B2B e-Invoice
  const buyerGstinErr = validateGstin(doc.buyer.gstin, undefined, true);
  if (buyerGstinErr) {
    issues.push({
      field: "buyer.gstin",
      message: `B2B e-Invoice requires a valid 15-character Buyer GSTIN: ${buyerGstinErr}`,
    });
  }

  if (!doc.buyer.name.trim() || !doc.buyer.billingAddress.trim()) {
    issues.push({
      field: "buyer.billingAddress",
      message: "Buyer Legal Name and Billing Address are mandatory for e-Invoice JSON.",
    });
  }

  const buyerPinErr = validatePinForState(
    doc.buyer.pincode,
    doc.buyer.placeOfSupplyCode,
    "Buyer PIN code"
  );
  if (buyerPinErr) {
    issues.push({ field: "buyer.pincode", message: buyerPinErr });
  }

  if (doc.docType === "CRN") {
    if (!doc.originalInvoiceNumber.trim() || !doc.originalInvoiceDate.trim()) {
      issues.push({
        field: "originalInvoiceNumber",
        message:
          "Credit Note e-Invoice requires Original Invoice Number and Date in RefDtls.",
      });
    }
  }

  if (!doc.items || doc.items.length === 0) {
    issues.push({ field: "items", message: "At least one line item is required." });
  } else {
    doc.items.forEach((item, idx) => {
      const row = idx + 1;
      if (!item.description.trim()) {
        issues.push({
          field: `items.${idx}.description`,
          message: `Item #${row}: Item Description is required.`,
        });
      }
      const hsnErr = validateHsnSac(item.hsnCode);
      if (hsnErr) {
        issues.push({
          field: `items.${idx}.hsnCode`,
          message: `Item #${row}: ${hsnErr}`,
        });
      }
      if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
        issues.push({
          field: `items.${idx}.quantity`,
          message: `Item #${row}: Quantity must be greater than 0.`,
        });
      }
    });
  }

  return issues;
}

function toIrpDate(isoDate?: string | null): string {
  const clean = String(isoDate || "").trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return clean;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function buildEInvoiceJsonV11(
  doc: GstDocumentPayload,
  totals: GstTotalsSummary
): Record<string, unknown> {
  const sellerGstin = doc.seller.gstin.trim().toUpperCase();
  const buyerGstin = doc.buyer.gstin.trim().toUpperCase();
  const buyerStateCode =
    buyerGstin.length >= 2 ? buyerGstin.slice(0, 2) : doc.buyer.placeOfSupplyCode;

  const sellerAddrLines = doc.seller.address
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const buyerAddrLines = doc.buyer.billingAddress
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const payload: Record<string, unknown> = {
    Version: "1.1",
    TranDtls: {
      TaxSch: "GST",
      SupTyp: "B2B",
      RegRev: doc.reverseCharge ? "Y" : "N",
      EcmGstin: null,
      IgstOnIntra: "N",
    },
    DocDtls: {
      Typ: doc.docType,
      No: doc.docNumber.trim(),
      Dt: toIrpDate(doc.docDate),
    },
    SellerDtls: {
      Gstin: sellerGstin,
      LglNm: doc.seller.legalName.trim(),
      TrdNm: (doc.seller.tradeName || doc.seller.legalName).trim(),
      Addr1: (sellerAddrLines[0] || doc.seller.address).slice(0, 100),
      Addr2: sellerAddrLines.slice(1).join(", ").slice(0, 100) || null,
      Loc: (doc.seller.city || getStateByCode(doc.seller.stateCode)?.name || "India").slice(0, 50),
      Pin: Number(doc.seller.pincode),
      Stcd: doc.seller.stateCode,
      Ph: doc.seller.phone.trim() || null,
      Em: doc.seller.email.trim() || null,
    },
    BuyerDtls: {
      Gstin: buyerGstin,
      LglNm: doc.buyer.name.trim(),
      TrdNm: doc.buyer.name.trim(),
      Pos: doc.buyer.placeOfSupplyCode,
      Addr1: (buyerAddrLines[0] || doc.buyer.billingAddress).slice(0, 100),
      Addr2: buyerAddrLines.slice(1).join(", ").slice(0, 100) || null,
      Loc: (doc.buyer.city || getStateByCode(doc.buyer.placeOfSupplyCode)?.name || "India").slice(0, 50),
      Pin: Number(doc.buyer.pincode),
      Stcd: buyerStateCode,
      Ph: doc.buyer.phone.trim() || null,
      Em: doc.buyer.email.trim() || null,
    },
    ItemList: totals.items.map((item, idx) => ({
      SlNo: String(idx + 1),
      PrdDesc: item.description.trim().slice(0, 300),
      IsServc: item.hsnCode.trim().startsWith("99") ? "Y" : "N",
      HsnCd: item.hsnCode.trim(),
      Qty: item.quantity,
      Unit: item.unit,
      UnitPrice: item.rate,
      TotAmt: item.grossAmount,
      Discount: item.discountAmount,
      AssAmt: item.taxableValue,
      GstRt: item.gstRate,
      IgstAmt: item.igstAmount,
      CgstAmt: item.cgstAmount,
      SgstAmt: item.sgstAmount,
      CesRt: 0,
      CesAmt: 0,
      TotItemVal: item.lineTotal,
    })),
    ValDtls: {
      AssVal: totals.totalTaxableValue,
      CgstVal: totals.totalCgst,
      SgstVal: totals.totalSgst,
      IgstVal: totals.totalIgst,
      CesVal: 0,
      Discount: totals.totalDiscount,
      OthChrg: 0,
      RndOffAmt: totals.roundOff,
      TotInvVal: totals.grandTotal,
    },
  };

  if (!doc.buyer.sameAsBilling && doc.buyer.shippingAddress.trim()) {
    const shipLines = doc.buyer.shippingAddress
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    payload.ShipDtls = {
      Gstin: buyerGstin,
      LglNm: doc.buyer.name.trim(),
      TrdNm: doc.buyer.name.trim(),
      Addr1: (shipLines[0] || doc.buyer.shippingAddress).slice(0, 100),
      Addr2: shipLines.slice(1).join(", ").slice(0, 100) || null,
      Loc: (doc.buyer.city || getStateByCode(doc.buyer.placeOfSupplyCode)?.name || "India").slice(0, 50),
      Pin: Number(doc.buyer.pincode),
      Stcd: doc.buyer.placeOfSupplyCode,
    };
  }

  if (doc.seller.bankName.trim() || doc.seller.accountNumber.trim()) {
    payload.PayDtls = {
      Nm: doc.seller.legalName.trim(),
      AccDet: doc.seller.accountNumber.trim() || null,
      Mode: "NEFT/RTGS/UPI",
      FinInsBr: doc.seller.ifsc.trim() || null,
      PayTerm: doc.terms.trim().slice(0, 100) || null,
    };
  }

  if (doc.docType === "CRN") {
    payload.RefDtls = {
      InvRm: doc.creditNoteReason || "Sales Return",
      PrecDocDtls: [
        {
          InvNo: doc.originalInvoiceNumber.trim(),
          InvDt: toIrpDate(doc.originalInvoiceDate),
        },
      ],
    };
  }

  return payload;
}

export function normalizeSellerProfile(raw: unknown): GstSellerProfile {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    legalName: String(obj.legalName || ""),
    tradeName: String(obj.tradeName || ""),
    gstin: String(obj.gstin || "").toUpperCase(),
    address: String(obj.address || ""),
    city: String(obj.city || ""),
    stateCode: String(obj.stateCode || "27"),
    pincode: String(obj.pincode || ""),
    phone: String(obj.phone || ""),
    email: String(obj.email || ""),
    logoUrl: obj.logoUrl ? String(obj.logoUrl) : undefined,
    bankName: String(obj.bankName || ""),
    accountNumber: String(obj.accountNumber || ""),
    ifsc: String(obj.ifsc || "").toUpperCase(),
    branch: String(obj.branch || ""),
    upiId: String(obj.upiId || ""),
    signatoryName: String(obj.signatoryName || ""),
    signatoryDesignation: String(obj.signatoryDesignation || ""),
    signatureImageUrl: obj.signatureImageUrl
      ? String(obj.signatureImageUrl)
      : undefined,
  };
}

export function normalizeBuyerDetails(raw: unknown): GstBuyerDetails {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const billingAddress = String(obj.billingAddress || "");
  const sameAsBilling = obj.sameAsBilling !== false;
  return {
    clientId: obj.clientId ? String(obj.clientId) : undefined,
    name: String(obj.name || ""),
    gstin: String(obj.gstin || "").toUpperCase(),
    billingAddress,
    shippingAddress: sameAsBilling
      ? billingAddress
      : String(obj.shippingAddress || ""),
    sameAsBilling,
    city: String(obj.city || ""),
    placeOfSupplyCode: String(obj.placeOfSupplyCode || "27"),
    pincode: String(obj.pincode || ""),
    phone: String(obj.phone || ""),
    email: String(obj.email || ""),
  };
}

export function normalizeLineItems(raw: unknown): GstLineItemInput[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((row, idx) => {
    const obj = row && typeof row === "object" ? (row as Record<string, unknown>) : {};
    const discMode =
      String(obj.discountMode || "AMOUNT").toUpperCase() === "PERCENT"
        ? "PERCENT"
        : "AMOUNT";
    return {
      id: String(obj.id || `gst-item-${idx + 1}`),
      description: String(obj.description || ""),
      hsnCode: String(obj.hsnCode || ""),
      quantity: Math.max(0, Number(obj.quantity ?? 1) || 0),
      unit: String(obj.unit || "NOS").toUpperCase(),
      rate: Math.max(0, Number(obj.rate ?? 0) || 0),
      discountMode: discMode,
      discountValue: Math.max(0, Number(obj.discountValue ?? 0) || 0),
      gstRate: Math.max(0, Number(obj.gstRate ?? 18) || 0),
    };
  });
}
