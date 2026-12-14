"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWorkspaceSession } from "@/components/AppShell";
import ResponsiveModal from "@/components/ResponsiveModal";
import ScrollableTableWrapper from "@/components/ScrollableTableWrapper";
import MobileFilterBar from "@/components/MobileFilterBar";
import {
  calculateSalaryRevision,
  type SalaryChangeMode,
  type SalaryRevisionRecord,
  type SalaryRevisionType,
} from "@/lib/salary-revisions";
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  FileText,
  IndianRupee,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";

interface RevisionEmployeeOption {
  id: string;
  empCode: string;
  name: string;
  department: string;
  designation: string;
  monthlySalary: number;
  hourlyRate: number;
}

interface SalaryRevisionsPanelProps {
  onChanged?: () => void;
}

function getTodayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatINR(amount: number): string {
  const abs = Math.abs(Number.isFinite(amount) ? amount : 0);
  return `₹${abs.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function formatSignedINR(amount: number): string {
  const val = Number.isFinite(amount) ? amount : 0;
  if (val > 0) return `+${formatINR(val)}`;
  if (val < 0) return `-${formatINR(val)}`;
  return "₹0";
}

function formatSignedPercent(percent: number): string {
  const val = Number.isFinite(percent) ? percent : 0;
  const rounded = Math.round(val * 100) / 100;
  if (rounded > 0) return `+${rounded}%`;
  if (rounded < 0) return `${rounded}%`;
  return "0%";
}

export default function SalaryRevisionsPanel({
  onChanged,
}: SalaryRevisionsPanelProps) {
  const { formatDate } = useWorkspaceSession();

  const [revisions, setRevisions] = useState<SalaryRevisionRecord[]>([]);
  const [employees, setEmployees] = useState<RevisionEmployeeOption[]>([]);
  const [canWrite, setCanWrite] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | SalaryRevisionType>(
    "ALL"
  );

  // Success / info banner
  const [successBanner, setSuccessBanner] = useState<{
    message: string;
    employeeId?: string;
    employeeName?: string;
  } | null>(null);

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [revisionType, setRevisionType] =
    useState<SalaryRevisionType>("INCREMENT");
  const [changeMode, setChangeMode] = useState<SalaryChangeMode>("PERCENT");
  const [changeValue, setChangeValue] = useState("10");
  const [effectiveDate, setEffectiveDate] = useState(getTodayISO);
  const [newDesignation, setNewDesignation] = useState("");
  const [newDepartment, setNewDepartment] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");

  // Revert & Delete modal state
  const [deleteTarget, setDeleteTarget] =
    useState<SalaryRevisionRecord | null>(null);
  const [revertSalaryOnDelete, setRevertSalaryOnDelete] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const loadRevisions = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setLoadError("");
    try {
      const res = await fetch("/api/payroll/revisions");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoadError(data.error || "Failed to load salary revisions.");
        return;
      }
      setRevisions(Array.isArray(data.revisions) ? data.revisions : []);
      setEmployees(Array.isArray(data.employees) ? data.employees : []);
      setCanWrite(Boolean(data.canWrite));
    } catch {
      setLoadError("Network error while loading salary revisions.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRevisions();
  }, [loadRevisions]);

  // KPIs
  const kpis = useMemo(() => {
    let increments = 0;
    let decrements = 0;
    let netMonthlyImpact = 0;

    for (const rev of revisions) {
      if (rev.revisionType === "INCREMENT") increments += 1;
      else if (rev.revisionType === "DECREMENT") decrements += 1;
      netMonthlyImpact += Number(rev.deltaAmount || 0);
    }

    return {
      total: revisions.length,
      increments,
      decrements,
      netMonthlyImpact: Math.round(netMonthlyImpact * 100) / 100,
    };
  }, [revisions]);

  // Filtered revisions
  const filteredRevisions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return revisions.filter((rev) => {
      if (typeFilter !== "ALL" && rev.revisionType !== typeFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        rev.employeeName,
        rev.empCode,
        rev.department,
        rev.designation,
        rev.newDepartment,
        rev.newDesignation,
        rev.reason,
        rev.notes,
        rev.revisionType,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [revisions, search, typeFilter]);

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === employeeId) || null,
    [employees, employeeId]
  );

  // Live preview calculation
  const preview = useMemo(() => {
    const currentMonthlySalary = selectedEmployee?.monthlySalary ?? 0;
    const parsedValue = Number(changeValue);
    const safeValue = Number.isFinite(parsedValue) ? parsedValue : 0;
    return calculateSalaryRevision({
      currentMonthlySalary,
      revisionType,
      changeMode,
      changeValue: safeValue,
    });
  }, [selectedEmployee, revisionType, changeMode, changeValue]);

  function openCreateModal() {
    setFormError("");
    const firstEmp = employees[0] || null;
    setEmployeeId(firstEmp?.id || "");
    setRevisionType("INCREMENT");
    setChangeMode("PERCENT");
    setChangeValue("10");
    setEffectiveDate(getTodayISO());
    setNewDesignation("");
    setNewDepartment("");
    setReason("");
    setNotes("");
    setCreateOpen(true);
  }

  function handleChangeModeSwitch(nextMode: SalaryChangeMode) {
    setChangeMode(nextMode);
    if (nextMode === "SET_NEW" && selectedEmployee) {
      setChangeValue(String(selectedEmployee.monthlySalary));
    } else if (nextMode === "PERCENT") {
      setChangeValue("10");
    } else if (nextMode === "AMOUNT") {
      setChangeValue("5000");
    }
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");

    if (!employeeId) {
      setFormError("Please select an employee.");
      return;
    }
    const parsedVal = Number(changeValue);
    const allowNegative =
      revisionType === "ADJUSTMENT" && changeMode !== "SET_NEW";
    if (!Number.isFinite(parsedVal) || (!allowNegative && parsedVal < 0)) {
      setFormError(
        allowNegative
          ? "Please enter a valid number for the adjustment value."
          : "Please enter a valid non-negative number for the value."
      );
      return;
    }
    if (changeMode !== "SET_NEW" && parsedVal === 0 && !newDesignation.trim() && !newDepartment.trim()) {
      setFormError("Please enter a revision value greater than 0.");
      return;
    }
    if (!effectiveDate) {
      setFormError("Please choose an effective date.");
      return;
    }
    if (!reason.trim()) {
      setFormError("Please enter a reason or appraisal cycle.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/payroll/revisions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId,
          revisionType,
          changeMode,
          changeValue: parsedVal,
          effectiveDate,
          newDesignation: newDesignation.trim() || undefined,
          newDepartment: newDepartment.trim() || undefined,
          reason: reason.trim(),
          notes: notes.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Failed to record salary revision.");
        return;
      }

      const savedRev: SalaryRevisionRecord | undefined = data.revision;
      setCreateOpen(false);
      setSuccessBanner({
        message: savedRev
          ? `Salary revision recorded for ${savedRev.employeeName} (${formatINR(
              savedRev.previousMonthlySalary
            )} → ${formatINR(savedRev.newMonthlySalary)}/mo). Payroll & Document Studio are now updated.`
          : "Salary revision recorded successfully.",
        employeeId: savedRev?.employeeId || employeeId,
        employeeName: savedRev?.employeeName || selectedEmployee?.name,
      });
      await loadRevisions(true);
      onChanged?.();
    } catch {
      setFormError("Network error while saving salary revision.");
    } finally {
      setSaving(false);
    }
  }

  function openDeleteModal(rev: SalaryRevisionRecord) {
    setDeleteError("");
    setRevertSalaryOnDelete(true);
    setDeleteTarget(rev);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError("");
    try {
      const params = new URLSearchParams({
        id: deleteTarget.id,
        revert: revertSalaryOnDelete ? "true" : "false",
      });
      const res = await fetch(`/api/payroll/revisions?${params.toString()}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteError(data.error || "Failed to delete salary revision.");
        return;
      }
      const deletedName = deleteTarget.employeeName;
      const reverted = revertSalaryOnDelete;
      setDeleteTarget(null);
      setSuccessBanner({
        message: reverted
          ? `Deleted revision for ${deletedName} and reverted their monthly salary & role to previous values.`
          : `Deleted salary revision record for ${deletedName}.`,
      });
      await loadRevisions(true);
      onChanged?.();
    } catch {
      setDeleteError("Network error while deleting salary revision.");
    } finally {
      setDeleting(false);
    }
  }

  const activeFilterCount = typeFilter !== "ALL" ? 1 : 0;

  return (
    <div className="space-y-4">
      {/* Success Banner */}
      {successBanner && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="text-xs font-medium text-emerald-900 leading-relaxed">
              {successBanner.message}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {successBanner.employeeId && (
              <Link
                href={`/documents?tab=document-studio&templateId=tpl_increment&employeeId=${encodeURIComponent(
                  successBanner.employeeId
                )}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap transition-colors shadow-xs"
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>Issue Increment Letter in Document Studio →</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setSuccessBanner(null)}
              aria-label="Dismiss notification"
              className="p-1 rounded-lg text-emerald-700 hover:bg-emerald-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Load Error Banner */}
      {loadError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-center justify-between gap-3 text-xs font-medium text-rose-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => loadRevisions()}
            className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-rose-700 hover:bg-rose-100 font-semibold whitespace-nowrap cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Strip (4 cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total Revisions
            </span>
            <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {kpis.total}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Recorded compensation revisions
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
              Increments
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">
            {kpis.increments}
          </div>
          <div className="mt-0.5 text-[11px] text-emerald-700/75">
            Appraisals &amp; salary hikes
          </div>
        </div>

        <div className="rounded-2xl border border-rose-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">
              Decrements
            </span>
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <TrendingDown className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-700">
            {kpis.decrements}
          </div>
          <div className="mt-0.5 text-[11px] text-rose-700/75">
            Downward salary revisions
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Net Monthly Impact (₹)
            </span>
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                kpis.netMonthlyImpact > 0
                  ? "bg-emerald-50 text-emerald-600"
                  : kpis.netMonthlyImpact < 0
                  ? "bg-rose-50 text-rose-600"
                  : "bg-indigo-50 text-indigo-600"
              }`}
            >
              <IndianRupee className="w-4 h-4" />
            </div>
          </div>
          <div
            className={`mt-2 text-2xl font-bold ${
              kpis.netMonthlyImpact > 0
                ? "text-emerald-700"
                : kpis.netMonthlyImpact < 0
                ? "text-rose-700"
                : "text-slate-900"
            }`}
          >
            {formatSignedINR(kpis.netMonthlyImpact)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {formatSignedINR(kpis.netMonthlyImpact * 12)} annual CTC delta
          </div>
        </div>
      </div>

      {/* Main Card: Filter Bar + Revisions Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Salary Increments, Decrements &amp; Revision Ledger
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Track employee compensation history, apply instant salary &amp;
                role updates, and issue official increment letters.
              </p>
            </div>
          </div>

          <MobileFilterBar
            activeFilterCount={activeFilterCount}
            searchSlot={
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by employee name, code, role, or reason..."
                  className="w-full h-10 pl-9 pr-8 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            }
            primaryActionSlot={
              canWrite ? (
                <button
                  type="button"
                  onClick={openCreateModal}
                  disabled={employees.length === 0}
                  className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs transition-colors"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Record Increment / Decrement</span>
                </button>
              ) : undefined
            }
          >
            <select
              aria-label="Filter by revision type"
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as "ALL" | SalaryRevisionType)
              }
              className="h-10 min-w-0 truncate whitespace-nowrap px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 cursor-pointer"
            >
              <option value="ALL">All Types</option>
              <option value="INCREMENT">Increment</option>
              <option value="DECREMENT">Decrement</option>
              <option value="ADJUSTMENT">Adjustment</option>
            </select>

            {(search || typeFilter !== "ALL") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setTypeFilter("ALL");
                }}
                className="h-10 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600 whitespace-nowrap cursor-pointer"
              >
                Reset
              </button>
            )}
          </MobileFilterBar>
        </div>

        {/* Table Content */}
        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Loading salary revisions...
          </div>
        ) : filteredRevisions.length === 0 ? (
          <div className="p-10 text-center space-y-2.5">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="text-sm font-semibold text-slate-800">
              {revisions.length === 0
                ? "No salary revisions recorded yet"
                : "No revisions match your filters"}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {revisions.length === 0
                ? canWrite
                  ? "Record an employee increment, decrement, or appraisal adjustment to automatically update payroll and generate official increment letters."
                  : "Your salary revision history will appear here once recorded by HR or Payroll."
                : "Try clearing the search query or switching the revision type filter."}
            </p>
            {revisions.length === 0 && canWrite && employees.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Record First Revision</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <ScrollableTableWrapper>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="sticky left-0 z-20 bg-slate-50 py-3 px-4 min-w-[200px] border-r border-slate-200/70">
                    Employee
                  </th>
                  <th className="py-3 px-4 min-w-[160px] whitespace-nowrap">
                    Type &amp; Change
                  </th>
                  <th className="py-3 px-4 min-w-[210px] whitespace-nowrap">
                    Monthly Salary (Before → After)
                  </th>
                  <th className="py-3 px-4 min-w-[180px] whitespace-nowrap">
                    Annual CTC Impact
                  </th>
                  <th className="py-3 px-4 min-w-[130px] whitespace-nowrap">
                    Effective Date
                  </th>
                  <th className="py-3 px-4 min-w-[220px]">Role / Reason</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRevisions.map((rev) => {
                  const isIncrement = rev.revisionType === "INCREMENT";
                  const isDecrement = rev.revisionType === "DECREMENT";
                  const annualDelta =
                    Number(rev.newAnnualCtc || 0) -
                    Number(rev.previousAnnualCtc || 0);
                  const designationChanged =
                    Boolean(rev.newDesignation) &&
                    rev.newDesignation !== rev.previousDesignation;
                  const departmentChanged =
                    Boolean(rev.newDepartment) &&
                    rev.newDepartment !== rev.previousDepartment;

                  const badgeClass = isIncrement
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : isDecrement
                    ? "bg-rose-50 text-rose-700 border-rose-200"
                    : "bg-indigo-50 text-indigo-700 border-indigo-200";

                  const typeLabel = isIncrement
                    ? "Increment"
                    : isDecrement
                    ? "Decrement"
                    : "Adjustment";

                  const badgeHeadline =
                    rev.deltaPercent !== 0
                      ? `${formatSignedPercent(rev.deltaPercent)} ${typeLabel}`
                      : typeLabel;

                  return (
                    <tr
                      key={rev.id}
                      className="group hover:bg-slate-50/70 transition-colors"
                    >
                      {/* Sticky Employee Column */}
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 py-3 px-4 border-r border-slate-100 align-top">
                        <div className="font-semibold text-slate-900 leading-snug">
                          {rev.employeeName}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {rev.empCode} • {rev.department || "General"}
                        </div>
                      </td>

                      {/* Type & Change */}
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${badgeClass}`}
                        >
                          {isIncrement ? (
                            <TrendingUp className="w-3 h-3 shrink-0" />
                          ) : isDecrement ? (
                            <TrendingDown className="w-3 h-3 shrink-0" />
                          ) : (
                            <SlidersHorizontal className="w-3 h-3 shrink-0" />
                          )}
                          <span>{badgeHeadline}</span>
                        </span>
                        <div
                          className={`text-[11px] font-semibold mt-1 ${
                            rev.deltaAmount > 0
                              ? "text-emerald-700"
                              : rev.deltaAmount < 0
                              ? "text-rose-700"
                              : "text-slate-500"
                          }`}
                        >
                          {formatSignedINR(rev.deltaAmount)} / mo
                        </div>
                      </td>

                      {/* Monthly Salary Before -> After */}
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-slate-500 font-medium">
                            {formatINR(rev.previousMonthlySalary)}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="font-bold text-slate-900">
                            {formatINR(rev.newMonthlySalary)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Mode:{" "}
                          {rev.changeMode === "PERCENT"
                            ? `${rev.changeValue}%`
                            : rev.changeMode === "AMOUNT"
                            ? `${formatINR(rev.changeValue)} fixed`
                            : "Direct set"}
                        </div>
                      </td>

                      {/* Annual CTC Impact */}
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <div
                          className={`font-bold ${
                            annualDelta > 0
                              ? "text-emerald-700"
                              : annualDelta < 0
                              ? "text-rose-700"
                              : "text-slate-700"
                          }`}
                        >
                          {formatSignedINR(annualDelta)} / yr
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          New CTC: {formatINR(rev.newAnnualCtc)}
                        </div>
                      </td>

                      {/* Effective Date */}
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <div className="font-semibold text-slate-800">
                          {rev.effectiveDate
                            ? formatDate(rev.effectiveDate)
                            : "—"}
                        </div>
                        {rev.appliedBy && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            By {rev.appliedBy}
                          </div>
                        )}
                      </td>

                      {/* Role / Reason */}
                      <td className="py-3 px-4 align-top max-w-xs">
                        <div className="font-medium text-slate-800 leading-snug">
                          {rev.reason || "Salary Revision"}
                        </div>
                        {(designationChanged || departmentChanged) && (
                          <div className="mt-1 inline-flex flex-wrap items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                            <Briefcase className="w-3 h-3 shrink-0" />
                            {designationChanged && (
                              <span>
                                {rev.previousDesignation || "—"} →{" "}
                                {rev.newDesignation}
                              </span>
                            )}
                            {designationChanged && departmentChanged && (
                              <span>•</span>
                            )}
                            {departmentChanged && (
                              <span>
                                {rev.previousDepartment || "—"} →{" "}
                                {rev.newDepartment}
                              </span>
                            )}
                          </div>
                        )}
                        {rev.notes && (
                          <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                            {rev.notes}
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Link
                            href={`/documents?tab=document-studio&templateId=tpl_increment&employeeId=${encodeURIComponent(
                              rev.employeeId
                            )}`}
                            className="h-8 px-2.5 rounded-lg border border-indigo-200 bg-indigo-50/80 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                          >
                            <FileText className="w-3.5 h-3.5 shrink-0" />
                            <span>Issue Letter</span>
                          </Link>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => openDeleteModal(rev)}
                              className="h-8 px-2.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                              <span>Revert &amp; Delete</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollableTableWrapper>
        )}
      </div>

      {/* Record Increment / Decrement Modal */}
      <ResponsiveModal
        open={createOpen}
        onClose={() => {
          if (!saving) setCreateOpen(false);
        }}
        size="lg"
        title="Record Salary Increment / Decrement"
        subtitle="Applies the revised monthly salary (and optional role promotion) immediately across Payroll, Salary Slips, and Document Studio."
        footer={
          <>
            <button
              type="button"
              disabled={saving}
              onClick={() => setCreateOpen(false)}
              className="h-9 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="salary-revision-form"
              disabled={saving || !employeeId}
              className="h-9 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{saving ? "Applying..." : "Apply Salary Revision"}</span>
            </button>
          </>
        }
      >
        <form
          id="salary-revision-form"
          onSubmit={handleCreateSubmit}
          className="space-y-4"
        >
          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{formError}</span>
            </div>
          )}

          {/* Employee Select */}
          <div>
            <label
              htmlFor="rev-employee-select"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Employee <span className="text-rose-500">*</span>
            </label>
            <select
              id="rev-employee-select"
              required
              value={employeeId}
              onChange={(e) => {
                const nextId = e.target.value;
                setEmployeeId(nextId);
                if (changeMode === "SET_NEW") {
                  const emp = employees.find((item) => item.id === nextId);
                  if (emp) setChangeValue(String(emp.monthlySalary));
                }
              }}
              className="w-full h-10 min-w-0 truncate whitespace-nowrap px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
            >
              <option value="">Select an employee...</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.empCode}) — Current{" "}
                  {formatINR(emp.monthlySalary)}/mo
                </option>
              ))}
            </select>
          </div>

          {/* Revision Type 3-button toggle */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              Revision Type
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  {
                    id: "INCREMENT",
                    label: "Increment (+)",
                    activeCls:
                      "border-emerald-300 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
                  },
                  {
                    id: "DECREMENT",
                    label: "Decrement (-)",
                    activeCls:
                      "border-rose-300 bg-rose-50 text-rose-800 ring-1 ring-rose-200",
                  },
                  {
                    id: "ADJUSTMENT",
                    label: "Custom Adjustment",
                    activeCls:
                      "border-indigo-300 bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRevisionType(opt.id)}
                  className={`h-10 px-3 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    revisionType === opt.id
                      ? opt.activeCls
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Calculation Mode 3-button toggle */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              Calculation Mode
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { id: "PERCENT", label: "By Percentage (%)" },
                  { id: "AMOUNT", label: "By Fixed Amount (₹)" },
                  { id: "SET_NEW", label: "Set New Monthly Salary (₹)" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleChangeModeSwitch(opt.id)}
                  className={`h-10 px-3 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    changeMode === opt.id
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Value + Effective Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="rev-value-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {changeMode === "PERCENT"
                  ? "Percentage (%)"
                  : changeMode === "AMOUNT"
                  ? "Fixed Monthly Amount (₹)"
                  : "New Monthly Salary (₹)"}{" "}
                <span className="text-rose-500">*</span>
              </label>
              <input
                id="rev-value-input"
                type="number"
                required
                min={
                  revisionType === "ADJUSTMENT" && changeMode !== "SET_NEW"
                    ? undefined
                    : "0"
                }
                step="any"
                value={changeValue}
                onChange={(e) => setChangeValue(e.target.value)}
                placeholder={
                  changeMode === "PERCENT"
                    ? "e.g. 10"
                    : changeMode === "AMOUNT"
                    ? "e.g. 5000"
                    : "e.g. 55000"
                }
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
              />
            </div>

            <div>
              <label
                htmlFor="rev-effective-date"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Effective Date <span className="text-rose-500">*</span>
              </label>
              <input
                id="rev-effective-date"
                type="date"
                required
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
              />
            </div>
          </div>

          {/* Live Before -> After Compensation Preview Card */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Before → After Compensation Preview
              </span>
              {selectedEmployee && (
                <span className="text-[11px] font-medium text-slate-500">
                  {selectedEmployee.name} ({selectedEmployee.empCode})
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-white border border-slate-200/80 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Monthly Salary
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-xs flex-wrap">
                  <span className="text-slate-500 font-medium">
                    {formatINR(selectedEmployee?.monthlySalary ?? 0)}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-bold text-slate-900 text-sm">
                    {formatINR(preview.newMonthlySalary)}
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-white border border-slate-200/80 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Monthly Change (₹ &amp; %)
                </div>
                <div
                  className={`mt-1 text-sm font-bold ${
                    preview.deltaAmount > 0
                      ? "text-emerald-700"
                      : preview.deltaAmount < 0
                      ? "text-rose-700"
                      : "text-slate-700"
                  }`}
                >
                  {formatSignedINR(preview.deltaAmount)}{" "}
                  <span className="text-xs font-semibold">
                    ({formatSignedPercent(preview.deltaPercent)})
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-white border border-slate-200/80 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Annual CTC
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-xs flex-wrap">
                  <span className="text-slate-500 font-medium">
                    {formatINR(preview.previousAnnualCtc)}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-bold text-slate-900 text-sm">
                    {formatINR(preview.newAnnualCtc)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Optional Promotion / Role Update */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="rev-new-designation"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                New Designation (Optional)
              </label>
              <input
                id="rev-new-designation"
                type="text"
                value={newDesignation}
                onChange={(e) => setNewDesignation(e.target.value)}
                placeholder={
                  selectedEmployee?.designation
                    ? `Current: ${selectedEmployee.designation}`
                    : "Leave blank to keep current"
                }
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
              />
            </div>

            <div>
              <label
                htmlFor="rev-new-department"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                New Department (Optional)
              </label>
              <input
                id="rev-new-department"
                type="text"
                value={newDepartment}
                onChange={(e) => setNewDepartment(e.target.value)}
                placeholder={
                  selectedEmployee?.department
                    ? `Current: ${selectedEmployee.department}`
                    : "Leave blank to keep current"
                }
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
              />
            </div>
          </div>

          {/* Reason / Appraisal Cycle */}
          <div>
            <label
              htmlFor="rev-reason"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Reason / Appraisal Cycle <span className="text-rose-500">*</span>
            </label>
            <input
              id="rev-reason"
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Annual Performance Appraisal FY 2026-27"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
            />
          </div>

          {/* Remarks */}
          <div>
            <label
              htmlFor="rev-notes"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Remarks
            </label>
            <textarea
              id="rev-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional HR notes, approval reference, or performance highlights..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 resize-none"
            />
          </div>
        </form>
      </ResponsiveModal>

      {/* Revert & Delete Confirmation Modal */}
      <ResponsiveModal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        size="sm"
        title="Revert & Delete Salary Revision"
        subtitle="Remove this revision entry and optionally restore the employee's previous compensation."
        footer={
          <>
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="h-9 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>
                {deleting
                  ? "Processing..."
                  : revertSalaryOnDelete
                  ? "Revert & Delete"
                  : "Delete Entry"}
              </span>
            </button>
          </>
        }
      >
        {deleteTarget && (
          <div className="space-y-3.5">
            {deleteError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs">
              <div className="font-semibold text-slate-900">
                {deleteTarget.employeeName} ({deleteTarget.empCode})
              </div>
              <div className="flex items-center gap-1.5 text-slate-600">
                <span>{formatINR(deleteTarget.previousMonthlySalary)}</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="font-bold text-slate-900">
                  {formatINR(deleteTarget.newMonthlySalary)}/mo
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                Effective:{" "}
                {deleteTarget.effectiveDate
                  ? formatDate(deleteTarget.effectiveDate)
                  : "—"}{" "}
                • {deleteTarget.reason}
              </div>
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={revertSalaryOnDelete}
                onChange={(e) => setRevertSalaryOnDelete(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-rose-600 cursor-pointer"
              />
              <div className="text-xs leading-relaxed">
                <div className="font-semibold text-amber-950">
                  Revert employee salary &amp; role to previous values
                </div>
                <div className="text-[11px] text-amber-800/90 mt-0.5">
                  Restores monthly salary to{" "}
                  <span className="font-semibold">
                    {formatINR(deleteTarget.previousMonthlySalary)}/mo
                  </span>{" "}
                  and restores prior designation/department if changed.
                </div>
              </div>
            </label>
          </div>
        )}
      </ResponsiveModal>
    </div>
  );
}
