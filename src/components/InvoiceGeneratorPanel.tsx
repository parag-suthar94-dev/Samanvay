"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileCode2,
  FileText,
  Mail,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { useWorkspaceSession, type OrganizationInfo } from "@/components/AppShell";
import { canWriteOnRoute } from "@/lib/rbac";
import InfoTooltip from "@/components/InfoTooltip";
import ScrollableTableWrapper from "@/components/ScrollableTableWrapper";
import InvoiceStyleCustomizer from "@/components/InvoiceStyleCustomizer";
import InvoiceSignStampControls from "@/components/InvoiceSignStampControls";
import InvoiceSheetPreview, {
  downloadWorkspaceInvoiceAsPdf,
} from "@/components/InvoiceSheetPreview";
import InvoiceSendMailModal from "@/components/InvoiceSendMailModal";
import type { InvoiceClientItem } from "@/components/InvoiceClientsPanel";
import type { InvoiceTemplateItem } from "@/components/InvoiceTemplatesPanel";
import {
  buildWorkspaceInvoiceIrpJson,
  calculateInvoiceTotals,
  DEFAULT_INVOICE_GST_META,
  DEFAULT_INVOICE_STYLE,
  formatInvoiceMoney,
  invoiceAmountInWords,
  parseBankDetails,
  parseGstMeta,
  parseLineItems,
  parseStyleConfig,
  resolveDefaultInvoiceTemplate,
  suggestNextSequentialDocNumber,
  validateWorkspaceInvoiceGst,
  type InvoiceBankDetails,
  type InvoiceGstMeta,
  type InvoiceLineItem,
  type InvoiceRecordData,
  type InvoiceStyleConfig,
} from "@/lib/invoice-studio";
import {
  CREDIT_NOTE_REASONS,
  extractGstinFromTaxId,
  extractPinFromAddress,
  getStateByCode,
  GST_RATES,
  GST_UNITS,
  INDIAN_GST_STATES,
  round2,
  validateDocNumber,
  validateGstin,
  validateHsnSac,
  validatePinForState,
} from "@/lib/gst-invoice-engine";

const HISTORY_STORAGE_KEY = "samanvay_invoice_generator_history_v1";
const SELLER_PROFILE_STORAGE_KEY = "samanvay_gst_seller_profile_v1";

const STATUS_OPTIONS = [
  "DRAFT",
  "SENT",
  "ISSUED",
  "IRN_GENERATED",
  "PARTIAL",
  "PAID",
  "OVERDUE",
  "CANCELLED",
  "CANCELLED_24H",
] as const;

const STATUS_BADGES: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200",
  SENT: "bg-blue-50 text-blue-700 border-blue-200",
  ISSUED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  IRN_GENERATED: "bg-teal-50 text-teal-700 border-teal-200",
  PARTIAL: "bg-amber-50 text-amber-700 border-amber-200",
  PAID: "bg-emerald-50 text-emerald-700 border-emerald-200",
  OVERDUE: "bg-rose-50 text-rose-700 border-rose-200",
  CANCELLED: "bg-slate-100 text-slate-500 border-slate-200",
  CANCELLED_24H: "bg-rose-50 text-rose-600 border-rose-200",
};

interface SavedSellerDefaults {
  billerName: string;
  billerCompany: string;
  sellerTradeName: string;
  billerGstin: string;
  billerCin: string;
  billerPan: string;
  billerEmail: string;
  billerPhone: string;
  billerAddress: string;
  sellerStateCode: string;
  sellerPinCode: string;
  bankDetails: InvoiceBankDetails;
  signatoryName: string;
  signatoryDesignation: string;
  signatureUrl?: string;
  stampUrl?: string;
}

interface OrgProfileLike {
  companyGstin?: string | null;
  companyTan?: string | null;
  companyCin?: string | null;
  cinNumber?: string | null;
  companyTaxId?: string | null;
  companyEmail?: string | null;
  companyPhone?: string | null;
  companyContacts?: Array<{
    id?: string;
    role?: string;
    name?: string;
    phone?: string;
    email?: string;
  }>;
}

const CLEAN_GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i;
const CLEAN_PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/i;

function isCleanGstin(value?: string | null): boolean {
  return CLEAN_GSTIN_REGEX.test(String(value || "").trim());
}

function isCleanPan(value?: string | null): boolean {
  return CLEAN_PAN_REGEX.test(String(value || "").trim());
}

function resolveCleanGstin(
  primary?: string | null,
  fallbackOrgGstin?: string | null,
  fallbackTaxId?: string | null
): string {
  const cleanPrimary = String(primary || "").trim().toUpperCase();
  if (isCleanGstin(cleanPrimary)) return cleanPrimary;

  const cleanFallbackOrg = String(fallbackOrgGstin || "").trim().toUpperCase();
  if (isCleanGstin(cleanFallbackOrg)) return cleanFallbackOrg;

  const extractedPrimary = extractGstinFromTaxId(cleanPrimary);
  if (isCleanGstin(extractedPrimary)) return extractedPrimary;

  const extractedFallbackOrg = extractGstinFromTaxId(cleanFallbackOrg);
  if (isCleanGstin(extractedFallbackOrg)) return extractedFallbackOrg;

  const extractedTaxId = extractGstinFromTaxId(fallbackTaxId);
  if (isCleanGstin(extractedTaxId)) return extractedTaxId;

  return "";
}

function extractPanFromGstinOrTaxId(
  gstin?: string | null,
  taxId?: string | null
): string {
  const cleanGstin = String(gstin || "").trim().toUpperCase();
  if (isCleanGstin(cleanGstin)) {
    return cleanGstin.slice(2, 12);
  }
  const raw = String(taxId || "").trim().toUpperCase();
  const match = raw.match(/[A-Z]{5}[0-9]{4}[A-Z]/);
  return match ? match[0] : "";
}

function resolveCleanPan(
  primaryPan?: string | null,
  cleanGstin?: string | null,
  fallbackTaxId?: string | null
): string {
  const trimmed = String(primaryPan || "").trim().toUpperCase();
  if (isCleanPan(trimmed)) return trimmed;
  return extractPanFromGstinOrTaxId(cleanGstin, fallbackTaxId);
}

function resolveOrgTaxAndContacts(org?: OrgProfileLike | null) {
  if (!org) {
    return {
      gstin: "",
      pan: "",
      cin: "",
      stateCode: "",
      email: "",
      phone: "",
    };
  }
  const gstin = resolveCleanGstin(
    org.companyGstin,
    undefined,
    org.companyTaxId
  );
  const pan = resolveCleanPan(undefined, gstin, org.companyTaxId);
  const cin = org.companyCin?.trim() || org.cinNumber?.trim() || "";
  const stateCode = extractStateCodeFromGstin(gstin);
  const firstContactEmail =
    (org.companyContacts || []).find((c) => c.email?.trim())?.email?.trim() ||
    "";
  const firstContactPhone =
    (org.companyContacts || []).find((c) => c.phone?.trim())?.phone?.trim() ||
    "";
  const email = org.companyEmail?.trim() || firstContactEmail;
  const phone = org.companyPhone?.trim() || firstContactPhone;
  return { gstin, pan, cin, stateCode, email, phone };
}

function emptyLineItem(idx = 1): InvoiceLineItem {
  return {
    id: `item-${Date.now()}-${idx}`,
    description: "",
    hsnSac: "",
    quantity: 1,
    unit: "NOS",
    rate: 0,
    discountPercent: 0,
    discountMode: "PERCENT",
    discountAmountInput: 0,
    taxPercent: 18,
  };
}

function extractStateCodeFromGstin(gstin?: string | null): string {
  const clean = String(gstin || "").trim().toUpperCase();
  if (clean.length >= 2) {
    const code = clean.slice(0, 2);
    if (getStateByCode(code)) return code;
  }
  return "";
}

function resolveStateCodeFromPlace(
  place?: string | null,
  gstin?: string | null
): string {
  const raw = String(place || "").trim();
  if (raw) {
    const prefix = raw.match(/^(\d{2})(?:\b|[-–\s])/);
    if (prefix && getStateByCode(prefix[1])) return prefix[1];
    const lower = raw.toLowerCase();
    const match = INDIAN_GST_STATES.find(
      (s) =>
        s.name.toLowerCase() === lower || lower.includes(s.name.toLowerCase())
    );
    if (match) return match.code;
  }
  return extractStateCodeFromGstin(gstin);
}

function formatPlaceOfSupplyLabel(code?: string | null, fallback?: string | null): string {
  const st = getStateByCode(code);
  if (st) return `${st.code}-${st.name}`;
  return String(fallback || "").trim();
}

function resolveAutoTaxMode(
  currentMode: string,
  sellerStateCode: string,
  buyerStateCode: string
): string {
  const upper = String(currentMode || "CGST_SGST").toUpperCase();
  if (upper === "FLAT" || upper === "NONE") return upper;
  if (sellerStateCode && buyerStateCode) {
    return sellerStateCode === buyerStateCode ? "CGST_SGST" : "IGST";
  }
  return upper;
}

