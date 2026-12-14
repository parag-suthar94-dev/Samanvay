"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  Copy,
  Edit3,
  Eye,
  Image as ImageIcon,
  Layers,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useWorkspaceSession, type OrganizationInfo } from "@/components/AppShell";
import { canWriteOnRoute } from "@/lib/rbac";
import A4ScaledPreview from "@/components/A4ScaledPreview";
import InfoTooltip from "@/components/InfoTooltip";
import InvoiceStyleCustomizer from "@/components/InvoiceStyleCustomizer";
import InvoiceSheetPreview from "@/components/InvoiceSheetPreview";
import ResponsiveModal from "@/components/ResponsiveModal";
import { extractGstinFromTaxId } from "@/lib/gst-invoice-engine";
import {
  DEFAULT_INVOICE_STYLE,
  parseStyleConfig,
  resolveDefaultInvoiceTemplate,
  SAMPLE_INVOICE_LINE_ITEMS,
  type InvoiceRecordData,
  type InvoiceStyleConfig,
} from "@/lib/invoice-studio";

export interface InvoiceTemplateItem {
  id: string;
  name: string;
  description?: string | null;
  isDefault: boolean;
  organizationId?: string | null;
  companyName: string;
  companyTagline?: string | null;
  companyLogo?: string | null;
  companyAddress?: string | null;
  companyEmail?: string | null;
  companyPhone?: string | null;
  companyWebsite?: string | null;
  gstin?: string | null;
  cin?: string | null;
  pan?: string | null;
  bankName?: string | null;
  bankAccountNo?: string | null;
  bankIfsc?: string | null;
  bankBranch?: string | null;
  upiId?: string | null;
  signatoryName?: string | null;
  signatoryDesignation?: string | null;
  signatureUrl?: string | null;
  stampUrl?: string | null;
  invoicePrefix: string;
  defaultCurrency: string;
  defaultTerms?: string | null;
  defaultNotes?: string | null;
  styleConfigJson: string;
}

function readImageAsDataUrl(file: File, maxDim = 480): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(raw);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/png"));
      };
      img.onerror = () => resolve(raw);
      img.src = raw;
    };
    reader.readAsDataURL(file);
  });
}

function resolveCleanOrgGstin(org?: OrganizationInfo | null): string {
  if (!org) return "";
  const direct = String(org.companyGstin || "").trim().toUpperCase();
  if (direct) {
    return extractGstinFromTaxId(direct) || (!/CIN:|PAN:|TAN:/i.test(direct) ? direct : "");
  }
  return extractGstinFromTaxId(org.companyTaxId) || "";
}

function sanitizeStoredGstin(raw?: string | null): string {
  const val = String(raw || "").trim().toUpperCase();
  if (!val) return "";
  const extracted = extractGstinFromTaxId(val);
  if (extracted) return extracted;
  return /CIN:|PAN:|TAN:|GST:/i.test(val) ? "" : val;
}

