"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Building2,
  Check,
  CheckCircle2,
  CopyPlus,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Mail,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { useWorkspaceSession } from "@/components/AppShell";
import {
  canRequestOnRoute,
  canWriteAllOnRoute,
  isAllDataAccess,
} from "@/lib/rbac";
import InfoTooltip from "@/components/InfoTooltip";
import ScrollableTableWrapper from "@/components/ScrollableTableWrapper";
import InvoiceStyleCustomizer from "@/components/InvoiceStyleCustomizer";
import InvoiceSignStampControls from "@/components/InvoiceSignStampControls";
import InvoiceSheetPreview, {
  downloadWorkspaceInvoiceAsPdf,
} from "@/components/InvoiceSheetPreview";
import InvoiceSendMailModal from "@/components/InvoiceSendMailModal";
import {
  calculateInvoiceTotals,
  DEFAULT_INVOICE_STYLE,
  formatInvoiceMoney,
  invoiceAmountInWords,
  type InvoiceBankDetails,
  type InvoiceLineItem,
  type InvoiceRecordData,
  type InvoiceStyleConfig,
} from "@/lib/invoice-studio";
import type { SavedAgencyRecord } from "@/lib/invoice-agencies";
import { extractGstinFromTaxId } from "@/lib/gst-invoice-engine";

interface OrgProfile {
  id?: string;
  isDefault?: boolean;
  brandName?: string | null;
  companyName?: string | null;
  companyTagline?: string | null;
  companyLogo?: string | null;
  companyAddress?: string | null;
  companyEmail?: string | null;
  companyPhone?: string | null;
  companyWebsite?: string | null;
  cinNumber?: string | null;
  companyTaxId?: string | null;
  companyGstin?: string | null;
  companyTan?: string | null;
  companyCin?: string | null;
  companyContacts?: Array<{
    id?: string;
    role?: string;
    name?: string;
    phone?: string;
    email?: string;
  }>;
}

function resolveRecipientOrgFields(org?: OrgProfile | null) {
  const firstContactEmail =
    (org?.companyContacts || []).find((c) => c.email?.trim())?.email?.trim() ||
    "";
  const firstContactPhone =
    (org?.companyContacts || []).find((c) => c.phone?.trim())?.phone?.trim() ||
    "";
  return {
    recipientGstin:
      org?.companyGstin?.trim().toUpperCase() ||
      extractGstinFromTaxId(org?.companyTaxId) ||
      "",
    recipientCin: org?.companyCin?.trim() || org?.cinNumber?.trim() || "",
    recipientEmail: org?.companyEmail?.trim() || firstContactEmail || "",
    recipientPhone: org?.companyPhone?.trim() || firstContactPhone || "",
    recipientAddress: org?.companyAddress?.trim() || "",
  };
}

const FEE_UNITS = [
  "Services",
  "HRS",
  "DAYS",
  "MONTH",
  "NOS",
  "PCS",
  "SET",
  "LOT",
] as const;

const GST_RATES = [0, 5, 12, 18, 28] as const;

const RAISED_BADGES: Record<string, string> = {
  SUBMITTED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  UNDER_REVIEW: "bg-amber-50 text-amber-800 border-amber-200",
  APPROVED: "bg-blue-50 text-blue-700 border-blue-200",
  PAID: "bg-emerald-50 text-emerald-700 border-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
};

function getAgenciesStorageKey(userId?: string | null): string {
  return `samanvay:raise-invoice-agencies:${userId || "default"}`;
}

function getLegacyAgencyProfileStorageKey(userId?: string | null): string {
  return `samanvay:raise-invoice-profile:${userId || "default"}`;
}

function sortAgencies(list: SavedAgencyRecord[]): SavedAgencyRecord[] {
  return [...list].sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
  });
}

function readLocalAgencies(userId?: string | null): SavedAgencyRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getAgenciesStorageKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return sortAgencies(
          parsed.filter((item): item is SavedAgencyRecord =>
            Boolean(item && typeof item === "object" && typeof item.id === "string")
          )
        );
      }
    }
    // Graceful migration fallback from legacy single-profile localStorage key
    const legacyRaw = window.localStorage.getItem(
      getLegacyAgencyProfileStorageKey(userId)
    );
    if (legacyRaw) {
      const p = JSON.parse(legacyRaw);
      if (p && typeof p === "object") {
        const now = new Date().toISOString();
        return [
          {
            id: "local-default",
            ownerUserId: userId || "",
            ownerName: p.billerName || "",
            ownerEmail: p.billerEmail || "",
            label: p.billerCompany || p.billerName || "My Agency",
            isDefault: true,
            billerName: p.billerName || "",
            billerCompany: p.billerCompany || "",
            billerEmail: p.billerEmail || "",
            billerPhone: p.billerPhone || "",
            billerGstin: p.billerGstin || "",
            billerPan: p.billerPan || "",
            billerAddress: p.billerAddress || "",
            billerLogo: p.billerLogo || "",
            bank: {
              bankName: p.bank?.bankName || "",
              accountName: p.bank?.accountName || "",
              accountNo: p.bank?.accountNo || "",
              ifsc: p.bank?.ifsc || "",
              branch: p.bank?.branch || "",
              upiId: p.bank?.upiId || "",
            },
            signatoryName: p.signatoryName || "",
            signatoryDesignation: p.signatoryDesignation || "",
            signatureUrl: p.signatureUrl || "",
            stampUrl: p.stampUrl || "",
            signatureStyleConfig:
              p.signatureStyleConfig && typeof p.signatureStyleConfig === "object"
                ? p.signatureStyleConfig
                : {},
            notes: p.notes || "",
            terms: p.terms || "",
            defaultTdsPercent: p.defaultTdsPercent || "10",
            defaultTaxMode: p.defaultTaxMode || "CGST_SGST",
            createdAt: p.updatedAt || now,
            updatedAt: p.updatedAt || now,
          },
        ];
      }
    }
    return [];
  } catch {
    return [];
  }
}

function writeLocalAgencies(
  userId: string | null | undefined,
  agencies: SavedAgencyRecord[]
) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getAgenciesStorageKey(userId),
      JSON.stringify(agencies)
    );
  } catch {
    // ignore storage quota errors
  }
}

function extractSignatureStyleConfig(
  style: InvoiceStyleConfig
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    showSignatory: style.showSignatory,
    showForCompanyLine: style.showForCompanyLine,
    showSignatoryName: style.showSignatoryName,
    showSignatoryDesignation: style.showSignatoryDesignation,
    showSignatureImage: style.showSignatureImage,
    showStampImage: style.showStampImage,
    activeSignatureId: style.activeSignatureId,
    activeStampId: style.activeStampId,
  };
  for (const [k, v] of Object.entries(style as unknown as Record<string, unknown>)) {
    if (k.startsWith("signature") || k.startsWith("stamp")) {
      out[k] = v;
    }
  }
  return out;
}

const DEFAULT_SIGNATURE_STYLE_CONFIG = extractSignatureStyleConfig(
  DEFAULT_INVOICE_STYLE
) as Partial<InvoiceStyleConfig>;

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

function emptyLineItem(idx = 1): InvoiceLineItem {
  return {
    id: `r-item-${Date.now()}-${idx}`,
    description: "",
    hsnSac: "",
    quantity: 1,
    unit: "Services",
    rate: 0,
    discountPercent: 0,
    taxPercent: 18,
  };
}

