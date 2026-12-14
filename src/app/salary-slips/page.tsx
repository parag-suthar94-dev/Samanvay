"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import AppShell, {
  resolveClientEmployeeOrganization,
  useWorkspaceSession,
  type OrganizationInfo,
} from "@/components/AppShell";
import SectionSubTabs from "@/components/SectionSubTabs";
import HrRecordsManager from "@/components/HrRecordsManager";
import PayslipRenderer, {
  type PayslipEarningsDisplay,
  type PayslipEmployeeData,
  type PayslipMonthRevision,
  type PayslipPayrollData,
} from "@/components/PayslipRenderer";
import BrandTextColorEditor from "@/components/BrandTextColorEditor";
import { InfoTooltip } from "@/components/InfoTooltip";
import { canWriteOnRoute, isAllDataAccess } from "@/lib/rbac";
import {
  DEFAULT_PAYSLIP_CONFIG,
  DEFAULT_PAYSLIP_REF_CONFIG,
  DEFAULT_PAYSLIP_TITLE_CONFIG,
  formatPayslipRefNumber,
  formatPayslipTitleText,
  parsePayslipConfig,
  type AccentTheme,
  type CustomColorMode,
  type EarningsLayout,
  type HeaderStyle,
  type LogoPosition,
  type LogoSize,
  type PayslipBoxAlign,
  type PayslipConfig,
  type PayslipFieldVisibility,
  type PayslipLogoSource,
  type PayslipMonthFormat,
  type PayslipRefConfig,
  type PayslipRefEmpCodeMode,
  type PayslipRefFormulaPreset,
  type PayslipRefMonthSource,
  type PayslipRefPosition,
  type PayslipRefVisualStyle,
  type PayslipTaglineSource,
  type PayslipTextCase,
  type PayslipTitleConfig,
  type PayslipTitleDisplayMode,
  type PayslipTitlePosition,
  type PayslipTitleVisualStyle,
  type WatermarkSize,
  type WatermarkSource,
} from "@/lib/payslip-config";
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Download,
  FileText,
  Hash,
  ImagePlus,
  Layers,
  LayoutTemplate,
  Lock,
  Palette,
  Printer,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Square,
  Type,
  Users,
} from "lucide-react";

interface SlipRow {
  employee: PayslipEmployeeData;
  payroll: PayslipPayrollData;
  monthRevision?: PayslipMonthRevision | null;
}

function roundCurrency2(val: number): number {
  return Math.round(val * 100) / 100;
}

function resolveSlipEarningsDisplay(row: SlipRow): PayslipEarningsDisplay {
  const origBasic = row.payroll.basicEarned;
  const origHra = row.payroll.hraEarned;
  const origSpecial = row.payroll.allowanceEarned;
  const rev = row.monthRevision;

  if (!rev || !Number.isFinite(rev.deltaAmount) || rev.deltaAmount === 0) {
    return {
      displayBasic: origBasic,
      displayHra: origHra,
      displaySpecial: origSpecial,
      revisionLine: null,
    };
  }

  const origBaseTotal = roundCurrency2(origBasic + origHra + origSpecial);
  const targetBaseTotal = roundCurrency2(origBaseTotal - rev.deltaAmount);

  let displayBasic = origBasic;
  let displayHra = origHra;
  let displaySpecial = origSpecial;

  if (origBaseTotal > 0 && targetBaseTotal >= 0) {
    const ratio = targetBaseTotal / origBaseTotal;
    displayBasic = roundCurrency2(origBasic * ratio);
    displayHra = roundCurrency2(origHra * ratio);
    displaySpecial = roundCurrency2(origSpecial * ratio);

    const residual = roundCurrency2(
      targetBaseTotal - (displayBasic + displayHra + displaySpecial)
    );
    if (residual !== 0) {
      if (origSpecial > 0) {
        displaySpecial = roundCurrency2(displaySpecial + residual);
      } else if (origHra > 0) {
        displayHra = roundCurrency2(displayHra + residual);
      } else {
        displayBasic = roundCurrency2(displayBasic + residual);
      }
    }
  } else if (targetBaseTotal < 0) {
    displayBasic = 0;
    displayHra = 0;
    displaySpecial = 0;
  }

  return {
    displayBasic,
    displayHra,
    displaySpecial,
    revisionLine: {
      label: rev.deltaAmount > 0 ? "Salary Increment" : "Salary Decrement",
      effectiveDate: rev.effectiveDate,
      amount: rev.deltaAmount,
      deltaPercent: rev.deltaPercent,
      previousMonthlySalary: rev.previousMonthlySalary,
      newMonthlySalary: rev.newMonthlySalary,
      reason: rev.reason,
    },
  };
}

interface PayrollGateSummary {
  totalScopedCount: number;
  paidCount: number;
  unpaidCount: number;
  allMarkedPaid: boolean;
  unpaidEmployees: Array<{
    id: string;
    empCode: string;
    name: string;
    department: string;
    status: string;
  }>;
}

function getLocalMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function getRecentMonthsBefore(baseMonth: string, count = 6): string[] {
  const [yStr, mStr] = baseMonth.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return [];
  const list: string[] = [];
  for (let i = 1; i <= count; i++) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    list.push(
      `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
    );
  }
  return list;
}

function formatShortMonthLabel(ym: string): string {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return ym;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function ToggleCheckbox({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onChange}
      className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 text-left transition cursor-pointer ${
        checked
          ? "border-indigo-200 bg-indigo-50/60 text-slate-900 font-semibold"
          : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
      }`}
    >
      {checked ? (
        <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
      ) : (
        <Square className="w-4 h-4 text-slate-300 shrink-0" />
      )}
      <span className="truncate">{label}</span>
    </button>
  );
}

