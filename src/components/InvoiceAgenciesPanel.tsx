"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  CreditCard,
  Edit3,
  Image as ImageIcon,
  Landmark,
  Mail,
  MapPin,
  PenTool,
  Phone,
  Search,
  ShieldCheck,
  Stamp,
  Star,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";
import InfoTooltip from "@/components/InfoTooltip";
import InvoiceSignStampControls from "@/components/InvoiceSignStampControls";
import type {
  SavedAgencyBank,
  SavedAgencyRecord,
} from "@/lib/invoice-agencies";
import {
  DEFAULT_INVOICE_STYLE,
  parseStyleConfig,
  type InvoiceStyleConfig,
} from "@/lib/invoice-studio";

interface AssignableUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface AgencyFormState {
  label: string;
  ownerUserId: string;
  isDefault: boolean;
  billerName: string;
  billerCompany: string;
  billerEmail: string;
  billerPhone: string;
  billerGstin: string;
  billerPan: string;
  billerAddress: string;
  billerLogo: string;
  bank: SavedAgencyBank;
  signatoryName: string;
  signatoryDesignation: string;
  signatureUrl: string;
  stampUrl: string;
  notes: string;
  terms: string;
  defaultTdsPercent: string;
  defaultTaxMode: string;
}

type ModalTab = "details" | "bank" | "sign";

const EMPTY_BANK: SavedAgencyBank = {
  bankName: "",
  accountName: "",
  accountNo: "",
  ifsc: "",
  branch: "",
  upiId: "",
};

function createDefaultForm(ownerUserId = "", isDefault = false): AgencyFormState {
  return {
    label: "",
    ownerUserId,
    isDefault,
    billerName: "",
    billerCompany: "",
    billerEmail: "",
    billerPhone: "",
    billerGstin: "",
    billerPan: "",
    billerAddress: "",
    billerLogo: "",
    bank: { ...EMPTY_BANK },
    signatoryName: "",
    signatoryDesignation: "",
    signatureUrl: "",
    stampUrl: "",
    notes: "",
    terms: "",
    defaultTdsPercent: "0",
    defaultTaxMode: "CGST_SGST",
  };
}

function createDefaultSignStyle(): InvoiceStyleConfig {
  return parseStyleConfig(JSON.stringify(DEFAULT_INVOICE_STYLE));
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
    activeSignatureId: style.activeSignatureId ?? null,
    activeStampId: style.activeStampId ?? null,
  };
  for (const [k, v] of Object.entries(
    style as unknown as Record<string, unknown>
  )) {
    if (k.startsWith("signature") || k.startsWith("stamp")) {
      out[k] = v;
    }
  }
  return out;
}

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

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "AG";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
}

