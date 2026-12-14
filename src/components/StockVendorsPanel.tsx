"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Mail,
  MapPin,
  Phone,
  Plus,
  Receipt,
  Search,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";
import { useWorkspaceSession } from "@/components/AppShell";
import { canWriteOnRoute } from "@/lib/rbac";
import InfoTooltip from "@/components/InfoTooltip";
import { downloadCsvFile, parseCsvText } from "@/lib/csv-utils";
import { downloadVaultDocumentAsPdf } from "@/lib/pdf-export";

export interface VendorBillItem {
  id: string;
  vendorId: string;
  billNumber: string;
  billDate: string;
  dueDate?: string | null;
  amount: number;
  taxAmount: number;
  status: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  fileDataUrl: string;
  notes?: string | null;
  uploadedBy?: string | null;
  createdAt: string;
}

export interface StockVendorItem {
  id: string;
  companyName: string;
  vendorName: string;
  phone?: string | null;
  email?: string | null;
  gstin?: string | null;
  address?: string | null;
  category?: string | null;
  visitingCardUrl?: string | null;
  notes?: string | null;
  isActive: boolean;
  bills: VendorBillItem[];
}

const VENDOR_CSV_HEADERS = [
  "Company Name",
  "Vendor Name",
  "Phone",
  "Email",
  "GSTIN",
  "Supply Category",
  "Address",
  "Notes",
];

const VENDOR_SAMPLE_ROWS = [
  [
    "Apex Office Supplies Pvt. Ltd.",
    "Rajesh Patel",
    "+91 9825099887",
    "orders@apexsupplies.in",
    "24AABCA1234F1Z5",
    "Stationery & Printing",
    "14 Relief Road, Navrangpura, Ahmedabad 380009",
    "Primary paper, toner, and office stationery supplier",
  ],
  [
    "FreshBean Pantry Services",
    "Karan Mehta",
    "+91 9913044556",
    "billing@freshbean.co.in",
    "24AAACF5678L1Z2",
    "Pantry & Refreshments",
    "Plot 8, SG Highway Commercial Hub, Ahmedabad",
    "Weekly coffee, tea, and snacks vendor",
  ],
];

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

async function compressImageDataUrl(file: File, maxDim = 1200): Promise<string> {
  const raw = await fileToDataUrl(file);
  if (!file.type.startsWith("image/")) return raw;
  return new Promise((resolve) => {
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
      resolve(canvas.toDataURL("image/jpeg", 0.86));
    };
    img.onerror = () => resolve(raw);
    img.src = raw;
  });
}

