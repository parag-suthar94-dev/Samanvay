"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import AppShell, { useWorkspaceSession } from "@/components/AppShell";
import SectionSubTabs, {
  useResolvedSubTab,
} from "@/components/SectionSubTabs";
import { WorkspacePanelSkeleton } from "@/components/WorkspaceRouteSkeleton";
import ScrollableTableWrapper from "@/components/ScrollableTableWrapper";
import { useUrlQueryState } from "@/hooks/useUrlQueryState";
import type { HrRecordItem } from "@/components/HrRecordsManager";

const HrRecordsManager = dynamic(
  () => import("@/components/HrRecordsManager"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const EmployeeContractsPanel = dynamic(
  () => import("@/components/EmployeeContractsPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const LoansAdvancesPanel = dynamic(
  () => import("@/components/LoansAdvancesPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const RentPayrollPanel = dynamic(
  () => import("@/components/RentPayrollPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const SalaryRevisionsPanel = dynamic(
  () => import("@/components/SalaryRevisionsPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
import {
  computeRentTdsAmount,
  round2,
  type RentPayrollRowItem,
  type RentPayrollSummary,
} from "@/lib/rent-payroll";
import type { MonthlyWorkingDaysBreakdown } from "@/lib/utils";
import { canWriteOnRoute } from "@/lib/rbac";
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  FileText,
  IndianRupee,
  Landmark,
  Layers,
  Lock,
  Receipt,
  Save,
  ShieldCheck,
  TrendingDown,
  Wallet,
  X,
} from "lucide-react";

interface PayrollMonthRevision {
  id: string;
  revisionType: "INCREMENT" | "DECREMENT" | "ADJUSTMENT";
  effectiveDate: string; // YYYY-MM-DD
  previousMonthlySalary: number;
  newMonthlySalary: number;
  deltaAmount: number; // positive for increment, negative for decrement
  deltaPercent: number;
  reason: string;
  count?: number;
}

interface PayrollRow {
  employee: {
    id: string;
    empCode: string;
    name: string;
    department: string;
    designation: string;
    monthlySalary: number;
    contractEndDate?: string | null;
    bankName: string | null;
    bankAccountNo: string | null;
    ifscCode: string | null;
  };
  payroll: {
    id: string | null;
    month: string;
    totalCalendarDays: number;
    scheduledWorkDays: number;
    presentDays: number;
    paidLeaveDays: number;
    freeLeaveDays: number;
    unpaidLeaveDays: number;
    absentDays: number;
    sandwichExtraDays: number;
    totalLopDays: number;
    basicEarned: number;
    hraEarned: number;
    allowanceEarned: number;
    bonusAmount: number;
    grossSalary: number;
    lopDeduction: number;
    pfDeduction: number;
    ptDeduction: number;
    tdsDeduction?: number;
    otherDeduction: number;
    totalDeductions: number;
    netPayable: number;
    deductModeApplied: string;
    status: string;
    paidDate: string | null;
    remarks: string;
  };
  monthRevision?: PayrollMonthRevision | null;
}

function getLocalMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function getLocalDateISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getDate()).padStart(2, "0")}`;
}

function PayrollSectionContent() {
  const activeTab = useResolvedSubTab("payroll", "dashboard");
  const { currentRouteAccess, formatDate } = useWorkspaceSession();
  const isReadOnly = !canWriteOnRoute(currentRouteAccess);

  const [rawMonth, setMonth] = useUrlQueryState("month", getLocalMonth());
  const month = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : getLocalMonth();
  const [deductMode, setDeductMode] = useState<
    "POLICY" | "JUST_TAKEN" | "SANDWICH"
  >("POLICY");
  const [policyDefaultMode, setPolicyDefaultMode] = useState("JUST_TAKEN");
  const [salaryDivisorMode, setSalaryDivisorMode] = useState("WORKING_DAYS");
  const [sandwichScope, setSandwichScope] = useState("ALL_LEAVES");
  const [workingDaysBreakdown, setWorkingDaysBreakdown] =
    useState<MonthlyWorkingDaysBreakdown | null>(null);
  const [rows, setRows] = useState<PayrollRow[]>([]);
  const [rentPayroll, setRentPayroll] = useState<RentPayrollSummary | null>(null);
  const [hrExtras, setHrExtras] = useState<HrRecordItem[]>([]);
  const [loanFacilities, setLoanFacilities] = useState<
    Array<{ id: string; status: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState("");
  const [configSubTab, setConfigSubTab] = useState<
    "RULES" | "ALLOWANCES" | "DEDUCTIONS"
  >("RULES");

  const [edits, setEdits] = useState<
    Record<
      string,
      { bonus: string; otherDed: string; paidDate: string; status: string }
    >
  >({});

  // Paid-lock & inline edit controls (Employees & Rent on Dashboard)
  const [unlockAllPaidEdit, setUnlockAllPaidEdit] = useState(false);
  const [editingEmpIds, setEditingEmpIds] = useState<string[]>([]);
  const [editingDashRentIds, setEditingDashRentIds] = useState<string[]>([]);
  const [dashRentEdits, setDashRentEdits] = useState<
    Record<
      string,
      {
        grossRent: string;
        tdsMode: "PERCENTAGE" | "AMOUNT";
        tdsValue: string;
        paidDate: string;
        status: "PAID" | "PENDING";
      }
    >
  >({});

  // Mark Payroll Paid modal state (supports Uniform "Same for All" OR "Separate per Payment")
  const [markPaidModalOpen, setMarkPaidModalOpen] = useState(false);
  const [paymentDateMode, setPaymentDateMode] = useState<"SAME" | "SEPARATE">(
    "SAME"
  );
  const [uniformPaidDate, setUniformPaidDate] = useState<string>(
    getLocalDateISO
  );
  const [quickFillDate, setQuickFillDate] = useState<string>(getLocalDateISO);
  const [selectedMarkPaidIds, setSelectedMarkPaidIds] = useState<string[]>([]);
  const [perEmpPaidDates, setPerEmpPaidDates] = useState<
    Record<string, string>
  >({});
  const [selectedMarkPaidRentIds, setSelectedMarkPaidRentIds] = useState<
    string[]
  >([]);
  const [perRentPaidDates, setPerRentPaidDates] = useState<
    Record<string, string>
  >({});

  useEffect(() => {
    setUnlockAllPaidEdit(false);
    setEditingEmpIds([]);
    setEditingDashRentIds([]);
  }, [month]);

  const loadPayroll = useCallback(
    async (
      targetMonth: string,
      mode: "POLICY" | "JUST_TAKEN" | "SANDWICH",
      silent = false
    ) => {
      if (!silent) {
        setLoading(true);
      }
      try {
        const params = new URLSearchParams({ month: targetMonth });
        if (mode !== "POLICY") {
          params.set("deductMode", mode);
        }
        const [res, hrRes, loansRes] = await Promise.all([
          fetch(`/api/payroll?${params.toString()}`),
          fetch("/api/hr-records?module=PAYROLL"),
          fetch("/api/payroll/loans"),
        ]);
        if (res.ok) {
          const data = await res.json();
          const fetched: PayrollRow[] = data.rows || [];
          setRows(fetched);
          setRentPayroll(data.rentPayroll || null);
          if (data.workingDaysBreakdown) {
            setWorkingDaysBreakdown(data.workingDaysBreakdown);
          }
          if (data.policy?.leaveDeductMode) {
            setPolicyDefaultMode(data.policy.leaveDeductMode);
          }
          if (data.policy?.salaryDivisorMode) {
            setSalaryDivisorMode(data.policy.salaryDivisorMode);
          }
          if (data.policy?.sandwichScope) {
            setSandwichScope(data.policy.sandwichScope);
          }
          const nextEdits: Record<
            string,
            { bonus: string; otherDed: string; paidDate: string; status: string }
          > = {};
          for (const r of fetched) {
            nextEdits[r.employee.id] = {
              bonus: String(r.payroll.bonusAmount || 0),
              otherDed: String(r.payroll.otherDeduction || 0),
              paidDate: r.payroll.paidDate || getLocalDateISO(),
              status: r.payroll.status || "DRAFT",
            };
          }
          setEdits(nextEdits);

          const nextRentEdits: Record<
            string,
            {
              grossRent: string;
              tdsMode: "PERCENTAGE" | "AMOUNT";
              tdsValue: string;
              paidDate: string;
              status: "PAID" | "PENDING";
            }
          > = {};
          for (const rr of (data.rentPayroll?.rows || []) as RentPayrollRowItem[]) {
            nextRentEdits[rr.propertyId] = {
              grossRent: String(rr.grossRent || 0),
              tdsMode: rr.tdsMode === "AMOUNT" ? "AMOUNT" : "PERCENTAGE",
              tdsValue: String(rr.tdsValue || 0),
              paidDate: rr.paidDate || getLocalDateISO(),
              status: rr.status === "PAID" ? "PAID" : "PENDING",
            };
          }
          setDashRentEdits(nextRentEdits);
        }
        if (hrRes.ok) {
          const d = await hrRes.json();
          setHrExtras(d.records || []);
        }
        if (loansRes.ok) {
          const ld = await loansRes.json();
          setLoanFacilities(ld.loans || []);
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    loadPayroll(month, deductMode);
    const onRefresh = () => {
      loadPayroll(month, deductMode, true);
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [month, deductMode, loadPayroll]);

  const totals = useMemo(() => {
    let gross = 0;
    let lopCut = 0;
    let pfCut = 0;
    let ptCut = 0;
    let employeeTds = 0;
    let advanceCut = 0;
    let statCut = 0;
    let net = 0;
    let draftCnt = 0;
    let finalizedCnt = 0;
    let paidCnt = 0;
    const deptNetMap = new Map<string, number>();

    for (const r of rows) {
      gross += r.payroll.grossSalary;
      lopCut += r.payroll.lopDeduction;
      pfCut += r.payroll.pfDeduction;
      ptCut += r.payroll.ptDeduction;
      employeeTds += r.payroll.tdsDeduction || 0;
      advanceCut += r.payroll.otherDeduction;
      statCut +=
        r.payroll.pfDeduction +
        r.payroll.ptDeduction +
        (r.payroll.tdsDeduction || 0) +
        r.payroll.otherDeduction;
      net += r.payroll.netPayable;

      if (r.payroll.status === "PAID") paidCnt += 1;
      else if (r.payroll.status === "FINALIZED") finalizedCnt += 1;
      else draftCnt += 1;

      const dept = r.employee.department || "General";
      deptNetMap.set(dept, (deptNetMap.get(dept) || 0) + r.payroll.netPayable);
    }

    const deptBreakdown = Array.from(deptNetMap.entries()).sort(
      (a, b) => b[1] - a[1]
    );

    const nowMs = Date.now();
    const sixtyDaysMs = 60 * 24 * 60 * 60 * 1000;
    const endingSoonContracts = hrExtras.filter((rec) => {
      if (rec.category !== "CONTRACT" || !rec.endDate) return false;
      const t = new Date(rec.endDate).getTime();
      return t >= nowMs && t - nowMs <= sixtyDaysMs;
    });

    const activeLoanFacilities = loanFacilities.filter(
      (loan) => loan.status === "ACTIVE" || loan.status === "APPROVED"
    ).length;

    const activeLegacyLoans = hrExtras.filter(
      (rec) =>
        (rec.category === "LOAN_ADVANCE" ||
          rec.category === "SALARY_ADVANCE") &&
        (rec.status === "ACTIVE" || rec.status === "APPROVED")
    ).length;

    const activeLoans =
      loanFacilities.length > 0 ? activeLoanFacilities : activeLegacyLoans;

    const pendingClaims = hrExtras.filter(
      (rec) =>
        (rec.category === "REIMBURSEMENT" ||
          rec.category === "LEAVE_ENCASHMENT" ||
          rec.category === "BONUS_ENCASHMENT") &&
        rec.status === "PENDING"
    ).length;

    const rentTds = rentPayroll?.totalTdsAmount ?? 0;
    const combinedTds = employeeTds + rentTds;

    return {
      gross,
      lopCut,
      pfCut,
      ptCut,
      employeeTds,
      rentTds,
      combinedTds,
      advanceCut,
      statCut,
      net,
      draftCnt,
      finalizedCnt,
      paidCnt,
      deptBreakdown,
      endingSoonContracts,
      activeLoans,
      pendingClaims,
    };
  }, [rows, hrExtras, loanFacilities, rentPayroll]);

  const allEmployeesPaid =
    rows.length > 0 && rows.every((r) => r.payroll.status === "PAID");
  const hasActiveRent = Boolean(rentPayroll && rentPayroll.rows.length > 0);
  const allRentPaid =
    !hasActiveRent ||
    Boolean(rentPayroll?.rows.every((r) => r.status === "PAID"));
  const hasAnyPayrollItems = rows.length > 0 || hasActiveRent;
  const isDashboardFullyPaid =
    hasAnyPayrollItems &&
    (rows.length === 0 || allEmployeesPaid) &&
    allRentPaid;

  async function saveSingleRow(empId: string, statusOverride?: string) {
    setSaving(true);
    setBanner("");
    try {
      const ed = edits[empId] || {
        bonus: "0",
        otherDed: "0",
        paidDate: getLocalDateISO(),
        status: "FINALIZED",
      };
      const nextStatus = statusOverride || ed.status || undefined;
      const res = await fetch("/api/payroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month,
          employeeId: empId,
          deductMode: deductMode === "POLICY" ? undefined : deductMode,
          bonusAmount: Number(ed.bonus || 0),
          otherDeduction: Number(ed.otherDed || 0),
          status: nextStatus,
          ...(nextStatus === "PAID"
            ? { paidDate: ed.paidDate || getLocalDateISO() }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setEditingEmpIds((prev) => prev.filter((id) => id !== empId));
        if (res.status === 202 || data.pendingApproval) {
          setEdits({});
          setBanner(
            data.message ||
              "Payroll update submitted for Admin/Manager approval. Showing last approved values until approved."
          );
          window.dispatchEvent(new Event("opspulse:session-refresh"));
        } else {
          setBanner("Payroll row updated!");
          setTimeout(() => setBanner(""), 2500);
        }
        await loadPayroll(month, deductMode);
      }
    } finally {
      setSaving(false);
    }
  }

  function cancelEditEmpRow(row: PayrollRow) {
    setEdits((prev) => ({
      ...prev,
      [row.employee.id]: {
        bonus: String(row.payroll.bonusAmount || 0),
        otherDed: String(row.payroll.otherDeduction || 0),
        paidDate: row.payroll.paidDate || getLocalDateISO(),
        status: row.payroll.status || "DRAFT",
      },
    }));
    setEditingEmpIds((prev) => prev.filter((id) => id !== row.employee.id));
  }

  async function saveSingleDashRentRow(
    propertyId: string,
    overrideStatus?: "PAID" | "PENDING",
    explicitPaidDate?: string
  ) {
    setSaving(true);
    setBanner("");
    try {
      const ed = dashRentEdits[propertyId];
      const nextStatus =
        overrideStatus || ed?.status || "PAID";
      const nextPaidDate =
        nextStatus === "PAID"
          ? explicitPaidDate || ed?.paidDate || getLocalDateISO()
          : "";
      const res = await fetch("/api/payroll/rent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month,
          propertyIds: [propertyId],
          status: nextStatus,
          paidDate: nextPaidDate || getLocalDateISO(),
          overridesByProperty: {
            [propertyId]: {
              ...(ed
                ? {
                    grossRent: Number(ed.grossRent || 0),
                    tdsMode: ed.tdsMode,
                    tdsValue: Number(ed.tdsValue || 0),
                  }
                : {}),
              status: nextStatus,
              paidDate: nextPaidDate,
            },
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setEditingDashRentIds((prev) => prev.filter((id) => id !== propertyId));
        setBanner(
          `Updated rent payroll (${nextStatus}${
            nextStatus === "PAID" ? ` · Paid Date: ${nextPaidDate}` : ""
          }).`
        );
        setTimeout(() => setBanner(""), 3000);
        await loadPayroll(month, deductMode);
      } else {
        setBanner(data.error || "Failed to update rent payroll.");
      }
    } finally {
      setSaving(false);
    }
  }

  function cancelEditDashRentRow(row: RentPayrollRowItem) {
    setDashRentEdits((prev) => ({
      ...prev,
      [row.propertyId]: {
        grossRent: String(row.grossRent || 0),
        tdsMode: row.tdsMode === "AMOUNT" ? "AMOUNT" : "PERCENTAGE",
        tdsValue: String(row.tdsValue || 0),
        paidDate: row.paidDate || getLocalDateISO(),
        status: row.status === "PAID" ? "PAID" : "PENDING",
      },
    }));
    setEditingDashRentIds((prev) => prev.filter((id) => id !== row.propertyId));
  }

  function openMarkPaidBulkModal() {
    const today = getLocalDateISO();
    const initialDates: Record<string, string> = {};
    for (const r of rows) {
      initialDates[r.employee.id] = r.payroll.paidDate || today;
    }
    const unpaidIds = rows
      .filter((r) => r.payroll.status !== "PAID")
      .map((r) => r.employee.id);

    const rentList = rentPayroll?.rows || [];
    const initialRentDates: Record<string, string> = {};
    for (const rr of rentList) {
      initialRentDates[rr.propertyId] = rr.paidDate || today;
    }
    const unpaidRentIds = rentList
      .filter((rr) => rr.status !== "PAID")
      .map((rr) => rr.propertyId);

    const hasAnyUnpaid = unpaidIds.length > 0 || unpaidRentIds.length > 0;
    if (!hasAnyUnpaid) return;

    setPerEmpPaidDates(initialDates);
    setSelectedMarkPaidIds(unpaidIds);
    setPerRentPaidDates(initialRentDates);
    setSelectedMarkPaidRentIds(unpaidRentIds);
    setUniformPaidDate(today);
    setQuickFillDate(today);
    setPaymentDateMode("SAME");
    setMarkPaidModalOpen(true);
  }

  function openMarkPaidSingleModal(row: PayrollRow) {
    const today = getLocalDateISO();
    const initialDates: Record<string, string> = {};
    for (const r of rows) {
      initialDates[r.employee.id] = r.payroll.paidDate || today;
    }
    const targetDate = row.payroll.paidDate || today;
    setPerEmpPaidDates(initialDates);
    setSelectedMarkPaidIds([row.employee.id]);
    setSelectedMarkPaidRentIds([]);
    setUniformPaidDate(targetDate);
    setQuickFillDate(targetDate);
    setPaymentDateMode("SAME");
    setMarkPaidModalOpen(true);
  }

  function toggleMarkPaidEmp(empId: string) {
    setSelectedMarkPaidIds((prev) =>
      prev.includes(empId) ? prev.filter((x) => x !== empId) : [...prev, empId]
    );
  }

  function toggleMarkPaidRent(propertyId: string) {
    setSelectedMarkPaidRentIds((prev) =>
      prev.includes(propertyId)
        ? prev.filter((x) => x !== propertyId)
        : [...prev, propertyId]
    );
  }

  function applyQuickFillDateToSelected() {
    if (!quickFillDate) return;
    setPerEmpPaidDates((prev) => {
      const next = { ...prev };
      for (const eid of selectedMarkPaidIds) {
        next[eid] = quickFillDate;
      }
      return next;
    });
    setPerRentPaidDates((prev) => {
      const next = { ...prev };
      for (const pid of selectedMarkPaidRentIds) {
        next[pid] = quickFillDate;
      }
      return next;
    });
  }

  async function confirmMarkPaidSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (
      selectedMarkPaidIds.length === 0 &&
      selectedMarkPaidRentIds.length === 0
    ) {
      return;
    }
    setSaving(true);
    setBanner("");
    try {
      let pendingApprovalTriggered = false;
      let approvalMsg = "";

      if (selectedMarkPaidIds.length > 0) {
        const rowMap = new Map(rows.map((r) => [r.employee.id, r]));
        const payments = selectedMarkPaidIds.map((empId) => {
          const r = rowMap.get(empId);
          const ed = edits[empId];
          const resolvedDate =
            paymentDateMode === "SEPARATE"
              ? perEmpPaidDates[empId] || uniformPaidDate || getLocalDateISO()
              : uniformPaidDate || getLocalDateISO();
          return {
            employeeId: empId,
            status: "PAID",
            paidDate: resolvedDate,
            bonusAmount: Number(ed?.bonus ?? r?.payroll.bonusAmount ?? 0),
            otherDeduction: Number(ed?.otherDed ?? r?.payroll.otherDeduction ?? 0),
          };
        });

        const res = await fetch("/api/payroll", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            month,
            deductMode: deductMode === "POLICY" ? undefined : deductMode,
            status: "PAID",
            paymentDateMode,
            paidDate: uniformPaidDate || getLocalDateISO(),
            employeeIds: selectedMarkPaidIds,
            payments,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 202 || data.pendingApproval) {
          pendingApprovalTriggered = true;
          approvalMsg =
            data.message ||
            "Payroll payment update submitted for Admin/Manager approval.";
        }
      }

      if (selectedMarkPaidRentIds.length > 0) {
        const paidDatesByProperty: Record<string, string> = {};
        for (const pid of selectedMarkPaidRentIds) {
          paidDatesByProperty[pid] =
            paymentDateMode === "SEPARATE"
              ? perRentPaidDates[pid] || uniformPaidDate || getLocalDateISO()
              : uniformPaidDate || getLocalDateISO();
        }
        await fetch("/api/payroll/rent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            month,
            propertyIds: selectedMarkPaidRentIds,
            status: "PAID",
            paidDate: uniformPaidDate || getLocalDateISO(),
            paidDatesByProperty,
          }),
        });
      }

      setMarkPaidModalOpen(false);
      if (pendingApprovalTriggered) {
        setEdits({});
        setBanner(approvalMsg);
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      } else {
        const parts: string[] = [];
        if (selectedMarkPaidIds.length > 0) {
          parts.push(
            `${selectedMarkPaidIds.length} employee${
              selectedMarkPaidIds.length === 1 ? "" : "s"
            }`
          );
        }
        if (selectedMarkPaidRentIds.length > 0) {
          parts.push(
            `${selectedMarkPaidRentIds.length} rent item${
              selectedMarkPaidRentIds.length === 1 ? "" : "s"
            }`
          );
        }
        setBanner(
          `Marked ${parts.join(" and ")} as PAID for ${month}!`
        );
        setTimeout(() => setBanner(""), 4000);
      }
      await loadPayroll(month, deductMode);
    } finally {
      setSaving(false);
    }
  }

  async function bulkProcessPayroll(nextStatus: "FINALIZED" | "PAID") {
    setSaving(true);
    setBanner("");
    try {
      const res = await fetch("/api/payroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month,
          deductMode: deductMode === "POLICY" ? undefined : deductMode,
          status: nextStatus,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (res.status === 202 || data.pendingApproval) {
          setEdits({});
          setBanner(
            data.message ||
              "Payroll update submitted for Admin/Manager approval. Showing last approved status until approved."
          );
          window.dispatchEvent(new Event("opspulse:session-refresh"));
        } else {
          setBanner(
            nextStatus === "PAID"
              ? `All ${month} salaries marked as PAID!`
              : `Monthly payroll for ${month} finalized!`
          );
          setTimeout(() => setBanner(""), 3000);
        }
        await loadPayroll(month, deductMode);
      }
    } finally {
      setSaving(false);
    }
  }

  async function savePayrollConfig(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setBanner("");
    try {
      const res = await fetch("/api/attendance/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          salaryDivisorMode,
          leaveDeductMode: policyDefaultMode,
          sandwichScope,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (res.status === 202 || data.pendingApproval) {
          setBanner(
            data.message ||
              "Payroll configuration submitted for Admin/Manager approval. Showing last approved rules until approved."
          );
          window.dispatchEvent(new Event("opspulse:session-refresh"));
        } else {
          setBanner("Payroll calculation rules saved!");
          setTimeout(() => setBanner(""), 3000);
        }
        await loadPayroll(month, deductMode);
      }
    } finally {
      setSaving(false);
    }
  }

  function exportPayrollCSV() {
    const headers = [
      "Month",
      "Emp Code",
      "Employee Name",
      "Department",
      "Bank Name",
      "Account No",
      "IFSC",
      "Deduction Mode",
      "Month Days",
      "Monthly Working Days",
      "Present Days",
      "Free Leave Days",
      "Unpaid Leave Days",
      "Absent Days",
      "Sandwich Extra Days",
      "Total LOP Days",
      "Monthly Base Salary",
      "Bonus",
      "Gross Salary",
      "LOP Salary Cut",
      "PF Deduction",
      "PT Deduction",
      "TDS Deduction",
      "Other Deduction",
      "Net Payable Salary",
      "Status",
      "Payment Date",
    ];

    const csvRows = rows.map((r) =>
      [
        month,
        r.employee.empCode,
        r.employee.name,
        r.employee.department,
        r.employee.bankName || "",
        r.employee.bankAccountNo || "",
        r.employee.ifscCode || "",
        r.payroll.deductModeApplied,
        r.payroll.totalCalendarDays,
        r.payroll.scheduledWorkDays,
        r.payroll.presentDays,
        r.payroll.freeLeaveDays,
        r.payroll.unpaidLeaveDays,
        r.payroll.absentDays,
        r.payroll.sandwichExtraDays,
        r.payroll.totalLopDays,
        r.employee.monthlySalary,
        r.payroll.bonusAmount,
        r.payroll.grossSalary,
        r.payroll.lopDeduction.toFixed(2),
        r.payroll.pfDeduction,
        r.payroll.ptDeduction,
        r.payroll.tdsDeduction || 0,
        r.payroll.otherDeduction,
        r.payroll.netPayable.toFixed(2),
        r.payroll.status,
        r.payroll.status === "PAID" ? r.payroll.paidDate || "" : "",
      ]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(",")
    );

    const csv = [headers.join(","), ...csvRows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `payroll-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Payroll
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isReadOnly
              ? "View your monthly salary breakdown, loans & advances, reimbursements, and statutory payroll rules"
              : "Monthly payroll run, Payslip Pipeline, Loans & Salary Advances, Encashments & Reimbursements, 2-way Contracts & Statutory Rules"}
          </p>
        </div>

        {activeTab === "dashboard" && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="h-8 px-3 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-bold text-slate-900"
            />
            {!isReadOnly && (
              <>
                <button
                  type="button"
                  onClick={exportPayrollCSV}
                  className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Export Bank CSV</span>
                </button>
                <button
                  type="button"
                  disabled={
                    saving ||
                    rows.length === 0 ||
                    (allEmployeesPaid && !unlockAllPaidEdit)
                  }
                  onClick={() => bulkProcessPayroll("FINALIZED")}
                  className={
                    allEmployeesPaid && !unlockAllPaidEdit
                      ? "h-8 px-3.5 rounded-xl bg-slate-200 border border-slate-300 text-slate-500 grayscale text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-not-allowed select-none"
                      : "h-8 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  }
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  <span>Finalize {month}</span>
                </button>
                <button
                  type="button"
                  disabled={saving || !hasAnyPayrollItems || isDashboardFullyPaid}
                  onClick={
                    isDashboardFullyPaid ? undefined : openMarkPaidBulkModal
                  }
                  className={
                    isDashboardFullyPaid
                      ? "h-8 px-3.5 rounded-xl bg-slate-200 border border-slate-300 text-slate-500 grayscale text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-not-allowed select-none"
                      : "h-8 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  }
                >
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isDashboardFullyPaid ? "text-slate-500" : ""
                    }`}
                  />
                  <span>
                    {isDashboardFullyPaid ? "Marked Paid" : "Mark Paid"}
                  </span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Sub-Tabs */}
      <SectionSubTabs sectionId="payroll" activeTab={activeTab} />

      {banner && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{banner}</span>
        </div>
      )}

      {/* 1. DASHBOARD & PAYROLL PROCESSING */}
      {activeTab === "dashboard" && (
        <div className="space-y-6">
          {(allEmployeesPaid || (hasActiveRent && allRentPaid)) && (
            <div className="rounded-2xl border border-slate-300 bg-slate-100 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-800">
                <CheckCircle2 className="w-4 h-4 text-slate-600 shrink-0" />
                <span>
                  {isDashboardFullyPaid
                    ? `All Employee & Rent Payroll Marked PAID for ${month}.`
                    : allEmployeesPaid
                    ? `All ${rows.length} Employees Marked PAID for ${month} (${rentPayroll?.pendingCount || 0} Rent item pending).`
                    : `All Rent Payroll Marked PAID for ${month}.`}
                </span>
              </div>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => setUnlockAllPaidEdit((v) => !v)}
                  className="h-8 inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
                >
                  <Edit3 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {unlockAllPaidEdit
                      ? "Done Editing Paid Payroll"
                      : "Edit Paid Payroll"}
                  </span>
                </button>
              )}
            </div>
          )}

          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Total Gross + Bonus</span>
                <IndianRupee className="w-4 h-4 text-slate-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">
                ₹
                {totals.gross.toLocaleString("en-IN", {
                  maximumFractionDigits: 0,
                })}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Employee Monthly Gross + Bonus
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-rose-600">
                <span>Leave / Sandwich LOP Cut</span>
                <TrendingDown className="w-4 h-4 text-rose-600" />
              </div>
              <div className="text-2xl font-bold text-rose-700 mt-2">
                -₹
                {totals.lopCut.toLocaleString("en-IN", {
                  maximumFractionDigits: 0,
                })}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Loss of Pay & Sandwich Leave Cut
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-amber-700">
                <span>PF</span>
                <ShieldCheck className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-amber-700 mt-2">
                -₹
                {totals.pfCut.toLocaleString("en-IN", {
                  maximumFractionDigits: 2,
                })}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Provident Fund
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-amber-700">
                <span>PT</span>
                <Landmark className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-amber-700 mt-2">
                -₹
                {totals.ptCut.toLocaleString("en-IN", {
                  maximumFractionDigits: 2,
                })}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Professional Tax
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-amber-200/80 sm:col-span-2 lg:col-span-2">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-amber-800">
                <span>TDS (Employee + Rent TDS)</span>
                <Receipt className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-amber-700 mt-2">
                -₹
                {totals.combinedTds.toLocaleString("en-IN", {
                  maximumFractionDigits: 2,
                })}
              </div>
              <div className="grid grid-cols-2 gap-2.5 mt-2.5 pt-2.5 border-t border-amber-100 text-xs">
                <div>
                  <span className="text-slate-500">Employee TDS: </span>
                  <span className="font-semibold text-slate-800">
                    -₹
                    {totals.employeeTds.toLocaleString("en-IN", {
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Rent TDS: </span>
                  <span className="font-semibold text-amber-800">
                    -₹
                    {totals.rentTds.toLocaleString("en-IN", {
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-rose-700">
                <span>Advance</span>
                <CreditCard className="w-4 h-4 text-rose-600" />
              </div>
              <div className="text-2xl font-bold text-rose-700 mt-2">
                -₹
                {totals.advanceCut.toLocaleString("en-IN", {
                  maximumFractionDigits: 2,
                })}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Salary Advance / Loan EMI
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-indigo-600 text-white shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-indigo-100">
                <span>Net Salary Disbursement</span>
                <Wallet className="w-4 h-4 text-white" />
              </div>
              <div className="text-2xl font-bold mt-2">
                ₹
                {totals.net.toLocaleString("en-IN", {
                  maximumFractionDigits: 0,
                })}
              </div>
              <div className="text-[11px] text-indigo-100 mt-1">
                Employee Net Salary Payable
              </div>
            </div>
          </div>

          {rentPayroll && (
            <div className="bg-white rounded-2xl border border-indigo-200/80 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="h-10 w-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
                    <Building2 className="w-5 h-5 text-indigo-600" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Rent & Rent TDS (Rent Only — {month})
                      </h3>
                      <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                        Separate from Employee Salaries
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {rentPayroll.activeCount} active rented unit(s) ·{" "}
                      {rentPayroll.paidCount} Paid · {rentPayroll.pendingCount}{" "}
                      Pending
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-5 text-xs">
                  <div>
                    <div className="text-slate-500">Gross Rent</div>
                    <div className="font-bold text-slate-900">
                      ₹
                      {rentPayroll.totalGrossRent.toLocaleString("en-IN", {
                        maximumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Rent TDS</div>
                    <div className="font-bold text-amber-700">
                      ₹
                      {rentPayroll.totalTdsAmount.toLocaleString("en-IN", {
                        maximumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Net Rent Payable</div>
                    <div className="font-bold text-emerald-700">
                      ₹
                      {rentPayroll.totalNetRentPayable.toLocaleString("en-IN", {
                        maximumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      href="/payroll?tab=rent"
                      data-ro-keep="true"
                      className="h-8 inline-flex items-center rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap shrink-0"
                    >
                      Open Rent Payroll
                    </Link>
                    <Link
                      href="/invoices?tab=rent"
                      data-ro-keep="true"
                      className="h-8 inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                    >
                      Manage in Invoices
                    </Link>
                  </div>
                </div>
              </div>

              {rentPayroll.rows.length > 0 && (
                <ScrollableTableWrapper className="border-t border-slate-100 pt-3">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="text-[11px] font-semibold uppercase text-slate-500 border-b border-slate-100">
                        <th className="py-2 px-2.5 min-w-[180px] sticky left-0 z-20 bg-slate-50 border-r border-slate-200/60">
                          Property / Item
                        </th>
                        <th className="py-2 px-2.5 text-right">Gross Rent</th>
                        <th className="py-2 px-2.5 text-right">Rent TDS</th>
                        <th className="py-2 px-2.5 text-right">Net Payable</th>
                        <th className="py-2 px-2.5">Status & Paid Date</th>
                        {!isReadOnly && (
                          <th className="py-2 px-2.5 text-right">Actions</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rentPayroll.rows.map((rr) => {
                        const isRentPaid = rr.status === "PAID";
                        const isRentEditing =
                          !isReadOnly &&
                          (unlockAllPaidEdit ||
                            editingDashRentIds.includes(rr.propertyId));
                        const isRentLockedPaid = isRentPaid && !isRentEditing;
                        const rEd = dashRentEdits[rr.propertyId] || {
                          grossRent: String(rr.grossRent || 0),
                          tdsMode:
                            rr.tdsMode === "AMOUNT" ? "AMOUNT" : "PERCENTAGE",
                          tdsValue: String(rr.tdsValue || 0),
                          paidDate: rr.paidDate || getLocalDateISO(),
                          status: isRentPaid ? "PAID" : "PENDING",
                        };
                        const liveRentTds = computeRentTdsAmount(
                          Number(rEd.grossRent || 0),
                          rEd.tdsMode,
                          Number(rEd.tdsValue || 0)
                        );
                        const liveRentNet = Math.max(
                          0,
                          round2(Number(rEd.grossRent || 0) - liveRentTds)
                        );

                        return (
                          <tr
                            key={rr.propertyId}
                            className={
                              isRentEditing
                                ? "bg-amber-50/40"
                                : "hover:bg-slate-50/60"
                            }
                          >
                            <td className="py-2.5 px-2.5 sticky left-0 z-10 bg-white border-r border-slate-100">
                              <div className="font-semibold text-slate-900">
                                {rr.propertyTitle}{" "}
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                  {rr.itemType}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {rr.ownerName || "—"}
                              </div>
                            </td>

                            <td className="py-2.5 px-2.5 text-right font-semibold text-slate-900">
                              {isRentEditing ? (
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={rEd.grossRent}
                                  onChange={(e) =>
                                    setDashRentEdits((prev) => ({
                                      ...prev,
                                      [rr.propertyId]: {
                                        ...rEd,
                                        grossRent: e.target.value,
                                      },
                                    }))
                                  }
                                  className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right text-xs font-semibold"
                                />
                              ) : (
                                `₹${rr.grossRent.toLocaleString("en-IN", {
                                  maximumFractionDigits: 2,
                                })}`
                              )}
                            </td>

                            <td className="py-2.5 px-2.5 text-right">
                              {isRentEditing ? (
                                <div className="flex flex-col items-end gap-1">
                                  <div className="flex items-center gap-1">
                                    <select
                                      value={rEd.tdsMode}
                                      onChange={(e) =>
                                        setDashRentEdits((prev) => ({
                                          ...prev,
                                          [rr.propertyId]: {
                                            ...rEd,
                                            tdsMode:
                                              e.target.value === "AMOUNT"
                                                ? "AMOUNT"
                                                : "PERCENTAGE",
                                          },
                                        }))
                                      }
                                      className="rounded border border-slate-300 px-1 py-0.5 text-[11px]"
                                    >
                                      <option value="PERCENTAGE">%</option>
                                      <option value="AMOUNT">₹</option>
                                    </select>
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.01"
                                      value={rEd.tdsValue}
                                      onChange={(e) =>
                                        setDashRentEdits((prev) => ({
                                          ...prev,
                                          [rr.propertyId]: {
                                            ...rEd,
                                            tdsValue: e.target.value,
                                          },
                                        }))
                                      }
                                      className="w-16 rounded border border-slate-300 px-1.5 py-0.5 text-right text-[11px]"
                                    />
                                  </div>
                                  <span className="text-[10px] text-amber-700 font-medium">
                                    ₹
                                    {liveRentTds.toLocaleString("en-IN", {
                                      maximumFractionDigits: 2,
                                    })}
                                  </span>
                                </div>
                              ) : (
                                <span className="font-semibold text-amber-700">
                                  ₹
                                  {rr.tdsAmount.toLocaleString("en-IN", {
                                    maximumFractionDigits: 2,
                                  })}{" "}
                                  <span className="text-[10px] text-slate-500">
                                    (
                                    {rr.tdsMode === "PERCENTAGE"
                                      ? `${rr.tdsValue}%`
                                      : "Fixed"}
                                    )
                                  </span>
                                </span>
                              )}
                            </td>

                            <td className="py-2.5 px-2.5 text-right font-bold text-emerald-700">
                              ₹
                              {(isRentEditing
                                ? liveRentNet
                                : rr.netRentPayable
                              ).toLocaleString("en-IN", {
                                maximumFractionDigits: 2,
                              })}
                            </td>

                            <td className="py-2.5 px-2.5">
                              {isRentEditing ? (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <select
                                    value={rEd.status}
                                    onChange={(e) =>
                                      setDashRentEdits((prev) => ({
                                        ...prev,
                                        [rr.propertyId]: {
                                          ...rEd,
                                          status:
                                            e.target.value === "PENDING"
                                              ? "PENDING"
                                              : "PAID",
                                        },
                                      }))
                                    }
                                    className="rounded border border-slate-300 px-1.5 py-1 text-[11px] font-semibold"
                                  >
                                    <option value="PAID">PAID</option>
                                    <option value="PENDING">PENDING</option>
                                  </select>
                                  {rEd.status === "PAID" && (
                                    <input
                                      type="date"
                                      value={rEd.paidDate}
                                      onChange={(e) =>
                                        setDashRentEdits((prev) => ({
                                          ...prev,
                                          [rr.propertyId]: {
                                            ...rEd,
                                            paidDate: e.target.value,
                                          },
                                        }))
                                      }
                                      className="rounded border border-slate-300 px-1.5 py-0.5 text-[11px]"
                                    />
                                  )}
                                </div>
                              ) : (
                                <>
                                  <span
                                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                      isRentPaid
                                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                        : "bg-amber-50 text-amber-700 border border-amber-200"
                                    }`}
                                  >
                                    {isRentPaid ? "PAID" : "PENDING"}
                                  </span>
                                  {isRentPaid ? (
                                    <div className="text-[11px] text-slate-600 font-medium mt-0.5 whitespace-nowrap">
                                      Paid Date:{" "}
                                      {rr.paidDate
                                        ? formatDate(rr.paidDate)
                                        : "—"}
                                    </div>
                                  ) : (
                                    <div className="text-[10px] text-slate-400 mt-0.5">
                                      Not Paid Yet
                                    </div>
                                  )}
                                </>
                              )}
                            </td>

                            {!isReadOnly && (
                              <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                                {isRentEditing ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={saving}
                                      onClick={() =>
                                        void saveSingleDashRentRow(rr.propertyId)
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                                    >
                                      <Save className="w-3 h-3 shrink-0" />
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      disabled={saving}
                                      onClick={() => cancelEditDashRentRow(rr)}
                                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : isRentPaid ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled
                                      className="inline-flex items-center gap-1 rounded-lg bg-slate-200 border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-500 grayscale cursor-not-allowed select-none whitespace-nowrap"
                                    >
                                      <CheckCircle2 className="w-3 h-3 text-slate-500" />
                                      Marked Paid
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingDashRentIds((prev) =>
                                          prev.includes(rr.propertyId)
                                            ? prev
                                            : [...prev, rr.propertyId]
                                        )
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                                    >
                                      <Edit3 className="w-3 h-3 shrink-0" />
                                      Edit
                                    </button>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={saving}
                                      onClick={() =>
                                        void saveSingleDashRentRow(
                                          rr.propertyId,
                                          "PAID",
                                          rEd.paidDate || getLocalDateISO()
                                        )
                                      }
                                      className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 whitespace-nowrap cursor-pointer"
                                    >
                                      Mark Paid
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingDashRentIds((prev) =>
                                          prev.includes(rr.propertyId)
                                            ? prev
                                            : [...prev, rr.propertyId]
                                        )
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                                    >
                                      <Edit3 className="w-3 h-3 shrink-0" />
                                      Edit
                                    </button>
                                  </div>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ScrollableTableWrapper>
              )}
            </div>
          )}

          {/* Horilla Payroll Analytics Row: Payslip Pipeline + Dept Cost + Quick Alerts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900 text-sm">
                  Payslip Pipeline ({month})
                </h3>
                {totals.paidCnt > 0 ? (
                  <Link
                    href={`/salary-slips?month=${month}`}
                    className="text-xs font-semibold text-indigo-600 hover:underline"
                  >
                    Open Payslips ({totals.paidCnt} Paid) →
                  </Link>
                ) : (
                  <span className="text-xs font-semibold text-amber-700">
                    Mark Paid to Generate Slips
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2 text-center pt-1">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-lg font-bold text-slate-800">
                    {totals.draftCnt}
                  </div>
                  <div className="text-[11px] text-slate-500 font-semibold">
                    Draft
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200">
                  <div className="text-lg font-bold text-indigo-700">
                    {totals.finalizedCnt}
                  </div>
                  <div className="text-[11px] text-indigo-700 font-semibold">
                    Finalized
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                  <div className="text-lg font-bold text-emerald-700">
                    {totals.paidCnt}
                  </div>
                  <div className="text-[11px] text-emerald-700 font-semibold">
                    Paid
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-indigo-600" />
                  <span>Net Pay by Department</span>
                </h3>
                <span className="text-[11px] text-slate-400">{month}</span>
              </div>
              <div className="space-y-2">
                {totals.deptBreakdown.slice(0, 4).map(([dept, amt]) => {
                  const pct =
                    totals.net > 0 ? Math.round((amt / totals.net) * 100) : 0;
                  return (
                    <div key={dept} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-slate-700">
                          {dept}
                        </span>
                        <span className="font-bold text-slate-900">
                          ₹{Math.round(amt).toLocaleString("en-IN")} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-indigo-500 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-2.5 text-xs">
              <h3 className="font-bold text-slate-900 text-sm">
                Loans, Claims & Contract Alerts
              </h3>
              <Link
                href="/payroll?tab=loans-advances"
                className="p-2.5 rounded-xl border border-slate-200 hover:border-indigo-300 flex items-center justify-between transition"
              >
                <span className="font-medium text-slate-700">
                  Active Loans & Salary Advances
                </span>
                <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold">
                  {totals.activeLoans}
                </span>
              </Link>
              <Link
                href="/payroll?tab=reimbursements"
                className="p-2.5 rounded-xl border border-slate-200 hover:border-amber-300 flex items-center justify-between transition"
              >
                <span className="font-medium text-slate-700">
                  Pending Reimbursements & Encashments
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-bold">
                  {totals.pendingClaims}
                </span>
              </Link>
              <Link
                href="/payroll?tab=contracts"
                className="p-2.5 rounded-xl border border-slate-200 hover:border-rose-300 flex items-center justify-between transition"
              >
                <span className="font-medium text-slate-700 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  Contracts Ending (Next 60d)
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold">
                  {totals.endingSoonContracts.length}
                </span>
              </Link>
            </div>
          </div>

          {/* Auto-Calculated Monthly Working Days Banner */}
          {workingDaysBreakdown && (
            <div className="bg-indigo-50/60 rounded-2xl border border-indigo-200/80 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-indigo-800">
                  Auto-Calculated Monthly Working Days ({month})
                </div>
                <div className="text-xs sm:text-sm font-semibold text-slate-800 mt-0.5">
                  {workingDaysBreakdown.formulaDetailed} •{" "}
                  <span className="text-indigo-700">
                    {workingDaysBreakdown.weeklyWorkingHours}h/week →{" "}
                    {workingDaysBreakdown.monthlyWorkingHours}h in {month}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-800">
                  Month: {workingDaysBreakdown.totalCalendarDays}d
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white border border-amber-200 font-bold text-amber-800">
                  Offs: −{workingDaysBreakdown.totalWeeklyOffDays}d (
                  {workingDaysBreakdown.offDayCountsByDow
                    .map((o) => `${o.count} ${o.shortName}`)
                    .join(" + ") || "0"}
                  )
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white border border-pink-200 font-bold text-pink-800">
                  Holidays: −
                  {workingDaysBreakdown.effectivePublicHolidaysDeducted}d
                </span>
                <span className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-extrabold">
                  = {workingDaysBreakdown.workingDaysInMonth} Working Days
                </span>
              </div>
            </div>
          )}

          {/* Deduction Mode Toggle */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-slate-900">
                Leave Deduction Simulation / Override Mode
              </div>
              <div className="text-xs text-slate-500">
                {isReadOnly ? (
                  <>
                    Compare <b>Just Taken Leave Deduct</b> vs{" "}
                    <b>Sandwich Leave Deduct</b> rules on your monthly salary
                  </>
                ) : (
                  <>
                    Compare <b>Just Taken Leave Deduct</b> vs{" "}
                    <b>Sandwich Leave Deduct</b> live before finalizing salaries
                  </>
                )}
              </div>
            </div>

            <div className="inline-flex flex-wrap p-1 rounded-xl bg-slate-100 gap-1">
              {(
                [
                  {
                    id: "POLICY",
                    label: `Company Policy (${
                      policyDefaultMode === "SANDWICH"
                        ? "Sandwich"
                        : "Just Taken"
                    })`,
                  },
                  { id: "JUST_TAKEN", label: "Just Taken Leave Deduct" },
                  { id: "SANDWICH", label: "Sandwich Leave Deduct" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDeductMode(opt.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center whitespace-nowrap transition cursor-pointer ${
                    deductMode === opt.id
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Payroll Table */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
            {loading ? (
              <div className="p-12 text-center text-sm text-slate-500">
                Calculating monthly payroll...
              </div>
            ) : (
              <ScrollableTableWrapper>
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-3.5 px-4 min-w-[180px] sticky left-0 z-20 bg-slate-50 border-r border-slate-200/60">
                        Employee
                      </th>
                      <th className="py-3.5 px-3">Attendance & Free Leave</th>
                      <th className="py-3.5 px-3">LOP & Sandwich</th>
                      <th className="py-3.5 px-3">Base + Bonus</th>
                      <th className="py-3.5 px-3">LOP Cut</th>
                      <th className="py-3.5 px-3">PF / PT / TDS / Adv</th>
                      <th className="py-3.5 px-3 text-right">Net Payable</th>
                      <th className="py-3.5 px-3">Status</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => {
                      const p = r.payroll;
                      const isEmpPaid = p.status === "PAID";
                      const isEmpEditing =
                        !isReadOnly &&
                        (unlockAllPaidEdit ||
                          editingEmpIds.includes(r.employee.id));
                      const isEmpLockedPaid = isEmpPaid && !isEmpEditing;
                      const ed = edits[r.employee.id] || {
                        bonus: "0",
                        otherDed: "0",
                        paidDate: p.paidDate || getLocalDateISO(),
                        status: p.status || "DRAFT",
                      };
                      return (
                        <tr
                          key={r.employee.id}
                          className={
                            isEmpEditing && isEmpPaid
                              ? "bg-amber-50/40"
                              : "hover:bg-slate-50/50"
                          }
                        >
                          <td className="py-3.5 px-4 min-w-[180px] sticky left-0 z-10 bg-white border-r border-slate-100">
                            <div className="font-semibold text-slate-900 whitespace-nowrap">
                              {r.employee.name}
                            </div>
                            <div className="text-xs text-slate-500 whitespace-nowrap">
                              {r.employee.empCode} • {r.employee.department}
                            </div>
                          </td>

                          <td className="py-3.5 px-3 text-xs">
                            <div>
                              Present: <b>{p.presentDays}d</b>{" "}
                              <span className="text-slate-400">
                                / {p.scheduledWorkDays}d work
                              </span>
                            </div>
                            <div className="text-teal-700">
                              Free: <b>{p.freeLeaveDays}d</b> • Paid:{" "}
                              {p.paidLeaveDays}d
                            </div>
                          </td>

                          <td className="py-3.5 px-3 text-xs">
                            <div className="font-bold text-rose-700">
                              {p.totalLopDays} LOP days
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Unpaid: {p.unpaidLeaveDays} • Abs: {p.absentDays}
                              {p.sandwichExtraDays > 0 && (
                                <span className="text-rose-600 font-semibold">
                                  {" "}
                                  • +{p.sandwichExtraDays} Sandwich
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3.5 px-3">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mb-1">
                              <span>
                                Base: ₹
                                {r.employee.monthlySalary.toLocaleString("en-IN")}
                              </span>
                              {r.monthRevision &&
                                r.monthRevision.deltaAmount !== 0 && (
                                  <span
                                    title={`${
                                      r.monthRevision.deltaAmount > 0
                                        ? "Salary Increment"
                                        : "Salary Decrement"
                                    } effective ${formatDate(
                                      r.monthRevision.effectiveDate
                                    )} (₹${r.monthRevision.previousMonthlySalary.toLocaleString(
                                      "en-IN"
                                    )} → ₹${r.monthRevision.newMonthlySalary.toLocaleString(
                                      "en-IN"
                                    )})${
                                      r.monthRevision.reason
                                        ? ` — ${r.monthRevision.reason}`
                                        : ""
                                    }`}
                                    className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                                      r.monthRevision.deltaAmount > 0
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                        : "bg-rose-50 text-rose-700 border-rose-200"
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
                            </div>
                            {isReadOnly || isEmpLockedPaid ? (
                              <div className="text-[11px] text-emerald-700 font-medium">
                                +Bonus: ₹{p.bonusAmount.toLocaleString("en-IN")}
                              </div>
                            ) : (
                              <div className="flex items-center gap-1">
                                <span className="text-[11px] text-emerald-700 font-medium">
                                  +Bonus:
                                </span>
                                <input
                                  type="number"
                                  min="0"
                                  value={ed.bonus}
                                  onChange={(e) =>
                                    setEdits({
                                      ...edits,
                                      [r.employee.id]: {
                                        ...ed,
                                        bonus: e.target.value,
                                      },
                                    })
                                  }
                                  className="w-20 px-2 py-1 rounded-lg border border-slate-200 text-xs font-semibold"
                                />
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-3 font-semibold text-rose-700 text-xs whitespace-nowrap">
                            -₹
                            {p.lopDeduction.toLocaleString("en-IN", {
                              maximumFractionDigits: 2,
                            })}
                          </td>

                          <td className="py-3.5 px-3">
                            <div className="text-[11px] text-slate-600 mb-1 flex flex-wrap gap-x-2 gap-y-0.5">
                              <span>
                                PF:{" "}
                                <b>
                                  ₹{p.pfDeduction.toLocaleString("en-IN")}
                                </b>
                              </span>
                              <span>
                                • PT:{" "}
                                <b>
                                  ₹{p.ptDeduction.toLocaleString("en-IN")}
                                </b>
                              </span>
                              <span>
                                • TDS:{" "}
                                <b>
                                  ₹
                                  {(p.tdsDeduction || 0).toLocaleString(
                                    "en-IN"
                                  )}
                                </b>
                              </span>
                            </div>
                            {isReadOnly || isEmpLockedPaid ? (
                              <div className="text-[11px] text-rose-700 font-medium">
                                +Adv: ₹{p.otherDeduction.toLocaleString("en-IN")}
                              </div>
                            ) : (
                              <div className="flex items-center gap-1">
                                <span className="text-[11px] text-rose-700 font-medium">
                                  +Adv:
                                </span>
                                <input
                                  type="number"
                                  min="0"
                                  value={ed.otherDed}
                                  onChange={(e) =>
                                    setEdits({
                                      ...edits,
                                      [r.employee.id]: {
                                        ...ed,
                                        otherDed: e.target.value,
                                      },
                                    })
                                  }
                                  className="w-20 px-2 py-1 rounded-lg border border-slate-200 text-xs font-semibold"
                                />
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-3 text-right font-bold text-slate-900 whitespace-nowrap">
                            ₹
                            {p.netPayable.toLocaleString("en-IN", {
                              maximumFractionDigits: 2,
                            })}
                          </td>

                          <td className="py-3.5 px-3">
                            {isEmpEditing && isEmpPaid ? (
                              <div className="space-y-1">
                                <select
                                  value={ed.status}
                                  onChange={(e) =>
                                    setEdits({
                                      ...edits,
                                      [r.employee.id]: {
                                        ...ed,
                                        status: e.target.value,
                                      },
                                    })
                                  }
                                  className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold"
                                >
                                  <option value="PAID">PAID</option>
                                  <option value="FINALIZED">FINALIZED</option>
                                  <option value="DRAFT">DRAFT</option>
                                </select>
                                {ed.status === "PAID" && (
                                  <input
                                    type="date"
                                    value={ed.paidDate}
                                    onChange={(e) =>
                                      setEdits({
                                        ...edits,
                                        [r.employee.id]: {
                                          ...ed,
                                          paidDate: e.target.value,
                                        },
                                      })
                                    }
                                    className="block px-2 py-0.5 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold"
                                  />
                                )}
                              </div>
                            ) : (
                              <>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                    p.status === "PAID"
                                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                      : p.status === "FINALIZED"
                                      ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                      : "bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  {p.status}
                                </span>
                                {p.status === "PAID" ? (
                                  <div className="text-[11px] text-slate-600 font-medium mt-1 whitespace-nowrap">
                                    Paid Date:{" "}
                                    {p.paidDate ? formatDate(p.paidDate) : "—"}
                                  </div>
                                ) : (
                                  <div className="text-[10px] text-slate-400 mt-1 whitespace-nowrap">
                                    Not Paid Yet
                                  </div>
                                )}
                              </>
                            )}
                          </td>

                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {!isReadOnly && (
                                <>
                                  {isEmpLockedPaid ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled
                                        className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg bg-slate-200 border border-slate-300 text-slate-500 grayscale text-xs font-semibold cursor-not-allowed select-none whitespace-nowrap"
                                      >
                                        <CheckCircle2 className="w-3 h-3 text-slate-500" />
                                        Marked Paid
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditingEmpIds((prev) =>
                                            prev.includes(r.employee.id)
                                              ? prev
                                              : [...prev, r.employee.id]
                                          )
                                        }
                                        className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer whitespace-nowrap"
                                      >
                                        <Edit3 className="w-3 h-3" />
                                        Edit
                                      </button>
                                    </>
                                  ) : isEmpEditing && isEmpPaid ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => saveSingleRow(r.employee.id)}
                                        className="h-7 inline-flex items-center px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => cancelEditEmpRow(r)}
                                        className="h-7 inline-flex items-center px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => saveSingleRow(r.employee.id)}
                                        className="h-7 inline-flex items-center px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openMarkPaidSingleModal(r)}
                                        className="h-7 inline-flex items-center px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                                      >
                                        Mark Paid
                                      </button>
                                    </>
                                  )}
                                </>
                              )}
                              {p.status === "PAID" ? (
                                <Link
                                  href={`/salary-slips?month=${month}&empId=${r.employee.id}`}
                                  className="h-7 px-2.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  Slip
                                </Link>
                              ) : (
                                <span
                                  title="Salary slip can only be generated after payroll is marked as PAID"
                                  className="h-7 px-2.5 rounded-lg bg-slate-100 text-slate-400 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-not-allowed select-none"
                                >
                                  <Lock className="w-3 h-3" />
                                  Slip
                                </span>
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
        </div>
      )}

      {/* 2. LOANS & SALARY ADVANCES (Bank-Style EMI Ledger + Auto Vault Sanction/Closure Letters) */}
      {activeTab === "loans-advances" && (
        <LoansAdvancesPanel onChanged={() => loadPayroll(month, deductMode)} />
      )}

      {/* 3. ENCASHMENTS & REIMBURSEMENTS (Horilla 3 sub-tabs: Reimbursements | Leave Encashments | Bonus Encashments) */}
      {activeTab === "reimbursements" && (
        <HrRecordsManager
          moduleName="PAYROLL"
          category="REIMBURSEMENT"
          subTabs={[
            {
              category: "REIMBURSEMENT",
              label: "Reimbursements",
              heading: "Expense Reimbursements",
              description:
                "Approve travel bills, client meal receipts, medical & internet claims",
              employeeDescription:
                "Submit expense claims and track their approval status",
              addButtonLabel: "Add Reimbursement Claim",
              titleLabel: "Expense Claim Title",
              subtitleLabel: "Invoice / Bill Number & Notes",
              amountLabel: "Claim Amount (₹)",
              amountPrefix: "₹",
              dateLabel: "Bill Date",
              statusOptions: ["PENDING", "APPROVED", "COMPLETED", "REJECTED"],
              defaultStatus: "PENDING",
              enableApproveReject: true,
            },
            {
              category: "LEAVE_ENCASHMENT",
              label: "Leave Encashments",
              heading: "Unused Leave Encashment Requests",
              description:
                "Convert unused Earned / Paid Leave balance into salary payout",
              employeeDescription:
                "Request an encashment of unused leave and track its approval",
              addButtonLabel: "New Leave Encashment",
              titleLabel: "Leave Encashment Title (e.g. 5 Days EL)",
              subtitleLabel: "Leave Type & Encashed Days",
              amountLabel: "Encashment Payout (₹)",
              amountPrefix: "₹",
              dateLabel: "Request Date",
              statusOptions: ["PENDING", "APPROVED", "COMPLETED", "REJECTED"],
              defaultStatus: "PENDING",
              enableApproveReject: true,
            },
            {
              category: "BONUS_ENCASHMENT",
              label: "Bonus Encashments",
              heading: "Performance & Festival Bonus Encashments",
              description:
                "Approve festival bonuses, attendance rewards & spot incentives",
              employeeDescription:
                "Request a bonus encashment and track its approval",
              addButtonLabel: "Add Bonus Payout",
              titleLabel: "Bonus / Reward Title",
              subtitleLabel: "Quarter / Eligibility Criteria",
              amountLabel: "Bonus Amount (₹)",
              amountPrefix: "₹",
              dateLabel: "Effective Date",
              statusOptions: ["PENDING", "APPROVED", "COMPLETED", "REJECTED"],
              defaultStatus: "APPROVED",
              enableApproveReject: true,
            },
          ]}
          heading="Encashments & Reimbursements"
          description="Approve expense claims, leave encashments & bonus payouts"
          employeeDescription="Submit expense claims, request encashments and track their approval"
          addButtonLabel="Add Claim"
          onChanged={() => loadPayroll(month, deductMode)}
        />
      )}

      {/* 4. CONTRACTS */}
      {activeTab === "contracts" && (
        <div className="min-w-0 max-w-full overflow-x-auto">
          <EmployeeContractsPanel
            onContractSynced={() => loadPayroll(month, deductMode)}
          />
        </div>
      )}

      {/* 4B. RENT ONLY PAYROLL */}
      {activeTab === "rent" && (
        <RentPayrollPanel month={month} onMonthChange={setMonth} />
      )}

      {/* 4C. SALARY INCREMENTS & REVISIONS */}
      {activeTab === "revisions" && (
        <SalaryRevisionsPanel onChanged={() => loadPayroll(month, deductMode)} />
      )}

      {/* 5. CONFIGURATION (Horilla Payroll Settings: Rules | Allowances | Deductions) */}
      {activeTab === "configuration" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200/80 w-fit">
            {(
              [
                { id: "RULES", label: "LOP, Sandwich & Auto-Payslip Rules" },
                { id: "ALLOWANCES", label: "Allowances Master" },
                { id: "DEDUCTIONS", label: "Statutory Deductions Master" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setConfigSubTab(t.id)}
                className={`h-8 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center whitespace-nowrap transition cursor-pointer ${
                  configSubTab === t.id
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {configSubTab === "RULES" && (
            <form
              onSubmit={savePayrollConfig}
              className="bg-white rounded-2xl border border-slate-200/80 p-6 max-w-2xl space-y-5"
            >
              <div>
                <h2 className="font-bold text-slate-900 text-base">
                  Payroll Calculation & Payslip Auto-Generation Rules
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure per-day LOP salary divisor and default Sandwich vs
                  Just-Taken deduction mode
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  Per-Day Salary Divisor Formula (for Unpaid Leave & LOP Cut)
                </label>
                <select
                  disabled={isReadOnly}
                  value={salaryDivisorMode}
                  onChange={(e) => setSalaryDivisorMode(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-sm font-medium whitespace-nowrap disabled:opacity-60"
                >
                  <option value="WORKING_DAYS">
                    Auto Monthly Working Days
                    {workingDaysBreakdown
                      ? ` (${workingDaysBreakdown.workingDaysInMonth}d in ${month})`
                      : ""}
                  </option>
                  <option value="MONTH_DAYS">
                    Actual Calendar Days (28 / 30 / 31)
                  </option>
                  <option value="CALENDAR_30">
                    Standard 30 Days (Salary ÷ 30)
                  </option>
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  Auto Working Days = Month Days − Weekly Offs − Declared Public Holidays. Used to compute per-day LOP deductions.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Default Leave Deduction Rule
                  </label>
                  <select
                    disabled={isReadOnly}
                    value={policyDefaultMode}
                    onChange={(e) => setPolicyDefaultMode(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-sm font-semibold whitespace-nowrap disabled:opacity-60"
                  >
                    <option value="JUST_TAKEN">Just Taken Leave Deduct</option>
                    <option value="SANDWICH">Sandwich Leave Deduct</option>
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Just Taken excludes weekends/holidays; Sandwich includes sandwiched offs.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Sandwich Rule Scope
                  </label>
                  <select
                    disabled={isReadOnly}
                    value={sandwichScope}
                    onChange={(e) => setSandwichScope(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-sm whitespace-nowrap disabled:opacity-60"
                  >
                    <option value="ALL_LEAVES">All Leave Types</option>
                    <option value="UNPAID_ONLY">Unpaid / LOP Leaves Only</option>
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Controls which leave types trigger the Sandwich rule.
                  </p>
                </div>
              </div>

              {!isReadOnly && (
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-9 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Save className="w-4 h-4 shrink-0" />
                    <span>
                      {saving ? "Saving..." : "Save Payroll Settings"}
                    </span>
                  </button>
                </div>
              )}
            </form>
          )}

          {configSubTab === "ALLOWANCES" && (
            <HrRecordsManager
              moduleName="PAYROLL"
              category="PAYROLL_ALLOWANCE"
              heading="Allowances Master (HRA, Conveyance, Special)"
              description="Define recurring fixed or percentage-of-basic allowances applied to employee salary structures"
              addButtonLabel="Create Allowance"
              titleLabel="Allowance Name"
              subtitleLabel="Taxability & Calculation Formula"
              showEmployee={false}
              amountLabel="Default Value / %"
              showDate={false}
              statusOptions={["ACTIVE", "CLOSED"]}
              defaultStatus="ACTIVE"
            />
          )}

          {configSubTab === "DEDUCTIONS" && (
            <HrRecordsManager
              moduleName="PAYROLL"
              category="PAYROLL_DEDUCTION"
              heading="Statutory & Recurring Deductions Master (EPF, PT, ESI)"
              description="Define statutory and company-wide deductions applied during monthly payroll runs"
              addButtonLabel="Create Deduction"
              titleLabel="Deduction Name"
              subtitleLabel="Statutory Rule & Ceiling Notes"
              showEmployee={false}
              amountLabel="Default Amount (₹)"
              amountPrefix="₹"
              showDate={false}
              statusOptions={["ACTIVE", "CLOSED"]}
              defaultStatus="ACTIVE"
            />
          )}
        </div>
      )}

      {/* MARK PAYROLL AS PAID MODAL (Uniform Date vs Separate Date Per Employee) */}
      {markPaidModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={confirmMarkPaidSubmit}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <CalendarDays className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">
                    Mark Payroll as Paid ({month})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Choose a single payment date for everyone or enter separate payment dates per employee.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMarkPaidModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              {/* Payment Date Mode Toggle */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-1.5 rounded-2xl bg-slate-100">
                <button
                  type="button"
                  onClick={() => setPaymentDateMode("SAME")}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer text-left ${
                    paymentDateMode === "SAME"
                      ? "bg-white text-emerald-800 shadow-xs border border-emerald-200"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <div>Same Payment Date for All</div>
                  <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                    Apply one payout date to all selected employees
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentDateMode("SEPARATE")}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer text-left ${
                    paymentDateMode === "SEPARATE"
                      ? "bg-white text-emerald-800 shadow-xs border border-emerald-200"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <div>Separate Payment Date per Employee</div>
                  <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                    Specify individual payout dates for each employee
                  </div>
                </button>
              </div>

              {paymentDateMode === "SAME" ? (
                <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-200/80 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-emerald-950">
                      Uniform Salary Payment Date
                    </div>
                    <div className="text-[11px] text-emerald-800/80">
                      This date will be recorded on all selected employees&apos; payroll records &amp; salary slips.
                    </div>
                  </div>
                  <input
                    type="date"
                    required
                    value={uniformPaidDate}
                    onChange={(e) => setUniformPaidDate(e.target.value)}
                    className="px-3.5 py-2 rounded-xl border border-emerald-300 bg-white text-sm font-bold text-slate-900"
                  />
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-700">
                    Quick-fill date for all selected rows (optional):
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={quickFillDate}
                      onChange={(e) => setQuickFillDate(e.target.value)}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={applyQuickFillDateToSelected}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Apply to Selected
                    </button>
                  </div>
                </div>
              )}

              {/* Employee Checklist & Separate Dates Table */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Employees ({selectedMarkPaidIds.length} of {rows.length} selected)
                  </div>
                  <div className="flex items-center gap-3 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedMarkPaidIds(
                          rows
                            .filter((r) => r.payroll.status !== "PAID")
                            .map((r) => r.employee.id)
                        )
                      }
                      className="text-indigo-600 hover:underline cursor-pointer"
                    >
                      Select All Unpaid
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedMarkPaidIds([])}
                      className="text-slate-500 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-2xl overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                        <th className="py-2.5 px-3 w-10">Pay</th>
                        <th className="py-2.5 px-3 min-w-[180px]">Employee</th>
                        <th className="py-2.5 px-3 text-right">Net Payable</th>
                        <th className="py-2.5 px-3">Current Status</th>
                        {paymentDateMode === "SEPARATE" && (
                          <th className="py-2.5 px-3">Payment Date</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((r) => {
                        const isAlreadyPaid = r.payroll.status === "PAID";
                        const checked =
                          !isAlreadyPaid &&
                          selectedMarkPaidIds.includes(r.employee.id);
                        const empDate =
                          perEmpPaidDates[r.employee.id] || uniformPaidDate;
                        return (
                          <tr
                            key={r.employee.id}
                            className={
                              isAlreadyPaid
                                ? "bg-slate-50"
                                : checked
                                ? "bg-emerald-50/30"
                                : "opacity-70"
                            }
                          >
                            <td className="py-2.5 px-3">
                              <input
                                type="checkbox"
                                disabled={isAlreadyPaid}
                                checked={checked}
                                onChange={() => toggleMarkPaidEmp(r.employee.id)}
                                className="w-4 h-4 rounded accent-emerald-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                              />
                            </td>
                            <td
                              onClick={() => {
                                if (!isAlreadyPaid)
                                  toggleMarkPaidEmp(r.employee.id);
                              }}
                              className={`py-2.5 px-3 ${
                                isAlreadyPaid
                                  ? "cursor-default"
                                  : "cursor-pointer"
                              }`}
                            >
                              <div className="font-semibold text-slate-900">
                                {r.employee.name}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {r.employee.empCode} • {r.employee.department}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-slate-900 whitespace-nowrap">
                              ₹
                              {r.payroll.netPayable.toLocaleString("en-IN", {
                                maximumFractionDigits: 2,
                              })}
                            </td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  isAlreadyPaid
                                    ? "bg-slate-200 text-slate-500 border border-slate-300 grayscale"
                                    : r.payroll.status === "FINALIZED"
                                    ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                    : "bg-slate-100 text-slate-600"
                                }`}
                              >
                                {isAlreadyPaid ? "Marked Paid" : r.payroll.status}
                              </span>
                              {r.payroll.paidDate && (
                                <div className="text-[10px] text-slate-500 mt-0.5">
                                  Paid Date: {formatDate(r.payroll.paidDate)}
                                </div>
                              )}
                            </td>
                            {paymentDateMode === "SEPARATE" && (
                              <td className="py-2.5 px-3">
                                <input
                                  type="date"
                                  required={checked}
                                  disabled={!checked || isAlreadyPaid}
                                  value={empDate}
                                  onChange={(e) =>
                                    setPerEmpPaidDates((prev) => ({
                                      ...prev,
                                      [r.employee.id]: e.target.value,
                                    }))
                                  }
                                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white disabled:bg-slate-100 text-xs font-semibold text-slate-900"
                                />
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {rentPayroll && rentPayroll.rows.length > 0 && (
                <div className="space-y-2 pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Rent Payroll Items ({selectedMarkPaidRentIds.length} of{" "}
                      {rentPayroll.rows.length} selected)
                    </div>
                    <div className="flex items-center gap-3 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedMarkPaidRentIds(
                            rentPayroll.rows
                              .filter((rr) => rr.status !== "PAID")
                              .map((rr) => rr.propertyId)
                          )
                        }
                        className="text-indigo-600 hover:underline cursor-pointer"
                      >
                        Select Unpaid Rent
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedMarkPaidRentIds([])}
                        className="text-slate-500 hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-2xl overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                          <th className="py-2.5 px-3 w-10">Pay</th>
                          <th className="py-2.5 px-3 min-w-[180px]">Property / Item</th>
                          <th className="py-2.5 px-3 text-right">Net Payable</th>
                          <th className="py-2.5 px-3">Current Status</th>
                          {paymentDateMode === "SEPARATE" && (
                            <th className="py-2.5 px-3">Payment Date</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rentPayroll.rows.map((rr) => {
                          const isRentAlreadyPaid = rr.status === "PAID";
                          const checked =
                            !isRentAlreadyPaid &&
                            selectedMarkPaidRentIds.includes(rr.propertyId);
                          const rentDate =
                            perRentPaidDates[rr.propertyId] || uniformPaidDate;
                          return (
                            <tr
                              key={rr.propertyId}
                              className={
                                isRentAlreadyPaid
                                  ? "bg-slate-50"
                                  : checked
                                  ? "bg-emerald-50/30"
                                  : "opacity-70"
                              }
                            >
                              <td className="py-2.5 px-3">
                                <input
                                  type="checkbox"
                                  disabled={isRentAlreadyPaid}
                                  checked={checked}
                                  onChange={() =>
                                    toggleMarkPaidRent(rr.propertyId)
                                  }
                                  className="w-4 h-4 rounded accent-emerald-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                                />
                              </td>
                              <td
                                onClick={() => {
                                  if (!isRentAlreadyPaid)
                                    toggleMarkPaidRent(rr.propertyId);
                                }}
                                className={`py-2.5 px-3 ${
                                  isRentAlreadyPaid
                                    ? "cursor-default"
                                    : "cursor-pointer"
                                }`}
                              >
                                <div className="font-semibold text-slate-900">
                                  {rr.propertyTitle}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {rr.itemType} • {rr.ownerName || "—"}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold text-slate-900 whitespace-nowrap">
                                ₹
                                {rr.netRentPayable.toLocaleString("en-IN", {
                                  maximumFractionDigits: 2,
                                })}
                              </td>
                              <td className="py-2.5 px-3">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                    isRentAlreadyPaid
                                      ? "bg-slate-200 text-slate-500 border border-slate-300 grayscale"
                                      : "bg-amber-50 text-amber-700 border border-amber-200"
                                  }`}
                                >
                                  {isRentAlreadyPaid
                                    ? "Marked Paid"
                                    : rr.status}
                                </span>
                                {rr.paidDate && (
                                  <div className="text-[10px] text-slate-500 mt-0.5">
                                    Paid Date: {formatDate(rr.paidDate)}
                                  </div>
                                )}
                              </td>
                              {paymentDateMode === "SEPARATE" && (
                                <td className="py-2.5 px-3">
                                  <input
                                    type="date"
                                    required={checked}
                                    disabled={!checked || isRentAlreadyPaid}
                                    value={rentDate}
                                    onChange={(e) =>
                                      setPerRentPaidDates((prev) => ({
                                        ...prev,
                                        [rr.propertyId]: e.target.value,
                                      }))
                                    }
                                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white disabled:bg-slate-100 text-xs font-semibold text-slate-900"
                                  />
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                Selected payout:{" "}
                <b className="text-slate-900">
                  ₹
                  {(
                    rows
                      .filter((r) => selectedMarkPaidIds.includes(r.employee.id))
                      .reduce((acc, r) => acc + r.payroll.netPayable, 0) +
                    (rentPayroll?.rows || [])
                      .filter((rr) =>
                        selectedMarkPaidRentIds.includes(rr.propertyId)
                      )
                      .reduce((acc, rr) => acc + rr.netRentPayable, 0)
                  ).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                </b>{" "}
                ({selectedMarkPaidIds.length} employee
                {selectedMarkPaidIds.length === 1 ? "" : "s"}
                {selectedMarkPaidRentIds.length > 0
                  ? ` + ${selectedMarkPaidRentIds.length} rent item${
                      selectedMarkPaidRentIds.length === 1 ? "" : "s"
                    }`
                  : ""}
                )
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMarkPaidModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    saving ||
                    selectedMarkPaidIds.length + selectedMarkPaidRentIds.length ===
                      0
                  }
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {saving ? "Saving..." : "Confirm & Mark Paid"}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function PayrollPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm text-slate-500">
            Loading payroll workspace...
          </div>
        }
      >
        <PayrollSectionContent />
      </Suspense>
    </AppShell>
  );
}
