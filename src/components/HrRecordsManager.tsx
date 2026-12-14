"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWorkspaceSession } from "@/components/AppShell";
import {
  canWriteAllOnRoute,
  canWriteOnRoute,
  isReadOnlyAccess,
  isRequestableHrCategory,
} from "@/lib/rbac";
import InfoTooltip from "@/components/InfoTooltip";
import { downloadCsvFile } from "@/lib/csv-utils";
import {
  Ban,
  Check,
  Clock,
  Download,
  Edit3,
  FileSpreadsheet,
  Layers,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";

export interface HrRecordItem {
  id: string;
  module: string;
  category: string;
  title: string;
  subtitle: string | null;
  status: string;
  employeeId: string | null;
  employee?: {
    id: string;
    empCode: string;
    name: string;
    department: string;
    designation: string;
  } | null;
  amount: number | null;
  date: string | null;
  endDate: string | null;
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface HrSubTabConfig {
  category: string;
  label: string;
  heading?: string;
  description?: string;
  employeeDescription?: string;
  addButtonLabel?: string;
  titleLabel?: string;
  subtitleLabel?: string;
  showEmployee?: boolean;
  amountLabel?: string;
  amountPrefix?: string;
  amountSuffix?: string;
  showDate?: boolean;
  dateLabel?: string;
  showEndDate?: boolean;
  endDateLabel?: string;
  statusOptions?: string[];
  defaultStatus?: string;
  enableApproveReject?: boolean;
  allowRequest?: boolean;
}

interface EmployeeLite {
  id: string;
  empCode: string;
  name: string;
  department: string;
}

interface Props {
  moduleName: string;
  category: string;
  subTabs?: HrSubTabConfig[];
  heading: string;
  description: string;
  employeeDescription?: string;
  addButtonLabel: string;
  titleLabel?: string;
  subtitleLabel?: string;
  showEmployee?: boolean;
  amountLabel?: string;
  amountPrefix?: string;
  amountSuffix?: string;
  showDate?: boolean;
  dateLabel?: string;
  showEndDate?: boolean;
  endDateLabel?: string;
  statusOptions?: string[];
  defaultStatus?: string;
  enableApproveReject?: boolean;
  enableReturnAction?: boolean;
  hideImportExport?: boolean;
  createOnly?: boolean;
  allowRequest?: boolean;
  onChanged?: () => void;
}

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-700 border-emerald-200",
  APPROVED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  COMPLETED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  HIRED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  PUBLISHED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  OPEN: "bg-indigo-50 text-indigo-700 border-indigo-200",
  ALLOCATED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  ASSIGNED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  DEDUCTED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  SHORTLISTED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  NEW_REGIME: "bg-indigo-50 text-indigo-700 border-indigo-200",
  OLD_REGIME: "bg-violet-50 text-violet-700 border-violet-200",
  OFFER: "bg-violet-50 text-violet-700 border-violet-200",
  INTERVIEW: "bg-cyan-50 text-cyan-700 border-cyan-200",
  SCHEDULED: "bg-cyan-50 text-cyan-700 border-cyan-200",
  IN_PROGRESS: "bg-amber-50 text-amber-700 border-amber-200",
  PENDING: "bg-amber-50 text-amber-700 border-amber-200",
  SCREENING: "bg-amber-50 text-amber-700 border-amber-200",
  NOTICE_PERIOD: "bg-amber-50 text-amber-700 border-amber-200",
  AVAILABLE: "bg-teal-50 text-teal-700 border-teal-200",
  REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
  CLOSED: "bg-slate-100 text-slate-600 border-slate-200",
  RETURNED: "bg-slate-100 text-slate-700 border-slate-200",
};

export default function HrRecordsManager({
  moduleName,
  category,
  subTabs,
  heading,
  description,
  employeeDescription,
  addButtonLabel,
  titleLabel = "Title / Name",
  subtitleLabel = "Details / Notes",
  showEmployee = true,
  amountLabel,
  amountPrefix = "",
  amountSuffix = "",
  showDate = true,
  dateLabel = "Date",
  showEndDate = false,
  endDateLabel = "End Date",
  statusOptions = ["PENDING", "APPROVED", "REJECTED", "ACTIVE", "CLOSED"],
  defaultStatus = "ACTIVE",
  enableApproveReject = false,
  enableReturnAction = false,
  hideImportExport = false,
  createOnly = false,
  allowRequest,
  onChanged,
}: Props) {
  const { user, isFullAccess, currentRouteAccess } = useWorkspaceSession();
  const isReadOnly =
    isReadOnlyAccess(currentRouteAccess) || currentRouteAccess === "NONE";
  const isRequestOnly = currentRouteAccess === "REQUEST";
  const canFullWrite = canWriteOnRoute(currentRouteAccess);
  const canDirectWriteAll =
    isFullAccess || canWriteAllOnRoute(currentRouteAccess);
  const isSelfRequestMode = !canDirectWriteAll;
  const showImportExport = canDirectWriteAll && !hideImportExport;
  const showRowMutations = canFullWrite && !createOnly;

  const visibleSubTabs = useMemo(() => {
    if (!subTabs || subTabs.length === 0) return undefined;
    if (!isRequestOnly) return subTabs;
    const reqTabs = subTabs.filter(
      (t) => t.allowRequest ?? isRequestableHrCategory(t.category)
    );
    return reqTabs.length > 0 ? reqTabs : subTabs;
  }, [subTabs, isRequestOnly]);

  const [activeSubCat, setActiveSubCat] = useState<string>(
    visibleSubTabs?.[0]?.category || category
  );
  const [approvalBanner, setApprovalBanner] = useState<string | null>(null);

  // Sync activeSubCat if parent category prop or visibleSubTabs changes
  useEffect(() => {
    if (visibleSubTabs && visibleSubTabs.length > 0) {
      if (!visibleSubTabs.some((t) => t.category === activeSubCat)) {
        setActiveSubCat(visibleSubTabs[0].category);
      }
    } else {
      setActiveSubCat(category);
    }
  }, [category, visibleSubTabs, activeSubCat]);

  const activeSubCfg = useMemo(
    () => visibleSubTabs?.find((t) => t.category === activeSubCat),
    [visibleSubTabs, activeSubCat]
  );

  const effCategory = activeSubCfg?.category || category;
  const effHeading = activeSubCfg?.heading || heading;
  const effDesc =
    !canDirectWriteAll &&
    (activeSubCfg?.employeeDescription || employeeDescription)
      ? (activeSubCfg?.employeeDescription || employeeDescription)!
      : activeSubCfg?.description || description;
  const rawAddLabel = activeSubCfg?.addButtonLabel || addButtonLabel;
  const isActiveCatRequestable =
    activeSubCfg?.allowRequest ??
    allowRequest ??
    isRequestableHrCategory(effCategory);
  const canCreate = canFullWrite || (isRequestOnly && isActiveCatRequestable);
  const effAddLabel =
    isRequestOnly && !/request/i.test(rawAddLabel)
      ? rawAddLabel.replace(/^(Add|Create|Record|Initiate)\s+/i, "Request ")
      : rawAddLabel;
  const effTitleLabel = activeSubCfg?.titleLabel || titleLabel;
  const effSubtitleLabel = activeSubCfg?.subtitleLabel || subtitleLabel;
  const effShowEmployee =
    activeSubCfg?.showEmployee !== undefined
      ? activeSubCfg.showEmployee
      : showEmployee;
  const effAmountLabel =
    activeSubCfg !== undefined && "amountLabel" in activeSubCfg
      ? activeSubCfg.amountLabel
      : amountLabel;
  const effAmountPrefix = activeSubCfg?.amountPrefix ?? amountPrefix;
  const effAmountSuffix = activeSubCfg?.amountSuffix ?? amountSuffix;
  const effShowDate =
    activeSubCfg?.showDate !== undefined ? activeSubCfg.showDate : showDate;
  const effDateLabel = activeSubCfg?.dateLabel || dateLabel;
  const effShowEndDate =
    activeSubCfg?.showEndDate !== undefined
      ? activeSubCfg.showEndDate
      : showEndDate;
  const effEndDateLabel = activeSubCfg?.endDateLabel || endDateLabel;
  const effStatusOptions = activeSubCfg?.statusOptions || statusOptions;
  const effDefaultStatus = activeSubCfg?.defaultStatus || defaultStatus;
  const effEnableApprove =
    canDirectWriteAll &&
    (activeSubCfg?.enableApproveReject !== undefined
      ? activeSubCfg.enableApproveReject
      : enableApproveReject);

  const [allFetchedRecords, setAllFetchedRecords] = useState<HrRecordItem[]>([]);
  const [employees, setEmployees] = useState<EmployeeLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [groupBy, setGroupBy] = useState<"NONE" | "STATUS" | "DEPARTMENT">(
    "NONE"
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<HrRecordItem | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const [form, setForm] = useState({
    title: "",
    subtitle: "",
    status: effDefaultStatus,
    employeeId: "",
    amount: "",
    date: today,
    endDate: "",
  });

  const queryCategoryParam = useMemo(() => {
    if (subTabs && subTabs.length > 0) {
      return subTabs.map((s) => s.category).join(",");
    }
    return category;
  }, [subTabs, category]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [recRes, empRes] = await Promise.all([
        fetch(
          `/api/hr-records?module=${moduleName}&category=${encodeURIComponent(
            queryCategoryParam
          )}`
        ),
        fetch("/api/attendance/employees"),
      ]);
      if (recRes.ok) {
        const d = await recRes.json();
        setAllFetchedRecords(d.records || []);
      }
      if (empRes && empRes.ok) {
        const d = await empRes.json();
        setEmployees(d.employees || []);
      }
      setSelectedIds([]);
    } finally {
      setLoading(false);
    }
  }, [moduleName, queryCategoryParam]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const records = useMemo(() => {
    if (!subTabs || subTabs.length === 0) return allFetchedRecords;
    // Allow legacy REQUEST records to appear on the first tab if category matches
    return allFetchedRecords.filter((r) => r.category === effCategory);
  }, [allFetchedRecords, subTabs, effCategory]);

  const subTabCounts = useMemo(() => {
    const map: Record<string, number> = {};
    if (!subTabs) return map;
    for (const st of subTabs) {
      map[st.category] = allFetchedRecords.filter(
        (r) => r.category === st.category
      ).length;
    }
    return map;
  }, [allFetchedRecords, subTabs]);

  const filtered = useMemo(() => {
    return records.filter((r) => {
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchTitle = r.title.toLowerCase().includes(q);
        const matchSub = (r.subtitle || "").toLowerCase().includes(q);
        const matchEmp = (r.employee?.name || "").toLowerCase().includes(q);
        const matchDept = (r.employee?.department || "")
          .toLowerCase()
          .includes(q);
        if (!matchTitle && !matchSub && !matchEmp && !matchDept) return false;
      }
      return true;
    });
  }, [records, statusFilter, search]);

  const groupedSections = useMemo(() => {
    if (groupBy === "NONE") {
      return [{ groupKey: "ALL", groupTitle: "", items: filtered }];
    }
    const map = new Map<string, HrRecordItem[]>();
    for (const r of filtered) {
      const k =
        groupBy === "STATUS"
          ? r.status
          : r.employee?.department || "General / Company-Wide";
      const arr = map.get(k) || [];
      arr.push(r);
      map.set(k, arr);
    }
    return Array.from(map.entries()).map(([k, items]) => ({
      groupKey: k,
      groupTitle: `${k} (${items.length})`,
      items,
    }));
  }, [filtered, groupBy]);

  function openNew() {
    if (!canCreate) return;
    setEditing(null);
    setForm({
      title: "",
      subtitle: "",
      status: isSelfRequestMode ? "PENDING" : effDefaultStatus,
      employeeId: user?.employeeId || employees[0]?.id || "",
      amount: "",
      date: today,
      endDate: effShowEndDate ? today : "",
    });
    setShowModal(true);
  }

  function openEdit(rec: HrRecordItem) {
    setEditing(rec);
    setForm({
      title: rec.title,
      subtitle: rec.subtitle || "",
      status: rec.status,
      employeeId: rec.employeeId || "",
      amount:
        rec.amount !== null && rec.amount !== undefined
          ? String(rec.amount)
          : "",
      date: rec.date || today,
      endDate: rec.endDate || "",
    });
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        module: moduleName,
        category: editing ? editing.category : effCategory,
        title: form.title,
        subtitle: form.subtitle || null,
        status: form.status,
        employeeId: effShowEmployee && form.employeeId ? form.employeeId : null,
        amount:
          effAmountLabel && form.amount !== "" ? Number(form.amount) : null,
        date: effShowDate ? form.date : null,
        endDate: effShowEndDate && form.endDate ? form.endDate : null,
      };

      const url = editing ? `/api/hr-records/${editing.id}` : "/api/hr-records";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setShowModal(false);
        if (data.pendingApproval && data.message) {
          setApprovalBanner(data.message);
          window.dispatchEvent(new Event("opspulse:session-refresh"));
        } else {
          setApprovalBanner(null);
        }
        await loadData();
        onChanged?.();
      }
    } finally {
      setSaving(false);
    }
  }

  async function quickStatus(id: string, nextStatus: string) {
    const res = await fetch(`/api/hr-records/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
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

  async function handleBulkAction(action: "APPROVE" | "DELETE") {
    if (selectedIds.length === 0) return;
    if (
      action === "DELETE" &&
      !confirm(`Delete ${selectedIds.length} selected record(s)?`)
    ) {
      return;
    }
    for (const id of selectedIds) {
      if (action === "DELETE") {
        await fetch(`/api/hr-records/${id}`, { method: "DELETE" });
      } else {
        await fetch(`/api/hr-records/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "APPROVED" }),
        });
      }
    }
    await loadData();
    onChanged?.();
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this record?")) return;
    const res = await fetch(`/api/hr-records/${id}`, { method: "DELETE" });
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

  function exportCSV() {
    const headers = [
      effTitleLabel,
      effSubtitleLabel,
      ...(effShowEmployee ? ["Employee", "Emp Code"] : []),
      ...(effAmountLabel ? [effAmountLabel] : []),
      ...(effShowDate ? [effDateLabel] : []),
      ...(effShowEndDate ? [effEndDateLabel] : []),
      "Status",
    ];
    const rows = filtered.map((r) =>
      [
        r.title,
        r.subtitle || "",
        ...(effShowEmployee
          ? [r.employee?.name || "", r.employee?.empCode || ""]
          : []),
        ...(effAmountLabel ? [r.amount ?? ""] : []),
        ...(effShowDate ? [r.date || ""] : []),
        ...(effShowEndDate ? [r.endDate || ""] : []),
        r.status,
      ]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(",")
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${moduleName.toLowerCase()}-${effCategory.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportCSV(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return;

    // Expects: Title, Subtitle, [EmpCode/Name optional], ...
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i]
        .split(",")
        .map((c) => c.replace(/^"|"$/g, "").trim());
      const rowTitle = cols[0];
      if (!rowTitle) continue;
      const rowSub = cols[1] || null;
      await fetch("/api/hr-records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          module: moduleName,
          category: effCategory,
          title: rowTitle,
          subtitle: rowSub,
          status: effDefaultStatus,
          date: today,
        }),
      });
    }
    await loadData();
    onChanged?.();
  }

  function toggleRow(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  const allSelected =
    filtered.length > 0 && filtered.every((r) => selectedIds.includes(r.id));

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

      {/* Horilla-style Inner Category Sub-Tabs */}
      {visibleSubTabs && visibleSubTabs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-2xs">
          {visibleSubTabs.map((st) => {
            const active = st.category === effCategory;
            const cnt = subTabCounts[st.category] ?? 0;
            return (
              <button
                key={st.category}
                type="button"
                onClick={() => {
                  setActiveSubCat(st.category);
                  setStatusFilter("ALL");
                  setSelectedIds([]);
                }}
                className={`h-8 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                  active
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <span>{st.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {cnt}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-slate-900 text-base">{effHeading}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{effDesc}</p>
          </div>

          {!isReadOnly && (showImportExport || canCreate) && (
            <div className="flex flex-wrap items-center gap-2">
              {showImportExport && (
                <>
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() =>
                      downloadCsvFile(
                        `sample-${moduleName.toLowerCase()}-${effCategory.toLowerCase()}.csv`,
                        ["Title", "Subtitle"],
                        [
                          [
                            `Sample ${effHeading} Item 1`,
                            "Description / category / reference note",
                          ],
                          [
                            `Sample ${effHeading} Item 2`,
                            "Optional secondary detail or policy rule",
                          ],
                        ]
                      )
                    }
                    className="h-8 px-3 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-xs font-semibold text-indigo-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Sample CSV</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv"
                    onChange={handleImportCSV}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-8 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Import CSV</span>
                  </button>
                  <InfoTooltip content="Upload a 2-column CSV (Title, Subtitle) to bulk create entries in this section. Download Sample CSV first to verify formatting." />
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={exportCSV}
                    className="h-8 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                </>
              )}
              {canCreate && (
                <button
                  type="button"
                  onClick={openNew}
                  className="h-8 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{effAddLabel}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Horilla Search, Filter & Group-By Bar */}
        <div className="px-6 py-3 bg-slate-50/60 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search title, notes, employee, department..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-8 pl-8 pr-3 rounded-xl border border-slate-200 bg-white text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {showRowMutations && selectedIds.length > 0 && (
              <div className="flex items-center gap-1.5 mr-1">
                <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg">
                  {selectedIds.length} Selected
                </span>
                {effEnableApprove && (
                  <button
                    type="button"
                    onClick={() => handleBulkAction("APPROVE")}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Approve Selected
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleBulkAction("DELETE")}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                >
                  Delete
                </button>
              </div>
            )}

            <div className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-xl border border-slate-200 bg-white text-xs whitespace-nowrap shrink-0">
              <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="text-slate-500">Group By:</span>
              <select
                value={groupBy}
                onChange={(e) =>
                  setGroupBy(
                    e.target.value as "NONE" | "STATUS" | "DEPARTMENT"
                  )
                }
                className="h-full font-semibold text-slate-700 bg-transparent focus:outline-none cursor-pointer"
              >
                <option value="NONE">None</option>
                <option value="STATUS">Status</option>
                {effShowEmployee && (
                  <option value="DEPARTMENT">Department</option>
                )}
              </select>
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <option value="ALL">All Status ({records.length})</option>
              {effStatusOptions.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {showRowMutations && (
                  <th className="py-3 pl-5 pr-2 w-8">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={() =>
                        setSelectedIds(
                          allSelected ? [] : filtered.map((r) => r.id)
                        )
                      }
                      className="rounded border-slate-300"
                    />
                  </th>
                )}
                <th className="py-3 px-4 min-w-[140px]">{effTitleLabel}</th>
                {effShowEmployee && (
                  <th className="py-3 px-4 min-w-[140px]">Employee</th>
                )}
                {effAmountLabel && (
                  <th className="py-3 px-4">{effAmountLabel}</th>
                )}
                {effShowDate && <th className="py-3 px-4">{effDateLabel}</th>}
                <th className="py-3 px-4">Status</th>
                {showRowMutations && (
                  <th className="py-3 px-5 text-right">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-slate-500 text-xs"
                  >
                    Loading records...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-slate-500 text-xs"
                  >
                    {!canCreate ? (
                      "No records found."
                    ) : (
                      <>
                        No records found. Click &ldquo;{effAddLabel}&rdquo; to
                        create one.
                      </>
                    )}
                  </td>
                </tr>
              ) : (
                groupedSections.map((group) => (
                  <React.Fragment key={group.groupKey}>
                    {group.groupTitle && (
                      <tr className="bg-indigo-50/50">
                        <td
                          colSpan={7}
                          className="py-2 px-5 text-xs font-bold text-indigo-900"
                        >
                          {group.groupTitle}
                        </td>
                      </tr>
                    )}
                    {group.items.map((rec) => {
                      const badge =
                        STATUS_BADGE[rec.status] ||
                        "bg-slate-100 text-slate-700 border-slate-200";
                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/50">
                          {showRowMutations && (
                            <td className="py-3.5 pl-5 pr-2">
                              <input
                                type="checkbox"
                                checked={selectedIds.includes(rec.id)}
                                onChange={() => toggleRow(rec.id)}
                                className="rounded border-slate-300"
                              />
                            </td>
                          )}
                          <td className="py-3.5 px-4 min-w-[140px]">
                            <div className="font-semibold text-slate-900">
                              {rec.title}
                            </div>
                            {rec.subtitle && (
                              <div className="text-xs text-slate-500 mt-0.5 whitespace-pre-wrap leading-relaxed max-w-xl">
                                {rec.subtitle}
                              </div>
                            )}
                          </td>

                          {effShowEmployee && (
                            <td className="py-3.5 px-4 text-xs min-w-[140px]">
                              {rec.employee ? (
                                <div>
                                  <div className="font-semibold text-slate-800">
                                    {rec.employee.name}
                                  </div>
                                  <div className="text-slate-400">
                                    {rec.employee.empCode} •{" "}
                                    {rec.employee.department}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-400">
                                  All / General
                                </span>
                              )}
                            </td>
                          )}

                          {effAmountLabel && (
                            <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                              {rec.amount !== null && rec.amount !== undefined
                                ? `${effAmountPrefix}${rec.amount.toLocaleString(
                                    "en-IN"
                                  )}${effAmountSuffix}`
                                : "—"}
                            </td>
                          )}

                          {effShowDate && (
                            <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                              {rec.date || "—"}
                              {effShowEndDate && rec.endDate
                                ? ` → ${rec.endDate}`
                                : ""}
                            </td>
                          )}

                          <td className="py-3.5 px-4">
                            <span
                              className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${badge}`}
                            >
                              {rec.status}
                            </span>
                          </td>

                          {showRowMutations && (
                            <td className="py-3.5 px-5 text-right">
                              <div className="inline-flex items-center gap-1">
                                {effEnableApprove &&
                                  rec.status === "PENDING" && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          quickStatus(rec.id, "APPROVED")
                                        }
                                        className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                                      >
                                        <Check className="w-3 h-3" />
                                        Approve
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          quickStatus(rec.id, "REJECTED")
                                        }
                                        className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                                      >
                                        <Ban className="w-3 h-3" />
                                        Reject
                                      </button>
                                    </>
                                  )}
                                {enableReturnAction &&
                                  (rec.status === "APPROVED" ||
                                    rec.status === "ALLOCATED") && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        quickStatus(rec.id, "RETURNED")
                                      }
                                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                                    >
                                      Mark Returned
                                    </button>
                                  )}
                                <button
                                  type="button"
                                  onClick={() => openEdit(rec)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(rec.id)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Add / Edit Modal */}
        {(canCreate || (editing && showRowMutations)) && showModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
                <h3 className="font-bold text-slate-900">
                  {editing ? `Edit — ${effHeading}` : effAddLabel}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={handleSave}
                className="p-6 space-y-4 overflow-y-auto flex-1"
              >
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    {effTitleLabel} *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) =>
                      setForm({ ...form, title: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    {effSubtitleLabel}
                  </label>
                  <textarea
                    rows={4}
                    placeholder="Write detailed description, paragraphs, or request notes..."
                    value={form.subtitle}
                    onChange={(e) =>
                      setForm({ ...form, subtitle: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 outline-none text-sm leading-relaxed resize-y min-h-[104px]"
                  />
                </div>

                {effShowEmployee && (
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                      Employee
                    </label>
                    {isSelfRequestMode ? (
                      <div className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-800">
                        {user?.employee
                          ? `${user.employee.name} (${user.employee.empCode})`
                          : employees[0]
                          ? `${employees[0].name} (${employees[0].empCode})`
                          : user?.name || "My Profile"}
                      </div>
                    ) : (
                      <select
                        value={form.employeeId}
                        onChange={(e) =>
                          setForm({ ...form, employeeId: e.target.value })
                        }
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                      >
                        <option value="">General / Not Employee-Specific</option>
                        {employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name} ({emp.empCode})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  {effAmountLabel && (
                    <div>
                      <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                        {effAmountLabel}
                      </label>
                      <input
                        type="number"
                        step="any"
                        value={form.amount}
                        onChange={(e) =>
                          setForm({ ...form, amount: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                      Status
                    </label>
                    {isSelfRequestMode ? (
                      <div className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold">
                        Pending Approval
                      </div>
                    ) : (
                      <select
                        value={form.status}
                        onChange={(e) =>
                          setForm({ ...form, status: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                      >
                        {effStatusOptions.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                {(effShowDate || effShowEndDate) && (
                  <div className="grid grid-cols-2 gap-3">
                    {effShowDate && (
                      <div>
                        <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                          {effDateLabel}
                        </label>
                        <input
                          type="date"
                          value={form.date}
                          onChange={(e) =>
                            setForm({ ...form, date: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                        />
                      </div>
                    )}
                    {effShowEndDate && (
                      <div>
                        <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                          {effEndDateLabel}
                        </label>
                        <input
                          type="date"
                          value={form.endDate}
                          onChange={(e) =>
                            setForm({ ...form, endDate: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
                  >
                    {saving
                      ? isSelfRequestMode
                        ? "Submitting..."
                        : "Saving..."
                      : isSelfRequestMode
                      ? "Submit Request"
                      : "Save"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
