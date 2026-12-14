"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWorkspaceSession } from "@/components/AppShell";
import { canWriteAllOnRoute, canWriteOnRoute } from "@/lib/rbac";
import type { HrRecordItem } from "@/components/HrRecordsManager";
import {
  ASSET_CATEGORIES,
  ASSET_CONDITIONS,
  appendAssetHistoryEntry,
  buildAssetMeta,
  computeAssetHistoryStats,
  getAssetConditionMeta,
  inferAssetCategory,
  parseAssetMeta,
  type AssetAcquisitionMode,
  type AssetCondition,
  type AssetHistoryEntry,
  type AssetHistoryEventType,
  type AssetHistoryStats,
  type AssetMetaData,
} from "@/lib/asset-register";
import {
  ArrowRight,
  Calendar,
  Clock,
  Download,
  Edit3,
  Eye,
  FileText,
  History,
  Image as ImageIcon,
  Laptop,
  PackageCheck,
  Plus,
  Receipt,
  Search,
  Trash2,
  Upload,
  UserCheck,
  Wrench,
  X,
} from "lucide-react";

interface EmployeeLite {
  id: string;
  empCode: string;
  name: string;
  department: string;
  designation?: string;
}

interface Props {
  onChanged?: () => void;
}

interface AssetFormState {
  title: string;
  acquisitionMode: AssetAcquisitionMode;
  condition: AssetCondition;
  assetCategory: string;
  assetTag: string;
  serialNumber: string;
  status: string;
  employeeId: string;
  purchaseDate: string;
  assignedDate: string;
  amount: string;
  vendorName: string;
  billNumber: string;
  billFileName: string;
  billMimeType: string;
  billFileDataUrl: string;
  notes: string;
}

interface BillPreviewState {
  assetTitle: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  billNumber?: string;
  vendorName?: string;
  docLabel?: string;
}

interface RepairFormState {
  date: string;
  summary: string;
  vendorName: string;
  cost: string;
  conditionAfter: AssetCondition;
  billFileName: string;
  billMimeType: string;
  billFileDataUrl: string;
  notes: string;
}

const HISTORY_EVENT_META: Record<
  AssetHistoryEventType,
  { label: string; badgeClass: string; dotClass: string }
> = {
  PURCHASED: {
    label: "Purchased",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dotClass: "bg-emerald-500",
  },
  ASSIGNED: {
    label: "Assigned",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
    dotClass: "bg-indigo-500",
  },
  RETURNED: {
    label: "Returned",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    dotClass: "bg-slate-500",
  },
  REPAIR: {
    label: "Repair",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500",
  },
  CONDITION_CHANGE: {
    label: "Condition",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
    dotClass: "bg-violet-500",
  },
};

const MAX_BILL_BYTES = 4 * 1024 * 1024; // 4 MB

const STATUS_OPTIONS = ["AVAILABLE", "ALLOCATED", "IN_PROGRESS", "CLOSED"];

const STATUS_BADGE: Record<string, string> = {
  AVAILABLE: "bg-teal-50 text-teal-700 border-teal-200",
  ALLOCATED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  IN_PROGRESS: "bg-amber-50 text-amber-700 border-amber-200",
  CLOSED: "bg-slate-100 text-slate-600 border-slate-200",
};

function isImageBill(mimeType: string, dataUrl: string): boolean {
  return (
    mimeType.toLowerCase().startsWith("image/") ||
    dataUrl.toLowerCase().startsWith("data:image/")
  );
}

function isPdfBill(mimeType: string, dataUrl: string): boolean {
  return (
    mimeType.toLowerCase().includes("pdf") ||
    dataUrl.toLowerCase().startsWith("data:application/pdf")
  );
}

