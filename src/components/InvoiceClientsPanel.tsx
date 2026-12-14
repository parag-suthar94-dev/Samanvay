"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  Download,
  Edit3,
  FileSpreadsheet,
  Globe,
  Image as ImageIcon,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";
import { useWorkspaceSession } from "@/components/AppShell";
import InfoTooltip from "@/components/InfoTooltip";
import { downloadCsvFile, parseCsvText } from "@/lib/csv-utils";
import { canWriteOnRoute } from "@/lib/rbac";

export interface InvoiceClientItem {
  id: string;
  clientCode: string;
  clientName: string;
  companyName: string;
  email?: string | null;
  phone?: string | null;
  logoUrl?: string | null;
  billingAddress?: string | null;
  shippingAddress?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  pincode?: string | null;
  gstin?: string | null;
  cin?: string | null;
  pan?: string | null;
  website?: string | null;
  currency: string;
  paymentTerms?: string | null;
  notes?: string | null;
  isActive: boolean;
  _count?: { invoices: number };
}

const CLIENT_CSV_HEADERS = [
  "Client Code",
  "Client Name",
  "Company Name",
  "Email",
  "Phone",
  "Billing Address",
  "Shipping Address",
  "City",
  "State",
  "Country",
  "Pincode",
  "GSTIN",
  "CIN",
  "PAN",
  "Website",
  "Currency",
  "Payment Terms",
  "Notes",
];

const CLIENT_SAMPLE_ROWS = [
  [
    "CL-101",
    "Vikram Desai",
    "Zenith FinTech Solutions Pvt. Ltd.",
    "ap@zenithfintech.in",
    "+91 9820011223",
    "Level 12, BKC Commercial Tower, Bandra East",
    "Level 12, BKC Commercial Tower, Bandra East",
    "Mumbai",
    "Maharashtra",
    "India",
    "400051",
    "27AAACZ1234K1Z8",
    "U72900MH2020PTC345678",
    "AAACZ1234K",
    "https://zenithfintech.in",
    "INR",
    "Net 15 Days",
    "Enterprise annual SaaS client",
  ],
  [
    "CL-102",
    "Ananya Nair",
    "Nordic Retail Global Ltd.",
    "finance@nordicretail.com",
    "+91 9845077889",
    "45 MG Road, Indiranagar",
    "45 MG Road, Indiranagar",
    "Bengaluru",
    "Karnataka",
    "India",
    "560038",
    "29AABCN5678M1Z1",
    "U52100KA2019PLC112233",
    "AABCN5678M",
    "https://nordicretail.com",
    "INR",
    "Net 30 Days",
    "Retail consulting retainer account",
  ],
];

