"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWorkspaceSession } from "@/components/AppShell";
import { canWriteAllOnRoute, canWriteOnRoute } from "@/lib/rbac";
import { InfoTooltip } from "@/components/InfoTooltip";
import { isContractBasedEmployment } from "@/lib/contract-rules";
import {
  Download,
  Edit3,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";

interface EmployeeOption {
  id: string;
  empCode: string;
  name: string;
  department: string;
  designation: string;
  jobRole?: string | null;
  linkedRole?: string | null;
  isContractBased?: boolean;
  shiftName?: string;
  employeeType?: string;
  workType?: string;
  joinDate: string;
  contractEndDate?: string | null;
  standardHours: number;
  monthlySalary: number;
  basicSalary: number;
  salaryPerHour?: number;
  tdsDeduction?: number;
  tdsMode?: string;
  tdsPercent?: number;
}

interface ContractRecord {
  id: string;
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
  meta: {
    basicSalary?: number;
    monthlyCtc?: number;
    salaryPerHour?: number;
    annualCtc?: number;
    tdsMode?: string;
    tdsPercent?: number;
    tdsDeduction?: number;
    employeeType?: string;
    wageType?: string;
    payFrequency?: string;
    filingStatus?: string;
    department?: string;
    designation?: string;
    jobRole?: string;
    shiftName?: string;
    workType?: string;
    noticeDays?: number;
  };
}

const FILING_STATUS_OPTIONS = [
  "India — New Regime (FY 2025-26)",
  "India — Old Regime (FY 2025-26)",
  "Flat 10% Professional / Consultant TDS",
  "Exempt / Below Taxable Threshold",
];

function calcHourly(
  monthlyCtc: number,
  hours = 8,
  monthlyWorkingDays = 26
): number {
  return (
    Math.round(
      (monthlyCtc / Math.max(1, hours * Math.max(1, monthlyWorkingDays))) * 100
    ) / 100
  );
}

export default function EmployeeContractsPanel({
  onContractSynced,
}: {
  onContractSynced?: () => void;
}) {
  const { user, currentRouteAccess } = useWorkspaceSession();
  const isReadOnly = !canWriteOnRoute(currentRouteAccess);
  const isAdminOrManager =
    user?.role?.toUpperCase() === "ADMIN" ||
    user?.role?.toUpperCase() === "MANAGER" ||
    canWriteAllOnRoute(currentRouteAccess);
  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [monthWorkDays, setMonthWorkDays] = useState<number>(26);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [wageFilter, setWageFilter] = useState("ALL");

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<ContractRecord | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    employeeId: "",
    employeeType: "Permanent",
    wageType: "Monthly",
    payFrequency: "Monthly",
    filingStatus: FILING_STATUS_OPTIONS[0],
    department: "Operations",
    designation: "Executive",
    jobRole: "",
    shiftName: "General Shift (09:00 - 18:00)",
    workType: "On-Site",
    title: "Permanent Employment Contract",
    notes: "Notice Period: 30 Days",
    basicSalary: "20000",
    monthlyCtc: "40000",
    salaryPerHour: "181",
    tdsMode: "AMOUNT" as "AMOUNT" | "PERCENT",
    tdsPercent: "0",
    tdsDeduction: "0",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: "",
    status: "ACTIVE",
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, eRes] = await Promise.all([
        fetch("/api/hr-records?module=PAYROLL&category=CONTRACT"),
        fetch("/api/attendance/employees?includeInactive=true"),
      ]);
      if (cRes.ok) {
        const d = await cRes.json();
        setContracts(d.records || []);
      }
      if (eRes.ok) {
        const d = await eRes.json();
        setEmployees(d.employees || []);
        if (d.workingDaysBreakdown?.workingDaysInMonth > 0) {
          setMonthWorkDays(d.workingDaysBreakdown.workingDaysInMonth);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const isEmpContract = useCallback(
    (emp?: EmployeeOption | null) =>
      emp
        ? isContractBasedEmployment({
            employeeType: emp.employeeType,
            roleName: emp.linkedRole,
            jobRole: emp.jobRole,
            isContractRole: emp.isContractBased,
          })
        : false,
    []
  );

  const contractEligibleEmployees = useMemo(
    () => employees.filter((e) => isEmpContract(e)),
    [employees, isEmpContract]
  );

  const filteredContracts = useMemo(() => {
    return contracts.filter((c) => {
      const emp = employees.find((e) => e.id === c.employeeId);
      if (
        !isEmpContract(emp) &&
        !isContractBasedEmployment({
          employeeType: c.meta?.employeeType,
          jobRole: c.meta?.jobRole,
          isContractRole: false,
        })
      ) {
        return false;
      }
      if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
      const wType = c.meta?.wageType || "Monthly";
      if (wageFilter !== "ALL" && wType !== wageFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = [
          c.title,
          c.subtitle || "",
          c.employee?.name || emp?.name || "",
          c.employee?.empCode || emp?.empCode || "",
          c.employee?.department || emp?.department || "",
          c.meta?.filingStatus || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contracts, employees, statusFilter, wageFilter, search, isEmpContract]);

  function selectEmployeeInForm(empId: string) {
    const emp = employees.find((e) => e.id === empId);
    if (!emp) {
      setForm((prev) => ({ ...prev, employeeId: empId }));
      return;
    }
    const ctc = emp.monthlySalary || 30000;
    const basic = emp.basicSalary || Math.round(ctc * 0.5);
    const hourly =
      emp.salaryPerHour && emp.salaryPerHour > 0
        ? emp.salaryPerHour
        : calcHourly(ctc, emp.standardHours, monthWorkDays);
    const eType = emp.employeeType || "Permanent";
    const tMode: "AMOUNT" | "PERCENT" =
      emp.tdsMode === "PERCENT" ? "PERCENT" : "AMOUNT";
    const tAmt = emp.tdsDeduction ?? 0;
    const tPct =
      emp.tdsPercent && emp.tdsPercent > 0
        ? emp.tdsPercent
        : ctc > 0 && tAmt > 0
        ? Math.round(((tAmt / ctc) * 100) * 100) / 100
        : 0;

    setForm((prev) => ({
      ...prev,
      employeeId: emp.id,
      employeeType: eType,
      department: emp.department || "Operations",
      designation: emp.designation || "Executive",
      jobRole: emp.jobRole || "",
      shiftName: emp.shiftName || "General Shift (09:00 - 18:00)",
      workType: emp.workType || "On-Site",
      title: `${eType} Employment Contract`,
      basicSalary: String(basic),
      monthlyCtc: String(ctc),
      salaryPerHour: String(hourly),
      tdsMode: tMode,
      tdsPercent: String(tPct),
      tdsDeduction: String(tAmt),
      startDate: emp.joinDate || prev.startDate,
      endDate: emp.contractEndDate || "",
    }));
  }

  function handleMonthlyCtcChange(val: string) {
    const num = Math.max(0, Number(val || 0));
    const basic = Math.round(num * 0.5);
    const emp = employees.find((e) => e.id === form.employeeId);
    const hourly = calcHourly(num, emp?.standardHours || 8, monthWorkDays);
    setForm((prev) => {
      const nextTdsAmt =
        prev.tdsMode === "PERCENT"
          ? Math.round(
              ((num * Math.max(0, Number(prev.tdsPercent || 0))) / 100) * 100
            ) / 100
          : Math.max(0, Number(prev.tdsDeduction || 0));
      const nextTdsPct =
        prev.tdsMode === "PERCENT"
          ? Math.max(0, Number(prev.tdsPercent || 0))
          : num > 0
          ? Math.round(((nextTdsAmt / num) * 100) * 100) / 100
          : 0;
      return {
        ...prev,
        monthlyCtc: val,
        basicSalary: String(basic),
        salaryPerHour: String(hourly),
        tdsDeduction:
          prev.tdsMode === "PERCENT" ? String(nextTdsAmt) : prev.tdsDeduction,
        tdsPercent:
          prev.tdsMode === "PERCENT" ? prev.tdsPercent : String(nextTdsPct),
      };
    });
  }

  function handleContractTdsModeChange(mode: "AMOUNT" | "PERCENT") {
    setForm((prev) => {
      const ctc = Math.max(0, Number(prev.monthlyCtc || 0));
      if (mode === "PERCENT") {
        const curAmt = Math.max(0, Number(prev.tdsDeduction || 0));
        const existingPct = Math.max(0, Number(prev.tdsPercent || 0));
        const derivedPct =
          existingPct > 0
            ? Math.min(100, existingPct)
            : ctc > 0
            ? Math.min(100, Math.round(((curAmt / ctc) * 100) * 100) / 100)
            : 0;
        const computedAmt =
          Math.round(((ctc * derivedPct) / 100) * 100) / 100;
        return {
          ...prev,
          tdsMode: "PERCENT",
          tdsPercent: String(derivedPct),
          tdsDeduction: String(computedAmt),
        };
      }
      return { ...prev, tdsMode: "AMOUNT" };
    });
  }

  function handleContractTdsAmountChange(val: string) {
    const amt = Math.max(0, Number(val || 0));
    setForm((prev) => {
      const ctc = Math.max(0, Number(prev.monthlyCtc || 0));
      const pct = ctc > 0 ? Math.round(((amt / ctc) * 100) * 100) / 100 : 0;
      return {
        ...prev,
        tdsMode: "AMOUNT",
        tdsDeduction: val,
        tdsPercent: String(pct),
      };
    });
  }

  function handleContractTdsPercentChange(val: string) {
    const pct = Math.min(100, Math.max(0, Number(val || 0)));
    setForm((prev) => {
      const ctc = Math.max(0, Number(prev.monthlyCtc || 0));
      const amt = Math.round(((ctc * pct) / 100) * 100) / 100;
      return {
        ...prev,
        tdsMode: "PERCENT",
        tdsPercent: val,
        tdsDeduction: String(amt),
      };
    });
  }

  function openNew() {
    setEditing(null);
    const first = contractEligibleEmployees[0];
    const ctc = first?.monthlySalary || 40000;
    const basic = first?.basicSalary || Math.round(ctc * 0.5);
    const hourly =
      first?.salaryPerHour ||
      calcHourly(ctc, first?.standardHours || 8, monthWorkDays);
    const tMode: "AMOUNT" | "PERCENT" =
      first?.tdsMode === "PERCENT" ? "PERCENT" : "AMOUNT";
    const tAmt = first?.tdsDeduction ?? 0;
    const tPct =
      first?.tdsPercent && first.tdsPercent > 0
        ? first.tdsPercent
        : ctc > 0 && tAmt > 0
        ? Math.round(((tAmt / ctc) * 100) * 100) / 100
        : 0;
    setForm({
      employeeId: first?.id || "",
      employeeType: first?.employeeType || "Contract",
      wageType: "Monthly",
      payFrequency: "Monthly",
      filingStatus: FILING_STATUS_OPTIONS[0],
      department: first?.department || "Operations",
      designation: first?.designation || "Executive",
      jobRole: first?.jobRole || "",
      shiftName: first?.shiftName || "General Shift (09:00 - 18:00)",
      workType: first?.workType || "On-Site",
      title: `${first?.employeeType || "Contract"} Employment Contract`,
      notes: "Notice Period: 30 Days",
      basicSalary: String(basic),
      monthlyCtc: String(ctc),
      salaryPerHour: String(hourly),
      tdsMode: tMode,
      tdsPercent: String(tPct),
      tdsDeduction: String(tAmt),
      startDate: first?.joinDate || new Date().toISOString().slice(0, 10),
      endDate: first?.contractEndDate || "",
      status: "ACTIVE",
    });
    setShowModal(true);
  }

  function openEdit(rec: ContractRecord) {
    setEditing(rec);
    const emp = employees.find((e) => e.id === rec.employeeId);
    const ctc =
      rec.meta?.monthlyCtc ??
      (rec.amount ? Math.round(rec.amount / 12) : emp?.monthlySalary ?? 30000);
    const basic =
      rec.meta?.basicSalary ?? emp?.basicSalary ?? Math.round(ctc * 0.5);
    const hourly =
      rec.meta?.salaryPerHour ??
      emp?.salaryPerHour ??
      calcHourly(ctc, emp?.standardHours || 8, monthWorkDays);
    const rawMode = rec.meta?.tdsMode || emp?.tdsMode || "AMOUNT";
    const tMode: "AMOUNT" | "PERCENT" =
      rawMode === "PERCENT" ? "PERCENT" : "AMOUNT";
    const tAmt = rec.meta?.tdsDeduction ?? emp?.tdsDeduction ?? 0;
    const tPct =
      rec.meta?.tdsPercent ??
      (emp?.tdsPercent && emp.tdsPercent > 0
        ? emp.tdsPercent
        : ctc > 0 && tAmt > 0
        ? Math.round(((tAmt / ctc) * 100) * 100) / 100
        : 0);

    setForm({
      employeeId: rec.employeeId || "",
      employeeType: rec.meta?.employeeType || emp?.employeeType || "Permanent",
      wageType: rec.meta?.wageType || "Monthly",
      payFrequency: rec.meta?.payFrequency || "Monthly",
      filingStatus: rec.meta?.filingStatus || FILING_STATUS_OPTIONS[0],
      department: rec.meta?.department || emp?.department || "Operations",
      designation: rec.meta?.designation || emp?.designation || "Executive",
      jobRole: rec.meta?.jobRole || emp?.jobRole || "",
      shiftName:
        rec.meta?.shiftName ||
        emp?.shiftName ||
        "General Shift (09:00 - 18:00)",
      workType: rec.meta?.workType || emp?.workType || "On-Site",
      title: rec.title,
      notes: rec.subtitle || "",
      basicSalary: String(basic),
      monthlyCtc: String(ctc),
      salaryPerHour: String(hourly),
      tdsMode: tMode,
      tdsPercent: String(tPct),
      tdsDeduction: String(tAmt),
      startDate: rec.date || emp?.joinDate || "",
      endDate: rec.endDate || emp?.contractEndDate || "",
      status: rec.status,
    });
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const monthlyCtc = Math.max(0, Number(form.monthlyCtc || 0));
      const basicSalary = Math.max(0, Number(form.basicSalary || 0));
      const salaryPerHour = Math.max(0, Number(form.salaryPerHour || 0));
      const annualCtc = Math.round(monthlyCtc * 12);
      const tdsPercent = Math.min(100, Math.max(0, Number(form.tdsPercent || 0)));
      const tdsDeduction =
        form.tdsMode === "PERCENT"
          ? Math.round(((monthlyCtc * tdsPercent) / 100) * 100) / 100
          : Math.max(0, Number(form.tdsDeduction || 0));

      const payload = {
        module: "PAYROLL",
        category: "CONTRACT",
        title: form.title,
        subtitle:
          form.notes ||
          `${form.wageType} (${form.payFrequency}) • ${form.filingStatus}`,
        status: form.status,
        employeeId: form.employeeId || null,
        amount: annualCtc,
        date: form.startDate || null,
        endDate: form.endDate || null,
        meta: {
          basicSalary,
          monthlyCtc,
          salaryPerHour,
          annualCtc,
          tdsMode: form.tdsMode,
          tdsPercent,
          tdsDeduction,
          employeeType: form.employeeType,
          wageType: form.wageType,
          payFrequency: form.payFrequency,
          filingStatus: form.filingStatus,
          department: form.department,
          designation: form.designation,
          jobRole: form.jobRole,
          shiftName: form.shiftName,
          workType: form.workType,
        },
      };

      const url = editing
        ? `/api/hr-records/${editing.id}`
        : "/api/hr-records";
      const method = editing ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setShowModal(false);
        await loadAll();
        onContractSynced?.();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this employment contract?")) return;
    const res = await fetch(`/api/hr-records/${id}`, { method: "DELETE" });
    if (res.ok) await loadAll();
  }

  function exportCSV() {
    const headers = [
      "Employee",
      "Emp Code",
      "Contract Title",
      "Wage Type",
      "Pay Frequency",
      "Filing Status",
      "Basic Salary (INR)",
      "Monthly CTC (INR)",
      "Salary Per Hour (INR)",
      "Annual CTC (INR)",
      "Start Date",
      "Contract End Date",
      "Status",
    ];
    const rows = filteredContracts.map((c) => {
      const emp = employees.find((e) => e.id === c.employeeId);
      const ctc =
        c.meta?.monthlyCtc ??
        (c.amount ? Math.round(c.amount / 12) : emp?.monthlySalary ?? 0);
      const basic = c.meta?.basicSalary ?? emp?.basicSalary ?? 0;
      const hourly = c.meta?.salaryPerHour ?? emp?.salaryPerHour ?? 0;
      return [
        c.employee?.name || emp?.name || "",
        c.employee?.empCode || emp?.empCode || "",
        c.title,
        c.meta?.wageType || "Monthly",
        c.meta?.payFrequency || "Monthly",
        c.meta?.filingStatus || FILING_STATUS_OPTIONS[0],
        basic,
        ctc,
        hourly,
        c.amount ?? ctc * 12,
        c.date || "",
        c.endDate || "",
        c.status,
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(",");
    });
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "employee-contracts.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-bold text-slate-900 text-base">
              Contract-Based Compensation & Agreements
            </h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
              <RefreshCw className="w-3 h-3" />
              Contract / Consultant Roles Only
            </span>
            <InfoTooltip text="Only Contract, Consultant, Freelancer, Retainer personnel or Roles marked Contract-Based in Role Settings appear here. Regular employees use Monthly Salary Breakdown & Statutory Deductions." />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage Contract Fee, Wage Type, Filing Status & TDS — synced live with Contract Employees
          </p>
        </div>

        {!isReadOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={exportCSV}
              className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Contracts</span>
            </button>
            <button
              type="button"
              onClick={openNew}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New / Update Contract</span>
            </button>
          </div>
        )}
      </div>

      {/* Horilla Contract Filter Bar */}
      <div className="px-6 py-3 bg-slate-50/60 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search employee, badge ID, department, filing status..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={wageFilter}
            onChange={(e) => setWageFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All Wage Types</option>
            <option value="Monthly">Monthly Wage</option>
            <option value="Daily">Daily Wage</option>
            <option value="Hourly">Hourly Wage</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All Status ({contracts.length})</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="DRAFT">DRAFT</option>
            <option value="EXPIRED">EXPIRED</option>
            <option value="TERMINATED">TERMINATED</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th className="py-3 px-5">Employee</th>
              <th className="py-3 px-4">Contract & Filing Status</th>
              <th className="py-3 px-4">Wage / Frequency</th>
              <th className="py-3 px-4">Basic Salary</th>
              <th className="py-3 px-4">Monthly CTC</th>
              <th className="py-3 px-4">Hourly Rate</th>
              <th className="py-3 px-4">Start → End Date</th>
              <th className="py-3 px-4">Status</th>
              {!isReadOnly && (
                <th className="py-3 px-5 text-right">Actions</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td
                  colSpan={9}
                  className="py-10 text-center text-xs text-slate-500"
                >
                  Loading contracts...
                </td>
              </tr>
            ) : filteredContracts.length === 0 ? (
              <tr>
                <td
                  colSpan={9}
                  className="py-10 text-center text-xs text-slate-500"
                >
                  {isReadOnly ? (
                    "No contracts match your filter."
                  ) : (
                    <>
                      No contracts match your filter. Click &ldquo;New / Update
                      Contract&rdquo; to create one.
                    </>
                  )}
                </td>
              </tr>
            ) : (
              filteredContracts.map((c) => {
                const emp = employees.find((e) => e.id === c.employeeId);
                const ctc =
                  c.meta?.monthlyCtc ??
                  (c.amount
                    ? Math.round(c.amount / 12)
                    : emp?.monthlySalary ?? 0);
                const basic =
                  c.meta?.basicSalary ??
                  emp?.basicSalary ??
                  Math.round(ctc * 0.5);
                const hourly =
                  c.meta?.salaryPerHour ??
                  emp?.salaryPerHour ??
                  calcHourly(ctc, emp?.standardHours || 8, monthWorkDays);
                const badgeCls =
                  c.status === "ACTIVE"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : c.status === "DRAFT"
                    ? "bg-amber-50 text-amber-700 border-amber-200"
                    : "bg-slate-100 text-slate-600 border-slate-200";

                return (
                  <tr key={c.id} className="hover:bg-slate-50/50">
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-slate-900">
                        {c.employee?.name || emp?.name || "Unassigned"}
                      </div>
                      <div className="text-xs text-slate-400">
                        {c.employee?.empCode || emp?.empCode || ""} •{" "}
                        {c.meta?.department ||
                          c.employee?.department ||
                          emp?.department ||
                          ""}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-800">
                        {c.title}
                      </div>
                      <div className="text-[11px] text-indigo-600 font-medium mt-0.5">
                        {c.meta?.filingStatus || FILING_STATUS_OPTIONS[0]}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      <div className="font-semibold text-slate-800">
                        {c.meta?.wageType || "Monthly"}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {c.meta?.payFrequency || "Monthly"}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-800 whitespace-nowrap">
                      ₹{basic.toLocaleString("en-IN")}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-indigo-700 whitespace-nowrap">
                      ₹{ctc.toLocaleString("en-IN")}/mo
                      <div className="text-[10px] font-normal text-slate-400">
                        ₹{(ctc * 12).toLocaleString("en-IN")}/yr
                        {(c.meta?.tdsDeduction ?? emp?.tdsDeduction ?? 0) > 0
                          ? ` • TDS: ₹${(
                              c.meta?.tdsDeduction ??
                              emp?.tdsDeduction ??
                              0
                            ).toLocaleString("en-IN")}${
                              (c.meta?.tdsMode || emp?.tdsMode) === "PERCENT"
                                ? ` (${
                                    c.meta?.tdsPercent ?? emp?.tdsPercent ?? 0
                                  }%)`
                                : ""
                            }`
                          : ""}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-teal-700 whitespace-nowrap">
                      ₹{hourly}/hr
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {c.date || emp?.joinDate || "—"} →{" "}
                      {c.endDate || emp?.contractEndDate || "Ongoing"}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${badgeCls}`}
                      >
                        {c.status}
                      </span>
                    </td>
                    {!isReadOnly && (
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            title="Edit Contract & Sync Employee Salary"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(c.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {!isReadOnly && showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-bold text-slate-900">
                  {editing
                    ? "Edit Employee Contract & Compensation"
                    : "Create / Sync Employee Contract"}
                </h3>
                <p className="text-[11px] text-indigo-600">
                  Updates Employee Basic Salary, Monthly CTC, Hourly Rate & Work
                  Info automatically
                </p>
              </div>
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Employee *
                  </label>
                  <select
                    required
                    value={form.employeeId}
                    onChange={(e) => selectEmployeeInForm(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold"
                  >
                    <option value="">
                      {contractEligibleEmployees.length === 0
                        ? "No Contract-Based Employees Found"
                        : "Select Contract-Based Employee"}
                    </option>
                    {contractEligibleEmployees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name} ({e.empCode}) — {e.employeeType || "Contract"}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Contract Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="DRAFT">DRAFT</option>
                    <option value="EXPIRED">EXPIRED</option>
                    <option value="TERMINATED">TERMINATED</option>
                  </select>
                </div>
              </div>

              {/* Wage Type, Pay Frequency, Tax Filing Status */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Wage Type
                  </label>
                  <select
                    value={form.wageType}
                    onChange={(e) =>
                      setForm({ ...form, wageType: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                  >
                    <option value="Monthly">Monthly</option>
                    <option value="Daily">Daily</option>
                    <option value="Hourly">Hourly</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Pay Frequency
                  </label>
                  <select
                    value={form.payFrequency}
                    onChange={(e) =>
                      setForm({ ...form, payFrequency: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                  >
                    <option value="Monthly">Monthly</option>
                    <option value="Semi-Monthly">Semi-Monthly</option>
                    <option value="Weekly">Weekly</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Tax Filing Status
                  </label>
                  <select
                    value={form.filingStatus}
                    onChange={(e) =>
                      setForm({ ...form, filingStatus: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                  >
                    {FILING_STATUS_OPTIONS.map((fs) => (
                      <option key={fs} value={fs}>
                        {fs}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Work Info synced to Employee */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Contract Type
                  </label>
                  <select
                    value={form.employeeType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        employeeType: e.target.value,
                        title: `${e.target.value} Employment Contract`,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                  >
                    <option value="Permanent">Permanent</option>
                    <option value="Probation">Probation</option>
                    <option value="Contract">Fixed-Term</option>
                    <option value="Intern">Intern</option>
                    <option value="Part-Time">Part-Time</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Department
                  </label>
                  <input
                    type="text"
                    value={form.department}
                    onChange={(e) =>
                      setForm({ ...form, department: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Job Position
                  </label>
                  <input
                    type="text"
                    value={form.designation}
                    onChange={(e) =>
                      setForm({ ...form, designation: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Work Type
                  </label>
                  <select
                    value={form.workType}
                    onChange={(e) =>
                      setForm({ ...form, workType: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                  >
                    <option value="On-Site">On-Site</option>
                    <option value="Hybrid">Hybrid</option>
                    <option value="Remote">Remote</option>
                  </select>
                </div>
              </div>

              {/* Salary (from the contract) */}
              <div className="p-4 rounded-xl bg-indigo-50/50 border border-indigo-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                    Salary (Synced with Employee Profile)
                  </span>
                  <Link
                    href="/employees?tab=employees"
                    className="text-[11px] font-semibold text-indigo-600 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Employee Directory</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Basic Salary (₹) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={form.basicSalary}
                      onChange={(e) =>
                        setForm({ ...form, basicSalary: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-indigo-800 mb-1">
                      Monthly CTC (₹) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={form.monthlyCtc}
                      onChange={(e) => handleMonthlyCtcChange(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-indigo-300 bg-white text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-teal-800 mb-1">
                      Hourly Wage (₹/hr)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={form.salaryPerHour}
                      onChange={(e) =>
                        setForm({ ...form, salaryPerHour: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="block text-xs font-semibold text-rose-700">
                        TDS Deduction
                      </label>
                      {isAdminOrManager && (
                        <div className="inline-flex rounded-lg border border-rose-200 bg-white p-0.5 text-[10px] font-bold">
                          <button
                            type="button"
                            onClick={() => handleContractTdsModeChange("AMOUNT")}
                            className={`px-1.5 py-0.5 rounded-md transition cursor-pointer ${
                              form.tdsMode === "AMOUNT"
                                ? "bg-rose-600 text-white"
                                : "text-slate-600 hover:bg-rose-50"
                            }`}
                          >
                            ₹ Amt
                          </button>
                          <button
                            type="button"
                            onClick={() => handleContractTdsModeChange("PERCENT")}
                            className={`px-1.5 py-0.5 rounded-md transition cursor-pointer ${
                              form.tdsMode === "PERCENT"
                                ? "bg-rose-600 text-white"
                                : "text-slate-600 hover:bg-rose-50"
                            }`}
                          >
                            %
                          </button>
                        </div>
                      )}
                    </div>
                    {form.tdsMode === "PERCENT" ? (
                      <div className="relative">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          disabled={!isAdminOrManager}
                          value={form.tdsPercent}
                          onChange={(e) =>
                            handleContractTdsPercentChange(e.target.value)
                          }
                          className="w-full pl-3 pr-7 py-2 rounded-xl border border-rose-200 bg-white text-sm font-bold disabled:opacity-60"
                        />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-rose-600">
                          %
                        </span>
                      </div>
                    ) : (
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-rose-600">
                          ₹
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          disabled={!isAdminOrManager}
                          value={form.tdsDeduction}
                          onChange={(e) =>
                            handleContractTdsAmountChange(e.target.value)
                          }
                          className="w-full pl-6 pr-2.5 py-2 rounded-xl border border-rose-200 bg-white text-sm font-bold disabled:opacity-60"
                        />
                      </div>
                    )}
                    <div className="text-[10px] font-medium text-rose-700/90 mt-1">
                      {form.tdsMode === "PERCENT"
                        ? `= ₹${Number(form.tdsDeduction || 0).toLocaleString(
                            "en-IN"
                          )}/mo`
                        : `≈ ${Number(form.tdsPercent || 0)}% of CTC`}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Contract Start Date
                  </label>
                  <input
                    type="date"
                    value={form.startDate}
                    onChange={(e) =>
                      setForm({ ...form, startDate: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Contract End Date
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
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  Contract Note & Terms
                </label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Notice Period: 30 Days • LOP Pre-Tax"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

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
                  {saving ? "Saving & Syncing..." : "Save Contract"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
