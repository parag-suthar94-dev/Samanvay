"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ShieldCheck,
  Upload,
  Users,
  X,
} from "lucide-react";
import InfoTooltip from "@/components/InfoTooltip";
import { downloadCsvFile, parseCsvText } from "@/lib/csv-utils";

interface RoleOption {
  roleName: string;
  label: string;
  isContractBased?: boolean;
}

interface EmployeeBulkImportExportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => void | Promise<void>;
}

const EMPLOYEE_SAMPLE_HEADERS = [
  "EmpCode",
  "FirstName",
  "LastName",
  "FullName",
  "Email",
  "Phone",
  "Gender",
  "Department",
  "Designation",
  "JobRole",
  "LinkedRole",
  "WorkType",
  "EmployeeType",
  "ShiftName",
  "Company",
  "WorkLocation",
  "JoinDate",
  "ContractEndDate",
  "StandardHours",
  "MonthlySalary",
  "BasicSalary",
  "HraSalary",
  "SpecialAllowance",
  "PfDeduction",
  "PtDeduction",
  "TdsMode",
  "TdsPercent",
  "TdsDeduction",
  "FreeLeaveQuota",
  "CasualLeaveQuota",
  "SickLeaveQuota",
  "PaidLeaveQuota",
  "BankName",
  "BankAccountNo",
  "IfscCode",
  "BankBranch",
  "PanNumber",
  "Address",
  "City",
  "State",
  "Country",
  "Zip",
  "IsActive",
];

const EMPLOYEE_SAMPLE_ROWS = [
  [
    "EMP-201",
    "Rohan",
    "Kulkarni",
    "Rohan Kulkarni",
    "rohan.k@company.com",
    "+91 9825011223",
    "Male",
    "Engineering",
    "Senior Backend Engineer",
    "Software Engineer",
    "EMPLOYEE",
    "Hybrid",
    "Permanent",
    "General Shift (09:00 - 18:00)",
    "OpsPulse Enterprises Pvt. Ltd.",
    "Head Office",
    "2026-04-01",
    "",
    "8.5",
    "60000",
    "30000",
    "18000",
    "12000",
    "1800",
    "200",
    "PERCENT",
    "10",
    "6000",
    "12",
    "12",
    "10",
    "15",
    "HDFC Bank",
    "50100234890123",
    "HDFC0000124",
    "SG Highway",
    "ABCDE1234F",
    "12B Corporate Park",
    "Ahmedabad",
    "Gujarat",
    "India",
    "380054",
    "true",
  ],
  [
    "CON-202",
    "Meera",
    "Deshmukh",
    "Meera Deshmukh",
    "meera.consultant@company.com",
    "+91 9900112233",
    "Female",
    "Finance",
    "Chartered Consultant",
    "Contractor",
    "CONTRACTOR",
    "Remote",
    "Contract",
    "Flexible Hybrid Shift (10:00 - 19:00)",
    "OpsPulse Enterprises Pvt. Ltd.",
    "Remote",
    "2026-04-01",
    "2027-03-31",
    "8",
    "85000",
    "85000",
    "0",
    "0",
    "0",
    "0",
    "PERCENT",
    "10",
    "8500",
    "6",
    "0",
    "0",
    "0",
    "ICICI Bank",
    "000401998877",
    "ICIC0000004",
    "Bandra West",
    "XYZPK5678L",
    "704 Sea Breeze",
    "Mumbai",
    "Maharashtra",
    "India",
    "400050",
    "true",
  ],
];

const ROLE_PROFILE_SAMPLE_HEADERS = [
  "RoleCode",
  "Label",
  "Description",
  "IsContractBased",
  "PolicyAccess",
  "ModuleAccessJson",
  "ProfileAccessJson",
  "DocumentAccessJson",
];