function resizeLogoFile(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        const maxDim = 320;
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

export default function InvoiceClientsPanel() {
  const { isFullAccess, moduleAccess } = useWorkspaceSession();
  const canWrite =
    isFullAccess || canWriteOnRoute(moduleAccess["invoices:clients"]);

  const [clients, setClients] = useState<InvoiceClientItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<InvoiceClientItem | null>(null);
  const [saving, setSaving] = useState(false);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    clientCode: "",
    clientName: "",
    companyName: "",
    email: "",
    phone: "",
    logoUrl: "",
    billingAddress: "",
    shippingAddress: "",
    city: "",
    state: "",
    country: "India",
    pincode: "",
    gstin: "",
    cin: "",
    pan: "",
    website: "",
    currency: "INR",
    paymentTerms: "Net 15 Days",
    notes: "",
  });

  const hasLoadedOnceRef = useRef(false);

  const loadClients = useCallback(async () => {
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/invoices/clients");
      if (res.ok) {
        const d = await res.json();
        setClients(d.clients || []);
      }
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadClients();
    const onRefresh = () => {
      void loadClients();
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [loadClients]);

  const filtered = useMemo(() => {
    if (!search.trim()) return clients;
    const q = search.toLowerCase();
    return clients.filter((c) =>
      [
        c.clientCode,
        c.clientName,
        c.companyName,
        c.email || "",
        c.phone || "",
        c.gstin || "",
        c.cin || "",
        c.billingAddress || "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [clients, search]);

  function openNew() {
    setEditing(null);
    setForm({
      clientCode: "",
      clientName: "",
      companyName: "",
      email: "",
      phone: "",
      logoUrl: "",
      billingAddress: "",
      shippingAddress: "",
      city: "",
      state: "",
      country: "India",
      pincode: "",
      gstin: "",
      cin: "",
      pan: "",
      website: "",
      currency: "INR",
      paymentTerms: "Net 15 Days",
      notes: "",
    });
    setShowModal(true);
  }

  function openEdit(c: InvoiceClientItem) {
    setEditing(c);
    setForm({
      clientCode: c.clientCode,
      clientName: c.clientName,
      companyName: c.companyName,
      email: c.email || "",
      phone: c.phone || "",
      logoUrl: c.logoUrl || "",
      billingAddress: c.billingAddress || "",
      shippingAddress: c.shippingAddress || "",
      city: c.city || "",
      state: c.state || "",
      country: c.country || "India",
      pincode: c.pincode || "",
      gstin: c.gstin || "",
      cin: c.cin || "",
      pan: c.pan || "",
      website: c.website || "",
      currency: c.currency || "INR",
      paymentTerms: c.paymentTerms || "Net 15 Days",
      notes: c.notes || "",
    });
    setShowModal(true);
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const url = await resizeLogoFile(file);
    setForm((prev) => ({ ...prev, logoUrl: url }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg("");
    try {
      const url = editing
        ? `/api/invoices/clients/${editing.id}`
        : "/api/invoices/clients";
      const method = editing ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to save client.");
        return;
      }
      setShowModal(false);
      setNotice(
        editing
          ? `Updated client "${form.companyName}".`
          : `Added client "${form.companyName}".`
      );
      await loadClients();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(c: InvoiceClientItem) {
    if (!confirm(`Delete client "${c.companyName}"?`)) return;
    const res = await fetch(`/api/invoices/clients/${c.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setNotice(`Deleted client "${c.companyName}".`);
      await loadClients();
    }
  }

  function handleExportCsv() {
    const rows = filtered.map((c) => [
      c.clientCode,
      c.clientName,
      c.companyName,
      c.email || "",
      c.phone || "",
      c.billingAddress || "",
      c.shippingAddress || "",
      c.city || "",
      c.state || "",
      c.country || "India",
      c.pincode || "",
      c.gstin || "",
      c.cin || "",
      c.pan || "",
      c.website || "",
      c.currency || "INR",
      c.paymentTerms || "",
      c.notes || "",
    ]);
    downloadCsvFile(
      `invoice-clients-${new Date().toISOString().slice(0, 10)}.csv`,
      CLIENT_CSV_HEADERS,
      rows
    );
  }

  function handleDownloadSample() {
    downloadCsvFile(
      "sample-invoice-clients-import.csv",
      CLIENT_CSV_HEADERS,
      CLIENT_SAMPLE_ROWS
    );
  }

  async function handleImportCsv(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    const { rows } = parseCsvText(text);
    if (rows.length === 0) {
      setErrorMsg("CSV file has no data rows.");
      return;
    }
    const res = await fetch("/api/invoices/clients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: rows }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error || "Failed to import clients.");
      return;
    }
    setNotice(
      `Imported clients: ${data.created || 0} created, ${
        data.updated || 0
      } updated.`
    );
    await loadClients();
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Clients Directory
            </h2>
            <InfoTooltip content="Save client contacts, company names, logos, phone numbers, GSTIN, CIN, PAN, and billing/shipping addresses to auto-fill invoices in 1 click." />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {clients.length} saved clients with GSTIN, CIN, logo &amp; payment terms
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-ro-keep="true"
            onClick={handleDownloadSample}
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
                onChange={handleImportCsv}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => csvInputRef.current?.click()}
                className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>Import CSV</span>
              </button>
            </>
          )}

          <button
            type="button"
            data-ro-keep="true"
            onClick={handleExportCsv}
            className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>Export CSV</span>
          </button>

          {canWrite && (
            <button
              type="button"
              onClick={openNew}
              className="h-8 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Add Client</span>
            </button>
          )}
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
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center justify-between">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg("")}
            className="hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search client company, contact name, code, GSTIN, CIN, email..."
          className="w-full h-8 pl-9 pr-3.5 rounded-xl border border-slate-200 bg-white text-xs"
        />
      </div>

      {/* Cards Grid */}
      {loading ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-sm text-slate-500">
          Loading invoice clients...
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 space-y-2">
          <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">
            No clients saved yet
          </p>
          <p className="text-xs text-slate-500">
            Add clients individually or bulk import using the Sample CSV template.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((c) => (
            <div
              key={c.id}
              className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {c.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={c.logoUrl}
                        alt={c.companyName}
                        className="w-11 h-11 rounded-xl border border-slate-200 object-contain bg-white p-1 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-700 font-bold text-sm flex items-center justify-center shrink-0">
                        {c.companyName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <span className="text-[10px] font-mono font-bold text-slate-400">
                        {c.clientCode} • {c.currency}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900">
                        {c.companyName}
                      </h3>
                      <div className="flex items-center gap-1 text-xs font-medium text-slate-600">
                        <User className="w-3 h-3 text-slate-400" />
                        <span>{c.clientName}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-1 text-xs text-slate-600">
                  {c.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{c.phone}</span>
                    </div>
                  )}
                  {c.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      <span className="truncate">{c.email}</span>
                    </div>
                  )}
                  {c.website && (
                    <div className="flex items-center gap-2">
                      <Globe className="w-3.5 h-3.5 text-slate-400" />
                      <span className="truncate">{c.website}</span>
                    </div>
                  )}
                  {c.billingAddress && (
                    <div className="flex items-start gap-2 text-slate-500">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className="line-clamp-2">
                        {c.billingAddress}
                        {c.city ? `, ${c.city}` : ""}
                        {c.state ? `, ${c.state}` : ""}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {c.gstin && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-mono font-semibold text-slate-700">
                      GST: {c.gstin}
                    </span>
                  )}
                  {c.cin && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-mono font-semibold text-slate-700">
                      CIN: {c.cin}
                    </span>
                  )}
                  {c.pan && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-mono font-semibold text-slate-700">
                      PAN: {c.pan}
                    </span>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">
                  {c._count?.invoices || 0} invoices • {c.paymentTerms || "Net 15"}
                </span>
                {canWrite && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-indigo-600 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(c)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Client Form Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h3 className="text-base font-bold text-slate-900">
                {editing ? "Edit Invoice Client" : "Add Invoice Client"}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Company Name *
                  </label>
                  <input
                    required
                    type="text"
                    value={form.companyName}
                    onChange={(e) =>
                      setForm({ ...form, companyName: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Contact / Client Name *
                  </label>
                  <input
                    required
                    type="text"
                    value={form.clientName}
                    onChange={(e) =>
                      setForm({ ...form, clientName: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Client Code (Auto if blank)
                  </label>
                  <input
                    type="text"
                    value={form.clientCode}
                    onChange={(e) =>
                      setForm({ ...form, clientCode: e.target.value })
                    }
                    placeholder="CL-001"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phone / Number
                  </label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) =>
                      setForm({ ...form, phone: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) =>
                      setForm({ ...form, email: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Currency
                  </label>
                  <select
                    value={form.currency}
                    onChange={(e) =>
                      setForm({ ...form, currency: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                    <option value="AED">AED</option>
                    <option value="SGD">SGD</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    GSTIN
                  </label>
                  <input
                    type="text"
                    value={form.gstin}
                    onChange={(e) =>
                      setForm({ ...form, gstin: e.target.value.toUpperCase() })
                    }
                    placeholder="24AABCA1234F1Z5"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    CIN
                  </label>
                  <input
                    type="text"
                    value={form.cin}
                    onChange={(e) =>
                      setForm({ ...form, cin: e.target.value.toUpperCase() })
                    }
                    placeholder="U72900GJ2021PTC..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    PAN
                  </label>
                  <input
                    type="text"
                    value={form.pan}
                    onChange={(e) =>
                      setForm({ ...form, pan: e.target.value.toUpperCase() })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Billing Address
                  </label>
                  <textarea
                    rows={2}
                    value={form.billingAddress}
                    onChange={(e) =>
                      setForm({ ...form, billingAddress: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Shipping Address
                  </label>
                  <textarea
                    rows={2}
                    value={form.shippingAddress}
                    onChange={(e) =>
                      setForm({ ...form, shippingAddress: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  placeholder="City"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <input
                  type="text"
                  placeholder="State"
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <input
                  type="text"
                  placeholder="Pincode"
                  value={form.pincode}
                  onChange={(e) =>
                    setForm({ ...form, pincode: e.target.value })
                  }
                  className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
                <input
                  type="text"
                  placeholder="Payment Terms"
                  value={form.paymentTerms}
                  onChange={(e) =>
                    setForm({ ...form, paymentTerms: e.target.value })
                  }
                  className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-3">
                  <label className="px-3.5 py-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer">
                    <ImageIcon className="w-4 h-4 text-indigo-600" />
                    <span>{form.logoUrl ? "Change Client Logo" : "Upload Client Logo"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>
                  {form.logoUrl && (
                    <div className="flex items-center gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={form.logoUrl}
                        alt="Logo preview"
                        className="h-10 w-10 object-contain rounded-lg border border-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, logoUrl: "" })}
                        className="text-xs text-rose-600 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {saving ? "Saving..." : editing ? "Update Client" : "Save Client"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