export default function InvoiceTemplatesPanel() {
  const {
    isFullAccess,
    moduleAccess,
    organizations: sessionOrgs,
    activeOrganizationId,
  } = useWorkspaceSession();
  const canWrite =
    isFullAccess || canWriteOnRoute(moduleAccess["invoices:templates"]);

  const [templates, setTemplates] = useState<InvoiceTemplateItem[]>([]);
  const [organizations, setOrganizations] = useState<OrganizationInfo[]>(
    sessionOrgs || []
  );
  const effectiveOrgs = useMemo(
    () => (organizations.length > 0 ? organizations : sessionOrgs),
    [organizations, sessionOrgs]
  );
  const [orgFilter, setOrgFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [listError, setListError] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [showStudio, setShowStudio] = useState(false);
  const [editing, setEditing] = useState<InvoiceTemplateItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [studioTab, setStudioTab] = useState<"BRAND" | "BANK_SIGN" | "DESIGN">(
    "BRAND"
  );
  const [studioMobilePane, setStudioMobilePane] = useState<"EDIT" | "PREVIEW">(
    "EDIT"
  );
  const [deleteTarget, setDeleteTarget] = useState<InvoiceTemplateItem | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    name: "",
    description: "",
    organizationId: "",
    isDefault: false,
    companyName: "",
    companyTagline: "",
    companyLogo: "",
    companyAddress: "",
    companyEmail: "",
    companyPhone: "",
    companyWebsite: "",
    gstin: "",
    cin: "",
    pan: "",
    bankName: "",
    bankAccountNo: "",
    bankIfsc: "",
    bankBranch: "",
    upiId: "",
    signatoryName: "Authorized Signatory",
    signatoryDesignation: "Accounts & Billing",
    signatureUrl: "",
    stampUrl: "",
    invoicePrefix: "INV/26-27/",
    defaultCurrency: "INR",
    defaultTerms:
      "1. Payment is due within 15 days of invoice date.\n2. Please mention Invoice No. on remittance advice.",
    defaultNotes: "Thank you for your business!",
  });
  const [styleConfig, setStyleConfig] = useState<InvoiceStyleConfig>({
    ...DEFAULT_INVOICE_STYLE,
  });

  const hasLoadedOnceRef = React.useRef(false);

  const loadTemplates = useCallback(async () => {
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/invoices/templates");
      if (res.ok) {
        const d = await res.json();
        setTemplates(d.templates || []);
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
    loadTemplates();
    const onRefresh = () => {
      loadTemplates();
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [loadTemplates]);

  const getOrgInfo = useCallback(
    (orgId?: string | null) =>
      orgId ? effectiveOrgs.find((o) => o.id === orgId) : undefined,
    [effectiveOrgs]
  );

  const resolvedActiveDefault = useMemo(
    () => resolveDefaultInvoiceTemplate(templates, activeOrganizationId),
    [templates, activeOrganizationId]
  );

  const filteredTemplates = useMemo(() => {
    if (orgFilter === "ALL") return templates;
    if (orgFilter === "GLOBAL") {
      return templates.filter((t) => !t.organizationId);
    }
    return templates.filter((t) => t.organizationId === orgFilter);
  }, [templates, orgFilter]);

  function openNew() {
    setEditing(null);
    setStudioTab("BRAND");
    setStudioMobilePane("EDIT");
    setErrorMsg("");
    const defaultTargetOrgId = activeOrganizationId || "";
    const targetOrgObj = getOrgInfo(defaultTargetOrgId);
    const hasOrgDefaultAlready = templates.some(
      (t) => (t.organizationId || "") === defaultTargetOrgId && t.isDefault
    );
    setForm({
      name: "",
      description: "",
      organizationId: defaultTargetOrgId,
      isDefault: !hasOrgDefaultAlready,
      companyName: targetOrgObj?.companyName || "",
      companyTagline: targetOrgObj?.companyTagline || "",
      companyLogo: targetOrgObj?.companyLogo || "",
      companyAddress: targetOrgObj?.companyAddress || "",
      companyEmail: targetOrgObj?.companyEmail || "",
      companyPhone: targetOrgObj?.companyPhone || "",
      companyWebsite: targetOrgObj?.companyWebsite || "",
      gstin: resolveCleanOrgGstin(targetOrgObj),
      cin: "",
      pan: "",
      bankName: "",
      bankAccountNo: "",
      bankIfsc: "",
      bankBranch: "",
      upiId: "",
      signatoryName: "Authorized Signatory",
      signatoryDesignation: "Director / Finance",
      signatureUrl: "",
      stampUrl: "",
      invoicePrefix: "INV/",
      defaultCurrency: "INR",
      defaultTerms:
        "1. Payment is due within 15 days.\n2. Quote Invoice No. on bank transfer.",
      defaultNotes: "Thank you for partnering with us!",
    });
    setStyleConfig({ ...DEFAULT_INVOICE_STYLE });
    setShowStudio(true);
  }

  function openEdit(t: InvoiceTemplateItem) {
    setEditing(t);
    setStudioTab("BRAND");
    setStudioMobilePane("EDIT");
    setErrorMsg("");
    setForm({
      name: t.name,
      description: t.description || "",
      organizationId: t.organizationId || "",
      isDefault: t.isDefault,
      companyName: t.companyName,
      companyTagline: t.companyTagline || "",
      companyLogo: t.companyLogo || "",
      companyAddress: t.companyAddress || "",
      companyEmail: t.companyEmail || "",
      companyPhone: t.companyPhone || "",
      companyWebsite: t.companyWebsite || "",
      gstin: sanitizeStoredGstin(t.gstin),
      cin: t.cin || "",
      pan: t.pan || "",
      bankName: t.bankName || "",
      bankAccountNo: t.bankAccountNo || "",
      bankIfsc: t.bankIfsc || "",
      bankBranch: t.bankBranch || "",
      upiId: t.upiId || "",
      signatoryName: t.signatoryName || "",
      signatoryDesignation: t.signatoryDesignation || "",
      signatureUrl: t.signatureUrl || "",
      stampUrl: t.stampUrl || "",
      invoicePrefix: t.invoicePrefix || "INV/",
      defaultCurrency: t.defaultCurrency || "INR",
      defaultTerms: t.defaultTerms || "",
      defaultNotes: t.defaultNotes || "",
    });
    setStyleConfig(parseStyleConfig(t.styleConfigJson));
    setShowStudio(true);
  }

  async function handleDuplicate(t: InvoiceTemplateItem) {
    setListError("");
    setNotice("");
    try {
      const res = await fetch("/api/invoices/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...t,
          organizationId: t.organizationId || null,
          name: `${t.name} (Copy)`,
          isDefault: false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 202) {
        setListError(
          data.message ||
            data.error ||
            `Duplicate request for "${t.name}" was queued for approval and not applied immediately.`
        );
        return;
      }
      if (!res.ok) {
        setListError(data.error || `Failed to duplicate template "${t.name}".`);
        return;
      }
      setNotice(`Duplicated template "${t.name}".`);
      await loadTemplates();
    } catch {
      setListError(`Network error duplicating template "${t.name}".`);
    }
  }

  async function handleSetDefault(t: InvoiceTemplateItem) {
    setListError("");
    setNotice("");
    try {
      const res = await fetch(`/api/invoices/templates/${t.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isDefault: true,
          organizationId: t.organizationId || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 202) {
        setListError(
          data.message ||
            data.error ||
            `Request to set "${t.name}" as default was queued for approval and not applied immediately.`
        );
        return;
      }
      if (!res.ok) {
        setListError(
          data.error || `Failed to set "${t.name}" as default template.`
        );
        return;
      }
      const taggedOrg = getOrgInfo(t.organizationId);
      setNotice(
        taggedOrg
          ? `"${t.name}" set as default invoice template for ${taggedOrg.brandName}.`
          : `"${t.name}" set as global fallback default invoice template.`
      );
      await loadTemplates();
    } catch {
      setListError(`Network error setting "${t.name}" as default template.`);
    }
  }

  function handleDelete(t: InvoiceTemplateItem) {
    setListError("");
    setDeleteTarget(t);
  }

  async function confirmDeleteTemplate() {
    if (!deleteTarget) return;
    const t = deleteTarget;
    setDeleting(true);
    setListError("");
    setNotice("");
    try {
      const res = await fetch(`/api/invoices/templates/${t.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 202) {
        setDeleteTarget(null);
        setListError(
          data.message ||
            data.error ||
            `Delete request for "${t.name}" was queued for approval and not applied immediately.`
        );
        return;
      }
      if (!res.ok) {
        setDeleteTarget(null);
        setListError(data.error || `Failed to delete template "${t.name}".`);
        return;
      }
      setDeleteTarget(null);
      setNotice(`Deleted template "${t.name}".`);
      await loadTemplates();
    } catch {
      setDeleteTarget(null);
      setListError(`Network error deleting template "${t.name}".`);
    } finally {
      setDeleting(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg("");
    try {
      const url = editing
        ? `/api/invoices/templates/${editing.id}`
        : "/api/invoices/templates";
      const method = editing ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          organizationId: form.organizationId || null,
          styleConfigJson: JSON.stringify(styleConfig),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to save template.");
        return;
      }
      setShowStudio(false);
      setNotice(
        editing
          ? `Updated template "${form.name}".`
          : `Created independent brand template "${form.name}".`
      );
      await loadTemplates();
    } finally {
      setSaving(false);
    }
  }

  const previewInvoice: InvoiceRecordData = {
    kind: "GENERATED",
    invoiceNumber: `${form.invoicePrefix || "INV/"}0042`,
    status: "SENT",
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
    currency: form.defaultCurrency || "INR",
    billerName: form.companyName || "Your Brand Name",
    billerCompany: form.companyName || "Your Brand Pvt. Ltd.",
    billerEmail: form.companyEmail,
    billerPhone: form.companyPhone,
    billerAddress: form.companyAddress,
    billerGstin: form.gstin,
    billerCin: form.cin,
    billerPan: form.pan,
    billerLogo: form.companyLogo,
    recipientName: "Client Contact",
    recipientCompany: "Sample Client Enterprises Pvt. Ltd.",
    recipientEmail: "accounts@sampleclient.in",
    recipientPhone: "+91 98250 12345",
    recipientAddress: "Level 8, Corporate Annex, Mumbai 400051",
    recipientGstin: "27AAACS9988K1Z1",
    recipientCin: "U72900MH2022PTC123456",
    placeOfSupply: "Maharashtra (27)",
    poNumber: "PO-2026-109",
    subject: "Monthly Managed Retainer & Software License",
    lineItemsJson: JSON.stringify(SAMPLE_INVOICE_LINE_ITEMS),
    subtotal: 60000,
    discountTotal: 750,
    taxMode: "CGST_SGST",
    taxTotal: 10665,
    shippingAmount: 0,
    tdsPercent: 0,
    tdsAmount: 0,
    grandTotal: 69915,
    amountPaid: 0,
    bankDetailsJson: JSON.stringify({
      bankName: form.bankName,
      accountName: form.companyName,
      accountNo: form.bankAccountNo,
      ifsc: form.bankIfsc,
      branch: form.bankBranch,
      upiId: form.upiId,
    }),
    signatoryName: form.signatoryName,
    signatoryDesignation: form.signatoryDesignation,
    signatureUrl: form.signatureUrl,
    stampUrl: form.stampUrl,
    terms: form.defaultTerms,
    notes: form.defaultNotes,
    styleConfigJson: JSON.stringify(styleConfig),
    sourceMode: "BUILDER",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Multi-Brand Invoice Templates
            </h2>
            <InfoTooltip content="Each saved template can have its own completely independent Company Name, Logo, Address, GSTIN, CIN, Bank/UPI, Signature, Stamp, and mega visual layout customization." />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Save multiple brands / business units with different logos &amp; layouts
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          {effectiveOrgs.length > 0 && (
            <select
              value={orgFilter}
              onChange={(e) => setOrgFilter(e.target.value)}
              aria-label="Filter invoice templates by organization"
              className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 whitespace-nowrap max-w-[260px]"
            >
              <option value="ALL">
                All Organizations ({templates.length})
              </option>
              {effectiveOrgs.map((org) => {
                const oid = org.id || "default";
                return (
                  <option key={oid} value={oid}>
                    {org.brandName} — {org.companyName}
                  </option>
                );
              })}
              <option value="GLOBAL">Global / Untagged Only</option>
            </select>
          )}
          {canWrite && (
            <button
              type="button"
              onClick={openNew}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Create Invoice Template</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {listError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-3">
          <span>{listError}</span>
          <button
            type="button"
            onClick={() => setListError("")}
            className="hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-sm text-slate-500">
          Loading invoice templates...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredTemplates.map((t) => {
            const st = parseStyleConfig(t.styleConfigJson);
            const taggedOrg = getOrgInfo(t.organizationId);
            const isActiveOrgDef = resolvedActiveDefault?.id === t.id;
            return (
              <div
                key={t.id}
                className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      {t.companyLogo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={t.companyLogo}
                          alt={t.companyName}
                          className="w-12 h-12 rounded-xl border border-slate-200 object-contain bg-white p-1 shrink-0"
                        />
                      ) : (
                        <div
                          style={{ backgroundColor: st.primaryColor }}
                          className="w-12 h-12 rounded-xl text-white font-bold text-sm flex items-center justify-center shrink-0"
                        >
                          <Layers className="w-5 h-5" />
                        </div>
                      )}
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-bold text-slate-900">
                            {t.name}
                          </h3>
                          {taggedOrg ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold whitespace-nowrap">
                              <Building2 className="w-2.5 h-2.5 shrink-0" />
                              <span>{taggedOrg.brandName}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold whitespace-nowrap">
                              Global Fallback
                            </span>
                          )}
                          {(isActiveOrgDef || t.isDefault) && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold whitespace-nowrap">
                              <Star className="w-3 h-3 fill-amber-500 text-amber-500 shrink-0" />
                              <span>
                                {isActiveOrgDef
                                  ? "Active Org Default"
                                  : taggedOrg
                                  ? `${taggedOrg.brandName} Default`
                                  : "Global Default"}
                              </span>
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-indigo-700 mt-0.5">
                          {t.companyName}
                        </div>
                        {t.description && (
                          <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                            {t.description}
                          </p>
                        )}
                      </div>
                    </div>
                    <span
                      style={{
                        backgroundColor: st.headerBgColor,
                        color: st.headerTextColor,
                        borderColor: st.primaryColor,
                      }}
                      className="px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 whitespace-nowrap"
                    >
                      {st.layoutPreset.replace(/_/g, " ")}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      Prefix: {t.invoicePrefix}
                    </span>
                    {t.gstin && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        GSTIN: {t.gstin}
                      </span>
                    )}
                    {t.cin && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        CIN: {t.cin}
                      </span>
                    )}
                    {t.bankName && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        Bank: {t.bankName}
                      </span>
                    )}
                  </div>
                </div>

                {canWrite && (
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    {!t.isDefault ? (
                      <button
                        type="button"
                        onClick={() => handleSetDefault(t)}
                        className="h-8 text-xs font-semibold text-slate-600 hover:text-amber-700 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Star className="w-3.5 h-3.5 shrink-0" />
                        <span>Set Default</span>
                      </button>
                    ) : (
                      <span className="text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
                        {isActiveOrgDef
                          ? "Active Org Default"
                          : taggedOrg
                          ? `Default for ${taggedOrg.brandName}`
                          : "Global Default"}
                      </span>
                    )}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDuplicate(t)}
                        className="h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>Clone</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(t)}
                        className="h-8 px-2.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5 shrink-0" />
                        <span>Customize</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(t)}
                        aria-label={`Delete ${t.name}`}
                        className="h-8 w-8 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Split-Screen Template Customizer Studio */}
      {showStudio && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-7xl h-[92vh] flex flex-col overflow-hidden">
            <div className="px-4 sm:px-6 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  {editing
                    ? `Customize Template: ${editing.name}`
                    : "New Independent Brand Invoice Template"}
                </h3>
                <p className="text-xs text-slate-500 hidden sm:block">
                  Configure top-to-bottom: Header &amp; Brand, Body &amp; Layout Design, and Footer Bank/Signatory/Terms
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowStudio(false)}
                aria-label="Close studio"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mobile & Tablet (< lg) Segmented Switcher */}
            <div className="lg:hidden px-3 sm:px-4 py-2 border-b border-slate-200 bg-white shrink-0">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
                <button
                  type="button"
                  onClick={() => setStudioMobilePane("EDIT")}
                  className={`h-8 rounded-lg text-xs font-bold transition cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                    studioMobilePane === "EDIT"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5 shrink-0" />
                  <span>Edit Template</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStudioMobilePane("PREVIEW")}
                  className={`h-8 rounded-lg text-xs font-bold transition cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                    studioMobilePane === "PREVIEW"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Eye className="w-3.5 h-3.5 shrink-0" />
                  <span>Live A4 Preview</span>
                </button>
              </div>
            </div>

            <form
              onSubmit={handleSave}
              className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden"
            >
              {/* Left Editor Pane */}
              <div
                className={`${
                  studioMobilePane === "EDIT" ? "flex" : "hidden lg:flex"
                } lg:col-span-5 lg:border-r border-slate-200 flex-col min-h-0 overflow-hidden bg-white`}
              >
                <div className="px-3 py-2.5 border-b border-slate-100 grid grid-cols-3 gap-1.5 bg-slate-50/70 shrink-0">
                  {[
                    {
                      id: "BRAND" as const,
                      label: "1. Header",
                      title: "1. Header & Brand",
                    },
                    {
                      id: "DESIGN" as const,
                      label: "2. Body",
                      title: "2. Body & Layout Design",
                    },
                    {
                      id: "BANK_SIGN" as const,
                      label: "3. Footer",
                      title: "3. Footer: Bank, Signatory & Terms",
                    },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      title={tab.title}
                      onClick={() => setStudioTab(tab.id)}
                      className={`h-9 px-2 rounded-xl text-[11px] font-bold transition cursor-pointer whitespace-nowrap inline-flex items-center justify-center min-w-0 ${
                        studioTab === tab.id
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                  {studioTab === "BRAND" && (
                    <>
                      {/* Tag Template to Created Organization */}
                      <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200/80 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            <span>Tag to Created Organization</span>
                          </label>
                          {form.organizationId && (
                            <button
                              type="button"
                              onClick={() => {
                                const picked = getOrgInfo(form.organizationId);
                                if (!picked) return;
                                setForm((prev) => ({
                                  ...prev,
                                  companyName:
                                    picked.companyName || prev.companyName,
                                  companyTagline:
                                    picked.companyTagline ||
                                    prev.companyTagline,
                                  companyLogo:
                                    picked.companyLogo || prev.companyLogo,
                                  companyAddress:
                                    picked.companyAddress ||
                                    prev.companyAddress,
                                  companyEmail:
                                    picked.companyEmail || prev.companyEmail,
                                  companyPhone:
                                    picked.companyPhone || prev.companyPhone,
                                  companyWebsite:
                                    picked.companyWebsite ||
                                    prev.companyWebsite,
                                  gstin: resolveCleanOrgGstin(picked) || prev.gstin,
                                }));
                              }}
                              className="h-7 px-2.5 rounded-lg bg-white border border-indigo-200 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <RefreshCw className="w-3 h-3 shrink-0" />
                              <span>Pull Org Details</span>
                            </button>
                          )}
                        </div>
                        <select
                          value={form.organizationId}
                          onChange={(e) =>
                            setForm({ ...form, organizationId: e.target.value })
                          }
                          aria-label="Tag to Created Organization"
                          className="w-full h-9 px-3 rounded-xl border border-indigo-200 bg-white text-xs font-semibold text-slate-800"
                        >
                          <option value="">
                            -- Global / All Organizations (Fallback) --
                          </option>
                          {effectiveOrgs.map((org) => {
                            const oid = org.id || "default";
                            return (
                              <option key={oid} value={oid}>
                                {org.brandName} — {org.companyName}
                                {org.id === activeOrganizationId
                                  ? " (Active Org)"
                                  : ""}
                              </option>
                            );
                          })}
                        </select>
                        <p className="text-[11px] text-indigo-900/75 leading-snug">
                          When an organization is active in Invoice Generator,
                          its tagged default template is selected automatically.
                          All other templates stay available for one-time use.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Template Name *
                          </label>
                          <input
                            required
                            type="text"
                            value={form.name}
                            onChange={(e) =>
                              setForm({ ...form, name: e.target.value })
                            }
                            placeholder="e.g. Samanvay Consulting LLP"
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-sm"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Brand / Biller Company Name *
                          </label>
                          <input
                            required
                            type="text"
                            value={form.companyName}
                            onChange={(e) =>
                              setForm({ ...form, companyName: e.target.value })
                            }
                            placeholder="e.g. Samanvay Operations Pvt. Ltd."
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-sm font-semibold"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Tagline
                          </label>
                          <input
                            type="text"
                            value={form.companyTagline}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                companyTagline: e.target.value,
                              })
                            }
                            placeholder="e.g. Enterprise Consulting & Operations"
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Invoice Prefix
                          </label>
                          <input
                            type="text"
                            value={form.invoicePrefix}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                invoicePrefix: e.target.value,
                              })
                            }
                            placeholder="INV/26-27/"
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Default Currency
                          </label>
                          <select
                            value={form.defaultCurrency}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                defaultCurrency: e.target.value,
                              })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                          >
                            <option value="INR">INR (₹)</option>
                            <option value="USD">USD ($)</option>
                            <option value="EUR">EUR (€)</option>
                            <option value="GBP">GBP (£)</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Template Brand Logo (Independent per Template)
                        </label>
                        <div className="flex items-center gap-3 flex-wrap">
                          <label className="h-9 px-3 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 text-xs font-semibold text-indigo-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                            <ImageIcon className="w-4 h-4 shrink-0" />
                            <span>
                              {form.companyLogo ? "Change Logo" : "Upload Logo"}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                e.target.value = "";
                                if (!f) return;
                                const u = await readImageAsDataUrl(f, 480);
                                setForm((prev) => ({
                                  ...prev,
                                  companyLogo: u,
                                }));
                              }}
                              className="hidden"
                            />
                          </label>
                          {form.companyLogo && (
                            <>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={form.companyLogo}
                                alt="Logo"
                                className="h-9 w-auto object-contain rounded border border-slate-200 bg-white px-1"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setForm({ ...form, companyLogo: "" })
                                }
                                className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                              >
                                Remove
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Email
                          </label>
                          <input
                            type="email"
                            placeholder="billing@company.com"
                            value={form.companyEmail}
                            onChange={(e) =>
                              setForm({ ...form, companyEmail: e.target.value })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Phone
                          </label>
                          <input
                            type="text"
                            placeholder="+91 98765 43210"
                            value={form.companyPhone}
                            onChange={(e) =>
                              setForm({ ...form, companyPhone: e.target.value })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Website
                          </label>
                          <input
                            type="text"
                            placeholder="https://company.com"
                            value={form.companyWebsite}
                            onChange={(e) =>
                              setForm({ ...form, companyWebsite: e.target.value })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            GSTIN
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. 27AABCU9603R1ZM"
                            value={form.gstin}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                gstin: e.target.value.toUpperCase(),
                              })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            CIN
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. U72900MH2020PTC123456"
                            value={form.cin}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                cin: e.target.value.toUpperCase(),
                              })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            PAN
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. AABCU9603R"
                            value={form.pan}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                pan: e.target.value.toUpperCase(),
                              })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-mono"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Registered Office Address
                        </label>
                        <textarea
                          rows={2}
                          placeholder="Registered office street, city, state, PIN code"
                          value={form.companyAddress}
                          onChange={(e) =>
                            setForm({ ...form, companyAddress: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>

                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.isDefault}
                          onChange={(e) =>
                            setForm({ ...form, isDefault: e.target.checked })
                          }
                          className="rounded border-slate-300 text-indigo-600 shrink-0"
                        />
                        <span>
                          {form.organizationId
                            ? `Set as default invoice template for ${
                                getOrgInfo(form.organizationId)?.brandName ||
                                "tagged organization"
                              }`
                            : "Set as global fallback default invoice template"}
                        </span>
                      </label>
                    </>
                  )}

                  {studioTab === "DESIGN" && (
                    <InvoiceStyleCustomizer
                      style={styleConfig}
                      onChange={setStyleConfig}
                    />
                  )}

                  {studioTab === "BANK_SIGN" && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Bank Name
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. HDFC Bank"
                            value={form.bankName}
                            onChange={(e) =>
                              setForm({ ...form, bankName: e.target.value })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Account Holder Name
                          </label>
                          <input
                            type="text"
                            readOnly
                            value={form.companyName}
                            placeholder="Derived from Company Name"
                            title="Account Holder Name defaults to Brand / Biller Company Name"
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-600"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Account Number
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. 50200012345678"
                            value={form.bankAccountNo}
                            onChange={(e) =>
                              setForm({ ...form, bankAccountNo: e.target.value })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            IFSC Code
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. HDFC0000123"
                            value={form.bankIfsc}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                bankIfsc: e.target.value.toUpperCase(),
                              })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Bank Branch
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Nariman Point, Mumbai"
                            value={form.bankBranch}
                            onChange={(e) =>
                              setForm({ ...form, bankBranch: e.target.value })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            UPI ID
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. brand@icici"
                            value={form.upiId}
                            onChange={(e) =>
                              setForm({ ...form, upiId: e.target.value })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-mono"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Signatory Name
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Authorized Signatory"
                            value={form.signatoryName}
                            onChange={(e) =>
                              setForm({ ...form, signatoryName: e.target.value })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Signatory Designation
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Director / Finance"
                            value={form.signatoryDesignation}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                signatoryDesignation: e.target.value,
                              })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Signature Image
                          </label>
                          <div className="flex items-center gap-2">
                            <label className="flex-1 h-9 px-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0">
                              <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {form.signatureUrl
                                  ? "Replace Signature"
                                  : "Upload Signature"}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={async (e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = "";
                                  if (!f) return;
                                  const u = await readImageAsDataUrl(f, 400);
                                  setForm((prev) => ({
                                    ...prev,
                                    signatureUrl: u,
                                  }));
                                }}
                                className="hidden"
                              />
                            </label>
                            {form.signatureUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setForm({ ...form, signatureUrl: "" })
                                }
                                className="h-9 px-2.5 rounded-xl border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer whitespace-nowrap shrink-0"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Company Seal / Stamp
                          </label>
                          <div className="flex items-center gap-2">
                            <label className="flex-1 h-9 px-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0">
                              <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {form.stampUrl ? "Replace Stamp" : "Upload Stamp"}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={async (e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = "";
                                  if (!f) return;
                                  const u = await readImageAsDataUrl(f, 400);
                                  setForm((prev) => ({ ...prev, stampUrl: u }));
                                }}
                                className="hidden"
                              />
                            </label>
                            {form.stampUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setForm({ ...form, stampUrl: "" })
                                }
                                className="h-9 px-2.5 rounded-xl border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer whitespace-nowrap shrink-0"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Default Notes
                        </label>
                        <textarea
                          rows={2}
                          placeholder="Thank you note or remittance instruction"
                          value={form.defaultNotes}
                          onChange={(e) =>
                            setForm({ ...form, defaultNotes: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Default Terms &amp; Conditions
                        </label>
                        <textarea
                          rows={3}
                          placeholder="Payment due terms, late fees, jurisdiction, etc."
                          value={form.defaultTerms}
                          onChange={(e) =>
                            setForm({ ...form, defaultTerms: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        />
                      </div>
                    </>
                  )}
                </div>

                {errorMsg && (
                  <div className="px-5 py-2 bg-rose-50 text-rose-700 text-xs font-semibold">
                    {errorMsg}
                  </div>
                )}

                <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowStudio(false)}
                    className="h-9 px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center justify-center"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-9 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 inline-flex items-center justify-center"
                  >
                    {saving ? "Saving Template..." : "Save Brand Template"}
                  </button>
                </div>
              </div>

              {/* Right Live A4 Preview Pane */}
              <div
                className={`${
                  studioMobilePane === "PREVIEW" ? "flex" : "hidden lg:flex"
                } lg:col-span-7 bg-slate-200/80 overflow-y-auto overflow-x-hidden p-3 sm:p-5 lg:p-6 flex-col items-center min-h-0`}
              >
                <A4ScaledPreview maxScale={0.86} showPageGuides={false}>
                  <InvoiceSheetPreview
                    invoice={previewInvoice}
                    companyTagline={form.companyTagline}
                    companyWebsite={form.companyWebsite}
                  />
                </A4ScaledPreview>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Styled Delete Confirmation Modal */}
      <ResponsiveModal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title="Delete Invoice Template"
        subtitle={
          deleteTarget
            ? `Remove "${deleteTarget.name}" from saved templates`
            : undefined
        }
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="h-9 px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={confirmDeleteTemplate}
              className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>{deleting ? "Deleting..." : "Delete Template"}</span>
            </button>
          </>
        }
      >
        <p className="text-xs text-slate-600 leading-relaxed">
          Are you sure you want to delete invoice template{" "}
          <span className="font-bold text-slate-900">
            &ldquo;{deleteTarget?.name}&rdquo;
          </span>
          ? Existing generated invoices will not be affected, but this brand
          layout will no longer be available for new invoices.
        </p>
      </ResponsiveModal>
    </div>
  );
}