export default function StockVendorsPanel() {
  const { isFullAccess, currentRouteAccess } = useWorkspaceSession();
  const canWrite = isFullAccess || canWriteOnRoute(currentRouteAccess);

  const [vendors, setVendors] = useState<StockVendorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("ALL");
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Add / Edit Vendor Modal
  const [showVendorModal, setShowVendorModal] = useState(false);
  const [editingVendor, setEditingVendor] = useState<StockVendorItem | null>(
    null
  );
  const [savingVendor, setSavingVendor] = useState(false);
  const [vendorForm, setVendorForm] = useState({
    companyName: "",
    vendorName: "",
    phone: "",
    email: "",
    gstin: "",
    category: "Stationery & Printing",
    address: "",
    visitingCardUrl: "",
    notes: "",
  });

  // Bills Vault Modal
  const [billsVendor, setBillsVendor] = useState<StockVendorItem | null>(null);
  const [uploadingBills, setUploadingBills] = useState(false);
  const [billForm, setBillForm] = useState({
    billNumber: "",
    billDate: new Date().toISOString().slice(0, 10),
    dueDate: "",
    amount: "",
    taxAmount: "0",
    status: "PAID",
    notes: "",
  });
  const [pendingBillFiles, setPendingBillFiles] = useState<
    Array<{
      fileName: string;
      mimeType: string;
      fileSize: number;
      fileDataUrl: string;
    }>
  >([]);

  // Preview Visiting Card or Bill Modal
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    subtitle?: string;
    mimeType: string;
    dataUrl: string;
    fileName?: string;
  } | null>(null);

  const csvInputRef = useRef<HTMLInputElement>(null);

  const loadVendors = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/stock/vendors");
      if (res.ok) {
        const d = await res.json();
        const list: StockVendorItem[] = d.vendors || [];
        setVendors(list);
        setBillsVendor((prev) =>
          prev ? list.find((v) => v.id === prev.id) || null : null
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadVendors();
  }, [loadVendors]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const v of vendors) {
      if (v.category) set.add(v.category);
    }
    return Array.from(set).sort();
  }, [vendors]);

  const filteredVendors = useMemo(() => {
    return vendors.filter((v) => {
      if (catFilter !== "ALL" && (v.category || "") !== catFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = [
          v.companyName,
          v.vendorName,
          v.phone || "",
          v.email || "",
          v.gstin || "",
          v.address || "",
          v.category || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [vendors, catFilter, search]);

  const summary = useMemo(() => {
    let billCount = 0;
    let totalBillValue = 0;
    let unpaidValue = 0;
    for (const v of vendors) {
      for (const b of v.bills || []) {
        billCount++;
        totalBillValue += b.amount || 0;
        if (b.status !== "PAID") unpaidValue += b.amount || 0;
      }
    }
    return {
      vendorCount: vendors.length,
      billCount,
      totalBillValue,
      unpaidValue,
    };
  }, [vendors]);

  function openNewVendor() {
    setEditingVendor(null);
    setVendorForm({
      companyName: "",
      vendorName: "",
      phone: "",
      email: "",
      gstin: "",
      category: "Stationery & Printing",
      address: "",
      visitingCardUrl: "",
      notes: "",
    });
    setShowVendorModal(true);
  }

  function openEditVendor(v: StockVendorItem) {
    setEditingVendor(v);
    setVendorForm({
      companyName: v.companyName,
      vendorName: v.vendorName,
      phone: v.phone || "",
      email: v.email || "",
      gstin: v.gstin || "",
      category: v.category || "",
      address: v.address || "",
      visitingCardUrl: v.visitingCardUrl || "",
      notes: v.notes || "",
    });
    setShowVendorModal(true);
  }

  async function handleVisitingCardUpload(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const dataUrl = await compressImageDataUrl(file, 1000);
    setVendorForm((prev) => ({ ...prev, visitingCardUrl: dataUrl }));
  }

  async function handleSaveVendor(e: React.FormEvent) {
    e.preventDefault();
    setSavingVendor(true);
    setErrorMsg("");
    try {
      const url = editingVendor
        ? `/api/stock/vendors/${editingVendor.id}`
        : "/api/stock/vendors";
      const method = editingVendor ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(vendorForm),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to save vendor.");
        return;
      }
      setShowVendorModal(false);
      setNotice(
        editingVendor
          ? `Updated vendor "${vendorForm.companyName}".`
          : `Added vendor "${vendorForm.companyName}".`
      );
      await loadVendors();
    } finally {
      setSavingVendor(false);
    }
  }

  async function handleDeleteVendor(v: StockVendorItem) {
    if (
      !confirm(
        `Delete vendor "${v.companyName}" and all ${
          v.bills?.length || 0
        } saved bills?`
      )
    )
      return;
    const res = await fetch(`/api/stock/vendors/${v.id}`, { method: "DELETE" });
    if (res.ok) {
      setNotice(`Removed vendor "${v.companyName}".`);
      await loadVendors();
    }
  }

  async function handleSelectBillFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    const prepared: Array<{
      fileName: string;
      mimeType: string;
      fileSize: number;
      fileDataUrl: string;
    }> = [];
    for (const f of files) {
      if (f.size > 12 * 1024 * 1024) {
        setErrorMsg(`File "${f.name}" exceeds 12MB limit.`);
        continue;
      }
      const dataUrl = f.type.startsWith("image/")
        ? await compressImageDataUrl(f, 1600)
        : await fileToDataUrl(f);
      prepared.push({
        fileName: f.name,
        mimeType:
          f.type ||
          (f.name.toLowerCase().endsWith(".pdf")
            ? "application/pdf"
            : "image/jpeg"),
        fileSize: f.size,
        fileDataUrl: dataUrl,
      });
    }
    setPendingBillFiles((prev) => [...prev, ...prepared]);
  }

  async function handleUploadBills(e: React.FormEvent) {
    e.preventDefault();
    if (!billsVendor || pendingBillFiles.length === 0) return;
    setUploadingBills(true);
    setErrorMsg("");
    try {
      const payload = {
        bills: pendingBillFiles.map((f, idx) => ({
          billNumber:
            pendingBillFiles.length === 1 && billForm.billNumber.trim()
              ? billForm.billNumber.trim()
              : billForm.billNumber.trim()
              ? `${billForm.billNumber.trim()}-${idx + 1}`
              : `BILL-${Date.now().toString().slice(-4)}-${idx + 1}`,
          billDate:
            billForm.billDate || new Date().toISOString().slice(0, 10),
          dueDate: billForm.dueDate || null,
          amount: Math.max(0, Number(billForm.amount || 0)),
          taxAmount: Math.max(0, Number(billForm.taxAmount || 0)),
          status: billForm.status,
          notes: billForm.notes || null,
          fileName: f.fileName,
          mimeType: f.mimeType,
          fileSize: f.fileSize,
          fileDataUrl: f.fileDataUrl,
        })),
      };

      const res = await fetch(`/api/stock/vendors/${billsVendor.id}/bills`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to upload bills.");
        return;
      }
      setPendingBillFiles([]);
      setBillForm((prev) => ({
        ...prev,
        billNumber: "",
        amount: "",
        taxAmount: "0",
        notes: "",
      }));
      setNotice(
        `Saved ${data.bills?.length || 1} bill(s) under "${
          billsVendor.companyName
        }".`
      );
      await loadVendors();
    } finally {
      setUploadingBills(false);
    }
  }

  async function handleDeleteBill(vendorId: string, billId: string) {
    if (!confirm("Delete this saved vendor bill?")) return;
    const res = await fetch(
      `/api/stock/vendors/${vendorId}/bills?billId=${encodeURIComponent(
        billId
      )}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      await loadVendors();
    }
  }

  function handleExportVendorsCsv() {
    const rows = filteredVendors.map((v) => [
      v.companyName,
      v.vendorName,
      v.phone || "",
      v.email || "",
      v.gstin || "",
      v.category || "",
      v.address || "",
      v.notes || "",
    ]);
    downloadCsvFile(
      `stock-vendors-${new Date().toISOString().slice(0, 10)}.csv`,
      VENDOR_CSV_HEADERS,
      rows
    );
  }

  function handleDownloadVendorSampleCsv() {
    downloadCsvFile(
      "sample-stock-vendors-import.csv",
      VENDOR_CSV_HEADERS,
      VENDOR_SAMPLE_ROWS
    );
  }

  async function handleImportVendorsCsv(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    const { rows } = parseCsvText(text);
    if (rows.length === 0) {
      setErrorMsg("No rows found in CSV file.");
      return;
    }
    const res = await fetch("/api/stock/vendors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: rows }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error || "Failed to import vendors.");
      return;
    }
    setNotice(`Imported ${data.createdCount || 0} vendors from CSV.`);
    await loadVendors();
  }

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Stock Vendors &amp; Bill Vault
            </h2>
            <InfoTooltip content="Store supplier company details, contact person, address, visiting card photo, and attach multiple PDF or image bills per vendor (always downloadable as PDF)." />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Centralized vendor directory with visiting cards &amp; multi-bill PDF archive
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-ro-keep="true"
            onClick={handleDownloadVendorSampleCsv}
            className="h-8 px-3 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
            <span>Download Sample CSV</span>
          </button>

          {canWrite && (
            <>
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleImportVendorsCsv}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => csvInputRef.current?.click()}
                className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>Import Vendors CSV</span>
              </button>
            </>
          )}

          <button
            type="button"
            data-ro-keep="true"
            onClick={handleExportVendorsCsv}
            className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>Export CSV</span>
          </button>

          {canWrite && (
            <button
              type="button"
              onClick={openNewVendor}
              className="h-8 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Add Vendor</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Total Vendors
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {summary.vendorCount}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Saved Vendor Bills
          </div>
          <div className="text-2xl font-bold text-indigo-700 mt-1">
            {summary.billCount}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Total Billed Value
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            ₹{summary.totalBillValue.toLocaleString("en-IN")}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Pending / Unpaid Bills
          </div>
          <div className="text-2xl font-bold text-amber-600 mt-1">
            ₹{summary.unpaidValue.toLocaleString("en-IN")}
          </div>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="text-emerald-700 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center justify-between">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg("")}
            className="text-rose-700 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search & Category Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendor company, contact person, GSTIN, address..."
            className="w-full h-8 pl-9 pr-3.5 rounded-xl border border-slate-200 bg-white text-xs"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="h-8 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
        >
          <option value="ALL">All Supply Categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Vendors Grid */}
      {loading ? (
        <div className="p-12 text-center text-sm text-slate-500 bg-white rounded-2xl border border-slate-200">
          Loading vendors &amp; attached bills...
        </div>
      ) : filteredVendors.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 space-y-2">
          <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">
            No stock vendors added yet
          </p>
          <p className="text-xs text-slate-500">
            Add vendors with visiting cards and save multiple purchase bills per vendor.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredVendors.map((v) => {
            const totalBillsAmt = (v.bills || []).reduce(
              (s, b) => s + (b.amount || 0),
              0
            );
            return (
              <div
                key={v.id}
                className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      {v.category && (
                        <span className="inline-block px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold mb-1">
                          {v.category}
                        </span>
                      )}
                      <h3 className="text-base font-bold text-slate-900">
                        {v.companyName}
                      </h3>
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mt-0.5">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        <span>{v.vendorName}</span>
                      </div>
                    </div>

                    {v.visitingCardUrl && (
                      <button
                        type="button"
                        data-ro-keep="true"
                        onClick={() =>
                          setPreviewDoc({
                            title: `${v.companyName} — Visiting Card`,
                            subtitle: v.vendorName,
                            mimeType: "image/jpeg",
                            dataUrl: v.visitingCardUrl!,
                          })
                        }
                        title="View Visiting Card"
                        className="w-16 h-11 rounded-lg border border-slate-200 overflow-hidden bg-slate-50 shrink-0 hover:ring-2 hover:ring-indigo-400 cursor-pointer"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={v.visitingCardUrl}
                          alt="Visiting Card"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5 text-xs text-slate-600">
                    {v.phone && (
                      <div className="flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{v.phone}</span>
                      </div>
                    )}
                    {v.email && (
                      <div className="flex items-center gap-2">
                        <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{v.email}</span>
                      </div>
                    )}
                    {v.gstin && (
                      <div className="text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 inline-block text-slate-700">
                        GSTIN: {v.gstin}
                      </div>
                    )}
                    {v.address && (
                      <div className="flex items-start gap-2 text-slate-500">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span className="line-clamp-2">{v.address}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() => setBillsVendor(v)}
                    className="px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    <span>
                      Bills ({v.bills?.length || 0}) • ₹
                      {totalBillsAmt.toLocaleString("en-IN")}
                    </span>
                  </button>

                  {canWrite && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditVendor(v)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-indigo-600 cursor-pointer"
                        title="Edit Vendor"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteVendor(v)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        title="Delete Vendor"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Vendor Modal */}
      {showVendorModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h3 className="text-base font-bold text-slate-900">
                {editingVendor ? "Edit Stock Vendor" : "Add Stock Vendor"}
              </h3>
              <button
                type="button"
                onClick={() => setShowVendorModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveVendor} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Vendor Company Name *
                  </label>
                  <input
                    required
                    type="text"
                    value={vendorForm.companyName}
                    onChange={(e) =>
                      setVendorForm({
                        ...vendorForm,
                        companyName: e.target.value,
                      })
                    }
                    placeholder="e.g. Apex Office Supplies Pvt. Ltd."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Vendor Contact Name *
                  </label>
                  <input
                    required
                    type="text"
                    value={vendorForm.vendorName}
                    onChange={(e) =>
                      setVendorForm({
                        ...vendorForm,
                        vendorName: e.target.value,
                      })
                    }
                    placeholder="e.g. Rajesh Patel"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={vendorForm.phone}
                    onChange={(e) =>
                      setVendorForm({ ...vendorForm, phone: e.target.value })
                    }
                    placeholder="+91 98250 11223"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={vendorForm.email}
                    onChange={(e) =>
                      setVendorForm({ ...vendorForm, email: e.target.value })
                    }
                    placeholder="billing@vendor.com"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    GSTIN
                  </label>
                  <input
                    type="text"
                    value={vendorForm.gstin}
                    onChange={(e) =>
                      setVendorForm({
                        ...vendorForm,
                        gstin: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="24AABCA1234F1Z5"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Supply Category
                  </label>
                  <input
                    type="text"
                    value={vendorForm.category}
                    onChange={(e) =>
                      setVendorForm({ ...vendorForm, category: e.target.value })
                    }
                    placeholder="Stationery / Pantry / Printing / Hardware"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Vendor Address
                </label>
                <textarea
                  rows={2}
                  value={vendorForm.address}
                  onChange={(e) =>
                    setVendorForm({ ...vendorForm, address: e.target.value })
                  }
                  placeholder="Full office / shop / warehouse address"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div>
                <div className="flex items-center gap-1.5 mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Photo of Visiting Card
                  </label>
                  <InfoTooltip content="Upload a clear photo of the vendor's visiting card for quick reference when reordering stock." />
                </div>
                <div className="flex items-center gap-3">
                  <label className="px-3.5 py-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer">
                    <ImageIcon className="w-4 h-4 text-indigo-600" />
                    <span>
                      {vendorForm.visitingCardUrl
                        ? "Replace Card Photo"
                        : "Upload Visiting Card Photo"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleVisitingCardUpload}
                      className="hidden"
                    />
                  </label>
                  {vendorForm.visitingCardUrl && (
                    <div className="flex items-center gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={vendorForm.visitingCardUrl}
                        alt="Visiting card preview"
                        className="h-12 w-20 object-cover rounded-lg border border-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setVendorForm({ ...vendorForm, visitingCardUrl: "" })
                        }
                        className="text-xs text-rose-600 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={vendorForm.notes}
                  onChange={(e) =>
                    setVendorForm({ ...vendorForm, notes: e.target.value })
                  }
                  placeholder="Payment terms, delivery lead time, etc."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowVendorModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingVendor}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingVendor
                    ? "Saving..."
                    : editingVendor
                    ? "Update Vendor"
                    : "Save Vendor"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Vendor Multi-Bill Vault Modal */}
      {billsVendor && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {billsVendor.companyName} — Bills Archive (
                  {billsVendor.bills?.length || 0})
                </h3>
                <p className="text-xs text-slate-500">
                  Save multiple PDF or image bills per vendor; all bills download strictly as PDF
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBillsVendor(null);
                  setPendingBillFiles([]);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {canWrite && (
                <form
                  onSubmit={handleUploadBills}
                  className="p-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950 uppercase">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload New Vendor Bill(s)</span>
                      <InfoTooltip content="Select one or multiple PDF/JPG/PNG bill files. Image bills are automatically wrapped into A4 PDFs upon download." />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Bill Number
                      </label>
                      <input
                        type="text"
                        value={billForm.billNumber}
                        onChange={(e) =>
                          setBillForm({ ...billForm, billNumber: e.target.value })
                        }
                        placeholder="INV-2026-01"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Bill Date
                      </label>
                      <input
                        type="date"
                        value={billForm.billDate}
                        onChange={(e) =>
                          setBillForm({ ...billForm, billDate: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Bill Amount (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={billForm.amount}
                        onChange={(e) =>
                          setBillForm({ ...billForm, amount: e.target.value })
                        }
                        placeholder="0.00"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Payment Status
                      </label>
                      <select
                        value={billForm.status}
                        onChange={(e) =>
                          setBillForm({ ...billForm, status: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                      >
                        <option value="PAID">PAID</option>
                        <option value="UNPAID">UNPAID</option>
                        <option value="PARTIAL">PARTIAL</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <label className="px-3.5 py-2 rounded-xl border border-dashed border-indigo-300 bg-white hover:bg-indigo-50 text-xs font-semibold text-indigo-700 flex items-center gap-2 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        Choose PDF / Image Bill Files (Multi-Select Supported)
                      </span>
                      <input
                        type="file"
                        multiple
                        accept=".pdf,application/pdf,image/*"
                        onChange={handleSelectBillFiles}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={uploadingBills || pendingBillFiles.length === 0}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {uploadingBills
                        ? "Saving Bills..."
                        : `Save ${pendingBillFiles.length || ""} Bill(s)`}
                    </button>
                  </div>

                  {pendingBillFiles.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {pendingBillFiles.map((pf, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-[11px] font-semibold text-slate-700"
                        >
                          <FileText className="w-3 h-3 text-indigo-600" />
                          <span>{pf.fileName}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingBillFiles((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </form>
              )}

              {/* Saved Bills List */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase text-slate-500">
                  Saved Bills ({billsVendor.bills?.length || 0})
                </h4>
                {!billsVendor.bills || billsVendor.bills.length === 0 ? (
                  <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500">
                    No bills attached to this vendor yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                    {billsVendor.bills.map((b) => (
                      <div
                        key={b.id}
                        className="p-3.5 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                            {b.mimeType.includes("pdf") ? (
                              <FileText className="w-4 h-4 text-rose-600" />
                            ) : (
                              <ImageIcon className="w-4 h-4 text-indigo-600" />
                            )}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-slate-900">
                                {b.billNumber}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  b.status === "PAID"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : b.status === "PARTIAL"
                                    ? "bg-amber-50 text-amber-700"
                                    : "bg-rose-50 text-rose-700"
                                }`}
                              >
                                {b.status}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Date: {b.billDate} • Amount: ₹
                              {(b.amount || 0).toLocaleString("en-IN")} •{" "}
                              {b.fileName}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            data-ro-keep="true"
                            onClick={() =>
                              setPreviewDoc({
                                title: `${billsVendor.companyName} — ${b.billNumber}`,
                                subtitle: `Date: ${b.billDate} • ₹${(
                                  b.amount || 0
                                ).toLocaleString("en-IN")}`,
                                mimeType: b.mimeType,
                                dataUrl: b.fileDataUrl,
                                fileName: b.fileName,
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            data-ro-keep="true"
                            onClick={() =>
                              downloadVaultDocumentAsPdf({
                                title: `${billsVendor.companyName}-${b.billNumber}`,
                                fileName: b.fileName,
                                mimeType: b.mimeType,
                                fileDataUrl: b.fileDataUrl,
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>PDF</span>
                          </button>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() =>
                                handleDeleteBill(billsVendor.id, b.id)
                              }
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                              title="Delete Bill"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Visiting Card / Bill Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-[60] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  {previewDoc.title}
                </h4>
                {previewDoc.subtitle && (
                  <p className="text-xs text-slate-500">{previewDoc.subtitle}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() =>
                    downloadVaultDocumentAsPdf({
                      title: previewDoc.title,
                      fileName: previewDoc.fileName || previewDoc.title,
                      mimeType: previewDoc.mimeType,
                      fileDataUrl: previewDoc.dataUrl,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-auto bg-slate-100 flex items-center justify-center min-h-[380px]">
              {previewDoc.mimeType.includes("pdf") ? (
                <iframe
                  src={previewDoc.dataUrl}
                  title={previewDoc.title}
                  className="w-full h-[70vh] rounded-xl bg-white border border-slate-200"
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={previewDoc.dataUrl}
                  alt={previewDoc.title}
                  className="max-w-full max-h-[70vh] rounded-xl shadow-md object-contain bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