export default function InvoiceAgenciesPanel() {
  const [agencies, setAgencies] = useState<SavedAgencyRecord[]>([]);
  const [canManageAll, setCanManageAll] = useState(false);
  const [currentUserId, setCurrentUserId] = useState("");
  const [assignableUsers, setAssignableUsers] = useState<AssignableUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("ALL");
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [showModal, setShowModal] = useState(false);
  const [modalTab, setModalTab] = useState<ModalTab>("details");
  const [editing, setEditing] = useState<SavedAgencyRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SavedAgencyRecord | null>(
    null
  );

  const [form, setForm] = useState<AgencyFormState>(() => createDefaultForm());
  const [signStyle, setSignStyle] = useState<InvoiceStyleConfig>(() =>
    createDefaultSignStyle()
  );

  const hasLoadedOnceRef = useRef(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const loadAgencies = useCallback(async () => {
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }
    try {
      const res = await fetch("/api/invoices/agencies", { cache: "no-store" });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setErrorMsg(
          errData?.error || "Unable to load saved agencies for your account."
        );
        return;
      }
      const data = await res.json();
      setAgencies(Array.isArray(data.agencies) ? data.agencies : []);
      setCanManageAll(Boolean(data.canManageAll));
      setCurrentUserId(String(data.currentUserId || ""));
      setAssignableUsers(
        Array.isArray(data.assignableUsers) ? data.assignableUsers : []
      );
    } catch {
      setErrorMsg("Network error while loading saved agencies.");
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAgencies();
    const onRefresh = () => {
      void loadAgencies();
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [loadAgencies]);

  const ownerOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; email: string }>();
    for (const a of agencies) {
      if (a.ownerUserId && !map.has(a.ownerUserId)) {
        map.set(a.ownerUserId, {
          id: a.ownerUserId,
          name: a.ownerName || a.ownerEmail || "Unknown User",
          email: a.ownerEmail || "",
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }, [agencies]);

  const showOwnerFilter = canManageAll && ownerOptions.length > 1;

  useEffect(() => {
    if (
      ownerFilter !== "ALL" &&
      !ownerOptions.some((o) => o.id === ownerFilter)
    ) {
      setOwnerFilter("ALL");
    }
  }, [ownerFilter, ownerOptions]);

  const filteredAgencies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return agencies.filter((agency) => {
      if (showOwnerFilter && ownerFilter !== "ALL") {
        if (agency.ownerUserId !== ownerFilter) return false;
      }
      if (!q) return true;
      return [
        agency.label,
        agency.billerCompany,
        agency.billerName,
        agency.billerEmail,
        agency.billerPhone,
        agency.billerGstin,
        agency.billerPan,
        agency.billerAddress,
        agency.bank?.bankName || "",
        agency.bank?.upiId || "",
        agency.ownerName,
        agency.ownerEmail,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [agencies, ownerFilter, search, showOwnerFilter]);

  function openNewModal() {
    setErrorMsg("");
    setNotice("");
    setEditing(null);
    setModalTab("details");
    const defaultOwner =
      canManageAll && assignableUsers.length > 0
        ? currentUserId || assignableUsers[0].id
        : currentUserId;
    const isFirstForOwner = !agencies.some(
      (a) => a.ownerUserId === defaultOwner
    );
    setForm(createDefaultForm(defaultOwner, isFirstForOwner));
    setSignStyle(createDefaultSignStyle());
    setShowModal(true);
  }

  function openEditModal(agency: SavedAgencyRecord) {
    setErrorMsg("");
    setNotice("");
    setEditing(agency);
    setModalTab("details");
    setForm({
      label: agency.label || "",
      ownerUserId: agency.ownerUserId || currentUserId,
      isDefault: Boolean(agency.isDefault),
      billerName: agency.billerName || "",
      billerCompany: agency.billerCompany || "",
      billerEmail: agency.billerEmail || "",
      billerPhone: agency.billerPhone || "",
      billerGstin: agency.billerGstin || "",
      billerPan: agency.billerPan || "",
      billerAddress: agency.billerAddress || "",
      billerLogo: agency.billerLogo || "",
      bank: {
        bankName: agency.bank?.bankName || "",
        accountName: agency.bank?.accountName || "",
        accountNo: agency.bank?.accountNo || "",
        ifsc: agency.bank?.ifsc || "",
        branch: agency.bank?.branch || "",
        upiId: agency.bank?.upiId || "",
      },
      signatoryName: agency.signatoryName || "",
      signatoryDesignation: agency.signatoryDesignation || "",
      signatureUrl: agency.signatureUrl || "",
      stampUrl: agency.stampUrl || "",
      notes: agency.notes || "",
      terms: agency.terms || "",
      defaultTdsPercent: agency.defaultTdsPercent || "0",
      defaultTaxMode: agency.defaultTaxMode || "CGST_SGST",
    });
    const parsedStyle = parseStyleConfig(
      agency.signatureStyleConfig &&
        Object.keys(agency.signatureStyleConfig).length > 0
        ? JSON.stringify(agency.signatureStyleConfig)
        : null
    );
    setSignStyle({
      ...DEFAULT_INVOICE_STYLE,
      ...parsedStyle,
    });
    setShowModal(true);
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrorMsg("Please upload an image file (PNG, JPG, WebP, or SVG).");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setErrorMsg("Logo image must be under 4 MB.");
      return;
    }
    const dataUrl = await resizeLogoFile(file);
    setForm((prev) => ({ ...prev, billerLogo: dataUrl }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    setNotice("");

    const trimmedLabel = form.label.trim();
    const trimmedName = form.billerName.trim();

    if (!trimmedLabel) {
      setModalTab("details");
      setErrorMsg("Agency Profile Name is required.");
      return;
    }
    if (!trimmedName) {
      setModalTab("details");
      setErrorMsg("Your / Contact Name is required.");
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        label: trimmedLabel,
        isDefault: form.isDefault,
        billerName: trimmedName,
        billerCompany: form.billerCompany.trim(),
        billerEmail: form.billerEmail.trim(),
        billerPhone: form.billerPhone.trim(),
        billerGstin: form.billerGstin.trim().toUpperCase(),
        billerPan: form.billerPan.trim().toUpperCase(),
        billerAddress: form.billerAddress.trim(),
        billerLogo: form.billerLogo,
        bank: {
          bankName: form.bank.bankName.trim(),
          accountName: form.bank.accountName.trim(),
          accountNo: form.bank.accountNo.trim(),
          ifsc: form.bank.ifsc.trim().toUpperCase(),
          branch: form.bank.branch.trim(),
          upiId: form.bank.upiId.trim(),
        },
        signatoryName: form.signatoryName.trim(),
        signatoryDesignation: form.signatoryDesignation.trim(),
        signatureUrl: form.signatureUrl,
        stampUrl: form.stampUrl,
        signatureStyleConfig: extractSignatureStyleConfig(signStyle),
        notes: form.notes.trim(),
        terms: form.terms.trim(),
        defaultTdsPercent: form.defaultTdsPercent.trim() || "0",
        defaultTaxMode: form.defaultTaxMode || "CGST_SGST",
      };

      if (canManageAll && form.ownerUserId) {
        payload.ownerUserId = form.ownerUserId;
      }

      const url = editing
        ? `/api/invoices/agencies/${editing.id}`
        : "/api/invoices/agencies";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error || "Failed to save agency profile.");
        return;
      }

      setShowModal(false);
      setEditing(null);
      setNotice(
        editing
          ? `Updated agency "${trimmedLabel}".`
          : `Saved new agency "${trimmedLabel}".`
      );
      await loadAgencies();
    } catch {
      setErrorMsg("Network error while saving agency.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSetDefault(agency: SavedAgencyRecord) {
    setErrorMsg("");
    setNotice("");
    setBusyId(agency.id);
    try {
      const res = await fetch(`/api/invoices/agencies/${agency.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isDefault: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error || "Failed to set default agency.");
        return;
      }
      setNotice(
        `"${agency.label || agency.billerCompany || agency.billerName}" is now set as the default agency.`
      );
      await loadAgencies();
    } catch {
      setErrorMsg("Network error while updating default agency.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setErrorMsg("");
    setNotice("");
    setBusyId(target.id);
    try {
      const res = await fetch(`/api/invoices/agencies/${target.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error || "Failed to delete agency.");
        return;
      }
      setConfirmDelete(null);
      setNotice(
        `Deleted agency "${target.label || target.billerCompany || target.billerName}".`
      );
      await loadAgencies();
    } catch {
      setErrorMsg("Network error while deleting agency.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
                <Building2 className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                    Saved Agencies
                  </h2>
                  <InfoTooltip content="Save one or more agency/freelancer billing profiles with GSTIN, bank details, and digital signature/stamp for instant Raise Invoice pre-fill." />
                </div>
                <p className="text-xs text-slate-500">
                  {canManageAll
                    ? "Admin & Manager Directory: view and manage all saved billing agencies across users."
                    : "Manage your saved agency profiles for instant Raise Invoice pre-fill."}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:flex-none sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search agency, GSTIN, bank..."
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            {showOwnerFilter && (
              <select
                aria-label="Filter by agency owner"
                value={ownerFilter}
                onChange={(e) => setOwnerFilter(e.target.value)}
                className="h-9 py-0 min-w-0 max-w-full truncate whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 shrink-0"
              >
                <option value="ALL">All Owners ({ownerOptions.length})</option>
                {ownerOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={openNewModal}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>+ Add Agency</span>
            </button>
          </div>
        </div>

        {/* Status Alerts */}
        {notice && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="truncate">{notice}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice("")}
              className="text-emerald-600 hover:text-emerald-800 p-0.5 whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {errorMsg && !showModal && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg("")}
              className="text-rose-500 hover:text-rose-700 p-0.5 whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Loading / Empty / Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3 animate-pulse"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-slate-200" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-36 bg-slate-200 rounded" />
                  <div className="h-3 w-24 bg-slate-100 rounded" />
                </div>
              </div>
              <div className="h-3 w-full bg-slate-100 rounded" />
              <div className="h-3 w-2/3 bg-slate-100 rounded" />
              <div className="h-8 w-full bg-slate-100 rounded-xl" />
            </div>
          ))}
        </div>
      ) : agencies.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
            <Building2 className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-base font-bold text-slate-900">
              No Saved Agencies Yet
            </h3>
            <p className="text-xs text-slate-500">
              Save your agency or freelancer billing details, bank account, tax
              defaults, and digital signature/stamp once to pre-fill Raise
              Invoice in a single click.
            </p>
          </div>
          <div className="pt-1">
            <button
              type="button"
              onClick={openNewModal}
              className="h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>+ Add Your First Agency</span>
            </button>
          </div>
        </div>
      ) : filteredAgencies.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2.5">
          <p className="text-sm font-semibold text-slate-700">
            No agencies match your current search or filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setOwnerFilter("ALL");
            }}
            className="h-8 px-3.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredAgencies.map((agency) => {
            const displayTitle =
              agency.label ||
              agency.billerCompany ||
              agency.billerName ||
              "Untitled Agency";
            const hasSignature = Boolean(
              agency.signatureUrl ||
                (Array.isArray(agency.signatureStyleConfig?.signatureLibrary) &&
                  (agency.signatureStyleConfig.signatureLibrary as unknown[])
                    .length > 0)
            );
            const hasStamp = Boolean(
              agency.stampUrl ||
                (Array.isArray(agency.signatureStyleConfig?.stampLibrary) &&
                  (agency.signatureStyleConfig.stampLibrary as unknown[])
                    .length > 0)
            );
            const isBusy = busyId === agency.id;

            return (
              <div
                key={agency.id}
                className="bg-white rounded-2xl border border-slate-200/80 hover:border-indigo-200 shadow-2xs hover:shadow-sm transition-all p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  {/* Top Header Row */}
                  <div className="flex items-start gap-3">
                    {agency.billerLogo ? (
                      <div className="w-11 h-11 rounded-xl border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={agency.billerLogo}
                          alt={displayTitle}
                          className="max-w-full max-h-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-700 font-bold text-sm flex items-center justify-center shrink-0">
                        {getInitials(displayTitle)}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="text-sm font-bold text-slate-900 truncate max-w-full">
                          {displayTitle}
                        </h3>
                        {agency.isDefault && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border bg-indigo-50 text-indigo-700 border-indigo-200 whitespace-nowrap shrink-0">
                            <Star className="w-3 h-3 fill-indigo-500 text-indigo-600 shrink-0" />
                            <span>Default</span>
                          </span>
                        )}
                      </div>

                      {agency.billerCompany &&
                        agency.billerCompany !== displayTitle && (
                          <p className="text-xs font-medium text-slate-600 truncate">
                            {agency.billerCompany}
                          </p>
                        )}

                      {canManageAll && (
                        <div className="pt-0.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-slate-100 text-slate-700 border border-slate-200/80 max-w-full truncate">
                            <User className="w-3 h-3 text-slate-500 shrink-0" />
                            <span className="truncate">
                              Owner: {agency.ownerName || agency.ownerEmail || "User"}
                            </span>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Contact Details */}
                  <div className="space-y-1.5 text-xs text-slate-600">
                    {agency.billerName && (
                      <div className="flex items-center gap-2 min-w-0">
                        <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate font-medium text-slate-700">
                          {agency.billerName}
                        </span>
                      </div>
                    )}
                    {agency.billerEmail && (
                      <div className="flex items-center gap-2 min-w-0">
                        <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{agency.billerEmail}</span>
                      </div>
                    )}
                    {agency.billerPhone && (
                      <div className="flex items-center gap-2 min-w-0">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{agency.billerPhone}</span>
                      </div>
                    )}
                    {agency.billerAddress && (
                      <div className="flex items-start gap-2 min-w-0">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span className="line-clamp-2 text-[11.5px] text-slate-500">
                          {agency.billerAddress}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Tax IDs & Bank Summary */}
                  <div className="rounded-xl bg-slate-50/90 border border-slate-100 p-3 space-y-2 text-[11.5px]">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-slate-500">
                        GSTIN:{" "}
                        <strong className="font-mono text-slate-800">
                          {agency.billerGstin || "—"}
                        </strong>
                      </span>
                      <span className="text-slate-500">
                        PAN:{" "}
                        <strong className="font-mono text-slate-800">
                          {agency.billerPan || "—"}
                        </strong>
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-slate-600 min-w-0">
                      <Landmark className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      <span className="truncate">
                        {agency.bank?.bankName || agency.bank?.upiId
                          ? [agency.bank?.bankName, agency.bank?.upiId]
                              .filter(Boolean)
                              .join(" • ")
                          : "No bank / UPI details saved"}
                      </span>
                    </div>
                  </div>

                  {/* Signature & Stamp Indicator Pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border whitespace-nowrap ${
                        hasSignature
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-slate-50 text-slate-400 border-slate-200"
                      }`}
                    >
                      <PenTool className="w-3 h-3 shrink-0" />
                      <span>Signature</span>
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border whitespace-nowrap ${
                        hasStamp
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-slate-50 text-slate-400 border-slate-200"
                      }`}
                    >
                      <Stamp className="w-3 h-3 shrink-0" />
                      <span>Stamp</span>
                    </span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {!agency.isDefault && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSetDefault(agency)}
                        className="h-8 px-2.5 rounded-lg border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                      >
                        <Star className="w-3.5 h-3.5 shrink-0" />
                        <span>Set Default</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditModal(agency)}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5 shrink-0" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDelete(agency)}
                      className="h-8 px-2.5 rounded-lg border border-rose-200 bg-rose-50/60 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Agency Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="agency-modal-title"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3
                  id="agency-modal-title"
                  className="text-base font-bold text-slate-900 truncate"
                >
                  {editing ? "Edit Saved Agency" : "Add New Agency Profile"}
                </h3>
                <p className="text-xs text-slate-500">
                  Configure agency identity, bank &amp; tax defaults, and
                  authorized signatory assets.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowModal(false);
                  setErrorMsg("");
                }}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 3-Tab Navigation */}
            <div className="px-6 pt-3 border-b border-slate-100 bg-slate-50/60 flex items-center gap-1.5 overflow-x-auto">
              {(
                [
                  {
                    id: "details" as const,
                    label: "1. Agency Details",
                    icon: Building2,
                  },
                  {
                    id: "bank" as const,
                    label: "2. Bank & Tax Defaults",
                    icon: CreditCard,
                  },
                  {
                    id: "sign" as const,
                    label: "3. Signatory & Stamp",
                    icon: ShieldCheck,
                  },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = modalTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setModalTab(id)}
                    className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? "border-indigo-600 text-indigo-700 bg-white rounded-t-lg"
                        : "border-transparent text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Form Body */}
            <form
              onSubmit={handleSave}
              className="flex-1 min-h-0 overflow-y-auto flex flex-col"
            >
              <div className="p-6 space-y-5 flex-1">
                {errorMsg && (
                  <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Tab 1: Agency Details */}
                {modalTab === "details" && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="agency-label"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Agency Profile Name *
                        </label>
                        <input
                          id="agency-label"
                          type="text"
                          required
                          value={form.label}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, label: e.target.value }))
                          }
                          placeholder="e.g. Primary Consulting LLP"
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="agency-biller-name"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Your / Contact Name *
                        </label>
                        <input
                          id="agency-biller-name"
                          type="text"
                          required
                          value={form.billerName}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              billerName: e.target.value,
                            }))
                          }
                          placeholder="e.g. Rohan Sharma"
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="agency-company"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Agency / Firm Name
                        </label>
                        <input
                          id="agency-company"
                          type="text"
                          value={form.billerCompany}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              billerCompany: e.target.value,
                            }))
                          }
                          placeholder="e.g. Apex Advisory Services"
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="agency-email"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Email Address
                        </label>
                        <input
                          id="agency-email"
                          type="email"
                          value={form.billerEmail}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              billerEmail: e.target.value,
                            }))
                          }
                          placeholder="billing@agency.com"
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="agency-phone"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Phone Number
                        </label>
                        <input
                          id="agency-phone"
                          type="text"
                          value={form.billerPhone}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              billerPhone: e.target.value,
                            }))
                          }
                          placeholder="+91 98765 43210"
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      {canManageAll && assignableUsers.length > 0 && (
                        <div>
                          <label
                            htmlFor="agency-owner"
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            Agency Owner
                          </label>
                          <select
                            id="agency-owner"
                            value={form.ownerUserId}
                            onChange={(e) =>
                              setForm((p) => ({
                                ...p,
                                ownerUserId: e.target.value,
                              }))
                            }
                            className="h-10 py-0 w-full min-w-0 max-w-full truncate whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          >
                            {assignableUsers.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name} ({u.email}) — {u.role}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div>
                        <label
                          htmlFor="agency-gstin"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          GSTIN
                        </label>
                        <input
                          id="agency-gstin"
                          type="text"
                          value={form.billerGstin}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              billerGstin: e.target.value.toUpperCase(),
                            }))
                          }
                          placeholder="27AABCU9603R1ZM"
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs font-mono text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="agency-pan"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          PAN
                        </label>
                        <input
                          id="agency-pan"
                          type="text"
                          value={form.billerPan}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              billerPan: e.target.value.toUpperCase(),
                            }))
                          }
                          placeholder="AABCU9603R"
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs font-mono text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="agency-address"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Agency Address
                      </label>
                      <textarea
                        id="agency-address"
                        rows={2}
                        value={form.billerAddress}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            billerAddress: e.target.value,
                          }))
                        }
                        placeholder="Full registered billing address with city, state & PIN code"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>

                    {/* Agency Logo Upload */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                      <label className="block text-xs font-semibold text-slate-700 mb-2">
                        Agency Logo
                      </label>
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="w-14 h-14 rounded-xl border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                          {form.billerLogo ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={form.billerLogo}
                              alt="Agency logo preview"
                              className="max-w-full max-h-full object-contain p-1"
                            />
                          ) : (
                            <ImageIcon className="w-5 h-5 text-slate-300" />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            ref={logoInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleLogoUpload}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => logoInputRef.current?.click()}
                            className="h-9 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {form.billerLogo ? "Replace Logo" : "Upload Logo"}
                            </span>
                          </button>
                          {form.billerLogo && (
                            <button
                              type="button"
                              onClick={() =>
                                setForm((p) => ({ ...p, billerLogo: "" }))
                              }
                              className="h-9 px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Set as Default Checkbox */}
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.isDefault}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            isDefault: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>Set as Default Agency</span>
                    </label>
                  </div>
                )}

                {/* Tab 2: Bank & Tax Defaults */}
                {modalTab === "bank" && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="agency-bank-name"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Bank Name
                        </label>
                        <input
                          id="agency-bank-name"
                          type="text"
                          value={form.bank.bankName}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              bank: { ...p.bank, bankName: e.target.value },
                            }))
                          }
                          placeholder="e.g. HDFC Bank"
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="agency-account-name"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Account Holder Name
                        </label>
                        <input
                          id="agency-account-name"
                          type="text"
                          value={form.bank.accountName}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              bank: { ...p.bank, accountName: e.target.value },
                            }))
                          }
                          placeholder="Name as per bank records"
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="agency-account-no"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Account Number
                        </label>
                        <input
                          id="agency-account-no"
                          type="text"
                          value={form.bank.accountNo}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              bank: { ...p.bank, accountNo: e.target.value },
                            }))
                          }
                          placeholder="e.g. 50200012345678"
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs font-mono text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="agency-ifsc"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          IFSC Code
                        </label>
                        <input
                          id="agency-ifsc"
                          type="text"
                          value={form.bank.ifsc}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              bank: {
                                ...p.bank,
                                ifsc: e.target.value.toUpperCase(),
                              },
                            }))
                          }
                          placeholder="e.g. HDFC0000123"
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs font-mono text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="agency-branch"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Bank Branch
                        </label>
                        <input
                          id="agency-branch"
                          type="text"
                          value={form.bank.branch}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              bank: { ...p.bank, branch: e.target.value },
                            }))
                          }
                          placeholder="e.g. Indiranagar, Bengaluru"
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="agency-upi"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          UPI ID
                        </label>
                        <input
                          id="agency-upi"
                          type="text"
                          value={form.bank.upiId}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              bank: { ...p.bank, upiId: e.target.value },
                            }))
                          }
                          placeholder="e.g. agency@okhdfcbank"
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="agency-tax-mode"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Default Tax Mode
                        </label>
                        <select
                          id="agency-tax-mode"
                          value={form.defaultTaxMode}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              defaultTaxMode: e.target.value,
                            }))
                          }
                          className="h-10 py-0 w-full min-w-0 max-w-full truncate whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        >
                          <option value="CGST_SGST">CGST + SGST</option>
                          <option value="IGST">IGST</option>
                          <option value="FLAT">Flat</option>
                          <option value="NONE">No Tax</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="agency-tds"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Default TDS (%)
                        </label>
                        <input
                          id="agency-tds"
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          value={form.defaultTdsPercent}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              defaultTdsPercent: e.target.value,
                            }))
                          }
                          placeholder="0"
                          className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs font-mono text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="agency-notes"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Customer Notes / Footer Message
                      </label>
                      <textarea
                        id="agency-notes"
                        rows={2}
                        value={form.notes}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, notes: e.target.value }))
                        }
                        placeholder="e.g. Thank you for your business. Please quote invoice number in NEFT/IMPS remarks."
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="agency-terms"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Payment Terms &amp; Conditions
                      </label>
                      <textarea
                        id="agency-terms"
                        rows={3}
                        value={form.terms}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, terms: e.target.value }))
                        }
                        placeholder="e.g. Payment due within 15 days of invoice date."
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                )}

                {/* Tab 3: Signatory & Stamp */}
                {modalTab === "sign" && (
                  <InvoiceSignStampControls
                    signatoryName={form.signatoryName}
                    signatoryDesignation={form.signatoryDesignation}
                    signatureUrl={form.signatureUrl || null}
                    stampUrl={form.stampUrl || null}
                    style={signStyle}
                    onSignatoryNameChange={(val) =>
                      setForm((p) => ({ ...p, signatoryName: val }))
                    }
                    onSignatoryDesignationChange={(val) =>
                      setForm((p) => ({ ...p, signatoryDesignation: val }))
                    }
                    onSignatureUrlChange={(url) =>
                      setForm((p) => ({ ...p, signatureUrl: url || "" }))
                    }
                    onStampUrlChange={(url) =>
                      setForm((p) => ({ ...p, stampUrl: url || "" }))
                    }
                    onStyleChange={setSignStyle}
                    onError={(msg) => setErrorMsg(msg)}
                  />
                )}
              </div>

              {/* Modal Footer */}
              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {modalTab !== "details" && (
                    <button
                      type="button"
                      onClick={() =>
                        setModalTab(modalTab === "sign" ? "bank" : "details")
                      }
                      className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
                    >
                      Previous
                    </button>
                  )}
                  {modalTab !== "sign" && (
                    <button
                      type="button"
                      onClick={() =>
                        setModalTab(modalTab === "details" ? "bank" : "sign")
                      }
                      className="h-9 px-3.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-xs font-semibold text-indigo-700 whitespace-nowrap cursor-pointer"
                    >
                      Next Step
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowModal(false);
                      setErrorMsg("");
                    }}
                    className="h-9 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-9 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition-colors whitespace-nowrap disabled:opacity-60 cursor-pointer"
                  >
                    {saving
                      ? "Saving..."
                      : editing
                      ? "Update Agency"
                      : "Save Agency"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-agency-title"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3
                  id="delete-agency-title"
                  className="text-sm font-bold text-slate-900"
                >
                  Delete Saved Agency?
                </h3>
                <p className="text-xs text-slate-600">
                  Are you sure you want to delete{" "}
                  <strong className="text-slate-900">
                    {confirmDelete.label ||
                      confirmDelete.billerCompany ||
                      confirmDelete.billerName}
                  </strong>
                  ? Existing raised invoices will not be affected, but this
                  profile will no longer appear in Raise Invoice pre-fill.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busyId === confirmDelete.id}
                onClick={() => setConfirmDelete(null)}
                className="h-9 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === confirmDelete.id}
                onClick={() => void handleConfirmDelete()}
                className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-xs whitespace-nowrap disabled:opacity-60 cursor-pointer"
              >
                {busyId === confirmDelete.id ? "Deleting..." : "Delete Agency"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
