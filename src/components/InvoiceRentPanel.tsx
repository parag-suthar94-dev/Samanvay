"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Camera,
  CheckSquare,
  Download,
  Edit3,
  ExternalLink,
  FileCheck2,
  FileText,
  Flame,
  IndianRupee,
  Landmark,
  MapPin,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Wrench,
  X,
  Eye,
} from "lucide-react";
import { useWorkspaceSession } from "@/components/AppShell";
import MobileFilterBar from "@/components/MobileFilterBar";
import { canWriteOnRoute } from "@/lib/rbac";
import {
  computeRentTdsAmount,
  type PaidByParty,
  type RentDocCategory,
  type RentItemType,
  type RentTdsMode,
} from "@/lib/rent-payroll";
import { ensurePdfFileName, triggerBlobDownload } from "@/lib/pdf-export";
import { currentMonthISO, todayISO } from "@/lib/utils";

export interface RentDocumentItem {
  id: string;
  propertyId: string;
  organizationId: string;
  category: RentDocCategory;
  title: string;
  billingMonth: string;
  billAmount: number;
  paidBy: PaidByParty;
  fileName: string;
  mimeType: string;
  fileSize: number;
  notes: string;
  uploadedByName: string;
  createdAt: string;
  isImage: boolean;
  isPdf: boolean;
  previewUrl: string;
  downloadUrl: string;
  pdfDownloadUrl: string;
}

export interface RentPropertyItem {
  id: string;
  organizationId: string;
  itemType: RentItemType;
  title: string;
  ownerName: string;
  ownerPhone: string;
  ownerPan: string;
  addressLine: string;
  city: string;
  state: string;
  country: string;
  pincode: string;
  rentInDate: string;
  rentOutDate: string;
  isCurrentlyRenting: boolean;
  rentAmount: number;
  tdsMode: RentTdsMode;
  tdsValue: number;
  tdsAmount: number;
  netRentPayable: number;
  maintenanceAmount: number;
  maintenancePaidBy: PaidByParty;
  electricityPaidBy: PaidByParty;
  municipalTaxPaidBy: PaidByParty;
  securityDeposit: number;
  notes: string;
  status: string;
  documents: RentDocumentItem[];
}

interface RentPropertySummary {
  totalProperties: number;
  activeCount: number;
  totalMonthlyRent: number;
  totalMonthlyTds: number;
  totalNetPayable: number;
  totalMaintenanceAmount: number;
  documentCount: number;
}

type DetailTab =
  | "PHOTOS"
  | "LEGAL"
  | "MAINTENANCE"
  | "ELECTRICITY"
  | "MUNICIPAL_TAX"
  | "BUNDLE";

interface PropertyFormState {
  itemType: RentItemType;
  title: string;
  ownerName: string;
  ownerPhone: string;
  ownerPan: string;
  addressLine: string;
  city: string;
  state: string;
  country: string;
  pincode: string;
  rentInDate: string;
  rentOutDate: string;
  isCurrentlyRenting: boolean;
  rentAmount: string;
  tdsMode: RentTdsMode;
  tdsValue: string;
  maintenanceAmount: string;
  maintenancePaidBy: PaidByParty;
  electricityPaidBy: PaidByParty;
  municipalTaxPaidBy: PaidByParty;
  securityDeposit: string;
  notes: string;
}

const DEFAULT_FORM_STATE = (): PropertyFormState => ({
  itemType: "PROPERTY",
  title: "",
  ownerName: "",
  ownerPhone: "",
  ownerPan: "",
  addressLine: "",
  city: "",
  state: "",
  country: "India",
  pincode: "",
  rentInDate: todayISO(),
  rentOutDate: "",
  isCurrentlyRenting: true,
  rentAmount: "0",
  tdsMode: "PERCENTAGE",
  tdsValue: "10",
  maintenanceAmount: "0",
  maintenancePaidBy: "ORGANIZATION",
  electricityPaidBy: "ORGANIZATION",
  municipalTaxPaidBy: "OWNER",
  securityDeposit: "0",
  notes: "",
});

function formatCurrency(val: number): string {
  return `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function categoryLabel(cat: string): string {
  switch (cat) {
    case "PHOTO":
      return "Property Photo";
    case "AGREEMENT":
      return "Rent Agreement";
    case "POLICE_VERIFICATION":
      return "Police Verification";
    case "MAINTENANCE_SLIP":
      return "Maintenance Slip";
    case "ELECTRICITY_BILL":
      return "Electricity Bill";
    case "MUNICIPAL_TAX_BILL":
      return "Municipal Property Tax";
    default:
      return "Other Document";
  }
}

async function readFileAsDataUrl(file: File, allowImageCompress: boolean): Promise<{
  fileName: string;
  mimeType: string;
  fileData: string;
}> {
  const lowerType = (file.type || "").toLowerCase();
  const isImage =
    lowerType.startsWith("image/") &&
    !lowerType.includes("svg") &&
    !lowerType.includes("gif");

  if (allowImageCompress && isImage && file.size > 700 * 1024) {
    try {
      const compressed = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Read error"));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error("Image decode error"));
          img.onload = () => {
            const maxDim = 1600;
            let { width, height } = img;
            if (width > maxDim || height > maxDim) {
              const ratio = Math.min(maxDim / width, maxDim / height);
              width = Math.max(1, Math.round(width * ratio));
              height = Math.max(1, Math.round(height * ratio));
            }
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              resolve(String(reader.result || ""));
              return;
            }
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL("image/jpeg", 0.85));
          };
          img.src = String(reader.result || "");
        };
        reader.readAsDataURL(file);
      });
      if (compressed.startsWith("data:image/")) {
        return {
          fileName: file.name,
          mimeType: "image/jpeg",
          fileData: compressed,
        };
      }
    } catch {
      // fall back to raw data URL
    }
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Failed reading ${file.name}`));
    reader.onload = () => resolve(String(reader.result || ""));
    reader.readAsDataURL(file);
  });

  const mimeType =
    file.type ||
    (file.name.toLowerCase().endsWith(".pdf")
      ? "application/pdf"
      : "application/octet-stream");

  return {
    fileName: file.name,
    mimeType,
    fileData: rawDataUrl,
  };
}

