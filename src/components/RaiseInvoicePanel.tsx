"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Mail,
  Plus,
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
import InvoiceStyleCustomizer from "@/components/InvoiceStyleCustomizer";
import InvoiceSheetPreview, {
  downloadWorkspaceInvoiceAsPdf,
} from "@/components/InvoiceSheetPreview";
import InvoiceSendMailModal from "@/components/InvoiceSendMailModal";
import {
  calculateInvoiceTotals,
  DEFAULT_INVOICE_STYLE,
  formatInvoiceMoney,
  parseLineItems,
  parseStyleConfig,
  type InvoiceBankDetails,
  type InvoiceLineItem,
  type InvoiceRecordData,
  type InvoiceStyleConfig,
} from "@/lib/invoice-studio";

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
}

const RAISED_BADGES: Record<string, string> = {
  SUBMITTED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  UNDER_REVIEW: "bg-amber-50 text-amber-800 border-amber-200",
  APPROVED: "bg-blue-50 text-blue-700 border-blue-200",
  PAID: "bg-emerald-50 text-emerald-700 border-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
};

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
  const [sourceMode, setSourceMode] = useState<"BUILDER" | "UPLOAD">("BUILDER");
  const [builderTab, setBuilderTab] = useState<
    "DETAILS" | "ITEMS" | "BANK_SIGN" | "MEGA_DESIGN"
  >("DETAILS");
  const [saving, setSaving] = useState(false);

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

  useEffect(() => {
    loadRaised();
    const onRefresh = () => {
      loadRaised();
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [loadRaised]);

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

  function openRaiseModal(mode: "BUILDER" | "UPLOAD") {
    setSourceMode(mode);
    setBuilderTab("DETAILS");
    setErrorMsg("");
    const pickedOrg =
      effectiveOrgs.find(
        (o) => o.id === (orgProfile?.id || activeOrganizationId)
      ) ||
      orgProfile ||
      effectiveOrgs[0];
    setSelectedOrgId(pickedOrg?.id || activeOrganizationId || "default");
    setForm({
      invoiceNumber: "",
      issueDate: new Date().toISOString().slice(0, 10),
      dueDate: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
      currency: "INR",
      billerName: user?.name || "",
      billerCompany: user?.name ? `${user.name} Consultancy` : "",
      billerEmail: user?.email || "",
      billerPhone: "",
      billerAddress: "",
      billerGstin: "",
      billerCin: "",
      billerPan: "",
      billerLogo: "",
      recipientName: "Accounts Payable Department",
      recipientCompany:
        pickedOrg?.companyName || "OpsPulse Enterprises Pvt. Ltd.",
      recipientEmail: pickedOrg?.companyEmail || "accounts@opspulse.com",
      recipientPhone: pickedOrg?.companyPhone || "",
      recipientAddress: pickedOrg?.companyAddress || "",
      recipientGstin: "",
      recipientCin: pickedOrg?.cinNumber || pickedOrg?.companyTaxId || "",
      placeOfSupply: "",
      poNumber: "",
      subject: "Retainer / Service Fee Charge to Organization",
      taxMode: "CGST_SGST",
      shippingAmount: "0",
      tdsPercent: "10",
      uploadGrandTotal: "0",
      signatoryName: user?.name || "Authorized Signatory",
      signatoryDesignation: user?.role || "Service Provider",
      signatureUrl: "",
      stampUrl: "",
      terms: "Please remit payment within 15 days to the bank account listed above.",
      notes: "Thank you for the engagement.",
      uploadedFileName: "",
      uploadedMimeType: "",
      uploadedFileDataUrl: "",
    });
    setBankDetails({
      bankName: "",
      accountName: user?.name || "",
      accountNo: "",
      ifsc: "",
      branch: "",
      upiId: "",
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
    });
    setLineItems([emptyLineItem(1)]);
    setShowModal(true);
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
              className="px-3.5 py-2 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Upload PDF / JPG Invoice</span>
            </button>
            <button
              type="button"
              data-ro-keep="true"
              onClick={() => openRaiseModal("BUILDER")}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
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
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search raised invoice #, submitter, company, subject..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 bg-white text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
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
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-3 px-4">Invoice # &amp; Source</th>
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
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-mono font-bold text-slate-900">
                        {inv.invoiceNumber}
                      </div>
                      <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-slate-600">
                        {inv.sourceMode === "UPLOAD"
                          ? `Upload: ${inv.uploadedFileName || "File"}`
                          : "Custom Builder"}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {inv.billerCompany || inv.billerName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {inv.createdByName || inv.billerName}
                        {inv.createdByRole ? ` (${inv.createdByRole})` : ""}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-800">
                        {inv.recipientCompany || inv.recipientName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {inv.subject || inv.recipientEmail || "—"}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <div>Date: {formatDate(inv.issueDate)}</div>
                      {inv.dueDate && (
                        <div className="text-[11px] text-slate-400">
                          Due: {formatDate(inv.dueDate)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                      <div>
                        {formatInvoiceMoney(inv.grandTotal, inv.currency)}
                      </div>
                      {(inv.reminderCount || 0) > 0 && (
                        <div className="text-[10px] font-sans text-amber-700">
                          {inv.reminderCount} reminder(s)
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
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
                              className="p-1 rounded hover:bg-blue-50 text-blue-600 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAdminStatus(inv, "REJECTED")}
                              title="Reject Invoice"
                              className="p-1 rounded hover:bg-rose-50 text-rose-600 cursor-pointer"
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
                              className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-bold cursor-pointer"
                            >
                              Mark Paid
                            </button>
                          )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          data-ro-keep="true"
                          onClick={() => setPreviewInv(inv)}
                          title="Preview"
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          data-ro-keep="true"
                          onClick={() => downloadWorkspaceInvoiceAsPdf(inv)}
                          title="Download Strictly as PDF"
                          className="px-2 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                        <button
                          type="button"
                          data-ro-keep="true"
                          onClick={() =>
                            setMailTarget({ invoice: inv, mode: "SEND" })
                          }
                          title="Send on Mail"
                          className="p-1.5 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-blue-700 cursor-pointer"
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
                          className="p-1.5 rounded-lg border border-amber-200 bg-amber-50/70 hover:bg-amber-100 text-amber-700 cursor-pointer"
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
          </div>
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
                    className={`px-3 py-1 rounded-lg cursor-pointer ${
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
                    className={`px-3 py-1 rounded-lg cursor-pointer ${
                      sourceMode === "UPLOAD"
                        ? "bg-white text-teal-700 shadow-2xs"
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

            <form
              onSubmit={handleSubmitRaised}
              className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden"
            >
              {/* Left Inputs */}
              <div className="lg:col-span-6 border-r border-slate-200 flex flex-col overflow-hidden bg-white">
                {sourceMode === "BUILDER" && (
                  <div className="p-2.5 border-b border-slate-100 grid grid-cols-4 gap-1.5 bg-slate-50 shrink-0">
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
                        className={`py-2 px-2 rounded-xl text-[11px] font-bold transition cursor-pointer ${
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
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                          >
                            <option value="INR">INR (₹)</option>
                            <option value="USD">USD ($)</option>
                            <option value="EUR">EUR (€)</option>
                          </select>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                        <div className="text-[11px] font-bold uppercase text-slate-500">
                          Raised By (Your / Agency Details)
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            required
                            type="text"
                            placeholder="Your Name *"
                            value={form.billerName}
                            onChange={(e) =>
                              setForm({ ...form, billerName: e.target.value })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                          />
                          <input
                            type="text"
                            placeholder="Firm / Practice Name"
                            value={form.billerCompany}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                billerCompany: e.target.value,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                          <input
                            type="email"
                            placeholder="Your Email"
                            value={form.billerEmail}
                            onChange={(e) =>
                              setForm({ ...form, billerEmail: e.target.value })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                          <input
                            type="text"
                            placeholder="Your Phone"
                            value={form.billerPhone}
                            onChange={(e) =>
                              setForm({ ...form, billerPhone: e.target.value })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                          <input
                            type="text"
                            placeholder="Your GSTIN"
                            value={form.billerGstin}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                billerGstin: e.target.value.toUpperCase(),
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
                          />
                          <input
                            type="text"
                            placeholder="Your PAN"
                            value={form.billerPan}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                billerPan: e.target.value.toUpperCase(),
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
                          />
                        </div>
                        <textarea
                          rows={2}
                          placeholder="Your Address"
                          value={form.billerAddress}
                          onChange={(e) =>
                            setForm({ ...form, billerAddress: e.target.value })
                          }
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                        />
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                          <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
                          <span>
                            {form.billerLogo
                              ? "Change Your Logo"
                              : "Upload Your Own Logo (Optional)"}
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
                      </div>

                      <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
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
                                  setForm((prev) => ({
                                    ...prev,
                                    recipientCompany:
                                      picked.companyName ||
                                      prev.recipientCompany,
                                    recipientEmail: picked.companyEmail || "",
                                    recipientPhone: picked.companyPhone || "",
                                    recipientAddress:
                                      picked.companyAddress || "",
                                    recipientCin:
                                      picked.cinNumber ||
                                      picked.companyTaxId ||
                                      "",
                                  }));
                                }
                              }}
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800"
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
                          <input
                            required
                            type="text"
                            placeholder="Organization Name *"
                            value={form.recipientCompany}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                recipientCompany: e.target.value,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                          />
                          <input
                            type="email"
                            placeholder="Organization Accounts Email"
                            value={form.recipientEmail}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                recipientEmail: e.target.value,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                          />
                        </div>
                        <input
                          type="text"
                          placeholder="Invoice Subject / Fee Purpose"
                          value={form.subject}
                          onChange={(e) =>
                            setForm({ ...form, subject: e.target.value })
                          }
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                        />
                      </div>
                    </>
                  )}

                  {sourceMode === "BUILDER" && builderTab === "ITEMS" && (
                    <>
                      <div className="grid grid-cols-3 gap-3">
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
                            Other Charges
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
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-800 uppercase">
                            Fee / Charge Line Items
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setLineItems((prev) => [
                                ...prev,
                                emptyLineItem(prev.length + 1),
                              ])
                            }
                            className="px-3 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold cursor-pointer"
                          >
                            + Add Fee Row
                          </button>
                        </div>

                        {lineItems.map((li, idx) => (
                          <div
                            key={li.id}
                            className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2"
                          >
                            <div className="flex gap-2">
                              <input
                                type="text"
                                placeholder="Fee Description (e.g. Monthly Accounting Retainer)"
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
                                className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                              />
                              {lineItems.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLineItems((prev) =>
                                      prev.filter((_, i) => i !== idx)
                                    )
                                  }
                                  className="text-rose-500 p-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <div className="grid grid-cols-5 gap-2">
                              <input
                                type="text"
                                placeholder="SAC"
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
                                className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                              />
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
                                className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                              />
                              <input
                                type="number"
                                min="0"
                                step="any"
                                placeholder="Rate"
                                value={li.rate}
                                onChange={(e) =>
                                  setLineItems((prev) =>
                                    prev.map((x, i) =>
                                      i === idx
                                        ? { ...x, rate: Number(e.target.value) }
                                        : x
                                    )
                                  )
                                }
                                className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                              />
                              <input
                                type="number"
                                min="0"
                                max="100"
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
                                className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                              />
                              <input
                                type="number"
                                min="0"
                                max="100"
                                value={li.taxPercent}
                                onChange={(e) =>
                                  setLineItems((prev) =>
                                    prev.map((x, i) =>
                                      i === idx
                                        ? {
                                            ...x,
                                            taxPercent: Number(e.target.value),
                                          }
                                        : x
                                    )
                                  )
                                }
                                className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}

                  {sourceMode === "BUILDER" && builderTab === "BANK_SIGN" && (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <input
                          type="text"
                          placeholder="Your Bank Name"
                          value={bankDetails.bankName}
                          onChange={(e) =>
                            setBankDetails({
                              ...bankDetails,
                              bankName: e.target.value,
                            })
                          }
                          className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        />
                        <input
                          type="text"
                          placeholder="Your Account Number"
                          value={bankDetails.accountNo}
                          onChange={(e) =>
                            setBankDetails({
                              ...bankDetails,
                              accountNo: e.target.value,
                            })
                          }
                          className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                        />
                        <input
                          type="text"
                          placeholder="IFSC Code"
                          value={bankDetails.ifsc}
                          onChange={(e) =>
                            setBankDetails({
                              ...bankDetails,
                              ifsc: e.target.value.toUpperCase(),
                            })
                          }
                          className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                        />
                        <input
                          type="text"
                          placeholder="UPI ID"
                          value={bankDetails.upiId}
                          onChange={(e) =>
                            setBankDetails({
                              ...bankDetails,
                              upiId: e.target.value,
                            })
                          }
                          className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono"
                        />
                      </div>
                      <textarea
                        rows={2}
                        placeholder="Notes"
                        value={form.notes}
                        onChange={(e) =>
                          setForm({ ...form, notes: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                      />
                      <textarea
                        rows={3}
                        placeholder="Terms"
                        value={form.terms}
                        onChange={(e) =>
                          setForm({ ...form, terms: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                      />
                    </>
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
                    <span className="text-teal-700 font-mono">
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
                      className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      data-ro-keep="true"
                      disabled={saving}
                      className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {saving
                        ? "Submitting..."
                        : "Submit Invoice to Organization"}
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Live Preview */}
              <div className="lg:col-span-6 bg-slate-200/80 overflow-auto p-5 flex justify-center items-start">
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
                  className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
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
