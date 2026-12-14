"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import AppShell, { useWorkspaceSession } from "@/components/AppShell";
import SectionSubTabs, {
  useResolvedSubTab,
} from "@/components/SectionSubTabs";
import { WorkspacePanelSkeleton } from "@/components/WorkspaceRouteSkeleton";
import InfoTooltip from "@/components/InfoTooltip";
import ResponsiveModal from "@/components/ResponsiveModal";

const HolidaySettingsPanel = dynamic(
  () => import("@/components/HolidaySettingsPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const LeaveExportPanel = dynamic(
  () => import("@/components/LeaveExportPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const HrRecordsManager = dynamic(
  () => import("@/components/HrRecordsManager"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const CelebrationsCalendarPanel = dynamic(
  () => import("@/components/CelebrationsCalendarPanel"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
import {
  FestiveHolidayCard,
  HolidayIconBadge,
  HolidayIconPicker,
  notifyHolidayIconsUpdated,
} from "@/components/HolidayFestiveIcon";
import { downloadCsvFile } from "@/lib/csv-utils";
import {
  getEffectiveHolidayIcons,
  getHolidayTimingMeta,
  inferHolidayIconFromName,
  resolveHolidayOption,
  type HolidayQuickTemplate,
} from "@/lib/holiday-icons";
import type { HolidayRolloverPreviewItem } from "@/lib/holiday-calendar-resolver";
import { canWriteOnRoute } from "@/lib/rbac";
import {
  calculateMonthlyWorkingDaysBreakdown,
  currentMonthISO,
} from "@/lib/utils";
import {
  ArrowRight,
  CalendarCheck2,
  CalendarDays,
  CalendarHeart,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  Layers,
  LayoutGrid,
  PartyPopper,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";

interface HolidayItem {
  id: string;
  date: string;
  name: string;
  type: string;
  icon?: string | null;
  notes: string | null;
}

function parseCsvRow(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

interface EmployeeBalanceRow {
  id: string;
  empCode: string;
  name: string;
  department: string;
  monthlySalary: number;
  freeLeaveQuota: number;
  casualLeaveQuota: number;
  sickLeaveQuota: number;
  paidLeaveQuota: number;
  leaveUsage?: {
    freeUsed: number;
    freeRemaining: number;
    freeCarriedForward?: number;
    freeEarnedThisMonth?: number;
    freeTotalEarnedToDate?: number;
    freeEffectiveMode?: string;
    includeCasualAndSickInFreePool?: boolean;
    freeModeSummary?: string;
    earnedTillToday?: number;
    earnedThisMonthToday?: number;
    earnedCarryForwardToday?: number;
    earnedUsedTillToday?: number;
    earnedAvailableToday?: number;
    earnedRemainingFutureThisYear?: number;
    casualUsed?: number;
    casualRemaining: number;
    sickUsed?: number;
    sickRemaining: number;
    paidRemaining: number;
    unpaidUsed: number;
    totalSalaryDeducted: number;
  };
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function HolidaysPolicyContent() {
  const rawActiveTab = useResolvedSubTab("holidays", "dashboard");
  const activeTab =
    rawActiveTab === "leave-policy" ? "configuration" : rawActiveTab;
  const { currentRouteAccess, formatDate } = useWorkspaceSession();
  const isReadOnly = !canWriteOnRoute(currentRouteAccess);

  const [year, setYear] = useState<string>(() =>
    String(new Date().getFullYear())
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    currentMonthISO()
  );
  const [policy, setPolicy] = useState<{
    workingDaysArray: number[];
    weeklyWorkingHours?: number;
    leaveDeductMode: string;
    defaultYearlyFreeLeave: number;
    maxFreeLeavePerMonth: number;
  }>({
    workingDaysArray: [1, 2, 3, 4, 5, 6],
    weeklyWorkingHours: 48,
    leaveDeductMode: "JUST_TAKEN",
    defaultYearlyFreeLeave: 12,
    maxFreeLeavePerMonth: 2,
  });
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [employees, setEmployees] = useState<EmployeeBalanceRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Leave Balances filter & Quota edit modal
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [quotaModal, setQuotaModal] = useState<{
    id: string;
    name: string;
    freeLeaveQuota: number;
    casualLeaveQuota: number;
    sickLeaveQuota: number;
    paidLeaveQuota: number;
  } | null>(null);
  const [savingQuota, setSavingQuota] = useState(false);
  const [quotaError, setQuotaError] = useState("");

  // Configuration inner sub-view
  const [configSubView, setConfigSubView] = useState<"policy" | "leave-types">(
    "policy"
  );

  // Public Holiday studio form, filters, view mode & CSV import
  const [hDate, setHDate] = useState("");
  const [hName, setHName] = useState("");
  const [hType, setHType] = useState("PUBLIC");
  const [hIcon, setHIcon] = useState("diwali");
  const [hNotes, setHNotes] = useState("");
  const [manualIconChosen, setManualIconChosen] = useState(false);
  const [editingHolidayId, setEditingHolidayId] = useState<string | null>(null);
  const [showHolidayStudio, setShowHolidayStudio] = useState(false);
  const [savingHol, setSavingHol] = useState(false);
  const [holidayError, setHolidayError] = useState("");
  const [deleteTargetHoliday, setDeleteTargetHoliday] =
    useState<HolidayItem | null>(null);
  const [deletingHoliday, setDeletingHoliday] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const [csvImportResult, setCsvImportResult] = useState<{
    imported: number;
    failed: number;
    pendingApproval: number;
    message?: string;
  } | null>(null);
  const [approvalBanner, setApprovalBanner] = useState("");
  const [holSearch, setHolSearch] = useState("");
  const [holFilter, setHolFilter] = useState<
    "ALL" | "UPCOMING" | "PUBLIC" | "FESTIVAL" | "COMPANY" | "OPTIONAL"
  >("ALL");
  const [holViewMode, setHolViewMode] = useState<"cards" | "timeline">("cards");
  const holCsvRef = useRef<HTMLInputElement | null>(null);
  const studioFormRef = useRef<HTMLFormElement | null>(null);

  // Automatic 1st January Holiday Rollover state & preview
  const [autoSyncYearlyHolidays, setAutoSyncYearlyHolidays] = useState(true);
  const [rolloverMeta, setRolloverMeta] = useState<{
    rolloverRecord: {
      targetYear: number;
      sourceYear: number;
      triggerMode: string;
      syncedCount: number;
      executedAt: string;
    } | null;
    prevYearCount: number;
  } | null>(null);
  const [showRolloverPanel, setShowRolloverPanel] = useState(false);
  const [loadingRolloverPreview, setLoadingRolloverPreview] = useState(false);
  const [syncingRollover, setSyncingRollover] = useState(false);
  const [rolloverPreview, setRolloverPreview] = useState<{
    sourceYear: number;
    targetYear: number;
    autoSyncEnabled: boolean;
    readyCount: number;
    existingCount: number;
    mergedCount: number;
    preview: HolidayRolloverPreviewItem[];
  } | null>(null);

  const loadAll = useCallback(async (targetYear: string, silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    try {
      const [setRes, empRes, holRes] = await Promise.all([
        fetch(`/api/attendance/settings?year=${targetYear}`),
        fetch(`/api/attendance/employees?year=${targetYear}`),
        fetch(`/api/attendance/holidays?year=${targetYear}`),
      ]);
      if (setRes.ok) {
        const d = await setRes.json();
        if (d.policy) {
          setPolicy(d.policy);
          if (d.policy.autoSyncYearlyHolidays !== undefined) {
            setAutoSyncYearlyHolidays(Boolean(d.policy.autoSyncYearlyHolidays));
          }
        }
        setHolidays(d.holidays || []);
      }
      if (holRes.ok) {
        const hd = await holRes.json();
        if (Array.isArray(hd.customIcons)) {
          notifyHolidayIconsUpdated(hd.customIcons);
        }
        if (hd.holidays) setHolidays(hd.holidays);
        if (hd.rollover) {
          setAutoSyncYearlyHolidays(
            Boolean(hd.rollover.autoSyncYearlyHolidays ?? true)
          );
          setRolloverMeta({
            rolloverRecord: hd.rollover.rolloverRecord || null,
            prevYearCount: Number(hd.rollover.prevYearCount || 0),
          });
        }
      }
      if (empRes.ok) {
        const d = await empRes.json();
        setEmployees(d.employees || []);
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    setShowRolloverPanel(false);
    setRolloverPreview(null);
    void loadAll(year);
    const onRefresh = () => {
      void loadAll(year, true);
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [year, loadAll]);

  const monthBreakdown = useMemo(() => {
    const [my, mm] = selectedMonth.split("-").map(Number);
    return calculateMonthlyWorkingDaysBreakdown({
      year: my || Number(year),
      monthNum: mm || new Date().getMonth() + 1,
      workingDays: policy.workingDaysArray,
      holidays,
      weeklyWorkingHours: policy.weeklyWorkingHours,
    });
  }, [selectedMonth, year, policy, holidays]);

  const departments = useMemo(
    () =>
      Array.from(new Set(employees.map((e) => e.department).filter(Boolean))),
    [employees]
  );

  const filteredEmployees = useMemo(
    () =>
      employees.filter(
        (e) => deptFilter === "ALL" || e.department === deptFilter
      ),
    [employees, deptFilter]
  );

  async function saveEmployeeQuotas(e: React.FormEvent) {
    e.preventDefault();
    if (!quotaModal) return;
    setQuotaError("");
    setSavingQuota(true);
    try {
      const res = await fetch(`/api/attendance/employees/${quotaModal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          freeLeaveQuota: quotaModal.freeLeaveQuota,
          casualLeaveQuota: quotaModal.casualLeaveQuota,
          sickLeaveQuota: quotaModal.sickLeaveQuota,
          paidLeaveQuota: quotaModal.paidLeaveQuota,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setQuotaError(
          data.error || "Failed to save employee leave quotas. Please try again."
        );
        return;
      }
      setQuotaModal(null);
      if (res.status === 202 || data.pendingApproval) {
        setApprovalBanner(
          data.message ||
            "Leave quota update submitted for Admin/Manager approval. Showing last approved quotas until approved."
        );
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      }
      await loadAll(year);
    } catch {
      setQuotaError("Network error while saving employee leave quotas.");
    } finally {
      setSavingQuota(false);
    }
  }

  function exportBalancesCSV() {
    const headers = [
      "Emp Code",
      "Employee Name",
      "Department",
      "Free Leave Remaining",
      "Free Leave Quota",
      "Casual Remaining",
      "Sick Remaining",
      "Earned Till Today",
      "Earned Available Today",
      "Unpaid LOP Days",
      "LOP Salary Cut (INR)",
    ];
    const lines = filteredEmployees.map((emp) => {
      const u = emp.leaveUsage;
      return [
        emp.empCode,
        emp.name,
        emp.department,
        u?.freeRemaining ?? emp.freeLeaveQuota,
        emp.freeLeaveQuota,
        u?.casualRemaining ?? emp.casualLeaveQuota,
        u?.sickRemaining ?? emp.sickLeaveQuota,
        u?.earnedTillToday ?? u?.freeTotalEarnedToDate ?? 0,
        u?.earnedAvailableToday ?? u?.freeRemaining ?? 0,
        u?.unpaidUsed ?? 0,
        (u?.totalSalaryDeducted ?? 0).toFixed(2),
      ]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(",");
    });
    const csv = [headers.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `employee-leave-balances-${year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const declaredHolidayDates = useMemo(
    () => new Set(holidays.map((h) => h.date)),
    [holidays]
  );

  const holidayStats = useMemo(() => {
    const enriched = holidays.map((h) => ({
      holiday: h,
      option: resolveHolidayOption(h),
      timing: getHolidayTimingMeta(
        h.date,
        policy.workingDaysArray,
        declaredHolidayDates
      ),
    }));

    const upcoming = enriched.filter(
      (item) =>
        item.timing.status === "TODAY" || item.timing.status === "UPCOMING"
    );
    const festivalAndNationalCount = enriched.filter(
      (item) =>
        item.holiday.type === "FESTIVAL" || item.holiday.type === "PUBLIC"
    ).length;
    const longWeekendCount = enriched.filter(
      (item) => item.timing.isLongWeekend
    ).length;

    const spotlight =
      upcoming[0] ?? enriched[enriched.length - 1] ?? null;

    return {
      enriched,
      upcomingCount: upcoming.length,
      festivalAndNationalCount,
      longWeekendCount,
      spotlight,
      hasUpcomingSpotlight: upcoming.length > 0,
    };
  }, [holidays, policy.workingDaysArray, declaredHolidayDates]);

  const filteredHolidays = useMemo(() => {
    const q = holSearch.trim().toLowerCase();
    return holidayStats.enriched.filter(({ holiday, option, timing }) => {
      if (holFilter === "UPCOMING") {
        if (timing.status !== "TODAY" && timing.status !== "UPCOMING") {
          return false;
        }
      } else if (holFilter !== "ALL") {
        if (holiday.type.toUpperCase() !== holFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        holiday.name.toLowerCase().includes(q) ||
        (holiday.notes || "").toLowerCase().includes(q) ||
        option.label.toLowerCase().includes(q) ||
        holiday.date.toLowerCase().includes(q) ||
        timing.fullMonth.toLowerCase().includes(q) ||
        timing.weekday.toLowerCase().includes(q) ||
        holiday.type.toLowerCase().includes(q)
      );
    });
  }, [holidayStats.enriched, holFilter, holSearch]);

  const holidaysByMonth = useMemo(() => {
    const groups = new Map<
      number,
      {
        monthIndex: number;
        monthName: string;
        items: typeof filteredHolidays;
      }
    >();
    for (const item of filteredHolidays) {
      const existing = groups.get(item.timing.monthIndex);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(item.timing.monthIndex, {
          monthIndex: item.timing.monthIndex,
          monthName: item.timing.fullMonth,
          items: [item],
        });
      }
    }
    return Array.from(groups.values()).sort(
      (a, b) => a.monthIndex - b.monthIndex
    );
  }, [filteredHolidays]);

  function resetHolidayForm() {
    setEditingHolidayId(null);
    setHDate("");
    setHName("");
    setHType("PUBLIC");
    setHIcon("diwali");
    setHNotes("");
    setManualIconChosen(false);
    setHolidayError("");
  }

  function startEditHoliday(h: HolidayItem) {
    const resolved = resolveHolidayOption(h);
    setEditingHolidayId(h.id);
    setHDate(h.date);
    setHName(h.name);
    setHType(h.type || "PUBLIC");
    setHIcon(resolved.id);
    setHNotes(h.notes || "");
    setManualIconChosen(true);
    setHolidayError("");
    setShowHolidayStudio(true);
    requestAnimationFrame(() => {
      studioFormRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    });
  }

  function applyQuickTemplate(tpl: HolidayQuickTemplate) {
    setHName(tpl.name);
    setHType(tpl.type);
    setHIcon(tpl.icon);
    setHNotes(tpl.notes);
    setManualIconChosen(true);
    setHolidayError("");
  }

  async function addHoliday(e: React.FormEvent) {
    e.preventDefault();
    setHolidayError("");
    setSavingHol(true);
    try {
      const targetYear = hDate.slice(0, 4);
      const res = await fetch("/api/attendance/holidays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingHolidayId || undefined,
          date: hDate,
          name: hName,
          type: hType,
          icon: hIcon,
          notes: hNotes.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setHolidayError(data.error || "Failed to save holiday.");
        return;
      }

      if (res.status === 202 || data.pendingApproval) {
        setApprovalBanner(
          data.message ||
            "Holiday update submitted for Admin/Manager approval. Showing last approved holiday list until approved."
        );
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      }
      resetHolidayForm();
      setShowHolidayStudio(false);
      if (targetYear && targetYear !== year) {
        setYear(targetYear);
      } else {
        await loadAll(year);
      }
    } catch {
      setHolidayError("Network error while saving holiday.");
    } finally {
      setSavingHol(false);
    }
  }

  async function deleteHoliday(id: string) {
    setDeletingHoliday(true);
    setHolidayError("");
    try {
      const res = await fetch(
        `/api/attendance/holidays?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.status === 202 || data.pendingApproval) {
        setApprovalBanner(
          data.message ||
            "Holiday removal submitted for Admin/Manager approval. Showing last approved holiday list until approved."
        );
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      }
      if (!res.ok) {
        setHolidayError(data.error || "Failed to delete holiday.");
        return;
      }
      if (editingHolidayId === id) {
        resetHolidayForm();
      }
      setDeleteTargetHoliday(null);
      await loadAll(year);
    } catch {
      setHolidayError("Network error while deleting holiday.");
    } finally {
      setDeletingHoliday(false);
    }
  }

  function exportHolidaysCSV() {
    const headers = ["Date", "Holiday Name", "Category", "Icon", "Notes"];
    const lines = holidays.map((h) =>
      [h.date, h.name, h.type, resolveHolidayOption(h).id, h.notes || ""]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(",")
    );
    const csv = [headers.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `public-holidays-${year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importHolidaysCSV(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingCsv(true);
    setCsvImportResult(null);
    setHolidayError("");
    try {
      const text = await file.text();
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      e.target.value = "";
      if (lines.length <= 1) {
        setCsvImportResult({
          imported: 0,
          failed: 0,
          pendingApproval: 0,
          message: "CSV file has no holiday rows to import.",
        });
        return;
      }
      let imported = 0;
      let failed = 0;
      let pendingApproval = 0;
      for (let i = 1; i < lines.length; i++) {
        const [dt, nm, tp, ic, nt] = parseCsvRow(lines[i]);
        if (!dt || !nm) {
          failed++;
          continue;
        }
        try {
          const resolvedType = (tp || "PUBLIC").toUpperCase();
          const res = await fetch("/api/attendance/holidays", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              date: dt,
              name: nm,
              type: resolvedType,
              icon: ic || inferHolidayIconFromName(nm, resolvedType),
              notes: nt || null,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            failed++;
          } else if (res.status === 202 || data.pendingApproval) {
            pendingApproval++;
          } else {
            imported++;
          }
        } catch {
          failed++;
        }
      }
      if (pendingApproval > 0) {
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      }
      setCsvImportResult({ imported, failed, pendingApproval });
      await loadAll(year);
    } catch {
      e.target.value = "";
      setCsvImportResult({
        imported: 0,
        failed: 1,
        pendingApproval: 0,
        message: "Failed to read or import CSV file.",
      });
    } finally {
      setImportingCsv(false);
    }
  }

  const numericYear = Number(year) || new Date().getFullYear();
  const previewTargetYear =
    holidays.length === 0 && (rolloverMeta?.prevYearCount || 0) > 0
      ? numericYear
      : numericYear + 1;

  async function loadRolloverPreview(targetYr: number = previewTargetYear) {
    setLoadingRolloverPreview(true);
    setHolidayError("");
    try {
      const res = await fetch(
        `/api/attendance/holidays/rollover?targetYear=${targetYr}`
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setHolidayError(data.error || "Failed to load rollover preview.");
        return;
      }
      setRolloverPreview(data);
      if (data.autoSyncEnabled !== undefined) {
        setAutoSyncYearlyHolidays(Boolean(data.autoSyncEnabled));
      }
      setShowRolloverPanel(true);
    } finally {
      setLoadingRolloverPreview(false);
    }
  }

  async function handleToggleAutoRollover(nextEnabled: boolean) {
    const prev = autoSyncYearlyHolidays;
    setAutoSyncYearlyHolidays(nextEnabled);
    try {
      const res = await fetch("/api/attendance/holidays/rollover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "TOGGLE_AUTO_SYNC",
          enabled: nextEnabled,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 202 || data.pendingApproval) {
        setAutoSyncYearlyHolidays(prev);
        setApprovalBanner(
          data.message ||
            "1st January auto-rollover setting submitted for Admin/Manager approval."
        );
        window.dispatchEvent(new Event("opspulse:session-refresh"));
        return;
      }
      if (!res.ok) {
        setAutoSyncYearlyHolidays(prev);
        setHolidayError(data.error || "Failed to update auto-rollover.");
        return;
      }
      setApprovalBanner(
        nextEnabled
          ? `Automatic 1st January rollover enabled: next year's holidays will auto-grab on Jan 1st.`
          : `Automatic 1st January rollover paused.`
      );
    } catch {
      setAutoSyncYearlyHolidays(prev);
    }
  }

  async function handleApplyRollover(targetYr: number, sourceYr?: number) {
    setSyncingRollover(true);
    setHolidayError("");
    try {
      const res = await fetch("/api/attendance/holidays/rollover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SYNC_YEAR",
          targetYear: targetYr,
          sourceYear: sourceYr,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 202 || data.pendingApproval) {
        setApprovalBanner(
          data.message ||
            `Holiday rollover for ${targetYr} submitted for Admin/Manager approval.`
        );
        window.dispatchEvent(new Event("opspulse:session-refresh"));
        return;
      }
      if (!res.ok) {
        setHolidayError(data.error || `Failed to sync ${targetYr} holidays.`);
        return;
      }
      const syncedCount = Number(data.syncedCount || 0);
      setApprovalBanner(
        syncedCount > 0
          ? `Grabbed ${syncedCount} ${targetYr} holiday${syncedCount === 1 ? "" : "s"} using next year's actual festival dates.`
          : `All resolved ${targetYr} holidays are already present in the calendar.`
      );
      setShowRolloverPanel(false);
      if (String(targetYr) !== year) {
        setYear(String(targetYr));
      } else {
        await loadAll(year);
      }
    } finally {
      setSyncingRollover(false);
    }
  }

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Holiday & Leave Policy
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Leave allocation requests, assigned employee leave quotas,
            restricted periods, public holidays & Sandwich / Free Leave policy
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold uppercase text-slate-500">
            Year:
          </label>
          <select
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold"
          >
            {["2025", "2026", "2027", "2028"].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      <SectionSubTabs sectionId="holidays" activeTab={activeTab} />

      {approvalBanner && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3">
          <span>{approvalBanner}</span>
          <button
            type="button"
            onClick={() => setApprovalBanner("")}
            className="text-xs text-amber-700 hover:text-amber-950 font-bold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. DASHBOARD */}
      {activeTab === "dashboard" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="text-xs font-semibold uppercase text-slate-500">
                Leave Deduction Mode
              </div>
              <div className="text-lg font-bold text-slate-900 mt-2 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-indigo-600" />
                <span>
                  {policy.leaveDeductMode === "SANDWICH"
                    ? "Sandwich Deduct"
                    : "Just Taken Deduct"}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {policy.leaveDeductMode === "SANDWICH"
                  ? "Includes bridged weekly offs & holidays"
                  : "Excludes weekly offs & public holidays"}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="text-xs font-semibold uppercase text-teal-700">
                Default Yearly Free Leave
              </div>
              <div className="text-2xl font-bold text-teal-700 mt-2 flex items-center gap-1.5">
                <ShieldCheck className="w-5 h-5" />
                <span>{policy.defaultYearlyFreeLeave} days/yr</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Monthly cap: {policy.maxFreeLeavePerMonth} days/mo
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="text-xs font-semibold uppercase text-slate-500">
                Weekly Working Schedule
              </div>
              <div className="text-lg font-bold text-slate-900 mt-2">
                {policy.workingDaysArray.map((d) => DAY_NAMES[d]).join(", ")}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {policy.workingDaysArray.length} working days / week •{" "}
                {monthBreakdown.weeklyWorkingHours}h/wk (
                {monthBreakdown.dailyWorkingHours}h/day)
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="text-xs font-semibold uppercase text-pink-700">
                Public Holidays ({year})
              </div>
              <div className="text-2xl font-bold text-pink-700 mt-2 flex items-center gap-1.5">
                <CalendarHeart className="w-5 h-5" />
                <span>{holidays.length} Holidays</span>
              </div>
              <Link
                href="/holidays?tab=public-holidays"
                className="text-[11px] font-semibold text-indigo-600 hover:underline inline-block mt-1"
              >
                Manage calendar →
              </Link>
            </div>
          </div>

          {/* Monthly Working Days Auto-Calculation Card */}
          <div className="bg-indigo-50/60 rounded-2xl border border-indigo-200/80 p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h2 className="font-bold text-slate-900 text-sm sm:text-base">
                  Auto-Calculated Monthly Working Days ({selectedMonth})
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {monthBreakdown.formulaDetailed} •{" "}
                  <b>{monthBreakdown.monthlyWorkingHours} Working Hours</b>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    setSelectedMonth(val);
                    const yr = val.slice(0, 4);
                    if (yr && yr !== year) setYear(yr);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-indigo-200 bg-white text-xs font-bold text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
              <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                <div className="text-[11px] text-slate-500 font-semibold">
                  Month Days
                </div>
                <div className="text-lg font-extrabold text-slate-900">
                  {monthBreakdown.totalCalendarDays}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                <div className="text-[11px] text-slate-500 font-semibold">
                  Weekly Offs
                </div>
                <div className="text-lg font-extrabold text-amber-700">
                  −{monthBreakdown.totalWeeklyOffDays}
                </div>
                <div className="text-[10px] text-slate-500">
                  {monthBreakdown.offDayCountsByDow
                    .map((o) => `${o.count} ${o.shortName}`)
                    .join(" + ") || "None"}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                <div className="text-[11px] text-slate-500 font-semibold">
                  Public Holidays
                </div>
                <div className="text-lg font-extrabold text-pink-700">
                  −{monthBreakdown.effectivePublicHolidaysDeducted}
                </div>
                <div className="text-[10px] text-slate-500">
                  {monthBreakdown.overlappingWeekendHolidays > 0
                    ? `(${monthBreakdown.overlappingWeekendHolidays} on weekly off)`
                    : "On working days"}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-indigo-600 text-white">
                <div className="text-[11px] text-indigo-100 font-semibold">
                  Working Days
                </div>
                <div className="text-lg font-extrabold">
                  {monthBreakdown.workingDaysInMonth}d
                </div>
                <div className="text-[10px] text-indigo-100">
                  {monthBreakdown.formulaNumbers}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-white border border-indigo-200 col-span-2 sm:col-span-1">
                <div className="text-[11px] text-indigo-700 font-semibold">
                  Working Hours
                </div>
                <div className="text-lg font-extrabold text-indigo-800">
                  {monthBreakdown.monthlyWorkingHours}h
                </div>
                <div className="text-[10px] text-slate-500">
                  {monthBreakdown.weeklyWorkingHours}h/wk
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarHeart className="w-4 h-4 text-rose-500" />
                <h2 className="font-bold text-slate-900 text-base">
                  Declared Holidays &amp; Festivals in {year} ({holidays.length})
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/holidays?tab=celebrations-calendar"
                  data-ro-keep="true"
                  className="text-xs font-semibold text-rose-700 hover:underline"
                >
                  Open Company Calendar →
                </Link>
                <Link
                  href="/holidays?tab=public-holidays"
                  data-ro-keep="true"
                  className="text-xs font-semibold text-amber-700 hover:underline"
                >
                  Open Festive Calendar →
                </Link>
                {!isReadOnly && (
                  <Link
                    href="/holidays?tab=configuration"
                    className="text-xs font-semibold text-indigo-600 hover:underline"
                  >
                    Configure Sandwich &amp; Free Leave Rules →
                  </Link>
                )}
              </div>
            </div>
            {loading ? (
              <div className="py-6 text-center text-xs text-slate-500">
                Loading holidays...
              </div>
            ) : holidays.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
                No public or festival holidays declared for {year} yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {holidays.map((h) => (
                  <FestiveHolidayCard
                    key={h.id}
                    holiday={h}
                    formattedDate={formatDate(h.date)}
                    workingDaysArray={policy.workingDaysArray}
                    declaredDateSet={declaredHolidayDates}
                    compact
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. LEAVE ALLOCATION REQUESTS */}
      {activeTab === "allocation-requests" && (
        <HrRecordsManager
          moduleName="HOLIDAY_POLICY"
          category="LEAVE_ALLOCATION"
          heading="Leave Allocation & Quota Top-Up Requests"
          description="Approve extra Yearly Free Leave top-up grants (approving automatically increments the employee's Free Leave quota)"
          addButtonLabel="New Allocation Request"
          titleLabel="Allocation Reason / Grant Title"
          subtitleLabel="Notes / Performance Period"
          amountLabel="Extra Free Leave Days"
          amountSuffix=" days"
          dateLabel="Effective Date"
          statusOptions={["PENDING", "APPROVED", "REJECTED"]}
          defaultStatus="PENDING"
          enableApproveReject
          onChanged={() => loadAll(year)}
        />
      )}

      {/* 3. LEAVE BALANCES (HORILLA ASSIGNED LEAVES + EDIT QUOTAS + CSV) */}
      {activeTab === "leave-balances" && (
        <div className="space-y-6">
          <LeaveExportPanel employees={employees} />

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900 text-base">
                  Assigned Employee Leave Balances & Quotas ({year})
                </h2>
                <p className="text-xs text-slate-500">
                  {isReadOnly
                    ? "Live balance across Yearly Free Leave, Casual, Sick, Paid & Unpaid LOP leaves"
                    : "Live balance across Yearly Free Leave, Casual, Sick, Paid & Unpaid LOP leaves — edit individual employee quotas inline"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="h-8 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value="ALL">All Departments</option>
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={exportBalancesCSV}
                    className="h-8 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Export Balances CSV</span>
                  </button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4 text-teal-700">
                      Free Leave Balance
                    </th>
                    <th className="py-3 px-4">Casual (CL)</th>
                    <th className="py-3 px-4">Sick (SL)</th>
                    <th className="py-3 px-4 text-violet-700">
                      Earned Till Today
                    </th>
                    <th className="py-3 px-4 text-rose-700">Unpaid LOP</th>
                    <th className="py-3 px-4 text-right text-rose-700">
                      LOP Salary Cut
                    </th>
                    {!isReadOnly && (
                      <th className="py-3 px-4 text-right">Quotas</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEmployees.map((emp) => {
                    const u = emp.leaveUsage;
                    const derivedFreeFromUsage = u
                      ? Math.round(
                          ((u.freeTotalEarnedToDate ?? 0) +
                            (u.earnedRemainingFutureThisYear ?? 0)) *
                            100
                        ) / 100
                      : 0;
                    const freeQuota =
                      emp.freeLeaveQuota ??
                      (derivedFreeFromUsage > 0
                        ? derivedFreeFromUsage
                        : policy.defaultYearlyFreeLeave ?? 0);
                    const casualQuota =
                      emp.casualLeaveQuota ??
                      (u ? (u.casualRemaining ?? 0) + (u.casualUsed ?? 0) : 0);
                    const sickQuota =
                      emp.sickLeaveQuota ??
                      (u ? (u.sickRemaining ?? 0) + (u.sickUsed ?? 0) : 0);
                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/50">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">
                            {emp.name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {emp.empCode} • {emp.department}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-teal-700">
                            {u?.freeRemaining ?? freeQuota} avail /{" "}
                            {freeQuota} yr
                          </div>
                          {u?.freeEffectiveMode &&
                            u.freeEffectiveMode !== "ANYTIME" && (
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                {u.freeCarriedForward
                                  ? `${u.freeCarriedForward}d carry + ${
                                      u.freeEarnedThisMonth ?? 0
                                    }d new (${u.freeTotalEarnedToDate ?? 0}d earned)`
                                  : u.freeModeSummary || ""}
                              </div>
                            )}
                          {u?.includeCasualAndSickInFreePool && (
                            <div className="text-[10px] font-semibold text-indigo-700 mt-0.5">
                              Includes Casual &amp; Sick
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          {u?.includeCasualAndSickInFreePool ? (
                            <div>
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
                                Free Pool
                              </span>
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                {u.casualUsed ?? 0}d used as CL
                              </div>
                            </div>
                          ) : (
                            <>
                              <b>{u?.casualRemaining ?? casualQuota}</b> /{" "}
                              {casualQuota}
                            </>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          {u?.includeCasualAndSickInFreePool ? (
                            <div>
                              <span className="px-1.5 py-0.5 rounded bg-cyan-50 text-cyan-700 border border-cyan-200 text-[10px] font-semibold">
                                Free Pool
                              </span>
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                {u.sickUsed ?? 0}d used as SL
                              </div>
                            </div>
                          ) : (
                            <>
                              <b>{u?.sickRemaining ?? sickQuota}</b> /{" "}
                              {sickQuota}
                            </>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          <div className="font-semibold text-violet-700">
                            {u?.earnedTillToday ??
                              u?.freeTotalEarnedToDate ??
                              0}
                            d earned / {freeQuota}d yr
                          </div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {u?.earnedAvailableToday ?? u?.freeRemaining ?? 0}d
                            avail • {u?.earnedUsedTillToday ?? 0}d used
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-rose-700">
                          {u?.unpaidUsed ?? 0}d
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-rose-700">
                          ₹
                          {(u?.totalSalaryDeducted ?? 0).toLocaleString(
                            "en-IN",
                            { maximumFractionDigits: 2 }
                          )}
                        </td>
                        {!isReadOnly && (
                          <td className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setQuotaError("");
                                setQuotaModal({
                                  id: emp.id,
                                  name: emp.name,
                                  freeLeaveQuota: emp.freeLeaveQuota,
                                  casualLeaveQuota: emp.casualLeaveQuota,
                                  sickLeaveQuota: emp.sickLeaveQuota,
                                  paidLeaveQuota: emp.paidLeaveQuota,
                                });
                              }}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-indigo-50 hover:border-indigo-200 text-xs font-semibold text-indigo-700 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Edit Quotas</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 4. RESTRICTED LEAVE PERIODS */}
      {activeTab === "restricted-periods" && (
        <HrRecordsManager
          moduleName="HOLIDAY_POLICY"
          category="RESTRICTED_PERIOD"
          heading="Restricted Leave & Blackout Periods"
          description="Define peak audit, stock-closing or seasonal periods where non-emergency leaves require special approval"
          addButtonLabel="Add Restricted Period"
          titleLabel="Blackout / Audit Period Name"
          subtitleLabel="Applicable Departments & Exemption Rules"
          showEmployee={false}
          dateLabel="Start Date"
          showEndDate
          endDateLabel="End Date"
          statusOptions={["ACTIVE", "CLOSED"]}
          defaultStatus="ACTIVE"
        />
      )}

      {/* 5. PUBLIC HOLIDAYS */}
      {activeTab === "public-holidays" && (
        <div className="space-y-6">
          {/* Spotlight Hero & KPI Summary Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Next Holiday Spotlight Hero */}
            <div
              data-testid="next-holiday-hero"
              className={`lg:col-span-2 relative overflow-hidden rounded-2xl border shadow-xs p-5 sm:p-6 flex flex-col justify-between gap-4 ${
                holidayStats.spotlight
                  ? `${holidayStats.spotlight.option.theme.border} ${holidayStats.spotlight.option.theme.cardBg}`
                  : "border-amber-200/80 bg-gradient-to-br from-amber-50 via-rose-50/50 to-white"
              }`}
            >
              <div
                className={`absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r ${
                  holidayStats.spotlight
                    ? holidayStats.spotlight.option.theme.accentGradient
                    : "from-amber-500 via-pink-500 to-indigo-500"
                }`}
              />

              {holidayStats.spotlight ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 border border-slate-200/90 text-[11px] font-bold uppercase tracking-wider text-slate-800 shadow-2xs">
                      <PartyPopper className="w-3.5 h-3.5 text-amber-600" />
                      <span>
                        {holidayStats.hasUpcomingSpotlight
                          ? holidayStats.spotlight.timing.status === "TODAY"
                            ? "Celebrating Today"
                            : "Next Holiday Spotlight"
                          : `Year ${year} Festival Highlight`}
                      </span>
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      {holidayStats.spotlight.timing.isLongWeekend && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                          <Sparkles className="w-3 h-3" />
                          <span>Long Weekend Opportunity</span>
                        </span>
                      )}
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-extrabold ${
                          holidayStats.spotlight.timing.status === "TODAY"
                            ? "bg-emerald-600 text-white"
                            : holidayStats.spotlight.timing.status ===
                              "UPCOMING"
                            ? "bg-slate-900 text-white"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {holidayStats.spotlight.timing.countdownLabel}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start sm:items-center gap-4 min-w-0">
                      <HolidayIconBadge
                        holiday={holidayStats.spotlight.holiday}
                        size="xl"
                      />
                      <div className="min-w-0">
                        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight leading-snug">
                          {holidayStats.spotlight.holiday.name}
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-600 mt-1 line-clamp-2">
                          {(holidayStats.spotlight.holiday.notes || "").trim() ||
                            holidayStats.spotlight.option.defaultSubtitle}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-2.5 text-xs font-semibold text-slate-700">
                          <span className="px-2.5 py-0.5 rounded-lg bg-white/85 border border-slate-200/80">
                            {holidayStats.spotlight.timing.weekday}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-lg bg-white/85 border border-slate-200/80 font-mono text-indigo-700">
                            {formatDate(holidayStats.spotlight.holiday.date)}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-lg bg-white/85 border border-slate-200/80 text-slate-600">
                            {holidayStats.spotlight.option.label}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 self-start sm:self-center">
                      <div className="w-16 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden text-center">
                        <div
                          className={`py-1 text-[10px] font-extrabold uppercase tracking-wider text-white bg-gradient-to-r ${holidayStats.spotlight.option.theme.accentGradient}`}
                        >
                          {holidayStats.spotlight.timing.shortMonth}
                        </div>
                        <div className="py-1.5 text-2xl font-black text-slate-900 leading-none">
                          {holidayStats.spotlight.timing.dayNumber}
                        </div>
                        <div className="pb-1.5 text-[10px] font-bold text-slate-500">
                          {holidayStats.spotlight.timing.shortWeekday}
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-2">
                  <div className="flex items-center gap-4">
                    <HolidayIconBadge iconId="diwali" size="xl" />
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-amber-700">
                        Festival &amp; Public Holiday Calendar ({year})
                      </div>
                      <h2 className="text-lg font-extrabold text-slate-900 mt-0.5">
                        Celebrate every Indian &amp; global festival in color
                      </h2>
                      <p className="text-xs text-slate-600 mt-1">
                        No holidays have been declared for {year} yet.
                        {!isReadOnly &&
                          " Use presets and 50 custom festival icons to build your calendar."}
                      </p>
                    </div>
                  </div>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => setShowHolidayStudio(true)}
                      className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add First Festival Holiday</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* 4 Festive KPI Cards */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white border border-slate-200/80 p-4 flex flex-col justify-between shadow-2xs">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Total Declared
                </div>
                <div className="text-2xl font-black text-slate-900 mt-1">
                  {holidays.length}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Holidays in {year}
                </div>
              </div>

              <div className="rounded-2xl bg-gradient-to-br from-indigo-50/70 to-white border border-indigo-200/80 p-4 flex flex-col justify-between shadow-2xs">
                <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                  Upcoming Left
                </div>
                <div className="text-2xl font-black text-indigo-900 mt-1">
                  {holidayStats.upcomingCount}
                </div>
                <div className="text-[11px] text-indigo-600/80 mt-1">
                  Ahead this cycle
                </div>
              </div>

              <div className="rounded-2xl bg-gradient-to-br from-amber-50/70 to-white border border-amber-200/80 p-4 flex flex-col justify-between shadow-2xs">
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                  Festivals &amp; Civic
                </div>
                <div className="text-2xl font-black text-amber-950 mt-1">
                  {holidayStats.festivalAndNationalCount}
                </div>
                <div className="text-[11px] text-amber-700/80 mt-1">
                  National &amp; cultural
                </div>
              </div>

              <div className="rounded-2xl bg-gradient-to-br from-emerald-50/70 to-white border border-emerald-200/80 p-4 flex flex-col justify-between shadow-2xs">
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                  Long Weekends
                </div>
                <div className="text-2xl font-black text-emerald-950 mt-1">
                  {holidayStats.longWeekendCount}
                </div>
                <div className="text-[11px] text-emerald-700/80 mt-1">
                  Adjacent to weekly offs
                </div>
              </div>
            </div>
          </div>

          {/* 1st January Automatic Next-Year Festival Rollover Strip (Admin / Manager) */}
          {!isReadOnly && (
            <div
              data-testid="holiday-auto-rollover-card"
              className="rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/70 via-white to-amber-50/60 p-4 sm:p-5 shadow-2xs space-y-4"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
                    <CalendarCheck2 className="w-5 h-5" />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        1st January Auto-Rollover &amp; Festival Date Resolver
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${
                          autoSyncYearlyHolidays
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-600 border-slate-200"
                        }`}
                      >
                        {autoSyncYearlyHolidays
                          ? "Active on 1st Jan"
                          : "Paused"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {rolloverMeta?.rolloverRecord
                        ? `Populated ${rolloverMeta.rolloverRecord.syncedCount} holidays from ${rolloverMeta.rolloverRecord.sourceYear} via ${
                            rolloverMeta.rolloverRecord.triggerMode ===
                            "AUTO_JAN_1"
                              ? "Jan 1st Auto-Grab"
                              : "Manual Sync"
                          }.`
                        : holidays.length === 0 &&
                          (rolloverMeta?.prevYearCount || 0) > 0
                        ? `${rolloverMeta?.prevYearCount} declared holidays found in ${
                            numericYear - 1
                          } ready to grab with ${year}'s festival calendar dates.`
                        : `On 1st Jan ${
                            numericYear + 1
                          }, declared ${year} holidays (like Uttrayan, Holi, Diwali, Eid & regional festivals) automatically grab their exact ${
                            numericYear + 1
                          } festival dates.`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoSyncYearlyHolidays}
                    data-testid="auto-rollover-toggle"
                    onClick={() =>
                      handleToggleAutoRollover(!autoSyncYearlyHolidays)
                    }
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer ${
                      autoSyncYearlyHolidays
                        ? "bg-white border-emerald-300 text-emerald-800 shadow-2xs"
                        : "bg-white border-slate-200 text-slate-600"
                    }`}
                  >
                    <span>Auto-Grab on 1st Jan</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                        autoSyncYearlyHolidays
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {autoSyncYearlyHolidays ? "ON" : "OFF"}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="preview-rollover-btn"
                    disabled={loadingRolloverPreview}
                    onClick={() => {
                      if (showRolloverPanel) {
                        setShowRolloverPanel(false);
                      } else {
                        loadRolloverPreview(previewTargetYear);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        loadingRolloverPreview ? "animate-spin" : ""
                      }`}
                    />
                    <span>
                      {showRolloverPanel
                        ? "Hide Preview"
                        : `Preview ${previewTargetYear} Festival Dates`}
                    </span>
                  </button>
                </div>
              </div>

              {showRolloverPanel && rolloverPreview && (
                <div
                  data-testid="rollover-preview-panel"
                  className="bg-white rounded-xl border border-slate-200/90 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {rolloverPreview.sourceYear} →{" "}
                        {rolloverPreview.targetYear} Carry-Over Preview
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                        {rolloverPreview.readyCount} Ready to Grab
                      </span>
                      {rolloverPreview.existingCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-bold">
                          {rolloverPreview.existingCount} Already Added
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      data-testid="apply-rollover-btn"
                      disabled={
                        syncingRollover || rolloverPreview.readyCount === 0
                      }
                      onClick={() =>
                        handleApplyRollover(
                          rolloverPreview.targetYear,
                          rolloverPreview.sourceYear
                        )
                      }
                      className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {syncingRollover
                          ? `Grabbing into ${rolloverPreview.targetYear}...`
                          : `Grab & Add to ${rolloverPreview.targetYear} Now`}
                      </span>
                    </button>
                  </div>

                  {rolloverPreview.preview.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-500">
                      No holidays declared in {rolloverPreview.sourceYear} yet.
                      Add holidays to {rolloverPreview.sourceYear} first.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto pr-1">
                      {rolloverPreview.preview.map((item) => {
                        const targetMeta = getHolidayTimingMeta(
                          item.targetDate,
                          policy.workingDaysArray
                        );
                        return (
                          <div
                            key={`${item.sourceId}-${item.targetDate}`}
                            className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <HolidayIconBadge
                                iconId={item.icon}
                                holiday={{
                                  name: item.name,
                                  type: item.type,
                                  icon: item.icon,
                                }}
                                size="xs"
                              />
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 truncate">
                                  {item.name}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {item.resolutionLabel}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <span className="font-mono text-[11px] text-slate-500">
                                {formatDate(item.sourceDate)}
                              </span>
                              <ArrowRight className="w-3 h-3 text-slate-400" />
                              <span className="font-mono text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-lg border border-indigo-200">
                                {formatDate(item.targetDate)} (
                                {targetMeta.shortWeekday})
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  item.resolutionKind === "FESTIVAL_CALENDAR"
                                    ? "bg-amber-50 text-amber-800 border border-amber-200"
                                    : "bg-slate-100 text-slate-700 border border-slate-200"
                                }`}
                              >
                                {item.resolutionKind === "FESTIVAL_CALENDAR"
                                  ? "Festival Calendar"
                                  : "Annual Fixed Date"}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  item.status === "READY"
                                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                    : item.status === "MERGED_SAME_DATE"
                                    ? "bg-violet-50 text-violet-700 border border-violet-200"
                                    : "bg-slate-100 text-slate-500 border border-slate-200"
                                }`}
                              >
                                {item.status === "READY"
                                  ? "Ready"
                                  : item.status === "MERGED_SAME_DATE"
                                  ? "Merged Same Date"
                                  : "Already Added"}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Search, Category Filter, View Toggle & Action Toolbar */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {/* Read-safe viewer controls (always visible for Employee / Read-Only) */}
              <div
                data-ro-keep="true"
                className="flex flex-wrap items-center gap-2 flex-1"
              >
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={holSearch}
                    onChange={(e) => setHolSearch(e.target.value)}
                    placeholder="Search Diwali, Eid, Pongal, Onam..."
                    className="h-8 w-full pl-8 pr-7 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-xs text-slate-800"
                  />
                  {holSearch && (
                    <button
                      type="button"
                      data-ro-keep="true"
                      onClick={() => setHolSearch("")}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div
                  data-ro-keep="true"
                  className="h-8 inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 shrink-0"
                >
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() => setHolViewMode("cards")}
                    className={`h-7 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                      holViewMode === "cards"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Festive Cards</span>
                  </button>
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() => setHolViewMode("timeline")}
                    className={`h-7 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                      holViewMode === "timeline"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <CalendarDays className="w-3.5 h-3.5" />
                    <span>Monthly Timeline</span>
                  </button>
                </div>

                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={exportHolidaysCSV}
                    className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Export CSV</span>
                  </button>
                )}

                <Link
                  href="/holidays?tab=celebrations-calendar"
                  data-ro-keep="true"
                  className="h-8 px-3 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100/70 text-xs font-semibold text-rose-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <CalendarHeart className="w-3.5 h-3.5 text-rose-600" />
                  <span>Company Calendar →</span>
                </Link>
              </div>

              {/* Admin / Manager Actions */}
              {!isReadOnly && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="holiday-studio-toggle"
                    onClick={() => {
                      if (showHolidayStudio && editingHolidayId) {
                        resetHolidayForm();
                        return;
                      }
                      if (showHolidayStudio) {
                        resetHolidayForm();
                        setShowHolidayStudio(false);
                      } else {
                        resetHolidayForm();
                        setShowHolidayStudio(true);
                      }
                    }}
                    className={`h-8 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
                      showHolidayStudio
                        ? "bg-slate-900 text-white"
                        : "bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs"
                    }`}
                  >
                    {showHolidayStudio ? (
                      <>
                        <X className="w-3.5 h-3.5" />
                        <span>Close Studio</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Public Holiday</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() =>
                      downloadCsvFile(
                        `sample-holidays-${year}.csv`,
                        ["Date", "Holiday Name", "Type", "Icon", "Notes"],
                        [
                          [
                            `${year}-01-26`,
                            "Republic Day",
                            "PUBLIC",
                            "republic-day",
                            "National Constitution Celebration",
                          ],
                          [
                            `${year}-08-15`,
                            "Independence Day",
                            "PUBLIC",
                            "independence-day",
                            "National Flag Hoisting",
                          ],
                          [
                            `${year}-09-14`,
                            "Ganesh Chaturthi",
                            "FESTIVAL",
                            "ganesh-chaturthi",
                            "Ganpati Bappa Morya!",
                          ],
                          [
                            `${year}-12-25`,
                            "Christmas Day",
                            "OPTIONAL",
                            "christmas",
                            "Season's Greetings & Joy",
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
                    ref={holCsvRef}
                    type="file"
                    accept=".csv"
                    onChange={importHolidaysCSV}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={importingCsv}
                    onClick={() => holCsvRef.current?.click()}
                    className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Upload
                      className={`w-3.5 h-3.5 text-indigo-600 ${
                        importingCsv ? "animate-pulse" : ""
                      }`}
                    />
                    <span>{importingCsv ? "Importing..." : "Import CSV"}</span>
                  </button>
                  <InfoTooltip content="Upload CSV with columns: Date (YYYY-MM-DD), Holiday Name, Type (PUBLIC | FESTIVAL | COMPANY | OPTIONAL), Icon (optional), Notes (optional)." />
                </div>
              )}
            </div>

            {/* Category Filter Pills (data-ro-keep for Read-Only roles) */}
            {csvImportResult && (
              <div
                className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
                  csvImportResult.failed > 0 &&
                  csvImportResult.imported === 0 &&
                  csvImportResult.pendingApproval === 0
                    ? "bg-rose-50 border-rose-200 text-rose-800"
                    : csvImportResult.failed > 0 ||
                      csvImportResult.pendingApproval > 0
                    ? "bg-amber-50 border-amber-200 text-amber-900"
                    : "bg-emerald-50 border-emerald-200 text-emerald-800"
                }`}
              >
                <span>
                  {csvImportResult.message
                    ? csvImportResult.message
                    : `CSV Import complete: ${csvImportResult.imported} imported${
                        csvImportResult.pendingApproval > 0
                          ? `, ${csvImportResult.pendingApproval} submitted for approval`
                          : ""
                      }${
                        csvImportResult.failed > 0
                          ? `, ${csvImportResult.failed} failed`
                          : ""
                      }.`}
                </span>
                <button
                  type="button"
                  onClick={() => setCsvImportResult(null)}
                  className="text-[11px] font-bold underline shrink-0 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}
            <div data-ro-keep="true" className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "ALL", label: `All (${holidays.length})` },
                  {
                    id: "UPCOMING",
                    label: `Upcoming (${holidayStats.upcomingCount})`,
                  },
                  { id: "FESTIVAL", label: "Festival Holidays" },
                  { id: "PUBLIC", label: "Public & National" },
                  { id: "COMPANY", label: "Company Offs" },
                  { id: "OPTIONAL", label: "Optional / Restricted" },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  data-ro-keep="true"
                  onClick={() => setHolFilter(pill.id)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                    holFilter === pill.id
                      ? "bg-slate-900 text-white shadow-2xs"
                      : "bg-slate-100 hover:bg-slate-200/80 text-slate-700"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          {/* Expandable Create / Edit Festive Holiday Studio */}
          {!isReadOnly && showHolidayStudio && (
            <form
              ref={studioFormRef}
              data-testid="holiday-studio-form"
              onSubmit={addHoliday}
              className="bg-white rounded-2xl border border-indigo-200/90 shadow-sm p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <HolidayIconBadge iconId={hIcon} size="sm" />
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">
                      {editingHolidayId
                        ? "Edit Public / Festival Holiday"
                        : `Create Public / Festival Holiday (${year})`}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Pick from {getEffectiveHolidayIcons().length} Indian &amp; global festival icons, add or edit custom festive icons &amp; titles, or apply a 1-click preset.
                    </p>
                  </div>
                </div>
                {editingHolidayId && (
                  <button
                    type="button"
                    onClick={() => {
                      resetHolidayForm();
                      setShowHolidayStudio(false);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              {holidayError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {holidayError}
                </div>
              )}

              <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
                <div className="xl:col-span-2 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                        Holiday Date *
                      </label>
                      <input
                        type="date"
                        required
                        value={hDate}
                        onChange={(e) => setHDate(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                        Holiday Name *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g., Ganesh Chaturthi / Diwali"
                        value={hName}
                        onChange={(e) => {
                          const nextName = e.target.value;
                          setHName(nextName);
                          if (!manualIconChosen) {
                            setHIcon(inferHolidayIconFromName(nextName, hType));
                          }
                        }}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                        Category
                      </label>
                      <select
                        value={hType}
                        onChange={(e) => {
                          const nextType = e.target.value;
                          setHType(nextType);
                          if (!manualIconChosen) {
                            setHIcon(inferHolidayIconFromName(hName, nextType));
                          }
                        }}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                      >
                        <option value="PUBLIC">Public / National Holiday</option>
                        <option value="FESTIVAL">Festival Holiday</option>
                        <option value="COMPANY">Company Declared Off</option>
                        <option value="OPTIONAL">
                          Optional / Restricted Holiday
                        </option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                      Greeting / Subtitle Note (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., Festival of Lights — Office closed across all branches"
                      value={hNotes}
                      onChange={(e) => setHNotes(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                    />
                  </div>

                  <HolidayIconPicker
                    selectedIconId={hIcon}
                    onSelectIcon={(iconId) => {
                      setHIcon(iconId);
                      setManualIconChosen(true);
                    }}
                    onApplyTemplate={applyQuickTemplate}
                    onIconSaved={(savedIcon, { isNew, previousLabel }) => {
                      if (
                        !hName.trim() ||
                        (previousLabel && hName.trim() === previousLabel)
                      ) {
                        setHName(savedIcon.label);
                      }
                      if (!hNotes.trim() && isNew) {
                        setHNotes(savedIcon.defaultSubtitle);
                      }
                    }}
                    showTemplates
                  />
                </div>

                {/* Live Card Preview & Submit Panel */}
                <div className="space-y-3 flex flex-col justify-between bg-slate-50/70 rounded-2xl border border-slate-200/80 p-4">
                  <div className="space-y-2.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      <span>Live Card Preview</span>
                    </div>
                    <FestiveHolidayCard
                      holiday={{
                        id: editingHolidayId || "preview",
                        date: hDate || `${year}-11-01`,
                        name: hName || "Festival Holiday Preview",
                        type: hType,
                        icon: hIcon,
                        notes: hNotes || null,
                      }}
                      formattedDate={formatDate(hDate || `${year}-11-01`)}
                      workingDaysArray={policy.workingDaysArray}
                      declaredDateSet={declaredHolidayDates}
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={resetHolidayForm}
                      className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Reset
                    </button>
                    <button
                      type="submit"
                      disabled={savingHol}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Plus className="w-4 h-4" />
                      <span>
                        {savingHol
                          ? "Saving..."
                          : editingHolidayId
                          ? "Save Holiday Changes"
                          : "Save & Publish Holiday"}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </form>
          )}

          {/* Main Holidays Display: Festive Cards Grid vs Monthly Timeline */}
          {loading ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-sm text-slate-500">
              Loading festive holiday calendar for {year}...
            </div>
          ) : filteredHolidays.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center space-y-3">
              <div className="flex justify-center">
                <HolidayIconBadge iconId="diwali" size="lg" />
              </div>
              <div className="font-bold text-slate-800 text-base">
                {holidays.length === 0
                  ? `No public holidays declared for ${year}`
                  : "No holidays match your current filter"}
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {holidays.length === 0
                  ? "Add national days, Indian festivals, or regional celebrations with custom colorful icons."
                  : "Try clearing your search term or switching back to All Holidays."}
              </p>
              {holidays.length > 0 ? (
                <button
                  type="button"
                  data-ro-keep="true"
                  onClick={() => {
                    setHolSearch("");
                    setHolFilter("ALL");
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                >
                  Reset Filters
                </button>
              ) : (
                !isReadOnly && (
                  <button
                    type="button"
                    onClick={() => setShowHolidayStudio(true)}
                    className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    + Add First Holiday
                  </button>
                )
              )}
            </div>
          ) : holViewMode === "cards" ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredHolidays.map(({ holiday }) => (
                <FestiveHolidayCard
                  key={holiday.id}
                  holiday={holiday}
                  formattedDate={formatDate(holiday.date)}
                  workingDaysArray={policy.workingDaysArray}
                  declaredDateSet={declaredHolidayDates}
                  canManage={!isReadOnly}
                  onEdit={() => startEditHoliday(holiday)}
                  onDelete={() => {
                    setHolidayError("");
                    setDeleteTargetHoliday(holiday);
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="space-y-5">
              {holidaysByMonth.map((group) => (
                <div
                  key={group.monthIndex}
                  className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3.5 shadow-2xs"
                >
                  <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-extrabold uppercase tracking-wider">
                        {group.monthName} {year}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">
                        {group.items.length}{" "}
                        {group.items.length === 1 ? "holiday" : "holidays"}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {group.items.map(({ holiday }) => (
                      <FestiveHolidayCard
                        key={holiday.id}
                        holiday={holiday}
                        formattedDate={formatDate(holiday.date)}
                        workingDaysArray={policy.workingDaysArray}
                        declaredDateSet={declaredHolidayDates}
                        canManage={!isReadOnly}
                        onEdit={() => startEditHoliday(holiday)}
                        onDelete={() => {
                          setHolidayError("");
                          setDeleteTargetHoliday(holiday);
                        }}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5B. UNIFIED CELEBRATIONS & CALENDAR (BIRTHDAYS, WORK ANNIVERSARIES, MARKED DAYS & HOLIDAYS) */}
      {activeTab === "celebrations-calendar" && (
        <CelebrationsCalendarPanel
          year={year}
          onYearChange={setYear}
          onHolidaysChanged={() => loadAll(year, true)}
        />
      )}

      {/* 6. CONFIGURATION */}
      {activeTab === "configuration" && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setConfigSubView("policy")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                configSubView === "policy"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Sandwich, Working Days & Free Leave Policy
            </button>
            <button
              type="button"
              onClick={() => setConfigSubView("leave-types")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                configSubView === "leave-types"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Leave Types, Carryforward & Accrual Rules
            </button>
          </div>

          {configSubView === "policy" ? (
            <HolidaySettingsPanel onPolicyChanged={() => loadAll(year)} />
          ) : (
            <HrRecordsManager
              moduleName="HOLIDAY_POLICY"
              category="LEAVE_TYPE_RULE"
              heading="Leave Types, Carryforward & Accrual Master"
              description="Configure leave type reset cycles, carryforward limits, encashment eligibility & approval rules"
              addButtonLabel="Add Leave Type Rule"
              titleLabel="Leave Type Name (e.g., Earned Leave / Maternity Leave)"
              subtitleLabel="Accrual Frequency, Carryforward Cap & Encashable Flag"
              showEmployee={false}
              amountLabel="Annual Default Days"
              amountSuffix=" days"
              showDate={false}
              statusOptions={["ACTIVE", "CLOSED"]}
              defaultStatus="ACTIVE"
            />
          )}
        </div>
      )}

      {/* Modal: Edit Assigned Quotas */}
      {quotaModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">
                Edit Yearly Leave Quotas — {quotaModal.name}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setQuotaError("");
                  setQuotaModal(null);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={saveEmployeeQuotas} className="p-6 space-y-4">
              {quotaError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {quotaError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-teal-800 mb-1">
                    Yearly Free Leave
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={quotaModal.freeLeaveQuota}
                    onChange={(e) =>
                      setQuotaModal({
                        ...quotaModal,
                        freeLeaveQuota: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Casual Leave (CL)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={quotaModal.casualLeaveQuota}
                    onChange={(e) =>
                      setQuotaModal({
                        ...quotaModal,
                        casualLeaveQuota: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Sick Leave (SL)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={quotaModal.sickLeaveQuota}
                    onChange={(e) =>
                      setQuotaModal({
                        ...quotaModal,
                        sickLeaveQuota: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Paid / Earned (PL)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={quotaModal.paidLeaveQuota}
                    onChange={(e) =>
                      setQuotaModal({
                        ...quotaModal,
                        paidLeaveQuota: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setQuotaError("");
                    setQuotaModal(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingQuota}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
                >
                  {savingQuota ? "Saving..." : "Save Quotas"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirm Delete Public Holiday */}
      <ResponsiveModal
        open={Boolean(deleteTargetHoliday)}
        onClose={() => {
          if (!deletingHoliday) {
            setHolidayError("");
            setDeleteTargetHoliday(null);
          }
        }}
        title="Delete Public Holiday"
        subtitle="This removes the declared holiday from the company calendar."
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={deletingHoliday}
              onClick={() => {
                setHolidayError("");
                setDeleteTargetHoliday(null);
              }}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deletingHoliday || !deleteTargetHoliday}
              onClick={() => {
                if (deleteTargetHoliday) {
                  void deleteHoliday(deleteTargetHoliday.id);
                }
              }}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deletingHoliday ? "Deleting..." : "Delete Holiday"}</span>
            </button>
          </>
        }
      >
        {deleteTargetHoliday && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600 leading-relaxed">
              Are you sure you want to delete{" "}
              <span className="font-bold text-slate-900">
                {deleteTargetHoliday.name}
              </span>{" "}
              ({formatDate(deleteTargetHoliday.date)}) from the {year} calendar?
            </p>
            {holidayError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {holidayError}
              </div>
            )}
          </div>
        )}
      </ResponsiveModal>
    </div>
  );
}

export default function HolidaysPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm text-slate-500">
            Loading holiday & leave policy...
          </div>
        }
      >
        <HolidaysPolicyContent />
      </Suspense>
    </AppShell>
  );
}
