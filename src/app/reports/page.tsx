"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useSearchParams } from "next/navigation";
import AppShell, { useWorkspaceSession } from "@/components/AppShell";
import SectionSubTabs from "@/components/SectionSubTabs";
import { canWriteOnRoute } from "@/lib/rbac";
import {
  Boxes,
  Briefcase,
  CalendarCheck2,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  IndianRupee,
  Laptop,
  Layers,
  Search,
  Star,
  Users,
  X,
} from "lucide-react";

type DatasetId =
  | "STOCK"
  | "EMPLOYEES"
  | "ATTENDANCE"
  | "PAYROLL"
  | "LEAVES"
  | "ASSETS"
  | "RECRUITMENT";

type ReportDomain =
  | "ALL"
  | "WORKFORCE"
  | "TIME_LEAVE"
  | "PAYROLL"
  | "TALENT"
  | "ASSETS_STOCK";

function getLocalMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
) {
  const lines = rows.map((r) =>
    r
      .map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`)
      .join(",")
  );
  const csv = [headers.join(","), ...lines].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function ReportsContent() {
  const searchParams = useSearchParams();
  const { currentRouteAccess } = useWorkspaceSession();
  const isReadOnly = !canWriteOnRoute(currentRouteAccess);
  const activeTab = searchParams.get("tab") || "standard";

  const [month, setMonth] = useState<string>(getLocalMonth);
  const [busyReport, setBusyReport] = useState<string | null>(null);
  const [domainFilter, setDomainFilter] = useState<ReportDomain>("ALL");
  const [favorites, setFavorites] = useState<string[]>(["PAYROLL", "ATTENDANCE"]);
  const [previewModal, setPreviewModal] = useState<{
    title: string;
    filename: string;
    headers: string[];
    rows: Array<Array<string | number | null | undefined>>;
  } | null>(null);

  // Explorer state
  const [dataset, setDataset] = useState<DatasetId>("STOCK");
  const [search, setSearch] = useState("");
  const [pivotColIndex, setPivotColIndex] = useState<number>(-1);
  const [explorerHeaders, setExplorerHeaders] = useState<string[]>([]);
  const [explorerRows, setExplorerRows] = useState<string[][]>([]);
  const [loadingExplorer, setLoadingExplorer] = useState(false);

  function toggleFavorite(key: string) {
    setFavorites((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  async function buildStandardReportData(reportKey: string): Promise<{
    title: string;
    filename: string;
    headers: string[];
    rows: Array<Array<string | number | null | undefined>>;
  }> {
    const year = month.slice(0, 4);

    if (reportKey === "STOCK") {
      const res = await fetch("/api/stock/items");
      const d = await res.json();
      const items = d.items || [];
      return {
        title: "Stock Valuation & Low-Stock Alert Report",
        filename: `standard-stock-inventory-${month}.csv`,
        headers: [
          "Item Name",
          "Stock Label",
          "SKU",
          "Quantity",
          "Unit",
          "Min Threshold",
          "Unit Cost (INR)",
          "Total Value (INR)",
          "Location",
        ],
        rows: items.map((i: Record<string, unknown>) => {
          const cat = i.category as { name?: string } | undefined;
          const qty = Number(i.quantity || 0);
          const cost = Number(i.unitCost || 0);
          return [
            String(i.name || ""),
            cat?.name || "",
            String(i.sku || ""),
            qty,
            String(i.unit || ""),
            Number(i.minThreshold || 0),
            cost,
            qty * cost,
            String(i.location || ""),
          ];
        }),
      };
    }

    if (reportKey === "ATTENDANCE") {
      const res = await fetch(`/api/attendance/monthly?month=${month}`);
      const d = await res.json();
      const summary = d.summary || [];
      return {
        title: `Monthly Attendance Summary (${month})`,
        filename: `standard-monthly-attendance-${month}.csv`,
        headers: [
          "Month",
          "Emp Code",
          "Employee Name",
          "Department",
          "Present Days",
          "Late Days",
          "Half Days",
          "Free Leave",
          "Unpaid LOP",
          "Absent",
          "Total Hours",
          "Attendance %",
        ],
        rows: summary.map((r: Record<string, unknown>) => {
          const emp = r.employee as Record<string, unknown>;
          const m = r.metrics as Record<string, unknown>;
          return [
            month,
            String(emp.empCode || ""),
            String(emp.name || ""),
            String(emp.department || ""),
            Number(m.presentDays || 0),
            Number(m.lateDays || 0),
            Number(m.halfDays || 0),
            Number(m.freeLeaveDays || 0),
            Number(m.unpaidLeaveDays || 0),
            Number(m.absentDays || 0),
            Number(m.totalHours || 0),
            `${m.attendancePct || 0}%`,
          ];
        }),
      };
    }

    if (reportKey === "LATE_OT") {
      const res = await fetch(`/api/attendance/daily?rangeMonth=${month}`);
      const d = await res.json();
      const records = d.records || [];
      return {
        title: `Late Arrival, Validation & Overtime Audit (${month})`,
        filename: `standard-late-overtime-audit-${month}.csv`,
        headers: [
          "Date",
          "Emp Code",
          "Employee",
          "Department",
          "Status",
          "Check-In",
          "Check-Out",
          "Worked Hours",
          "Overtime Hours",
          "Validated",
        ],
        rows: records.map((r: Record<string, unknown>) => {
          const emp = (r.employee || {}) as Record<string, unknown>;
          return [
            String(r.date || ""),
            String(emp.empCode || ""),
            String(emp.name || ""),
            String(emp.department || ""),
            String(r.status || ""),
            String(r.checkIn || "—"),
            String(r.checkOut || "—"),
            Number(r.hoursWorked || 0),
            Number(r.overtimeHours || 0),
            r.isValidated ? "YES" : "PENDING",
          ];
        }),
      };
    }

    if (reportKey === "PAYROLL") {
      const res = await fetch(`/api/payroll?month=${month}`);
      const d = await res.json();
      const rows = d.rows || [];
      return {
        title: `Monthly Payroll, Statutory & LOP Register (${month})`,
        filename: `standard-payroll-register-${month}.csv`,
        headers: [
          "Month",
          "Emp Code",
          "Employee",
          "Department",
          "Deduction Rule",
          "Present Days",
          "Total LOP Days",
          "Gross Salary",
          "LOP Cut",
          "PF + PT + TDS",
          "Net Payable",
          "Status",
        ],
        rows: rows.map((r: Record<string, unknown>) => {
          const emp = r.employee as Record<string, unknown>;
          const p = r.payroll as Record<string, unknown>;
          return [
            month,
            String(emp.empCode || ""),
            String(emp.name || ""),
            String(emp.department || ""),
            String(p.deductModeApplied || ""),
            Number(p.presentDays || 0),
            Number(p.totalLopDays || 0),
            Number(p.grossSalary || 0),
            Number(p.lopDeduction || 0).toFixed(2),
            Number(p.pfDeduction || 0) +
              Number(p.ptDeduction || 0) +
              Number(p.tdsDeduction || 0),
            Number(p.netPayable || 0).toFixed(2),
            String(p.status || ""),
          ];
        }),
      };
    }

    if (reportKey === "LEAVES") {
      const res = await fetch(`/api/attendance/leaves?year=${year}`);
      const d = await res.json();
      const leaves = d.leaves || [];
      return {
        title: `Annual Leave & Sandwich Salary-Cut Register (${year})`,
        filename: `standard-leave-register-${year}.csv`,
        headers: [
          "Emp Code",
          "Employee",
          "Department",
          "Leave Type",
          "Start Date",
          "End Date",
          "Total Days",
          "Sandwich Days",
          "Salary Cut (INR)",
          "Status",
        ],
        rows: leaves.map((lv: Record<string, unknown>) => {
          const emp = (lv.employee || {}) as Record<string, unknown>;
          return [
            String(emp.empCode || ""),
            String(emp.name || ""),
            String(emp.department || ""),
            String(lv.leaveType || ""),
            String(lv.startDate || ""),
            String(lv.endDate || ""),
            Number(lv.daysCount || 0),
            Number(lv.sandwichDaysAdded || 0),
            Number(lv.deductionAmount || 0),
            String(lv.status || ""),
          ];
        }),
      };
    }

    if (reportKey === "EMPLOYEES" || reportKey === "DIVERSITY") {
      const res = await fetch(
        `/api/attendance/employees?includeInactive=true&year=${year}`
      );
      const d = await res.json();
      const emps = d.employees || [];
      if (reportKey === "DIVERSITY") {
        return {
          title: "Joiners, Work-Type, Shift & Diversity Snapshot",
          filename: `standard-workforce-diversity-${year}.csv`,
          headers: [
            "Emp Code",
            "Name",
            "Gender",
            "Department",
            "Work Type",
            "Shift",
            "Reporting Manager",
            "Joining Date",
            "Active Status",
          ],
          rows: emps.map((e: Record<string, unknown>) => [
            String(e.empCode || ""),
            String(e.name || ""),
            String(e.gender || "Unspecified"),
            String(e.department || ""),
            String(e.workType || "On-Site"),
            String(e.shiftName || "Regular Shift"),
            String(e.reportingManager || "—"),
            String(e.joinDate || ""),
            e.isActive ? "ACTIVE" : "ARCHIVED",
          ]),
        };
      }
      return {
        title: "Employee Master, CTC & Bank Directory",
        filename: `standard-employee-master-${year}.csv`,
        headers: [
          "Emp Code",
          "Name",
          "Department",
          "Designation",
          "Joining Date",
          "Monthly Salary",
          "Free Leave Quota",
          "Bank Name",
          "Account No",
          "PAN",
          "Active",
        ],
        rows: emps.map((e: Record<string, unknown>) => [
          String(e.empCode || ""),
          String(e.name || ""),
          String(e.department || ""),
          String(e.designation || ""),
          String(e.joinDate || ""),
          Number(e.monthlySalary || 0),
          Number(e.freeLeaveQuota || 0),
          String(e.bankName || ""),
          String(e.bankAccountNo || ""),
          String(e.panNumber || ""),
          e.isActive ? "YES" : "NO",
        ]),
      };
    }

    if (reportKey === "RECRUITMENT") {
      const res = await fetch("/api/hr-records?module=RECRUITMENT");
      const d = await res.json();
      const recs = (d.records || []).filter(
        (r: Record<string, unknown>) => r.category === "CANDIDATE"
      );
      return {
        title: "Recruitment Pipeline & Hiring Funnel Report",
        filename: `standard-recruitment-funnel-${month}.csv`,
        headers: [
          "Candidate",
          "Role & Experience",
          "Applied Date",
          "Pipeline Stage",
          "Rating",
          "Offer Status",
        ],
        rows: recs.map((r: Record<string, unknown>) => {
          const meta = (r.meta || {}) as Record<string, unknown>;
          return [
            String(r.title || ""),
            String(r.subtitle || ""),
            String(r.date || "—"),
            String(r.status || ""),
            `${meta.rating || "—"} ★`,
            String(meta.offerStatus || "Not Sent"),
          ];
        }),
      };
    }

    const res = await fetch("/api/hr-records?module=ASSETS&category=ASSET");
    const d = await res.json();
    const recs = d.records || [];
    return {
      title: "Hardware Asset Allocation & Valuation Register",
      filename: `standard-asset-register-${month}.csv`,
      headers: [
        "Asset Model & Serial",
        "Tag & Details",
        "Assigned Employee",
        "Value (INR)",
        "Date",
        "Status",
      ],
      rows: recs.map((r: Record<string, unknown>) => {
        const emp = (r.employee || {}) as Record<string, unknown>;
        return [
          String(r.title || ""),
          String(r.subtitle || ""),
          String(emp.name || "Unassigned"),
          Number(r.amount || 0),
          String(r.date || ""),
          String(r.status || ""),
        ];
      }),
    };
  }

  async function runStandardReport(reportKey: string, mode: "csv" | "preview") {
    setBusyReport(`${reportKey}:${mode}`);
    try {
      const data = await buildStandardReportData(reportKey);
      if (mode === "preview") {
        setPreviewModal(data);
      } else {
        downloadCsvFile(data.filename, data.headers, data.rows);
      }
    } finally {
      setBusyReport(null);
    }
  }

  const loadExplorerDataset = useCallback(
    async (ds: DatasetId, targetMonth: string) => {
      setLoadingExplorer(true);
      setPivotColIndex(-1);
      try {
        const year = targetMonth.slice(0, 4);
        if (ds === "STOCK") {
          const res = await fetch("/api/stock/items");
          const d = await res.json();
          setExplorerHeaders([
            "Item",
            "Stock Label",
            "Qty",
            "Min Alert",
            "Unit Cost",
            "Location",
          ]);
          setExplorerRows(
            (d.items || []).map((i: Record<string, unknown>) => {
              const cat = (i.category || {}) as Record<string, unknown>;
              return [
                String(i.name || ""),
                String(cat.name || ""),
                `${i.quantity} ${i.unit}`,
                String(i.minThreshold ?? 0),
                `₹${Number(i.unitCost || 0).toLocaleString("en-IN")}`,
                String(i.location || "—"),
              ];
            })
          );
        } else if (ds === "EMPLOYEES") {
          const res = await fetch(
            `/api/attendance/employees?includeInactive=true&year=${year}`
          );
          const d = await res.json();
          setExplorerHeaders([
            "Emp Code",
            "Name",
            "Department",
            "Work Type",
            "Shift",
            "Monthly Salary",
          ]);
          setExplorerRows(
            (d.employees || []).map((e: Record<string, unknown>) => [
              String(e.empCode || ""),
              String(e.name || ""),
              String(e.department || ""),
              String(e.workType || "On-Site"),
              String(e.shiftName || "Regular Shift"),
              `₹${Number(e.monthlySalary || 0).toLocaleString("en-IN")}`,
            ])
          );
        } else if (ds === "ATTENDANCE") {
          const res = await fetch(
            `/api/attendance/daily?rangeMonth=${targetMonth}`
          );
          const d = await res.json();
          setExplorerHeaders([
            "Date",
            "Employee",
            "Department",
            "Status",
            "Worked Hrs",
            "Validation",
          ]);
          setExplorerRows(
            (d.records || []).map((r: Record<string, unknown>) => {
              const emp = (r.employee || {}) as Record<string, unknown>;
              return [
                String(r.date || ""),
                String(emp.name || ""),
                String(emp.department || ""),
                String(r.status || ""),
                `${r.hoursWorked ?? 0}h`,
                r.isValidated ? "Validated" : "To Validate",
              ];
            })
          );
        } else if (ds === "PAYROLL") {
          const res = await fetch(`/api/payroll?month=${targetMonth}`);
          const d = await res.json();
          setExplorerHeaders([
            "Emp Code",
            "Employee",
            "Department",
            "Present",
            "LOP Days",
            "Net Payable",
            "Status",
          ]);
          setExplorerRows(
            (d.rows || []).map((r: Record<string, unknown>) => {
              const emp = r.employee as Record<string, unknown>;
              const p = r.payroll as Record<string, unknown>;
              return [
                String(emp.empCode || ""),
                String(emp.name || ""),
                String(emp.department || ""),
                `${p.presentDays}d`,
                `${p.totalLopDays}d`,
                `₹${Number(p.netPayable || 0).toLocaleString("en-IN")}`,
                String(p.status || ""),
              ];
            })
          );
        } else if (ds === "LEAVES") {
          const res = await fetch(`/api/attendance/leaves?year=${year}`);
          const d = await res.json();
          setExplorerHeaders([
            "Employee",
            "Department",
            "Leave Type",
            "Dates",
            "Days",
            "Status",
          ]);
          setExplorerRows(
            (d.leaves || []).map((lv: Record<string, unknown>) => {
              const emp = (lv.employee || {}) as Record<string, unknown>;
              return [
                String(emp.name || ""),
                String(emp.department || ""),
                String(lv.leaveType || ""),
                `${lv.startDate} → ${lv.endDate}`,
                `${lv.daysCount}d`,
                String(lv.status || ""),
              ];
            })
          );
        } else if (ds === "ASSETS") {
          const res = await fetch(
            "/api/hr-records?module=ASSETS&category=ASSET"
          );
          const d = await res.json();
          setExplorerHeaders([
            "Asset",
            "Tag / Batch",
            "Assigned To",
            "Value",
            "Status",
          ]);
          setExplorerRows(
            (d.records || []).map((r: Record<string, unknown>) => {
              const emp = (r.employee || {}) as Record<string, unknown>;
              return [
                String(r.title || ""),
                String(r.subtitle || ""),
                String(emp.name || "Available"),
                `₹${Number(r.amount || 0).toLocaleString("en-IN")}`,
                String(r.status || ""),
              ];
            })
          );
        } else if (ds === "RECRUITMENT") {
          const res = await fetch(
            "/api/hr-records?module=RECRUITMENT&category=CANDIDATE"
          );
          const d = await res.json();
          setExplorerHeaders([
            "Candidate",
            "Role & Details",
            "Applied Date",
            "Pipeline Stage",
          ]);
          setExplorerRows(
            (d.records || []).map((r: Record<string, unknown>) => [
              String(r.title || ""),
              String(r.subtitle || ""),
              String(r.date || "—"),
              String(r.status || ""),
            ])
          );
        }
      } finally {
        setLoadingExplorer(false);
      }
    },
    []
  );

  useEffect(() => {
    if (activeTab === "explorer") {
      loadExplorerDataset(dataset, month);
    }
  }, [activeTab, dataset, month, loadExplorerDataset]);

  const filteredExplorerRows = useMemo(() => {
    if (!search.trim()) return explorerRows;
    const q = search.toLowerCase();
    return explorerRows.filter((row) =>
      row.some((cell) => cell.toLowerCase().includes(q))
    );
  }, [explorerRows, search]);

  const pivotGroups = useMemo(() => {
    if (pivotColIndex < 0) return [];
    const counts = new Map<string, number>();
    for (const r of filteredExplorerRows) {
      const key = r[pivotColIndex] || "Unspecified";
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [filteredExplorerRows, pivotColIndex]);

  const STANDARD_CARDS = [
    {
      key: "EMPLOYEES",
      domain: "WORKFORCE" as ReportDomain,
      title: "Employee Master & Bank Directory",
      desc: "Active & archived staff, CTC structure, bank IFSC/account & Free Leave quotas",
      icon: Users,
      accent: "text-teal-600 bg-teal-50",
    },
    {
      key: "DIVERSITY",
      domain: "WORKFORCE" as ReportDomain,
      title: "Joiners, Work-Type & Diversity Snapshot",
      desc: "Departmental headcount, gender distribution, shift & reporting manager span",
      icon: Users,
      accent: "text-cyan-600 bg-cyan-50",
    },
    {
      key: "ATTENDANCE",
      domain: "TIME_LEAVE" as ReportDomain,
      title: "Monthly Attendance Summary Matrix",
      desc: `Present, Late, Half-Day, Free/Unpaid Leaves & Hours for ${month}`,
      icon: CalendarCheck2,
      accent: "text-emerald-600 bg-emerald-50",
    },
    {
      key: "LATE_OT",
      domain: "TIME_LEAVE" as ReportDomain,
      title: "Late Arrival, Validation & Overtime Audit",
      desc: `Detailed check-in/out logs, pending validations & overtime hours in ${month}`,
      icon: Clock,
      accent: "text-amber-600 bg-amber-50",
    },
    {
      key: "LEAVES",
      domain: "TIME_LEAVE" as ReportDomain,
      title: "Annual Leave & Sandwich Cut Audit",
      desc: `Complete Free Leave, Quota Leave & Unpaid LOP audit log (${month.slice(
        0,
        4
      )})`,
      icon: FileSpreadsheet,
      accent: "text-rose-600 bg-rose-50",
    },
    {
      key: "PAYROLL",
      domain: "PAYROLL" as ReportDomain,
      title: "Monthly Payroll & Statutory Register",
      desc: `Gross earnings, Sandwich/Unpaid LOP cuts, PF/PT/TDS & Net Payable for ${month}`,
      icon: IndianRupee,
      accent: "text-violet-600 bg-violet-50",
    },
    {
      key: "RECRUITMENT",
      domain: "TALENT" as ReportDomain,
      title: "Recruitment Pipeline & Hiring Funnel",
      desc: "Candidate applications, stage conversion, star ratings & offer acceptance status",
      icon: Briefcase,
      accent: "text-indigo-600 bg-indigo-50",
    },
    {
      key: "ASSETS",
      domain: "ASSETS_STOCK" as ReportDomain,
      title: "Hardware Asset Allocation Register",
      desc: "Company laptops, monitors, serial numbers, values & current custodians",
      icon: Laptop,
      accent: "text-amber-700 bg-amber-50",
    },
    {
      key: "STOCK",
      domain: "ASSETS_STOCK" as ReportDomain,
      title: "Stock Valuation & Low-Stock Alert Report",
      desc: "All Stock, Pantry, Stationery, Housekeeping & Printing items with valuation",
      icon: Boxes,
      accent: "text-indigo-600 bg-indigo-50",
    },
  ];

  const visibleCards = STANDARD_CARDS.filter(
    (c) => domainFilter === "ALL" || c.domain === domainFilter
  ).sort(
    (a, b) =>
      Number(favorites.includes(b.key)) - Number(favorites.includes(a.key))
  );

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Reports
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Domain-curated Standard Reports with live table preview & ad-hoc
            Pivot Data Explorer
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold uppercase text-slate-500">
            Period:
          </label>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold"
          />
        </div>
      </div>

      <SectionSubTabs sectionId="reports" activeTab={activeTab} />

      {/* 1. STANDARD REPORTS */}
      {activeTab === "standard" && (
        <div className="space-y-5">
          {/* Horilla Domain Filter Pills */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3 flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: "All Reports (9)" },
                { id: "WORKFORCE", label: "Workforce" },
                { id: "TIME_LEAVE", label: "Time & Leave" },
                { id: "PAYROLL", label: "Payroll" },
                { id: "TALENT", label: "Talent & Hiring" },
                { id: "ASSETS_STOCK", label: "Assets & Stock" },
              ] as const
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setDomainFilter(d.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                  domainFilter === d.id
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleCards.map((card) => {
              const Icon = card.icon;
              const isFav = favorites.includes(card.key);
              const busyCsv = busyReport === `${card.key}:csv`;
              const busyPrev = busyReport === `${card.key}:preview`;
              return (
                <div
                  key={card.key}
                  className="bg-white rounded-2xl border border-slate-200/80 p-5 flex flex-col justify-between gap-4 shadow-2xs"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center ${card.accent}`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleFavorite(card.key)}
                        className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
                        title="Pin favorite report"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            isFav
                              ? "fill-amber-400 text-amber-400"
                              : "text-slate-300"
                          }`}
                        />
                      </button>
                    </div>
                    <h2 className="font-bold text-slate-900 text-base">
                      {card.title}
                    </h2>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      {card.desc}
                    </p>
                  </div>

                  <div
                    className={`grid ${
                      isReadOnly ? "grid-cols-1" : "grid-cols-2"
                    } gap-2`}
                  >
                    <button
                      type="button"
                      disabled={busyPrev}
                      onClick={() => runStandardReport(card.key, "preview")}
                      className="py-2 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>{busyPrev ? "Loading..." : "Live Preview"}</span>
                    </button>
                    {!isReadOnly && (
                      <button
                        type="button"
                        disabled={busyCsv}
                        onClick={() => runStandardReport(card.key, "csv")}
                        className="py-2 px-3 rounded-xl bg-slate-900 hover:bg-indigo-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>{busyCsv ? "Saving..." : "Download CSV"}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. EXPLORER (WITH HORILLA GROUP-BY PIVOT) */}
      {activeTab === "explorer" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden min-w-0 max-w-full">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "STOCK", label: "Stock Inventory" },
                  { id: "EMPLOYEES", label: "Employees" },
                  { id: "ATTENDANCE", label: "Attendance" },
                  { id: "PAYROLL", label: "Payroll" },
                  { id: "LEAVES", label: "Leave Log" },
                  { id: "ASSETS", label: "Assets" },
                  { id: "RECRUITMENT", label: "Recruitment" },
                ] as const
              ).map((ds) => (
                <button
                  key={ds.id}
                  type="button"
                  onClick={() => setDataset(ds.id)}
                  className={`h-8 px-3 rounded-xl text-xs font-semibold inline-flex items-center whitespace-nowrap shrink-0 transition cursor-pointer ${
                    dataset === ds.id
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {ds.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  value={pivotColIndex}
                  onChange={(e) => setPivotColIndex(Number(e.target.value))}
                  className="h-8 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 max-w-full"
                >
                  <option value={-1}>Pivot Group By: None</option>
                  {explorerHeaders.map((h, i) => (
                    <option key={h} value={i}>
                      Group By: {h}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filter explorer rows..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-8 pl-8 pr-3 rounded-xl border border-slate-200 text-xs"
                />
              </div>

              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() =>
                    downloadCsvFile(
                      `explorer-${dataset.toLowerCase()}-${month}.csv`,
                      explorerHeaders,
                      filteredExplorerRows
                    )
                  }
                  className="h-8 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export View ({filteredExplorerRows.length})</span>
                </button>
              )}
            </div>
          </div>

          {pivotGroups.length > 0 && (
            <div className="px-6 py-3.5 bg-indigo-50/50 border-b border-indigo-100 flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-indigo-900 mr-1">
                Pivot Summary ({explorerHeaders[pivotColIndex]}):
              </span>
              {pivotGroups.map(([grp, count]) => (
                <button
                  key={grp}
                  type="button"
                  onClick={() => setSearch(grp === "Unspecified" ? "" : grp)}
                  className="h-7 px-2.5 rounded-lg bg-white border border-indigo-200 text-xs font-semibold text-slate-800 hover:border-indigo-400 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {grp}: <b className="text-indigo-700">{count}</b>
                </button>
              ))}
            </div>
          )}

          <div className="overflow-x-auto max-w-full">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {explorerHeaders.map((h) => (
                    <th key={h} className="py-3 px-4 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingExplorer ? (
                  <tr>
                    <td
                      colSpan={Math.max(1, explorerHeaders.length)}
                      className="py-12 text-center text-xs text-slate-500"
                    >
                      Loading dataset...
                    </td>
                  </tr>
                ) : filteredExplorerRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={Math.max(1, explorerHeaders.length)}
                      className="py-12 text-center text-xs text-slate-500"
                    >
                      No matching rows in {dataset}.
                    </td>
                  </tr>
                ) : (
                  filteredExplorerRows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50/50">
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`py-3 px-5 text-xs ${
                            cIdx === 0
                              ? "font-semibold text-slate-900"
                              : "text-slate-600"
                          }`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Standard Report Live Preview */}
      {previewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-5xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  {previewModal.title}
                </h3>
                <p className="text-xs text-slate-500">
                  Showing {previewModal.rows.length} record(s)
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsvFile(
                        previewModal.filename,
                        previewModal.headers,
                        previewModal.rows
                      )
                    }
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>Download CSV</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="overflow-auto flex-1">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500 sticky top-0">
                    {previewModal.headers.map((h) => (
                      <th key={h} className="py-3 px-4 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewModal.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={previewModal.headers.length}
                        className="py-10 text-center text-slate-500"
                      >
                        No records found for this period.
                      </td>
                    </tr>
                  ) : (
                    previewModal.rows.slice(0, 100).map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50/60">
                        {r.map((cell, j) => (
                          <td
                            key={j}
                            className="py-2.5 px-4 whitespace-nowrap text-slate-700"
                          >
                            {cell ?? "—"}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ReportsPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm text-slate-500">
            Loading reports explorer...
          </div>
        }
      >
        <ReportsContent />
      </Suspense>
    </AppShell>
  );
}