function printSheetElement(
  sheetEl: HTMLElement | null,
  documentTitle?: string
): void {
  if (typeof window === "undefined") return;
  if (!sheetEl) {
    window.print();
    return;
  }

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  Object.assign(iframe.style, {
    position: "fixed",
    right: "0",
    bottom: "0",
    width: "0",
    height: "0",
    border: "0",
    visibility: "hidden",
  });
  document.body.appendChild(iframe);

  const frameDoc = iframe.contentDocument;
  const frameWin = iframe.contentWindow;
  if (!frameDoc || !frameWin) {
    document.body.removeChild(iframe);
    window.print();
    return;
  }

  const headStyles = Array.from(
    document.querySelectorAll('link[rel="stylesheet"], style')
  )
    .map((n) => n.outerHTML)
    .join("\n");

  const safeTitle = String(documentTitle || "Document")
    .replace(/[<>&"]/g, "")
    .slice(0, 120);

  frameDoc.open();
  frameDoc.write(`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<base href="${window.location.origin}/" />
<title>${safeTitle}</title>
${headStyles}
<style>
  @page { size: A4 portrait; margin: 0; }
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    background: #ffffff !important;
    width: 210mm;
  }
  * {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .a4-print-root > * {
    width: 210mm !important;
    max-width: 210mm !important;
    min-height: 297mm !important;
    margin: 0 !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    box-sizing: border-box !important;
  }
</style>
</head>
<body>
  <div class="a4-print-root">${sheetEl.outerHTML}</div>
</body>
</html>`);
  frameDoc.close();

  let printed = false;
  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    try {
      frameWin.focus();
      frameWin.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    }
  };

  iframe.onload = () => window.setTimeout(triggerPrint, 200);
  window.setTimeout(triggerPrint, 900);
}

function downloadJsonFile(payload: Record<string, unknown>, fileName: string) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export default function InvoiceGeneratorPanel() {
  const {
    isFullAccess,
    moduleAccess,
    organizations: sessionOrgs,
    activeOrganizationId,
    formatDate,
  } = useWorkspaceSession();
  const genAccess =
    moduleAccess["invoices:generator"] || moduleAccess.invoices || "NONE";
  const canWrite = isFullAccess || canWriteOnRoute(genAccess);

  const [invoices, setInvoices] = useState<InvoiceRecordData[]>([]);
  const [clients, setClients] = useState<InvoiceClientItem[]>([]);
  const [templates, setTemplates] = useState<InvoiceTemplateItem[]>([]);
  const [organizations, setOrganizations] = useState<OrganizationInfo[]>(
    sessionOrgs || []
  );
  const effectiveOrgs = useMemo(
    () => (organizations.length > 0 ? organizations : sessionOrgs),
    [organizations, sessionOrgs]
  );
  const [selectedBillerOrgId, setSelectedBillerOrgId] = useState<string>("");
  const [manualTemplateOverride, setManualTemplateOverride] =
    useState<boolean>(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [docTypeFilter, setDocTypeFilter] = useState<"ALL" | "INV" | "CRN">(
    "ALL"
  );
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [hasSavedSellerDefaults, setHasSavedSellerDefaults] = useState(false);

  // Builder Modal
  const [showBuilder, setShowBuilder] = useState(false);
  const [mobilePane, setMobilePane] = useState<"EDIT" | "PREVIEW">("EDIT");
  const [editing, setEditing] = useState<InvoiceRecordData | null>(null);
  const [builderTab, setBuilderTab] = useState<
    "PARTIES" | "ITEMS" | "BANK_NOTES" | "STYLE"
  >("PARTIES");
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    invoiceNumber: "",
    invoicePrefix: "",
    status: "SENT",
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
    currency: "INR",
    clientId: "",
    templateId: "",
    billerName: "",
    billerCompany: "",
    billerEmail: "",
    billerPhone: "",
    billerAddress: "",
    billerGstin: "",
    billerCin: "",
    billerPan: "",
    billerLogo: "",
    recipientName: "",
    recipientCompany: "",
    recipientEmail: "",
    recipientPhone: "",
    recipientAddress: "",
    recipientGstin: "",
    recipientCin: "",
    recipientLogo: "",
    placeOfSupply: "",
    poNumber: "",
    subject: "",
    taxMode: "CGST_SGST",
    shippingAmount: "0",
    tdsPercent: "0",
    amountPaid: "0",
    signatoryName: "Authorized Signatory",
    signatoryDesignation: "Finance & Accounts",
    signatureUrl: "",
    stampUrl: "",
    terms: "",
    notes: "",
  });

  const [gstMeta, setGstMeta] = useState<InvoiceGstMeta>({
    ...DEFAULT_INVOICE_GST_META,
    showQrCode: true,
  });

  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([
    emptyLineItem(1),
  ]);
  const [bankDetails, setBankDetails] = useState<InvoiceBankDetails>({
    bankName: "",
    accountName: "",
    accountNo: "",
    ifsc: "",
    branch: "",
    upiId: "",
  });
  const [styleConfig, setStyleConfig] = useState<InvoiceStyleConfig>({
    ...DEFAULT_INVOICE_STYLE,
  });

  // Preview, Mail & Validation Modals
  const [previewInv, setPreviewInv] = useState<InvoiceRecordData | null>(null);
  const previewSheetRef = useRef<HTMLDivElement>(null);
  const builderSheetRef = useRef<HTMLDivElement>(null);
  const [mailTarget, setMailTarget] = useState<{
    invoice: InvoiceRecordData;
    mode: "SEND" | "REMINDER";
  } | null>(null);
  const [irpBlockedModal, setIrpBlockedModal] = useState<{
    docNumber: string;
    errors: string[];
    invoice?: InvoiceRecordData;
  } | null>(null);

  const hasLoadedOnceRef = useRef(false);

  const mirrorHistoryToLocalStorage = useCallback((rows: InvoiceRecordData[]) => {
    try {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(rows));
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SELLER_PROFILE_STORAGE_KEY);
      setHasSavedSellerDefaults(Boolean(saved));
    } catch {
      setHasSavedSellerDefaults(false);
    }
  }, []);

  const loadAll = useCallback(async () => {
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }
    try {
      const [invRes, cliRes, tplRes] = await Promise.all([
        fetch("/api/invoices?kind=GENERATED"),
        fetch("/api/invoices/clients"),
        fetch("/api/invoices/templates"),
      ]);
      if (invRes.ok) {
        const d = await invRes.json();
        const loadedInvoices: InvoiceRecordData[] = d.invoices || [];
        setInvoices(loadedInvoices);
        mirrorHistoryToLocalStorage(loadedInvoices);
        if (Array.isArray(d.organizations) && d.organizations.length > 0) {
          setOrganizations(d.organizations);
        }
      } else {
        try {
          const cached = window.localStorage.getItem(HISTORY_STORAGE_KEY);
          if (cached) setInvoices(JSON.parse(cached));
        } catch {
          // Ignore cache parse error
        }
      }
      if (cliRes.ok) {
        const d = await cliRes.json();
        setClients(d.clients || []);
      }
      if (tplRes.ok) {
        const d = await tplRes.json();
        setTemplates(d.templates || []);
      }
    } catch {
      try {
        const cached = window.localStorage.getItem(HISTORY_STORAGE_KEY);
        if (cached) setInvoices(JSON.parse(cached));
      } catch {
        // Ignore cache parse error
      }
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
    }
  }, [mirrorHistoryToLocalStorage]);

  useEffect(() => {
    loadAll();
    const onRefresh = () => {
      loadAll();
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [loadAll]);

  const totals = useMemo(
    () =>
      calculateInvoiceTotals({
        items: lineItems,
        taxMode: form.taxMode,
        shippingAmount: Number(form.shippingAmount || 0),
        tdsPercent: Number(form.tdsPercent || 0),
        amountPaid: Number(form.amountPaid || 0),
        enableRoundOff: Boolean(gstMeta.enableRoundOff),
      }),
    [
      lineItems,
      form.taxMode,
      form.shippingAmount,
      form.tdsPercent,
      form.amountPaid,
      gstMeta.enableRoundOff,
    ]
  );

  const invRecordsOnly = useMemo(
    () =>
      invoices.filter(
        (inv) =>
          parseGstMeta(inv.gstMetaJson, inv.docType, inv.taxMode).docType ===
          "INV"
      ),
    [invoices]
  );

  useEffect(() => {
    const clean = form.billerGstin.trim().toUpperCase();
    if (!isCleanGstin(clean)) return;
    const derivedState = clean.slice(0, 2);
    const derivedPan = clean.slice(2, 12);

    if (
      getStateByCode(derivedState) &&
      !getStateByCode(gstMeta.sellerStateCode)
    ) {
      setGstMeta((prev) =>
        getStateByCode(prev.sellerStateCode)
          ? prev
          : { ...prev, sellerStateCode: derivedState }
      );
    }
    if (!isCleanPan(form.billerPan)) {
      setForm((prev) =>
        isCleanPan(prev.billerPan) ? prev : { ...prev, billerPan: derivedPan }
      );
    }
  }, [form.billerGstin, form.billerPan, gstMeta.sellerStateCode]);

  function applyOrganizationToBiller(org: OrganizationInfo) {
    setSelectedBillerOrgId(org.id || "");
    const resolved = resolveOrgTaxAndContacts(org as OrgProfileLike);
    const sellerPin = extractPinFromAddress(org.companyAddress);

    setForm((prev) => {
      const nextGstin = resolveCleanGstin(
        resolved.gstin,
        prev.billerGstin,
        (org as OrgProfileLike).companyTaxId
      );
      const nextStateCode =
        extractStateCodeFromGstin(nextGstin) ||
        (getStateByCode(gstMeta.sellerStateCode)
          ? gstMeta.sellerStateCode || ""
          : "");
      const nextPan =
        resolved.pan ||
        resolveCleanPan(
          prev.billerPan,
          nextGstin,
          (org as OrgProfileLike).companyTaxId
        );
      return {
        ...prev,
        billerName: org.companyName || prev.billerName,
        billerCompany: org.companyName || prev.billerCompany,
        billerEmail: resolved.email,
        billerPhone: resolved.phone,
        billerAddress: org.companyAddress || "",
        billerLogo: org.companyLogo || "",
        billerGstin: nextGstin,
        billerPan: nextPan,
        billerCin: resolved.cin,
        taxMode: resolveAutoTaxMode(
          prev.taxMode,
          nextStateCode,
          gstMeta.buyerStateCode || ""
        ),
      };
    });
    setGstMeta((prev) => ({
      ...prev,
      sellerTradeName: prev.sellerTradeName || org.companyName || "",
      sellerStateCode:
        resolved.stateCode ||
        (getStateByCode(prev.sellerStateCode) ? prev.sellerStateCode || "" : ""),
      sellerPinCode: sellerPin || prev.sellerPinCode || "",
    }));
    setBankDetails((prev) => ({
      ...prev,
      accountName: org.companyName || prev.accountName,
    }));
  }

  function applyTemplateToForm(
    tpl: InvoiceTemplateItem,
    preserveDocType?: "INV" | "CRN"
  ) {
    const activeDocType = preserveDocType || gstMeta.docType;
    const matchedOrg =
      (tpl.organizationId
        ? effectiveOrgs.find((o) => o.id === tpl.organizationId)
        : undefined) ||
      effectiveOrgs.find(
        (o) => o.id === (selectedBillerOrgId || activeOrganizationId)
      );
    const orgResolved = resolveOrgTaxAndContacts(
      matchedOrg as OrgProfileLike | undefined
    );
    const resolvedGstin = resolveCleanGstin(
      tpl.gstin,
      orgResolved.gstin,
      matchedOrg?.companyTaxId
    );
    const resolvedPan = resolveCleanPan(
      tpl.pan,
      resolvedGstin,
      matchedOrg?.companyTaxId
    );
    const resolvedCin = tpl.cin?.trim() || orgResolved.cin;
    const resolvedEmail = tpl.companyEmail?.trim() || orgResolved.email;
    const resolvedPhone = tpl.companyPhone?.trim() || orgResolved.phone;
    const sellerCode = extractStateCodeFromGstin(resolvedGstin);
    const sellerPin = extractPinFromAddress(tpl.companyAddress);
    const parsedStyle = parseStyleConfig(tpl.styleConfigJson);
    if (
      activeDocType === "CRN" &&
      (!parsedStyle.documentHeading ||
        parsedStyle.documentHeading.trim().toUpperCase() === "TAX INVOICE")
    ) {
      parsedStyle.documentHeading = "CREDIT NOTE";
    } else if (
      activeDocType === "INV" &&
      parsedStyle.documentHeading?.trim().toUpperCase() === "CREDIT NOTE"
    ) {
      parsedStyle.documentHeading = "TAX INVOICE";
    }

    setForm((prev) => ({
      ...prev,
      templateId: tpl.id,
      invoicePrefix: tpl.invoicePrefix || "",
      currency: tpl.defaultCurrency || prev.currency || "INR",
      billerName: tpl.companyName,
      billerCompany: tpl.companyName,
      billerEmail: resolvedEmail,
      billerPhone: resolvedPhone,
      billerAddress: tpl.companyAddress || "",
      billerGstin: resolvedGstin,
      billerCin: resolvedCin,
      billerPan: resolvedPan,
      billerLogo: tpl.companyLogo || "",
      signatoryName: tpl.signatoryName || "Authorized Signatory",
      signatoryDesignation: tpl.signatoryDesignation || "",
      signatureUrl: tpl.signatureUrl || "",
      stampUrl: tpl.stampUrl || "",
      terms: tpl.defaultTerms || prev.terms,
      notes: tpl.defaultNotes || prev.notes,
      taxMode:
        gstMeta.gstEnabled === false
          ? "NONE"
          : resolveAutoTaxMode(
              prev.taxMode,
              sellerCode || gstMeta.sellerStateCode || "",
              gstMeta.buyerStateCode || ""
            ),
    }));
    if (
      gstMeta.gstEnabled === false &&
      activeDocType === "INV" &&
      parsedStyle.documentHeading?.trim().toUpperCase() === "TAX INVOICE"
    ) {
      parsedStyle.documentHeading = "INVOICE";
    }
    setGstMeta((prev) => ({
      ...prev,
      showQrCode: parsedStyle.showQrCode !== false,
      sellerTradeName: tpl.companyName || prev.sellerTradeName || "",
      sellerStateCode: sellerCode || prev.sellerStateCode || "",
      sellerPinCode: sellerPin || prev.sellerPinCode || "",
    }));
    setBankDetails({
      bankName: tpl.bankName || "",
      accountName: tpl.companyName || "",
      accountNo: tpl.bankAccountNo || "",
      ifsc: tpl.bankIfsc || "",
      branch: tpl.bankBranch || "",
      upiId: tpl.upiId || "",
    });
    setStyleConfig({
      ...parsedStyle,
      showQrCode: parsedStyle.showQrCode !== false,
    });
  }

  function applyClientToForm(c: InvoiceClientItem) {
    const addr = [c.billingAddress, c.city, c.state, c.pincode, c.country]
      .filter(Boolean)
      .join(", ");
    const buyerCode = resolveStateCodeFromPlace(c.state, c.gstin);
    const buyerPin =
      String(c.pincode || "").trim() || extractPinFromAddress(addr);
    const shippingAddr = String(c.shippingAddress || "").trim();
    const hasDistinctShipping = Boolean(
      shippingAddr &&
        c.billingAddress &&
        shippingAddr.toLowerCase() !== c.billingAddress.trim().toLowerCase()
    );

    setForm((prev) => ({
      ...prev,
      clientId: c.id,
      currency: c.currency || prev.currency,
      recipientName: c.clientName,
      recipientCompany: c.companyName,
      recipientEmail: c.email || "",
      recipientPhone: c.phone || "",
      recipientAddress: addr,
      recipientGstin: c.gstin || "",
      recipientCin: c.cin || "",
      recipientLogo: c.logoUrl || "",
      placeOfSupply: formatPlaceOfSupplyLabel(buyerCode, c.state || prev.placeOfSupply),
      taxMode: resolveAutoTaxMode(
        prev.taxMode,
        gstMeta.sellerStateCode || extractStateCodeFromGstin(prev.billerGstin),
        buyerCode
      ),
    }));

    setGstMeta((prev) => ({
      ...prev,
      buyerStateCode: buyerCode || prev.buyerStateCode || "",
      buyerPinCode: buyerPin || prev.buyerPinCode || "",
      buyerSameAsBilling: !hasDistinctShipping,
      buyerShippingAddress: hasDistinctShipping
        ? shippingAddr
        : prev.buyerShippingAddress || "",
    }));
  }

  function handleSaveSellerDefaults() {
    const payload: SavedSellerDefaults = {
      billerName: form.billerName,
      billerCompany: form.billerCompany,
      sellerTradeName: gstMeta.sellerTradeName || form.billerCompany,
      billerGstin: form.billerGstin,
      billerCin: form.billerCin,
      billerPan: form.billerPan,
      billerEmail: form.billerEmail,
      billerPhone: form.billerPhone,
      billerAddress: form.billerAddress,
      sellerStateCode:
        gstMeta.sellerStateCode || extractStateCodeFromGstin(form.billerGstin),
      sellerPinCode:
        gstMeta.sellerPinCode || extractPinFromAddress(form.billerAddress),
      bankDetails,
      signatoryName: form.signatoryName,
      signatoryDesignation: form.signatoryDesignation,
      signatureUrl: form.signatureUrl || "",
      stampUrl: form.stampUrl || "",
    };
    try {
      window.localStorage.setItem(
        SELLER_PROFILE_STORAGE_KEY,
        JSON.stringify(payload)
      );
      setHasSavedSellerDefaults(true);
      setNotice("Saved Seller GST profile & bank defaults to local storage.");
    } catch {
      setErrorMsg("Unable to save seller defaults to browser storage.");
    }
  }

  function handleApplySellerDefaults() {
    try {
      const raw = window.localStorage.getItem(SELLER_PROFILE_STORAGE_KEY);
      if (!raw) {
        setErrorMsg("No saved Seller Defaults found yet.");
        return;
      }
      const saved = JSON.parse(raw) as SavedSellerDefaults;
      const activeOrg = effectiveOrgs.find(
        (o) => o.id === (selectedBillerOrgId || activeOrganizationId)
      );
      const cleanedGstin = resolveCleanGstin(
        saved.billerGstin,
        activeOrg?.companyGstin,
        activeOrg?.companyTaxId
      );
      const cleanedPan = resolveCleanPan(
        saved.billerPan,
        cleanedGstin,
        activeOrg?.companyTaxId
      );
      const sellerCode =
        (getStateByCode(saved.sellerStateCode)
          ? saved.sellerStateCode || ""
          : "") || extractStateCodeFromGstin(cleanedGstin);
      setForm((prev) => ({
        ...prev,
        billerName: saved.billerName || prev.billerName,
        billerCompany: saved.billerCompany || prev.billerCompany,
        billerGstin: cleanedGstin || prev.billerGstin,
        billerCin: saved.billerCin || prev.billerCin,
        billerPan: cleanedPan || prev.billerPan,
        billerEmail: saved.billerEmail || prev.billerEmail,
        billerPhone: saved.billerPhone || prev.billerPhone,
        billerAddress: saved.billerAddress || prev.billerAddress,
        signatoryName: saved.signatoryName || prev.signatoryName,
        signatoryDesignation:
          saved.signatoryDesignation || prev.signatoryDesignation,
        signatureUrl: saved.signatureUrl ?? prev.signatureUrl,
        stampUrl: saved.stampUrl ?? prev.stampUrl,
        taxMode: resolveAutoTaxMode(
          prev.taxMode,
          sellerCode,
          gstMeta.buyerStateCode || ""
        ),
      }));
      setGstMeta((prev) => ({
        ...prev,
        sellerTradeName:
          saved.sellerTradeName ||
          saved.billerCompany ||
          prev.sellerTradeName ||
          "",
        sellerStateCode: sellerCode || prev.sellerStateCode || "",
        sellerPinCode: saved.sellerPinCode || prev.sellerPinCode || "",
      }));
      if (saved.bankDetails) {
        setBankDetails((prev) => ({
          ...prev,
          ...saved.bankDetails,
        }));
      }
      setNotice("Applied saved Seller GST defaults.");
    } catch {
      setErrorMsg("Failed to read saved Seller Defaults.");
    }
  }

  function handleToggleGstMode(enabled: boolean) {
    setGstMeta((prev) => ({
      ...prev,
      gstEnabled: enabled,
    }));

    if (!enabled) {
      setForm((prev) => ({
        ...prev,
        taxMode: "NONE",
      }));
      setStyleConfig((prev) => {
        if (
          gstMeta.docType === "INV" &&
          (prev.documentHeading || "").trim().toUpperCase() === "TAX INVOICE"
        ) {
          return { ...prev, documentHeading: "INVOICE" };
        }
        return prev;
      });
    } else {
      const sellerCode =
        gstMeta.sellerStateCode || extractStateCodeFromGstin(form.billerGstin);
      const buyerCode =
        gstMeta.buyerStateCode ||
        resolveStateCodeFromPlace(form.placeOfSupply, form.recipientGstin);
      const nextTaxMode =
        sellerCode && buyerCode && sellerCode !== buyerCode
          ? "IGST"
          : "CGST_SGST";
      setForm((prev) => ({
        ...prev,
        taxMode: nextTaxMode,
      }));
      setStyleConfig((prev) => {
        if (
          gstMeta.docType === "INV" &&
          (prev.documentHeading || "").trim().toUpperCase() === "INVOICE"
        ) {
          return { ...prev, documentHeading: "TAX INVOICE" };
        }
        return prev;
      });
    }
  }

  function handleSwitchDocType(nextDocType: "INV" | "CRN") {
    setGstMeta((prev) => ({
      ...prev,
      docType: nextDocType,
      creditNoteReason:
        nextDocType === "CRN"
          ? prev.creditNoteReason || "Sales Return"
          : prev.creditNoteReason,
    }));

    setStyleConfig((prev) => {
      const headingUpper = (prev.documentHeading || "").trim().toUpperCase();
      if (
        nextDocType === "CRN" &&
        (!headingUpper || headingUpper === "TAX INVOICE" || headingUpper === "INVOICE")
      ) {
        return { ...prev, documentHeading: "CREDIT NOTE" };
      }
      if (nextDocType === "INV" && headingUpper === "CREDIT NOTE") {
        return {
          ...prev,
          documentHeading:
            gstMeta.gstEnabled === false ? "INVOICE" : "TAX INVOICE",
        };
      }
      return prev;
    });

    if (!editing) {
      const currentNum = form.invoiceNumber.trim().toUpperCase();
      const looksAuto =
        !currentNum ||
        /^INV-\d{4}-\d+$/.test(currentNum) ||
        /^CRN-\d{4}-\d+$/.test(currentNum);
      if (looksAuto) {
        const nextNum = suggestNextSequentialDocNumber(invoices, nextDocType);
        setForm((prev) => ({ ...prev, invoiceNumber: nextNum }));
      }
    }
  }

  function applyOriginalInvoiceForCreditNote(orig: InvoiceRecordData) {
    const origMeta = parseGstMeta(orig.gstMetaJson, orig.docType, orig.taxMode);
    const parsedOrigItems = parseLineItems(orig.lineItemsJson);
    const buyerCode =
      origMeta.buyerStateCode ||
      resolveStateCodeFromPlace(orig.placeOfSupply, orig.recipientGstin);
    const buyerPin =
      origMeta.buyerPinCode || extractPinFromAddress(orig.recipientAddress);
    const sellerCode =
      origMeta.sellerStateCode ||
      extractStateCodeFromGstin(form.billerGstin || orig.billerGstin);

    setForm((prev) => ({
      ...prev,
      clientId: orig.clientId || prev.clientId,
      currency: orig.currency || prev.currency,
      recipientName: orig.recipientName,
      recipientCompany: orig.recipientCompany || "",
      recipientEmail: orig.recipientEmail || "",
      recipientPhone: orig.recipientPhone || "",
      recipientAddress: orig.recipientAddress || "",
      recipientGstin: orig.recipientGstin || "",
      recipientCin: orig.recipientCin || "",
      recipientLogo: orig.recipientLogo || "",
      placeOfSupply: formatPlaceOfSupplyLabel(buyerCode, orig.placeOfSupply),
      poNumber: orig.poNumber || prev.poNumber,
      subject:
        prev.subject || `Credit Note against Invoice #${orig.invoiceNumber}`,
      taxMode:
        origMeta.gstEnabled === false
          ? "NONE"
          : orig.taxMode || resolveAutoTaxMode(prev.taxMode, sellerCode, buyerCode),
    }));

    const nextShowQr = origMeta.showQrCode !== false;
    setGstMeta((prev) => ({
      ...prev,
      gstEnabled: origMeta.gstEnabled,
      docType: "CRN",
      originalInvoiceId: orig.id || undefined,
      originalInvoiceNumber: orig.invoiceNumber,
      originalInvoiceDate: orig.issueDate,
      creditNoteReason: prev.creditNoteReason || "Sales Return",
      reverseCharge: origMeta.reverseCharge,
      showQrCode: nextShowQr,
      buyerSameAsBilling: origMeta.buyerSameAsBilling !== false,
      buyerShippingAddress: origMeta.buyerShippingAddress || "",
      buyerStateCode: buyerCode || prev.buyerStateCode || "",
      buyerPinCode: buyerPin || prev.buyerPinCode || "",
      enableRoundOff: Boolean(origMeta.enableRoundOff),
    }));
    setStyleConfig((prev) => ({
      ...prev,
      showQrCode: nextShowQr,
    }));

    if (parsedOrigItems.length > 0) {
      setLineItems(
        parsedOrigItems.map((it, idx) => ({
          ...it,
          id: `crn-item-${Date.now()}-${idx + 1}`,
        }))
      );
    }
  }

  function openNewBuilder(initialDocType: "INV" | "CRN" = "INV") {
    setEditing(null);
    setManualTemplateOverride(false);
    setSelectedBillerOrgId(activeOrganizationId || "");
    setBuilderTab("PARTIES");
    setMobilePane("EDIT");
    setErrorMsg("");

    const activeOrg = effectiveOrgs.find((o) => o.id === activeOrganizationId);
    const defTpl = resolveDefaultInvoiceTemplate(
      templates,
      activeOrganizationId
    );
    const nextDocNumber = suggestNextSequentialDocNumber(
      invoices,
      initialDocType
    );

    const orgResolved = resolveOrgTaxAndContacts(
      activeOrg as OrgProfileLike | undefined
    );
    const sellerGstin = resolveCleanGstin(
      orgResolved.gstin,
      defTpl?.gstin,
      activeOrg?.companyTaxId
    );
    const sellerPan = resolveCleanPan(
      defTpl?.pan,
      sellerGstin,
      activeOrg?.companyTaxId
    );
    const sellerCin = defTpl?.cin?.trim() || orgResolved.cin || "";
    const sellerEmail = defTpl?.companyEmail?.trim() || orgResolved.email || "";
    const sellerPhone = defTpl?.companyPhone?.trim() || orgResolved.phone || "";
    const sellerAddress =
      defTpl?.companyAddress || activeOrg?.companyAddress || "";
    const sellerStateCode = extractStateCodeFromGstin(sellerGstin);
    const sellerPinCode = extractPinFromAddress(sellerAddress);
    const baseStyle = defTpl
      ? parseStyleConfig(defTpl.styleConfigJson)
      : { ...DEFAULT_INVOICE_STYLE };
    if (
      initialDocType === "CRN" &&
      (!baseStyle.documentHeading ||
        baseStyle.documentHeading.trim().toUpperCase() === "TAX INVOICE")
    ) {
      baseStyle.documentHeading = "CREDIT NOTE";
    }

    setForm({
      invoiceNumber: nextDocNumber,
      invoicePrefix: "",
      status: initialDocType === "CRN" ? "DRAFT" : "SENT",
      issueDate: new Date().toISOString().slice(0, 10),
      dueDate:
        initialDocType === "CRN"
          ? ""
          : new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
      currency: defTpl?.defaultCurrency || "INR",
      clientId: "",
      templateId: defTpl?.id || "",
      billerName:
        defTpl?.companyName ||
        activeOrg?.companyName ||
        "Samanvay Unified Operations",
      billerCompany:
        defTpl?.companyName ||
        activeOrg?.companyName ||
        "Samanvay Unified Operations",
      billerEmail: sellerEmail,
      billerPhone: sellerPhone,
      billerAddress: sellerAddress,
      billerGstin: sellerGstin,
      billerCin: sellerCin,
      billerPan: sellerPan,
      billerLogo: defTpl?.companyLogo || activeOrg?.companyLogo || "",
      recipientName: "",
      recipientCompany: "",
      recipientEmail: "",
      recipientPhone: "",
      recipientAddress: "",
      recipientGstin: "",
      recipientCin: "",
      recipientLogo: "",
      placeOfSupply: "",
      poNumber: "",
      subject: "",
      taxMode: "CGST_SGST",
      shippingAmount: "0",
      tdsPercent: "0",
      amountPaid: "0",
      signatoryName: defTpl?.signatoryName || "Authorized Signatory",
      signatoryDesignation: defTpl?.signatoryDesignation || "",
      signatureUrl: defTpl?.signatureUrl || "",
      stampUrl: defTpl?.stampUrl || "",
      terms:
        defTpl?.defaultTerms ||
        "1. Payment is due within 15 days of invoice date.",
      notes: defTpl?.defaultNotes || "Thank you for your business!",
    });

    const initialShowQr = baseStyle.showQrCode !== false;
    setGstMeta({
      ...DEFAULT_INVOICE_GST_META,
      showQrCode: initialShowQr,
      docType: initialDocType,
      creditNoteReason: initialDocType === "CRN" ? "Sales Return" : undefined,
      sellerTradeName: defTpl?.companyName || activeOrg?.companyName || "",
      sellerStateCode,
      sellerPinCode,
      buyerSameAsBilling: true,
      enableRoundOff: false,
    });

    setBankDetails({
      bankName: defTpl?.bankName || "",
      accountName: defTpl?.companyName || activeOrg?.companyName || "",
      accountNo: defTpl?.bankAccountNo || "",
      ifsc: defTpl?.bankIfsc || "",
      branch: defTpl?.bankBranch || "",
      upiId: defTpl?.upiId || "",
    });
    setStyleConfig({
      ...baseStyle,
      showQrCode: initialShowQr,
    });
    setLineItems([emptyLineItem(1)]);
    setShowBuilder(true);
  }

  function openEditBuilder(inv: InvoiceRecordData) {
    setEditing(inv);
    setManualTemplateOverride(true);
    setBuilderTab("PARTIES");
    setMobilePane("EDIT");
    setErrorMsg("");

    const parsedMeta = parseGstMeta(inv.gstMetaJson, inv.docType, inv.taxMode);
    const activeOrg = effectiveOrgs.find((o) => o.id === activeOrganizationId);
    const cleanedBillerGstin = inv.billerGstin
      ? resolveCleanGstin(
          inv.billerGstin,
          parsedMeta.gstEnabled !== false ? activeOrg?.companyGstin : undefined,
          activeOrg?.companyTaxId
        ) || inv.billerGstin.trim().toUpperCase()
      : "";
    const cleanedBillerPan =
      resolveCleanPan(
        inv.billerPan,
        cleanedBillerGstin,
        activeOrg?.companyTaxId
      ) ||
      inv.billerPan ||
      "";
    const sellerCode =
      (getStateByCode(parsedMeta.sellerStateCode)
        ? parsedMeta.sellerStateCode || ""
        : "") || extractStateCodeFromGstin(cleanedBillerGstin);
    const sellerPin =
      parsedMeta.sellerPinCode || extractPinFromAddress(inv.billerAddress);
    const buyerCode =
      parsedMeta.buyerStateCode ||
      resolveStateCodeFromPlace(inv.placeOfSupply, inv.recipientGstin);
    const buyerPin =
      parsedMeta.buyerPinCode || extractPinFromAddress(inv.recipientAddress);

    setForm({
      invoiceNumber: inv.invoiceNumber,
      invoicePrefix: "",
      status: inv.status,
      issueDate: inv.issueDate,
      dueDate: inv.dueDate || "",
      currency: inv.currency || "INR",
      clientId: inv.clientId || "",
      templateId: inv.templateId || "",
      billerName: inv.billerName,
      billerCompany: inv.billerCompany || "",
      billerEmail: inv.billerEmail || "",
      billerPhone: inv.billerPhone || "",
      billerAddress: inv.billerAddress || "",
      billerGstin: cleanedBillerGstin,
      billerCin: inv.billerCin || "",
      billerPan: cleanedBillerPan,
      billerLogo: inv.billerLogo || "",
      recipientName: inv.recipientName,
      recipientCompany: inv.recipientCompany || "",
      recipientEmail: inv.recipientEmail || "",
      recipientPhone: inv.recipientPhone || "",
      recipientAddress: inv.recipientAddress || "",
      recipientGstin: inv.recipientGstin || "",
      recipientCin: inv.recipientCin || "",
      recipientLogo: inv.recipientLogo || "",
      placeOfSupply: formatPlaceOfSupplyLabel(buyerCode, inv.placeOfSupply),
      poNumber: inv.poNumber || "",
      subject: inv.subject || "",
      taxMode: parsedMeta.gstEnabled === false ? "NONE" : inv.taxMode || "CGST_SGST",
      shippingAmount: String(inv.shippingAmount || 0),
      tdsPercent: String(inv.tdsPercent || 0),
      amountPaid: String(inv.amountPaid || 0),
      signatoryName: inv.signatoryName || "",
      signatoryDesignation: inv.signatoryDesignation || "",
      signatureUrl: inv.signatureUrl || "",
      stampUrl: inv.stampUrl || "",
      terms: inv.terms || "",
      notes: inv.notes || "",
    });
    const parsedStyle = parseStyleConfig(inv.styleConfigJson);
    const resolvedShowQr =
      parsedMeta.showQrCode !== false && parsedStyle.showQrCode !== false;
    setGstMeta({
      ...parsedMeta,
      showQrCode: resolvedShowQr,
      sellerTradeName:
        parsedMeta.sellerTradeName || inv.billerCompany || inv.billerName || "",
      sellerStateCode: sellerCode,
      sellerPinCode: sellerPin,
      buyerStateCode: buyerCode,
      buyerPinCode: buyerPin,
    });
    const parsedItems = parseLineItems(inv.lineItemsJson);
    setLineItems(parsedItems.length > 0 ? parsedItems : [emptyLineItem(1)]);
    setBankDetails(parseBankDetails(inv.bankDetailsJson));
    setStyleConfig({
      ...parsedStyle,
      showQrCode: resolvedShowQr,
    });
    setShowBuilder(true);
  }

  function openIssueCreditNoteFromInvoice(inv: InvoiceRecordData) {
    setEditing(null);
    setManualTemplateOverride(true);
    setBuilderTab("PARTIES");
    setMobilePane("EDIT");
    setErrorMsg("");

    const srcMeta = parseGstMeta(inv.gstMetaJson, inv.docType, inv.taxMode);
    const activeOrg = effectiveOrgs.find((o) => o.id === activeOrganizationId);
    const cleanedBillerGstin = inv.billerGstin
      ? resolveCleanGstin(
          inv.billerGstin,
          srcMeta.gstEnabled !== false ? activeOrg?.companyGstin : undefined,
          activeOrg?.companyTaxId
        ) || inv.billerGstin.trim().toUpperCase()
      : "";
    const cleanedBillerPan =
      resolveCleanPan(
        inv.billerPan,
        cleanedBillerGstin,
        activeOrg?.companyTaxId
      ) ||
      inv.billerPan ||
      "";
    const sellerCode =
      (getStateByCode(srcMeta.sellerStateCode)
        ? srcMeta.sellerStateCode || ""
        : "") || extractStateCodeFromGstin(cleanedBillerGstin);
    const sellerPin =
      srcMeta.sellerPinCode || extractPinFromAddress(inv.billerAddress);
    const buyerCode =
      srcMeta.buyerStateCode ||
      resolveStateCodeFromPlace(inv.placeOfSupply, inv.recipientGstin);
    const buyerPin =
      srcMeta.buyerPinCode || extractPinFromAddress(inv.recipientAddress);

    const crnNumber = suggestNextSequentialDocNumber(invoices, "CRN");
    const clonedStyle = parseStyleConfig(inv.styleConfigJson);
    if (
      !clonedStyle.documentHeading ||
      clonedStyle.documentHeading.trim().toUpperCase() === "TAX INVOICE" ||
      clonedStyle.documentHeading.trim().toUpperCase() === "INVOICE"
    ) {
      clonedStyle.documentHeading = "CREDIT NOTE";
    }

    setForm({
      invoiceNumber: crnNumber,
      invoicePrefix: "",
      status: "DRAFT",
      issueDate: new Date().toISOString().slice(0, 10),
      dueDate: "",
      currency: inv.currency || "INR",
      clientId: inv.clientId || "",
      templateId: inv.templateId || "",
      billerName: inv.billerName,
      billerCompany: inv.billerCompany || "",
      billerEmail: inv.billerEmail || "",
      billerPhone: inv.billerPhone || "",
      billerAddress: inv.billerAddress || "",
      billerGstin: cleanedBillerGstin,
      billerCin: inv.billerCin || "",
      billerPan: cleanedBillerPan,
      billerLogo: inv.billerLogo || "",
      recipientName: inv.recipientName,
      recipientCompany: inv.recipientCompany || "",
      recipientEmail: inv.recipientEmail || "",
      recipientPhone: inv.recipientPhone || "",
      recipientAddress: inv.recipientAddress || "",
      recipientGstin: inv.recipientGstin || "",
      recipientCin: inv.recipientCin || "",
      recipientLogo: inv.recipientLogo || "",
      placeOfSupply: formatPlaceOfSupplyLabel(buyerCode, inv.placeOfSupply),
      poNumber: inv.poNumber || "",
      subject:
        srcMeta.gstEnabled === false
          ? `Credit Note against Invoice #${inv.invoiceNumber}`
          : `Credit Note against Tax Invoice #${inv.invoiceNumber}`,
      taxMode:
        srcMeta.gstEnabled === false
          ? "NONE"
          : inv.taxMode || resolveAutoTaxMode("CGST_SGST", sellerCode, buyerCode),
      shippingAmount: String(inv.shippingAmount || 0),
      tdsPercent: String(inv.tdsPercent || 0),
      amountPaid: "0",
      signatoryName: inv.signatoryName || "Authorized Signatory",
      signatoryDesignation: inv.signatoryDesignation || "",
      signatureUrl: inv.signatureUrl || "",
      stampUrl: inv.stampUrl || "",
      terms: inv.terms || "",
      notes: inv.notes || "",
    });

    const resolvedCrnShowQr =
      srcMeta.showQrCode !== false && clonedStyle.showQrCode !== false;
    setGstMeta({
      ...srcMeta,
      showQrCode: resolvedCrnShowQr,
      docType: "CRN",
      originalInvoiceId: inv.id || undefined,
      originalInvoiceNumber: inv.invoiceNumber,
      originalInvoiceDate: inv.issueDate,
      creditNoteReason: "Sales Return",
      sellerTradeName:
        srcMeta.sellerTradeName || inv.billerCompany || inv.billerName || "",
      sellerStateCode: sellerCode,
      sellerPinCode: sellerPin,
      buyerStateCode: buyerCode,
      buyerPinCode: buyerPin,
      irnNumber: undefined,
      irnAckNo: undefined,
      irnAckDate: undefined,
      signedQrCode: undefined,
    });

    const parsedItems = parseLineItems(inv.lineItemsJson);
    setLineItems(
      parsedItems.length > 0
        ? parsedItems.map((it, idx) => ({
            ...it,
            id: `crn-item-${Date.now()}-${idx + 1}`,
          }))
        : [emptyLineItem(1)]
    );
    setBankDetails(parseBankDetails(inv.bankDetailsJson));
    setStyleConfig({
      ...clonedStyle,
      showQrCode: resolvedCrnShowQr,
    });
    setShowBuilder(true);
  }

  async function handleSaveInvoice(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg("");
    try {
      const resolvedShowQr =
        gstMeta.showQrCode !== false && styleConfig.showQrCode !== false;
      const normalizedMeta: InvoiceGstMeta = {
        ...gstMeta,
        gstEnabled: gstMeta.gstEnabled !== false,
        showQrCode: resolvedShowQr,
        roundOff: totals.roundOff,
        irnNumber: gstMeta.irnNumber?.trim() || undefined,
        irnAckNo: gstMeta.irnAckNo?.trim() || undefined,
        irnAckDate: gstMeta.irnAckDate?.trim() || undefined,
        signedQrCode: gstMeta.signedQrCode?.trim() || undefined,
      };
      const normalizedStyle: InvoiceStyleConfig = {
        ...styleConfig,
        showQrCode: resolvedShowQr,
      };
      const payload = {
        kind: "GENERATED",
        docType: normalizedMeta.docType,
        invoiceNumber: form.invoiceNumber.trim(),
        invoicePrefix: form.invoicePrefix,
        gstMetaJson: JSON.stringify(normalizedMeta),
        status: form.status,
        issueDate: form.issueDate,
        dueDate: form.dueDate || null,
        currency: form.currency,
        clientId: form.clientId || null,
        templateId: form.templateId || null,
        billerName: form.billerName,
        billerCompany: form.billerCompany,
        billerEmail: form.billerEmail,
        billerPhone: form.billerPhone,
        billerAddress: form.billerAddress,
        billerGstin: form.billerGstin,
        billerCin: form.billerCin,
        billerPan: form.billerPan,
        billerLogo: form.billerLogo,
        recipientName: form.recipientName,
        recipientCompany: form.recipientCompany,
        recipientEmail: form.recipientEmail,
        recipientPhone: form.recipientPhone,
        recipientAddress: form.recipientAddress,
        recipientGstin: form.recipientGstin,
        recipientCin: form.recipientCin,
        placeOfSupply:
          formatPlaceOfSupplyLabel(
            normalizedMeta.buyerStateCode,
            form.placeOfSupply
          ) || form.placeOfSupply,
        poNumber: form.poNumber,
        subject: form.subject,
        lineItemsJson: JSON.stringify(lineItems),
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxMode: normalizedMeta.gstEnabled === false ? "NONE" : form.taxMode,
        taxTotal: totals.taxTotal,
        shippingAmount: totals.shippingAmount,
        tdsPercent: Number(form.tdsPercent || 0),
        tdsAmount: totals.tdsAmount,
        grandTotal: totals.grandTotal,
        amountPaid: totals.amountPaid,
        bankDetailsJson: JSON.stringify(bankDetails),
        signatoryName: form.signatoryName,
        signatoryDesignation: form.signatoryDesignation,
        signatureUrl: form.signatureUrl || null,
        stampUrl: form.stampUrl || null,
        terms: form.terms,
        notes: form.notes,
        styleConfigJson: JSON.stringify(normalizedStyle),
        sourceMode: "BUILDER",
      };

      const url = editing?.id ? `/api/invoices/${editing.id}` : "/api/invoices";
      const method = editing?.id ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to save document.");
        return;
      }
      const docLabel = normalizedMeta.docType === "CRN" ? "Credit Note" : "Invoice";
      setShowBuilder(false);
      setNotice(
        editing
          ? `Updated ${docLabel} #${data.invoice.invoiceNumber}.`
          : `Generated ${docLabel} #${data.invoice.invoiceNumber}.`
      );
      await loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(inv: InvoiceRecordData, nextStatus: string) {
    if (!inv.id) return;
    const res = await fetch(`/api/invoices/${inv.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: nextStatus,
        ...(nextStatus === "PAID" ? { amountPaid: inv.grandTotal } : {}),
      }),
    });
    if (res.ok) await loadAll();
  }

  async function handleDelete(inv: InvoiceRecordData) {
    if (!inv.id || !confirm(`Delete document #${inv.invoiceNumber}?`)) return;
    const res = await fetch(`/api/invoices/${inv.id}`, { method: "DELETE" });
    if (res.ok) {
      setNotice(`Deleted #${inv.invoiceNumber}.`);
      await loadAll();
    }
  }

  function handleExportIrpJson(inv: InvoiceRecordData) {
    const res = buildWorkspaceInvoiceIrpJson(inv);
    if (!res.ok) {
      setIrpBlockedModal({
        docNumber: inv.invoiceNumber || "DRAFT",
        errors: res.errors,
        invoice: inv,
      });
      return;
    }
    const safeDoc = String(inv.invoiceNumber || "DOC")
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, "_");
    const fileName = `${safeDoc}_eInvoice_v1.1.json`;
    downloadJsonFile(res.payload, fileName);
    setNotice(`Exported NIC e-Invoice JSON (v1.1) → ${fileName}`);
  }

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      const meta = parseGstMeta(inv.gstMetaJson, inv.docType, inv.taxMode);
      if (docTypeFilter !== "ALL" && meta.docType !== docTypeFilter) {
        return false;
      }
      if (statusFilter !== "ALL" && inv.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = [
          inv.invoiceNumber,
          meta.docType,
          meta.originalInvoiceNumber || "",
          inv.billerCompany || inv.billerName,
          inv.recipientCompany || inv.recipientName,
          inv.subject || "",
          inv.recipientGstin || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [invoices, docTypeFilter, statusFilter, search]);

  const kpis = useMemo(() => {
    let invCount = 0;
    let crnCount = 0;
    let totalBilled = 0;
    let totalPaid = 0;
    let pending = 0;
    for (const inv of invoices) {
      const meta = parseGstMeta(inv.gstMetaJson, inv.docType, inv.taxMode);
      if (meta.docType === "CRN") {
        crnCount += 1;
        continue;
      }
      invCount += 1;
      totalBilled += inv.grandTotal || 0;
      if (inv.status === "PAID") totalPaid += inv.grandTotal || 0;
      else if (inv.status !== "CANCELLED" && inv.status !== "CANCELLED_24H") {
        pending += Math.max(0, (inv.grandTotal || 0) - (inv.amountPaid || 0));
      }
    }
    return {
      count: invoices.length,
      invCount,
      crnCount,
      totalBilled,
      totalPaid,
      pending,
    };
  }, [invoices]);

  const activeOrgDefaultTpl = useMemo(
    () => resolveDefaultInvoiceTemplate(templates, activeOrganizationId),
    [templates, activeOrganizationId]
  );

  const getOrgBadgeName = useCallback(
    (orgId?: string | null) => {
      if (!orgId) return "Global";
      return effectiveOrgs.find((o) => o.id === orgId)?.brandName || "Org";
    },
    [effectiveOrgs]
  );

  useEffect(() => {
    if (!showBuilder || editing || manualTemplateOverride) return;
    if (!activeOrganizationId) return;
    setSelectedBillerOrgId(activeOrganizationId);
    const nextDef = resolveDefaultInvoiceTemplate(
      templates,
      activeOrganizationId
    );
    if (nextDef && form.templateId !== nextDef.id) {
      applyTemplateToForm(nextDef);
    } else if (!nextDef) {
      const activeOrg = effectiveOrgs.find((o) => o.id === activeOrganizationId);
      if (activeOrg) applyOrganizationToBiller(activeOrg);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    showBuilder,
    editing,
    manualTemplateOverride,
    activeOrganizationId,
    templates,
    effectiveOrgs,
    form.templateId,
  ]);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === form.templateId),
    [templates, form.templateId]
  );

  const isGstMode = gstMeta.gstEnabled !== false;
  const isQrVisible =
    gstMeta.showQrCode !== false && styleConfig.showQrCode !== false;

  const liveDraftRecord: InvoiceRecordData = useMemo(() => {
    const metaPayload: InvoiceGstMeta = {
      ...gstMeta,
      gstEnabled: gstMeta.gstEnabled !== false,
      showQrCode: isQrVisible,
      roundOff: totals.roundOff,
      irnNumber: gstMeta.irnNumber?.trim() || undefined,
      irnAckNo: gstMeta.irnAckNo?.trim() || undefined,
      irnAckDate: gstMeta.irnAckDate?.trim() || undefined,
      signedQrCode: gstMeta.signedQrCode?.trim() || undefined,
    };
    const stylePayload: InvoiceStyleConfig = {
      ...styleConfig,
      showQrCode: isQrVisible,
    };
    return {
      id: editing?.id,
      kind: "GENERATED",
      docType: metaPayload.docType,
      invoiceNumber:
        form.invoiceNumber.trim() ||
        suggestNextSequentialDocNumber(invoices, metaPayload.docType),
      gstMetaJson: JSON.stringify(metaPayload),
      status: form.status,
      issueDate: form.issueDate,
      dueDate: form.dueDate || null,
      currency: form.currency,
      clientId: form.clientId || null,
      templateId: form.templateId || null,
      billerName: form.billerName || "Organization",
      billerCompany: form.billerCompany,
      billerEmail: form.billerEmail,
      billerPhone: form.billerPhone,
      billerAddress: form.billerAddress,
      billerGstin: form.billerGstin,
      billerCin: form.billerCin,
      billerPan: form.billerPan,
      billerLogo: form.billerLogo,
      recipientName: form.recipientName || "Client",
      recipientCompany: form.recipientCompany,
      recipientEmail: form.recipientEmail,
      recipientPhone: form.recipientPhone,
      recipientAddress: form.recipientAddress,
      recipientGstin: form.recipientGstin,
      recipientCin: form.recipientCin,
      recipientLogo: form.recipientLogo,
      placeOfSupply:
        formatPlaceOfSupplyLabel(
          metaPayload.buyerStateCode,
          form.placeOfSupply
        ) || form.placeOfSupply,
      poNumber: form.poNumber,
      subject: form.subject,
      lineItemsJson: JSON.stringify(lineItems),
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      taxMode: metaPayload.gstEnabled === false ? "NONE" : form.taxMode,
      taxTotal: totals.taxTotal,
      shippingAmount: totals.shippingAmount,
      tdsPercent: Number(form.tdsPercent || 0),
      tdsAmount: totals.tdsAmount,
      grandTotal: totals.grandTotal,
      amountPaid: totals.amountPaid,
      bankDetailsJson: JSON.stringify(bankDetails),
      signatoryName: form.signatoryName,
      signatoryDesignation: form.signatoryDesignation,
      signatureUrl: form.signatureUrl || null,
      stampUrl: form.stampUrl || null,
      terms: form.terms,
      notes: form.notes,
      styleConfigJson: JSON.stringify(stylePayload),
      sourceMode: "BUILDER",
    };
  }, [
    editing?.id,
    gstMeta,
    isQrVisible,
    totals,
    form,
    invoices,
    lineItems,
    bankDetails,
    styleConfig,
  ]);

  const liveGstValidation = useMemo(
    () => validateWorkspaceInvoiceGst(liveDraftRecord),
    [liveDraftRecord]
  );

  const docNumInlineErr = useMemo(
    () => (form.invoiceNumber.trim() ? validateDocNumber(form.invoiceNumber) : null),
    [form.invoiceNumber]
  );

  const sellerGstinErr = useMemo(
    () =>
      form.billerGstin.trim()
        ? validateGstin(
            form.billerGstin,
            gstMeta.sellerStateCode || undefined,
            false
          )
        : null,
    [form.billerGstin, gstMeta.sellerStateCode]
  );

  const sellerPinErr = useMemo(
    () =>
      gstMeta.sellerPinCode?.trim() && gstMeta.sellerStateCode
        ? validatePinForState(
            gstMeta.sellerPinCode,
            gstMeta.sellerStateCode,
            "Seller PIN"
          )
        : null,
    [gstMeta.sellerPinCode, gstMeta.sellerStateCode]
  );

  const buyerGstinErr = useMemo(
    () =>
      form.recipientGstin.trim()
        ? validateGstin(form.recipientGstin, undefined, false)
        : null,
    [form.recipientGstin]
  );

  const buyerPinErr = useMemo(
    () =>
      gstMeta.buyerPinCode?.trim() && gstMeta.buyerStateCode
        ? validatePinForState(
            gstMeta.buyerPinCode,
            gstMeta.buyerStateCode,
            "Buyer PIN"
          )
        : null,
    [gstMeta.buyerPinCode, gstMeta.buyerStateCode]
  );

  const previewTemplate = useMemo(
    () =>
      previewInv?.templateId
        ? templates.find((t) => t.id === previewInv.templateId)
        : undefined,
    [previewInv, templates]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Invoice Generator &amp; Indian GST Compliance Studio
            </h2>
            <InfoTooltip content="Issue Rule 46 GST Tax Invoices (INV) and Credit Notes (CRN) using your saved custom Brand Templates, validate GST/PIN/HSN live, download PDF, print A4, or export NIC IRP e-Invoice JSON v1.1." />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Custom-branded Tax Invoices (INV) &amp; Credit Notes (CRN) with live Rule 46 GST validation &amp; NIC e-Invoice JSON v1.1 export
          </p>
        </div>

        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openNewBuilder("INV")}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Create Tax Invoice</span>
            </button>
            <button
              type="button"
              onClick={() => openNewBuilder("CRN")}
              className="h-9 px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Issue Credit Note</span>
            </button>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Issued Documents
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {kpis.invCount}{" "}
            <span className="text-xs font-semibold text-slate-500">INV</span>
            <span className="mx-1.5 text-slate-300">/</span>
            <span className="text-purple-700">{kpis.crnCount}</span>{" "}
            <span className="text-xs font-semibold text-purple-600">CRN</span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Total Billed (INV)
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            ₹{kpis.totalBilled.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Collected (Paid)
          </div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">
            ₹{kpis.totalPaid.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Outstanding Due
          </div>
          <div className="text-2xl font-bold text-amber-600 mt-1">
            ₹{kpis.pending.toLocaleString("en-IN")}
          </div>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search, Document Type & Status Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search doc #, original invoice #, client, brand, subject, GST..."
            className="w-full h-8 pl-9 pr-3.5 rounded-xl border border-slate-200 bg-white text-xs"
          />
        </div>
        <div className="inline-flex items-center h-8 gap-1 bg-white border border-slate-200 rounded-xl p-0.5 shrink-0 self-start sm:self-auto">
          {(["ALL", "INV", "CRN"] as const).map((dt) => (
            <button
              key={dt}
              type="button"
              onClick={() => setDocTypeFilter(dt)}
              className={`h-7 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center whitespace-nowrap shrink-0 transition cursor-pointer ${
                docTypeFilter === dt
                  ? dt === "CRN"
                    ? "bg-purple-600 text-white"
                    : "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {dt === "ALL" ? "All Types" : dt}
            </button>
          ))}
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-8 py-0 px-3 min-w-0 max-w-full truncate whitespace-nowrap rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 shrink-0"
        >
          <option value="ALL">All Statuses</option>
          {STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      {/* History Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-500">
            Loading generated invoice &amp; credit note history...
          </div>
        ) : filteredInvoices.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">
              No matching invoices or credit notes
            </p>
            <p className="text-xs text-slate-500">
              Click &quot;+ Create Tax Invoice&quot; or &quot;+ Issue Credit Note&quot; to generate a GST-compliant branded document.
            </p>
          </div>
        ) : (
          <ScrollableTableWrapper>
            <table className="w-full min-w-[860px] text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500 whitespace-nowrap">
                  <th className="py-3 px-4 sticky left-0 z-20 bg-slate-50 border-r border-slate-200/70 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]">
                    Doc No &amp; Template / Brand
                  </th>
                  <th className="py-3 px-4">Client / Billed To</th>
                  <th className="py-3 px-4">Dates</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredInvoices.map((inv) => {
                  const rowMeta = parseGstMeta(
                    inv.gstMetaJson,
                    inv.docType,
                    inv.taxMode
                  );
                  const isCrn = rowMeta.docType === "CRN";
                  const isRowGst =
                    rowMeta.gstEnabled !== false &&
                    String(inv.taxMode || "").toUpperCase() !== "NONE";
                  const tplName = inv.templateId
                    ? templates.find((t) => t.id === inv.templateId)?.name
                    : undefined;
                  return (
                    <tr key={inv.id} className="group hover:bg-slate-50/70">
                      <td className="py-3 px-4 sticky left-0 z-10 bg-white group-hover:bg-slate-50 border-r border-slate-100 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.06)]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold border whitespace-nowrap shrink-0 ${
                              isCrn
                                ? "bg-purple-50 text-purple-700 border-purple-200"
                                : "bg-indigo-50 text-indigo-700 border-indigo-200"
                            }`}
                          >
                            {isCrn ? "CRN" : "INV"}
                          </span>
                          {!isRowGst && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap shrink-0">
                              No GST
                            </span>
                          )}
                          <span className="font-mono font-bold text-slate-900 whitespace-nowrap">
                            {inv.invoiceNumber}
                          </span>
                        </div>
                        {isCrn && rowMeta.originalInvoiceNumber && (
                          <div className="mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-50/80 text-purple-800 border border-purple-200/80 text-[10px] font-semibold">
                            <span>Ref INV:</span>
                            <span className="font-mono">
                              {rowMeta.originalInvoiceNumber}
                            </span>
                          </div>
                        )}
                        <div className="text-[11px] text-indigo-700 font-semibold mt-0.5">
                          {inv.billerCompany || inv.billerName}
                          {tplName && (
                            <span className="text-slate-400 font-normal">
                              {" "}
                              • {tplName}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">
                          {inv.recipientCompany || inv.recipientName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {isRowGst && inv.recipientGstin ? (
                            <span className="font-mono text-slate-700">
                              GST: {inv.recipientGstin}
                            </span>
                          ) : (
                            inv.recipientEmail ||
                            inv.recipientPhone ||
                            (isRowGst ? "B2C" : "Standard Billing")
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        <div>Issued: {formatDate(inv.issueDate)}</div>
                        {inv.dueDate && (
                          <div className="text-[11px] text-slate-400">
                            Due: {formatDate(inv.dueDate)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        <div>
                          {formatInvoiceMoney(inv.grandTotal, inv.currency)}
                        </div>
                        {(inv.reminderCount || 0) > 0 && (
                          <div className="text-[10px] font-sans text-amber-700">
                            {inv.reminderCount} reminder(s) sent
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${
                              STATUS_BADGES[inv.status] || STATUS_BADGES.SENT
                            }`}
                          >
                            {inv.status}
                          </span>
                          {canWrite &&
                            !isCrn &&
                            inv.status !== "PAID" &&
                            inv.status !== "CANCELLED" &&
                            inv.status !== "CANCELLED_24H" && (
                              <button
                                type="button"
                                onClick={() => handleStatusChange(inv, "PAID")}
                                title="Mark Paid"
                                className="p-1 rounded hover:bg-emerald-50 text-emerald-600 cursor-pointer shrink-0"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            data-ro-keep="true"
                            onClick={() => setPreviewInv(inv)}
                            title="Preview A4 & Export"
                            className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 shrink-0 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            data-ro-keep="true"
                            onClick={() => downloadWorkspaceInvoiceAsPdf(inv)}
                            title="Download PDF"
                            className="h-7 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 shrink-0" />
                            <span>PDF</span>
                          </button>
                          {isRowGst && (
                            <button
                              type="button"
                              data-ro-keep="true"
                              onClick={() => handleExportIrpJson(inv)}
                              title="Export e-Invoice JSON (NIC IRP v1.1)"
                              className="h-7 px-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                              <span>JSON</span>
                            </button>
                          )}
                          {canWrite && !isCrn && (
                            <button
                              type="button"
                              onClick={() => openIssueCreditNoteFromInvoice(inv)}
                              title="Issue Credit Note (CRN) from this Invoice"
                              className="h-7 px-2 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-800 font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3 shrink-0" />
                              <span>Issue CRN</span>
                            </button>
                          )}
                          <button
                            type="button"
                            data-ro-keep="true"
                            onClick={() =>
                              setMailTarget({ invoice: inv, mode: "SEND" })
                            }
                            title="Send on Mail"
                            className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-blue-700 shrink-0 cursor-pointer"
                          >
                            <Mail className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            data-ro-keep="true"
                            onClick={() =>
                              setMailTarget({ invoice: inv, mode: "REMINDER" })
                            }
                            title="Send Payment Reminder"
                            className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-amber-200 bg-amber-50/70 hover:bg-amber-100 text-amber-700 shrink-0 cursor-pointer"
                          >
                            <Bell className="w-3.5 h-3.5" />
                          </button>
                          {canWrite && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditBuilder(inv)}
                                title="Edit"
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-indigo-600 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(inv)}
                                title="Delete"
                                className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollableTableWrapper>
        )}
      </div>

      {/* Split-Screen Generator Builder Modal */}
      {showBuilder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-[1460px] h-[94vh] flex flex-col overflow-hidden">
            {/* Builder Top Bar with GST Mode Toggle & Document Type Switcher */}
            <div className="px-4 sm:px-5 py-3 border-b border-slate-100 flex items-start sm:items-center justify-between gap-3 bg-slate-50 shrink-0 min-w-0">
              <div className="min-w-0 flex-1 flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 leading-tight">
                    {editing
                      ? isGstMode
                        ? `Edit ${gstMeta.docType === "CRN" ? "GST Credit Note" : "GST Tax Invoice"} #${editing.invoiceNumber}`
                        : `Edit ${gstMeta.docType === "CRN" ? "Credit Note" : "Non-GST Invoice"} #${editing.invoiceNumber}`
                      : isGstMode
                      ? gstMeta.docType === "CRN"
                        ? "Issue GST Credit Note (CRN)"
                        : "Create GST Tax Invoice (INV)"
                      : gstMeta.docType === "CRN"
                      ? "Issue Credit Note (CRN)"
                      : "Create Non-GST Invoice (INV)"}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {isGstMode
                      ? "Works with every saved Brand Template • Live Rule 46 GST validation • NIC IRP v1.1 ready"
                      : "Works with every saved Brand Template • Standard Non-GST Billing • Custom A4 PDF"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  {/* GST Mode Toggle */}
                  <div className="inline-flex items-center rounded-xl bg-slate-200/70 p-1">
                    <button
                      type="button"
                      onClick={() => handleToggleGstMode(true)}
                      className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                        isGstMode
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "text-slate-700 hover:bg-white/60"
                      }`}
                    >
                      GST Invoice
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleGstMode(false)}
                      className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                        !isGstMode
                          ? "bg-slate-800 text-white shadow-xs"
                          : "text-slate-700 hover:bg-white/60"
                      }`}
                    >
                      No GST Invoice
                    </button>
                  </div>

                  {/* Document Type Switcher */}
                  <div className="inline-flex items-center rounded-xl bg-slate-200/70 p-1">
                    <button
                      type="button"
                      onClick={() => handleSwitchDocType("INV")}
                      className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                        gstMeta.docType === "INV"
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "text-slate-700 hover:bg-white/60"
                      }`}
                    >
                      Tax Invoice (INV)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchDocType("CRN")}
                      className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                        gstMeta.docType === "CRN"
                          ? "bg-purple-600 text-white shadow-xs"
                          : "text-slate-700 hover:bg-white/60"
                      }`}
                    >
                      Credit Note (CRN)
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowBuilder(false)}
                aria-label="Close builder"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mobile / Tablet Pane Switcher */}
            <div className="lg:hidden px-4 py-2 border-b border-slate-200 bg-white flex items-center justify-center shrink-0">
              <div className="inline-flex w-full max-w-sm p-1 rounded-xl bg-slate-100 border border-slate-200/80">
                <button
                  type="button"
                  onClick={() => setMobilePane("EDIT")}
                  className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    mobilePane === "EDIT"
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Edit Form
                </button>
                <button
                  type="button"
                  onClick={() => setMobilePane("PREVIEW")}
                  className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    mobilePane === "PREVIEW"
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Live A4 Preview
                </button>
              </div>
            </div>

            <form
              onSubmit={handleSaveInvoice}
              className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden"
            >
              {/* Left Editor */}
              <div
                className={`${
                  mobilePane === "EDIT" ? "flex" : "hidden"
                } lg:flex lg:col-span-6 lg:border-r border-slate-200 flex-col overflow-hidden bg-white min-h-0`}
              >
                <div className="p-2.5 border-b border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-50 shrink-0">
                  {[
                    {
                      id: "PARTIES" as const,
                      label: isGstMode
                        ? "1. Parties & GST"
                        : "1. Parties & Details",
                    },
                    {
                      id: "ITEMS" as const,
                      label: isGstMode ? "2. Items & Tax" : "2. Items & Totals",
                    },
                    { id: "BANK_NOTES" as const, label: "3. Bank & Terms" },
                    { id: "STYLE" as const, label: "4. Mega Design" },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setBuilderTab(t.id)}
                      className={`py-2 px-2 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                        builderTab === t.id
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "bg-white border border-slate-200 text-slate-700"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* Live Rule 46 & GST Validation Alerts Banner */}
                {isGstMode &&
                  (liveGstValidation.errors.length > 0 ||
                    liveGstValidation.warnings.length > 0) && (
                    <div className="px-4 py-2 border-b border-slate-200 bg-slate-50/80 space-y-1 max-h-28 overflow-y-auto shrink-0">
                      {liveGstValidation.errors.length > 0 && (
                        <div className="text-[11px] text-rose-700 flex items-start gap-1.5">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-600" />
                          <div>
                            <span className="font-bold">
                              Rule 46 / GST Issues (
                              {liveGstValidation.errors.length}):
                            </span>{" "}
                            {liveGstValidation.errors.slice(0, 3).join(" • ")}
                            {liveGstValidation.errors.length > 3 &&
                              ` (+${liveGstValidation.errors.length - 3} more)`}
                          </div>
                        </div>
                      )}
                      {liveGstValidation.warnings.length > 0 && (
                        <div className="text-[11px] text-amber-800 flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                          <div>
                            <span className="font-bold">Compliance Notes:</span>{" "}
                            {liveGstValidation.warnings
                              .slice(0, 2)
                              .join(" • ")}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                  {builderTab === "PARTIES" && (
                    <>
                      {/* Credit Note Specifics Card */}
                      {gstMeta.docType === "CRN" && (
                        <div className="p-3.5 rounded-xl bg-purple-50/80 border border-purple-200 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-extrabold uppercase tracking-wider text-purple-900">
                              {isGstMode
                                ? "Credit Note Specifics (Against Original Tax Invoice)"
                                : "Credit Note Specifics (Against Original Invoice)"}
                            </span>
                            <select
                              aria-label="Quick fill from existing invoice"
                              value={gstMeta.originalInvoiceId || ""}
                              onChange={(e) => {
                                const found = invRecordsOnly.find(
                                  (x) => x.id === e.target.value
                                );
                                if (found) applyOriginalInvoiceForCreditNote(found);
                              }}
                              className="px-2.5 py-1 rounded-lg border border-purple-200 bg-white text-[11px] font-semibold text-purple-900 max-w-[230px]"
                            >
                              <option value="">
                                -- Quick Fill from Existing INV --
                              </option>
                              {invRecordsOnly.map((inv) => (
                                <option key={inv.id} value={inv.id}>
                                  {inv.invoiceNumber} —{" "}
                                  {inv.recipientCompany || inv.recipientName}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div>
                              <label className="block text-[10px] font-bold text-purple-900 mb-1">
                                Original Invoice Number *
                              </label>
                              <input
                                type="text"
                                placeholder="e.g. INV-2026-001"
                                value={gstMeta.originalInvoiceNumber || ""}
                                onChange={(e) =>
                                  setGstMeta((prev) => ({
                                    ...prev,
                                    originalInvoiceNumber: e.target.value,
                                  }))
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-purple-200 bg-white text-xs font-mono"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-purple-900 mb-1">
                                Original Invoice Date *
                              </label>
                              <input
                                type="date"
                                value={gstMeta.originalInvoiceDate || ""}
                                onChange={(e) =>
                                  setGstMeta((prev) => ({
                                    ...prev,
                                    originalInvoiceDate: e.target.value,
                                  }))
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-purple-200 bg-white text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-purple-900 mb-1">
                                Reason for Credit Note *
                              </label>
                              <select
                                value={gstMeta.creditNoteReason || "Sales Return"}
                                onChange={(e) =>
                                  setGstMeta((prev) => ({
                                    ...prev,
                                    creditNoteReason: e.target.value,
                                  }))
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-purple-200 bg-white text-xs font-semibold"
                              >
                                {CREDIT_NOTE_REASONS.map((r) => (
                                  <option key={r} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Template, Organization & Client Pickers */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-indigo-50/50 border border-indigo-200">
                        <div>
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <label className="flex items-center gap-1 text-xs font-bold text-indigo-950">
                              <span>Brand Invoice Template</span>
                              <InfoTooltip content="Pre-fills logo, colors, style, bank, signature, stamp, and Seller GST/State Code." />
                            </label>
                            {manualTemplateOverride && activeOrgDefaultTpl && (
                              <button
                                type="button"
                                onClick={() => {
                                  setManualTemplateOverride(false);
                                  applyTemplateToForm(activeOrgDefaultTpl);
                                }}
                                className="text-[10px] font-semibold text-indigo-700 hover:underline cursor-pointer shrink-0"
                              >
                                Reset Default
                              </button>
                            )}
                          </div>
                          <select
                            value={form.templateId}
                            onChange={(e) => {
                              const found = templates.find(
                                (tpl) => tpl.id === e.target.value
                              );
                              setManualTemplateOverride(Boolean(e.target.value));
                              if (found) applyTemplateToForm(found);
                              else setForm({ ...form, templateId: "" });
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-white text-xs font-semibold"
                          >
                            <option value="">-- Custom / Select Brand --</option>
                            {templates.map((t) => {
                              const tag = getOrgBadgeName(t.organizationId);
                              const isActiveDef =
                                activeOrgDefaultTpl?.id === t.id;
                              return (
                                <option key={t.id} value={t.id}>
                                  {t.name} ({t.companyName}) — [{tag}
                                  {isActiveDef
                                    ? " ★ Default"
                                    : t.isDefault
                                    ? " • Org Default"
                                    : ""}
                                  ]
                                </option>
                              );
                            })}
                          </select>
                        </div>

                        <div>
                          <label className="flex items-center gap-1 text-xs font-bold text-indigo-950 mb-1">
                            <span>Organization (Biller)</span>
                            <InfoTooltip content="Pick any workspace organization to auto-fill its tagged default template and biller details." />
                          </label>
                          <select
                            value={selectedBillerOrgId}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSelectedBillerOrgId(val);
                              const found = effectiveOrgs.find(
                                (o) => o.id === val
                              );
                              if (!manualTemplateOverride && val) {
                                const orgTpl =
                                  templates.find(
                                    (t) =>
                                      t.organizationId === val && t.isDefault
                                  ) ||
                                  templates.find(
                                    (t) => t.organizationId === val
                                  );
                                if (orgTpl) {
                                  applyTemplateToForm(orgTpl);
                                  return;
                                }
                              }
                              if (found) applyOrganizationToBiller(found);
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-white text-xs font-semibold"
                          >
                            <option value="">
                              -- Select Organization Profile --
                            </option>
                            {effectiveOrgs.map((org) => {
                              const orgId = org.id || "default";
                              return (
                                <option key={orgId} value={orgId}>
                                  {org.brandName} — {org.companyName}
                                  {org.isDefault ? " (Default)" : ""}
                                </option>
                              );
                            })}
                          </select>
                        </div>

                        <div>
                          <label className="flex items-center gap-1 text-xs font-bold text-indigo-950 mb-1">
                            <span>Select Saved Client</span>
                            <InfoTooltip content="Auto-fills Buyer details, GST, Place of Supply, PIN, and switches CGST+SGST vs IGST automatically." />
                          </label>
                          <select
                            value={form.clientId}
                            onChange={(e) => {
                              const found = clients.find(
                                (c) => c.id === e.target.value
                              );
                              if (found) applyClientToForm(found);
                              else setForm({ ...form, clientId: "" });
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-white text-xs font-semibold"
                          >
                            <option value="">-- Manual Client Entry --</option>
                            {clients.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.companyName} ({c.clientName})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Document Metadata + Show QR Code + Reverse Charge */}
                      <div className="p-3.5 rounded-xl border border-slate-200 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase text-slate-500">
                            {isGstMode
                              ? "Document Metadata (Rule 46)"
                              : "Document Metadata"}
                          </span>
                          {isGstMode && (
                            <div className="flex flex-wrap items-center gap-3">
                              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer whitespace-nowrap shrink-0">
                                <span>Show QR Code:</span>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={isQrVisible}
                                  onClick={() => {
                                    const nextShowQr = !isQrVisible;
                                    setGstMeta((prev) => ({
                                      ...prev,
                                      showQrCode: nextShowQr,
                                    }));
                                    setStyleConfig((prev) => ({
                                      ...prev,
                                      showQrCode: nextShowQr,
                                    }));
                                  }}
                                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                                    isQrVisible
                                      ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                                      : "bg-slate-100 text-slate-600 border-slate-200"
                                  }`}
                                >
                                  {isQrVisible ? "On" : "Off"}
                                </button>
                              </label>
                              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer whitespace-nowrap shrink-0">
                                <span>Reverse Charge:</span>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={Boolean(gstMeta.reverseCharge)}
                                  onClick={() =>
                                    setGstMeta((prev) => ({
                                      ...prev,
                                      reverseCharge: !prev.reverseCharge,
                                    }))
                                  }
                                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                                    gstMeta.reverseCharge
                                      ? "bg-amber-100 text-amber-900 border-amber-300"
                                      : "bg-slate-100 text-slate-600 border-slate-200"
                                  }`}
                                >
                                  {gstMeta.reverseCharge ? "Yes (RCM)" : "No"}
                                </button>
                              </label>
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[11px] font-semibold text-slate-600">
                                {gstMeta.docType === "CRN"
                                  ? "Credit Note No *"
                                  : "Document No *"}
                              </label>
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((prev) => ({
                                    ...prev,
                                    invoiceNumber: suggestNextSequentialDocNumber(
                                      invoices,
                                      gstMeta.docType
                                    ),
                                  }))
                                }
                                className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                              >
                                Auto
                              </button>
                            </div>
                            <input
                              type="text"
                              maxLength={16}
                              value={form.invoiceNumber}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  invoiceNumber: e.target.value,
                                })
                              }
                              placeholder={
                                gstMeta.docType === "CRN"
                                  ? "CRN-2026-001"
                                  : "INV-2026-001"
                              }
                              className={`w-full px-2.5 py-2 rounded-xl border text-xs font-mono ${
                                isGstMode && docNumInlineErr
                                  ? "border-rose-400 bg-rose-50/40"
                                  : "border-slate-200"
                              }`}
                            />
                            <div className="text-[10px] mt-0.5 text-slate-400">
                              {isGstMode && docNumInlineErr ? (
                                <span className="text-rose-600 font-semibold">
                                  {docNumInlineErr}
                                </span>
                              ) : isGstMode ? (
                                "Max 16 chars, no leading 0"
                              ) : (
                                "Max 16 chars"
                              )}
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Document Date *
                            </label>
                            <input
                              required
                              type="date"
                              value={form.issueDate}
                              onChange={(e) =>
                                setForm({ ...form, issueDate: e.target.value })
                              }
                              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Due Date
                            </label>
                            <input
                              type="date"
                              value={form.dueDate}
                              onChange={(e) =>
                                setForm({ ...form, dueDate: e.target.value })
                              }
                              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Status
                            </label>
                            <select
                              value={form.status}
                              onChange={(e) =>
                                setForm({ ...form, status: e.target.value })
                              }
                              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                            >
                              {STATUS_OPTIONS.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {isGstMode && isQrVisible && (
                          <details className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
                            <summary className="cursor-pointer select-none text-[11px] font-bold text-slate-700 flex items-center justify-between gap-2">
                              <span>
                                e-Invoice IRN &amp; Signed QR Details (Optional
                                — NIC IRP v1.1)
                              </span>
                              {(gstMeta.irnNumber?.trim() ||
                                gstMeta.signedQrCode?.trim()) && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                  IRN Set
                                </span>
                              )}
                            </summary>
                            <div className="mt-2.5 space-y-2.5">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <div>
                                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                                    IRN (64-char hash)
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={64}
                                    placeholder="64-char NIC IRN hash"
                                    value={gstMeta.irnNumber || ""}
                                    onChange={(e) =>
                                      setGstMeta((prev) => ({
                                        ...prev,
                                        irnNumber: e.target.value,
                                      }))
                                    }
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                                    Ack No
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="e.g. 112010054921000"
                                    value={gstMeta.irnAckNo || ""}
                                    onChange={(e) =>
                                      setGstMeta((prev) => ({
                                        ...prev,
                                        irnAckNo: e.target.value,
                                      }))
                                    }
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                                    Ack Date
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="e.g. 2026-04-15 14:30:00"
                                    value={gstMeta.irnAckDate || ""}
                                    onChange={(e) =>
                                      setGstMeta((prev) => ({
                                        ...prev,
                                        irnAckDate: e.target.value,
                                      }))
                                    }
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                                  NIC Signed QR Code String (Optional)
                                </label>
                                <textarea
                                  rows={2}
                                  placeholder="Paste NIC IRP Signed QR string (JWT) here..."
                                  value={gstMeta.signedQrCode || ""}
                                  onChange={(e) =>
                                    setGstMeta((prev) => ({
                                      ...prev,
                                      signedQrCode: e.target.value,
                                    }))
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                                />
                                <p className="text-[10px] text-slate-500 mt-1">
                                  Leave blank to auto-generate a GST-compliant
                                  scannable QR (NIC JSON for B2B / Dynamic UPI
                                  QR for B2C). Paste your NIC IRP Signed QR
                                  string here after portal upload.
                                </p>
                              </div>
                            </div>
                          </details>
                        )}
                      </div>

                      {/* Seller Details + Saveable Defaults */}
                      <div className="p-3.5 rounded-xl border border-slate-200 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase text-slate-500">
                            {isGstMode
                              ? "From (Seller GST Profile)"
                              : "From (Seller Profile)"}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {hasSavedSellerDefaults && (
                              <button
                                type="button"
                                onClick={handleApplySellerDefaults}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-bold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Apply Saved Defaults
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={handleSaveSellerDefaults}
                              className="px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-[10px] font-bold text-indigo-700 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Save className="w-3 h-3" />
                              <span>Save Seller Defaults</span>
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Seller Legal / Company Name *
                            </label>
                            <input
                              required
                              type="text"
                              placeholder="Seller Legal / Company Name *"
                              value={form.billerCompany}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  billerCompany: e.target.value,
                                  billerName: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Seller Trade Name
                            </label>
                            <input
                              type="text"
                              placeholder="Trade Name (if different)"
                              value={gstMeta.sellerTradeName || ""}
                              onChange={(e) =>
                                setGstMeta((prev) => ({
                                  ...prev,
                                  sellerTradeName: e.target.value,
                                }))
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                          </div>
                          {isGstMode && (
                            <>
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="text-[11px] font-semibold text-slate-600">
                                    Seller GST
                                  </label>
                                  {form.billerGstin.trim() && (
                                    <span
                                      className={`text-[9px] font-bold px-1.5 rounded ${
                                        sellerGstinErr
                                          ? "bg-rose-100 text-rose-700"
                                          : "bg-emerald-100 text-emerald-700"
                                      }`}
                                    >
                                      {sellerGstinErr ? "Invalid" : "Valid GST"}
                                    </span>
                                  )}
                                </div>
                                <input
                                  type="text"
                                  maxLength={15}
                                  placeholder="24AABCU9603R1ZM"
                                  value={form.billerGstin}
                                  onChange={(e) => {
                                    const val = e.target.value.toUpperCase();
                                    const detectedCode =
                                      extractStateCodeFromGstin(val);
                                    const nextSellerCode =
                                      detectedCode ||
                                      gstMeta.sellerStateCode ||
                                      "";
                                    const detectedPan = isCleanGstin(val)
                                      ? val.slice(2, 12)
                                      : "";
                                    setForm((prev) => ({
                                      ...prev,
                                      billerGstin: val,
                                      billerPan:
                                        detectedPan && !isCleanPan(prev.billerPan)
                                          ? detectedPan
                                          : prev.billerPan,
                                      taxMode: resolveAutoTaxMode(
                                        prev.taxMode,
                                        nextSellerCode,
                                        gstMeta.buyerStateCode || ""
                                      ),
                                    }));
                                    if (detectedCode) {
                                      setGstMeta((prev) => ({
                                        ...prev,
                                        sellerStateCode: detectedCode,
                                      }));
                                    }
                                  }}
                                  className={`w-full px-3 py-1.5 rounded-lg border text-xs font-mono ${
                                    sellerGstinErr
                                      ? "border-rose-400 bg-rose-50/30"
                                      : "border-slate-200"
                                  }`}
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                  Seller State &amp; Code
                                </label>
                                <select
                                  value={gstMeta.sellerStateCode || ""}
                                  onChange={(e) => {
                                    const code = e.target.value;
                                    setGstMeta((prev) => ({
                                      ...prev,
                                      sellerStateCode: code,
                                    }));
                                    setForm((prev) => ({
                                      ...prev,
                                      taxMode: resolveAutoTaxMode(
                                        prev.taxMode,
                                        code,
                                        gstMeta.buyerStateCode || ""
                                      ),
                                    }));
                                  }}
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                                >
                                  <option value="">-- Select State --</option>
                                  {INDIAN_GST_STATES.map((st) => (
                                    <option key={st.code} value={st.code}>
                                      {st.code} - {st.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="text-[11px] font-semibold text-slate-600">
                                    Seller 6-Digit PIN
                                  </label>
                                  {sellerPinErr && (
                                    <span className="text-[9px] font-bold text-rose-600">
                                      Mismatch
                                    </span>
                                  )}
                                </div>
                                <input
                                  type="text"
                                  maxLength={6}
                                  placeholder="e.g. 400001"
                                  value={gstMeta.sellerPinCode || ""}
                                  onChange={(e) =>
                                    setGstMeta((prev) => ({
                                      ...prev,
                                      sellerPinCode: e.target.value.replace(
                                        /\D/g,
                                        ""
                                      ),
                                    }))
                                  }
                                  className={`w-full px-3 py-1.5 rounded-lg border text-xs font-mono ${
                                    sellerPinErr
                                      ? "border-rose-400 bg-rose-50/30"
                                      : "border-slate-200"
                                  }`}
                                />
                              </div>
                            </>
                          )}
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Company CIN
                            </label>
                            <input
                              type="text"
                              placeholder="U72900MH2020PTC123456"
                              value={form.billerCin}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  billerCin: e.target.value.toUpperCase(),
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Seller Email
                            </label>
                            <input
                              type="email"
                              placeholder="billing@company.com"
                              value={form.billerEmail}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  billerEmail: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Seller Registered Address
                          </label>
                          <textarea
                            rows={2}
                            placeholder="Seller Registered Address"
                            value={form.billerAddress}
                            onChange={(e) =>
                              setForm({ ...form, billerAddress: e.target.value })
                            }
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                        </div>
                      </div>

                      {/* Buyer Details + Shipping + Place of Supply */}
                      <div className="p-3.5 rounded-xl border border-slate-200 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase text-slate-500">
                            Bill To (Buyer / Recipient Details)
                          </span>
                          {isGstMode && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                                form.recipientGstin.trim()
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : "bg-amber-50 text-amber-800 border-amber-200"
                              }`}
                            >
                              {form.recipientGstin.trim()
                                ? "B2B Supply (GST Present)"
                                : "B2C Supply (No Buyer GST)"}
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Recipient / Contact Name *
                            </label>
                            <input
                              required
                              type="text"
                              placeholder="Recipient / Contact Name *"
                              value={form.recipientName}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  recipientName: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Buyer / Client Company Name
                            </label>
                            <input
                              type="text"
                              placeholder="Buyer / Client Company Name"
                              value={form.recipientCompany}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  recipientCompany: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                          </div>
                          {isGstMode && (
                            <>
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="text-[11px] font-semibold text-slate-600">
                                    Buyer GST
                                  </label>
                                  {form.recipientGstin.trim() && (
                                    <span
                                      className={`text-[9px] font-bold px-1.5 rounded ${
                                        buyerGstinErr
                                          ? "bg-rose-100 text-rose-700"
                                          : "bg-emerald-100 text-emerald-700"
                                      }`}
                                    >
                                      {buyerGstinErr ? "Invalid" : "Valid"}
                                    </span>
                                  )}
                                </div>
                                <input
                                  type="text"
                                  maxLength={15}
                                  placeholder="27AAACZ1234K1Z8 (Optional B2C)"
                                  value={form.recipientGstin}
                                  onChange={(e) => {
                                    const val = e.target.value.toUpperCase();
                                    const detectedPos =
                                      extractStateCodeFromGstin(val);
                                    const nextBuyerCode =
                                      detectedPos ||
                                      gstMeta.buyerStateCode ||
                                      "";
                                    setForm((prev) => ({
                                      ...prev,
                                      recipientGstin: val,
                                      ...(detectedPos
                                        ? {
                                            placeOfSupply:
                                              formatPlaceOfSupplyLabel(
                                                detectedPos
                                              ),
                                          }
                                        : {}),
                                      taxMode: resolveAutoTaxMode(
                                        prev.taxMode,
                                        gstMeta.sellerStateCode ||
                                          extractStateCodeFromGstin(
                                            prev.billerGstin
                                          ),
                                        nextBuyerCode
                                      ),
                                    }));
                                    if (detectedPos) {
                                      setGstMeta((prev) => ({
                                        ...prev,
                                        buyerStateCode: detectedPos,
                                      }));
                                    }
                                  }}
                                  className={`w-full px-3 py-1.5 rounded-lg border text-xs font-mono ${
                                    buyerGstinErr
                                      ? "border-rose-400 bg-rose-50/30"
                                      : "border-slate-200"
                                  }`}
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                  Place of Supply (State) *
                                </label>
                                <select
                                  value={gstMeta.buyerStateCode || ""}
                                  onChange={(e) => {
                                    const code = e.target.value;
                                    setGstMeta((prev) => ({
                                      ...prev,
                                      buyerStateCode: code,
                                    }));
                                    setForm((prev) => ({
                                      ...prev,
                                      placeOfSupply:
                                        formatPlaceOfSupplyLabel(code),
                                      taxMode: resolveAutoTaxMode(
                                        prev.taxMode,
                                        gstMeta.sellerStateCode ||
                                          extractStateCodeFromGstin(
                                            prev.billerGstin
                                          ),
                                        code
                                      ),
                                    }));
                                  }}
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                                >
                                  <option value="">
                                    -- Select Place of Supply --
                                  </option>
                                  {INDIAN_GST_STATES.map((st) => (
                                    <option key={st.code} value={st.code}>
                                      {st.code} - {st.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="text-[11px] font-semibold text-slate-600">
                                    Buyer 6-Digit PIN
                                  </label>
                                  {buyerPinErr && (
                                    <span className="text-[9px] font-bold text-rose-600">
                                      Mismatch
                                    </span>
                                  )}
                                </div>
                                <input
                                  type="text"
                                  maxLength={6}
                                  placeholder="e.g. 400051"
                                  value={gstMeta.buyerPinCode || ""}
                                  onChange={(e) =>
                                    setGstMeta((prev) => ({
                                      ...prev,
                                      buyerPinCode: e.target.value.replace(
                                        /\D/g,
                                        ""
                                      ),
                                    }))
                                  }
                                  className={`w-full px-3 py-1.5 rounded-lg border text-xs font-mono ${
                                    buyerPinErr
                                      ? "border-rose-400 bg-rose-50/30"
                                      : "border-slate-200"
                                  }`}
                                />
                              </div>
                            </>
                          )}
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              PO / Reference No.
                            </label>
                            <input
                              type="text"
                              placeholder="PO-2026-104"
                              value={form.poNumber}
                              onChange={(e) =>
                                setForm({ ...form, poNumber: e.target.value })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Buyer Email
                            </label>
                            <input
                              type="email"
                              placeholder="accounts@client.com"
                              value={form.recipientEmail}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  recipientEmail: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Buyer Phone
                            </label>
                            <input
                              type="text"
                              placeholder="+91 98765 43210"
                              value={form.recipientPhone}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  recipientPhone: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Buyer Billing Address *
                          </label>
                          <textarea
                            rows={2}
                            placeholder="Buyer Billing Address *"
                            value={form.recipientAddress}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                recipientAddress: e.target.value,
                              })
                            }
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                        </div>

                        <div className="space-y-1.5 pt-0.5">
                          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={gstMeta.buyerSameAsBilling !== false}
                              onChange={(e) =>
                                setGstMeta((prev) => ({
                                  ...prev,
                                  buyerSameAsBilling: e.target.checked,
                                }))
                              }
                              className="rounded border-slate-300 text-indigo-600"
                            />
                            <span>Shipping Address same as Billing Address</span>
                          </label>
                          {gstMeta.buyerSameAsBilling === false && (
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Buyer Shipping Address
                              </label>
                              <textarea
                                rows={2}
                                placeholder="Buyer Shipping Address (Consignee)"
                                value={gstMeta.buyerShippingAddress || ""}
                                onChange={(e) =>
                                  setGstMeta((prev) => ({
                                    ...prev,
                                    buyerShippingAddress: e.target.value,
                                  }))
                                }
                                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                              />
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Invoice Subject (Optional)
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Monthly Retainer Services - April 2026"
                            value={form.subject}
                            onChange={(e) =>
                              setForm({ ...form, subject: e.target.value })
                            }
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  {builderTab === "ITEMS" && (
                    <>
                      <div
                        className={`grid gap-2.5 items-end ${
                          isGstMode
                            ? "grid-cols-2 sm:grid-cols-5"
                            : "grid-cols-2 sm:grid-cols-4"
                        }`}
                      >
                        {isGstMode && (
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Tax Mode
                            </label>
                            <select
                              value={form.taxMode}
                              onChange={(e) =>
                                setForm({ ...form, taxMode: e.target.value })
                              }
                              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                            >
                              <option value="CGST_SGST">CGST + SGST</option>
                              <option value="IGST">IGST</option>
                              <option value="FLAT">Flat Tax</option>
                              <option value="NONE">No Tax (0%)</option>
                            </select>
                          </div>
                        )}
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Shipping Charges (
                            {form.currency === "INR" ? "₹" : form.currency})
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={form.shippingAmount}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                shippingAmount: e.target.value,
                              })
                            }
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            TDS %
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.1"
                            value={form.tdsPercent}
                            onChange={(e) =>
                              setForm({ ...form, tdsPercent: e.target.value })
                            }
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Amount Paid
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={form.amountPaid}
                            onChange={(e) =>
                              setForm({ ...form, amountPaid: e.target.value })
                            }
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>
                        <label className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer h-[34px]">
                          <input
                            type="checkbox"
                            checked={Boolean(gstMeta.enableRoundOff)}
                            onChange={(e) =>
                              setGstMeta((prev) => ({
                                ...prev,
                                enableRoundOff: e.target.checked,
                              }))
                            }
                            className="rounded border-slate-300 text-indigo-600"
                          />
                          <span>Round-Off</span>
                        </label>
                      </div>

                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-800 uppercase">
                            {isGstMode ? "GST Line Items" : "Line Items"} (
                            {lineItems.length})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setLineItems((prev) => [
                                ...prev,
                                emptyLineItem(prev.length + 1),
                              ])
                            }
                            className="px-3 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Row</span>
                          </button>
                        </div>

                        {lineItems.map((li, idx) => {
                          const calcRow = totals.rows[idx];
                          const hsnErr = isGstMode
                            ? validateHsnSac(li.hsnSac)
                            : null;
                          const unitChoices = GST_UNITS.includes(
                            li.unit.toUpperCase() as (typeof GST_UNITS)[number]
                          )
                            ? GST_UNITS
                            : ([li.unit, ...GST_UNITS] as string[]);
                          const rateChoices = GST_RATES.includes(
                            li.taxPercent as (typeof GST_RATES)[number]
                          )
                            ? GST_RATES
                            : ([li.taxPercent, ...GST_RATES] as number[]);

                          return (
                            <div
                              key={li.id}
                              className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5"
                            >
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="text-[11px] font-semibold text-slate-600">
                                    Item #{idx + 1} Description *
                                  </label>
                                  {lineItems.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLineItems((prev) =>
                                          prev.filter((_, i) => i !== idx)
                                        )
                                      }
                                      title="Remove item"
                                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                                <input
                                  type="text"
                                  placeholder={`Item #${idx + 1} Description *`}
                                  value={li.description}
                                  onChange={(e) =>
                                    setLineItems((prev) =>
                                      prev.map((x, i) =>
                                        i === idx
                                          ? { ...x, description: e.target.value }
                                          : x
                                      )
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                                />
                              </div>

                              <div
                                className={`grid gap-2 ${
                                  isGstMode
                                    ? "grid-cols-2 sm:grid-cols-6"
                                    : "grid-cols-2 sm:grid-cols-4"
                                }`}
                              >
                                {isGstMode && (
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      HSN / SAC (6-digit)
                                    </label>
                                    <input
                                      type="text"
                                      maxLength={8}
                                      placeholder="998314"
                                      value={li.hsnSac}
                                      onChange={(e) =>
                                        setLineItems((prev) =>
                                          prev.map((x, i) =>
                                            i === idx
                                              ? {
                                                  ...x,
                                                  hsnSac:
                                                    e.target.value.replace(
                                                      /\D/g,
                                                      ""
                                                    ),
                                                }
                                              : x
                                          )
                                        )
                                      }
                                      className={`w-full px-2 py-1.5 rounded-lg border bg-white text-xs font-mono ${
                                        hsnErr
                                          ? "border-rose-300"
                                          : "border-slate-200"
                                      }`}
                                    />
                                  </div>
                                )}
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    Qty
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={li.quantity}
                                    onChange={(e) =>
                                      setLineItems((prev) =>
                                        prev.map((x, i) =>
                                          i === idx
                                            ? {
                                                ...x,
                                                quantity: Number(
                                                  e.target.value
                                                ),
                                              }
                                            : x
                                        )
                                      )
                                    }
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    Unit
                                  </label>
                                  <select
                                    value={li.unit}
                                    onChange={(e) =>
                                      setLineItems((prev) =>
                                        prev.map((x, i) =>
                                          i === idx
                                            ? { ...x, unit: e.target.value }
                                            : x
                                        )
                                      )
                                    }
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                                  >
                                    {unitChoices.map((u) => (
                                      <option key={u} value={u}>
                                        {u}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    Rate (
                                    {form.currency === "INR"
                                      ? "₹"
                                      : form.currency}
                                    )
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={li.rate}
                                    onChange={(e) =>
                                      setLineItems((prev) =>
                                        prev.map((x, i) =>
                                          i === idx
                                            ? {
                                                ...x,
                                                rate: Number(e.target.value),
                                              }
                                            : x
                                        )
                                      )
                                    }
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                                  />
                                </div>
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <label className="text-[11px] font-semibold text-slate-600">
                                      Discount
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLineItems((prev) =>
                                          prev.map((x, i) => {
                                            if (i !== idx) return x;
                                            const nextMode =
                                              x.discountMode === "AMOUNT"
                                                ? "PERCENT"
                                                : "AMOUNT";
                                            return {
                                              ...x,
                                              discountMode: nextMode,
                                            };
                                          })
                                        )
                                      }
                                      className="text-[9px] font-bold px-1.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 cursor-pointer"
                                    >
                                      {li.discountMode === "AMOUNT" ? "₹" : "%"}
                                    </button>
                                  </div>
                                  {li.discountMode === "AMOUNT" ? (
                                    <input
                                      type="number"
                                      min="0"
                                      step="any"
                                      value={li.discountAmountInput ?? 0}
                                      onChange={(e) => {
                                        const amt = Math.max(
                                          0,
                                          Number(e.target.value || 0)
                                        );
                                        setLineItems((prev) =>
                                          prev.map((x, i) => {
                                            if (i !== idx) return x;
                                            const gross = x.quantity * x.rate;
                                            const eqPct =
                                              gross > 0
                                                ? Math.min(
                                                    100,
                                                    round2((amt / gross) * 100)
                                                  )
                                                : 0;
                                            return {
                                              ...x,
                                              discountMode: "AMOUNT",
                                              discountAmountInput: amt,
                                              discountPercent: eqPct,
                                            };
                                          })
                                        );
                                      }}
                                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                                    />
                                  ) : (
                                    <input
                                      type="number"
                                      min="0"
                                      max="100"
                                      step="any"
                                      value={li.discountPercent}
                                      onChange={(e) => {
                                        const pct = Math.max(
                                          0,
                                          Math.min(
                                            100,
                                            Number(e.target.value || 0)
                                          )
                                        );
                                        setLineItems((prev) =>
                                          prev.map((x, i) => {
                                            if (i !== idx) return x;
                                            const gross = x.quantity * x.rate;
                                            return {
                                              ...x,
                                              discountMode: "PERCENT",
                                              discountPercent: pct,
                                              discountAmountInput: round2(
                                                (gross * pct) / 100
                                              ),
                                            };
                                          })
                                        );
                                      }}
                                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                                    />
                                  )}
                                </div>
                                {isGstMode && (
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      GST %
                                    </label>
                                    <select
                                      value={li.taxPercent}
                                      onChange={(e) =>
                                        setLineItems((prev) =>
                                          prev.map((x, i) =>
                                            i === idx
                                              ? {
                                                  ...x,
                                                  taxPercent: Number(
                                                    e.target.value
                                                  ),
                                                }
                                              : x
                                          )
                                        )
                                      }
                                      className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                                    >
                                      {rateChoices.map((r) => (
                                        <option key={r} value={r}>
                                          {r}%
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                              </div>

                              {calcRow && (
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70 text-[10.5px] text-slate-600">
                                  <div className="flex flex-wrap items-center gap-3">
                                    <span>
                                      {isGstMode ? "Taxable:" : "Amount:"}{" "}
                                      <strong className="font-mono text-slate-800">
                                        {formatInvoiceMoney(
                                          calcRow.taxableAmount,
                                          form.currency
                                        )}
                                      </strong>
                                    </span>
                                    {isGstMode && form.taxMode === "CGST_SGST" && (
                                      <span>
                                        CGST/SGST ({li.taxPercent / 2}% +{" "}
                                        {li.taxPercent / 2}%):{" "}
                                        <strong className="font-mono">
                                          {formatInvoiceMoney(
                                            calcRow.cgstAmount,
                                            form.currency
                                          )}{" "}
                                          +{" "}
                                          {formatInvoiceMoney(
                                            calcRow.sgstAmount,
                                            form.currency
                                          )}
                                        </strong>
                                      </span>
                                    )}
                                    {isGstMode && form.taxMode === "IGST" && (
                                      <span>
                                        IGST ({li.taxPercent}%):{" "}
                                        <strong className="font-mono">
                                          {formatInvoiceMoney(
                                            calcRow.igstAmount,
                                            form.currency
                                          )}
                                        </strong>
                                      </span>
                                    )}
                                    {isGstMode && hsnErr && (
                                      <span className="text-rose-600 font-semibold">
                                        {hsnErr}
                                      </span>
                                    )}
                                  </div>
                                  <div className="font-bold text-slate-900 font-mono">
                                    Line Total:{" "}
                                    {formatInvoiceMoney(
                                      calcRow.lineTotal,
                                      form.currency
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Live Summary & Indian Amount in Words */}
                      <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-1.5 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-600">Subtotal</span>
                          <span className="font-mono font-semibold">
                            {formatInvoiceMoney(totals.subtotal, form.currency)}
                          </span>
                        </div>
                        {totals.discountTotal > 0 && (
                          <div className="flex justify-between text-emerald-700">
                            <span>Total Discount</span>
                            <span className="font-mono font-semibold">
                              -
                              {formatInvoiceMoney(
                                totals.discountTotal,
                                form.currency
                              )}
                            </span>
                          </div>
                        )}
                        {isGstMode && (
                          <div className="flex justify-between font-semibold">
                            <span className="text-slate-700">
                              Total Taxable Value
                            </span>
                            <span className="font-mono">
                              {formatInvoiceMoney(
                                totals.taxableBase,
                                form.currency
                              )}
                            </span>
                          </div>
                        )}
                        {isGstMode && form.taxMode === "CGST_SGST" && (
                          <>
                            <div className="flex justify-between">
                              <span className="text-slate-600">CGST</span>
                              <span className="font-mono">
                                {formatInvoiceMoney(totals.cgst, form.currency)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-600">SGST</span>
                              <span className="font-mono">
                                {formatInvoiceMoney(totals.sgst, form.currency)}
                              </span>
                            </div>
                          </>
                        )}
                        {isGstMode && form.taxMode === "IGST" && (
                          <div className="flex justify-between">
                            <span className="text-slate-600">IGST</span>
                            <span className="font-mono">
                              {formatInvoiceMoney(totals.igst, form.currency)}
                            </span>
                          </div>
                        )}
                        {isGstMode &&
                          form.taxMode === "FLAT" &&
                          totals.taxTotal > 0 && (
                            <div className="flex justify-between">
                              <span className="text-slate-600">Tax</span>
                              <span className="font-mono">
                                {formatInvoiceMoney(
                                  totals.taxTotal,
                                  form.currency
                                )}
                              </span>
                            </div>
                          )}
                        {totals.shippingAmount > 0 && (
                          <div className="flex justify-between text-slate-600">
                            <span>Shipping Charges</span>
                            <span className="font-mono">
                              +
                              {formatInvoiceMoney(
                                totals.shippingAmount,
                                form.currency
                              )}
                            </span>
                          </div>
                        )}
                        {totals.tdsAmount > 0 && (
                          <div className="flex justify-between text-amber-700">
                            <span>TDS ({form.tdsPercent}%)</span>
                            <span className="font-mono">
                              -
                              {formatInvoiceMoney(
                                totals.tdsAmount,
                                form.currency
                              )}
                            </span>
                          </div>
                        )}
                        {Boolean(gstMeta.enableRoundOff) && (
                          <div className="flex justify-between text-slate-600">
                            <span>Round-Off</span>
                            <span className="font-mono">
                              {totals.roundOff >= 0 ? "+" : ""}
                              {totals.roundOff.toFixed(2)}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between pt-1.5 border-t border-slate-200 font-extrabold text-sm text-slate-900">
                          <span>Grand Total</span>
                          <span className="font-mono text-indigo-700">
                            {formatInvoiceMoney(
                              totals.grandTotal,
                              form.currency
                            )}
                          </span>
                        </div>
                        <div className="pt-1 text-[11px] font-semibold text-slate-700">
                          In Words:{" "}
                          <span className="text-slate-900">
                            {invoiceAmountInWords(
                              totals.grandTotal,
                              form.currency
                            )}
                          </span>
                        </div>
                      </div>
                    </>
                  )}

                  {builderTab === "BANK_NOTES" && (
                    <div className="space-y-4">
                      {/* Section 1: Bank & Payment Details */}
                      <div className="p-3.5 rounded-xl border border-slate-200 space-y-3">
                        <span className="block text-[11px] font-bold uppercase text-slate-500">
                          Bank &amp; Payment Details
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Bank Name
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. HDFC Bank"
                              value={bankDetails.bankName}
                              onChange={(e) =>
                                setBankDetails({
                                  ...bankDetails,
                                  bankName: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Account Holder Name
                            </label>
                            <input
                              type="text"
                              placeholder="Beneficiary / Company Name"
                              value={bankDetails.accountName}
                              onChange={(e) =>
                                setBankDetails({
                                  ...bankDetails,
                                  accountName: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Account Number
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. 50200012345678"
                              value={bankDetails.accountNo}
                              onChange={(e) =>
                                setBankDetails({
                                  ...bankDetails,
                                  accountNo: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              IFSC Code
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. HDFC0000123"
                              value={bankDetails.ifsc}
                              onChange={(e) =>
                                setBankDetails({
                                  ...bankDetails,
                                  ifsc: e.target.value.toUpperCase(),
                                })
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Bank Branch
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. Nariman Point, Mumbai"
                              value={bankDetails.branch}
                              onChange={(e) =>
                                setBankDetails({
                                  ...bankDetails,
                                  branch: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              UPI ID
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. company@hdfcbank"
                              value={bankDetails.upiId}
                              onChange={(e) =>
                                setBankDetails({
                                  ...bankDetails,
                                  upiId: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Section 2: Authorized Signatory, Digital Signature & Official Seal / Stamp */}
                      <InvoiceSignStampControls
                        signatoryName={form.signatoryName}
                        signatoryDesignation={form.signatoryDesignation}
                        signatureUrl={form.signatureUrl || null}
                        stampUrl={form.stampUrl || null}
                        style={styleConfig}
                        disabled={!canWrite}
                        onSignatoryNameChange={(val) =>
                          setForm((prev) => ({
                            ...prev,
                            signatoryName: val,
                          }))
                        }
                        onSignatoryDesignationChange={(val) =>
                          setForm((prev) => ({
                            ...prev,
                            signatoryDesignation: val,
                          }))
                        }
                        onSignatureUrlChange={(url) =>
                          setForm((prev) => ({
                            ...prev,
                            signatureUrl: url || "",
                          }))
                        }
                        onStampUrlChange={(url) =>
                          setForm((prev) => ({
                            ...prev,
                            stampUrl: url || "",
                          }))
                        }
                        onStyleChange={setStyleConfig}
                        onError={setErrorMsg}
                      />

                      {/* Section 3: Notes & Payment Terms */}
                      <div className="p-3.5 rounded-xl border border-slate-200 space-y-3">
                        <span className="block text-[11px] font-bold uppercase text-slate-500">
                          Notes &amp; Payment Terms
                        </span>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Customer Notes / Footer Message
                          </label>
                          <textarea
                            rows={2}
                            placeholder="Thank you for your business!"
                            value={form.notes}
                            onChange={(e) =>
                              setForm({ ...form, notes: e.target.value })
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Payment Terms &amp; Conditions
                          </label>
                          <textarea
                            rows={3}
                            placeholder="1. Payment is due within 15 days of invoice date."
                            value={form.terms}
                            onChange={(e) =>
                              setForm({ ...form, terms: e.target.value })
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {builderTab === "STYLE" && (
                    <InvoiceStyleCustomizer
                      style={{ ...styleConfig, showQrCode: isQrVisible }}
                      onChange={(nextStyle) => {
                        setStyleConfig(nextStyle);
                        const nextShowQr = nextStyle.showQrCode !== false;
                        setGstMeta((prev) =>
                          (prev.showQrCode !== false) === nextShowQr
                            ? prev
                            : { ...prev, showQrCode: nextShowQr }
                        );
                      }}
                    />
                  )}
                </div>

                {errorMsg && (
                  <div className="px-5 py-2 bg-rose-50 text-rose-700 text-xs font-semibold">
                    {errorMsg}
                  </div>
                )}

                <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="text-xs font-bold text-slate-900">
                    Total:{" "}
                    <span className="text-indigo-700 font-mono">
                      {formatInvoiceMoney(totals.grandTotal, form.currency)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        printSheetElement(
                          builderSheetRef.current,
                          liveDraftRecord.invoiceNumber
                        )
                      }
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 shrink-0" />
                      <span>Print A4</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadWorkspaceInvoiceAsPdf(
                          liveDraftRecord,
                          builderSheetRef.current
                        )
                      }
                      className="px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-xs font-bold text-indigo-700 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>PDF</span>
                    </button>
                    {isGstMode && (
                      <button
                        type="button"
                        onClick={() => handleExportIrpJson(liveDraftRecord)}
                        className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-emerald-800 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                        <span>e-Invoice JSON</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowBuilder(false)}
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {saving
                        ? "Saving..."
                        : editing
                        ? "Update Document"
                        : gstMeta.docType === "CRN"
                        ? "Save Credit Note"
                        : isGstMode
                        ? "Save Tax Invoice"
                        : "Save Invoice"}
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Live A4 Preview */}
              <div
                className={`${
                  mobilePane === "PREVIEW" ? "flex" : "hidden"
                } lg:flex lg:col-span-6 bg-slate-200/80 overflow-auto p-4 sm:p-5 justify-center items-start min-h-0`}
              >
                <div className="origin-top scale-[0.65] sm:scale-[0.72] xl:scale-[0.78] mb-[-220px]">
                  <InvoiceSheetPreview
                    invoice={liveDraftRecord}
                    companyTagline={activeTemplate?.companyTagline}
                    companyWebsite={activeTemplate?.companyWebsite}
                    sheetRef={builderSheetRef}
                  />
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewInv && (() => {
        const previewMeta = parseGstMeta(
          previewInv.gstMetaJson,
          previewInv.docType,
          previewInv.taxMode
        );
        const isPreviewGst =
          previewMeta.gstEnabled !== false &&
          String(previewInv.taxMode || "").toUpperCase() !== "NONE";
        return (
        <div className="fixed inset-0 z-[60] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
              <div className="flex items-center gap-2 flex-wrap">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <span>
                      {previewMeta.docType === "CRN"
                        ? "Credit Note"
                        : isPreviewGst
                        ? "Tax Invoice"
                        : "Invoice"}{" "}
                      #{previewInv.invoiceNumber}
                    </span>
                    {!isPreviewGst && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                        No GST
                      </span>
                    )}
                  </h4>
                  <p className="text-xs text-slate-500">
                    {previewInv.billerCompany || previewInv.billerName} →{" "}
                    {previewInv.recipientCompany || previewInv.recipientName}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() =>
                    printSheetElement(
                      previewSheetRef.current,
                      previewInv.invoiceNumber
                    )
                  }
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 shrink-0" />
                  <span>Print A4</span>
                </button>
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() =>
                    downloadWorkspaceInvoiceAsPdf(
                      previewInv,
                      previewSheetRef.current
                    )
                  }
                  className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Download PDF</span>
                </button>
                {isPreviewGst && (
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() => handleExportIrpJson(previewInv)}
                    className="px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Export e-Invoice JSON (v1.1)</span>
                  </button>
                )}
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() =>
                    setMailTarget({ invoice: previewInv, mode: "SEND" })
                  }
                  className="px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  <span>Mail</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewInv(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-slate-200/80 p-6 flex justify-center">
              <InvoiceSheetPreview
                invoice={previewInv}
                companyTagline={previewTemplate?.companyTagline}
                companyWebsite={previewTemplate?.companyWebsite}
                sheetRef={previewSheetRef}
              />
            </div>
          </div>
        </div>
        );
      })()}

      {/* Blocking NIC e-Invoice JSON Validation Errors Modal */}
      {irpBlockedModal && (
        <div className="fixed inset-0 z-[70] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-rose-200 shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto flex flex-col">
            <div className="px-5 py-4 border-b border-rose-100 bg-rose-50 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 text-rose-800">
                <ShieldAlert className="w-5 h-5 text-rose-600" />
                <div>
                  <h4 className="text-sm font-bold">
                    e-Invoice JSON Export Blocked (NIC IRP v1.1)
                  </h4>
                  <p className="text-[11px] text-rose-700">
                    Document #{irpBlockedModal.docNumber} failed pre-export compliance checks
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIrpBlockedModal(null)}
                className="p-1 rounded-lg text-rose-500 hover:bg-rose-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 max-h-[60vh] overflow-y-auto">
              <p className="text-xs text-slate-600">
                Fix the following Rule 46 / NIC IRP v1.1 requirements before downloading the e-Invoice JSON:
              </p>
              <ul className="space-y-1.5">
                {irpBlockedModal.errors.map((err, i) => (
                  <li
                    key={i}
                    className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200 text-xs text-rose-800 font-medium flex items-start gap-2"
                  >
                    <span className="font-bold text-rose-600">{i + 1}.</span>
                    <span>{err}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
              {canWrite && irpBlockedModal.invoice?.id && !showBuilder && (
                <button
                  type="button"
                  onClick={() => {
                    const target = irpBlockedModal.invoice!;
                    setIrpBlockedModal(null);
                    setPreviewInv(null);
                    openEditBuilder(target);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  Edit Document to Fix
                </button>
              )}
              <button
                type="button"
                onClick={() => setIrpBlockedModal(null)}
                className="px-4 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 whitespace-nowrap cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <InvoiceSendMailModal
        invoice={mailTarget?.invoice || null}
        mode={mailTarget?.mode || "SEND"}
        onClose={() => setMailTarget(null)}
        onDispatched={() => loadAll()}
      />
    </div>
  );
}
