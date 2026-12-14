"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useWorkspaceSession } from "@/components/AppShell";
import { canWriteAllOnRoute } from "@/lib/rbac";
import {
  CheckSquare,
  Download,
  FileSpreadsheet,
  Search,
  Square,
  Users,
} from "lucide-react";

interface EmployeeOption {
  id: string;
  empCode: string;
  name: string;
  department: string;
}

interface ExportSummaryRow {
  employeeId: string;
  empCode: string;
  name: string;
  department: string;
  designation: string;
  monthlySalary: number;
  freeUsed: number;
  unpaidUsed: number;
  casualUsed: number;
  sickUsed: number;
  paidUsed: number;
  totalLeaveDays: number;
  totalSalaryDeducted: number;
}

interface ExportDetailRow {
  id: string;
  source: string;
  empCode: string;
  employeeName: string;
  department: string;
  monthlySalary: number;
  leaveType: string;
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  daysInRange: number;
  deductSalary: boolean;
  deductionAmount: number;
  status: string;
  reason: string;
}

export default function LeaveExportPanel({
  employees,
}: {
  employees: EmployeeOption[];
}) {
  const { isFullAccess, currentRouteAccess } = useWorkspaceSession();
  const canExportLeaves =
    isFullAccess || canWriteAllOnRoute(currentRouteAccess);
  const currentYear = String(new Date().getFullYear());
  const [periodMode, setPeriodMode] = useState<"YEAR" | "RANGE">("YEAR");
  const [selectedYear, setSelectedYear] = useState<string>(currentYear);
  const [startDate, setStartDate] = useState<string>(`${currentYear}-01-01`);
  const [endDate, setEndDate] = useState<string>(`${currentYear}-12-31`);

  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [empSearch, setEmpSearch] = useState("");

  const [summaryRows, setSummaryRows] = useState<ExportSummaryRow[]>([]);
  const [detailRows, setDetailRows] = useState<ExportDetailRow[]>([]);
  const [loading, setLoading] = useState(false);

  // Initialize selection to all employees when first loaded
  useEffect(() => {
    if (employees.length > 0 && selectedEmpIds.length === 0) {
      setSelectedEmpIds(employees.map((e) => e.id));
    }
  }, [employees, selectedEmpIds.length]);

  const effectiveStart =
    periodMode === "YEAR" ? `${selectedYear}-01-01` : startDate;
  const effectiveEnd =
    periodMode === "YEAR" ? `${selectedYear}-12-31` : endDate;

  const fetchPreview = useCallback(async () => {
    if (!canExportLeaves || selectedEmpIds.length === 0) {
      setSummaryRows([]);
      setDetailRows([]);
      return;
    }
    setLoading(true);
    try {
      const params = new URLSearchParams({
        startDate: effectiveStart,
        endDate: effectiveEnd,
        employeeIds: selectedEmpIds.join(","),
      });
      const res = await fetch(
        `/api/attendance/export-leaves?${params.toString()}`
      );
      if (res.ok) {
        const data = await res.json();
        setSummaryRows(data.summaryByEmployee || []);
        setDetailRows(data.records || []);
      }
    } finally {
      setLoading(false);
    }
  }, [canExportLeaves, effectiveStart, effectiveEnd, selectedEmpIds]);

  useEffect(() => {
    fetchPreview();
  }, [fetchPreview]);

  const filteredEmployees = useMemo(() => {
    if (!empSearch.trim()) return employees;
    const q = empSearch.toLowerCase();
    return employees.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.empCode.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q)
    );
  }, [employees, empSearch]);

  function toggleEmp(id: string) {
    setSelectedEmpIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function selectSinglePerson(id: string) {
    setSelectedEmpIds([id]);
  }

  function downloadSummaryCSV() {
    if (summaryRows.length === 0) return;
    const headers = [
      "Period Start",
      "Period End",
      "Emp Code",
      "Employee Name",
      "Department",
      "Monthly Salary (INR)",
      "Free Leave Days (No Cut)",
      "Casual Leave Used",
      "Sick Leave Used",
      "Paid Leave Used",
      "Unpaid Leave / LOP Days",
      "Total Approved Leave Days",
      "Total Salary Deducted (INR)",
    ];

    const rows = summaryRows.map((r) =>
      [
        effectiveStart,
        effectiveEnd,
        r.empCode,
        r.name,
        r.department,
        r.monthlySalary,
        r.freeUsed,
        r.casualUsed,
        r.sickUsed,
        r.paidUsed,
        r.unpaidUsed,
        r.totalLeaveDays,
        r.totalSalaryDeducted.toFixed(2),
      ]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(",")
    );

    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const who =
      selectedEmpIds.length === 1
        ? summaryRows[0]?.empCode || "person"
        : `${selectedEmpIds.length}-staff`;
    a.href = url;
    a.download = `leave-summary-${who}-${effectiveStart}-to-${effectiveEnd}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadDetailedCSV() {
    const headers = [
      "Emp Code",
      "Employee Name",
      "Department",
      "Start Date",
      "End Date",
      "Leave Type",
      "Half-Day",
      "Days in Selected Period",
      "Deduct Salary",
      "Salary Deducted (INR)",
      "Approval Status",
      "Source",
      "Reason / Remarks",
    ];

    const rows = detailRows.map((r) =>
      [
        r.empCode,
        r.employeeName,
        r.department,
        r.startDate,
        r.endDate,
        r.leaveType,
        r.isHalfDay ? "Yes" : "No",
        r.daysInRange,
        r.deductSalary ? "YES (Deducted)" : "NO (Paid/Free)",
        r.deductionAmount.toFixed(2),
        r.status,
        r.source === "DAILY_SHEET" ? "Daily Sheet" : "Leave Record",
        r.reason,
      ]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(",")
    );

    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const who =
      selectedEmpIds.length === 1
        ? summaryRows[0]?.empCode || "person"
        : `${selectedEmpIds.length}-staff`;
    a.href = url;
    a.download = `leave-records-detailed-${who}-${effectiveStart}-to-${effectiveEnd}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const totalDeductionAll = useMemo(
    () =>
      summaryRows.reduce((acc, r) => acc + (r.totalSalaryDeducted || 0), 0),
    [summaryRows]
  );

  if (!canExportLeaves) {
    return null;
  }

  return (
    <div className="bg-white rounded-2xl border border-indigo-200/80 shadow-2xs overflow-hidden">
      <div className="px-6 py-4 bg-indigo-50/50 border-b border-indigo-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-bold text-slate-900 text-base flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
            <span>
              Export Leave Records (Single Person or Bulk Selected • Date Range
              or Year)
            </span>
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Select one employee or multiple employees, choose a custom date
            range or full year, and export CSV reports with salary deductions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={selectedEmpIds.length === 0 || loading}
            onClick={downloadSummaryCSV}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Person/Bulk Summary CSV</span>
          </button>
          <button
            type="button"
            disabled={selectedEmpIds.length === 0 || loading}
            onClick={downloadDetailedCSV}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Detailed Leave Log CSV ({detailRows.length})</span>
          </button>
        </div>
      </div>

      <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Employee Picker (Single or Bulk Multi-Select) */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-indigo-600" />
              <span>
                Select Staff ({selectedEmpIds.length} of {employees.length})
              </span>
            </label>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setSelectedEmpIds(employees.map((e) => e.id))}
                className="text-indigo-600 hover:underline font-medium cursor-pointer"
              >
                Select All
              </button>
              <span className="text-slate-300">|</span>
              <button
                type="button"
                onClick={() => setSelectedEmpIds([])}
                className="text-slate-500 hover:underline cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Filter staff by name, code, dept..."
              value={empSearch}
              onChange={(e) => setEmpSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs"
            />
          </div>

          <div className="border border-slate-200 rounded-xl max-h-52 overflow-y-auto divide-y divide-slate-100">
            {filteredEmployees.map((emp) => {
              const checked = selectedEmpIds.includes(emp.id);
              return (
                <div
                  key={emp.id}
                  className={`px-3 py-2 flex items-center justify-between text-xs transition ${
                    checked ? "bg-indigo-50/40" : "hover:bg-slate-50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleEmp(emp.id)}
                    className="flex items-center gap-2.5 text-left flex-1 cursor-pointer"
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-300 shrink-0" />
                    )}
                    <div>
                      <span className="font-semibold text-slate-900">
                        {emp.name}
                      </span>{" "}
                      <span className="text-slate-400 font-mono">
                        ({emp.empCode})
                      </span>
                      <div className="text-[11px] text-slate-500">
                        {emp.department}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => selectSinglePerson(emp.id)}
                    title="Select only this employee"
                    className="px-2 py-0.5 rounded bg-slate-100 hover:bg-indigo-100 text-[10px] font-semibold text-slate-600 hover:text-indigo-700 cursor-pointer"
                  >
                    Only
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Period Selector (Year vs Date Range) + Live Preview */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex p-1 rounded-xl bg-slate-100">
              <button
                type="button"
                onClick={() => setPeriodMode("YEAR")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  periodMode === "YEAR"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600"
                }`}
              >
                Full Year
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode("RANGE")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  periodMode === "RANGE"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600"
                }`}
              >
                Custom Date Range
              </button>
            </div>

            {periodMode === "YEAR" ? (
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-500">
                  Year:
                </span>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                >
                  {[
                    Number(currentYear) - 1,
                    Number(currentYear),
                    Number(currentYear) + 1,
                  ].map((yr) => (
                    <option key={yr} value={String(yr)}>
                      {yr} (Jan 1 – Dec 31)
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold"
                />
              </div>
            )}
          </div>

          {/* Live Summary Preview Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">
                Preview ({effectiveStart} → {effectiveEnd})
              </span>
              <span className="font-semibold text-rose-700">
                Total LOP Salary Cut: ₹
                {totalDeductionAll.toLocaleString("en-IN", {
                  maximumFractionDigits: 2,
                })}
              </span>
            </div>
            <div className="max-h-44 overflow-y-auto overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[10px] font-semibold uppercase text-slate-400">
                    <th className="py-2 px-3">Staff</th>
                    <th className="py-2 px-2 text-center">Free</th>
                    <th className="py-2 px-2 text-center">CL/SL/PL</th>
                    <th className="py-2 px-2 text-center text-rose-600">
                      Unpaid
                    </th>
                    <th className="py-2 px-3 text-right text-rose-700">
                      Salary Cut
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedEmpIds.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-6 text-center text-slate-400"
                      >
                        Select at least one employee on the left to preview &
                        export.
                      </td>
                    </tr>
                  ) : (
                    summaryRows.map((r) => (
                      <tr key={r.employeeId}>
                        <td className="py-2 px-3 font-medium text-slate-800">
                          {r.name}{" "}
                          <span className="text-[10px] text-slate-400">
                            ({r.empCode})
                          </span>
                        </td>
                        <td className="py-2 px-2 text-center font-semibold text-teal-700">
                          {r.freeUsed}
                        </td>
                        <td className="py-2 px-2 text-center text-slate-600">
                          {r.casualUsed + r.sickUsed + r.paidUsed}
                        </td>
                        <td className="py-2 px-2 text-center font-bold text-rose-600">
                          {r.unpaidUsed}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-rose-700">
                          ₹{r.totalSalaryDeducted.toLocaleString("en-IN")}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
