"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileText,
  Mail,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useWorkspaceSession, type OrganizationInfo } from "@/components/AppShell";
import { canWriteOnRoute } from "@/lib/rbac";
import InfoTooltip from "@/components/InfoTooltip";
import InvoiceStyleCustomizer from "@/components/InvoiceStyleCustomizer";
import InvoiceSheetPreview, {
  downloadWorkspaceInvoiceAsPdf,
} from "@/components/InvoiceSheetPreview";
import InvoiceSendMailModal from "@/components/InvoiceSendMailModal";
import type { InvoiceClientItem } from "@/components/InvoiceClientsPanel";
import type { InvoiceTemplateItem } from "@/components/InvoiceTemplatesPanel";
import {
  calculateInvoiceTotals,
  DEFAULT_INVOICE_STYLE,
  formatInvoiceMoney,
  parseBankDetails,
  parseLineItems,
  parseStyleConfig,
  resolveDefaultInvoiceTemplate,
  type InvoiceBankDetails,
  type InvoiceLineItem,
  type InvoiceRecordData,
  type InvoiceStyleConfig,
} from "@/lib/invoice-studio";

const STATUS_BADGES: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200",
  SENT: "bg-blue-50 text-blue-700 border-blue-200",
  PARTIAL: "bg-amber-50 text-amber-700 border-amber-200",
  PAID: "bg-emerald-50 text-emerald-700 border-emerald-200",
  OVERDUE: "bg-rose-50 text-rose-700 border-rose-200",
  CANCELLED: "bg-slate-100 text-slate-500 border-slate-200",
};