const ROLE_PROFILE_SAMPLE_ROWS = [
  [
    "VENDOR_ACCOUNTANT",
    "Vendor & Billing Accountant",
    "Limited accounts role permitted to raise invoices on organization and view own billing history",
    "false",
    "READ",
    JSON.stringify({
      dashboard: "READ",
      invoices: "WRITE",
      "invoices:raise-invoice": "WRITE",
      "invoices:generator": "NONE",
      "invoices:templates": "NONE",
      "invoices:clients": "READ",
    }),
    JSON.stringify({}),
    JSON.stringify({ canView: true, canDownload: true }),
  ],
  [
    "RETAINER_ADVISOR",
    "Contract Retainer Advisor",
    "Contract-based external advisor compensated via contract fee and TDS",
    "true",
    "NONE",
    JSON.stringify({
      dashboard: "READ",
      "my-profile": "WRITE",
      invoices: "WRITE",
      "invoices:raise-invoice": "WRITE",
    }),
    JSON.stringify({}),
    JSON.stringify({ canView: true, canDownload: true }),
  ],
];

export default function EmployeeBulkImportExportModal({
  open,
  onClose,
  onImported,
}: EmployeeBulkImportExportModalProps) {
  const [activeMode, setActiveMode] = useState<"EMPLOYEES" | "ROLE_PROFILES">(
    "EMPLOYEES"
  );
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [importSummary, setImportSummary] = useState<{
    created: number;
    updated: number;
    errors: string[];
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    fetch("/api/roles")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.roles) setRoles(d.roles);
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  async function handleExportCsv() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const qs = new URLSearchParams({
        type: activeMode,
        role: roleFilter,
      });
      const res = await fetch(`/api/attendance/employees/import?${qs}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to export CSV.");
        return;
      }
      const suffix =
        roleFilter !== "ALL" ? `-${roleFilter.toLowerCase()}` : "";
      const fileName =
        activeMode === "EMPLOYEES"
          ? `employees-full-export${suffix}.csv`
          : `role-profiles-export${suffix}.csv`;
      downloadCsvFile(fileName, data.headers, data.rows);
      setMessage(`Exported ${data.count ?? data.rows?.length ?? 0} rows to ${fileName}.`);
    } catch {
      setError("Network error while exporting CSV.");
    } finally {
      setBusy(false);
    }
  }

  function handleDownloadSample() {
    if (activeMode === "EMPLOYEES") {
      downloadCsvFile(
        "sample-employees-bulk-import.csv",
        EMPLOYEE_SAMPLE_HEADERS,
        EMPLOYEE_SAMPLE_ROWS
      );
      setMessage(
        "Sample Employee CSV downloaded (includes both Permanent and Contract examples)."
      );
    } else {
      downloadCsvFile(
        "sample-role-profiles-import.csv",
        ROLE_PROFILE_SAMPLE_HEADERS,
        ROLE_PROFILE_SAMPLE_ROWS
      );
      setMessage("Sample Role Profile CSV downloaded.");
    }
    setError("");
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setBusy(true);
    setError("");
    setMessage("");
    setImportSummary(null);

    try {
      const text = await file.text();
      const parsed = parseCsvText(text);
      if (parsed.rows.length === 0) {
        setError("CSV file has no data rows.");
        return;
      }

      const res = await fetch("/api/attendance/employees/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: activeMode,
          rows: parsed.rows,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Import failed.");
        return;
      }
      setImportSummary({
        created: data.created || 0,
        updated: data.updated || 0,
        errors: data.errors || [],
      });
      setMessage(
        `Bulk import finished: ${data.created || 0} created, ${
          data.updated || 0
        } updated.`
      );
      await onImported();
    } catch {
      setError("Failed to parse or upload CSV file.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-base font-bold text-slate-900">
                  Bulk Import & Export — Employees & Role Profiles
                </h2>
                <InfoTooltip content="Import or export complete Employee records (salary breakdown vs contract compensation, bank, leave) OR full Role Permission profiles via CSV." />
              </div>
              <p className="text-xs text-slate-500">
                Download sample CSV templates first to guarantee column alignment
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
            <button
              type="button"
              onClick={() => {
                setActiveMode("EMPLOYEES");
                setError("");
                setMessage("");
                setImportSummary(null);
              }}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeMode === "EMPLOYEES"
                  ? "bg-white text-indigo-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Users className="w-4 h-4" />
              <span>All Employee Details</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveMode("ROLE_PROFILES");
                setError("");
                setMessage("");
                setImportSummary(null);
              }}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeMode === "ROLE_PROFILES"
                  ? "bg-white text-indigo-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>All Role Profile Details</span>
            </button>
          </div>

          {/* Filter by Role */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <span>
                {activeMode === "EMPLOYEES"
                  ? "Filter Employee Export by Role:"
                  : "Filter Role Profile Export:"}
              </span>
              <InfoTooltip content="Export every record or narrow the CSV down to a single workspace role such as EMPLOYEE, CONTRACTOR, or ACCOUNTANT." />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800"
            >
              <option value="ALL">All Roles</option>
              {roles.map((r) => (
                <option key={r.roleName} value={r.roleName}>
                  {r.label} ({r.roleName})
                  {r.isContractBased ? " • Contract" : ""}
                </option>
              ))}
            </select>
          </div>

          {/* 3 Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              data-ro-keep="true"
              onClick={handleDownloadSample}
              className="flex flex-col items-center justify-center gap-1.5 p-4 rounded-xl border border-indigo-200 bg-indigo-50/50 hover:bg-indigo-100/70 text-indigo-800 transition cursor-pointer"
            >
              <FileSpreadsheet className="w-5 h-5" />
              <span className="text-xs font-bold">Download Sample CSV</span>
              <span className="text-[10px] text-indigo-600/80 text-center">
                Pre-filled template columns
              </span>
            </button>

            <button
              type="button"
              data-ro-keep="true"
              disabled={busy}
              onClick={handleExportCsv}
              className="flex flex-col items-center justify-center gap-1.5 p-4 rounded-xl border border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100/70 text-emerald-800 transition cursor-pointer disabled:opacity-50"
            >
              <Download className="w-5 h-5" />
              <span className="text-xs font-bold">
                Export {activeMode === "EMPLOYEES" ? "Employees" : "Roles"} CSV
              </span>
              <span className="text-[10px] text-emerald-700/80 text-center">
                Full current records
              </span>
            </button>

            <label className="flex flex-col items-center justify-center gap-1.5 p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 transition cursor-pointer">
              <Upload className="w-5 h-5 text-indigo-600" />
              <span className="text-xs font-bold">
                {busy ? "Importing..." : "Upload & Import CSV"}
              </span>
              <span className="text-[10px] text-slate-500 text-center">
                Creates or updates by code
              </span>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                disabled={busy}
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-[11px] text-slate-600 space-y-1">
            {activeMode === "EMPLOYEES" ? (
              <>
                <p className="font-semibold text-slate-800">
                  Automatic Compensation Rule Applied on Import:
                </p>
                <p>
                  • For <strong>Permanent / Regular</strong> employees, Monthly
                  Salary is computed strictly as{" "}
                  <strong>BasicSalary + HraSalary + SpecialAllowance</strong>{" "}
                  and TDS is calculated against that monthly gross.
                </p>
                <p>
                  • For <strong>Contract / Consultant / Retainer</strong> staff
                  or Contract-Based roles, Monthly Salary &amp; TDS are taken
                  from <strong>MonthlySalary</strong> and synced to Payroll
                  Contracts.
                </p>
              </>
            ) : (
              <>
                <p className="font-semibold text-slate-800">
                  Role Profile CSV Import Behavior:
                </p>
                <p>
                  • Matches existing roles by <strong>RoleCode</strong> (or
                  creates new custom roles) and updates label, description,{" "}
                  <strong>IsContractBased</strong>, and JSON permissions for
                  modules, profile blocks, and documents.
                </p>
              </>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}
          {message && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{message}</span>
            </div>
          )}
          {importSummary && importSummary.errors.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs space-y-1 max-h-32 overflow-y-auto">
              <div className="font-bold">Row Warnings:</div>
              {importSummary.errors.map((errLine, idx) => (
                <div key={idx}>• {errLine}</div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