export default function RaiseInvoicePanel() {
  const {
    user,
    isFullAccess,
    moduleAccess,
    organizations: sessionOrgs,
    activeOrganizationId,
    formatDate,
  } = useWorkspaceSession();
  const subAccess =
    moduleAccess["invoices:raise-invoice"] || moduleAccess.invoices || "NONE";
  const canCreate = isFullAccess || canRequestOnRoute(subAccess);
  const canSeeAll = isFullAccess || isAllDataAccess(subAccess);
  const canManageAll = isFullAccess || canWriteAllOnRoute(subAccess);

  const [invoices, setInvoices] = useState<InvoiceRecordData[]>([]);
  const [orgProfile, setOrgProfile] = useState<OrgProfile | null>(null);
  const [organizations, setOrganizations] = useState<OrgProfile[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<string>("");
  const effectiveOrgs: OrgProfile[] = useMemo(
    () =>
      organizations.length > 0
        ? organizations
        : (sessionOrgs as unknown as OrgProfile[]),
    [organizations, sessionOrgs]
  );
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [mobilePane, setMobilePane] = useState<"EDIT" | "PREVIEW">("EDIT");
  const [sourceMode, setSourceMode] = useState<"BUILDER" | "UPLOAD">("BUILDER");
  const [builderTab, setBuilderTab] = useState<
    "DETAILS" | "ITEMS" | "BANK_SIGN" | "MEGA_DESIGN"
  >("DETAILS");
  const [saving, setSaving] = useState(false);
  const [myAgencies, setMyAgencies] = useState<SavedAgencyRecord[]>([]);
  const [selectedAgencyId, setSelectedAgencyId] = useState<string>("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSavedBadge, setProfileSavedBadge] = useState("");
  const profileBadgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  const [form, setForm] = useState({
    invoiceNumber: "",
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
    currency: "INR",
    billerName: "",
    billerCompany: "",
    billerEmail: "",
    billerPhone: "",
    billerAddress: "",
    billerGstin: "",
    billerCin: "",
    billerPan: "",
    billerLogo: "",
    recipientName: "Accounts Payable",
    recipientCompany: "",
    recipientEmail: "",
    recipientPhone: "",
    recipientAddress: "",
    recipientGstin: "",
    recipientCin: "",
    placeOfSupply: "",
    poNumber: "",
    subject: "Professional / Consulting Fee Invoice",
    taxMode: "CGST_SGST",
    shippingAmount: "0",
    tdsPercent: "10",
    uploadGrandTotal: "0",
    signatoryName: "",
    signatoryDesignation: "Vendor / Authorized Signatory",
    signatureUrl: "",
    stampUrl: "",
    terms: "Payment requested within 15 days via NEFT/IMPS/UPI.",
    notes: "",
    uploadedFileName: "",
    uploadedMimeType: "",
    uploadedFileDataUrl: "",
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
    documentHeading: "FEE / SERVICE INVOICE",
  });

  const [previewInv, setPreviewInv] = useState<InvoiceRecordData | null>(null);
  const previewSheetRef = useRef<HTMLDivElement>(null);
  const [mailTarget, setMailTarget] = useState<{
    invoice: InvoiceRecordData;
    mode: "SEND" | "REMINDER";
  } | null>(null);

  const hasLoadedOnceRef = useRef(false);

  const loadRaised = useCallback(async () => {
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/invoices?kind=RAISED");
      if (res.ok) {
        const d = await res.json();
        setInvoices(d.invoices || []);
        if (d.orgProfile) setOrgProfile(d.orgProfile);
        if (Array.isArray(d.organizations) && d.organizations.length > 0) {
          setOrganizations(d.organizations);
        }
      }
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
    }
  }, []);

  const loadMyAgencies = useCallback(async (): Promise<SavedAgencyRecord[]> => {
    if (!canCreate) return [];
    try {
      const res = await fetch("/api/invoices/agencies?scope=mine");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.agencies)) {
          const list = sortAgencies(data.agencies as SavedAgencyRecord[]);
          setMyAgencies(list);
          writeLocalAgencies(user?.id, list);
          return list;
        }
      }
    } catch {
      // fall through to localStorage fallback
    }
    const local = readLocalAgencies(user?.id);
    if (local.length > 0) {
      setMyAgencies(local);
      return local;
    }
    return [];
  }, [canCreate, user?.id]);

  useEffect(() => {
    loadRaised();
    loadMyAgencies();
    const onRefresh = () => {
      loadRaised();
      loadMyAgencies();
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
      if (profileBadgeTimerRef.current) {
        clearTimeout(profileBadgeTimerRef.current);
      }
    };
  }, [loadRaised, loadMyAgencies]);

  const builderTotals = useMemo(
    () =>
      calculateInvoiceTotals({
        items: lineItems,
        taxMode: form.taxMode,
        shippingAmount: Number(form.shippingAmount || 0),
        tdsPercent: Number(form.tdsPercent || 0),
        amountPaid: 0,
      }),
    [lineItems, form.taxMode, form.shippingAmount, form.tdsPercent]
  );

  function applyAgencyToForm(agency: SavedAgencyRecord | null) {
    const savedBank = agency?.bank;
    const savedSigStyle =
      agency?.signatureStyleConfig &&
      typeof agency.signatureStyleConfig === "object"
        ? (agency.signatureStyleConfig as Partial<InvoiceStyleConfig>)
        : {};

    setForm((prev) => ({
      ...prev,
      billerName: agency?.billerName || user?.name || "",
      billerCompany:
        agency?.billerCompany ||
        (!agency && user?.name ? `${user.name} Consultancy` : ""),
      billerEmail: agency?.billerEmail || user?.email || "",
      billerPhone: agency?.billerPhone || "",
      billerAddress: agency?.billerAddress || "",
      billerGstin: agency?.billerGstin || "",
      billerPan: agency?.billerPan || "",
      billerLogo: agency?.billerLogo || "",
      taxMode: agency?.defaultTaxMode || "CGST_SGST",
      tdsPercent: agency?.defaultTdsPercent || "10",
      signatoryName:
        agency?.signatoryName || user?.name || "Authorized Signatory",
      signatoryDesignation:
        agency?.signatoryDesignation || user?.role || "Service Provider",
      signatureUrl: agency?.signatureUrl || "",
      stampUrl: agency?.stampUrl || "",
      terms:
        agency?.terms ||
        "Please remit payment within 15 days to the bank account listed above.",
      notes: agency?.notes || "Thank you for the engagement.",
    }));

    setBankDetails({
      bankName: savedBank?.bankName || "",
      accountName:
        savedBank?.accountName || agency?.billerName || user?.name || "",
      accountNo: savedBank?.accountNo || "",
      ifsc: savedBank?.ifsc || "",
      branch: savedBank?.branch || "",
      upiId: savedBank?.upiId || "",
    });

    setStyleConfig((prev) => ({
      ...prev,
      ...DEFAULT_SIGNATURE_STYLE_CONFIG,
      ...savedSigStyle,
    }));
  }

  function handleSelectAgency(nextAgencyId: string) {
    setSelectedAgencyId(nextAgencyId);
    setProfileSavedBadge("");
    if (!nextAgencyId) {
      applyAgencyToForm(null);
      return;
    }
    const picked = myAgencies.find((a) => a.id === nextAgencyId) || null;
    applyAgencyToForm(picked);
  }

  function openRaiseModal(mode: "BUILDER" | "UPLOAD") {
    setSourceMode(mode);
    setBuilderTab("DETAILS");
    setMobilePane("EDIT");
    setErrorMsg("");
    setProfileSavedBadge("");
    const pickedOrg =
      effectiveOrgs.find(
        (o) => o.id === (orgProfile?.id || activeOrganizationId)
      ) ||
      orgProfile ||
      effectiveOrgs[0];
    setSelectedOrgId(pickedOrg?.id || activeOrganizationId || "default");

    const availableAgencies =
      myAgencies.length > 0 ? myAgencies : readLocalAgencies(user?.id);
    const defaultAgency =
      availableAgencies.find((a) => a.isDefault) ||
      availableAgencies[0] ||
      null;
    setSelectedAgencyId(defaultAgency?.id || "");

    const savedBank = defaultAgency?.bank;
    const savedSigStyle =
      defaultAgency?.signatureStyleConfig &&
      typeof defaultAgency.signatureStyleConfig === "object"
        ? (defaultAgency.signatureStyleConfig as Partial<InvoiceStyleConfig>)
        : {};

    const pickedOrgFields = resolveRecipientOrgFields(pickedOrg);

    setForm({
      invoiceNumber: "",
      issueDate: new Date().toISOString().slice(0, 10),
      dueDate: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
      currency: "INR",
      billerName: defaultAgency?.billerName || user?.name || "",
      billerCompany:
        defaultAgency?.billerCompany ||
        (user?.name ? `${user.name} Consultancy` : ""),
      billerEmail: defaultAgency?.billerEmail || user?.email || "",
      billerPhone: defaultAgency?.billerPhone || "",
      billerAddress: defaultAgency?.billerAddress || "",
      billerGstin: defaultAgency?.billerGstin || "",
      billerCin: "",
      billerPan: defaultAgency?.billerPan || "",
      billerLogo: defaultAgency?.billerLogo || "",
      recipientName: "Accounts Payable Department",
      recipientCompany:
        pickedOrg?.companyName || "Samanvay Unified Operations",
      recipientEmail: pickedOrgFields.recipientEmail || "accounts@samanvay.in",
      recipientPhone: pickedOrgFields.recipientPhone,
      recipientAddress: pickedOrgFields.recipientAddress,
      recipientGstin: pickedOrgFields.recipientGstin,
      recipientCin: pickedOrgFields.recipientCin,
      placeOfSupply: "",
      poNumber: "",
      subject: "Retainer / Service Fee Charge to Organization",
      taxMode: defaultAgency?.defaultTaxMode || "CGST_SGST",
      shippingAmount: "0",
      tdsPercent: defaultAgency?.defaultTdsPercent || "10",
      uploadGrandTotal: "0",
      signatoryName:
        defaultAgency?.signatoryName || user?.name || "Authorized Signatory",
      signatoryDesignation:
        defaultAgency?.signatoryDesignation || user?.role || "Service Provider",
      signatureUrl: defaultAgency?.signatureUrl || "",
      stampUrl: defaultAgency?.stampUrl || "",
      terms:
        defaultAgency?.terms ||
        "Please remit payment within 15 days to the bank account listed above.",
      notes: defaultAgency?.notes || "Thank you for the engagement.",
      uploadedFileName: "",
      uploadedMimeType: "",
      uploadedFileDataUrl: "",
    });
    setBankDetails({
      bankName: savedBank?.bankName || "",
      accountName:
        savedBank?.accountName ||
        defaultAgency?.billerName ||
        user?.name ||
        "",
      accountNo: savedBank?.accountNo || "",
      ifsc: savedBank?.ifsc || "",
      branch: savedBank?.branch || "",
      upiId: savedBank?.upiId || "",
    });
    setStyleConfig({
      ...DEFAULT_INVOICE_STYLE,
      documentHeading: "SERVICE / FEE INVOICE",
      layoutPreset: "MODERN_STRIPE",
      primaryColor: "#0f766e",
      accentColor: "#10b981",
      headerBgColor: "#ecfdf5",
      headerTextColor: "#064e3b",
      tableHeaderBg: "#0f172a",
      ...DEFAULT_SIGNATURE_STYLE_CONFIG,
      ...savedSigStyle,
    });
    setLineItems([emptyLineItem(1)]);
    setShowModal(true);
  }

  function showSavedAgencyBadge(text: string) {
    setProfileSavedBadge(text);
    if (profileBadgeTimerRef.current) {
      clearTimeout(profileBadgeTimerRef.current);
    }
    profileBadgeTimerRef.current = setTimeout(() => {
      setProfileSavedBadge("");
    }, 3000);
  }

  async function handleSaveAgencyProfile(saveAsNew = false) {
    if (!canCreate) return;
    setSavingProfile(true);
    setErrorMsg("");

    const existingAgency = !saveAsNew
      ? myAgencies.find((a) => a.id === selectedAgencyId) || null
      : null;
    const isPatch = Boolean(
      !saveAsNew && selectedAgencyId && !selectedAgencyId.startsWith("local-")
    );
    const derivedLabel =
      (isPatch && existingAgency?.label) ||
      form.billerCompany.trim() ||
      form.billerName.trim() ||
      "My Agency";

    const payload = {
      label: derivedLabel,
      billerName: form.billerName,
      billerCompany: form.billerCompany,
      billerEmail: form.billerEmail,
      billerPhone: form.billerPhone,
      billerGstin: form.billerGstin,
      billerPan: form.billerPan,
      billerAddress: form.billerAddress,
      billerLogo: form.billerLogo,
      bank: { ...bankDetails },
      signatoryName: form.signatoryName,
      signatoryDesignation: form.signatoryDesignation,
      signatureUrl: form.signatureUrl,
      stampUrl: form.stampUrl,
      signatureStyleConfig: extractSignatureStyleConfig(styleConfig),
      notes: form.notes,
      terms: form.terms,
      defaultTdsPercent: form.tdsPercent,
      defaultTaxMode: form.taxMode,
    };

    const buildLocalFallbackRecord = (): SavedAgencyRecord => {
      const now = new Date().toISOString();
      return {
        id:
          !saveAsNew && selectedAgencyId
            ? selectedAgencyId
            : `local-${Date.now()}`,
        ownerUserId: user?.id || "",
        ownerName: user?.name || form.billerName || "",
        ownerEmail: user?.email || form.billerEmail || "",
        isDefault:
          existingAgency?.isDefault ?? myAgencies.length === 0,
        createdAt: existingAgency?.createdAt || now,
        updatedAt: now,
        ...payload,
      };
    };

    const upsertIntoState = (saved: SavedAgencyRecord) => {
      setMyAgencies((prev) => {
        const exists = prev.some((a) => a.id === saved.id);
        const mapped = exists
          ? prev.map((a) =>
              a.id === saved.id
                ? saved
                : saved.isDefault
                ? { ...a, isDefault: false }
                : a
            )
          : [
              ...(saved.isDefault
                ? prev.map((a) => ({ ...a, isDefault: false }))
                : prev),
              saved,
            ];
        const sorted = sortAgencies(mapped);
        writeLocalAgencies(user?.id, sorted);
        return sorted;
      });
      setSelectedAgencyId(saved.id);
    };

    try {
      const endpoint = isPatch
        ? `/api/invoices/agencies/${selectedAgencyId}`
        : "/api/invoices/agencies";
      const method = isPatch ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json();
        const saved = (data?.agency || buildLocalFallbackRecord()) as SavedAgencyRecord;
        upsertIntoState(saved);
        showSavedAgencyBadge(isPatch ? "Updated" : "Saved");
      } else {
        const errData = await res.json().catch(() => null);
        if (res.status === 403) {
          setErrorMsg(
            errData?.error || "You do not have permission to save agency details."
          );
          return;
        }
        // Fallback to localStorage if API returns an error
        upsertIntoState(buildLocalFallbackRecord());
        showSavedAgencyBadge(isPatch ? "Updated" : "Saved");
      }
    } catch {
      upsertIntoState(buildLocalFallbackRecord());
      showSavedAgencyBadge(isPatch ? "Updated" : "Saved");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleUploadFileSelect(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      setErrorMsg("Uploaded invoice file must be under 12MB.");
      return;
    }
    const dataUrl = await fileToDataUrl(file);
    setForm((prev) => ({
      ...prev,
      uploadedFileName: file.name,
      uploadedMimeType:
        file.type ||
        (file.name.toLowerCase().endsWith(".pdf")
          ? "application/pdf"
          : "image/jpeg"),
      uploadedFileDataUrl: dataUrl,
    }));
  }

  async function handleSubmitRaised(e: React.FormEvent) {
    e.preventDefault();
    if (sourceMode === "UPLOAD" && !form.uploadedFileDataUrl) {
      setErrorMsg("Please upload a PDF or JPG/PNG invoice file.");
      return;
    }
    setSaving(true);
    setErrorMsg("");
    try {
      const grandTotal =
        sourceMode === "UPLOAD"
          ? Math.max(0, Number(form.uploadGrandTotal || 0))
          : builderTotals.grandTotal;

      const payload = {
        kind: "RAISED",
        invoiceNumber: form.invoiceNumber,
        invoicePrefix: `RAISE/${new Date().getFullYear()}/`,
        status: "SUBMITTED",
        issueDate: form.issueDate,
        dueDate: form.dueDate || null,
        currency: form.currency,
        billerName: form.billerName || user?.name || "Vendor",
        billerCompany: form.billerCompany,
        billerEmail: form.billerEmail,
        billerPhone: form.billerPhone,
        billerAddress: form.billerAddress,
        billerGstin: form.billerGstin,
        billerCin: form.billerCin,
        billerPan: form.billerPan,
        billerLogo: form.billerLogo,
        recipientName: form.recipientName || "Accounts Payable",
        recipientCompany: form.recipientCompany,
        recipientEmail: form.recipientEmail,
        recipientPhone: form.recipientPhone,
        recipientAddress: form.recipientAddress,
        recipientGstin: form.recipientGstin,
        recipientCin: form.recipientCin,
        placeOfSupply: form.placeOfSupply,
        poNumber: form.poNumber,
        subject: form.subject,
        lineItemsJson:
          sourceMode === "BUILDER" ? JSON.stringify(lineItems) : "[]",
        subtotal:
          sourceMode === "UPLOAD" ? grandTotal : builderTotals.subtotal,
        discountTotal:
          sourceMode === "UPLOAD" ? 0 : builderTotals.discountTotal,
        taxMode: form.taxMode,
        taxTotal: sourceMode === "UPLOAD" ? 0 : builderTotals.taxTotal,
        shippingAmount:
          sourceMode === "UPLOAD" ? 0 : builderTotals.shippingAmount,
        tdsPercent:
          sourceMode === "UPLOAD" ? 0 : Number(form.tdsPercent || 0),
        tdsAmount: sourceMode === "UPLOAD" ? 0 : builderTotals.tdsAmount,
        grandTotal,
        amountPaid: 0,
        bankDetailsJson: JSON.stringify(bankDetails),
        signatoryName: form.signatoryName,
        signatoryDesignation: form.signatoryDesignation,
        signatureUrl: form.signatureUrl,
        stampUrl: form.stampUrl,
        terms: form.terms,
        notes: form.notes,
        styleConfigJson: JSON.stringify(styleConfig),
        sourceMode,
        uploadedFileName: form.uploadedFileName || null,
        uploadedMimeType: form.uploadedMimeType || null,
        uploadedFileDataUrl: form.uploadedFileDataUrl || null,
      };

      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to raise invoice.");
        return;
      }
      setShowModal(false);
      setNotice(
        `Invoice #${data.invoice.invoiceNumber} raised on ${
          form.recipientCompany || "Organization"
        } successfully.`
      );
      await loadRaised();
    } finally {
      setSaving(false);
    }
  }

  async function handleAdminStatus(inv: InvoiceRecordData, status: string) {
    if (!inv.id) return;
    const res = await fetch(`/api/invoices/${inv.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        ...(status === "PAID" ? { amountPaid: inv.grandTotal } : {}),
      }),
    });
    if (res.ok) {
      setNotice(`Marked raised invoice #${inv.invoiceNumber} as ${status}.`);
      await loadRaised();
    }
  }

  async function handleDeleteRaised(inv: InvoiceRecordData) {
    if (!inv.id || !confirm(`Delete raised invoice #${inv.invoiceNumber}?`))
      return;
    const res = await fetch(`/api/invoices/${inv.id}`, { method: "DELETE" });
    if (res.ok) {
      await loadRaised();
    }
  }

  const filtered = useMemo(() => {
    return invoices.filter((inv) => {
      if (statusFilter !== "ALL" && inv.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = [
          inv.invoiceNumber,
          inv.billerCompany || inv.billerName,
          inv.createdByName || "",
          inv.subject || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [invoices, statusFilter, search]);

  const livePreviewRecord: InvoiceRecordData = {
    kind: "RAISED",
    invoiceNumber: form.invoiceNumber || "RAISE/PREVIEW",
    status: "SUBMITTED",
    issueDate: form.issueDate,
    dueDate: form.dueDate || null,
    currency: form.currency,
    billerName: form.billerName || "Raising Party",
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
    placeOfSupply: form.placeOfSupply,
    poNumber: form.poNumber,
    subject: form.subject,
    lineItemsJson: JSON.stringify(lineItems),
    subtotal: builderTotals.subtotal,
    discountTotal: builderTotals.discountTotal,
    taxMode: form.taxMode,
    taxTotal: builderTotals.taxTotal,
    shippingAmount: builderTotals.shippingAmount,
    tdsPercent: Number(form.tdsPercent || 0),
    tdsAmount: builderTotals.tdsAmount,
    grandTotal: builderTotals.grandTotal,
    amountPaid: 0,
    bankDetailsJson: JSON.stringify(bankDetails),
    signatoryName: form.signatoryName,
    signatoryDesignation: form.signatoryDesignation,
    signatureUrl: form.signatureUrl,
    stampUrl: form.stampUrl,
    terms: form.terms,
    notes: form.notes,
    styleConfigJson: JSON.stringify(styleConfig),
    sourceMode: "BUILDER",
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Raise Invoice on Organization
            </h2>
            <InfoTooltip content="Submit fee, retainer, or service invoices TO the organization via PDF/JPG upload or Mega-Customizable Builder. Limited roles see their own submissions; Admin & Manager review all raised invoices." />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {canSeeAll
              ? "Review, approve, download PDF, email & track all invoices raised onto your organization"
              : "Upload PDF/JPG or design custom invoices to charge fees to the organization — downloads in PDF only"}
          </p>
        </div>

        {canCreate && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-ro-keep="true"
              onClick={() => openRaiseModal("UPLOAD")}
              className="h-8 px-3.5 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>Upload PDF / JPG Invoice</span>
            </button>
            <button
              type="button"
              data-ro-keep="true"
              onClick={() => openRaiseModal("BUILDER")}
              className="h-8 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Raise Invoice (Mega Builder)</span>
            </button>
          </div>
        )}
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

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search raised invoice #, submitter, company, subject..."
            className="w-full h-8 pl-9 pr-3.5 rounded-xl border border-slate-200 bg-white text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-8 py-0 px-3 min-w-0 max-w-full truncate whitespace-nowrap rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 shrink-0"
        >
          <option value="ALL">All Statuses</option>
          <option value="SUBMITTED">SUBMITTED</option>
          <option value="APPROVED">APPROVED</option>
          <option value="PAID">PAID</option>
          <option value="REJECTED">REJECTED</option>
        </select>
      </div>

      {/* Raised Invoice History */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-500">
            Loading raised invoice history...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">
              No raised invoices yet
            </p>
            <p className="text-xs text-slate-500">
              Raise an invoice on the organization by uploading a PDF/JPG or using the Mega Builder.
            </p>
          </div>
        ) : (
          <ScrollableTableWrapper>
            <table className="w-full min-w-[860px] text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500 whitespace-nowrap">
                  <th className="py-3 px-4 sticky left-0 z-20 bg-slate-50 border-r border-slate-200/70 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]">
                    Invoice # &amp; Source
                  </th>
                  <th className="py-3 px-4">Raised By (Biller)</th>
                  <th className="py-3 px-4">Charged To (Org)</th>
                  <th className="py-3 px-4">Dates</th>
                  <th className="py-3 px-4 text-right">Total Fee</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((inv) => (
                  <tr key={inv.id} className="group hover:bg-slate-50/70">
                    <td className="py-3 px-4 sticky left-0 z-10 bg-white group-hover:bg-slate-50 border-r border-slate-100 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.06)]">
                      <div className="font-mono font-bold text-slate-900 whitespace-nowrap">
                        {inv.invoiceNumber}
                      </div>
                      <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-slate-600 whitespace-nowrap">
                        {inv.sourceMode === "UPLOAD"
                          ? `Upload: ${inv.uploadedFileName || "File"}`
                          : "Custom Builder"}
                      </span>
                    </td>
                    <td className="py-3 px-4 min-w-[150px]">
                      <div className="font-semibold text-slate-900">
                        {inv.billerCompany || inv.billerName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {inv.createdByName || inv.billerName}
                        {inv.createdByRole ? ` (${inv.createdByRole})` : ""}
                      </div>
                    </td>
                    <td className="py-3 px-4 min-w-[150px]">
                      <div className="font-semibold text-slate-800">
                        {inv.recipientCompany || inv.recipientName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {inv.subject || inv.recipientEmail || "—"}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      <div>Date: {formatDate(inv.issueDate)}</div>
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
                          {inv.reminderCount} reminder(s)
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${
                            RAISED_BADGES[inv.status] || RAISED_BADGES.SUBMITTED
                          }`}
                        >
                          {inv.status}
                        </span>
                        {canManageAll && inv.status === "SUBMITTED" && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAdminStatus(inv, "APPROVED")}
                              title="Approve Invoice"
                              className="p-1 rounded hover:bg-blue-50 text-blue-600 cursor-pointer shrink-0"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAdminStatus(inv, "REJECTED")}
                              title="Reject Invoice"
                              className="p-1 rounded hover:bg-rose-50 text-rose-600 cursor-pointer shrink-0"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {canManageAll &&
                          (inv.status === "APPROVED" ||
                            inv.status === "SUBMITTED") && (
                            <button
                              type="button"
                              onClick={() => handleAdminStatus(inv, "PAID")}
                              title="Mark Paid"
                              className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Mark Paid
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
                          title="Preview"
                          className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 shrink-0 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          data-ro-keep="true"
                          onClick={() => downloadWorkspaceInvoiceAsPdf(inv)}
                          title="Download Strictly as PDF"
                          className="h-7 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 shrink-0" />
                          <span>PDF</span>
                        </button>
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
                          title="Remind Organization"
                          className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-amber-200 bg-amber-50/70 hover:bg-amber-100 text-amber-700 shrink-0 cursor-pointer"
                        >
                          <Bell className="w-3.5 h-3.5" />
                        </button>
                        {(canManageAll ||
                          (canCreate && inv.status === "SUBMITTED")) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRaised(inv)}
                            title="Delete"
                            className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollableTableWrapper>
        )}
      </div>

      {/* Raise Invoice Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-[1400px] h-[94vh] flex flex-col overflow-hidden">
            <div className="px-6 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Raise Invoice on Organization
                </h3>
                <p className="text-xs text-slate-500">
                  This invoice is billed TO {form.recipientCompany || "the organization"} to charge your fees
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex p-1 rounded-xl bg-slate-200/80 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setSourceMode("BUILDER")}
                    className={`px-3 py-1 rounded-lg whitespace-nowrap cursor-pointer ${
                      sourceMode === "BUILDER"
                        ? "bg-white text-indigo-700 shadow-2xs"
                        : "text-slate-600"
                    }`}
                  >
                    Mega Invoice Builder
                  </button>
                  <button
                    type="button"
                    onClick={() => setSourceMode("UPLOAD")}
                    className={`px-3 py-1 rounded-lg whitespace-nowrap cursor-pointer ${
                      sourceMode === "UPLOAD"
                        ? "bg-white text-indigo-700 shadow-2xs"
                        : "text-slate-600"
                    }`}
                  >
                    Upload PDF / JPG / PNG
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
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
              onSubmit={handleSubmitRaised}
              className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden"
            >
              {/* Left Inputs */}
              <div
                className={`${
                  mobilePane === "EDIT" ? "flex" : "hidden"
                } lg:flex lg:col-span-6 lg:border-r border-slate-200 flex-col overflow-hidden bg-white min-h-0`}
              >
                {sourceMode === "BUILDER" && (
                  <div className="p-2.5 border-b border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-50 shrink-0">
                    {[
                      { id: "DETAILS" as const, label: "1. Your Details" },
                      { id: "ITEMS" as const, label: "2. Fees & Tax" },
                      { id: "BANK_SIGN" as const, label: "3. Bank & Sign" },
                      { id: "MEGA_DESIGN" as const, label: "4. Mega Design" },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setBuilderTab(t.id)}
                        className={`py-2 px-2 rounded-xl text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                          builderTab === t.id
                            ? "bg-indigo-600 text-white"
                            : "bg-white border border-slate-200 text-slate-700"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                  {(sourceMode === "UPLOAD" || builderTab === "DETAILS") && (
                    <>
                      {sourceMode === "UPLOAD" && (
                        <div className="p-4 rounded-xl border-2 border-dashed border-teal-300 bg-teal-50/40 space-y-3">
                          <div className="flex items-center justify-between">
                            <div>
                              <div className="text-xs font-bold text-teal-900">
                                Upload Your Invoice (PDF, JPG, or PNG)
                              </div>
                              <p className="text-[11px] text-teal-700">
                                Any uploaded image invoice is automatically converted into an A4 PDF upon download.
                              </p>
                            </div>
                          </div>
                          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer">
                            <Upload className="w-4 h-4" />
                            <span>
                              {form.uploadedFileName
                                ? `Selected: ${form.uploadedFileName}`
                                : "Choose PDF / Image File"}
                            </span>
                            <input
                              type="file"
                              accept=".pdf,application/pdf,image/jpeg,image/png,image/webp"
                              onChange={handleUploadFileSelect}
                              className="hidden"
                            />
                          </label>
                          <div>
                            <label className="block text-[11px] font-semibold text-teal-900 mb-1">
                              Invoice Total Amount ({form.currency}) *
                            </label>
                            <input
                              required
                              type="number"
                              min="0"
                              step="0.01"
                              value={form.uploadGrandTotal}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  uploadGrandTotal: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 rounded-xl border border-teal-200 bg-white text-sm font-bold"
                            />
                          </div>
                        </div>
                      )}

                      {sourceMode === "BUILDER" && (
                        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70">
                          <span className="text-[11px] font-bold uppercase text-slate-500">
                            Invoice Metadata &amp; QR Code
                          </span>
                          <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer whitespace-nowrap shrink-0">
                            <span>Show QR Code:</span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={styleConfig.showQrCode !== false}
                              onClick={() =>
                                setStyleConfig((prev) => ({
                                  ...prev,
                                  showQrCode: prev.showQrCode === false,
                                }))
                              }
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                                styleConfig.showQrCode !== false
                                  ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                                  : "bg-slate-100 text-slate-600 border-slate-200"
                              }`}
                            >
                              {styleConfig.showQrCode !== false ? "On" : "Off"}
                            </button>
                          </label>
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Invoice No
                          </label>
                          <input
                            type="text"
                            value={form.invoiceNumber}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                invoiceNumber: e.target.value,
                              })
                            }
                            placeholder="Auto if blank"
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Issue Date *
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
                            Currency
                          </label>
                          <select
                            value={form.currency}
                            onChange={(e) =>
                              setForm({ ...form, currency: e.target.value })
                            }
                            className="w-full min-w-0 max-w-full truncate whitespace-nowrap px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                          >
                            <option value="INR">INR (₹)</option>
                            <option value="USD">USD ($)</option>
                            <option value="EUR">EUR (€)</option>
                          </select>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl border border-slate-200 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[11px] font-bold uppercase text-slate-500">
                            Raised By (Your / Agency Details)
                          </div>
                          {canCreate && profileSavedBadge && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold whitespace-nowrap">
                              <Check className="w-3 h-3 shrink-0" />
                              <span>{profileSavedBadge}</span>
                            </span>
                          )}
                        </div>
                        {canCreate && (
                          <div className="p-2.5 rounded-xl bg-indigo-50/60 border border-indigo-100 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-900 whitespace-nowrap">
                                <Building2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                <span>Saved Agency Profile</span>
                              </span>
                              <Link
                                href="/invoices?tab=agencies"
                                onClick={() => setShowModal(false)}
                                className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline whitespace-nowrap shrink-0"
                              >
                                Manage Agencies →
                              </Link>
                            </div>
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                              <select
                                data-ro-keep="true"
                                aria-label="Saved Agency Profile"
                                value={selectedAgencyId}
                                onChange={(e) =>
                                  handleSelectAgency(e.target.value)
                                }
                                className="h-9 py-0 w-full min-w-0 max-w-full flex-1 px-2.5 rounded-lg border border-indigo-200 bg-white text-xs font-semibold text-slate-800 truncate whitespace-nowrap"
                              >
                                {myAgencies.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {a.label || a.billerCompany || a.billerName}
                                    {a.isDefault ? " (Default)" : ""}
                                  </option>
                                ))}
                                <option value="">+ New / Unsaved Agency</option>
                              </select>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  data-ro-keep="true"
                                  disabled={savingProfile}
                                  onClick={() => handleSaveAgencyProfile(false)}
                                  className="h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                                >
                                  <Save className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    {savingProfile
                                      ? "Saving..."
                                      : "Save Agency Details"}
                                  </span>
                                </button>
                                {selectedAgencyId && (
                                  <button
                                    type="button"
                                    data-ro-keep="true"
                                    disabled={savingProfile}
                                    onClick={() =>
                                      handleSaveAgencyProfile(true)
                                    }
                                    className="h-9 px-2.5 rounded-lg bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-700 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                                  >
                                    <CopyPlus className="w-3.5 h-3.5 shrink-0" />
                                    <span>Save as New</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Your Name *
                            </label>
                            <input
                              required
                              type="text"
                              placeholder="Your full name"
                              value={form.billerName}
                              onChange={(e) =>
                                setForm({ ...form, billerName: e.target.value })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Agency / Firm Name
                            </label>
                            <input
                              type="text"
                              placeholder="Firm / Practice / Agency Name"
                              value={form.billerCompany}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  billerCompany: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Email Address
                            </label>
                            <input
                              type="email"
                              placeholder="name@agency.com"
                              value={form.billerEmail}
                              onChange={(e) =>
                                setForm({ ...form, billerEmail: e.target.value })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Phone Number
                            </label>
                            <input
                              type="text"
                              placeholder="+91 98765 43210"
                              value={form.billerPhone}
                              onChange={(e) =>
                                setForm({ ...form, billerPhone: e.target.value })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              GST
                            </label>
                            <input
                              type="text"
                              placeholder="15-character GST (optional)"
                              value={form.billerGstin}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  billerGstin: e.target.value.toUpperCase(),
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              PAN
                            </label>
                            <input
                              type="text"
                              placeholder="10-character PAN (optional)"
                              value={form.billerPan}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  billerPan: e.target.value.toUpperCase(),
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Agency Address
                          </label>
                          <textarea
                            rows={2}
                            placeholder="Complete billing address with city, state & PIN"
                            value={form.billerAddress}
                            onChange={(e) =>
                              setForm({ ...form, billerAddress: e.target.value })
                            }
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer">
                            <ImageIcon className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            <span>
                              {form.billerLogo
                                ? "Change Agency Logo"
                                : "Upload Agency Logo (Optional)"}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                e.target.value = "";
                                if (!f) return;
                                const u = await fileToDataUrl(f);
                                setForm((prev) => ({ ...prev, billerLogo: u }));
                              }}
                              className="hidden"
                            />
                          </label>
                          {form.billerLogo && (
                            <button
                              type="button"
                              onClick={() =>
                                setForm((prev) => ({ ...prev, billerLogo: "" }))
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                            >
                              Remove Logo
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                        <div className="text-[11px] font-bold uppercase text-slate-500">
                          Charged To (Organization)
                        </div>
                        {effectiveOrgs.length > 0 && (
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Select Created Organization to Bill
                            </label>
                            <select
                              data-ro-keep="true"
                              value={selectedOrgId}
                              onChange={(e) => {
                                const nextId = e.target.value;
                                setSelectedOrgId(nextId);
                                const picked = effectiveOrgs.find(
                                  (o) => o.id === nextId
                                );
                                if (picked) {
                                  const orgFields =
                                    resolveRecipientOrgFields(picked);
                                  setForm((prev) => ({
                                    ...prev,
                                    recipientCompany:
                                      picked.companyName ||
                                      prev.recipientCompany,
                                    recipientEmail: orgFields.recipientEmail,
                                    recipientPhone: orgFields.recipientPhone,
                                    recipientAddress:
                                      orgFields.recipientAddress,
                                    recipientGstin: orgFields.recipientGstin,
                                    recipientCin: orgFields.recipientCin,
                                  }));
                                }
                              }}
                              className="w-full min-w-0 max-w-full truncate whitespace-nowrap px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800"
                            >
                              {effectiveOrgs.map((org) => {
                                const orgId = org.id || "default";
                                return (
                                  <option key={orgId} value={orgId}>
                                    {org.brandName ? `${org.brandName} — ` : ""}
                                    {org.companyName || "Organization"}
                                    {org.isDefault ? " (Default)" : ""}
                                  </option>
                                );
                              })}
                            </select>
                          </div>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Organization Name *
                            </label>
                            <input
                              required
                              type="text"
                              placeholder="Organization Name"
                              value={form.recipientCompany}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  recipientCompany: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Billing Email
                            </label>
                            <input
                              type="email"
                              placeholder="accounts@organization.com"
                              value={form.recipientEmail}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  recipientEmail: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Invoice Subject
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Retainer / Service Fee Charge to Organization"
                            value={form.subject}
                            onChange={(e) =>
                              setForm({ ...form, subject: e.target.value })
                            }
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  {sourceMode === "BUILDER" && builderTab === "ITEMS" && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Tax Mode
                          </label>
                          <select
                            value={form.taxMode}
                            onChange={(e) =>
                              setForm({ ...form, taxMode: e.target.value })
                            }
                            className="w-full min-w-0 max-w-full truncate whitespace-nowrap px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                          >
                            <option value="CGST_SGST">CGST + SGST</option>
                            <option value="IGST">IGST</option>
                            <option value="FLAT">Flat Tax</option>
                            <option value="NONE">No Tax (0%)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            TDS Deductible (%)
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
                            Other Charges (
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
                      </div>

                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-800 uppercase">
                            Fee / Charge Line Items ({lineItems.length})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setLineItems((prev) => [
                                ...prev,
                                emptyLineItem(prev.length + 1),
                              ])
                            }
                            className="px-3 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 shrink-0" />
                            <span>Add Fee Row</span>
                          </button>
                        </div>

                        {lineItems.map((li, idx) => {
                          const calcRow = builderTotals.rows[idx];
                          const unitChoices = FEE_UNITS.includes(
                            li.unit as (typeof FEE_UNITS)[number]
                          )
                            ? [...FEE_UNITS]
                            : [li.unit || "Services", ...FEE_UNITS];
                          const rateChoices = GST_RATES.includes(
                            li.taxPercent as (typeof GST_RATES)[number]
                          )
                            ? [...GST_RATES]
                            : [li.taxPercent, ...GST_RATES];

                          return (
                            <div
                              key={li.id}
                              className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5"
                            >
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="block text-[11px] font-semibold text-slate-600">
                                    Fee #{idx + 1} Description *
                                  </label>
                                  {lineItems.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLineItems((prev) =>
                                          prev.filter((_, i) => i !== idx)
                                        )
                                      }
                                      title="Remove fee row"
                                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                                <input
                                  type="text"
                                  placeholder="e.g. Monthly Accounting / Consulting Retainer"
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

                              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    HSN / SAC
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="998314"
                                    value={li.hsnSac}
                                    onChange={(e) =>
                                      setLineItems((prev) =>
                                        prev.map((x, i) =>
                                          i === idx
                                            ? { ...x, hsnSac: e.target.value }
                                            : x
                                        )
                                      )
                                    }
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                                  />
                                </div>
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
                                                quantity: Number(e.target.value),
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
                                    className="w-full min-w-0 max-w-full truncate whitespace-nowrap px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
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
                                    placeholder="0.00"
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
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    Discount (%)
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="any"
                                    value={li.discountPercent}
                                    onChange={(e) =>
                                      setLineItems((prev) =>
                                        prev.map((x, i) =>
                                          i === idx
                                            ? {
                                                ...x,
                                                discountPercent: Number(
                                                  e.target.value
                                                ),
                                              }
                                            : x
                                        )
                                      )
                                    }
                                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    GST %
                                  </label>
                                  <select
                                    value={li.taxPercent}
                                    disabled={form.taxMode === "NONE"}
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
                                    className="w-full min-w-0 max-w-full truncate whitespace-nowrap px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold disabled:opacity-50"
                                  >
                                    {rateChoices.map((r) => (
                                      <option key={r} value={r}>
                                        {r}%
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              {calcRow && (
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 text-[10.5px] text-slate-600">
                                  <div className="flex flex-wrap items-center gap-3">
                                    <span>
                                      Taxable:{" "}
                                      <strong className="font-mono text-slate-800">
                                        {formatInvoiceMoney(
                                          calcRow.taxableAmount,
                                          form.currency
                                        )}
                                      </strong>
                                    </span>
                                    <span>
                                      Tax:{" "}
                                      <strong className="font-mono text-slate-800">
                                        {formatInvoiceMoney(
                                          calcRow.taxAmount,
                                          form.currency
                                        )}
                                      </strong>
                                      {form.taxMode === "CGST_SGST" &&
                                        calcRow.taxAmount > 0 && (
                                          <span className="text-slate-500">
                                            {" "}
                                            ({li.taxPercent / 2}% +{" "}
                                            {li.taxPercent / 2}%)
                                          </span>
                                        )}
                                      {form.taxMode === "IGST" &&
                                        calcRow.taxAmount > 0 && (
                                          <span className="text-slate-500">
                                            {" "}
                                            (IGST {li.taxPercent}%)
                                          </span>
                                        )}
                                    </span>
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

                      {/* Live Totals Summary Card */}
                      <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-1.5 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-600">Subtotal</span>
                          <span className="font-mono font-semibold">
                            {formatInvoiceMoney(
                              builderTotals.subtotal,
                              form.currency
                            )}
                          </span>
                        </div>
                        {builderTotals.discountTotal > 0 && (
                          <div className="flex justify-between text-emerald-700">
                            <span>Total Discount</span>
                            <span className="font-mono font-semibold">
                              -
                              {formatInvoiceMoney(
                                builderTotals.discountTotal,
                                form.currency
                              )}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between font-semibold">
                          <span className="text-slate-700">Taxable Value</span>
                          <span className="font-mono">
                            {formatInvoiceMoney(
                              builderTotals.taxableBase,
                              form.currency
                            )}
                          </span>
                        </div>
                        {form.taxMode === "CGST_SGST" && (
                          <>
                            <div className="flex justify-between">
                              <span className="text-slate-600">CGST</span>
                              <span className="font-mono">
                                {formatInvoiceMoney(
                                  builderTotals.cgst,
                                  form.currency
                                )}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-600">SGST</span>
                              <span className="font-mono">
                                {formatInvoiceMoney(
                                  builderTotals.sgst,
                                  form.currency
                                )}
                              </span>
                            </div>
                          </>
                        )}
                        {form.taxMode === "IGST" && (
                          <div className="flex justify-between">
                            <span className="text-slate-600">IGST</span>
                            <span className="font-mono">
                              {formatInvoiceMoney(
                                builderTotals.igst,
                                form.currency
                              )}
                            </span>
                          </div>
                        )}
                        {form.taxMode === "FLAT" &&
                          builderTotals.taxTotal > 0 && (
                            <div className="flex justify-between">
                              <span className="text-slate-600">Tax</span>
                              <span className="font-mono">
                                {formatInvoiceMoney(
                                  builderTotals.taxTotal,
                                  form.currency
                                )}
                              </span>
                            </div>
                          )}
                        {builderTotals.shippingAmount > 0 && (
                          <div className="flex justify-between text-slate-600">
                            <span>Other Charges</span>
                            <span className="font-mono">
                              +
                              {formatInvoiceMoney(
                                builderTotals.shippingAmount,
                                form.currency
                              )}
                            </span>
                          </div>
                        )}
                        {builderTotals.tdsAmount > 0 && (
                          <div className="flex justify-between text-amber-700">
                            <span>TDS Deductible ({form.tdsPercent}%)</span>
                            <span className="font-mono">
                              -
                              {formatInvoiceMoney(
                                builderTotals.tdsAmount,
                                form.currency
                              )}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between pt-1.5 border-t border-slate-200 font-extrabold text-sm text-slate-900">
                          <span>Grand Total</span>
                          <span className="font-mono text-indigo-700">
                            {formatInvoiceMoney(
                              builderTotals.grandTotal,
                              form.currency
                            )}
                          </span>
                        </div>
                        <div className="pt-1 text-[11px] font-semibold text-slate-700">
                          In Words:{" "}
                          <span className="text-slate-900">
                            {invoiceAmountInWords(
                              builderTotals.grandTotal,
                              form.currency
                            )}
                          </span>
                        </div>
                      </div>
                    </>
                  )}

                  {sourceMode === "BUILDER" && builderTab === "BANK_SIGN" && (
                    <div className="space-y-4">
                      {/* Section 1: Bank & Payment Details */}
                      <div className="p-3.5 rounded-xl border border-slate-200 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="block text-[11px] font-bold uppercase text-slate-500">
                            Bank &amp; Payment Details
                          </span>
                          {canCreate && (
                            <div className="flex items-center gap-1.5">
                              {profileSavedBadge && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold whitespace-nowrap">
                                  <Check className="w-3 h-3 shrink-0" />
                                  <span>{profileSavedBadge}</span>
                                </span>
                              )}
                              <button
                                type="button"
                                data-ro-keep="true"
                                disabled={savingProfile}
                                onClick={() => handleSaveAgencyProfile(false)}
                                className="h-7 px-2.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                              >
                                <Save className="w-3 h-3 shrink-0" />
                                <span>
                                  {savingProfile
                                    ? "Saving..."
                                    : "Save Agency Details"}
                                </span>
                              </button>
                              {selectedAgencyId && (
                                <button
                                  type="button"
                                  data-ro-keep="true"
                                  disabled={savingProfile}
                                  onClick={() => handleSaveAgencyProfile(true)}
                                  className="h-7 px-2.5 rounded-lg bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-700 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                                >
                                  <CopyPlus className="w-3 h-3 shrink-0" />
                                  <span>Save as New</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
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
                              placeholder="Beneficiary / Agency Name"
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
                              placeholder="e.g. agency@hdfcbank"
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

                      {/* Section 2: Authorized Signatory & Digital Stamp */}
                      <div className="p-3.5 rounded-xl border border-slate-200 space-y-3">
                        <span className="block text-[11px] font-bold uppercase text-slate-500">
                          Authorized Signatory &amp; Digital Stamp
                        </span>
                        <InvoiceSignStampControls
                          signatoryName={form.signatoryName}
                          signatoryDesignation={form.signatoryDesignation}
                          signatureUrl={form.signatureUrl || null}
                          stampUrl={form.stampUrl || null}
                          style={styleConfig}
                          onSignatoryNameChange={(val) =>
                            setForm((prev) => ({ ...prev, signatoryName: val }))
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
                      </div>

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
                            placeholder="Thank you for the engagement."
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
                            placeholder="Please remit payment within 15 days to the bank account listed above."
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

                  {sourceMode === "BUILDER" && builderTab === "MEGA_DESIGN" && (
                    <InvoiceStyleCustomizer
                      style={styleConfig}
                      onChange={setStyleConfig}
                    />
                  )}
                </div>

                {errorMsg && (
                  <div className="px-5 py-2 bg-rose-50 text-rose-700 text-xs font-semibold">
                    {errorMsg}
                  </div>
                )}

                <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
                  <div className="text-xs font-bold text-slate-900">
                    Total Charge:{" "}
                    <span className="text-indigo-700 font-mono">
                      {formatInvoiceMoney(
                        sourceMode === "UPLOAD"
                          ? Number(form.uploadGrandTotal || 0)
                          : builderTotals.grandTotal,
                        form.currency
                      )}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowModal(false)}
                      className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 whitespace-nowrap cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      data-ro-keep="true"
                      disabled={saving}
                      className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {saving
                        ? "Submitting..."
                        : "Submit Invoice to Organization"}
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Live Preview */}
              <div
                className={`${
                  mobilePane === "PREVIEW" ? "flex" : "hidden"
                } lg:flex lg:col-span-6 bg-slate-200/80 overflow-auto p-4 sm:p-5 justify-center items-start min-h-0`}
              >
                {sourceMode === "UPLOAD" ? (
                  form.uploadedFileDataUrl ? (
                    form.uploadedMimeType.includes("pdf") ? (
                      <iframe
                        src={form.uploadedFileDataUrl}
                        title="Uploaded PDF Invoice"
                        className="w-full h-[76vh] rounded-xl bg-white border border-slate-300"
                      />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={form.uploadedFileDataUrl}
                        alt="Uploaded Invoice"
                        className="max-w-full max-h-[76vh] rounded-xl shadow-lg bg-white object-contain"
                      />
                    )
                  ) : (
                    <div className="m-auto text-center text-slate-500 text-sm p-8">
                      Select a PDF, JPG, or PNG invoice on the left to preview it here.
                    </div>
                  )
                ) : (
                  <div className="origin-top scale-[0.65] sm:scale-[0.72] xl:scale-[0.78] mb-[-220px]">
                    <InvoiceSheetPreview invoice={livePreviewRecord} />
                  </div>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewInv && (
        <div className="fixed inset-0 z-[60] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Raised Invoice #{previewInv.invoiceNumber}
                </h4>
                <p className="text-xs text-slate-500">
                  {previewInv.billerCompany || previewInv.billerName} →{" "}
                  {previewInv.recipientCompany || previewInv.recipientName}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() =>
                    downloadWorkspaceInvoiceAsPdf(
                      previewInv,
                      previewInv.sourceMode === "BUILDER"
                        ? previewSheetRef.current
                        : null
                    )
                  }
                  className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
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
              {previewInv.sourceMode === "UPLOAD" &&
              previewInv.uploadedFileDataUrl ? (
                (previewInv.uploadedMimeType || "").includes("pdf") ? (
                  <iframe
                    src={previewInv.uploadedFileDataUrl}
                    title={previewInv.invoiceNumber}
                    className="w-full h-[72vh] rounded-xl bg-white border border-slate-300"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewInv.uploadedFileDataUrl}
                    alt={previewInv.invoiceNumber}
                    className="max-w-full max-h-[72vh] rounded-xl shadow-lg bg-white object-contain"
                  />
                )
              ) : (
                <InvoiceSheetPreview
                  invoice={previewInv}
                  sheetRef={previewSheetRef}
                />
              )}
            </div>
          </div>
        </div>
      )}

      <InvoiceSendMailModal
        invoice={mailTarget?.invoice || null}
        mode={mailTarget?.mode || "SEND"}
        onClose={() => setMailTarget(null)}
        onDispatched={() => loadRaised()}
      />
    </div>
  );
}