export default function AssetRegisterPanel({ onChanged }: Props) {
  const { isFullAccess, moduleAccess, currentRouteAccess, formatDate } =
    useWorkspaceSession();

  const effectiveAccess =
    moduleAccess["assets:assets"] || moduleAccess.assets || currentRouteAccess;
  const canWrite =
    isFullAccess ||
    canWriteOnRoute(effectiveAccess) ||
    canWriteAllOnRoute(effectiveAccess);

  const [records, setRecords] = useState<HrRecordItem[]>([]);
  const [employees, setEmployees] = useState<EmployeeLite[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [conditionFilter, setConditionFilter] = useState<string>("ALL");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<HrRecordItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [approvalBanner, setApprovalBanner] = useState<string | null>(null);

  const [billPreview, setBillPreview] = useState<BillPreviewState | null>(null);
  const billInputRef = useRef<HTMLInputElement | null>(null);

  const [historyAssetId, setHistoryAssetId] = useState<string | null>(null);
  const [showRepairForm, setShowRepairForm] = useState(false);
  const [savingRepair, setSavingRepair] = useState(false);
  const [repairError, setRepairError] = useState<string | null>(null);
  const repairBillInputRef = useRef<HTMLInputElement | null>(null);

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const emptyRepairForm = useCallback(
    (): RepairFormState => ({
      date: today,
      summary: "",
      vendorName: "",
      cost: "",
      conditionAfter: "WORKING",
      billFileName: "",
      billMimeType: "",
      billFileDataUrl: "",
      notes: "",
    }),
    [today]
  );

  const [repairForm, setRepairForm] = useState<RepairFormState>(() =>
    emptyRepairForm()
  );

  const emptyForm = useCallback(
    (): AssetFormState => ({
      title: "",
      acquisitionMode: "PURCHASED",
      condition: "NEW",
      assetCategory: ASSET_CATEGORIES[0] || "Laptops & Workstations",
      assetTag: "",
      serialNumber: "",
      status: "AVAILABLE",
      employeeId: "",
      purchaseDate: today,
      assignedDate: "",
      amount: "",
      vendorName: "",
      billNumber: "",
      billFileName: "",
      billMimeType: "",
      billFileDataUrl: "",
      notes: "",
    }),
    [today]
  );

  const [form, setForm] = useState<AssetFormState>(() => emptyForm());

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [recRes, empRes] = await Promise.all([
        fetch("/api/hr-records?module=ASSETS&category=ASSET"),
        fetch("/api/attendance/employees"),
      ]);
      if (recRes.ok) {
        const d = await recRes.json();
        setRecords(d.records || []);
      }
      if (empRes.ok) {
        const d = await empRes.json();
        setEmployees(d.employees || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const enrichedRecords = useMemo(() => {
    return records.map((rec) => {
      const meta: AssetMetaData = parseAssetMeta(rec);
      const category = inferAssetCategory(
        rec.title,
        rec.subtitle,
        meta.assetCategory
      );
      const condMeta = getAssetConditionMeta(meta.condition);
      const stats: AssetHistoryStats = computeAssetHistoryStats(meta);
      return { rec, meta, category, condMeta, stats };
    });
  }, [records]);

  const historyAsset = useMemo(
    () =>
      historyAssetId
        ? enrichedRecords.find((item) => item.rec.id === historyAssetId) || null
        : null,
    [enrichedRecords, historyAssetId]
  );

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedRecords.filter(({ rec, meta, category }) => {
      if (conditionFilter !== "ALL" && meta.condition !== conditionFilter) {
        return false;
      }
      if (typeFilter !== "ALL" && meta.acquisitionMode !== typeFilter) {
        return false;
      }
      if (q) {
        const haystack = [
          rec.title,
          rec.subtitle || "",
          meta.assetTag,
          meta.serialNumber,
          meta.vendorName,
          meta.billNumber,
          category,
          meta.notes,
          rec.employee?.name || "",
          rec.employee?.empCode || "",
          rec.employee?.department || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedRecords, conditionFilter, typeFilter, search]);

  function openNewModal() {
    if (!canWrite) return;
    setEditing(null);
    setForm(emptyForm());
    setFormError(null);
    setShowModal(true);
  }

  function openEditModal(rec: HrRecordItem, meta: AssetMetaData) {
    if (!canWrite) return;
    setEditing(rec);
    setForm({
      title: rec.title,
      acquisitionMode: meta.acquisitionMode,
      condition: meta.condition,
      assetCategory: inferAssetCategory(
        rec.title,
        rec.subtitle,
        meta.assetCategory
      ),
      assetTag: meta.assetTag || "",
      serialNumber: meta.serialNumber || "",
      status: rec.status || "AVAILABLE",
      employeeId: rec.employeeId || "",
      purchaseDate: meta.purchaseDate || "",
      assignedDate: meta.assignedDate || "",
      amount:
        rec.amount !== null && rec.amount !== undefined
          ? String(rec.amount)
          : "",
      vendorName: meta.vendorName || "",
      billNumber: meta.billNumber || "",
      billFileName: meta.billFileName || "",
      billMimeType: meta.billMimeType || "",
      billFileDataUrl: meta.billFileDataUrl || "",
      notes: meta.notes || "",
    });
    setFormError(null);
    setShowModal(true);
  }

  function openHistoryModal(assetId: string) {
    setHistoryAssetId(assetId);
    setShowRepairForm(false);
    setRepairError(null);
    setRepairForm(emptyRepairForm());
  }

  function handleRepairBillUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const allowed = [
      "application/pdf",
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
    ];
    if (
      !allowed.includes(file.type.toLowerCase()) &&
      !/\.(pdf|jpe?g|png|webp)$/i.test(file.name)
    ) {
      setRepairError(
        "Unsupported file type. Please upload a PDF, JPG, PNG, or WEBP repair bill."
      );
      return;
    }

    if (file.size > MAX_BILL_BYTES) {
      setRepairError("Repair bill exceeds the 4 MB maximum file size limit.");
      return;
    }

    setRepairError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      setRepairForm((prev) => ({
        ...prev,
        billFileName: file.name,
        billMimeType:
          file.type ||
          (/\.pdf$/i.test(file.name) ? "application/pdf" : "image/png"),
        billFileDataUrl: dataUrl,
      }));
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveRepair(e: React.FormEvent) {
    e.preventDefault();
    if (!historyAsset || !canWrite) return;
    if (!repairForm.date) {
      setRepairError("Repair Date is required.");
      return;
    }
    if (!repairForm.summary.trim()) {
      setRepairError("Issue / Repair Summary is required.");
      return;
    }

    setSavingRepair(true);
    setRepairError(null);
    try {
      const { rec, meta, category } = historyAsset;
      const updatedHistory = appendAssetHistoryEntry(meta.history || [], {
        type: "REPAIR",
        date: repairForm.date,
        title: repairForm.summary.trim(),
        vendorName: repairForm.vendorName.trim() || undefined,
        cost: repairForm.cost !== "" ? Number(repairForm.cost) : null,
        conditionFrom: meta.condition,
        conditionTo: repairForm.conditionAfter,
        billFileName: repairForm.billFileName || undefined,
        billMimeType: repairForm.billMimeType || undefined,
        billFileDataUrl: repairForm.billFileDataUrl || undefined,
        notes: repairForm.notes.trim() || undefined,
      });

      const updatedMeta = buildAssetMeta({
        ...meta,
        condition: repairForm.conditionAfter,
        history: updatedHistory,
      });

      const condLabel = getAssetConditionMeta(repairForm.conditionAfter).label;
      const summaryParts = [meta.assetTag, category, condLabel].filter(Boolean);
      const nextSubtitle = summaryParts.join(" • ") || rec.subtitle || null;

      const payload = {
        module: "ASSETS",
        category: "ASSET",
        title: rec.title,
        subtitle: nextSubtitle,
        status: rec.status,
        employeeId: rec.employeeId || null,
        amount: rec.amount ?? null,
        date: rec.date || today,
        meta: updatedMeta,
      };

      const res = await fetch(`/api/hr-records/${rec.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setRepairError(data.error || "Failed to log repair entry.");
        return;
      }

      if (data.pendingApproval && data.message) {
        setApprovalBanner(data.message);
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      } else {
        // Immediately reflect updated record in local state
        setRecords((prev) =>
          prev.map((item) =>
            item.id === rec.id
              ? data.record
                ? { ...item, ...data.record }
                : {
                    ...item,
                    subtitle: nextSubtitle,
                    meta: updatedMeta as unknown as Record<string, unknown>,
                  }
              : item
          )
        );
      }

      setRepairForm(emptyRepairForm());
      setShowRepairForm(false);
      await loadData();
      onChanged?.();
    } finally {
      setSavingRepair(false);
    }
  }

  function handleModeSwitch(mode: AssetAcquisitionMode) {
    setForm((prev) => {
      const nextStatus =
        mode === "PURCHASED"
          ? prev.status === "ALLOCATED" || !editing
            ? "AVAILABLE"
            : prev.status
          : prev.status === "AVAILABLE" || !editing
            ? "ALLOCATED"
            : prev.status;

      return {
        ...prev,
        acquisitionMode: mode,
        status: nextStatus,
        purchaseDate:
          mode === "PURCHASED" && !prev.purchaseDate ? today : prev.purchaseDate,
        assignedDate:
          mode === "ASSIGNED" && !prev.assignedDate ? today : prev.assignedDate,
      };
    });
  }

  function handleBillUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const allowed = [
      "application/pdf",
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
    ];
    if (
      !allowed.includes(file.type.toLowerCase()) &&
      !/\.(pdf|jpe?g|png|webp)$/i.test(file.name)
    ) {
      setFormError(
        "Unsupported file type. Please upload a PDF, JPG, PNG, or WEBP purchase bill."
      );
      return;
    }

    if (file.size > MAX_BILL_BYTES) {
      setFormError("Purchase bill exceeds the 4 MB maximum file size limit.");
      return;
    }

    setFormError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      setForm((prev) => ({
        ...prev,
        billFileName: file.name,
        billMimeType:
          file.type ||
          (/\.pdf$/i.test(file.name) ? "application/pdf" : "image/png"),
        billFileDataUrl: dataUrl,
      }));
    };
    reader.readAsDataURL(file);
  }

  function clearBillAttachment() {
    setForm((prev) => ({
      ...prev,
      billFileName: "",
      billMimeType: "",
      billFileDataUrl: "",
    }));
  }

  function downloadBill(dataUrl: string, fileName: string) {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = fileName || "asset-purchase-bill";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormError("Asset Model / Name is required.");
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const condMeta = getAssetConditionMeta(form.condition);
      const summaryParts = [
        form.assetTag.trim(),
        form.assetCategory.trim(),
        condMeta.label,
      ].filter(Boolean);

      const resolveEmpName = (empId?: string | null, fallback?: string | null) => {
        if (!empId) return fallback || "";
        const found = employees.find((emp) => emp.id === empId);
        return found ? found.name : fallback || "";
      };

      const parsedAmount = form.amount !== "" ? Number(form.amount) : null;
      let nextHistory: AssetHistoryEntry[] = [];

      if (!editing) {
        if (form.acquisitionMode === "PURCHASED") {
          nextHistory = appendAssetHistoryEntry(nextHistory, {
            type: "PURCHASED",
            date: form.purchaseDate || today,
            title: form.vendorName.trim()
              ? `Purchased from ${form.vendorName.trim()}`
              : "Asset Purchased",
            vendorName: form.vendorName.trim() || undefined,
            billNumber: form.billNumber.trim() || undefined,
            cost: parsedAmount,
            conditionTo: form.condition,
            billFileName: form.billFileName || undefined,
            billMimeType: form.billMimeType || undefined,
            billFileDataUrl: form.billFileDataUrl || undefined,
            notes: form.notes.trim() || undefined,
          });
        } else {
          const empName = resolveEmpName(form.employeeId);
          nextHistory = appendAssetHistoryEntry(nextHistory, {
            type: "ASSIGNED",
            date: form.assignedDate || today,
            title: empName ? `Assigned to ${empName}` : "Asset Assigned",
            employeeId: form.employeeId || undefined,
            employeeName: empName || undefined,
            conditionTo: form.condition,
            notes: form.notes.trim() || undefined,
          });
        }
      } else {
        const prevMeta = parseAssetMeta(editing);
        nextHistory = [...(prevMeta.history || [])];
        const prevMode = prevMeta.acquisitionMode;
        const prevEmpId = editing.employeeId || "";
        const prevEmpName = resolveEmpName(prevEmpId, editing.employee?.name);
        const newEmpName = resolveEmpName(form.employeeId);

        if (
          form.acquisitionMode === "ASSIGNED" &&
          (prevMode !== "ASSIGNED" ||
            form.employeeId !== prevEmpId ||
            (form.assignedDate || "") !== (prevMeta.assignedDate || ""))
        ) {
          nextHistory = appendAssetHistoryEntry(nextHistory, {
            type: "ASSIGNED",
            date: form.assignedDate || today,
            title: newEmpName ? `Assigned to ${newEmpName}` : "Asset Assigned",
            employeeId: form.employeeId || undefined,
            employeeName: newEmpName || undefined,
            conditionTo: form.condition,
            notes: form.notes.trim() || undefined,
          });
        }

        if (prevMode === "ASSIGNED" && form.acquisitionMode === "PURCHASED") {
          nextHistory = appendAssetHistoryEntry(nextHistory, {
            type: "RETURNED",
            date: today,
            title: prevEmpName
              ? `Returned by ${prevEmpName}`
              : "Returned to Inventory",
            employeeId: prevEmpId || undefined,
            employeeName: prevEmpName || undefined,
            conditionTo: form.condition,
            notes: form.notes.trim() || undefined,
          });
        }

        if (
          form.acquisitionMode === "PURCHASED" &&
          ((form.purchaseDate && form.purchaseDate !== prevMeta.purchaseDate) ||
            (form.billFileDataUrl &&
              form.billFileDataUrl !== prevMeta.billFileDataUrl))
        ) {
          nextHistory = appendAssetHistoryEntry(nextHistory, {
            type: "PURCHASED",
            date: form.purchaseDate || today,
            title: form.vendorName.trim()
              ? `Purchased from ${form.vendorName.trim()}`
              : "Purchase Record Updated",
            vendorName: form.vendorName.trim() || undefined,
            billNumber: form.billNumber.trim() || undefined,
            cost: parsedAmount,
            billFileName: form.billFileName || undefined,
            billMimeType: form.billMimeType || undefined,
            billFileDataUrl: form.billFileDataUrl || undefined,
            notes: form.notes.trim() || undefined,
          });
        }

        if (form.condition !== prevMeta.condition) {
          const fromLabel = getAssetConditionMeta(prevMeta.condition).label;
          const toLabel = condMeta.label;
          nextHistory = appendAssetHistoryEntry(nextHistory, {
            type: "CONDITION_CHANGE",
            date: today,
            title: `Condition: ${fromLabel} → ${toLabel}`,
            conditionFrom: prevMeta.condition,
            conditionTo: form.condition,
            notes: form.notes.trim() || undefined,
          });
        }
      }

      const meta = buildAssetMeta({
        condition: form.condition,
        acquisitionMode: form.acquisitionMode,
        purchaseDate: form.purchaseDate,
        assignedDate:
          form.acquisitionMode === "ASSIGNED" ? form.assignedDate : "",
        assetTag: form.assetTag.trim(),
        serialNumber: form.serialNumber.trim(),
        assetCategory: form.assetCategory.trim(),
        vendorName: form.vendorName.trim(),
        billNumber: form.billNumber.trim(),
        billFileName: form.billFileName,
        billMimeType: form.billMimeType,
        billFileDataUrl: form.billFileDataUrl,
        notes: form.notes.trim(),
        history: nextHistory,
      });

      const payload = {
        module: "ASSETS",
        category: "ASSET",
        title: form.title.trim(),
        subtitle: summaryParts.join(" • ") || null,
        status: form.status,
        employeeId:
          form.acquisitionMode === "ASSIGNED"
            ? form.employeeId || null
            : null,
        amount: parsedAmount,
        date:
          (form.acquisitionMode === "ASSIGNED"
            ? form.assignedDate || form.purchaseDate
            : form.purchaseDate || form.assignedDate) || today,
        meta,
      };

      const url = editing ? `/api/hr-records/${editing.id}` : "/api/hr-records";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setFormError(data.error || "Failed to save asset record.");
        return;
      }

      setShowModal(false);
      if (data.pendingApproval && data.message) {
        setApprovalBanner(data.message);
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      } else {
        setApprovalBanner(null);
      }
      await loadData();
      onChanged?.();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(rec: HrRecordItem) {
    if (!canWrite) return;
    if (!confirm(`Delete asset "${rec.title}"? This action cannot be undone.`)) {
      return;
    }
    const res = await fetch(`/api/hr-records/${rec.id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      if (data.pendingApproval && data.message) {
        setApprovalBanner(data.message);
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      }
      await loadData();
      onChanged?.();
    }
  }

  const renderBillUploader = () => (
    <div className="space-y-2">
      <label className="block text-xs font-semibold text-slate-700">
        Upload Purchase Bill (PDF / JPG / PNG, max 4MB)
      </label>
      <input
        ref={billInputRef}
        type="file"
        accept=".pdf,image/jpeg,image/png,image/webp"
        onChange={handleBillUpload}
        className="hidden"
      />
      {form.billFileDataUrl ? (
        <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50">
          <div className="flex items-center gap-2.5 min-w-0">
            {isImageBill(form.billMimeType, form.billFileDataUrl) ? (
              <img
                src={form.billFileDataUrl}
                alt="Bill thumbnail"
                className="w-10 h-10 rounded-lg object-cover border border-indigo-200 shrink-0 bg-white"
              />
            ) : (
              <div className="w-10 h-10 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800 truncate">
                {form.billFileName || "Purchase Bill"}
              </div>
              <div className="text-[11px] text-slate-500">
                {isPdfBill(form.billMimeType, form.billFileDataUrl)
                  ? "PDF Document"
                  : "Image Attachment"}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-ro-keep="true"
              onClick={() =>
                setBillPreview({
                  assetTitle: form.title || "Draft Asset",
                  fileName: form.billFileName || "purchase-bill",
                  mimeType: form.billMimeType,
                  dataUrl: form.billFileDataUrl,
                  billNumber: form.billNumber,
                  vendorName: form.vendorName,
                })
              }
              className="h-8 px-2.5 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview</span>
            </button>
            <button
              type="button"
              onClick={() => billInputRef.current?.click()}
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              Replace
            </button>
            <button
              type="button"
              onClick={clearBillAttachment}
              className="h-8 px-2 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              title="Remove bill"
            >
              <X className="w-3.5 h-3.5" />
              <span>Remove</span>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => billInputRef.current?.click()}
          className="w-full py-3 px-4 rounded-xl border border-dashed border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/30 transition flex items-center justify-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer"
        >
          <Upload className="w-4 h-4 text-indigo-600" />
          <span>Choose Purchase Bill (PDF, JPG, PNG — up to 4 MB)</span>
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-3">
      {approvalBanner && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-center gap-2 font-medium">
            <Clock className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{approvalBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setApprovalBanner(null)}
            className="text-amber-700 hover:text-amber-950 font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-slate-900 text-base">
              Company Asset Register
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Track hardware condition, Purchased vs Assigned lifecycle dates,
              custodians &amp; purchase bills
            </p>
          </div>

          {canWrite && (
            <button
              type="button"
              onClick={openNewModal}
              className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Register New Asset</span>
            </button>
          )}
        </div>

        {/* Filters */}
        <div className="px-6 py-3 bg-slate-50/60 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search model, serial, tag, vendor, employee..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by Condition"
              value={conditionFilter}
              onChange={(e) => setConditionFilter(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
            >
              <option value="ALL">All Conditions</option>
              {ASSET_CONDITIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
            >
              <option value="ALL">All Types</option>
              <option value="PURCHASED">Purchased</option>
              <option value="ASSIGNED">Assigned</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-5 min-w-[220px]">
                  Asset Model &amp; Serial / Tag
                </th>
                <th className="py-3 px-4 whitespace-nowrap">Condition</th>
                <th className="py-3 px-4 min-w-[170px]">
                  Tracking &amp; Status
                </th>
                <th className="py-3 px-4 min-w-[165px]">Lifecycle Dates</th>
                <th className="py-3 px-4 min-w-[140px]">Value &amp; Bill</th>
                <th className="py-3 px-5 text-right whitespace-nowrap">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-12 text-center text-xs text-slate-400"
                  >
                    Loading company asset register...
                  </td>
                </tr>
              ) : filteredRecords.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-12 text-center space-y-2"
                  >
                    <Laptop className="w-8 h-8 text-slate-300 mx-auto" />
                    <div className="text-xs font-semibold text-slate-600">
                      {records.length === 0
                        ? "No assets registered yet"
                        : "No assets match your current filters"}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {records.length === 0
                        ? "Click Register New Asset to log purchased or assigned hardware."
                        : "Try clearing search, condition, or type filters."}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredRecords.map(({ rec, meta, category, condMeta, stats }) => {
                  const statusClass =
                    STATUS_BADGE[rec.status] ||
                    "bg-slate-100 text-slate-600 border-slate-200";
                  const isAssignedMode = meta.acquisitionMode === "ASSIGNED";

                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-slate-50/70 transition align-top"
                    >
                      {/* Model & Serial / Tag */}
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-slate-900 text-sm leading-snug">
                          {rec.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100">
                            {category}
                          </span>
                          {meta.assetTag && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-100 text-slate-700">
                              Tag: {meta.assetTag}
                            </span>
                          )}
                          {meta.serialNumber && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono text-slate-600 bg-slate-50 border border-slate-200/70">
                              S/N: {meta.serialNumber}
                            </span>
                          )}
                        </div>
                        {(meta.vendorName || meta.billNumber) && (
                          <div className="text-[11px] text-slate-500 mt-1">
                            {[
                              meta.vendorName ? `Vendor: ${meta.vendorName}` : "",
                              meta.billNumber ? `Bill #${meta.billNumber}` : "",
                            ]
                              .filter(Boolean)
                              .join(" • ")}
                          </div>
                        )}
                        {(stats.assignedCount > 0 || stats.repairCount > 0) && (
                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                            {stats.assignedCount > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50/80 text-indigo-700 border border-indigo-200/80 whitespace-nowrap">
                                <UserCheck className="w-2.5 h-2.5" />
                                <span>Assigned {stats.assignedCount}×</span>
                              </span>
                            )}
                            {stats.repairCount > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/80 whitespace-nowrap">
                                <Wrench className="w-2.5 h-2.5" />
                                <span>
                                  Repaired {stats.repairCount}×
                                  {stats.totalRepairCost > 0
                                    ? ` · ₹${stats.totalRepairCost.toLocaleString("en-IN")}`
                                    : ""}
                                </span>
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Condition Badge */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold whitespace-nowrap ${condMeta.badgeClass}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${condMeta.dotClass}`}
                          />
                          <span>{condMeta.label}</span>
                        </span>
                      </td>

                      {/* Tracking / Status */}
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide whitespace-nowrap ${
                              isAssignedMode
                                ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}
                          >
                            {isAssignedMode ? (
                              <UserCheck className="w-3 h-3" />
                            ) : (
                              <PackageCheck className="w-3 h-3" />
                            )}
                            <span>
                              {isAssignedMode ? "Assigned" : "Purchased"}
                            </span>
                          </span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide whitespace-nowrap ${statusClass}`}
                          >
                            {rec.status.replace(/_/g, " ")}
                          </span>
                        </div>
                        {rec.employee ? (
                          <div className="mt-1.5 text-xs font-medium text-slate-800">
                            {rec.employee.name}
                            <span className="text-[11px] text-slate-400 font-normal ml-1">
                              ({rec.employee.empCode})
                            </span>
                          </div>
                        ) : (
                          <div className="mt-1.5 text-[11px] text-slate-400">
                            {isAssignedMode
                              ? "Custodian not linked"
                              : "In company inventory"}
                          </div>
                        )}
                      </td>

                      {/* Lifecycle Dates */}
                      <td className="py-3.5 px-4 text-xs text-slate-700 space-y-1 whitespace-nowrap">
                        {meta.purchaseDate && (
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span className="text-slate-500">Purchased:</span>
                            <span className="font-semibold text-slate-800">
                              {formatDate(meta.purchaseDate)}
                            </span>
                          </div>
                        )}
                        {meta.assignedDate && (
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            <span className="text-slate-500">Assigned:</span>
                            <span className="font-semibold text-slate-800">
                              {formatDate(meta.assignedDate)}
                            </span>
                          </div>
                        )}
                        {!meta.purchaseDate && !meta.assignedDate && (
                          <div className="text-slate-400">
                            {rec.date ? formatDate(rec.date) : "—"}
                          </div>
                        )}
                      </td>

                      {/* Value & Bill */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="text-xs font-bold text-slate-900">
                          {rec.amount !== null && rec.amount !== undefined
                            ? `₹${Number(rec.amount).toLocaleString("en-IN")}`
                            : "—"}
                        </div>
                        {meta.billFileDataUrl ? (
                          <button
                            type="button"
                            data-ro-keep="true"
                            onClick={() =>
                              setBillPreview({
                                assetTitle: rec.title,
                                fileName:
                                  meta.billFileName || "asset-purchase-bill",
                                mimeType: meta.billMimeType,
                                dataUrl: meta.billFileDataUrl,
                                billNumber: meta.billNumber,
                                vendorName: meta.vendorName,
                              })
                            }
                            className="mt-1.5 h-7 px-2.5 rounded-lg border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition"
                          >
                            <Receipt className="w-3 h-3" />
                            <span>View Bill</span>
                          </button>
                        ) : (
                          <div className="mt-1 text-[11px] text-slate-400">
                            No bill attached
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            data-ro-keep="true"
                            onClick={() => openHistoryModal(rec.id)}
                            className="h-8 px-2.5 rounded-lg border border-indigo-200 bg-indigo-50/60 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition"
                          >
                            <History className="w-3.5 h-3.5" />
                            <span>History</span>
                          </button>
                          {canWrite && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(rec, meta)}
                                className="h-8 px-2.5 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/60 text-slate-700 hover:text-indigo-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(rec)}
                                className="h-8 px-2.5 rounded-lg border border-rose-200/80 hover:bg-rose-50 text-rose-600 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Register / Edit Asset Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editing ? "Edit Asset Record" : "Register New Asset"}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Set hardware condition, lifecycle mode (Purchased or Assigned),
                  dates &amp; purchase bill
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="w-8 h-8 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSave}
              className="p-6 space-y-5 overflow-y-auto flex-1"
            >
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                  {formError}
                </div>
              )}

              {/* Mode Switcher */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Asset Lifecycle Mode *
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => handleModeSwitch("PURCHASED")}
                    className={`h-9 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition cursor-pointer ${
                      form.acquisitionMode === "PURCHASED"
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <PackageCheck className="w-4 h-4" />
                    <span>Purchased</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeSwitch("ASSIGNED")}
                    className={`h-9 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition cursor-pointer ${
                      form.acquisitionMode === "ASSIGNED"
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>Assigned</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  {form.acquisitionMode === "PURCHASED"
                    ? "Track newly procured company inventory with purchase date, vendor, book value & purchase bill (defaults to Available)."
                    : "Track hardware issued to an employee with custodian & assigned date (defaults to Allocated). Existing purchase & bill records are preserved automatically."}
                </p>
              </div>

              {/* Core Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Asset Model / Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder='e.g. MacBook Pro 14" M3 / Dell UltraSharp 27"'
                    value={form.title}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, title: e.target.value }))
                    }
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Condition *
                  </label>
                  <select
                    value={form.condition}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        condition: e.target.value as AssetCondition,
                      }))
                    }
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                  >
                    {ASSET_CONDITIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Asset Category
                  </label>
                  <select
                    value={form.assetCategory}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        assetCategory: e.target.value,
                      }))
                    }
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                  >
                    {ASSET_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Asset Tag
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. AST-LTP-042"
                    value={form.assetTag}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, assetTag: e.target.value }))
                    }
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Serial Number
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. C02X1234ABCD"
                    value={form.serialNumber}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        serialNumber: e.target.value,
                      }))
                    }
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, status: e.target.value }))
                    }
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st.replace(/_/g, " ")}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Mode-Specific Fields */}
              {form.acquisitionMode === "PURCHASED" ? (
                <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-4">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Receipt className="w-4 h-4 text-indigo-600" />
                    <span>Purchase &amp; Bill Details</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Purchase Date
                      </label>
                      <input
                        type="date"
                        value={form.purchaseDate}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            purchaseDate: e.target.value,
                          }))
                        }
                        className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Purchase Value (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="e.g. 145000"
                        value={form.amount}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            amount: e.target.value,
                          }))
                        }
                        className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Vendor Name
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Apple Authorized Reseller / Croma"
                        value={form.vendorName}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            vendorName: e.target.value,
                          }))
                        }
                        className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Bill / Invoice No
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. INV-2026-0891"
                        value={form.billNumber}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            billNumber: e.target.value,
                          }))
                        }
                        className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                      />
                    </div>
                  </div>
                  {renderBillUploader()}
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-indigo-50/40 border border-indigo-200/70 space-y-4">
                  <div className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-indigo-600" />
                    <span>Employee Assignment Details</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Assigned Employee
                      </label>
                      <select
                        value={form.employeeId}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            employeeId: e.target.value,
                          }))
                        }
                        className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                      >
                        <option value="">— Select Employee —</option>
                        {employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name} ({emp.empCode} • {emp.department})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Assigned Date
                      </label>
                      <input
                        type="date"
                        value={form.assignedDate}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            assignedDate: e.target.value,
                          }))
                        }
                        className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Notes */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Notes / Remarks
                </label>
                <textarea
                  rows={2}
                  placeholder="Warranty period, accessories included, repair history or handover notes..."
                  value={form.notes}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="h-9 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap cursor-pointer transition"
                >
                  {saving
                    ? "Saving..."
                    : editing
                      ? "Save Changes"
                      : "Register Asset"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Asset Lifecycle & Repair History Modal */}
      {historyAsset && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden my-auto">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 truncate">
                    {historyAsset.rec.title}
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${historyAsset.condMeta.badgeClass}`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${historyAsset.condMeta.dotClass}`}
                    />
                    <span>{historyAsset.condMeta.label}</span>
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {[
                    "Asset Lifecycle & Repair History",
                    historyAsset.meta.assetTag
                      ? `Tag: ${historyAsset.meta.assetTag}`
                      : "",
                    historyAsset.meta.serialNumber
                      ? `S/N: ${historyAsset.meta.serialNumber}`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" • ")}
                </p>
              </div>
              <button
                type="button"
                data-ro-keep="true"
                onClick={() => setHistoryAssetId(null)}
                className="w-8 h-8 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-500 shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto flex-1">
              {/* Summary Strip (4 cards) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Purchased On
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    {historyAsset.stats.purchasedDate ||
                    historyAsset.meta.purchaseDate
                      ? formatDate(
                          historyAsset.stats.purchasedDate ||
                            historyAsset.meta.purchaseDate
                        )
                      : "Not recorded"}
                  </div>
                  {historyAsset.meta.billFileDataUrl && (
                    <button
                      type="button"
                      data-ro-keep="true"
                      onClick={() =>
                        setBillPreview({
                          assetTitle: historyAsset.rec.title,
                          fileName:
                            historyAsset.meta.billFileName ||
                            "asset-purchase-bill",
                          mimeType: historyAsset.meta.billMimeType,
                          dataUrl: historyAsset.meta.billFileDataUrl,
                          billNumber: historyAsset.meta.billNumber,
                          vendorName: historyAsset.meta.vendorName,
                          docLabel: "Purchase Bill",
                        })
                      }
                      className="mt-1 h-7 px-2 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition"
                    >
                      <Receipt className="w-3 h-3" />
                      <span>View Purchase Bill</span>
                    </button>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-indigo-50/50 border border-indigo-200/70 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700/80">
                    Times Assigned
                  </div>
                  <div className="text-xl font-extrabold text-indigo-900">
                    {historyAsset.stats.assignedCount}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/70 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-800/80">
                    Times Repaired
                  </div>
                  <div className="text-xl font-extrabold text-amber-900">
                    {historyAsset.stats.repairCount}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Total Repair Cost
                  </div>
                  <div className="text-xl font-extrabold text-slate-900">
                    ₹{historyAsset.stats.totalRepairCost.toLocaleString("en-IN")}
                  </div>
                </div>
              </div>

              {/* + Log Repair / Service Action & Collapsible Form */}
              {canWrite && (
                <div className="rounded-2xl border border-slate-200/80 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50/80 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                      <Wrench className="w-4 h-4 text-indigo-600" />
                      <span>Repair &amp; Service Log</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowRepairForm((prev) => !prev);
                        setRepairError(null);
                      }}
                      className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition"
                    >
                      {showRepairForm ? (
                        <>
                          <X className="w-3.5 h-3.5" />
                          <span>Close Form</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          <span>+ Log Repair / Service</span>
                        </>
                      )}
                    </button>
                  </div>

                  {showRepairForm && (
                    <form
                      onSubmit={handleSaveRepair}
                      className="p-4 bg-white border-t border-slate-100 space-y-4"
                    >
                      {repairError && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                          {repairError}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Repair Date *
                          </label>
                          <input
                            type="date"
                            required
                            value={repairForm.date}
                            onChange={(e) =>
                              setRepairForm((prev) => ({
                                ...prev,
                                date: e.target.value,
                              }))
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Condition After Repair
                          </label>
                          <select
                            value={repairForm.conditionAfter}
                            onChange={(e) =>
                              setRepairForm((prev) => ({
                                ...prev,
                                conditionAfter: e.target
                                  .value as AssetCondition,
                              }))
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                          >
                            {ASSET_CONDITIONS.map((c) => (
                              <option key={c.value} value={c.value}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Issue / Repair Summary *
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. Battery replacement & thermal paste service"
                            value={repairForm.summary}
                            onChange={(e) =>
                              setRepairForm((prev) => ({
                                ...prev,
                                summary: e.target.value,
                              }))
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Service Center / Vendor
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Apple Authorized Service Center"
                            value={repairForm.vendorName}
                            onChange={(e) =>
                              setRepairForm((prev) => ({
                                ...prev,
                                vendorName: e.target.value,
                              }))
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Repair Cost (₹)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="e.g. 6500"
                            value={repairForm.cost}
                            onChange={(e) =>
                              setRepairForm((prev) => ({
                                ...prev,
                                cost: e.target.value,
                              }))
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Notes / Remarks
                          </label>
                          <textarea
                            rows={2}
                            placeholder="Parts replaced, warranty claim reference, technician notes..."
                            value={repairForm.notes}
                            onChange={(e) =>
                              setRepairForm((prev) => ({
                                ...prev,
                                notes: e.target.value,
                              }))
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                          />
                        </div>
                      </div>

                      {/* Repair Bill / Voucher Uploader */}
                      <div className="space-y-2">
                        <label className="block text-xs font-semibold text-slate-700">
                          Upload Repair Bill / Voucher (PDF / JPG / PNG, max
                          4MB)
                        </label>
                        <input
                          ref={repairBillInputRef}
                          type="file"
                          accept=".pdf,image/jpeg,image/png,image/webp"
                          onChange={handleRepairBillUpload}
                          className="hidden"
                        />
                        {repairForm.billFileDataUrl ? (
                          <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {isImageBill(
                                repairForm.billMimeType,
                                repairForm.billFileDataUrl
                              ) ? (
                                <img
                                  src={repairForm.billFileDataUrl}
                                  alt="Repair bill thumbnail"
                                  className="w-10 h-10 rounded-lg object-cover border border-indigo-200 shrink-0 bg-white"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                                  <FileText className="w-5 h-5" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-800 truncate">
                                  {repairForm.billFileName || "Repair Voucher"}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {isPdfBill(
                                    repairForm.billMimeType,
                                    repairForm.billFileDataUrl
                                  )
                                    ? "PDF Document"
                                    : "Image Attachment"}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                data-ro-keep="true"
                                onClick={() =>
                                  setBillPreview({
                                    assetTitle: historyAsset.rec.title,
                                    fileName:
                                      repairForm.billFileName ||
                                      "repair-voucher",
                                    mimeType: repairForm.billMimeType,
                                    dataUrl: repairForm.billFileDataUrl,
                                    vendorName: repairForm.vendorName,
                                    docLabel: "Repair Bill / Voucher",
                                  })
                                }
                                className="h-8 px-2.5 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Preview</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setRepairForm((prev) => ({
                                    ...prev,
                                    billFileName: "",
                                    billMimeType: "",
                                    billFileDataUrl: "",
                                  }))
                                }
                                className="h-8 px-2 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Remove</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => repairBillInputRef.current?.click()}
                            className="w-full py-2.5 px-4 rounded-xl border border-dashed border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/30 transition flex items-center justify-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer"
                          >
                            <Upload className="w-4 h-4 text-indigo-600" />
                            <span>
                              Choose Repair Bill / Voucher (PDF, JPG, PNG — up
                              to 4 MB)
                            </span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => setShowRepairForm(false)}
                          className="h-9 px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingRepair}
                          className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap cursor-pointer transition"
                        >
                          {savingRepair ? "Saving..." : "Save Repair Entry"}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Chronological Timeline (newest first) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Lifecycle Timeline ({historyAsset.meta.history.length})
                  </h4>
                  <span className="text-[11px] text-slate-400">
                    Newest first
                  </span>
                </div>

                {historyAsset.meta.history.length === 0 ? (
                  <div className="py-10 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50">
                    <History className="w-7 h-7 text-slate-300 mx-auto" />
                    <div className="text-xs font-semibold text-slate-600 mt-2">
                      No lifecycle events recorded yet
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Assignments, returns, condition updates &amp; repairs will
                      appear here automatically.
                    </p>
                  </div>
                ) : (
                  <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
                    {historyAsset.meta.history.map((entry) => {
                      const evMeta =
                        HISTORY_EVENT_META[entry.type] ||
                        HISTORY_EVENT_META.CONDITION_CHANGE;
                      const fromCond = entry.conditionFrom
                        ? getAssetConditionMeta(entry.conditionFrom)
                        : null;
                      const toCond = entry.conditionTo
                        ? getAssetConditionMeta(entry.conditionTo)
                        : null;

                      return (
                        <div
                          key={entry.id}
                          className="relative p-3.5 rounded-xl border border-slate-200/80 bg-white shadow-2xs space-y-2"
                        >
                          <span
                            className={`absolute -left-[18px] top-4 w-2.5 h-2.5 rounded-full ring-4 ring-white ${evMeta.dotClass}`}
                          />

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide whitespace-nowrap ${evMeta.badgeClass}`}
                              >
                                {evMeta.label}
                              </span>
                              <span className="text-xs font-bold text-slate-900">
                                {entry.title}
                              </span>
                            </div>
                            <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">
                              {entry.date ? formatDate(entry.date) : "—"}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                            {entry.employeeName && (
                              <span>
                                <span className="text-slate-400">
                                  Employee:
                                </span>{" "}
                                <span className="font-semibold text-slate-800">
                                  {entry.employeeName}
                                </span>
                              </span>
                            )}
                            {entry.vendorName && (
                              <span>
                                <span className="text-slate-400">Vendor:</span>{" "}
                                <span className="font-semibold text-slate-800">
                                  {entry.vendorName}
                                </span>
                              </span>
                            )}
                            {entry.billNumber && (
                              <span>
                                <span className="text-slate-400">Bill #:</span>{" "}
                                <span className="font-mono font-semibold text-slate-800">
                                  {entry.billNumber}
                                </span>
                              </span>
                            )}
                            {entry.cost !== null &&
                              entry.cost !== undefined &&
                              Number(entry.cost) > 0 && (
                                <span className="font-bold text-slate-900">
                                  ₹{Number(entry.cost).toLocaleString("en-IN")}
                                </span>
                              )}
                          </div>

                          {(fromCond || toCond) && (
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              {fromCond && (
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full border font-semibold ${fromCond.badgeClass}`}
                                >
                                  {fromCond.label}
                                </span>
                              )}
                              {fromCond && toCond && (
                                <ArrowRight className="w-3 h-3 text-slate-400" />
                              )}
                              {toCond && (
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full border font-semibold ${toCond.badgeClass}`}
                                >
                                  {toCond.label}
                                </span>
                              )}
                            </div>
                          )}

                          {entry.notes && (
                            <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
                              {entry.notes}
                            </p>
                          )}

                          {entry.billFileDataUrl && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                data-ro-keep="true"
                                onClick={() =>
                                  setBillPreview({
                                    assetTitle: historyAsset.rec.title,
                                    fileName:
                                      entry.billFileName ||
                                      (entry.type === "REPAIR"
                                        ? "repair-voucher"
                                        : "purchase-bill"),
                                    mimeType: entry.billMimeType || "",
                                    dataUrl: entry.billFileDataUrl || "",
                                    billNumber: entry.billNumber,
                                    vendorName: entry.vendorName,
                                    docLabel:
                                      entry.type === "REPAIR"
                                        ? "Repair Bill / Voucher"
                                        : "Purchase Bill",
                                  })
                                }
                                className="h-7 px-2.5 rounded-lg border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition"
                              >
                                <Eye className="w-3 h-3" />
                                <span>View Bill / Voucher</span>
                              </button>
                              <button
                                type="button"
                                data-ro-keep="true"
                                onClick={() =>
                                  downloadBill(
                                    entry.billFileDataUrl || "",
                                    entry.billFileName || "asset-document"
                                  )
                                }
                                className="h-7 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition"
                              >
                                <Download className="w-3 h-3" />
                                <span>Download</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bill Preview Modal */}
      {billPreview && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  {isImageBill(billPreview.mimeType, billPreview.dataUrl) ? (
                    <ImageIcon className="w-4 h-4" />
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-slate-900 truncate">
                    {billPreview.assetTitle} —{" "}
                    {billPreview.docLabel || "Purchase Bill"}
                  </h4>
                  <p className="text-[11px] text-slate-500 truncate">
                    {[
                      billPreview.fileName,
                      billPreview.vendorName
                        ? `Vendor: ${billPreview.vendorName}`
                        : "",
                      billPreview.billNumber
                        ? `Bill #${billPreview.billNumber}`
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" • ")}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() =>
                    downloadBill(billPreview.dataUrl, billPreview.fileName)
                  }
                  className="h-9 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Bill</span>
                </button>
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() => setBillPreview(null)}
                  className="h-9 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="p-4 bg-slate-100/70 flex-1 overflow-auto flex items-center justify-center min-h-[400px]">
              {isImageBill(billPreview.mimeType, billPreview.dataUrl) ? (
                <img
                  src={billPreview.dataUrl}
                  alt={billPreview.fileName}
                  className="max-w-full max-h-[70vh] rounded-xl border border-slate-200 bg-white shadow-xs object-contain"
                />
              ) : isPdfBill(billPreview.mimeType, billPreview.dataUrl) ? (
                <iframe
                  src={billPreview.dataUrl}
                  title={billPreview.fileName}
                  className="w-full h-[70vh] rounded-xl border border-slate-200 bg-white"
                />
              ) : (
                <div className="text-center space-y-3 py-10">
                  <FileText className="w-10 h-10 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-600">
                    Inline preview is not available for this file type.
                  </p>
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() =>
                      downloadBill(billPreview.dataUrl, billPreview.fileName)
                    }
                    className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Bill</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