function emptyLineItem(idx = 1): InvoiceLineItem {
  return {
    id: `item-${Date.now()}-${idx}`,
    description: "",
    hsnSac: "",
    quantity: 1,
    unit: "Nos",
    rate: 0,
    discountPercent: 0,
    taxPercent: 18,
  };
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
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Builder Modal
  const [showBuilder, setShowBuilder] = useState(false);
  const [editing, setEditing] = useState<InvoiceRecordData | null>(null);
  const [builderTab, setBuilderTab] = useState<
    "PARTIES" | "ITEMS" | "BANK_NOTES" | "STYLE"
  >("PARTIES");
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    invoiceNumber: "",
    invoicePrefix: "INV/26-27/",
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

  // Preview & Mail Modals
  const [previewInv, setPreviewInv] = useState<InvoiceRecordData | null>(null);
  const previewSheetRef = useRef<HTMLDivElement>(null);
  const [mailTarget, setMailTarget] = useState<{
    invoice: InvoiceRecordData;
    mode: "SEND" | "REMINDER";
  } | null>(null);

  const hasLoadedOnceRef = useRef(false);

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
        setInvoices(d.invoices || []);
        if (Array.isArray(d.organizations) && d.organizations.length > 0) {
          setOrganizations(d.organizations);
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
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
    }
  }, []);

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
      }),
    [
      lineItems,
      form.taxMode,
      form.shippingAmount,
      form.tdsPercent,
      form.amountPaid,
    ]
  );

  function applyOrganizationToBiller(org: OrganizationInfo) {
    setSelectedBillerOrgId(org.id || "");
    setForm((prev) => ({
      ...prev,
      billerName: org.companyName || prev.billerName,
      billerCompany: org.companyName || prev.billerCompany,
      billerEmail: org.companyEmail || "",
      billerPhone: org.companyPhone || "",
      billerAddress: org.companyAddress || "",
      billerLogo: org.companyLogo || "",
      billerCin: org.companyTaxId || "",
    }));
    setBankDetails((prev) => ({
      ...prev,
      accountName: org.companyName || prev.accountName,
    }));
  }

  function applyTemplateToForm(tpl: InvoiceTemplateItem) {
    setForm((prev) => ({
      ...prev,
      templateId: tpl.id,
      invoicePrefix: tpl.invoicePrefix || "INV/",
      currency: tpl.defaultCurrency || prev.currency || "INR",
      billerName: tpl.companyName,
      billerCompany: tpl.companyName,
      billerEmail: tpl.companyEmail || "",
      billerPhone: tpl.companyPhone || "",
      billerAddress: tpl.companyAddress || "",
      billerGstin: tpl.gstin || "",
      billerCin: tpl.cin || "",
      billerPan: tpl.pan || "",
      billerLogo: tpl.companyLogo || "",
      signatoryName: tpl.signatoryName || "Authorized Signatory",
      signatoryDesignation: tpl.signatoryDesignation || "",
      signatureUrl: tpl.signatureUrl || "",
      stampUrl: tpl.stampUrl || "",
      terms: tpl.defaultTerms || prev.terms,
      notes: tpl.defaultNotes || prev.notes,
    }));
    setBankDetails({
      bankName: tpl.bankName || "",
      accountName: tpl.companyName || "",
      accountNo: tpl.bankAccountNo || "",
      ifsc: tpl.bankIfsc || "",
      branch: tpl.bankBranch || "",
      upiId: tpl.upiId || "",
    });
    setStyleConfig(parseStyleConfig(tpl.styleConfigJson));
  }

  function applyClientToForm(c: InvoiceClientItem) {
    const addr = [c.billingAddress, c.city, c.state, c.pincode, c.country]
      .filter(Boolean)
      .join(", ");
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
      placeOfSupply: c.state || prev.placeOfSupply,
    }));
  }

  function openNewBuilder() {
    setEditing(null);
    setManualTemplateOverride(false);
    setSelectedBillerOrgId(activeOrganizationId || "");
    setBuilderTab("PARTIES");
    setErrorMsg("");
    const activeOrg = effectiveOrgs.find((o) => o.id === activeOrganizationId);
    const defTpl = resolveDefaultInvoiceTemplate(
      templates,
      activeOrganizationId
    );
    setForm({
      invoiceNumber: "",
      invoicePrefix: defTpl?.invoicePrefix || "INV/26-27/",
      status: "SENT",
      issueDate: new Date().toISOString().slice(0, 10),
      dueDate: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
      currency: defTpl?.defaultCurrency || "INR",
      clientId: "",
      templateId: defTpl?.id || "",
      billerName:
        defTpl?.companyName ||
        activeOrg?.companyName ||
        "OpsPulse Enterprises Pvt. Ltd.",
      billerCompany:
        defTpl?.companyName ||
        activeOrg?.companyName ||
        "OpsPulse Enterprises Pvt. Ltd.",
      billerEmail: defTpl?.companyEmail || activeOrg?.companyEmail || "",
      billerPhone: defTpl?.companyPhone || activeOrg?.companyPhone || "",
      billerAddress: defTpl?.companyAddress || activeOrg?.companyAddress || "",
      billerGstin: defTpl?.gstin || "",
      billerCin: defTpl?.cin || activeOrg?.companyTaxId || "",
      billerPan: defTpl?.pan || "",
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
    setBankDetails({
      bankName: defTpl?.bankName || "",
      accountName: defTpl?.companyName || activeOrg?.companyName || "",
      accountNo: defTpl?.bankAccountNo || "",
      ifsc: defTpl?.bankIfsc || "",
      branch: defTpl?.bankBranch || "",
      upiId: defTpl?.upiId || "",
    });
    setStyleConfig(
      defTpl ? parseStyleConfig(defTpl.styleConfigJson) : { ...DEFAULT_INVOICE_STYLE }
    );
    setLineItems([emptyLineItem(1)]);
    setShowBuilder(true);
  }

  function openEditBuilder(inv: InvoiceRecordData) {
    setEditing(inv);
    setManualTemplateOverride(true);
    setBuilderTab("PARTIES");
    setErrorMsg("");
    setForm({
      invoiceNumber: inv.invoiceNumber,
      invoicePrefix: "INV/",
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
      billerGstin: inv.billerGstin || "",
      billerCin: inv.billerCin || "",
      billerPan: inv.billerPan || "",
      billerLogo: inv.billerLogo || "",
      recipientName: inv.recipientName,
      recipientCompany: inv.recipientCompany || "",
      recipientEmail: inv.recipientEmail || "",
      recipientPhone: inv.recipientPhone || "",
      recipientAddress: inv.recipientAddress || "",
      recipientGstin: inv.recipientGstin || "",
      recipientCin: inv.recipientCin || "",
      recipientLogo: inv.recipientLogo || "",
      placeOfSupply: inv.placeOfSupply || "",
      poNumber: inv.poNumber || "",
      subject: inv.subject || "",
      taxMode: inv.taxMode || "CGST_SGST",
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
    const parsedItems = parseLineItems(inv.lineItemsJson);
    setLineItems(parsedItems.length > 0 ? parsedItems : [emptyLineItem(1)]);
    setBankDetails(parseBankDetails(inv.bankDetailsJson));
    setStyleConfig(parseStyleConfig(inv.styleConfigJson));
    setShowBuilder(true);
  }

  async function handleSaveInvoice(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg("");
    try {
      const payload = {
        kind: "GENERATED",
        invoiceNumber: form.invoiceNumber,
        invoicePrefix: form.invoicePrefix,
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
        placeOfSupply: form.placeOfSupply,
        poNumber: form.poNumber,
        subject: form.subject,
        lineItemsJson: JSON.stringify(lineItems),
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxMode: form.taxMode,
        taxTotal: totals.taxTotal,
        shippingAmount: totals.shippingAmount,
        tdsPercent: Number(form.tdsPercent || 0),
        tdsAmount: totals.tdsAmount,
        grandTotal: totals.grandTotal,
        amountPaid: totals.amountPaid,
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

      const url = editing?.id ? `/api/invoices/${editing.id}` : "/api/invoices";
      const method = editing?.id ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to save invoice.");
        return;
      }
      setShowBuilder(false);
      setNotice(
        editing
          ? `Updated invoice #${data.invoice.invoiceNumber}.`
          : `Generated invoice #${data.invoice.invoiceNumber}.`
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
    if (!inv.id || !confirm(`Delete invoice #${inv.invoiceNumber}?`)) return;
    const res = await fetch(`/api/invoices/${inv.id}`, { method: "DELETE" });
    if (res.ok) {
      setNotice(`Deleted invoice #${inv.invoiceNumber}.`);
      await loadAll();
    }
  }

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (statusFilter !== "ALL" && inv.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = [
          inv.invoiceNumber,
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
  }, [invoices, statusFilter, search]);

  const kpis = useMemo(() => {
    let totalBilled = 0;
    let totalPaid = 0;
    let pending = 0;
    for (const inv of invoices) {
      totalBilled += inv.grandTotal || 0;
      if (inv.status === "PAID") totalPaid += inv.grandTotal || 0;
      else if (inv.status !== "CANCELLED")
        pending += Math.max(0, (inv.grandTotal || 0) - (inv.amountPaid || 0));
    }
    return {
      count: invoices.length,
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

  const liveDraftRecord: InvoiceRecordData = {
    kind: "GENERATED",
    invoiceNumber: form.invoiceNumber || `${form.invoicePrefix}DRAFT`,
    status: form.status,
    issueDate: form.issueDate,
    dueDate: form.dueDate || null,
    currency: form.currency,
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
    placeOfSupply: form.placeOfSupply,
    poNumber: form.poNumber,
    subject: form.subject,
    lineItemsJson: JSON.stringify(lineItems),
    subtotal: totals.subtotal,
    discountTotal: totals.discountTotal,
    taxMode: form.taxMode,
    taxTotal: totals.taxTotal,
    shippingAmount: totals.shippingAmount,
    tdsPercent: Number(form.tdsPercent || 0),
    tdsAmount: totals.tdsAmount,
    grandTotal: totals.grandTotal,
    amountPaid: totals.amountPaid,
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
              Invoice Generator &amp; Outgoing History
            </h2>
            <InfoTooltip content="Create organization invoices using saved multi-brand templates (even different logos/GST/CIN per template), browse full generated invoice history, download strictly as PDF, send via Mail, or send Payment Reminders." />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Invoices issued by the organization to clients — always downloads in PDF format
          </p>
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={openNewBuilder}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create Organization Invoice</span>
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Generated Invoices
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {kpis.count}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Total Billed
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

      {/* Search & Status Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice #, client, brand, subject, GSTIN..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 bg-white text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
        >
          <option value="ALL">All Statuses</option>
          <option value="DRAFT">DRAFT</option>
          <option value="SENT">SENT</option>
          <option value="PARTIAL">PARTIAL</option>
          <option value="PAID">PAID</option>
          <option value="OVERDUE">OVERDUE</option>
        </select>
      </div>

      {/* History Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-500">
            Loading generated invoice history...
          </div>
        ) : filteredInvoices.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">
              No generated invoices yet
            </p>
            <p className="text-xs text-slate-500">
              Click &quot;Create Organization Invoice&quot; to issue your first branded PDF invoice.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-3 px-4">Invoice No &amp; Brand</th>
                  <th className="py-3 px-4">Client / Billed To</th>
                  <th className="py-3 px-4">Dates</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-mono font-bold text-slate-900">
                        {inv.invoiceNumber}
                      </div>
                      <div className="text-[11px] text-indigo-700 font-semibold">
                        {inv.billerCompany || inv.billerName}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {inv.recipientCompany || inv.recipientName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {inv.recipientEmail || inv.recipientPhone || "—"}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <div>Issued: {formatDate(inv.issueDate)}</div>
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
                          {inv.reminderCount} reminder(s) sent
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                            STATUS_BADGES[inv.status] || STATUS_BADGES.SENT
                          }`}
                        >
                          {inv.status}
                        </span>
                        {canWrite && inv.status !== "PAID" && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(inv, "PAID")}
                            title="Mark Paid"
                            className="p-1 rounded hover:bg-emerald-50 text-emerald-600 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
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
                          title="Download PDF Only"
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
                          title="Send Payment Reminder"
                          className="p-1.5 rounded-lg border border-amber-200 bg-amber-50/70 hover:bg-amber-100 text-amber-700 cursor-pointer"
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Split-Screen Generator Builder Modal */}
      {showBuilder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-[1440px] h-[94vh] flex flex-col overflow-hidden">
            <div className="px-6 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editing
                    ? `Edit Invoice #${editing.invoiceNumber}`
                    : "Organization Invoice Generator Studio"}
                </h3>
                <p className="text-xs text-slate-500">
                  Select a saved Brand Template &amp; Client, customize line items, GST/TDS &amp; layout in real time
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBuilder(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveInvoice}
              className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden"
            >
              {/* Left Editor */}
              <div className="lg:col-span-6 border-r border-slate-200 flex flex-col overflow-hidden bg-white">
                <div className="p-2.5 border-b border-slate-100 grid grid-cols-4 gap-1.5 bg-slate-50 shrink-0">
                  {[
                    { id: "PARTIES" as const, label: "1. Template & Client" },
                    { id: "ITEMS" as const, label: "2. Items & Tax" },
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

                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                  {builderTab === "PARTIES" && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-indigo-50/50 border border-indigo-200">
                        <div>
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <label className="flex items-center gap-1 text-xs font-bold text-indigo-950">
                              <span>Brand Invoice Template</span>
                              <InfoTooltip content="Automatically defaults to your active organization's tagged template. You can still select any other template here for one-time use without changing defaults." />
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
                                Reset Org Default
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
                                    ? " ★ Active Default"
                                    : t.isDefault
                                    ? " • Org Default"
                                    : " • One-Time"}
                                  ]
                                </option>
                              );
                            })}
                          </select>
                        </div>

                        <div>
                          <label className="flex items-center gap-1 text-xs font-bold text-indigo-950 mb-1">
                            <span>Select Created Organization (Biller)</span>
                            <InfoTooltip content="Pick any created workspace organization to auto-fill its tagged default invoice template and biller details." />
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
                            <InfoTooltip content="Pick a client from your Clients Directory to auto-fill Company, Phone, Address, GSTIN, CIN, and Logo." />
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

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Invoice No (Auto if blank)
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
                            placeholder={`${form.invoicePrefix}0001`}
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
                            Status
                          </label>
                          <select
                            value={form.status}
                            onChange={(e) =>
                              setForm({ ...form, status: e.target.value })
                            }
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                          >
                            <option value="DRAFT">DRAFT</option>
                            <option value="SENT">SENT</option>
                            <option value="PARTIAL">PARTIAL</option>
                            <option value="PAID">PAID</option>
                            <option value="OVERDUE">OVERDUE</option>
                          </select>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                        <div className="text-[11px] font-bold uppercase text-slate-500">
                          From (Biller Brand Details)
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            required
                            type="text"
                            placeholder="Biller Company Name *"
                            value={form.billerCompany}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                billerCompany: e.target.value,
                                billerName: e.target.value,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                          />
                          <input
                            type="text"
                            placeholder="Biller GSTIN"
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
                            placeholder="Biller CIN"
                            value={form.billerCin}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                billerCin: e.target.value.toUpperCase(),
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
                          />
                          <input
                            type="email"
                            placeholder="Biller Email"
                            value={form.billerEmail}
                            onChange={(e) =>
                              setForm({ ...form, billerEmail: e.target.value })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                        <div className="text-[11px] font-bold uppercase text-slate-500">
                          Bill To (Client / Recipient Details)
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                          />
                          <input
                            type="text"
                            placeholder="Client Company Name"
                            value={form.recipientCompany}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                recipientCompany: e.target.value,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                          <input
                            type="email"
                            placeholder="Client Email"
                            value={form.recipientEmail}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                recipientEmail: e.target.value,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                          <input
                            type="text"
                            placeholder="Client Phone"
                            value={form.recipientPhone}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                recipientPhone: e.target.value,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                          <input
                            type="text"
                            placeholder="Client GSTIN"
                            value={form.recipientGstin}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                recipientGstin: e.target.value.toUpperCase(),
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
                          />
                          <input
                            type="text"
                            placeholder="Client CIN"
                            value={form.recipientCin}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                recipientCin: e.target.value.toUpperCase(),
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
                          />
                          <input
                            type="text"
                            placeholder="Place of Supply"
                            value={form.placeOfSupply}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                placeOfSupply: e.target.value,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                          <input
                            type="text"
                            placeholder="PO / Reference No."
                            value={form.poNumber}
                            onChange={(e) =>
                              setForm({ ...form, poNumber: e.target.value })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                        </div>
                        <textarea
                          rows={2}
                          placeholder="Client Billing Address"
                          value={form.recipientAddress}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              recipientAddress: e.target.value,
                            })
                          }
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                        />
                        <input
                          type="text"
                          placeholder="Invoice Subject (Optional)"
                          value={form.subject}
                          onChange={(e) =>
                            setForm({ ...form, subject: e.target.value })
                          }
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                        />
                      </div>
                    </>
                  )}

                  {builderTab === "ITEMS" && (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
                            Shipping (₹)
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
                            TDS Withheld (%)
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
                      </div>

                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-800 uppercase">
                            Invoice Line Items ({lineItems.length})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setLineItems((prev) => [
                                ...prev,
                                emptyLineItem(prev.length + 1),
                              ])
                            }
                            className="px-3 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Row</span>
                          </button>
                        </div>

                        {lineItems.map((li, idx) => (
                          <div
                            key={li.id}
                            className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <input
                                type="text"
                                placeholder={`Item #${idx + 1} Description`}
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
                                  className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <div className="grid grid-cols-5 gap-2">
                              <input
                                type="text"
                                placeholder="HSN/SAC"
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
                                placeholder="Qty"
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
                                placeholder="Disc %"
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
                                placeholder="Tax %"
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

                  {builderTab === "BANK_NOTES" && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          placeholder="Bank Name"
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
                          placeholder="Account Number"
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
                      <div className="grid grid-cols-2 gap-3">
                        <input
                          type="text"
                          placeholder="Signatory Name"
                          value={form.signatoryName}
                          onChange={(e) =>
                            setForm({ ...form, signatoryName: e.target.value })
                          }
                          className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        />
                        <input
                          type="text"
                          placeholder="Signatory Designation"
                          value={form.signatoryDesignation}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              signatoryDesignation: e.target.value,
                            })
                          }
                          className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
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
                        placeholder="Terms & Conditions"
                        value={form.terms}
                        onChange={(e) =>
                          setForm({ ...form, terms: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                      />
                    </>
                  )}

                  {builderTab === "STYLE" && (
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
                    Grand Total:{" "}
                    <span className="text-indigo-700 font-mono">
                      {formatInvoiceMoney(totals.grandTotal, form.currency)}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowBuilder(false)}
                      className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {saving
                        ? "Saving..."
                        : editing
                        ? "Update Invoice"
                        : "Save & Generate Invoice"}
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Live A4 Preview */}
              <div className="lg:col-span-6 bg-slate-200/80 overflow-auto p-5 flex justify-center items-start">
                <div className="origin-top scale-[0.65] sm:scale-[0.72] xl:scale-[0.78] mb-[-220px]">
                  <InvoiceSheetPreview
                    invoice={liveDraftRecord}
                    companyTagline={activeTemplate?.companyTagline}
                    companyWebsite={activeTemplate?.companyWebsite}
                  />
                </div>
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
                  Invoice #{previewInv.invoiceNumber}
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
                      previewSheetRef.current
                    )
                  }
                  className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() =>
                    setMailTarget({ invoice: previewInv, mode: "SEND" })
                  }
                  className="px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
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
                sheetRef={previewSheetRef}
              />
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