export default function InvoiceRentPanel() {
  const { currentRouteAccess, activeOrganizationId, formatDate } =
    useWorkspaceSession();
  const canWrite = canWriteOnRoute(currentRouteAccess);

  const [properties, setProperties] = useState<RentPropertyItem[]>([]);
  const [summary, setSummary] = useState<RentPropertySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [selectedPropertyId, setSelectedPropertyId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "PROPERTY" | "ITEM">("ALL");

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PropertyFormState>(DEFAULT_FORM_STATE);

  const [detailTab, setDetailTab] = useState<DetailTab>("PHOTOS");
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<RentDocumentItem | null>(null);

  // Monthly & legal document upload controls
  const [legalCategory, setLegalCategory] = useState<RentDocCategory>("AGREEMENT");
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadMonth, setUploadMonth] = useState(currentMonthISO());
  const [uploadAmount, setUploadAmount] = useState("");
  const [uploadPaidBy, setUploadPaidBy] = useState<PaidByParty>("ORGANIZATION");
  const [uploadNotes, setUploadNotes] = useState("");
  const [monthFilter, setMonthFilter] = useState("ALL");
  const [bundleCategoryFilter, setBundleCategoryFilter] = useState<string>("ALL");

  const hasLoadedOnceRef = React.useRef(false);

  const loadProperties = useCallback(
    async (keepSelectedId?: string) => {
      if (!hasLoadedOnceRef.current) {
        setLoading(true);
      }
      try {
        const qs = new URLSearchParams();
        if (activeOrganizationId) qs.set("organizationId", activeOrganizationId);
        const res = await fetch(`/api/invoices/rent?${qs.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          setBanner({
            type: "err",
            text: data.error || "Failed to load rented properties & items.",
          });
          setProperties([]);
          setSummary(null);
          return;
        }
        const list: RentPropertyItem[] = data.properties || [];
        setProperties(list);
        setSummary(data.summary || null);
        setSelectedPropertyId((prev) => {
          const preferred = keepSelectedId || prev;
          if (preferred && list.some((p) => p.id === preferred)) return preferred;
          return list[0]?.id || "";
        });
      } catch {
        setBanner({
          type: "err",
          text: "Network error while loading rented properties.",
        });
      } finally {
        hasLoadedOnceRef.current = true;
        setLoading(false);
      }
    },
    [activeOrganizationId]
  );

  useEffect(() => {
    void loadProperties();
  }, [loadProperties]);

  const selectedProperty = useMemo(
    () => properties.find((p) => p.id === selectedPropertyId) || null,
    [properties, selectedPropertyId]
  );

  useEffect(() => {
    setSelectedDocIds([]);
    setMonthFilter("ALL");
    if (selectedProperty) {
      if (detailTab === "MAINTENANCE") {
        setUploadPaidBy(selectedProperty.maintenancePaidBy || "ORGANIZATION");
      } else if (detailTab === "ELECTRICITY") {
        setUploadPaidBy(selectedProperty.electricityPaidBy || "ORGANIZATION");
      } else if (detailTab === "MUNICIPAL_TAX") {
        setUploadPaidBy(selectedProperty.municipalTaxPaidBy || "OWNER");
      }
    }
  }, [selectedProperty, detailTab]);

  const filteredProperties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return properties.filter((p) => {
      if (typeFilter !== "ALL" && p.itemType !== typeFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.ownerName.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        p.addressLine.toLowerCase().includes(q)
      );
    });
  }, [properties, searchQuery, typeFilter]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(DEFAULT_FORM_STATE());
    setShowModal(true);
  };

  const openEditModal = (prop: RentPropertyItem) => {
    setEditingId(prop.id);
    setForm({
      itemType: prop.itemType,
      title: prop.title,
      ownerName: prop.ownerName,
      ownerPhone: prop.ownerPhone,
      ownerPan: prop.ownerPan,
      addressLine: prop.addressLine,
      city: prop.city,
      state: prop.state,
      country: prop.country || "India",
      pincode: prop.pincode,
      rentInDate: prop.rentInDate,
      rentOutDate: prop.rentOutDate || "",
      isCurrentlyRenting: prop.isCurrentlyRenting,
      rentAmount: String(prop.rentAmount),
      tdsMode: prop.tdsMode,
      tdsValue: String(prop.tdsValue),
      maintenanceAmount: String(prop.maintenanceAmount),
      maintenancePaidBy: prop.maintenancePaidBy,
      electricityPaidBy: prop.electricityPaidBy,
      municipalTaxPaidBy: prop.municipalTaxPaidBy,
      securityDeposit: String(prop.securityDeposit),
      notes: prop.notes || "",
    });
    setShowModal(true);
  };

  const liveFormTdsAmount = useMemo(
    () =>
      computeRentTdsAmount(
        Number(form.rentAmount || 0),
        form.tdsMode,
        Number(form.tdsValue || 0)
      ),
    [form.rentAmount, form.tdsMode, form.tdsValue]
  );

  const liveFormNetPayable = Math.max(
    0,
    Math.round((Number(form.rentAmount || 0) - liveFormTdsAmount) * 100) / 100
  );

  const handleSaveProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const qs = new URLSearchParams();
      if (activeOrganizationId) qs.set("organizationId", activeOrganizationId);
      const url = editingId
        ? `/api/invoices/rent/${editingId}?${qs.toString()}`
        : `/api/invoices/rent?${qs.toString()}`;
      const res = await fetch(url, {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          rentAmount: Number(form.rentAmount || 0),
          tdsValue: Number(form.tdsValue || 0),
          maintenanceAmount: Number(form.maintenanceAmount || 0),
          securityDeposit: Number(form.securityDeposit || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "err",
          text: data.error || "Could not save rent record.",
        });
        return;
      }
      setShowModal(false);
      await loadProperties(data.property?.id);
      setBanner({
        type: "ok",
        text: editingId
          ? `Updated "${form.title}" and synced pending Rent Payroll.`
          : `Added "${form.title}" and synced Rent & TDS to Payroll (Rent Only).`,
      });
    } catch {
      setBanner({
        type: "err",
        text: "Failed to save rented property or item.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProperty = async (prop: RentPropertyItem) => {
    if (
      !window.confirm(
        `Delete "${prop.title}" along with all uploaded photos, bills, and pending rent payroll entries?`
      )
    ) {
      return;
    }
    setSaving(true);
    setBanner(null);
    try {
      const qs = new URLSearchParams();
      if (activeOrganizationId) qs.set("organizationId", activeOrganizationId);
      const res = await fetch(`/api/invoices/rent/${prop.id}?${qs.toString()}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "err", text: data.error || "Delete failed." });
        return;
      }
      await loadProperties();
      setBanner({ type: "ok", text: `Deleted "${prop.title}".` });
    } catch {
      setBanner({ type: "err", text: "Failed deleting rent property." });
    } finally {
      setSaving(false);
    }
  };

  const handleUploadFiles = async (
    filesList: FileList | null,
    category: RentDocCategory
  ) => {
    if (!selectedProperty || !filesList || filesList.length === 0) return;
    setSaving(true);
    setBanner(null);
    try {
      const prepared = [];
      for (let i = 0; i < filesList.length; i += 1) {
        const f = filesList[i];
        const parsed = await readFileAsDataUrl(f, category === "PHOTO");
        prepared.push({
          ...parsed,
          title:
            uploadTitle.trim() || f.name.replace(/\.[^.]+$/, ""),
        });
      }

      const qs = new URLSearchParams();
      if (activeOrganizationId) qs.set("organizationId", activeOrganizationId);
      const isMonthlyBill =
        category === "MAINTENANCE_SLIP" ||
        category === "ELECTRICITY_BILL" ||
        category === "MUNICIPAL_TAX_BILL";

      const res = await fetch(
        `/api/invoices/rent/${selectedProperty.id}/documents?${qs.toString()}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category,
            billingMonth: isMonthlyBill ? uploadMonth : "",
            billAmount: isMonthlyBill ? Number(uploadAmount || 0) : 0,
            paidBy: isMonthlyBill ? uploadPaidBy : "ORGANIZATION",
            notes: uploadNotes.trim(),
            files: prepared,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "err", text: data.error || "Upload failed." });
        return;
      }
      setUploadTitle("");
      setUploadAmount("");
      setUploadNotes("");
      await loadProperties(selectedProperty.id);
      setBanner({
        type: "ok",
        text: `Uploaded ${data.documents?.length || prepared.length} ${categoryLabel(
          category
        )} file(s).`,
      });
    } catch (err) {
      setBanner({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to upload file(s).",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDocument = async (doc: RentDocumentItem) => {
    if (!window.confirm(`Delete "${doc.title || doc.fileName}"?`)) return;
    setSaving(true);
    try {
      const qs = new URLSearchParams();
      if (activeOrganizationId) qs.set("organizationId", activeOrganizationId);
      const res = await fetch(`/api/invoices/rent/documents/${doc.id}?${qs.toString()}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = await res.json();
        setBanner({ type: "err", text: d.error || "Failed deleting document." });
        return;
      }
      setSelectedDocIds((prev) => prev.filter((id) => id !== doc.id));
      await loadProperties(selectedProperty?.id);
    } catch {
      setBanner({ type: "err", text: "Failed deleting document." });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async (docIds: string[], customTitle?: string) => {
    if (!docIds.length) return;
    setExportingPdf(true);
    setBanner(null);
    try {
      const qs = new URLSearchParams();
      if (activeOrganizationId) qs.set("organizationId", activeOrganizationId);
      const res = await fetch(`/api/invoices/rent/export-pdf?${qs.toString()}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentIds: docIds,
          fileName:
            customTitle ||
            `${selectedProperty?.title || "rent"}-${docIds.length}-docs`,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setBanner({
          type: "err",
          text: err.error || "Could not export PDF.",
        });
        return;
      }
      const blob = await res.blob();
      const fileName = ensurePdfFileName(
        customTitle ||
          `${selectedProperty?.title || "rent"}-${detailTab.toLowerCase()}-${docIds.length}-docs`,
        "rent-documents"
      );
      triggerBlobDownload(blob, fileName);
      setBanner({
        type: "ok",
        text: `Downloaded PDF (${docIds.length} document${
          docIds.length > 1 ? "s" : ""
        }).`,
      });
    } catch {
      setBanner({
        type: "err",
        text: "Failed downloading PDF.",
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const toggleDocSelection = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((x) => x !== docId) : [...prev, docId]
    );
  };

  // Documents shown for current tab inside selectedProperty
  const currentTabDocs = useMemo(() => {
    if (!selectedProperty) return [];
    const docs = selectedProperty.documents || [];
    if (detailTab === "PHOTOS") {
      return docs.filter((d) => d.category === "PHOTO");
    }
    if (detailTab === "LEGAL") {
      return docs.filter(
        (d) =>
          d.category === "AGREEMENT" ||
          d.category === "POLICE_VERIFICATION" ||
          d.category === "OTHER"
      );
    }
    if (detailTab === "MAINTENANCE") {
      return docs.filter(
        (d) =>
          d.category === "MAINTENANCE_SLIP" &&
          (monthFilter === "ALL" || d.billingMonth === monthFilter)
      );
    }
    if (detailTab === "ELECTRICITY") {
      return docs.filter(
        (d) =>
          d.category === "ELECTRICITY_BILL" &&
          (monthFilter === "ALL" || d.billingMonth === monthFilter)
      );
    }
    if (detailTab === "MUNICIPAL_TAX") {
      return docs.filter(
        (d) =>
          d.category === "MUNICIPAL_TAX_BILL" &&
          (monthFilter === "ALL" || d.billingMonth === monthFilter)
      );
    }
    return docs.filter(
      (d) =>
        (bundleCategoryFilter === "ALL" || d.category === bundleCategoryFilter) &&
        (monthFilter === "ALL" || d.billingMonth === monthFilter)
    );
  }, [selectedProperty, detailTab, monthFilter, bundleCategoryFilter]);

  const availableMonths = useMemo(() => {
    if (!selectedProperty) return [];
    const months = new Set<string>();
    for (const d of selectedProperty.documents || []) {
      if (d.billingMonth) months.add(d.billingMonth);
    }
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [selectedProperty]);

  const docCounts = useMemo(() => {
    const docs = selectedProperty?.documents || [];
    return {
      photos: docs.filter((d) => d.category === "PHOTO").length,
      legal: docs.filter((d) =>
        ["AGREEMENT", "POLICE_VERIFICATION", "OTHER"].includes(d.category)
      ).length,
      maintenance: docs.filter((d) => d.category === "MAINTENANCE_SLIP").length,
      electricity: docs.filter((d) => d.category === "ELECTRICITY_BILL").length,
      municipal: docs.filter((d) => d.category === "MUNICIPAL_TAX_BILL").length,
      total: docs.length,
    };
  }, [selectedProperty]);

  const selectedVisibleIds = currentTabDocs
    .map((d) => d.id)
    .filter((id) => selectedDocIds.includes(id));

  const allTabDocsSelected =
    currentTabDocs.length > 0 && selectedVisibleIds.length === currentTabDocs.length;

  const toggleSelectAllTabDocs = () => {
    if (allTabDocsSelected) {
      const tabSet = new Set(currentTabDocs.map((d) => d.id));
      setSelectedDocIds((prev) => prev.filter((id) => !tabSet.has(id)));
    } else {
      const merged = new Set([
        ...selectedDocIds,
        ...currentTabDocs.map((d) => d.id),
      ]);
      setSelectedDocIds(Array.from(merged));
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg font-semibold text-slate-900">
              Rent Properties & Rented Items
            </h2>
            <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 border border-indigo-200">
              Rent & TDS auto-sync to Payroll (Rent Only)
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Manage multiple leased properties & rented items with photos, rent agreements, police verification, monthly maintenance slips, electricity bills, municipal property tax bills, Paid-By tracking, and multi-select PDF exports.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href="/payroll?tab=rent"
            data-ro-keep="true"
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 whitespace-nowrap shrink-0"
          >
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            Payroll (Rent Only)
          </Link>
          <button
            type="button"
            onClick={() => void loadProperties(selectedPropertyId)}
            data-ro-keep="true"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-indigo-700 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              Add Rented Property / Item
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${
            banner.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-700"
              : "bg-rose-50 border-rose-200 text-rose-700"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            data-ro-keep="true"
            className="p-0.5 hover:opacity-75"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Total / Active Rented</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {summary?.activeCount ?? 0}{" "}
            <span className="text-sm font-normal text-slate-500">
              / {summary?.totalProperties ?? 0} total
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {summary?.documentCount ?? 0} uploaded documents & bills
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Active Monthly Rent</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {formatCurrency(summary?.totalMonthlyRent ?? 0)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Maintenance: {formatCurrency(summary?.totalMaintenanceAmount ?? 0)} / mo
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Monthly TDS on Rent</div>
          <div className="mt-1 text-2xl font-bold text-amber-700">
            {formatCurrency(summary?.totalMonthlyTds ?? 0)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Supports % or Fixed ₹ amount
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm">
          <div className="text-xs text-emerald-700">Net Rent to Payroll</div>
          <div className="mt-1 text-2xl font-bold text-emerald-800">
            {formatCurrency(summary?.totalNetPayable ?? 0)}
          </div>
          <div className="mt-1 text-xs text-emerald-700">
            Auto-synced to Payroll → Rent Only
          </div>
        </div>
      </div>

      {/* Master-Detail Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Properties & Items List */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="p-3 border-b border-slate-100 bg-slate-50/70">
            <MobileFilterBar
              activeFilterCount={typeFilter !== "ALL" ? 1 : 0}
              searchSlot={
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter properties, items, city..."
                    data-ro-keep="true"
                    className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800"
                  />
                </div>
              }
              primaryActionSlot={
                canWrite ? (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="sm:hidden inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-2 text-xs font-medium text-white shadow-xs hover:bg-indigo-700 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5 shrink-0" />
                    Add
                  </button>
                ) : undefined
              }
            >
              <div className="flex gap-1 w-full">
                {(["ALL", "PROPERTY", "ITEM"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    data-ro-keep="true"
                    className={`flex-1 rounded-md py-1 text-[11px] font-medium border ${
                      typeFilter === t
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {t === "ALL" ? "All" : t === "PROPERTY" ? "Properties" : "Items"}
                  </button>
                ))}
              </div>
            </MobileFilterBar>
          </div>

          <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Loading rented units...
              </div>
            ) : filteredProperties.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 space-y-2">
                <p>No rented properties or items yet.</p>
                {canWrite && (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5 shrink-0" /> Add First Rent Entry
                  </button>
                )}
              </div>
            ) : (
              filteredProperties.map((prop) => {
                const isSelected = prop.id === selectedPropertyId;
                return (
                  <div
                    key={prop.id}
                    onClick={() => setSelectedPropertyId(prop.id)}
                    data-ro-keep="true"
                    className={`p-3.5 cursor-pointer transition ${
                      isSelected
                        ? "bg-indigo-50/70 border-l-4 border-l-indigo-600"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {prop.itemType === "ITEM" ? (
                            <Package className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                          ) : (
                            <Building2 className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                          )}
                          <span className="font-semibold text-xs text-slate-900 truncate">
                            {prop.title}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {prop.addressLine || prop.city
                            ? [prop.addressLine, prop.city, prop.state]
                                .filter(Boolean)
                                .join(", ")
                            : prop.ownerName || "No address"}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          prop.isCurrentlyRenting
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                        }`}
                      >
                        {prop.isCurrentlyRenting ? "Present" : "Ended"}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-800">
                        {formatCurrency(prop.rentAmount)}/mo
                      </span>
                      <span className="text-amber-700">
                        TDS: {formatCurrency(prop.tdsAmount)} (
                        {prop.tdsMode === "PERCENTAGE"
                          ? `${prop.tdsValue}%`
                          : "Flat"}
                        )
                      </span>
                      <span className="text-slate-500">
                        {prop.documents.length} files
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Selected Property Detail Workspace */}
        <div className="lg:col-span-8 space-y-4">
          {!selectedProperty ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-sm">
              Select a rented property or item on the left, or click{" "}
              <span className="font-semibold text-indigo-600">
                Add Rented Property / Item
              </span>{" "}
              to get started.
            </div>
          ) : (
            <>
              {/* Property Overview Card */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 border border-indigo-200">
                        {selectedProperty.itemType === "ITEM"
                          ? "Rented Item"
                          : "Rented Property"}
                      </span>
                      <h3 className="text-base font-bold text-slate-900">
                        {selectedProperty.title}
                      </h3>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          selectedProperty.isCurrentlyRenting
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-700 border border-slate-200"
                        }`}
                      >
                        {selectedProperty.isCurrentlyRenting
                          ? "Currently Renting (Present)"
                          : `Rented Out: ${formatDate(
                              selectedProperty.rentOutDate
                            )}`}
                      </span>
                    </div>

                    <div className="mt-2 flex items-start gap-1.5 text-xs text-slate-600">
                      <MapPin className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
                      <span>
                        {[
                          selectedProperty.addressLine,
                          selectedProperty.city,
                          selectedProperty.state,
                          selectedProperty.pincode,
                          selectedProperty.country,
                        ]
                          .filter(Boolean)
                          .join(", ") || "Address not added"}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>
                        <strong className="text-slate-700">Rent In:</strong>{" "}
                        {formatDate(selectedProperty.rentInDate)}
                      </span>
                      <span>
                        <strong className="text-slate-700">Rent Out:</strong>{" "}
                        {selectedProperty.isCurrentlyRenting
                          ? "Currently Renting (Present)"
                          : formatDate(selectedProperty.rentOutDate)}
                      </span>
                      {selectedProperty.ownerName && (
                        <span>
                          <strong className="text-slate-700">Owner:</strong>{" "}
                          {selectedProperty.ownerName}
                          {selectedProperty.ownerPhone
                            ? ` (${selectedProperty.ownerPhone})`
                            : ""}
                          {selectedProperty.ownerPan
                            ? ` · PAN: ${selectedProperty.ownerPan}`
                            : ""}
                        </span>
                      )}
                    </div>
                  </div>

                  {canWrite && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(selectedProperty)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <Edit3 className="h-3.5 w-3.5 shrink-0" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteProperty(selectedProperty)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        Delete
                      </button>
                    </div>
                  )}
                </div>

                {/* Financials + Paid By Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100">
                  <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
                    <div className="text-[11px] text-slate-500">Monthly Rent</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      {formatCurrency(selectedProperty.rentAmount)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-amber-50/70 p-2.5 border border-amber-100">
                    <div className="text-[11px] text-amber-700">
                      Rent TDS (
                      {selectedProperty.tdsMode === "PERCENTAGE"
                        ? `${selectedProperty.tdsValue}%`
                        : "Fixed ₹"}
                      )
                    </div>
                    <div className="text-sm font-bold text-amber-800 mt-0.5">
                      {formatCurrency(selectedProperty.tdsAmount)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-emerald-50/70 p-2.5 border border-emerald-100">
                    <div className="text-[11px] text-emerald-700">
                      Net Payable (Payroll)
                    </div>
                    <div className="text-sm font-bold text-emerald-800 mt-0.5">
                      {formatCurrency(selectedProperty.netRentPayable)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
                    <div className="text-[11px] text-slate-500">
                      Maintenance / Deposit
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      {formatCurrency(selectedProperty.maintenanceAmount)}
                      <span className="text-[11px] font-normal text-slate-500">
                        {" "}
                        / {formatCurrency(selectedProperty.securityDeposit)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 text-slate-700 font-medium">
                    <Wrench className="h-3 w-3 text-slate-500" />
                    Maintenance Paid By:{" "}
                    <strong className="text-indigo-700">
                      {selectedProperty.maintenancePaidBy === "OWNER"
                        ? "Owner"
                        : "Organization"}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 text-slate-700 font-medium">
                    <Flame className="h-3 w-3 text-amber-500" />
                    Electricity Paid By:{" "}
                    <strong className="text-indigo-700">
                      {selectedProperty.electricityPaidBy === "OWNER"
                        ? "Owner"
                        : "Organization"}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 text-slate-700 font-medium">
                    <Landmark className="h-3 w-3 text-emerald-600" />
                    Municipal Property Tax Paid By:{" "}
                    <strong className="text-indigo-700">
                      {selectedProperty.municipalTaxPaidBy === "OWNER"
                        ? "Owner"
                        : "Organization"}
                    </strong>
                  </span>
                </div>
              </div>

              {/* Property Documents & Photos Tabs */}
              <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                <div className="flex flex-wrap gap-1 border-b border-slate-200 bg-slate-50 p-2">
                  {(
                    [
                      {
                        id: "PHOTOS",
                        label: `Photos (${docCounts.photos})`,
                        icon: Camera,
                      },
                      {
                        id: "LEGAL",
                        label: `Agreements & Verification (${docCounts.legal})`,
                        icon: ShieldCheck,
                      },
                      {
                        id: "MAINTENANCE",
                        label: `Maintenance Slips (${docCounts.maintenance})`,
                        icon: Wrench,
                      },
                      {
                        id: "ELECTRICITY",
                        label: `Electricity Bills (${docCounts.electricity})`,
                        icon: Flame,
                      },
                      {
                        id: "MUNICIPAL_TAX",
                        label: `Municipal Property Tax (${docCounts.municipal})`,
                        icon: Landmark,
                      },
                      {
                        id: "BUNDLE",
                        label: `All Documents Bundle (${docCounts.total})`,
                        icon: FileCheck2,
                      },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = detailTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setDetailTab(tab.id)}
                        data-ro-keep="true"
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition ${
                          active
                            ? "bg-indigo-600 text-white shadow-sm"
                            : "text-slate-600 hover:bg-white hover:text-slate-900"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div className="p-4 space-y-4">
                  {/* Upload Section (per tab, hidden for Read-Only) */}
                  {canWrite && detailTab !== "BUNDLE" && (
                    <div className="rounded-xl border border-dashed border-indigo-200 bg-indigo-50/40 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-indigo-900">
                          {detailTab === "PHOTOS"
                            ? "Upload Multiple Property / Item Photos (PNG, JPG, WebP)"
                            : detailTab === "LEGAL"
                            ? "Upload Rent Agreement, Police Verification & Other Documents (Image or PDF)"
                            : detailTab === "MAINTENANCE"
                            ? "Upload Monthly Maintenance Slips (Multiple per month allowed · Image or PDF)"
                            : detailTab === "ELECTRICITY"
                            ? "Upload Electricity Bills (Multiple allowed · Image or PDF)"
                            : "Upload Municipal Corporation Property Tax Bills (Multiple allowed · Image or PDF)"}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        {detailTab === "LEGAL" && (
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Document Type
                            </label>
                            <select
                              value={legalCategory}
                              onChange={(e) =>
                                setLegalCategory(e.target.value as RentDocCategory)
                              }
                              className="w-full min-w-0 max-w-full truncate whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                            >
                              <option value="AGREEMENT">Rent Agreement</option>
                              <option value="POLICE_VERIFICATION">
                                Police Verification
                              </option>
                              <option value="OTHER">
                                Other Necessary Document
                              </option>
                            </select>
                          </div>
                        )}

                        {(detailTab === "MAINTENANCE" ||
                          detailTab === "ELECTRICITY" ||
                          detailTab === "MUNICIPAL_TAX") && (
                          <>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Billing Month
                              </label>
                              <input
                                type="month"
                                value={uploadMonth}
                                onChange={(e) => setUploadMonth(e.target.value)}
                                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Bill / Slip Amount (₹)
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={uploadAmount}
                                onChange={(e) => setUploadAmount(e.target.value)}
                                placeholder="0.00"
                                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Paid By
                              </label>
                              <select
                                value={uploadPaidBy}
                                onChange={(e) =>
                                  setUploadPaidBy(e.target.value as PaidByParty)
                                }
                                className="w-full min-w-0 max-w-full truncate whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                              >
                                <option value="ORGANIZATION">Organization</option>
                                <option value="OWNER">Owner</option>
                              </select>
                            </div>
                          </>
                        )}

                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Title / Reference (optional)
                          </label>
                          <input
                            type="text"
                            value={uploadTitle}
                            onChange={(e) => setUploadTitle(e.target.value)}
                            placeholder="e.g. Receipt #102"
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>

                        <div className="sm:col-span-2 lg:col-span-1 flex items-end">
                          <label className="w-full cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap">
                            <Upload className="h-3.5 w-3.5 shrink-0" />
                            {saving ? "Uploading..." : "Choose File(s)"}
                            <input
                              type="file"
                              multiple
                              accept={
                                detailTab === "PHOTOS"
                                  ? "image/png,image/jpeg,image/webp,image/gif"
                                  : "image/png,image/jpeg,image/webp,application/pdf,.pdf"
                              }
                              disabled={saving}
                              onChange={(e) => {
                                const targetCategory: RentDocCategory =
                                  detailTab === "PHOTOS"
                                    ? "PHOTO"
                                    : detailTab === "LEGAL"
                                    ? legalCategory
                                    : detailTab === "MAINTENANCE"
                                    ? "MAINTENANCE_SLIP"
                                    : detailTab === "ELECTRICITY"
                                    ? "ELECTRICITY_BILL"
                                    : "MUNICIPAL_TAX_BILL";
                                void handleUploadFiles(
                                  e.target.files,
                                  targetCategory
                                );
                                e.target.value = "";
                              }}
                              className="hidden"
                            />
                          </label>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Toolbar: Filter + Multi-Select PDF Export */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <div className="flex flex-wrap items-center gap-2">
                      {currentTabDocs.length > 0 && (
                        <button
                          type="button"
                          onClick={toggleSelectAllTabDocs}
                          data-ro-keep="true"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                        >
                          <CheckSquare className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                          {allTabDocsSelected ? "Deselect All" : "Select All"} (
                          {selectedVisibleIds.length}/{currentTabDocs.length})
                        </button>
                      )}

                      {(detailTab === "MAINTENANCE" ||
                        detailTab === "ELECTRICITY" ||
                        detailTab === "MUNICIPAL_TAX" ||
                        detailTab === "BUNDLE") && (
                        <select
                          value={monthFilter}
                          onChange={(e) => setMonthFilter(e.target.value)}
                          data-ro-keep="true"
                          className="min-w-0 max-w-full truncate whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700"
                        >
                          <option value="ALL">All Months</option>
                          {availableMonths.map((m) => (
                            <option key={m} value={m}>
                              Month: {m}
                            </option>
                          ))}
                        </select>
                      )}

                      {detailTab === "BUNDLE" && (
                        <select
                          value={bundleCategoryFilter}
                          onChange={(e) => setBundleCategoryFilter(e.target.value)}
                          data-ro-keep="true"
                          className="min-w-0 max-w-full truncate whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700"
                        >
                          <option value="ALL">All Categories</option>
                          <option value="AGREEMENT">Rent Agreement</option>
                          <option value="POLICE_VERIFICATION">
                            Police Verification
                          </option>
                          <option value="MAINTENANCE_SLIP">
                            Maintenance Slips
                          </option>
                          <option value="ELECTRICITY_BILL">
                            Electricity Bills
                          </option>
                          <option value="MUNICIPAL_TAX_BILL">
                            Municipal Property Tax
                          </option>
                          <option value="PHOTO">Property Photos</option>
                          <option value="OTHER">Other Documents</option>
                        </select>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={exportingPdf || selectedVisibleIds.length === 0}
                      onClick={() =>
                        void handleDownloadPdf(
                          selectedVisibleIds,
                          `${selectedProperty.title}-${detailTab.toLowerCase()}-selected`
                        )
                      }
                      data-ro-keep="true"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-emerald-700 whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" />
                      {exportingPdf
                        ? "Merging PDF..."
                        : `Download Selected as PDF (${selectedVisibleIds.length})`}
                    </button>
                  </div>

                  {/* Content Grid or List */}
                  {currentTabDocs.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500">
                      No files uploaded in this section yet.
                    </div>
                  ) : detailTab === "PHOTOS" ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                      {currentTabDocs.map((photo) => {
                        const checked = selectedDocIds.includes(photo.id);
                        return (
                          <div
                            key={photo.id}
                            className={`rounded-xl border overflow-hidden bg-white transition ${
                              checked
                                ? "border-indigo-500 ring-2 ring-indigo-200"
                                : "border-slate-200"
                            }`}
                          >
                            <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                              <img
                                src={photo.previewUrl}
                                alt={photo.title}
                                className="h-full w-full object-cover cursor-pointer"
                                onClick={() => setPreviewDoc(photo)}
                              />
                              <label
                                data-ro-keep="true"
                                className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-white/90 px-2 py-1 text-[11px] font-medium shadow-sm cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleDocSelection(photo.id)}
                                  data-ro-keep="true"
                                  className="rounded border-slate-300"
                                />
                                Select
                              </label>
                            </div>
                            <div className="p-2.5 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-slate-800 truncate">
                                  {photo.title || photo.fileName}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {formatFileSize(photo.fileSize)}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setPreviewDoc(photo)}
                                  data-ro-keep="true"
                                  title="Preview"
                                  className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDownloadPdf([photo.id], photo.title)
                                  }
                                  data-ro-keep="true"
                                  title="Download as PDF"
                                  className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-1 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100"
                                >
                                  PDF
                                </button>
                                {canWrite && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteDocument(photo)}
                                    title="Delete"
                                    className="rounded border border-rose-200 p-1 text-rose-600 hover:bg-rose-50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                      {currentTabDocs.map((doc) => {
                        const checked = selectedDocIds.includes(doc.id);
                        return (
                          <div
                            key={doc.id}
                            className={`p-3 flex flex-wrap items-center justify-between gap-3 ${
                              checked ? "bg-indigo-50/50" : "bg-white hover:bg-slate-50"
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleDocSelection(doc.id)}
                                data-ro-keep="true"
                                className="rounded border-slate-300"
                              />
                              <div className="h-9 w-9 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0 overflow-hidden">
                                {doc.isImage ? (
                                  <img
                                    src={doc.previewUrl}
                                    alt={doc.title}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <FileText className="h-4 w-4 text-rose-600" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-semibold text-slate-900 truncate">
                                    {doc.title || doc.fileName}
                                  </span>
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                    {categoryLabel(doc.category)}
                                  </span>
                                  {doc.billingMonth && (
                                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 border border-indigo-200">
                                      Month: {doc.billingMonth}
                                    </span>
                                  )}
                                  {[
                                    "MAINTENANCE_SLIP",
                                    "ELECTRICITY_BILL",
                                    "MUNICIPAL_TAX_BILL",
                                  ].includes(doc.category) && (
                                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 border border-amber-200">
                                      Paid by{" "}
                                      {doc.paidBy === "OWNER"
                                        ? "Owner"
                                        : "Organization"}
                                      {doc.billAmount > 0
                                        ? ` · ${formatCurrency(doc.billAmount)}`
                                        : ""}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {doc.fileName} · {formatFileSize(doc.fileSize)} · Uploaded by{" "}
                                  {doc.uploadedByName || "User"}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setPreviewDoc(doc)}
                                data-ro-keep="true"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                              >
                                <Eye className="h-3 w-3 shrink-0" />
                                View
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleDownloadPdf(
                                    [doc.id],
                                    doc.title || doc.fileName
                                  )
                                }
                                data-ro-keep="true"
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 whitespace-nowrap shrink-0"
                              >
                                <Download className="h-3 w-3 shrink-0" />
                                Download PDF
                              </button>
                              {canWrite && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteDocument(doc)}
                                  className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Add / Edit Rented Property / Item Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden my-6">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">
                {editingId
                  ? "Edit Rented Property / Item"
                  : "Add New Rented Property / Item"}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProperty} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              {/* Type & Name */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Rented Type *
                  </label>
                  <select
                    value={form.itemType}
                    onChange={(e) =>
                      setForm({ ...form, itemType: e.target.value as RentItemType })
                    }
                    className="w-full min-w-0 max-w-full truncate whitespace-nowrap rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="PROPERTY">Property / Office / Warehouse</option>
                    <option value="ITEM">Rented Item / Equipment</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Property or Item Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Mumbai HQ 4th Floor / Photocopier Lease"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {/* Owner Details */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Owner / Landlord Name
                  </label>
                  <input
                    type="text"
                    value={form.ownerName}
                    onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                    placeholder="Landlord or Vendor Name"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Owner Phone
                  </label>
                  <input
                    type="text"
                    value={form.ownerPhone}
                    onChange={(e) => setForm({ ...form, ownerPhone: e.target.value })}
                    placeholder="+91 98..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Owner PAN (for TDS)
                  </label>
                  <input
                    type="text"
                    value={form.ownerPan}
                    onChange={(e) =>
                      setForm({ ...form, ownerPan: e.target.value.toUpperCase() })
                    }
                    placeholder="ABCDE1234F"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs uppercase"
                  />
                </div>
              </div>

              {/* Full Proper Address */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="text-xs font-semibold text-slate-800">
                  Proper Property / Installation Address
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Street / Building / Unit Address
                  </label>
                  <input
                    type="text"
                    value={form.addressLine}
                    onChange={(e) =>
                      setForm({ ...form, addressLine: e.target.value })
                    }
                    placeholder="Flat / Floor, Building Name, Street, Area"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      City
                    </label>
                    <input
                      type="text"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      State
                    </label>
                    <input
                      type="text"
                      value={form.state}
                      onChange={(e) => setForm({ ...form, state: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Pincode
                    </label>
                    <input
                      type="text"
                      value={form.pincode}
                      onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Country
                    </label>
                    <input
                      type="text"
                      value={form.country}
                      onChange={(e) => setForm({ ...form, country: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Rent In / Rent Out / Currently Renting */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Rent In Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.rentInDate}
                    onChange={(e) =>
                      setForm({ ...form, rentInDate: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex items-center gap-2 pb-2">
                  <input
                    id="rent-current-chk"
                    type="checkbox"
                    checked={form.isCurrentlyRenting}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        isCurrentlyRenting: e.target.checked,
                        rentOutDate: e.target.checked ? "" : form.rentOutDate || todayISO(),
                      })
                    }
                    className="rounded border-slate-300"
                  />
                  <label
                    htmlFor="rent-current-chk"
                    className="text-xs font-medium text-slate-800 cursor-pointer"
                  >
                    Currently Renting in Present
                  </label>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Rent Out Date {form.isCurrentlyRenting ? "(Present)" : "*"}
                  </label>
                  <input
                    type="date"
                    disabled={form.isCurrentlyRenting}
                    required={!form.isCurrentlyRenting}
                    value={form.isCurrentlyRenting ? "" : form.rentOutDate}
                    onChange={(e) =>
                      setForm({ ...form, rentOutDate: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>
              </div>

              {/* Rent, TDS (% or ₹), Maintenance, Deposit */}
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-900">
                    <IndianRupee className="h-3.5 w-3.5" />
                    Monthly Rent & Rent TDS (Auto-Syncs to Payroll → Rent Only)
                  </div>
                  <div className="text-xs font-medium text-emerald-700">
                    TDS: {formatCurrency(liveFormTdsAmount)} · Net Rent Payable:{" "}
                    <strong>{formatCurrency(liveFormNetPayable)}</strong>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Monthly Rent (₹) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={form.rentAmount}
                      onChange={(e) =>
                        setForm({ ...form, rentAmount: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      TDS Mode
                    </label>
                    <select
                      value={form.tdsMode}
                      onChange={(e) =>
                        setForm({ ...form, tdsMode: e.target.value as RentTdsMode })
                      }
                      className="w-full min-w-0 max-w-full truncate whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="PERCENTAGE">Percentage (%)</option>
                      <option value="AMOUNT">Fixed Amount (₹)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      {form.tdsMode === "PERCENTAGE"
                        ? "TDS Percentage (%)"
                        : "TDS Amount (₹)"}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      max={form.tdsMode === "PERCENTAGE" ? "100" : undefined}
                      value={form.tdsValue}
                      onChange={(e) =>
                        setForm({ ...form, tdsValue: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Maintenance (₹/mo)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.maintenanceAmount}
                      onChange={(e) =>
                        setForm({ ...form, maintenanceAmount: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Security Deposit (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.securityDeposit}
                      onChange={(e) =>
                        setForm({ ...form, securityDeposit: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Paid By Selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Maintenance Paid By
                  </label>
                  <select
                    value={form.maintenancePaidBy}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        maintenancePaidBy: e.target.value as PaidByParty,
                      })
                    }
                    className="w-full min-w-0 max-w-full truncate whitespace-nowrap rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="ORGANIZATION">Organization</option>
                    <option value="OWNER">Owner</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Electricity Bill Paid By
                  </label>
                  <select
                    value={form.electricityPaidBy}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        electricityPaidBy: e.target.value as PaidByParty,
                      })
                    }
                    className="w-full min-w-0 max-w-full truncate whitespace-nowrap rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="ORGANIZATION">Organization</option>
                    <option value="OWNER">Owner</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Municipal Property Tax Paid By
                  </label>
                  <select
                    value={form.municipalTaxPaidBy}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        municipalTaxPaidBy: e.target.value as PaidByParty,
                      })
                    }
                    className="w-full min-w-0 max-w-full truncate whitespace-nowrap rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="OWNER">Owner</option>
                    <option value="ORGANIZATION">Organization</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Lock-in period, escalation clause, meter number..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap disabled:opacity-50"
                >
                  {saving
                    ? "Saving..."
                    : editingId
                    ? "Save Changes & Sync Payroll"
                    : "Create & Sync to Payroll"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Document / Photo Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4">
          <div className="w-full max-w-4xl rounded-2xl bg-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900 truncate">
                  {previewDoc.title || previewDoc.fileName}
                </h4>
                <p className="text-[11px] text-slate-500">
                  {categoryLabel(previewDoc.category)}
                  {previewDoc.billingMonth
                    ? ` · Month: ${previewDoc.billingMonth}`
                    : ""}{" "}
                  · {previewDoc.fileName}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleDownloadPdf(
                      [previewDoc.id],
                      previewDoc.title || previewDoc.fileName
                    )
                  }
                  data-ro-keep="true"
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  Download as PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  data-ro-keep="true"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 p-4 overflow-auto flex items-center justify-center">
              {previewDoc.isImage ? (
                <img
                  src={previewDoc.previewUrl}
                  alt={previewDoc.title}
                  className="max-h-[75vh] max-w-full rounded-lg shadow object-contain"
                />
              ) : (
                <iframe
                  src={previewDoc.previewUrl}
                  title={previewDoc.title}
                  className="w-full h-[74vh] rounded-lg bg-white border border-slate-200"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