function SalarySlipsContent() {
  const searchParams = useSearchParams();
  const {
    isFullAccess,
    currentRouteAccess,
    refreshSession,
    organization: sessionOrg,
    organizations: sessionOrgs,
    activeOrganizationId,
  } = useWorkspaceSession();
  const isReadOnly = !canWriteOnRoute(currentRouteAccess);
  const activeTab = searchParams.get("tab") || "payslips";
  const initialMonth = searchParams.get("month") || getLocalMonth();
  const initialEmpId = searchParams.get("empId");

  const [month, setMonth] = useState<string>(initialMonth);
  const [subView, setSubView] = useState<"payslips" | "batches">("payslips");
  const [deptFilter, setDeptFilter] = useState<string>("ALL");
  const [orgFilter, setOrgFilter] = useState<string>("ALL");
  const [gateSummary, setGateSummary] = useState<PayrollGateSummary | null>(
    null
  );
  const [organizations, setOrganizations] = useState<OrganizationInfo[]>(
    sessionOrgs || []
  );
  const effectiveOrgs = useMemo(
    () => (organizations.length > 0 ? organizations : sessionOrgs),
    [organizations, sessionOrgs]
  );
  const [configOrgId, setConfigOrgId] = useState<string>(
    activeOrganizationId || "default"
  );
  const configOrgIdRef = React.useRef<string>(configOrgId);
  useEffect(() => {
    configOrgIdRef.current = configOrgId;
  }, [configOrgId]);

  // Organization & Payslip Customization State
  const [companyName, setCompanyName] = useState(
    "Samanvay Unified Operations"
  );
  const [companyTagline, setCompanyTagline] = useState("");
  const [companyAddress, setCompanyAddress] = useState(
    "2nd Floor, Corporate Tech Park, Mumbai - 400001"
  );
  const [companyLogo, setCompanyLogo] = useState<string | null>(null);
  const [companyEmail, setCompanyEmail] = useState("");
  const [companyPhone, setCompanyPhone] = useState("");
  const [companyWebsite, setCompanyWebsite] = useState("");
  const [companyTaxId, setCompanyTaxId] = useState("");
  const [payslipConfig, setPayslipConfig] = useState<PayslipConfig>(
    DEFAULT_PAYSLIP_CONFIG
  );

  const [slipWorkingDaysBreakdown, setSlipWorkingDaysBreakdown] = useState<{
    totalCalendarDays: number;
    workingDaysInMonth: number;
    formulaDetailed: string;
  } | null>(null);
  const [rows, setRows] = useState<SlipRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [availablePaidMonths, setAvailablePaidMonths] = useState<
    Array<{ month: string; label: string; count: number }>
  >([]);
  const [checkingPaidMonths, setCheckingPaidMonths] = useState(false);
  const [savingBrand, setSavingBrand] = useState(false);
  const [brandMsg, setBrandMsg] = useState("");

  const applyOrgToConfigEditor = useCallback(
    (pol: {
      companyName?: string | null;
      companyTagline?: string | null;
      companyAddress?: string | null;
      companyLogo?: string | null;
      companyEmail?: string | null;
      companyPhone?: string | null;
      companyWebsite?: string | null;
      companyTaxId?: string | null;
      payslipConfig?: PayslipConfig;
      payslipConfigJson?: string | null;
    }) => {
      if (pol.companyName) setCompanyName(pol.companyName);
      if (pol.companyTagline !== undefined)
        setCompanyTagline(pol.companyTagline || "");
      if (pol.companyAddress !== undefined)
        setCompanyAddress(pol.companyAddress || "");
      if (pol.companyLogo !== undefined)
        setCompanyLogo(pol.companyLogo || null);
      if (pol.companyEmail !== undefined)
        setCompanyEmail(pol.companyEmail || "");
      if (pol.companyPhone !== undefined)
        setCompanyPhone(pol.companyPhone || "");
      if (pol.companyWebsite !== undefined)
        setCompanyWebsite(pol.companyWebsite || "");
      if (pol.companyTaxId !== undefined)
        setCompanyTaxId(pol.companyTaxId || "");
      if (pol.payslipConfig) {
        setPayslipConfig(pol.payslipConfig);
      } else if (pol.payslipConfigJson) {
        setPayslipConfig(parsePayslipConfig(pol.payslipConfigJson));
      }
    },
    []
  );

  async function handleSelectConfigOrg(nextId: string) {
    setConfigOrgId(nextId);
    configOrgIdRef.current = nextId;
    try {
      const res = await fetch(
        `/api/organization?id=${encodeURIComponent(nextId)}`
      );
      if (res.ok) {
        const orgData = await res.json();
        applyOrgToConfigEditor(orgData);
        return;
      }
    } catch {
      // fallback to local list
    }
    const local = effectiveOrgs.find((o) => o.id === nextId);
    if (local) applyOrgToConfigEditor(local);
  }

  const loadSlips = useCallback(
    async (targetMonth: string, silent = false) => {
      if (!silent) {
        setLoading(true);
      }
      try {
        const res = await fetch(
          `/api/payroll?month=${targetMonth}&context=salary-slip`
        );
        if (res.ok) {
          const data = await res.json();
          const list: SlipRow[] = data.rows || [];
          setRows(list);
          setGateSummary(data.payrollGateSummary || null);
          if (data.workingDaysBreakdown) {
            setSlipWorkingDaysBreakdown(data.workingDaysBreakdown);
          }

          const orgList: OrganizationInfo[] =
            Array.isArray(data.organizations) && data.organizations.length > 0
              ? data.organizations
              : [];
          if (orgList.length > 0) {
            setOrganizations(orgList);
          }

          if (data.policy) {
            const targetEditId = configOrgIdRef.current;
            const matchedEdit = orgList.find((o) => o.id === targetEditId);
            if (matchedEdit && matchedEdit.id !== data.policy.id) {
              applyOrgToConfigEditor(matchedEdit);
            } else {
              const resolvedId = String(data.policy.id || "default");
              setConfigOrgId(resolvedId);
              configOrgIdRef.current = resolvedId;
              applyOrgToConfigEditor(data.policy);
            }
          }

          setSelectedIds((prev) => {
            if (
              initialEmpId &&
              list.some((x) => x.employee.id === initialEmpId)
            ) {
              return [initialEmpId];
            }
            if (prev.length > 0 && list.some((x) => prev.includes(x.employee.id))) {
              return prev;
            }
            return list[0] ? [list[0].employee.id] : [];
          });
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [initialEmpId, applyOrgToConfigEditor]
  );

  useEffect(() => {
    void loadSlips(month);
  }, [month, loadSlips]);

  useEffect(() => {
    const onRefresh = () => {
      void loadSlips(month, true);
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [month, loadSlips]);

  useEffect(() => {
    if (activeOrganizationId) {
      setConfigOrgId(activeOrganizationId);
      configOrgIdRef.current = activeOrganizationId;
    }
  }, [activeOrganizationId]);

  useEffect(() => {
    if (
      activeTab !== "payslips" ||
      subView !== "payslips" ||
      loading ||
      rows.length > 0
    ) {
      return;
    }
    let cancelled = false;
    const candidates = getRecentMonthsBefore(month, 6);
    const currentMonth = getLocalMonth();
    if (currentMonth !== month && !candidates.includes(currentMonth)) {
      candidates.unshift(currentMonth);
    }
    if (candidates.length === 0) return;

    setCheckingPaidMonths(true);
    Promise.all(
      candidates.map(async (m) => {
        try {
          const res = await fetch(
            `/api/payroll?month=${encodeURIComponent(m)}&context=salary-slip`
          );
          if (!res.ok) return null;
          const data = await res.json();
          const cnt = Array.isArray(data.rows) ? data.rows.length : 0;
          return cnt > 0
            ? { month: m, label: formatShortMonthLabel(m), count: cnt }
            : null;
        } catch {
          return null;
        }
      })
    )
      .then((results) => {
        if (cancelled) return;
        const found = results
          .filter(
            (x): x is { month: string; label: string; count: number } =>
              x !== null
          )
          .sort((a, b) => b.month.localeCompare(a.month));
        setAvailablePaidMonths(found);
      })
      .finally(() => {
        if (!cancelled) setCheckingPaidMonths(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, subView, loading, rows.length, month]);

  const departments = useMemo(
    () =>
      Array.from(
        new Set(rows.map((r) => r.employee.department).filter(Boolean))
      ),
    [rows]
  );

  const filteredRows = useMemo(
    () =>
      rows.filter((r) => {
        if (deptFilter !== "ALL" && r.employee.department !== deptFilter)
          return false;
        if (orgFilter !== "ALL") {
          const empOrg = resolveClientEmployeeOrganization(
            r.employee,
            effectiveOrgs,
            sessionOrg
          );
          if (empOrg.id !== orgFilter) return false;
        }
        return true;
      }),
    [rows, deptFilter, orgFilter, effectiveOrgs, sessionOrg]
  );

  const visibleSlips = useMemo(
    () => filteredRows.filter((r) => selectedIds.includes(r.employee.id)),
    [filteredRows, selectedIds]
  );

  function toggleEmp(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleField(fieldKey: keyof PayslipFieldVisibility) {
    setPayslipConfig((prev) => {
      const nextVal = !prev.fields[fieldKey];
      return {
        ...prev,
        ...(fieldKey === "refNumber"
          ? {
              refConfig: {
                ...(prev.refConfig || DEFAULT_PAYSLIP_REF_CONFIG),
                enabled: nextVal,
              },
            }
          : {}),
        fields: {
          ...prev.fields,
          [fieldKey]: nextVal,
        },
      };
    });
  }

  function updateTitleConfig(patch: Partial<PayslipTitleConfig>) {
    setPayslipConfig((prev) => {
      const nextTitle = {
        ...(prev.titleConfig || DEFAULT_PAYSLIP_TITLE_CONFIG),
        ...patch,
      };
      return {
        ...prev,
        payslipTitle:
          patch.prefixText !== undefined ? patch.prefixText : prev.payslipTitle,
        titleConfig: nextTitle,
      };
    });
  }

  function updateRefConfig(patch: Partial<PayslipRefConfig>) {
    setPayslipConfig((prev) => {
      const nextRef = {
        ...(prev.refConfig || DEFAULT_PAYSLIP_REF_CONFIG),
        ...patch,
      };
      return {
        ...prev,
        refConfig: nextRef,
        fields: {
          ...prev.fields,
          refNumber:
            patch.enabled !== undefined ? patch.enabled : prev.fields.refNumber,
        },
      };
    });
  }

  function handleOrgLogoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCompanyLogo(String(reader.result));
      setPayslipConfig((prev) => ({
        ...prev,
        logoSource: "ORGANIZATION",
        logoPosition: prev.logoPosition === "HIDDEN" ? "LEFT" : prev.logoPosition,
      }));
    };
    reader.readAsDataURL(file);
  }

  function handleCustomPayslipLogoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPayslipConfig((prev) => ({
        ...prev,
        logoSource: "CUSTOM",
        customLogoUrl: String(reader.result),
        logoPosition: prev.logoPosition === "HIDDEN" ? "LEFT" : prev.logoPosition,
      }));
    };
    reader.readAsDataURL(file);
  }

  function handleWatermarkFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPayslipConfig((prev) => ({
        ...prev,
        showWatermark: true,
        watermarkSource: "CUSTOM_IMAGE",
        watermarkImageUrl: String(reader.result),
      }));
    };
    reader.readAsDataURL(file);
  }

  function exportPayslipsCSV() {
    const target = visibleSlips.length > 0 ? visibleSlips : filteredRows;
    const headers = [
      "Ref No.",
      "Month",
      "Emp Code",
      "Employee Name",
      "Department",
      "Designation",
      "Present Days",
      "LOP Days",
      "Gross Earnings (INR)",
      "Total Deductions (INR)",
      "Net Payable (INR)",
      "Status",
      "Payment Date",
    ];
    const lines = target.map(({ employee: e, payroll: p }) => {
      const empOrg = resolveClientEmployeeOrganization(
        e,
        effectiveOrgs,
        sessionOrg
      );
      const empCfg = empOrg.payslipConfig || payslipConfig;
      return [
        empCfg.refConfig?.enabled !== false
          ? formatPayslipRefNumber(empCfg, e.empCode, p.month, p.paidDate)
          : "",
        p.month,
        e.empCode,
        e.name,
        e.department,
        e.designation,
        p.presentDays,
        p.totalLopDays,
        p.grossSalary.toFixed(2),
        p.totalDeductions.toFixed(2),
        p.netPayable.toFixed(2),
        p.status,
        p.paidDate || "",
      ]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(",");
    });
    const csv = [headers.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `payslips-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function savePayslipCustomization(e: React.FormEvent) {
    e.preventDefault();
    setSavingBrand(true);
    setBrandMsg("");
    try {
      const res = await fetch("/api/organization", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: configOrgId,
          companyName,
          companyTagline,
          companyAddress,
          companyLogo,
          companyEmail,
          companyPhone,
          companyWebsite,
          companyTaxId,
          payslipConfig,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (res.status === 202 || data.pendingApproval) {
          setBrandMsg(
            data.message ||
              "Payslip customization submitted for Admin/Manager approval. Showing last approved design until approved."
          );
          await loadSlips(month);
          window.dispatchEvent(new Event("opspulse:session-refresh"));
        } else {
          setBrandMsg(
            "Payslip layout, logo position, field visibility & company details saved!"
          );
          await loadSlips(month);
          await refreshSession();
          window.dispatchEvent(new Event("opspulse:session-refresh"));
          setTimeout(() => setBrandMsg(""), 3500);
        }
      }
    } finally {
      setSavingBrand(false);
    }
  }

  const orgBundle = {
    companyName,
    companyTagline,
    companyAddress,
    companyLogo,
    companyEmail,
    companyPhone,
    companyWebsite,
    companyTaxId,
  };

  // Sample or first real employee for live preview in Configuration tab
  const previewSample: SlipRow = rows[0] || {
    employee: {
      id: "sample",
      empCode: "EMP001",
      name: "Aarav Sharma",
      department: "Engineering",
      designation: "Senior Software Engineer",
      joinDate: "2024-04-01",
      workLocation: "Mumbai HQ",
      monthlySalary: 65000,
      bankName: "HDFC Bank",
      bankAccountNo: "501004829103",
      ifscCode: "HDFC0000124",
      panNumber: "ABCPS1234K",
    },
    payroll: {
      month,
      totalCalendarDays: slipWorkingDaysBreakdown?.totalCalendarDays ?? 30,
      scheduledWorkDays: slipWorkingDaysBreakdown?.workingDaysInMonth ?? 20,
      presentDays: 24,
      paidLeaveDays: 1,
      freeLeaveDays: 1,
      unpaidLeaveDays: 0,
      absentDays: 0,
      sandwichExtraDays: 0,
      totalLopDays: 0,
      basicEarned: 32500,
      hraEarned: 19500,
      allowanceEarned: 13000,
      bonusAmount: 2500,
      grossSalary: 67500,
      lopDeduction: 0,
      pfDeduction: 1800,
      ptDeduction: 200,
      tdsDeduction: 1500,
      otherDeduction: 0,
      totalDeductions: 3500,
      netPayable: 64000,
      deductModeApplied: "JUST_TAKEN",
      status: "PAID",
      paidDate: `${month}-05`,
    },
  };

  const isEmployeeSelfOnly = !isFullAccess && !isAllDataAccess(currentRouteAccess);

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
      <div className="no-print space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Salary Slip
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {isEmployeeSelfOnly
                ? "View, download & print your monthly salary slips"
                : "Generate, customize layout & logo placement, batch-manage & print PDF salary slips"}
            </p>
          </div>

          {activeTab === "payslips" && subView === "payslips" && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="month"
                data-ro-keep="true"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-900"
              />
              {!isReadOnly && (
                <button
                  type="button"
                  disabled={filteredRows.length === 0}
                  onClick={exportPayslipsCSV}
                  className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Export CSV</span>
                </button>
              )}
              <button
                type="button"
                data-ro-keep="true"
                disabled={visibleSlips.length === 0}
                onClick={() => window.print()}
                className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>
                  Print / Save PDF ({visibleSlips.length} Payslip
                  {visibleSlips.length === 1 ? "" : "s"})
                </span>
              </button>
            </div>
          )}
        </div>

        <SectionSubTabs sectionId="salary-slip" activeTab={activeTab} />

        {activeTab === "payslips" && !isEmployeeSelfOnly && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-ro-keep="true"
                onClick={() => setSubView("payslips")}
                className={`h-8 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                  subView === "payslips"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>Employee Payslips ({filteredRows.length})</span>
              </button>
              <button
                type="button"
                data-ro-keep="true"
                onClick={() => setSubView("batches")}
                className={`h-8 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                  subView === "batches"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>Payslip Batches</span>
              </button>
            </div>

            {subView === "payslips" && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="h-9 px-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold inline-flex items-center whitespace-nowrap">
                  Paid Slips Only
                </span>
                <select
                  data-ro-keep="true"
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="h-9 py-0 px-3 min-w-0 max-w-full rounded-xl border border-slate-200 bg-white font-semibold text-slate-700 whitespace-nowrap"
                >
                  <option value="ALL">All Departments</option>
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                {effectiveOrgs.length > 0 && (
                  <select
                    data-ro-keep="true"
                    value={orgFilter}
                    onChange={(e) => setOrgFilter(e.target.value)}
                    className="h-9 py-0 px-3 min-w-0 max-w-full rounded-xl border border-slate-200 bg-white font-semibold text-slate-700 whitespace-nowrap"
                  >
                    <option value="ALL">All Organizations</option>
                    {effectiveOrgs.map((org) => {
                      const orgId = org.id || "default";
                      return (
                        <option key={orgId} value={orgId}>
                          {org.brandName} ({org.companyName})
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === "payslips" &&
          subView === "payslips" &&
          !loading &&
          !isEmployeeSelfOnly &&
          gateSummary &&
          gateSummary.paidCount > 0 &&
          gateSummary.unpaidCount > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-50/90 border border-amber-200 text-amber-950 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <b>
                    {gateSummary.paidCount} of {gateSummary.totalScopedCount}{" "}
                    employee{gateSummary.totalScopedCount === 1 ? "" : "s"}{" "}
                    marked PAID for {month}.
                  </b>{" "}
                  The remaining {gateSummary.unpaidCount} employee
                  {gateSummary.unpaidCount === 1 ? "" : "s"} (Draft/Finalized)
                  will unlock for salary slip generation once marked as Paid in
                  Payroll.
                  {initialEmpId &&
                    gateSummary.unpaidEmployees.some(
                      (u) => u.id === initialEmpId
                    ) && (
                      <span className="ml-1 font-semibold text-amber-800">
                        (The requested employee&apos;s payroll is not marked PAID yet.)
                      </span>
                    )}
                </div>
              </div>
              <Link
                href={`/payroll?month=${month}`}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap"
              >
                Mark Remaining Paid in Payroll →
              </Link>
            </div>
          )}

        {activeTab === "payslips" &&
          subView === "payslips" &&
          !isEmployeeSelfOnly && (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>
                    Select Employee(s) for Payslip ({visibleSlips.length} shown)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() =>
                      setSelectedIds(filteredRows.map((r) => r.employee.id))
                    }
                    className="text-indigo-600 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Select All Filtered (Bulk Payslips)
                  </button>
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() => setSelectedIds([])}
                    className="text-slate-500 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {filteredRows.map((r) => {
                  const active = selectedIds.includes(r.employee.id);
                  return (
                    <div
                      key={r.employee.id}
                      className={`inline-flex items-center rounded-xl border text-xs transition ${
                        active
                          ? "border-indigo-600 bg-indigo-50 text-indigo-900 font-semibold"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <button
                        type="button"
                        data-ro-keep="true"
                        onClick={() => toggleEmp(r.employee.id)}
                        className="px-3 py-1.5 flex items-center gap-1.5 cursor-pointer"
                      >
                        {active ? (
                          <CheckSquare className="w-3.5 h-3.5 text-indigo-600" />
                        ) : (
                          <Square className="w-3.5 h-3.5 text-slate-300" />
                        )}
                        <span>{r.employee.name}</span>
                        {r.monthRevision &&
                          r.monthRevision.deltaAmount !== 0 && (
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border ${
                                r.monthRevision.deltaAmount > 0
                                  ? "text-emerald-700 bg-emerald-50 border-emerald-200/80"
                                  : "text-rose-700 bg-rose-50 border-rose-200/80"
                              }`}
                            >
                              {r.monthRevision.deltaAmount > 0 ? "+" : "-"}₹
                              {Math.abs(
                                r.monthRevision.deltaAmount
                              ).toLocaleString("en-IN", {
                                maximumFractionDigits: 2,
                              })}{" "}
                              {r.monthRevision.deltaAmount > 0
                                ? "Incr."
                                : "Decr."}
                            </span>
                          )}
                        {r.payroll.paidDate && (
                          <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-md border border-emerald-200/70">
                            Paid {r.payroll.paidDate}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        data-ro-keep="true"
                        onClick={() => setSelectedIds([r.employee.id])}
                        className="px-2 py-1.5 border-l border-slate-200/80 text-[10px] text-slate-500 hover:text-indigo-700 cursor-pointer"
                      >
                        Only
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
      </div>

      {/* PAYSLIP BATCHES SUB-VIEW */}
      {activeTab === "payslips" && subView === "batches" && (
        <div className="no-print">
          <HrRecordsManager
            moduleName="SALARY_SLIP"
            category="PAYSLIP_BATCH"
            heading="Payslip Run Batches"
            description="Group monthly payroll runs by pay-cycle, department or entity before releasing bulk payslips"
            addButtonLabel="Create Payslip Batch"
            titleLabel="Batch Name (e.g., Monthly Payroll Run)"
            subtitleLabel="Covered Departments / Bank Advice Ref"
            showEmployee={false}
            amountLabel="Total Batch Net Disbursement (₹)"
            amountPrefix="₹"
            dateLabel="Pay Period Start"
            showEndDate
            endDateLabel="Pay Period End"
            statusOptions={["ACTIVE", "PENDING", "COMPLETED", "CLOSED"]}
            defaultStatus="ACTIVE"
          />
        </div>
      )}

      {/* CONFIGURATION TAB — FULL PAYSLIP CUSTOMIZATION STUDIO + LIVE PREVIEW */}
      {activeTab === "configuration" && (
        <div className="no-print space-y-6">
          <form
            onSubmit={savePayslipCustomization}
            className="bg-white rounded-2xl border border-slate-200/80 p-6 sm:p-7 space-y-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-bold text-slate-900 text-lg flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-indigo-600" />
                  <span>
                    Salary Slip Customization Studio (Logo, Layout & Fields)
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure organization logo & placement, choose how fields are
                  arranged, and toggle every individual item shown or hidden on
                  payslips
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {effectiveOrgs.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">
                      Organization Profile:
                    </span>
                    <select
                      value={configOrgId}
                      onChange={(e) =>
                        void handleSelectConfigOrg(e.target.value)
                      }
                      className="h-9 px-3 rounded-xl border border-indigo-200 bg-indigo-50/50 text-xs font-bold text-indigo-950 whitespace-nowrap"
                    >
                      {effectiveOrgs.map((org) => {
                        const orgId = org.id || "default";
                        return (
                          <option key={orgId} value={orgId}>
                            {org.brandName} — {org.companyName}
                            {org.isDefault ? " (Default)" : ""}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}
                {!isReadOnly && (
                  <>
                    <button
                      type="button"
                      onClick={() => setPayslipConfig(DEFAULT_PAYSLIP_CONFIG)}
                      className="h-9 px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>Reset Defaults</span>
                    </button>
                    <button
                      type="submit"
                      disabled={savingBrand}
                      className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                    >
                      <Save className="w-4 h-4 shrink-0" />
                      <span>
                        {savingBrand ? "Saving..." : "Save Payslip Customization"}
                      </span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {brandMsg && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{brandMsg}</span>
              </div>
            )}

            {/* Sticky Top -> Bottom Page Flow Jump Bar */}
            <div className="sticky top-2 z-20 flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-xl bg-white/95 backdrop-blur-xs border border-slate-200/90 shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1 whitespace-nowrap">
                Page Flow:
              </span>
              {[
                { id: "ps-sec-header", label: "1. Header & Logo" },
                { id: "ps-sec-title-ref", label: "2. Title & Ref No." },
                { id: "ps-sec-body", label: "3. Body, Layout & Watermark" },
                { id: "ps-sec-fields", label: "4. Fields & Footer" },
              ].map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  data-ro-keep="true"
                  onClick={() =>
                    document
                      .getElementById(sec.id)
                      ?.scrollIntoView({ behavior: "smooth", block: "start" })
                  }
                  className="h-7 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 text-[11px] font-semibold text-slate-700 inline-flex items-center whitespace-nowrap shrink-0 transition cursor-pointer"
                >
                  {sec.label}
                </button>
              ))}
            </div>

            <fieldset
              disabled={isReadOnly}
              className="space-y-6 disabled:opacity-75"
            >
            {/* CARD 1: 1. Header: Logo, Company Name & Tagline */}
            <div
              id="ps-sec-header"
              className="scroll-mt-20 rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4 sm:p-5 space-y-5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>1. Header: Logo, Company Name &amp; Tagline</span>
                </div>
                <span className="text-[11px] font-medium text-slate-500">
                  Top of Payslip
                </span>
              </div>

            {/* Payslip Logo Source & Placement */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="lg:col-span-6 flex items-center gap-4">
                <div className="w-20 h-20 rounded-2xl bg-white border border-slate-200 p-2 flex items-center justify-center shrink-0 overflow-hidden shadow-2xs">
                  {(payslipConfig.logoSource === "CUSTOM"
                    ? payslipConfig.customLogoUrl
                    : companyLogo) ? (
                    <img
                      src={
                        (payslipConfig.logoSource === "CUSTOM"
                          ? payslipConfig.customLogoUrl
                          : companyLogo) || ""
                      }
                      alt="Payslip Logo"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <Building2 className="w-7 h-7 text-slate-300" />
                  )}
                </div>
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Logo on Salary Slip
                    </div>
                    <div className="inline-flex items-center rounded-xl bg-slate-50 border border-slate-200 p-0.5 text-[11px] font-bold">
                      {(
                        [
                          { id: "ORGANIZATION", label: "Same as Org Logo" },
                          { id: "CUSTOM", label: "Different Payslip Logo" },
                        ] as { id: PayslipLogoSource; label: string }[]
                      ).map((src) => (
                        <button
                          key={src.id}
                          type="button"
                          onClick={() =>
                            setPayslipConfig((prev) => ({
                              ...prev,
                              logoSource: src.id,
                            }))
                          }
                          className={`h-7 px-2.5 rounded-lg inline-flex items-center whitespace-nowrap transition cursor-pointer ${
                            (payslipConfig.logoSource || "ORGANIZATION") ===
                            src.id
                              ? "bg-indigo-600 text-white"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {src.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {payslipConfig.logoSource === "CUSTOM" ? (
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-slate-500">
                        Upload a separate logo dedicated only to Salary Slips
                        (your main Organization Logo remains unchanged).
                      </p>
                      {!isReadOnly && (
                        <div className="flex flex-wrap gap-2">
                          <label className="h-8 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
                            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {payslipConfig.customLogoUrl
                                ? "Change Payslip Logo"
                                : "Upload Payslip Logo"}
                            </span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/svg+xml"
                              onChange={handleCustomPayslipLogoFile}
                              className="hidden"
                            />
                          </label>
                          {payslipConfig.customLogoUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setPayslipConfig((prev) => ({
                                  ...prev,
                                  customLogoUrl: null,
                                }))
                              }
                              className="h-8 px-2.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center whitespace-nowrap cursor-pointer"
                            >
                              Remove Custom Logo
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-slate-500">
                        Using your workspace{" "}
                        <b className="text-slate-700">Organization Logo</b>{" "}
                        automatically.
                      </p>
                      {!isReadOnly && (
                        <div className="flex flex-wrap gap-2">
                          <label className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
                            <ImagePlus className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            <span>
                              {companyLogo
                                ? "Update Org Logo"
                                : "Upload Org Logo"}
                            </span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/svg+xml"
                              onChange={handleOrgLogoFile}
                              className="hidden"
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-3 space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Where to Show Logo
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: "LEFT", label: "Left" },
                      { id: "CENTER", label: "Center" },
                      { id: "RIGHT", label: "Right" },
                      { id: "HIDDEN", label: "Hide" },
                    ] as { id: LogoPosition; label: string }[]
                  ).map((pos) => (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() =>
                        setPayslipConfig((prev) => ({
                          ...prev,
                          logoPosition: pos.id,
                        }))
                      }
                      className={`h-9 px-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center whitespace-nowrap transition cursor-pointer ${
                        payslipConfig.logoPosition === pos.id
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-3 space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Logo Size
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "SM", label: "Small" },
                      { id: "MD", label: "Medium" },
                      { id: "LG", label: "Large" },
                    ] as { id: LogoSize; label: string }[]
                  ).map((sz) => (
                    <button
                      key={sz.id}
                      type="button"
                      onClick={() =>
                        setPayslipConfig((prev) => ({
                          ...prev,
                          logoSize: sz.id,
                        }))
                      }
                      className={`h-9 px-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center whitespace-nowrap transition cursor-pointer ${
                        payslipConfig.logoSize === sz.id
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Organization Header Text & Tagline Details */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  Company Legal Name *
                </label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-sm font-semibold"
                />
              </div>
              <div className="md:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold uppercase text-slate-600">
                    Tagline on Payslip
                  </label>
                  <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[10px] font-bold">
                    {(
                      [
                        { id: "ORGANIZATION", label: "Same as Org Tagline" },
                        { id: "CUSTOM", label: "Custom Payslip Tagline" },
                      ] as { id: PayslipTaglineSource; label: string }[]
                    ).map((tSrc) => (
                      <button
                        key={tSrc.id}
                        type="button"
                        onClick={() =>
                          setPayslipConfig((prev) => ({
                            ...prev,
                            taglineSource: tSrc.id,
                          }))
                        }
                        className={`h-6 px-2 rounded-md inline-flex items-center whitespace-nowrap transition cursor-pointer ${
                          (payslipConfig.taglineSource || "ORGANIZATION") ===
                          tSrc.id
                            ? "bg-indigo-600 text-white"
                            : "text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {tSrc.label}
                      </button>
                    ))}
                  </div>
                </div>
                {payslipConfig.taglineSource === "CUSTOM" ? (
                  <input
                    type="text"
                    value={payslipConfig.customTagline || ""}
                    onChange={(e) =>
                      setPayslipConfig((prev) => ({
                        ...prev,
                        customTagline: e.target.value,
                      }))
                    }
                    placeholder="Enter custom tagline shown only on Salary Slips..."
                    className="w-full h-9 px-3 rounded-xl border border-indigo-200 bg-white text-sm"
                  />
                ) : (
                  <input
                    type="text"
                    value={companyTagline}
                    onChange={(e) => setCompanyTagline(e.target.value)}
                    placeholder="e.g. Empowering People, Inventory & Operations (synced with Organization Details)"
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-sm"
                  />
                )}
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  Registered Address
                </label>
                <input
                  type="text"
                  value={companyAddress}
                  onChange={(e) => setCompanyAddress(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  Payslip Heading Prefix
                </label>
                <input
                  type="text"
                  value={payslipConfig.titleConfig?.prefixText ?? payslipConfig.payslipTitle}
                  onChange={(e) => updateTitleConfig({ prefixText: e.target.value })}
                  placeholder="Salary Slip (or leave blank for Month & Year only)"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  Tax / GSTIN / TAN Line
                </label>
                <input
                  type="text"
                  value={companyTaxId}
                  onChange={(e) => setCompanyTaxId(e.target.value)}
                  placeholder="GSTIN / TAN"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  Currency Symbol
                </label>
                <input
                  type="text"
                  value={payslipConfig.currencySymbol}
                  onChange={(e) =>
                    setPayslipConfig((prev) => ({
                      ...prev,
                      currencySymbol: e.target.value || "₹",
                    }))
                  }
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-sm font-bold"
                />
              </div>
            </div>

            {/* Font Color & Multi-Color Styling for Company Name & Tagline */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <BrandTextColorEditor
                label="Company Name Font Color"
                sampleText={companyName || "One Two This Is Name"}
                value={payslipConfig.companyNameColor}
                disabled={isReadOnly}
                onChange={(nextColorCfg) =>
                  setPayslipConfig((prev) => ({
                    ...prev,
                    companyNameColor: nextColorCfg,
                  }))
                }
              />
              <BrandTextColorEditor
                label="Tagline Font Color"
                sampleText={
                  (payslipConfig.taglineSource === "CUSTOM"
                    ? payslipConfig.customTagline
                    : companyTagline) || "Empowering People & Operations"
                }
                value={payslipConfig.taglineColor}
                disabled={isReadOnly}
                onChange={(nextColorCfg) =>
                  setPayslipConfig((prev) => ({
                    ...prev,
                    taglineColor: nextColorCfg,
                  }))
                }
              />
            </div>
            </div>

            {/* CARD 2: 2. Header Metadata: Slip Title & Reference Number */}
            <div
              id="ps-sec-title-ref"
              className="scroll-mt-20 rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4 sm:p-5 space-y-5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                  <Type className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>2. Header Metadata: Slip Title &amp; Reference Number</span>
                </div>
                <span className="text-[11px] font-medium text-slate-500">
                  Period Heading &amp; Ref Formula
                </span>
              </div>

            {/* Salary Slip Title / Period Text, Space, Layout & Position Customizer */}
            {(() => {
              const tc = payslipConfig.titleConfig || DEFAULT_PAYSLIP_TITLE_CONFIG;
              const liveTitleOut = formatPayslipTitleText(payslipConfig, month);
              return (
                <div className="p-4 sm:p-5 rounded-2xl border border-indigo-200/90 bg-indigo-50/35 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-3">
                    <div className="flex items-center gap-2">
                      <Type className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span className="text-xs font-bold uppercase tracking-wider text-indigo-950">
                        Payslip Period Heading (&ldquo;Salary Slip — November 2026&rdquo;) Text, Space &amp; Position
                      </span>
                      <InfoTooltip content="Customize how the payslip period heading reads (prefix + separator + month/year, or Month & Year Only, or custom tokens), plus its position on the slip, letter/word spacing, box padding, margins and colors." />
                    </div>
                    <span className="h-7 px-3 rounded-lg bg-white border border-indigo-200 text-xs font-bold text-indigo-800 inline-flex items-center whitespace-nowrap shadow-2xs">
                      Live Output:{" "}
                      {tc.displayMode === "HIDDEN"
                        ? "(Hidden)"
                        : liveTitleOut || "(Empty)"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                        Heading Content Mode
                      </label>
                      <select
                        value={tc.displayMode}
                        onChange={(e) =>
                          updateTitleConfig({
                            displayMode: e.target.value as PayslipTitleDisplayMode,
                          })
                        }
                        className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                      >
                        <option value="PREFIX_AND_MONTH">Prefix + Month &amp; Year</option>
                        <option value="MONTH_YEAR_ONLY">Month &amp; Year Only</option>
                        <option value="PREFIX_ONLY">Prefix / Custom Text</option>
                        <option value="CUSTOM_PATTERN">Custom Token Pattern</option>
                        <option value="HIDDEN">Hide Heading</option>
                      </select>
                      <p className="text-[11px] text-slate-500 mt-1">
                        e.g. Salary Slip — Nov 2026 or November 2026
                      </p>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                        Month &amp; Year Format
                      </label>
                      <select
                        value={tc.monthFormat}
                        onChange={(e) =>
                          updateTitleConfig({
                            monthFormat: e.target.value as PayslipMonthFormat,
                          })
                        }
                        className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                      >
                        <option value="LONG_YYYY">November 2026</option>
                        <option value="SHORT_YYYY">Nov 2026</option>
                        <option value="LONG_YY">November 26</option>
                        <option value="SHORT_YY">Nov 26</option>
                        <option value="MM_YYYY_SLASH">11/2026</option>
                        <option value="MM_YY_SLASH">11/26</option>
                        <option value="MM_YYYY_DASH">11-2026</option>
                        <option value="MONTH_ONLY">November (Only)</option>
                      </select>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Display style for pay period month &amp; year
                      </p>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                        Placement on Payslip
                      </label>
                      <select
                        value={tc.position}
                        onChange={(e) =>
                          updateTitleConfig({
                            position: e.target.value as PayslipTitlePosition,
                          })
                        }
                        className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                      >
                        <option value="HEADER_DEFAULT">Inside Org Header</option>
                        <option value="ABOVE_HEADER">Top of Page</option>
                        <option value="BELOW_HEADER">Sub-Header Strip</option>
                        <option value="ABOVE_EARNINGS">Above Earnings Table</option>
                      </select>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Where the period heading renders on the slip
                      </p>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                        Heading Visual Style
                      </label>
                      <select
                        value={tc.visualStyle}
                        onChange={(e) =>
                          updateTitleConfig({
                            visualStyle: e.target.value as PayslipTitleVisualStyle,
                          })
                        }
                        className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                      >
                        <option value="BADGE">Solid Theme Badge</option>
                        <option value="OUTLINE_BADGE">Outlined Pill</option>
                        <option value="FULL_BAR">Full-Width Banner</option>
                        <option value="UNDERLINED">Underlined Accent</option>
                        <option value="PLAIN_TEXT">Plain Text</option>
                      </select>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Badge, banner, underline, or plain heading look
                      </p>
                    </div>
                  </div>

                  {tc.displayMode !== "HIDDEN" && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                            Prefix Text
                          </label>
                          <input
                            type="text"
                            value={tc.prefixText}
                            onChange={(e) =>
                              updateTitleConfig({ prefixText: e.target.value })
                            }
                            placeholder="e.g. Salary Slip / Pay Advice"
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs bg-white"
                          />
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {["Salary Slip", "Payslip", "Pay Advice", "Salary Statement"].map(
                              (preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => updateTitleConfig({ prefixText: preset })}
                                  className="px-2 py-0.5 rounded-md bg-white border border-slate-200 hover:border-indigo-300 text-[10px] font-semibold text-slate-600 whitespace-nowrap cursor-pointer"
                                >
                                  {preset}
                                </button>
                              )
                            )}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                            Separator Between Prefix &amp; Month
                          </label>
                          <input
                            type="text"
                            value={tc.separator}
                            onChange={(e) =>
                              updateTitleConfig({ separator: e.target.value })
                            }
                            placeholder=" — "
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs bg-white font-mono"
                          />
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {[
                              { label: "—", val: " — " },
                              { label: "-", val: " - " },
                              { label: ":", val: ": " },
                              { label: "|", val: " | " },
                              { label: "/", val: " / " },
                              { label: "Space", val: " " },
                              { label: "None", val: "" },
                            ].map((s) => (
                              <button
                                key={s.label}
                                type="button"
                                onClick={() => updateTitleConfig({ separator: s.val })}
                                className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                                  tc.separator === s.val
                                    ? "bg-indigo-600 text-white border-indigo-600"
                                    : "bg-white border-slate-200 text-slate-600 hover:border-indigo-300"
                                }`}
                              >
                                {s.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                            Optional Suffix Text
                          </label>
                          <input
                            type="text"
                            value={tc.suffixText}
                            onChange={(e) =>
                              updateTitleConfig({ suffixText: e.target.value })
                            }
                            placeholder="e.g. (Confidential) or leave blank"
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs bg-white"
                          />
                        </div>
                      </div>

                      {tc.displayMode === "CUSTOM_PATTERN" && (
                        <div className="p-3 rounded-xl bg-white border border-indigo-200 space-y-2">
                          <label className="block text-[11px] font-semibold uppercase text-slate-600">
                            Custom Title Pattern
                          </label>
                          <input
                            type="text"
                            value={tc.customPattern}
                            onChange={(e) =>
                              updateTitleConfig({ customPattern: e.target.value })
                            }
                            placeholder="{prefix} — {month_full} {yyyy}"
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-mono"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              "{prefix}",
                              "{sep}",
                              "{month}",
                              "{month_full}",
                              "{month_short}",
                              "{mm}",
                              "{yyyy}",
                              "{yy}",
                              "{suffix}",
                            ].map((tok) => (
                              <button
                                key={tok}
                                type="button"
                                onClick={() =>
                                  updateTitleConfig({
                                    customPattern: `${tc.customPattern}${tok}`,
                                  })
                                }
                                className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-[10px] font-mono text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                              >
                                + {tok}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                            Alignment
                          </label>
                          <select
                            value={tc.align}
                            onChange={(e) =>
                              updateTitleConfig({
                                align: e.target.value as PayslipBoxAlign,
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs bg-white font-semibold whitespace-nowrap"
                          >
                            <option value="AUTO">Auto</option>
                            <option value="LEFT">Left</option>
                            <option value="CENTER">Center</option>
                            <option value="RIGHT">Right</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                            Text Case
                          </label>
                          <select
                            value={tc.textCase}
                            onChange={(e) =>
                              updateTitleConfig({
                                textCase: e.target.value as PayslipTextCase,
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs bg-white font-semibold whitespace-nowrap"
                          >
                            <option value="UPPERCASE">UPPERCASE</option>
                            <option value="AS_TYPED">As Typed</option>
                            <option value="TITLE_CASE">Title Case</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                            Font Size ({tc.fontSizePx}px)
                          </label>
                          <input
                            type="number"
                            min={10}
                            max={24}
                            value={tc.fontSizePx}
                            onChange={(e) =>
                              updateTitleConfig({
                                fontSizePx: Number(e.target.value) || 12,
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                            Letter Space (em)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={0.3}
                            step={0.01}
                            value={tc.letterSpacingEm}
                            onChange={(e) =>
                              updateTitleConfig({
                                letterSpacingEm: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                            Word Space ({tc.wordSpacingPx}px)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={20}
                            value={tc.wordSpacingPx}
                            onChange={(e) =>
                              updateTitleConfig({
                                wordSpacingPx: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                            Pad X / Y (px)
                          </label>
                          <div className="flex gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={36}
                              value={tc.paddingX}
                              onChange={(e) =>
                                updateTitleConfig({
                                  paddingX: Number(e.target.value) || 0,
                                })
                              }
                              title="Horizontal inner padding (px)"
                              className="w-1/2 h-9 px-2 rounded-lg border border-slate-200 text-xs bg-white"
                            />
                            <input
                              type="number"
                              min={0}
                              max={20}
                              value={tc.paddingY}
                              onChange={(e) =>
                                updateTitleConfig({
                                  paddingY: Number(e.target.value) || 0,
                                })
                              }
                              title="Vertical inner padding (px)"
                              className="w-1/2 h-9 px-2 rounded-lg border border-slate-200 text-xs bg-white"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                            Space Top / Btm (px)
                          </label>
                          <div className="flex gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={40}
                              value={tc.marginTopPx}
                              onChange={(e) =>
                                updateTitleConfig({
                                  marginTopPx: Number(e.target.value) || 0,
                                })
                              }
                              title="Top outer spacing (px)"
                              className="w-1/2 h-9 px-2 rounded-lg border border-slate-200 text-xs bg-white"
                            />
                            <input
                              type="number"
                              min={0}
                              max={40}
                              value={tc.marginBottomPx}
                              onChange={(e) =>
                                updateTitleConfig({
                                  marginBottomPx: Number(e.target.value) || 0,
                                })
                              }
                              title="Bottom outer spacing (px)"
                              className="w-1/2 h-9 px-2 rounded-lg border border-slate-200 text-xs bg-white"
                            />
                          </div>
                        </div>

                        <div className="flex flex-col justify-between sm:col-span-2">
                          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                            Weight &amp; Custom Colors
                          </label>
                          <div className="flex flex-wrap items-center gap-3 h-9">
                            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap">
                              <input
                                type="checkbox"
                                checked={tc.bold}
                                onChange={(e) =>
                                  updateTitleConfig({ bold: e.target.checked })
                                }
                                className="rounded border-slate-300"
                              />
                              <span>Bold Text</span>
                            </label>
                            <div className="flex items-center gap-2">
                              <input
                                type="color"
                                value={tc.customTextColor || "#ffffff"}
                                onChange={(e) =>
                                  updateTitleConfig({
                                    customTextColor: e.target.value,
                                  })
                                }
                                title="Custom Text Color"
                                className="w-7 h-7 rounded border border-slate-200 cursor-pointer bg-white"
                              />
                              <input
                                type="color"
                                value={tc.customBgColor || "#0f172a"}
                                onChange={(e) =>
                                  updateTitleConfig({
                                    customBgColor: e.target.value,
                                  })
                                }
                                title="Custom Background Color"
                                className="w-7 h-7 rounded border border-slate-200 cursor-pointer bg-white"
                              />
                              {(tc.customTextColor || tc.customBgColor) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateTitleConfig({
                                      customTextColor: "",
                                      customBgColor: "",
                                    })
                                  }
                                  className="text-xs font-semibold text-indigo-600 hover:underline whitespace-nowrap cursor-pointer"
                                >
                                  Reset Auto
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })()}

            {/* Salary Slip Reference Number Customizer (e.g. Emp 49 + May 2026 = 490526) */}
            {(() => {
              const rc = payslipConfig.refConfig || DEFAULT_PAYSLIP_REF_CONFIG;
              const sample49May = formatPayslipRefNumber(
                payslipConfig,
                "49",
                "2026-05"
              );
              const previewEmpRef = formatPayslipRefNumber(
                payslipConfig,
                previewSample.employee.empCode,
                month,
                previewSample.payroll.paidDate
              );
              return (
                <div className="p-4 sm:p-5 rounded-2xl border border-emerald-200/90 bg-emerald-50/35 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 pb-3">
                    <div className="flex items-center gap-2">
                      <Hash className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-950">
                        Salary Slip Reference Number Generator (Emp Code + MM + YY)
                      </span>
                      <InfoTooltip content="Automatically builds a unique Reference Number by combining Employee Code + Month Paid (MM) + Year Paid (YY). For example, Emp Code 49 paid for May 2026 produces 490526. Customize formula, employee code extraction, position, label, spacing and style." />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="h-7 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-white border border-emerald-200 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rc.enabled}
                          onChange={(e) =>
                            updateRefConfig({ enabled: e.target.checked })
                          }
                          className="rounded border-slate-300 text-emerald-600"
                        />
                        <span>Show Reference No.</span>
                      </label>
                      <span className="h-7 px-2.5 rounded-lg bg-white border border-emerald-200 text-[11px] font-mono font-bold text-emerald-800 inline-flex items-center whitespace-nowrap">
                        Emp 49 (May 2026) → {sample49May}
                      </span>
                      <span className="h-7 px-2.5 rounded-lg bg-emerald-700 text-white text-[11px] font-mono font-bold inline-flex items-center whitespace-nowrap">
                        Preview ({previewSample.employee.empCode}) →{" "}
                        {rc.label ? `${rc.label}${rc.labelSeparator ?? " "}` : ""}
                        {previewEmpRef}
                      </span>
                    </div>
                  </div>

                  {rc.enabled && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                            Reference Formula Preset
                          </label>
                          <select
                            value={rc.formulaPreset}
                            onChange={(e) =>
                              updateRefConfig({
                                formulaPreset: e.target.value as PayslipRefFormulaPreset,
                              })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                          >
                            <option value="EMPCODE_MM_YY">EmpCode + MMYY (490526)</option>
                            <option value="EMPCODE_DASH_MMYY">EmpCode - MMYY (49-0526)</option>
                            <option value="PREFIX_EMPCODE_MMYY">Prefix + EmpCode + MMYY</option>
                            <option value="EMPCODE_YYYY_MM">EmpCode + YYYYMM (49202605)</option>
                            <option value="CUSTOM_PATTERN">Custom Token Pattern</option>
                          </select>
                          <p className="text-[11px] text-slate-500 mt-1">
                            Pattern joining employee code &amp; period
                          </p>
                        </div>

                        <div>
                          <label className="flex items-center gap-1 text-[11px] font-semibold uppercase text-slate-600 mb-1">
                            <span>Employee Code Format</span>
                            <InfoTooltip content="Use 'Exact' when employee codes are already numeric (like 49). Choose 'Numeric Only (Strip Prefix & Leading 0s)' if codes look like EMP049 and you want 490526." />
                          </label>
                          <select
                            value={rc.empCodeMode}
                            onChange={(e) =>
                              updateRefConfig({
                                empCodeMode: e.target.value as PayslipRefEmpCodeMode,
                              })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                          >
                            <option value="EXACT">Exact Code (EMP001)</option>
                            <option value="NUMERIC_NO_ZERO">Numeric, No 0s (49)</option>
                            <option value="DIGITS_KEEP_ZERO">Digits, Keep 0s (049)</option>
                          </select>
                          <p className="text-[11px] text-slate-500 mt-1">
                            Prefix &amp; zero-padding rule for EMP codes
                          </p>
                        </div>

                        <div>
                          <label className="flex items-center gap-1 text-[11px] font-semibold uppercase text-slate-600 mb-1">
                            <span>Paid Month Source</span>
                            <InfoTooltip content="Use 'Salary Slip Month' (May slip = 0526), or 'Following Payout Month (+1)' if May salary is disbursed in June (0626)." />
                          </label>
                          <select
                            value={rc.monthSource}
                            onChange={(e) =>
                              updateRefConfig({
                                monthSource: e.target.value as PayslipRefMonthSource,
                              })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                          >
                            <option value="SALARY_MONTH">Salary Slip Month (0526)</option>
                            <option value="NEXT_MONTH_PAYOUT">Following Month +1 (0626)</option>
                            <option value="ACTUAL_PAID_DATE">Actual Paid Date</option>
                          </select>
                          <p className="text-[11px] text-slate-500 mt-1">
                            Drives the MMYY digits in reference numbers
                          </p>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                            Position on Payslip
                          </label>
                          <select
                            value={rc.position}
                            onChange={(e) =>
                              updateRefConfig({
                                position: e.target.value as PayslipRefPosition,
                              })
                            }
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                          >
                            <option value="BELOW_TITLE">Below Slip Title</option>
                            <option value="ABOVE_TITLE">Above Slip Title</option>
                            <option value="TOP_BAR">Top Corner (Above Header)</option>
                            <option value="BELOW_HEADER_BAR">Below Header Bar</option>
                            <option value="EMPLOYEE_GRID">Inside Employee Grid</option>
                            <option value="FOOTER">Footer (Above Disclaimer)</option>
                          </select>
                          <p className="text-[11px] text-slate-500 mt-1">
                            Placement of the reference badge on the slip
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                            Reference Label Text
                          </label>
                          <input
                            type="text"
                            value={rc.label}
                            onChange={(e) =>
                              updateRefConfig({ label: e.target.value })
                            }
                            placeholder="Ref No: (or leave blank for number only)"
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                            Label Separator
                          </label>
                          <input
                            type="text"
                            value={rc.labelSeparator}
                            onChange={(e) =>
                              updateRefConfig({ labelSeparator: e.target.value })
                            }
                            placeholder="Space"
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs bg-white font-mono"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                            Optional Number Prefix
                          </label>
                          <input
                            type="text"
                            value={rc.refPrefix}
                            onChange={(e) =>
                              updateRefConfig({ refPrefix: e.target.value })
                            }
                            placeholder="Leave blank for pure 490526 or e.g. SS/"
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs bg-white font-mono"
                          />
                        </div>
                      </div>

                      {rc.formulaPreset === "CUSTOM_PATTERN" && (
                        <div className="p-3 rounded-xl bg-white border border-emerald-200 space-y-2">
                          <label className="block text-[11px] font-semibold uppercase text-slate-600">
                            Custom Reference Number Pattern
                          </label>
                          <input
                            type="text"
                            value={rc.customPattern}
                            onChange={(e) =>
                              updateRefConfig({ customPattern: e.target.value })
                            }
                            placeholder="{emp_code}{mm}{yy}"
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-mono"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              "{emp_code}",
                              "{emp_num}",
                              "{emp_digits}",
                              "{emp_raw}",
                              "{mm}",
                              "{m}",
                              "{yy}",
                              "{yyyy}",
                              "{month_short}",
                              "{ref_prefix}",
                            ].map((tok) => (
                              <button
                                key={tok}
                                type="button"
                                onClick={() =>
                                  updateRefConfig({
                                    customPattern: `${rc.customPattern}${tok}`,
                                  })
                                }
                                className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-mono text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                              >
                                + {tok}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                            Visual Style
                          </label>
                          <select
                            value={rc.visualStyle}
                            onChange={(e) =>
                              updateRefConfig({
                                visualStyle: e.target.value as PayslipRefVisualStyle,
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs bg-white font-semibold whitespace-nowrap"
                          >
                            <option value="SUBTLE_TEXT">Subtle Text</option>
                            <option value="PILL_BADGE">Soft Pill Badge</option>
                            <option value="ACCENT_TAG">Theme Accent Tag</option>
                            <option value="BOXED">Outlined Box</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                            Alignment
                          </label>
                          <select
                            value={rc.align}
                            onChange={(e) =>
                              updateRefConfig({
                                align: e.target.value as PayslipBoxAlign,
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs bg-white font-semibold whitespace-nowrap"
                          >
                            <option value="AUTO">Auto</option>
                            <option value="LEFT">Left</option>
                            <option value="CENTER">Center</option>
                            <option value="RIGHT">Right</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                            Font Style
                          </label>
                          <select
                            value={rc.fontFamily}
                            onChange={(e) =>
                              updateRefConfig({
                                fontFamily:
                                  e.target.value === "SANS" ? "SANS" : "MONO",
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs bg-white font-semibold whitespace-nowrap"
                          >
                            <option value="MONO">Monospace</option>
                            <option value="SANS">Clean Sans</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                            Font Size ({rc.fontSizePx}px)
                          </label>
                          <input
                            type="number"
                            min={9}
                            max={18}
                            value={rc.fontSizePx}
                            onChange={(e) =>
                              updateRefConfig({
                                fontSizePx: Number(e.target.value) || 11,
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                            Letter Space (em)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={0.25}
                            step={0.01}
                            value={rc.letterSpacingEm}
                            onChange={(e) =>
                              updateRefConfig({
                                letterSpacingEm: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-xs bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                            Space Top / Btm (px)
                          </label>
                          <div className="flex gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={32}
                              value={rc.marginTopPx}
                              onChange={(e) =>
                                updateRefConfig({
                                  marginTopPx: Number(e.target.value) || 0,
                                })
                              }
                              title="Top outer spacing (px)"
                              className="w-1/2 h-9 px-2 rounded-lg border border-slate-200 text-xs bg-white"
                            />
                            <input
                              type="number"
                              min={0}
                              max={32}
                              value={rc.marginBottomPx}
                              onChange={(e) =>
                                updateRefConfig({
                                  marginBottomPx: Number(e.target.value) || 0,
                                })
                              }
                              title="Bottom outer spacing (px)"
                              className="w-1/2 h-9 px-2 rounded-lg border border-slate-200 text-xs bg-white"
                            />
                          </div>
                        </div>

                        <div className="flex flex-col justify-between sm:col-span-3">
                          <div className="flex flex-wrap items-center gap-4 pt-1">
                            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap">
                              <input
                                type="checkbox"
                                checked={rc.bold}
                                onChange={(e) =>
                                  updateRefConfig({ bold: e.target.checked })
                                }
                                className="rounded border-slate-300"
                              />
                              <span>Bold Text</span>
                            </label>
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-semibold text-slate-500">
                                Color:
                              </span>
                              <input
                                type="color"
                                value={rc.customColor || "#334155"}
                                onChange={(e) =>
                                  updateRefConfig({ customColor: e.target.value })
                                }
                                title="Custom Reference Color"
                                className="w-7 h-7 rounded border border-slate-200 cursor-pointer bg-white"
                              />
                              {rc.customColor && (
                                <button
                                  type="button"
                                  onClick={() => updateRefConfig({ customColor: "" })}
                                  className="text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap cursor-pointer"
                                >
                                  Reset Auto
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })()}
            </div>

            {/* CARD 3: 3. Body: Layout, Theme & Watermark */}
            <div
              id="ps-sec-body"
              className="scroll-mt-20 rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                  <LayoutTemplate className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>3. Body: Layout, Theme &amp; Watermark</span>
                </div>
                <span className="text-[11px] font-medium text-slate-500">
                  Columns, Accent Palette &amp; Watermark
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                    Header Presentation Style
                  </label>
                  <select
                    value={payslipConfig.headerStyle}
                    onChange={(e) =>
                      setPayslipConfig((prev) => ({
                        ...prev,
                        headerStyle: e.target.value as HeaderStyle,
                      }))
                    }
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                  >
                    <option value="CLASSIC_SPLIT">Classic Split</option>
                    <option value="CENTERED_FORMAL">Centered Formal</option>
                    <option value="COMPACT_BANNER">Modern Tinted Banner</option>
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Arrangement of logo, title &amp; company info
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                    Employee Details Grid
                  </label>
                  <select
                    value={payslipConfig.employeeGridCols}
                    onChange={(e) =>
                      setPayslipConfig((prev) => ({
                        ...prev,
                        employeeGridCols: Number(e.target.value) === 2 ? 2 : 4,
                      }))
                    }
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                  >
                    <option value={4}>4-Column Compact</option>
                    <option value={2}>2-Column Spacious</option>
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Columns used for employee metadata
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                    Earnings &amp; Deductions Table
                  </label>
                  <select
                    value={payslipConfig.earningsLayout}
                    onChange={(e) =>
                      setPayslipConfig((prev) => ({
                        ...prev,
                        earningsLayout: e.target.value as EarningsLayout,
                      }))
                    }
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                  >
                    <option value="SIDE_BY_SIDE">Side-by-Side Split</option>
                    <option value="STACKED">Stacked Full-Width</option>
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Earnings | Deductions side-by-side or stacked
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase text-slate-500 mb-1">
                    Color Accent Theme
                  </label>
                  <select
                    value={payslipConfig.accentTheme}
                    onChange={(e) =>
                      setPayslipConfig((prev) => ({
                        ...prev,
                        accentTheme: e.target.value as AccentTheme,
                      }))
                    }
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                  >
                    <option value="SLATE">Executive Dark Slate</option>
                    <option value="INDIGO">Corporate Indigo</option>
                    <option value="EMERALD">Finance Emerald</option>
                    <option value="MINIMAL_BW">Minimal Monochrome</option>
                    <option value="CUSTOM">Custom / Gradient</option>
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Print-friendly ink saver or branded accent
                  </p>
                </div>
              </div>

              {/* Custom Color / Dual-Tone / Multi-Stop Gradient Builder */}
              {payslipConfig.accentTheme === "CUSTOM" && (
                <div className="p-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 space-y-4 mt-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Palette className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span className="text-xs font-bold uppercase tracking-wider text-indigo-950">
                        Custom Color Accent — Single Color, Dual-Tone or
                        Gradient
                      </span>
                    </div>

                    <div className="inline-flex items-center rounded-xl bg-white border border-indigo-200 p-1 gap-1">
                      {(
                        [
                          { id: "SOLID", label: "1 Color (Solid)" },
                          { id: "DUAL_TONE", label: "2 Colors (Dual-Tone)" },
                          { id: "GRADIENT", label: "Gradient (2–3 Colors)" },
                        ] as { id: CustomColorMode; label: string }[]
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            setPayslipConfig((prev) => ({
                              ...prev,
                              customColorMode: m.id,
                            }))
                          }
                          className={`h-7 px-3 rounded-lg text-xs font-bold inline-flex items-center whitespace-nowrap transition cursor-pointer ${
                            payslipConfig.customColorMode === m.id
                              ? "bg-indigo-600 text-white"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                        Primary Color (#1)
                      </label>
                      <div className="h-9 flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-2.5">
                        <input
                          type="color"
                          value={payslipConfig.customPrimaryColor}
                          onChange={(e) =>
                            setPayslipConfig((prev) => ({
                              ...prev,
                              customPrimaryColor: e.target.value,
                            }))
                          }
                          className="w-7 h-7 rounded border-0 cursor-pointer bg-transparent"
                        />
                        <input
                          type="text"
                          value={payslipConfig.customPrimaryColor}
                          onChange={(e) =>
                            setPayslipConfig((prev) => ({
                              ...prev,
                              customPrimaryColor: e.target.value,
                            }))
                          }
                          className="w-full text-xs font-mono font-bold text-slate-800 focus:outline-none"
                        />
                      </div>
                    </div>

                    {payslipConfig.customColorMode !== "SOLID" && (
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                          Secondary Color (#2)
                        </label>
                        <div className="h-9 flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-2.5">
                          <input
                            type="color"
                            value={payslipConfig.customSecondaryColor}
                            onChange={(e) =>
                              setPayslipConfig((prev) => ({
                                ...prev,
                                customSecondaryColor: e.target.value,
                              }))
                            }
                            className="w-7 h-7 rounded border-0 cursor-pointer bg-transparent"
                          />
                          <input
                            type="text"
                            value={payslipConfig.customSecondaryColor}
                            onChange={(e) =>
                              setPayslipConfig((prev) => ({
                                ...prev,
                                customSecondaryColor: e.target.value,
                              }))
                            }
                            className="w-full text-xs font-mono font-bold text-slate-800 focus:outline-none"
                          />
                        </div>
                      </div>
                    )}

                    {payslipConfig.customColorMode === "GRADIENT" && (
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-semibold uppercase text-slate-600 flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={payslipConfig.useThirdColorStop}
                              onChange={(e) =>
                                setPayslipConfig((prev) => ({
                                  ...prev,
                                  useThirdColorStop: e.target.checked,
                                }))
                              }
                              className="rounded border-slate-300"
                            />
                            <span>3rd Color Stop</span>
                          </label>
                        </div>
                        <div
                          className={`h-9 flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-2.5 ${
                            payslipConfig.useThirdColorStop
                              ? ""
                              : "opacity-45 pointer-events-none"
                          }`}
                        >
                          <input
                            type="color"
                            value={payslipConfig.customTertiaryColor}
                            onChange={(e) =>
                              setPayslipConfig((prev) => ({
                                ...prev,
                                customTertiaryColor: e.target.value,
                              }))
                            }
                            className="w-7 h-7 rounded border-0 cursor-pointer bg-transparent"
                          />
                          <input
                            type="text"
                            value={payslipConfig.customTertiaryColor}
                            onChange={(e) =>
                              setPayslipConfig((prev) => ({
                                ...prev,
                                customTertiaryColor: e.target.value,
                              }))
                            }
                            className="w-full text-xs font-mono font-bold text-slate-800 focus:outline-none"
                          />
                        </div>
                      </div>
                    )}

                    {payslipConfig.customColorMode === "GRADIENT" && (
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                          Gradient Direction
                        </label>
                        <select
                          value={payslipConfig.gradientAngle}
                          onChange={(e) =>
                            setPayslipConfig((prev) => ({
                              ...prev,
                              gradientAngle: Number(e.target.value),
                            }))
                          }
                          className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                        >
                          <option value={90}>90° Horizontal</option>
                          <option value={135}>135° Diagonal</option>
                          <option value={180}>180° Vertical</option>
                          <option value={45}>45° Upward Diagonal</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Live Swatch Preview Strip */}
                  <div
                    className="h-7 rounded-xl border border-black/10 flex items-center justify-center text-[11px] font-bold text-white shadow-inner"
                    style={{
                      background:
                        payslipConfig.customColorMode === "GRADIENT"
                          ? payslipConfig.useThirdColorStop
                            ? `linear-gradient(${payslipConfig.gradientAngle}deg, ${payslipConfig.customPrimaryColor}, ${payslipConfig.customSecondaryColor}, ${payslipConfig.customTertiaryColor})`
                            : `linear-gradient(${payslipConfig.gradientAngle}deg, ${payslipConfig.customPrimaryColor}, ${payslipConfig.customSecondaryColor})`
                          : payslipConfig.customColorMode === "DUAL_TONE"
                          ? `linear-gradient(90deg, ${payslipConfig.customPrimaryColor} 0%, ${payslipConfig.customPrimaryColor} 55%, ${payslipConfig.customSecondaryColor} 55%, ${payslipConfig.customSecondaryColor} 100%)`
                          : payslipConfig.customPrimaryColor,
                    }}
                  >
                    Live Accent Swatch Preview
                  </div>
                </div>
              )}

              {/* Background Watermark Image Customizer */}
              <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-4 mt-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-teal-600 shrink-0" />
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        Background Image as Watermark
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Place your organization logo or a custom seal/image
                        behind the salary slip content
                      </div>
                    </div>
                  </div>

                  <label className="h-9 inline-flex items-center gap-2 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 whitespace-nowrap cursor-pointer">
                    <input
                      type="checkbox"
                      checked={payslipConfig.showWatermark}
                      onChange={(e) =>
                        setPayslipConfig((prev) => ({
                          ...prev,
                          showWatermark: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300"
                    />
                    <span>Enable Background Watermark</span>
                  </label>
                </div>

                {payslipConfig.showWatermark && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-200/80 items-end">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                        Watermark Image Source
                      </label>
                      <select
                        value={payslipConfig.watermarkSource}
                        onChange={(e) =>
                          setPayslipConfig((prev) => ({
                            ...prev,
                            watermarkSource: e.target.value as WatermarkSource,
                          }))
                        }
                        className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                      >
                        <option value="PAYSLIP_LOGO">Active Payslip Logo</option>
                        <option value="COMPANY_LOGO">Organization Logo</option>
                        <option value="CUSTOM_IMAGE">Custom Image Upload</option>
                      </select>
                    </div>

                    {!isReadOnly && payslipConfig.watermarkSource === "CUSTOM_IMAGE" && (
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                          Upload Watermark Image
                        </label>
                        <div className="flex items-center gap-2">
                          <label className="h-9 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer">
                            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {payslipConfig.watermarkImageUrl
                                ? "Change Image"
                                : "Upload Image"}
                            </span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/svg+xml"
                              onChange={handleWatermarkFile}
                              className="hidden"
                            />
                          </label>
                          {payslipConfig.watermarkImageUrl && (
                            <img
                              src={payslipConfig.watermarkImageUrl}
                              alt="Watermark preview"
                              className="w-9 h-9 rounded-lg border border-slate-200 bg-white object-contain p-1"
                            />
                          )}
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                        Watermark Opacity (
                        {Math.round((payslipConfig.watermarkOpacity || 0.07) * 100)}
                        %)
                      </label>
                      <input
                        type="range"
                        min={0.03}
                        max={0.25}
                        step={0.01}
                        value={payslipConfig.watermarkOpacity || 0.07}
                        onChange={(e) =>
                          setPayslipConfig((prev) => ({
                            ...prev,
                            watermarkOpacity: Number(e.target.value),
                          }))
                        }
                        className="w-full h-9 accent-indigo-600"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                          Size
                        </label>
                        <select
                          value={payslipConfig.watermarkSize}
                          onChange={(e) =>
                            setPayslipConfig((prev) => ({
                              ...prev,
                              watermarkSize: e.target.value as WatermarkSize,
                            }))
                          }
                          className="w-full h-9 px-2.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                        >
                          <option value="SM">Small</option>
                          <option value="MD">Medium</option>
                          <option value="LG">Large</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">
                          Angle
                        </label>
                        <select
                          value={payslipConfig.watermarkRotation}
                          onChange={(e) =>
                            setPayslipConfig((prev) => ({
                              ...prev,
                              watermarkRotation: Number(e.target.value),
                            }))
                          }
                          className="w-full h-9 px-2.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white whitespace-nowrap"
                        >
                          <option value={0}>0° Flat</option>
                          <option value={-20}>-20° Tilt</option>
                          <option value={-35}>-35° Stamp</option>
                          <option value={-45}>-45° Diagonal</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* CARD 4: 4. Fields & Footer: Earnings, Deductions & Signatory */}
            <div
              id="ps-sec-fields"
              className="scroll-mt-20 rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4 sm:p-5 space-y-5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                  <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>
                    4. Fields &amp; Footer: Earnings, Deductions &amp; Signatory
                  </span>
                </div>
                <span className="text-[11px] font-medium text-slate-500">
                  Show / Hide Any Field
                </span>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase text-slate-400">
                  Header & Policy Metadata
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  <ToggleCheckbox
                    checked={payslipConfig.fields.companyTagline}
                    label="Company Tagline"
                    onChange={() => toggleField("companyTagline")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.companyAddress}
                    label="Company Address"
                    onChange={() => toggleField("companyAddress")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.companyContact}
                    label="Email / Phone / Website"
                    onChange={() => toggleField("companyContact")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.companyTaxId}
                    label="GSTIN / TAN / Tax ID"
                    onChange={() => toggleField("companyTaxId")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.statusBadge}
                    label="Payroll Status (Draft/Paid)"
                    onChange={() => toggleField("statusBadge")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.deductionRule}
                    label="Sandwich / Deduct Rule"
                    onChange={() => toggleField("deductionRule")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.refNumber}
                    label="Reference Number"
                    onChange={() => toggleField("refNumber")}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase text-slate-400">
                  Employee Identity & Bank Fields
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <ToggleCheckbox
                    checked={payslipConfig.fields.empCode}
                    label="Employee Code"
                    onChange={() => toggleField("empCode")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.department}
                    label="Department"
                    onChange={() => toggleField("department")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.designation}
                    label="Designation"
                    onChange={() => toggleField("designation")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.joinDate}
                    label="Date of Joining"
                    onChange={() => toggleField("joinDate")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.paidDate !== false}
                    label="Payment Date"
                    onChange={() => toggleField("paidDate")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.workLocation}
                    label="Work Location"
                    onChange={() => toggleField("workLocation")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.panNumber}
                    label="PAN Number"
                    onChange={() => toggleField("panNumber")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.bankAccount}
                    label="Bank & A/C Number"
                    onChange={() => toggleField("bankAccount")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.ifscCode}
                    label="IFSC Code"
                    onChange={() => toggleField("ifscCode")}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase text-slate-400">
                  Attendance Summary Counters
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                  <ToggleCheckbox
                    checked={payslipConfig.fields.attendanceSummary}
                    label="Show Strip"
                    onChange={() => toggleField("attendanceSummary")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.monthDays}
                    label="Month Days"
                    onChange={() => toggleField("monthDays")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.workDays}
                    label="Work Days"
                    onChange={() => toggleField("workDays")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.presentDays}
                    label="Present Days"
                    onChange={() => toggleField("presentDays")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.freeLeaveDays}
                    label="Free Leave"
                    onChange={() => toggleField("freeLeaveDays")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.paidLeaveDays}
                    label="Paid Leave"
                    onChange={() => toggleField("paidLeaveDays")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.lopDays}
                    label="LOP / Sandwich"
                    onChange={() => toggleField("lopDays")}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase text-slate-400">
                  Earnings & Deductions Rows
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <ToggleCheckbox
                    checked={payslipConfig.fields.basicSalary}
                    label="Basic Salary"
                    onChange={() => toggleField("basicSalary")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.hra}
                    label="HRA"
                    onChange={() => toggleField("hra")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.specialAllowance}
                    label="Special Allowance"
                    onChange={() => toggleField("specialAllowance")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.bonus}
                    label="Bonus / Incentive"
                    onChange={() => toggleField("bonus")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.showZeroRows}
                    label="Show ₹0 Rows"
                    onChange={() => toggleField("showZeroRows")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.lopDeduction}
                    label="LOP Leave Deduction"
                    onChange={() => toggleField("lopDeduction")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.pfDeduction}
                    label="PF Deduction"
                    onChange={() => toggleField("pfDeduction")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.ptDeduction}
                    label="Professional Tax (PT)"
                    onChange={() => toggleField("ptDeduction")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.tdsDeduction}
                    label="Income Tax / TDS"
                    onChange={() => toggleField("tdsDeduction")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.otherDeduction}
                    label="Other / Advance"
                    onChange={() => toggleField("otherDeduction")}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase text-slate-400">
                  Net Pay in Words, Signatures & Footer Note
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <ToggleCheckbox
                    checked={payslipConfig.fields.netInWords}
                    label="Net Salary in Words"
                    onChange={() => toggleField("netInWords")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.employeeSignature}
                    label="Employee Signature"
                    onChange={() => toggleField("employeeSignature")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.authorizedSignature}
                    label="Authorized Signatory"
                    onChange={() => toggleField("authorizedSignature")}
                  />
                  <ToggleCheckbox
                    checked={payslipConfig.fields.footerNote}
                    label="Footer Disclaimer"
                    onChange={() => toggleField("footerNote")}
                  />
                </div>

                {payslipConfig.fields.footerNote && (
                  <input
                    type="text"
                    value={payslipConfig.footerNoteText}
                    onChange={(e) =>
                      setPayslipConfig((prev) => ({
                        ...prev,
                        footerNoteText: e.target.value,
                      }))
                    }
                    placeholder="Footer disclaimer text..."
                    className="w-full h-9 mt-2 px-3.5 rounded-xl border border-slate-200 bg-white text-xs"
                  />
                )}
              </div>
            </div>
            </fieldset>
          </form>

          {/* LIVE REAL-TIME PAYSLIP PREVIEW */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1">
              Live Payslip Preview (Updates Instantly as You Customize Above)
            </div>
            <PayslipRenderer
              emp={previewSample.employee}
              payroll={previewSample.payroll}
              org={orgBundle}
              config={payslipConfig}
              month={month}
              earningsDisplay={resolveSlipEarningsDisplay(previewSample)}
            />
          </div>
        </div>
      )}

      {/* PAYSLIPS VIEW */}
      {activeTab === "payslips" &&
        subView === "payslips" &&
        (loading ? (
          <div className="p-12 text-center text-sm text-slate-500 bg-white rounded-2xl border border-slate-200">
            Generating salary slips...
          </div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center space-y-3 bg-white rounded-2xl border border-amber-200/80">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-200">
              <Lock className="w-6 h-6" />
            </div>
            <div className="font-bold text-slate-900 text-base">
              {isEmployeeSelfOnly
                ? `Salary Slip Not Available Yet for ${month}`
                : `Payroll Not Marked as PAID for ${month}`}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 max-w-lg mx-auto">
              {isEmployeeSelfOnly ? (
                <>
                  Salary slips can only be generated after monthly payroll is
                  marked as <b>PAID</b>.
                  {gateSummary?.unpaidEmployees?.[0]
                    ? ` (Current payroll status: ${gateSummary.unpaidEmployees[0].status})`
                    : ""}
                </>
              ) : (
                <>
                  Salary slips can only be generated after payroll for{" "}
                  <b>{month}</b> is marked as <b>PAID</b> (
                  {gateSummary?.unpaidCount ?? 0} employee
                  {(gateSummary?.unpaidCount ?? 0) === 1 ? "" : "s"} currently
                  Draft/Finalized).
                </>
              )}
            </p>
            {checkingPaidMonths ? (
              <div className="text-xs text-slate-400">
                Checking recent months for available paid salary slips...
              </div>
            ) : availablePaidMonths.length > 0 ? (
              <div className="pt-2 flex flex-col items-center gap-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Available Paid Months (Click to Open)
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {availablePaidMonths.map((item) => (
                    <button
                      key={item.month}
                      type="button"
                      data-ro-keep="true"
                      onClick={() => setMonth(item.month)}
                      className="h-8 px-3 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {item.label} ({item.count}{" "}
                        {item.count === 1 ? "slip" : "slips"})
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                {getRecentMonthsBefore(month, 1)[0] && (
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() =>
                      setMonth(getRecentMonthsBefore(month, 1)[0])
                    }
                    className="h-8 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Check Previous Month (
                      {formatShortMonthLabel(
                        getRecentMonthsBefore(month, 1)[0]
                      )}
                      )
                    </span>
                  </button>
                )}
                <span className="text-xs text-slate-400">
                  Use the month selector above to browse earlier paid months.
                </span>
              </div>
            )}
            {!isEmployeeSelfOnly && (
              <div className="pt-1">
                <Link
                  href={`/payroll?month=${month}`}
                  className="inline-flex items-center gap-1.5 h-8 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap shadow-xs"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Go to Payroll ({month}) to Mark Paid →</span>
                </Link>
              </div>
            )}
          </div>
        ) : visibleSlips.length === 0 ? (
          <div className="p-12 text-center space-y-2 bg-white rounded-2xl border border-slate-200">
            <FileText className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="font-semibold text-slate-700">
              {isEmployeeSelfOnly
                ? "No salary slip found for your linked employee profile in this month."
                : "Select at least one paid employee above to view or print their Salary Slip"}
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            {visibleSlips.map((item, idx) => {
              const fallbackOrg: OrganizationInfo = {
                ...sessionOrg,
                ...orgBundle,
                payslipConfig,
              };
              const empOrg = resolveClientEmployeeOrganization(
                item.employee,
                effectiveOrgs,
                fallbackOrg
              );
              const resolvedConfig =
                empOrg.id === configOrgId
                  ? payslipConfig
                  : empOrg.payslipConfig || payslipConfig;
              const resolvedOrgBundle =
                empOrg.id === configOrgId ? orgBundle : empOrg;
              return (
                <PayslipRenderer
                  key={item.employee.id}
                  emp={item.employee}
                  payroll={item.payroll}
                  org={resolvedOrgBundle}
                  config={resolvedConfig}
                  month={month}
                  pageBreakAfter={idx < visibleSlips.length - 1}
                  earningsDisplay={resolveSlipEarningsDisplay(item)}
                />
              );
            })}
          </div>
        ))}
    </div>
  );
}

export default function SalarySlipsPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm text-slate-500">
            Loading salary slips...
          </div>
        }
      >
        <SalarySlipsContent />
      </Suspense>
    </AppShell>
  );
}
