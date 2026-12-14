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
import InfoTooltip from "@/components/InfoTooltip";
import SelfAttendanceCard from "@/components/SelfAttendanceCard";
import ScrollableTableWrapper from "@/components/ScrollableTableWrapper";
import MobileFilterBar from "@/components/MobileFilterBar";
import { useUrlQueryState } from "@/hooks/useUrlQueryState";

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
import { HolidayIconBadge } from "@/components/HolidayFestiveIcon";
import { resolveHolidayOption } from "@/lib/holiday-icons";
import { downloadCsvFile } from "@/lib/csv-utils";
import {
  canWriteAllOnRoute,
  canWriteOnRoute,
  isAllDataAccess,
  isReadOnlyAccess,
} from "@/lib/rbac";
import {
  calculateHoursWorked,
  formatHours,
  todayISO,
  type MonthlyWorkingDaysBreakdown,
} from "@/lib/utils";
import {
  AlertTriangle,
  Ban,
  CalendarHeart,
  CalendarOff,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  IndianRupee,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";

interface Employee {
  id: string;
  empCode: string;
  name: string;
  email: string | null;
  phone: string | null;
  department: string;
  designation: string;
  joinDate: string;
  standardHours: number;
  monthlySalary: number;
  freeLeaveQuota: number;
  casualLeaveQuota: number;
  sickLeaveQuota: number;
  paidLeaveQuota: number;
  isActive: boolean;
  leaveUsage?: {
    freeUsed: number;
    freeRemaining: number;
    freeYearlyRemaining?: number;
    freeEarnedPerMonth?: number;
    freeCarriedForward?: number;
    freeCarriedFromPrevMonths?: number;
    freeOpeningYearCarry?: number;
    freeEarnedThisMonth?: number;
    freeTotalEarnedToDate?: number;
    freeRemainingFutureToEarn?: number;
    freeLapsedThisYear?: number;
    freeEffectiveMode?: string;
    freeCarryForwardEnabled?: boolean;
    deriveMonthlyFromYearlyQuota?: boolean;
    includeCasualAndSickInFreePool?: boolean;
    freeModeSummary?: string;
    freeProbationLocked?: boolean;
    freeMonthlyLedger?: Array<{
      month: number;
      openingCarry: number;
      earned: number;
      availableBeforeUse: number;
      used: number;
      lapsed: number;
      closingBalance: number;
    }>;
    earnedTillToday?: number;
    earnedThisMonthToday?: number;
    earnedCarryForwardToday?: number;
    earnedUsedTillToday?: number;
    earnedAvailableToday?: number;
    earnedRemainingFutureThisYear?: number;
    earnedAsOfDate?: string;
    casualUsed: number;
    casualRemaining: number;
    sickUsed: number;
    sickRemaining: number;
    paidUsed: number;
    paidRemaining: number;
    unpaidUsed: number;
    totalSalaryDeducted: number;
  };
}

interface DailyDraft {
  employeeId: string;
  status: string;
  checkIn: string;
  checkOut: string;
  isValidated: boolean;
  leaveType: string;
  deductSalary: boolean;
  notes: string;
  dirty?: boolean;
}

interface MonthAttendanceItem {
  id: string;
  employeeId: string;
  date: string;
  status: string;
  checkIn: string | null;
  checkOut: string | null;
  hoursWorked: number | null;
  overtimeHours: number;
  isValidated: boolean;
  leaveType: string | null;
  notes: string | null;
  employee: {
    id: string;
    empCode: string;
    name: string;
    department: string;
    designation: string;
    shiftName: string;
    workType: string;
    standardHours: number;
  };
}

interface LeaveRecord {
  id: string;
  employeeId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  daysCount: number;
  workingDaysTaken?: number;
  sandwichDaysAdded?: number;
  deductModeUsed?: string;
  paidPortionDays?: number;
  unpaidPortionDays?: number;
  deductSalary: boolean;
  deductionAmount: number;
  reason: string | null;
  rejectionReason?: string | null;
  status: string;
  approvedBy: string | null;
  employee: {
    id: string;
    empCode: string;
    name: string;
    department: string;
    designation: string;
    monthlySalary: number;
  };
}

interface HolidayItem {
  id: string;
  date: string;
  name: string;
  type: string;
  icon?: string | null;
  notes?: string | null;
}

interface MonthlySummaryRow {
  employee: Employee;
  records: Array<{
    date: string;
    status: string;
    checkIn: string | null;
    checkOut: string | null;
    hoursWorked: number | null;
    leaveType: string | null;
    deductSalary: boolean;
    notes: string | null;
  }>;
  byDate: Record<
    string,
    {
      status: string;
      checkIn: string | null;
      checkOut: string | null;
      hoursWorked: number | null;
      leaveType: string | null;
      deductSalary: boolean;
      notes: string | null;
    }
  >;
  metrics: {
    presentDays: number;
    lateDays: number;
    halfDays: number;
    leaveDays: number;
    freeLeaveDays: number;
    unpaidLeaveDays: number;
    absentDays: number;
    effectivePresent: number;
    totalHours: number;
    totalMarkedDays: number;
    attendancePct: number;
    salaryDeducted: number;
    netPayableSalary: number;
  };
}

function getLocalToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getDate()).padStart(2, "0")}`;
}

function getLocalMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const STATUS_META: Record<
  string,
  { label: string; short: string; pill: string; cell: string }
> = {
  PRESENT: {
    label: "Present",
    short: "P",
    pill: "bg-emerald-600 text-white border-emerald-600",
    cell: "bg-emerald-100 text-emerald-800 font-bold",
  },
  LATE: {
    label: "Late",
    short: "L",
    pill: "bg-amber-500 text-white border-amber-500",
    cell: "bg-amber-100 text-amber-800 font-bold",
  },
  HALF_DAY: {
    label: "Half-Day",
    short: "HD",
    pill: "bg-cyan-600 text-white border-cyan-600",
    cell: "bg-cyan-100 text-cyan-800 font-bold",
  },
  ON_LEAVE: {
    label: "On Leave",
    short: "LV",
    pill: "bg-violet-600 text-white border-violet-600",
    cell: "bg-violet-100 text-violet-800 font-bold",
  },
  ABSENT: {
    label: "Absent",
    short: "A",
    pill: "bg-rose-600 text-white border-rose-600",
    cell: "bg-rose-100 text-rose-800 font-bold",
  },
};

const LEAVE_LABELS: Record<string, string> = {
  FREE: "Free Leave (No Cut)",
  UNPAID: "Unpaid Leave (Salary Cut)",
  CASUAL: "Casual Leave (CL)",
  SICK: "Sick Leave (SL)",
  PAID: "Paid Leave (PL)",
};

function AttendanceSectionContent() {
  const activeTab = useResolvedSubTab("attendance", "dashboard");
  const {
    user,
    isFullAccess,
    currentRouteAccess,
    formatDate,
    formatTime,
  } = useWorkspaceSession();
  const isReadOnly =
    isReadOnlyAccess(currentRouteAccess) || currentRouteAccess === "NONE";
  const isRequestOnly = currentRouteAccess === "REQUEST";
  const canFullWrite = canWriteOnRoute(currentRouteAccess);
  // Any own-data role uses self-service request mode with Free -> Unpaid split
  // and Pending Approval; READ_ALL inspects org-wide data read-only;
  // WRITE_ALL and Admin/Manager can directly manage everyone in allowed orgs.
  const isEmployeeRole = !isFullAccess && !isAllDataAccess(currentRouteAccess);
  const canAdminManage =
    isFullAccess || canWriteAllOnRoute(currentRouteAccess);

  // Daily Attendance state
  const [selectedDate, setSelectedDate] = useState<string>(getLocalToday);
  const [dailyEmployees, setDailyEmployees] = useState<Employee[]>([]);
  const [dailyHoliday, setDailyHoliday] = useState<HolidayItem | null>(null);
  const [isWeeklyWorkingDay, setIsWeeklyWorkingDay] = useState<boolean>(true);
  const [drafts, setDrafts] = useState<Record<string, DailyDraft>>({});
  const [loadingDaily, setLoadingDaily] = useState(true);
  const [savingDaily, setSavingDaily] = useState(false);
  const [saveBanner, setSaveBanner] = useState("");

  // Employees & Leaves state
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [focusEmpId, setFocusEmpId] = useState<string>("");
  const [policyDefaultFreeQuota, setPolicyDefaultFreeQuota] =
    useState<number>(12);

  // Monthly Summary / Late-Early state
  const [selectedMonth, setSelectedMonth] = useUrlQueryState(
    "month",
    getLocalMonth()
  );
  const [daysInMonth, setDaysInMonth] = useState<number>(30);
  const [monthlyWorkingDays, setMonthlyWorkingDays] = useState<number[]>([
    1, 2, 3, 4, 5, 6,
  ]);
  const [monthlyHolidays, setMonthlyHolidays] = useState<HolidayItem[]>([]);
  const [monthlyBreakdown, setMonthlyBreakdown] =
    useState<MonthlyWorkingDaysBreakdown | null>(null);
  const [monthlyRows, setMonthlyRows] = useState<MonthlySummaryRow[]>([]);
  const [loadingMonthly, setLoadingMonthly] = useState(false);

  // Leave Modal state
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    employeeId: "",
    leaveType: "FREE",
    leaveCategory: "FREE",
    startDate: getLocalToday(),
    endDate: getLocalToday(),
    isHalfDay: false,
    deductMode: "POLICY",
    deductSalary: false,
    reason: "",
    status: "APPROVED",
  });
  const [leaveError, setLeaveError] = useState("");
  const [savingLeave, setSavingLeave] = useState(false);
  const [expandedReasonIds, setExpandedReasonIds] = useState<
    Record<string, boolean>
  >({});

  function toggleExpandReason(id: string) {
    setExpandedReasonIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function insertLeaveMailDraftTemplate() {
    const selectedEmp =
      employees.find((e) => e.id === leaveForm.employeeId) || focusedEmployee;
    const empName = selectedEmp?.name || user?.name || "Employee";
    const endDt = leaveForm.isHalfDay ? leaveForm.startDate : leaveForm.endDate;
    const dateSpan =
      leaveForm.startDate === endDt
        ? `${leaveForm.startDate}${leaveForm.isHalfDay ? " (Half Day)" : ""}`
        : `${leaveForm.startDate} to ${endDt}`;

    const draft = `Subject: Leave Application (${dateSpan})

Dear Manager / HR Team,

I am writing to formally request leave for ${leaveModalPreview.estDays} day(s) (${dateSpan}) due to [mention reason / personal / medical commitment].

Before going on leave, I will ensure my ongoing tasks and responsibilities are properly updated and handed over so there is no disruption to team deliverables. I will be reachable on phone/email in case of any urgent requirement.

Kindly review and approve my leave application.

Thank you,
${empName}`;

    setLeaveForm((prev) => ({ ...prev, reason: draft }));
  }

  // Horilla Attendances sub-views & Leave Clashes / Rejection states
  const [attSubView, setAttSubView] = useState<
    "daily" | "to-validate" | "ot" | "activity"
  >("daily");
  const [monthRecords, setMonthRecords] = useState<MonthAttendanceItem[]>([]);
  const [loadingMonthRecords, setLoadingMonthRecords] = useState(false);
  const [validatingIds, setValidatingIds] = useState(false);
  const [activitySearch, setActivitySearch] = useState("");
  const csvInputRef = React.useRef<HTMLInputElement | null>(null);

  const [leaveFilter, setLeaveFilter] = useState<
    "ALL" | "PENDING" | "CLASHED" | "REJECTED"
  >("ALL");
  const [leaveSearch, setLeaveSearch] = useState("");
  const [rejectModal, setRejectModal] = useState<{
    leaveId: string;
    empName: string;
    reason: string;
  } | null>(null);

  const loadMonthRecords = useCallback(async (month: string, silent = false) => {
    if (!silent) {
      setLoadingMonthRecords(true);
    }
    try {
      const res = await fetch(`/api/attendance/daily?rangeMonth=${month}`);
      if (res.ok) {
        const data = await res.json();
        setMonthRecords(data.records || []);
      }
    } finally {
      if (!silent) {
        setLoadingMonthRecords(false);
      }
    }
  }, []);

  const loadDaily = useCallback(async (date: string, silent = false) => {
    if (!silent) {
      setLoadingDaily(true);
    }
    try {
      const res = await fetch(`/api/attendance/daily?date=${date}`);
      if (res.ok) {
        const data = await res.json();
        setDailyHoliday(data.holiday || null);
        setIsWeeklyWorkingDay(
          data.isWeeklyWorkingDay !== undefined ? data.isWeeklyWorkingDay : true
        );
        const emps: Employee[] = [];
        const nextDrafts: Record<string, DailyDraft> = {};

        for (const row of data.rows || []) {
          const emp: Employee = row.employee;
          emps.push(emp);
          const rec = row.record;
          const approvedLeave = row.approvedLeave;

          if (rec) {
            const lType = rec.leaveType || "CASUAL";
            nextDrafts[emp.id] = {
              employeeId: emp.id,
              status: rec.status,
              checkIn: rec.checkIn || "",
              checkOut: rec.checkOut || "",
              isValidated: rec.isValidated !== undefined ? Boolean(rec.isValidated) : true,
              leaveType: lType,
              deductSalary: Boolean(rec.deductSalary || lType === "UNPAID"),
              notes: rec.notes || "",
              dirty: false,
            };
          } else if (approvedLeave) {
            nextDrafts[emp.id] = {
              employeeId: emp.id,
              status: approvedLeave.isHalfDay ? "HALF_DAY" : "ON_LEAVE",
              checkIn: "",
              checkOut: "",
              isValidated: true,
              leaveType: approvedLeave.leaveType,
              deductSalary: Boolean(
                approvedLeave.deductSalary ||
                  approvedLeave.leaveType === "UNPAID"
              ),
              notes: approvedLeave.reason || "Approved Leave",
              dirty: true,
            };
          } else {
            nextDrafts[emp.id] = {
              employeeId: emp.id,
              status: "UNMARKED",
              checkIn: "09:00",
              checkOut: "18:00",
              isValidated: true,
              leaveType: "FREE",
              deductSalary: false,
              notes: "",
              dirty: false,
            };
          }
        }
        setDailyEmployees(emps);
        setDrafts(nextDrafts);
      }
    } finally {
      if (!silent) {
        setLoadingDaily(false);
      }
    }
  }, []);

  const loadEmployeesAndLeaves = useCallback(async () => {
    const year = selectedDate.slice(0, 4);
    const [empRes, lvRes, settingsRes] = await Promise.all([
      fetch(`/api/attendance/employees?year=${year}&asOfDate=${selectedDate}`),
      fetch(`/api/attendance/leaves?year=${year}`),
      fetch(`/api/attendance/settings?year=${year}`),
    ]);
    if (empRes.ok) {
      const d = await empRes.json();
      const list: Employee[] = d.employees || [];
      setEmployees(list);
      setFocusEmpId((prev) => prev || list[0]?.id || "");
    }
    if (lvRes.ok) {
      const d = await lvRes.json();
      setLeaves(d.leaves || []);
    }
    if (settingsRes.ok) {
      const s = await settingsRes.json();
      if (s.policy?.defaultYearlyFreeLeave !== undefined) {
        setPolicyDefaultFreeQuota(Number(s.policy.defaultYearlyFreeLeave) || 0);
      }
    }
  }, [selectedDate]);

  const loadMonthly = useCallback(async (month: string, silent = false) => {
    if (!silent) {
      setLoadingMonthly(true);
    }
    try {
      const res = await fetch(`/api/attendance/monthly?month=${month}`);
      if (res.ok) {
        const data = await res.json();
        setDaysInMonth(data.daysInMonth || 30);
        setMonthlyWorkingDays(data.workingDays || [1, 2, 3, 4, 5, 6]);
        setMonthlyHolidays(data.holidays || []);
        if (data.workingDaysBreakdown) {
          setMonthlyBreakdown(data.workingDaysBreakdown);
        }
        setMonthlyRows(data.summary || []);
      }
    } finally {
      if (!silent) {
        setLoadingMonthly(false);
      }
    }
  }, []);

  const isSelfContainedSubTab =
    activeTab === "configuration" ||
    activeTab === "time-policies" ||
    activeTab === "comp-off";

  useEffect(() => {
    if (isSelfContainedSubTab) return;
    loadDaily(selectedDate);
  }, [isSelfContainedSubTab, selectedDate, loadDaily]);

  useEffect(() => {
    if (isSelfContainedSubTab) return;
    loadEmployeesAndLeaves();
  }, [isSelfContainedSubTab, loadEmployeesAndLeaves]);

  useEffect(() => {
    if (isSelfContainedSubTab) return;
    loadMonthRecords(selectedMonth);
  }, [isSelfContainedSubTab, selectedMonth, loadMonthRecords]);

  useEffect(() => {
    if (isSelfContainedSubTab) return;
    loadMonthly(selectedMonth);
  }, [isSelfContainedSubTab, selectedMonth, loadMonthly]);

  useEffect(() => {
    if (isSelfContainedSubTab) return;
    const onRefresh = () => {
      void loadDaily(selectedDate, true);
      void loadEmployeesAndLeaves();
      void loadMonthRecords(selectedMonth, true);
      void loadMonthly(selectedMonth, true);
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [
    isSelfContainedSubTab,
    selectedDate,
    selectedMonth,
    loadDaily,
    loadEmployeesAndLeaves,
    loadMonthRecords,
    loadMonthly,
  ]);

  function shiftDate(days: number) {
    const [y, m, d] = selectedDate.split("-").map(Number);
    const dt = new Date(y, m - 1, d + days);
    const next = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(dt.getDate()).padStart(2, "0")}`;
    setSelectedDate(next);
  }

  function updateDraft(empId: string, patch: Partial<DailyDraft>) {
    setDrafts((prev) => {
      const cur = prev[empId];
      if (!cur) return prev;
      return {
        ...prev,
        [empId]: {
          ...cur,
          ...patch,
          dirty: true,
        },
      };
    });
  }

  function markAllUnmarkedPresent() {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const id of Object.keys(next)) {
        if (next[id].status === "UNMARKED") {
          next[id] = {
            ...next[id],
            status: "PRESENT",
            checkIn: next[id].checkIn || "09:00",
            checkOut: next[id].checkOut || "18:00",
            dirty: true,
          };
        }
      }
      return next;
    });
  }

  async function saveDailyAttendance(singleEmpId?: string) {
    setSavingDaily(true);
    setSaveBanner("");
    try {
      const targetDrafts = singleEmpId
        ? [drafts[singleEmpId]].filter(Boolean)
        : Object.values(drafts).filter((d) => d.status !== "UNMARKED");

      if (targetDrafts.length === 0) {
        setSavingDaily(false);
        return;
      }

      const entries = targetDrafts.map((d) => ({
        employeeId: d.employeeId,
        date: selectedDate,
        status: d.status === "UNMARKED" ? "PRESENT" : d.status,
        checkIn: d.checkIn || null,
        checkOut: d.checkOut || null,
        isValidated: d.isValidated,
        leaveType:
          d.status === "ON_LEAVE" || d.status === "HALF_DAY"
            ? d.leaveType
            : null,
        deductSalary:
          d.status === "ON_LEAVE" || d.status === "HALF_DAY"
            ? d.deductSalary || d.leaveType === "UNPAID"
            : false,
        notes: d.notes || null,
      }));

      const res = await fetch("/api/attendance/daily", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        if (data.pendingApproval && data.message) {
          setSaveBanner(data.message);
          window.dispatchEvent(new Event("opspulse:session-refresh"));
          setTimeout(() => setSaveBanner(""), 5000);
        } else {
          setSaveBanner("Attendance saved!");
          setTimeout(() => setSaveBanner(""), 2500);
        }
        await Promise.all([
          loadDaily(selectedDate),
          loadEmployeesAndLeaves(),
          loadMonthRecords(selectedMonth),
        ]);
      }
    } finally {
      setSavingDaily(false);
    }
  }

  async function validateAttendances(ids: string[], isValidated = true) {
    if (ids.length === 0) return;
    setValidatingIds(true);
    try {
      const res = await fetch("/api/attendance/daily", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, isValidated }),
      });
      if (res.ok) {
        setSaveBanner(
          isValidated
            ? `Validated ${ids.length} attendance record(s).`
            : "Attendance moved back to Pending Validation."
        );
        setTimeout(() => setSaveBanner(""), 2500);
        await Promise.all([
          loadMonthRecords(selectedMonth),
          loadDaily(selectedDate),
        ]);
      }
    } finally {
      setValidatingIds(false);
    }
  }

  async function handleImportAttendanceCSV(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return;
    const empByCode = new Map(
      employees.map((emp) => [emp.empCode.toUpperCase(), emp.id])
    );
    const entries: Array<Record<string, unknown>> = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i]
        .split(",")
        .map((c) => c.replace(/^"|"$/g, "").trim());
      // Expected CSV columns: Date, EmpCode, Status, CheckIn, CheckOut, Notes
      const [dt, code, st, cin, cout, note] = cols;
      const empId = empByCode.get((code || "").toUpperCase());
      if (empId && dt) {
        entries.push({
          employeeId: empId,
          date: dt,
          status: st || "PRESENT",
          checkIn: cin || "09:00",
          checkOut: cout || "18:00",
          isValidated: false,
          notes: note || "Imported via CSV (Pending Validation)",
        });
      }
    }
    e.target.value = "";
    if (entries.length === 0) {
      alert(
        "No matching rows found. Expected CSV header: Date,EmpCode,Status,CheckIn,CheckOut,Notes"
      );
      return;
    }
    const res = await fetch("/api/attendance/daily", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entries }),
    });
    if (res.ok) {
      setSaveBanner(
        `Imported ${entries.length} attendance row(s) into Attendance To Validate.`
      );
      setTimeout(() => setSaveBanner(""), 3000);
      await Promise.all([
        loadDaily(selectedDate),
        loadMonthRecords(selectedMonth),
      ]);
      setAttSubView("to-validate");
    }
  }

  const unvalidatedRecords = useMemo(
    () => monthRecords.filter((r) => !r.isValidated),
    [monthRecords]
  );

  const otRecords = useMemo(
    () => monthRecords.filter((r) => (r.overtimeHours || 0) > 0),
    [monthRecords]
  );

  const validatedActivityRecords = useMemo(() => {
    const q = activitySearch.trim().toLowerCase();
    return monthRecords.filter((r) => {
      if (!r.isValidated) return false;
      if (!q) return true;
      return (
        r.employee?.name.toLowerCase().includes(q) ||
        r.employee?.empCode.toLowerCase().includes(q) ||
        r.employee?.department.toLowerCase().includes(q) ||
        r.date.includes(q)
      );
    });
  }, [monthRecords, activitySearch]);

  // Horilla Clashed Leave Requests computation (same-department date overlaps)
  const clashedLeaveMap = useMemo(() => {
    const map: Record<string, string[]> = {};
    const activeLeaves = leaves.filter((l) => l.status !== "REJECTED");
    for (let i = 0; i < activeLeaves.length; i++) {
      for (let j = i + 1; j < activeLeaves.length; j++) {
        const a = activeLeaves[i];
        const b = activeLeaves[j];
        if (a.employeeId === b.employeeId) continue;
        const sameDept =
          (a.employee?.department || "") === (b.employee?.department || "");
        const overlaps = a.startDate <= b.endDate && b.startDate <= a.endDate;
        if (sameDept && overlaps) {
          if (!map[a.id]) map[a.id] = [];
          if (!map[b.id]) map[b.id] = [];
          map[a.id].push(b.employee?.name || "Colleague");
          map[b.id].push(a.employee?.name || "Colleague");
        }
      }
    }
    return map;
  }, [leaves]);

  const clashedLeavesCount = useMemo(
    () => Object.keys(clashedLeaveMap).length,
    [clashedLeaveMap]
  );

  const filteredAllLeaves = useMemo(() => {
    const q = leaveSearch.trim().toLowerCase();
    return leaves.filter((lv) => {
      if (leaveFilter === "PENDING" && lv.status !== "PENDING") return false;
      if (leaveFilter === "REJECTED" && lv.status !== "REJECTED") return false;
      if (leaveFilter === "CLASHED" && !clashedLeaveMap[lv.id]) return false;
      if (!q) return true;
      return (
        (lv.employee?.name || "").toLowerCase().includes(q) ||
        (lv.employee?.empCode || "").toLowerCase().includes(q) ||
        (lv.employee?.department || "").toLowerCase().includes(q) ||
        (lv.reason || "").toLowerCase().includes(q)
      );
    });
  }, [leaves, leaveFilter, leaveSearch, clashedLeaveMap]);

  const dailyCounts = useMemo(() => {
    const counts = {
      PRESENT: 0,
      LATE: 0,
      HALF_DAY: 0,
      ON_LEAVE: 0,
      ABSENT: 0,
      UNMARKED: 0,
    };
    for (const d of Object.values(drafts)) {
      const key = d.status as keyof typeof counts;
      if (counts[key] !== undefined) counts[key] += 1;
    }
    return counts;
  }, [drafts]);

  const leaveModalPreview = useMemo(() => {
    const emp = employees.find((e) => e.id === leaveForm.employeeId);
    if (!emp) {
      return {
        estDays: 1,
        estCut: 0,
        salary: 0,
        yearlyQuota: 12,
        earnedToDate: 0,
        freeMonthAvail: 0,
        freeMonthCarry: 0,
        freeMonthEarned: 0,
        freeModeSummary: "",
        unifiedPool: false,
        isPoolEval: true,
        autoFreePortion: 0,
        autoUnpaidPortion: 1,
        autoEstCut: 0,
      };
    }
    let estDays = 0.5;
    if (!leaveForm.isHalfDay) {
      const [sy, sm, sd] = leaveForm.startDate.split("-").map(Number);
      const [ey, em, ed] = (leaveForm.endDate || leaveForm.startDate)
        .split("-")
        .map(Number);
      const d1 = new Date(sy, sm - 1, sd);
      const d2 = new Date(ey, em - 1, ed);
      const totalCalDiff =
        Math.round((d2.getTime() - d1.getTime()) / 86400000) + 1;
      if (totalCalDiff <= 1) {
        estDays = 1;
      } else {
        const holSet = new Set(monthlyHolidays.map((h) => h.date));
        let workCount = 0;
        for (let i = 0; i < totalCalDiff; i++) {
          const cur = new Date(sy, sm - 1, sd + i);
          const iso = `${cur.getFullYear()}-${String(
            cur.getMonth() + 1
          ).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`;
          const dow = cur.getDay();
          if (monthlyWorkingDays.includes(dow) && !holSet.has(iso)) {
            workCount += 1;
          }
        }
        estDays =
          leaveForm.deductMode === "SANDWICH"
            ? Math.max(1, totalCalDiff)
            : Math.max(1, workCount);
      }
    }
    const divisorDays = Math.max(
      1,
      monthlyBreakdown?.workingDaysInMonth || 30
    );
    const perDay = (emp.monthlySalary || 0) / divisorDays;
    const targetM = Math.min(
      12,
      Math.max(1, Number(leaveForm.startDate.split("-")[1] || 1))
    );
    const ledger = emp.leaveUsage?.freeMonthlyLedger || [];
    const ledgerRow = ledger.find((x) => x.month === targetM);
    const empFreeQuota = emp.freeLeaveQuota ?? policyDefaultFreeQuota;
    const earnedToDate =
      ledger.length > 0
        ? Math.round(
            ledger
              .slice(0, targetM)
              .reduce((s, x) => s + (x.earned || 0), 0) * 100
          ) / 100
        : emp.leaveUsage?.freeTotalEarnedToDate ?? empFreeQuota;
    const freeMonthAvail = ledgerRow
      ? Math.max(
          0,
          Math.round((ledgerRow.availableBeforeUse - ledgerRow.used) * 100) /
            100
        )
      : emp.leaveUsage?.freeRemaining ?? empFreeQuota;
    const freeMonthCarry = ledgerRow
      ? ledgerRow.openingCarry
      : emp.leaveUsage?.freeCarriedForward ?? 0;
    const freeMonthEarned = ledgerRow
      ? ledgerRow.earned
      : emp.leaveUsage?.freeEarnedThisMonth ?? 0;

    const unifiedPool = Boolean(
      emp.leaveUsage?.includeCasualAndSickInFreePool
    );
    const isPoolEval =
      isEmployeeRole ||
      (!leaveForm.deductSalary &&
        (leaveForm.leaveType === "AUTO" ||
          leaveForm.leaveType === "FREE" ||
          (unifiedPool &&
            (leaveForm.leaveType === "CASUAL" ||
              leaveForm.leaveType === "SICK"))));

    const autoFreePortion = Math.min(estDays, Math.max(0, freeMonthAvail));
    const autoUnpaidPortion = Math.max(
      0,
      Math.round((estDays - autoFreePortion) * 100) / 100
    );
    const autoEstCut = Math.round(autoUnpaidPortion * perDay * 100) / 100;

    const estCut = leaveForm.deductSalary
      ? Math.round(estDays * perDay * 100) / 100
      : isPoolEval
      ? autoEstCut
      : 0;
    return {
      estDays,
      estCut,
      salary: emp.monthlySalary || 0,
      yearlyQuota: empFreeQuota || 0,
      earnedToDate,
      freeMonthAvail,
      freeMonthCarry,
      freeMonthEarned,
      freeModeSummary: emp.leaveUsage?.freeModeSummary || "",
      unifiedPool,
      isPoolEval,
      autoFreePortion,
      autoUnpaidPortion,
      autoEstCut,
    };
  }, [
    employees,
    leaveForm,
    monthlyWorkingDays,
    monthlyHolidays,
    monthlyBreakdown,
    isEmployeeRole,
    policyDefaultFreeQuota,
  ]);

  function openLeaveModal(presetType = "FREE", presetEmpId?: string) {
    setLeaveError("");
    const safeType = isEmployeeRole
      ? "AUTO"
      : presetType === "EARNED"
      ? "AUTO"
      : presetType;
    const initialCategory =
      presetType === "CASUAL" || presetType === "SICK" ? presetType : "FREE";
    setLeaveForm({
      employeeId:
        (isEmployeeRole && user?.employeeId) ||
        presetEmpId ||
        focusEmpId ||
        employees[0]?.id ||
        "",
      leaveType: safeType,
      leaveCategory: initialCategory,
      startDate: selectedDate,
      endDate: selectedDate,
      isHalfDay: false,
      deductMode: "POLICY",
      deductSalary: !isEmployeeRole && safeType === "UNPAID",
      reason: "",
      status: isEmployeeRole ? "PENDING" : "APPROVED",
    });
    setShowLeaveModal(true);
  }

  async function handleCreateLeave(e: React.FormEvent) {
    e.preventDefault();
    setLeaveError("");
    setSavingLeave(true);
    try {
      const res = await fetch("/api/attendance/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(leaveForm),
      });
      const data = await res.json();
      if (!res.ok) {
        setLeaveError(data.error || "Could not record leave");
      } else {
        setShowLeaveModal(false);
        if (data.pendingApproval && data.message) {
          setSaveBanner(data.message);
          window.dispatchEvent(new Event("opspulse:session-refresh"));
          setTimeout(() => setSaveBanner(""), 5000);
        }
        await Promise.all([
          loadEmployeesAndLeaves(),
          loadDaily(selectedDate),
          loadMonthly(selectedMonth),
          loadMonthRecords(selectedMonth),
        ]);
      }
    } catch {
      setLeaveError("Network error while saving leave.");
    } finally {
      setSavingLeave(false);
    }
  }

  async function handleLeaveStatus(
    id: string,
    status: "APPROVED" | "REJECTED",
    rejectionReason?: string
  ) {
    const res = await fetch(`/api/attendance/leaves/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, rejectionReason }),
    });
    if (res.ok) {
      setRejectModal(null);
      await Promise.all([loadEmployeesAndLeaves(), loadDaily(selectedDate)]);
    }
  }

  async function handleDeleteLeave(id: string) {
    if (!confirm("Delete this leave record and remove synced attendance?"))
      return;
    const res = await fetch(`/api/attendance/leaves/${id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await Promise.all([loadEmployeesAndLeaves(), loadDaily(selectedDate)]);
    }
  }

  const holidayMapByDate = useMemo(() => {
    const map: Record<string, HolidayItem> = {};
    for (const h of monthlyHolidays) {
      map[h.date] = h;
    }
    return map;
  }, [monthlyHolidays]);

  // Late Arrival & Early Departure computed entries
  const lateEarlyEntries = useMemo(() => {
    const items: Array<{
      empCode: string;
      name: string;
      department: string;
      date: string;
      checkIn: string;
      checkOut: string;
      hoursWorked: number | null;
      flag: string;
    }> = [];

    for (const row of monthlyRows) {
      for (const rec of row.records) {
        const isLate =
          rec.status === "LATE" || (rec.checkIn && rec.checkIn > "09:15");
        const isEarly =
          (rec.status === "PRESENT" || rec.status === "LATE") &&
          rec.checkOut &&
          rec.checkOut < "17:45";
        if (isLate || isEarly) {
          items.push({
            empCode: row.employee.empCode,
            name: row.employee.name,
            department: row.employee.department,
            date: rec.date,
            checkIn: rec.checkIn || "—",
            checkOut: rec.checkOut || "—",
            hoursWorked: rec.hoursWorked,
            flag:
              isLate && isEarly
                ? "Late Arrival & Early Departure"
                : isLate
                ? "Late Arrival (>09:15)"
                : "Early Departure (<17:45)",
          });
        }
      }
    }
    return items.sort((a, b) => b.date.localeCompare(a.date));
  }, [monthlyRows]);

  function exportLateEarlyCSV() {
    const headers = [
      "Date",
      "Emp Code",
      "Employee",
      "Department",
      "Check-In",
      "Check-Out",
      "Hours Worked",
      "Exception Flag",
    ];
    const lines = lateEarlyEntries.map((x) =>
      [
        x.date,
        x.empCode,
        x.name,
        x.department,
        x.checkIn,
        x.checkOut,
        x.hoursWorked ?? "",
        x.flag,
      ]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(",")
    );
    const csv = [headers.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `late-arrival-early-departure-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportMonthlySummaryCSV() {
    const dayColumns = Array.from({ length: daysInMonth }, (_, i) =>
      String(i + 1).padStart(2, "0")
    );
    const headers = [
      "Emp Code",
      "Employee Name",
      "Department",
      "Monthly Salary (INR)",
      ...dayColumns.map((d) => `${selectedMonth}-${d}`),
      "Present",
      "Late",
      "Half-Day",
      "Free Leave",
      "Unpaid Leave (LOP)",
      "Total Leave",
      "Absent",
      "Total Hours",
      "Attendance %",
      "Salary Deducted (INR)",
      "Net Payable Salary (INR)",
    ];

    const rows = monthlyRows.map((row) => {
      const dayCells = dayColumns.map((d) => {
        const dt = `${selectedMonth}-${d}`;
        if (holidayMapByDate[dt]) return "H";
        const rec = row.byDate[dt];
        if (!rec) return "-";
        return STATUS_META[rec.status]?.short || rec.status;
      });
      return [
        row.employee.empCode,
        row.employee.name,
        row.employee.department,
        row.employee.monthlySalary,
        ...dayCells,
        row.metrics.presentDays,
        row.metrics.lateDays,
        row.metrics.halfDays,
        row.metrics.freeLeaveDays,
        row.metrics.unpaidLeaveDays,
        row.metrics.leaveDays,
        row.metrics.absentDays,
        row.metrics.totalHours,
        `${row.metrics.attendancePct}%`,
        row.metrics.salaryDeducted.toFixed(2),
        row.metrics.netPayableSalary.toFixed(2),
      ]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(",");
    });

    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-monthly-summary-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportDetailedLogsCSV() {
    const headers = [
      "Date",
      "Emp Code",
      "Employee Name",
      "Department",
      "Status",
      "Check-In",
      "Check-Out",
      "Hours Worked",
      "Leave Type",
      "Deduct Salary",
      "Notes",
    ];
    const lines: string[] = [];
    for (const row of monthlyRows) {
      for (const rec of row.records) {
        lines.push(
          [
            rec.date,
            row.employee.empCode,
            row.employee.name,
            row.employee.department,
            rec.status,
            rec.checkIn || "",
            rec.checkOut || "",
            rec.hoursWorked ?? "",
            rec.leaveType || "",
            rec.deductSalary || rec.leaveType === "UNPAID" ? "YES" : "NO",
            rec.notes || "",
          ]
            .map((c) => `"${String(c).replace(/"/g, '""')}"`)
            .join(",")
        );
      }
    }
    const csv = [headers.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-detailed-logs-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function currentHHMM(): string {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, "0")}:${String(
      now.getMinutes()
    ).padStart(2, "0")}`;
  }

  const focusedEmployee = useMemo(
    () => employees.find((e) => e.id === focusEmpId) || employees[0],
    [employees, focusEmpId]
  );

  const focusedMonthlyRow = useMemo(
    () => monthlyRows.find((r) => r.employee.id === focusedEmployee?.id),
    [monthlyRows, focusedEmployee]
  );

  const focusedLeaves = useMemo(
    () => leaves.filter((l) => l.employeeId === focusedEmployee?.id),
    [leaves, focusedEmployee]
  );

  const focusedFreeQuota = useMemo(() => {
    if (!focusedEmployee) return policyDefaultFreeQuota;
    if (focusedEmployee.freeLeaveQuota !== undefined && focusedEmployee.freeLeaveQuota !== null) {
      return Number(focusedEmployee.freeLeaveQuota) || 0;
    }
    const usage = focusedEmployee.leaveUsage;
    if (usage) {
      const derived =
        Math.round(
          ((usage.freeTotalEarnedToDate ?? 0) +
            (usage.freeRemainingFutureToEarn ?? 0)) *
            100
        ) / 100;
      if (derived > 0) return derived;
    }
    return policyDefaultFreeQuota;
  }, [focusedEmployee, policyDefaultFreeQuota]);

  const focusedCasualQuota = useMemo(() => {
    if (!focusedEmployee) return 0;
    if (focusedEmployee.casualLeaveQuota !== undefined && focusedEmployee.casualLeaveQuota !== null) {
      return Number(focusedEmployee.casualLeaveQuota) || 0;
    }
    const usage = focusedEmployee.leaveUsage;
    return usage ? (usage.casualRemaining ?? 0) + (usage.casualUsed ?? 0) : 0;
  }, [focusedEmployee]);

  const focusedSickQuota = useMemo(() => {
    if (!focusedEmployee) return 0;
    if (focusedEmployee.sickLeaveQuota !== undefined && focusedEmployee.sickLeaveQuota !== null) {
      return Number(focusedEmployee.sickLeaveQuota) || 0;
    }
    const usage = focusedEmployee.leaveUsage;
    return usage ? (usage.sickRemaining ?? 0) + (usage.sickUsed ?? 0) : 0;
  }, [focusedEmployee]);

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Attendance & Leave
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isEmployeeRole
              ? "View your attendance logs, apply for leave requests & log compensatory leave requests"
              : "Daily attendance, individual logs, compensatory off, Free vs Unpaid (salary-cut) leaves, late/early tracking & monthly summaries"}
          </p>
        </div>

        {canAdminManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openLeaveModal("FREE")}
              className="h-8 px-3 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer"
            >
              <CalendarOff className="w-3.5 h-3.5" />
              <span>+ Free Leave</span>
            </button>
            <button
              type="button"
              onClick={() => openLeaveModal("UNPAID")}
              className="h-8 px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer"
            >
              <IndianRupee className="w-3.5 h-3.5" />
              <span>+ Unpaid Leave (Cut Salary)</span>
            </button>
          </div>
        )}
      </div>

      {/* Sub-Tabs */}
      <SectionSubTabs sectionId="attendance" activeTab={activeTab} />

      {/* 1. DASHBOARD */}
      {activeTab === "dashboard" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
            <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200">
              <div className="text-xs font-semibold uppercase text-emerald-800">
                Present Today
              </div>
              <div className="text-2xl font-bold text-emerald-800 mt-1.5">
                {dailyCounts.PRESENT}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200">
              <div className="text-xs font-semibold uppercase text-amber-800">
                To Validate ({selectedMonth})
              </div>
              <div className="text-2xl font-bold text-amber-800 mt-1.5">
                {unvalidatedRecords.length}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200">
              <div className="text-xs font-semibold uppercase text-indigo-800">
                Overtime Logs ({selectedMonth})
              </div>
              <div className="text-2xl font-bold text-indigo-800 mt-1.5">
                {otRecords.length}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-violet-50/70 border border-violet-200">
              <div className="text-xs font-semibold uppercase text-violet-800">
                On Leave Today
              </div>
              <div className="text-2xl font-bold text-violet-800 mt-1.5">
                {dailyCounts.ON_LEAVE}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-rose-50/70 border border-rose-200">
              <div className="text-xs font-semibold uppercase text-rose-800">
                Clashed Leaves
              </div>
              <div className="text-2xl font-bold text-rose-800 mt-1.5">
                {clashedLeavesCount}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200">
              <div className="text-xs font-semibold uppercase text-slate-500">
                Pending Leaves
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1.5">
                {leaves.filter((l) => l.status === "PENDING").length}
              </div>
            </div>
          </div>

          {monthlyBreakdown && (
            <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-indigo-800">
                  Monthly Working Days ({selectedMonth}) —{" "}
                  {monthlyBreakdown.workingDaysInMonth} Working Days (
                  {monthlyBreakdown.monthlyWorkingHours}h)
                </div>
                <div className="text-xs text-slate-700 mt-0.5 font-medium">
                  {monthlyBreakdown.formulaDetailed} •{" "}
                  {monthlyBreakdown.weeklyWorkingHours}h/week (
                  {monthlyBreakdown.dailyWorkingHours}h/day)
                </div>
              </div>
              {canAdminManage && (
                <Link
                  href="/attendance?tab=configuration"
                  className="text-xs font-semibold text-indigo-700 hover:underline shrink-0"
                >
                  Adjust Working Hours & Holidays →
                </Link>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
            <Link
              href="/attendance?tab=attendances"
              onClick={() => setAttSubView("daily")}
              className="p-5 rounded-2xl bg-white border border-slate-200 hover:border-indigo-300 transition"
            >
              <div className="font-bold text-slate-900 text-sm">
                Mark Daily Sheet →
              </div>
              <p className="text-slate-500 mt-1">
                Record check-in/out times, Present, Late, Half-Day or Leave for{" "}
                {selectedDate}
              </p>
            </Link>
            <Link
              href="/attendance?tab=attendances"
              onClick={() => setAttSubView("to-validate")}
              className="p-5 rounded-2xl bg-white border border-slate-200 hover:border-amber-300 transition"
            >
              <div className="font-bold text-slate-900 text-sm">
                Validate & OT Queue ({unvalidatedRecords.length} /{" "}
                {otRecords.length}) →
              </div>
              <p className="text-slate-500 mt-1">
                Validate pending punches, review overtime hours & import CSV
                logs
              </p>
            </Link>
            <Link
              href="/attendance?tab=leave-requests"
              className="p-5 rounded-2xl bg-white border border-slate-200 hover:border-indigo-300 transition"
            >
              <div className="font-bold text-slate-900 text-sm">
                Leave & Clash Review ({clashedLeavesCount} clashes) →
              </div>
              <p className="text-slate-500 mt-1">
                Approve/reject with reason, inspect clashed leaves & bulk CSV
                export
              </p>
            </Link>
            <Link
              href="/attendance?tab=monthly-summary"
              className="p-5 rounded-2xl bg-white border border-slate-200 hover:border-indigo-300 transition"
            >
              <div className="font-bold text-slate-900 text-sm">
                Monthly Attendance Matrix →
              </div>
              <p className="text-slate-500 mt-1">
                Full 30/31-day grid with Holiday, Weekly Off & Net Salary
                preview
              </p>
            </Link>
          </div>
        </div>
      )}

      {/* 2. ATTENDANCES (DAILY SHEET + VALIDATION + OT + ACTIVITY LOG) */}
      {activeTab === "attendances" && (
        <div className="space-y-4">
          {/* Horilla Attendances Operational Sub-Views */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "daily", label: `Daily Marking Sheet (${selectedDate})` },
                  {
                    id: "to-validate",
                    label: `Attendance To Validate (${unvalidatedRecords.length})`,
                  },
                  {
                    id: "ot",
                    label: `OT Attendances (${otRecords.length})`,
                  },
                  {
                    id: "activity",
                    label: `Validated Activity Log (${validatedActivityRecords.length})`,
                  },
                ] as const
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setAttSubView(v.id)}
                  className={`h-8 px-3 rounded-xl text-xs font-semibold inline-flex items-center whitespace-nowrap shrink-0 transition cursor-pointer ${
                    attSubView === v.id
                      ? "bg-slate-900 text-white shadow-2xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {attSubView !== "daily" && (
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="h-8 px-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-800"
                />
              )}
              {canAdminManage && (
                <>
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() =>
                      downloadCsvFile(
                        "sample-attendance-import.csv",
                        ["Date", "EmpCode", "Status", "CheckIn", "CheckOut", "Notes"],
                        [
                          [
                            todayISO(),
                            "EMP-001",
                            "PRESENT",
                            "09:05",
                            "18:10",
                            "On-time check in",
                          ],
                          [
                            todayISO(),
                            "EMP-002",
                            "HALF_DAY",
                            "09:00",
                            "13:30",
                            "Afternoon personal leave",
                          ],
                        ]
                      )
                    }
                    className="h-8 px-3 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-xs font-semibold text-indigo-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Download Sample CSV</span>
                  </button>
                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".csv"
                    onChange={handleImportAttendanceCSV}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => csvInputRef.current?.click()}
                    className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Import Attendance CSV</span>
                  </button>
                  <InfoTooltip content="Upload CSV with columns Date (YYYY-MM-DD), EmpCode, Status (PRESENT, ABSENT, HALF_DAY, PAID_LEAVE), CheckIn, CheckOut, Notes. Download Sample CSV first to verify column format." />
                </>
              )}
            </div>
          </div>

          {saveBanner && (
            <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{saveBanner}</span>
            </div>
          )}

          {/* SUB-VIEW A: ATTENDANCE TO VALIDATE */}
          {attSubView === "to-validate" && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden min-w-0 max-w-full">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-slate-900 text-base flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-amber-600" />
                    <span>Attendance To Validate ({selectedMonth})</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    Review self-punched, imported, or flagged attendance entries
                    before locking into payroll
                  </p>
                </div>
                {canAdminManage && unvalidatedRecords.length > 0 && (
                  <button
                    type="button"
                    disabled={validatingIds}
                    onClick={() =>
                      validateAttendances(
                        unvalidatedRecords.map((r) => r.id),
                        true
                      )
                    }
                    className="h-8 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      Validate All ({unvalidatedRecords.length})
                    </span>
                  </button>
                )}
              </div>
              <div className="overflow-x-auto max-w-full">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="py-3 px-5">Employee</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Shift / Work Type</th>
                      <th className="py-3 px-4">Check-In / Out</th>
                      <th className="py-3 px-4">Worked / OT</th>
                      <th className="py-3 px-4">Notes</th>
                      {canAdminManage && (
                        <th className="py-3 px-5 text-right">Action</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loadingMonthRecords ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-10 text-center text-xs text-slate-500"
                        >
                          Loading validation queue...
                        </td>
                      </tr>
                    ) : unvalidatedRecords.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-10 text-center text-xs text-slate-500"
                        >
                          All attendance records in {selectedMonth} are
                          validated!
                        </td>
                      </tr>
                    ) : (
                      unvalidatedRecords.map((rec) => (
                        <tr key={rec.id} className="hover:bg-amber-50/30">
                          <td className="py-3.5 px-5">
                            <div className="font-semibold text-slate-900">
                              {rec.employee?.name}
                            </div>
                            <div className="text-xs text-slate-500">
                              {rec.employee?.empCode} •{" "}
                              {rec.employee?.department}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-medium text-xs">
                            {formatDate(rec.date)}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600">
                            {rec.employee?.shiftName || "Regular Shift"} •{" "}
                            {rec.employee?.workType || "On-Site"}
                          </td>
                          <td className="py-3.5 px-4 text-xs font-mono">
                            {formatTime(rec.checkIn)} → {formatTime(rec.checkOut)}
                          </td>
                          <td className="py-3.5 px-4 text-xs font-semibold">
                            {rec.hoursWorked != null
                              ? formatHours(rec.hoursWorked)
                              : "—"}
                            {rec.overtimeHours > 0 && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px]">
                                +{rec.overtimeHours}h OT
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-500">
                            {rec.notes || "Pending HR validation"}
                          </td>
                          {canAdminManage && (
                            <td className="py-3.5 px-5 text-right">
                              <button
                                type="button"
                                disabled={validatingIds}
                                onClick={() =>
                                  validateAttendances([rec.id], true)
                                }
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Validate</span>
                              </button>
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUB-VIEW B: OT ATTENDANCES */}
          {attSubView === "ot" && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden min-w-0 max-w-full">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold text-slate-900 text-base flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                    <span>Overtime (OT) Attendances ({selectedMonth})</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    Automatically calculated where Hours Worked exceed Employee
                    Standard Shift Hours
                  </p>
                </div>
                <span className="px-3 py-1 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-bold">
                  Total OT:{" "}
                  {otRecords
                    .reduce((acc, r) => acc + (r.overtimeHours || 0), 0)
                    .toFixed(1)}{" "}
                  hrs
                </span>
              </div>
              <div className="overflow-x-auto max-w-full">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="py-3 px-5">Employee</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Check-In / Out</th>
                      <th className="py-3 px-4">Standard Shift</th>
                      <th className="py-3 px-4">Worked Hours</th>
                      <th className="py-3 px-4">Overtime</th>
                      <th className="py-3 px-5">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {otRecords.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-10 text-center text-xs text-slate-500"
                        >
                          No overtime attendance logs recorded in{" "}
                          {selectedMonth}.
                        </td>
                      </tr>
                    ) : (
                      otRecords.map((rec) => (
                        <tr key={rec.id} className="hover:bg-slate-50/50">
                          <td className="py-3.5 px-5">
                            <div className="font-semibold text-slate-900">
                              {rec.employee?.name}
                            </div>
                            <div className="text-xs text-slate-500">
                              {rec.employee?.empCode} •{" "}
                              {rec.employee?.department}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs font-medium">
                            {formatDate(rec.date)}
                          </td>
                          <td className="py-3.5 px-4 text-xs font-mono">
                            {formatTime(rec.checkIn)} → {formatTime(rec.checkOut)}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600">
                            {rec.employee?.standardHours || 8.5}h
                          </td>
                          <td className="py-3.5 px-4 text-xs font-semibold">
                            {rec.hoursWorked != null
                              ? formatHours(rec.hoursWorked)
                              : "—"}
                          </td>
                          <td className="py-3.5 px-4">
                            <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-bold">
                              +{rec.overtimeHours} hrs OT
                            </span>
                          </td>
                          <td className="py-3.5 px-5">
                            {rec.isValidated ? (
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                                Validated
                              </span>
                            ) : !canAdminManage ? (
                              <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
                                Pending Validation
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  validateAttendances([rec.id], true)
                                }
                                className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold cursor-pointer"
                              >
                                Approve OT
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUB-VIEW C: VALIDATED ACTIVITY LOG */}
          {attSubView === "activity" && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden min-w-0 max-w-full">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-slate-900 text-base">
                    Validated Attendance Activity Log ({selectedMonth})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Complete check-in / check-out audit trail across all
                    validated shifts
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Filter employee or date..."
                      value={activitySearch}
                      onChange={(e) => setActivitySearch(e.target.value)}
                      className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto max-w-full">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="py-3 px-5">Date</th>
                      <th className="py-3 px-4">Employee</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Check-In</th>
                      <th className="py-3 px-4">Check-Out</th>
                      <th className="py-3 px-4">Hours / OT</th>
                      <th className="py-3 px-5 text-right">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {validatedActivityRecords.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-10 text-center text-xs text-slate-500"
                        >
                          No validated attendance logs match this filter.
                        </td>
                      </tr>
                    ) : (
                      validatedActivityRecords.slice(0, 80).map((rec) => (
                        <tr key={rec.id} className="hover:bg-slate-50/50">
                          <td className="py-3 px-5 text-xs font-semibold text-slate-800">
                            {formatDate(rec.date)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">
                              {rec.employee?.name}
                            </div>
                            <div className="text-xs text-slate-500">
                              {rec.employee?.empCode} •{" "}
                              {rec.employee?.department}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-lg text-xs font-semibold ${
                                STATUS_META[rec.status]?.cell || "bg-slate-100"
                              }`}
                            >
                              {STATUS_META[rec.status]?.label || rec.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs font-mono">
                            {formatTime(rec.checkIn)}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono">
                            {formatTime(rec.checkOut)}
                          </td>
                          <td className="py-3 px-4 text-xs font-semibold">
                            {rec.hoursWorked != null
                              ? formatHours(rec.hoursWorked)
                              : "—"}
                            {rec.overtimeHours > 0 && (
                              <span className="ml-1.5 text-[10px] font-bold text-indigo-700">
                                (+{rec.overtimeHours}h OT)
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-5 text-right">
                            {!canAdminManage ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                                Validated
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  validateAttendances([rec.id], false)
                                }
                                className="text-xs text-slate-500 hover:text-amber-700 underline cursor-pointer"
                              >
                                Move to Validate
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUB-VIEW D: DAILY MARKING SHEET */}
          {attSubView === "daily" && (
            <>
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => shiftDate(-1)}
                    className="h-8 w-8 rounded-xl border border-slate-200 hover:bg-slate-50 inline-flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4 text-slate-600" />
                  </button>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="h-8 px-3 rounded-xl border border-slate-200 text-xs sm:text-sm font-semibold text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => shiftDate(1)}
                    className="h-8 w-8 rounded-xl border border-slate-200 hover:bg-slate-50 inline-flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4 text-slate-600" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDate(getLocalToday())}
                    className="h-8 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Today
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Present: {dailyCounts.PRESENT}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
                    Late: {dailyCounts.LATE}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-violet-50 text-violet-700 border border-violet-200">
                    On Leave: {dailyCounts.ON_LEAVE}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                    Absent: {dailyCounts.ABSENT}
                  </span>
                </div>

                {canAdminManage && (
                  <div className="flex flex-wrap items-center gap-2">
                    {dailyCounts.UNMARKED > 0 && (
                      <button
                        type="button"
                        onClick={markAllUnmarkedPresent}
                        className="h-8 px-3 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Mark Unmarked Present</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={savingDaily}
                      onClick={() => saveDailyAttendance()}
                      className="h-8 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>
                        {savingDaily ? "Saving..." : "Save Attendance Sheet"}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {dailyHoliday && (() => {
                const holOpt = resolveHolidayOption(dailyHoliday);
                return (
                  <div
                    className={`px-4 py-3 rounded-2xl border ${holOpt.theme.border} ${holOpt.theme.cardBg} text-slate-900 text-sm flex flex-wrap items-center justify-between gap-3 shadow-2xs`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <HolidayIconBadge holiday={dailyHoliday} size="sm" />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">
                          Public Holiday: {dailyHoliday.name}{" "}
                          <span className="text-xs font-medium text-slate-600">
                            ({dailyHoliday.type})
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 truncate">
                          {(dailyHoliday.notes || "").trim() ||
                            holOpt.defaultSubtitle}
                        </div>
                      </div>
                    </div>
                    <Link
                      href="/holidays?tab=public-holidays"
                      data-ro-keep="true"
                      className="text-xs font-bold text-indigo-700 hover:underline shrink-0"
                    >
                      View Holiday Calendar →
                    </Link>
                  </div>
                );
              })()}

              {!dailyHoliday && !isWeeklyWorkingDay && (
                <div className="px-4 py-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-sm font-medium flex items-center justify-between">
                  <span>
                    <b>Weekly Off Day</b> — Configured as a non-working day in
                    your weekly schedule.
                  </span>
                  <Link
                    href="/attendance?tab=configuration"
                    className="text-xs font-semibold text-indigo-600 underline"
                  >
                    Change Working Days
                  </Link>
                </div>
              )}

              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden min-w-0 max-w-full">
                {loadingDaily ? (
                  <div className="p-12 text-center text-sm text-slate-500">
                    Loading daily attendance sheet...
                  </div>
                ) : dailyEmployees.length === 0 ? (
                  <div className="p-12 text-center space-y-3">
                    <Users className="w-10 h-10 text-slate-300 mx-auto" />
                    <div className="font-semibold text-slate-700">
                      No active employees yet
                    </div>
                  </div>
                ) : (
                  <ScrollableTableWrapper className="max-w-full">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          <th className="py-3.5 px-4 sticky left-0 z-20 bg-slate-50 border-r border-slate-200/60">
                            Employee
                          </th>
                          <th className="py-3.5 px-4">Attendance Status</th>
                          <th className="py-3.5 px-4">Check-In & Check-Out</th>
                          <th className="py-3.5 px-4">Hours / OT</th>
                          <th className="py-3.5 px-4">
                            Leave Type, Validation & Notes
                          </th>
                          {canAdminManage && (
                            <th className="py-3.5 px-4 text-right">Save</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {dailyEmployees.map((emp) => {
                          const d = drafts[emp.id];
                          if (!d) return null;
                          const showTimes =
                            d.status === "PRESENT" ||
                            d.status === "LATE" ||
                            d.status === "HALF_DAY";
                          const showLeaveSelect =
                            d.status === "ON_LEAVE" || d.status === "HALF_DAY";
                          const calcHours = showTimes
                            ? calculateHoursWorked(d.checkIn, d.checkOut)
                            : null;
                          const stdHrs = emp.standardHours || 8.5;
                          const estOt =
                            calcHours && calcHours > stdHrs
                              ? Math.round((calcHours - stdHrs) * 10) / 10
                              : 0;

                          return (
                            <tr
                              key={emp.id}
                              className="hover:bg-slate-50/50 transition"
                            >
                              <td className="py-3.5 px-4 sticky left-0 z-10 bg-white border-r border-slate-100">
                                <div className="font-semibold text-slate-900">
                                  {emp.name}
                                </div>
                                <div className="text-xs text-slate-500">
                                  <span className="font-mono text-[11px] text-slate-600">
                                    {emp.empCode}
                                  </span>{" "}
                                  • {emp.department}
                                </div>
                              </td>

                              <td className="py-3.5 px-4">
                                {!canAdminManage ? (
                                  <span
                                    className={`inline-flex px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                                      STATUS_META[d.status]?.pill ||
                                      "bg-slate-100 border-slate-200 text-slate-600"
                                    }`}
                                  >
                                    {STATUS_META[d.status]?.label || d.status}
                                  </span>
                                ) : (
                                  <div className="flex flex-wrap gap-1.5">
                                    {(
                                      [
                                        "PRESENT",
                                        "LATE",
                                        "HALF_DAY",
                                        "ON_LEAVE",
                                        "ABSENT",
                                      ] as const
                                    ).map((st) => {
                                      const active = d.status === st;
                                      return (
                                        <button
                                          key={st}
                                          type="button"
                                          onClick={() =>
                                            updateDraft(emp.id, {
                                              status: st,
                                              checkIn:
                                                (st === "PRESENT" ||
                                                  st === "LATE" ||
                                                  st === "HALF_DAY") &&
                                                !d.checkIn
                                                  ? "09:00"
                                                  : d.checkIn,
                                              checkOut:
                                                (st === "PRESENT" ||
                                                  st === "LATE") &&
                                                !d.checkOut
                                                  ? "18:00"
                                                  : st === "HALF_DAY" &&
                                                    !d.checkOut
                                                  ? "13:30"
                                                  : d.checkOut,
                                            })
                                          }
                                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                                            active
                                              ? STATUS_META[st].pill
                                              : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                                          }`}
                                        >
                                          {STATUS_META[st].label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </td>

                              <td className="py-3.5 px-4">
                                {showTimes ? (
                                  !canAdminManage ? (
                                    <span className="text-xs font-mono text-slate-700">
                                      {formatTime(d.checkIn)} → {formatTime(d.checkOut)}
                                    </span>
                                  ) : (
                                    <div className="flex items-center gap-1.5">
                                      <div className="flex flex-col">
                                        <input
                                          type="time"
                                          value={d.checkIn}
                                          onChange={(e) =>
                                            updateDraft(emp.id, {
                                              checkIn: e.target.value,
                                            })
                                          }
                                          className="px-2 py-1 rounded-lg border border-slate-200 text-xs font-medium"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateDraft(emp.id, {
                                              checkIn: currentHHMM(),
                                            })
                                          }
                                          className="text-[10px] text-indigo-600 hover:underline text-left mt-0.5 cursor-pointer"
                                        >
                                          In Now
                                        </button>
                                      </div>
                                      <span className="text-slate-400 text-xs pb-3">
                                        →
                                      </span>
                                      <div className="flex flex-col">
                                        <input
                                          type="time"
                                          value={d.checkOut}
                                          onChange={(e) =>
                                            updateDraft(emp.id, {
                                              checkOut: e.target.value,
                                            })
                                          }
                                          className="px-2 py-1 rounded-lg border border-slate-200 text-xs font-medium"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateDraft(emp.id, {
                                              checkOut: currentHHMM(),
                                            })
                                          }
                                          className="text-[10px] text-indigo-600 hover:underline text-left mt-0.5 cursor-pointer"
                                        >
                                          Out Now
                                        </button>
                                      </div>
                                    </div>
                                  )
                                ) : (
                                  <span className="text-xs text-slate-400">
                                    —
                                  </span>
                                )}
                              </td>

                              <td className="py-3.5 px-4 whitespace-nowrap">
                                {calcHours != null ? (
                                  <div className="flex flex-col gap-1">
                                    <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-800 bg-slate-100 px-2 py-1 rounded-lg w-fit">
                                      <Clock className="w-3 h-3 text-slate-500" />
                                      {formatHours(calcHours)}
                                    </span>
                                    {estOt > 0 && (
                                      <span className="text-[10px] font-bold text-indigo-700">
                                        +{estOt}h OT
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-xs text-slate-400">
                                    —
                                  </span>
                                )}
                              </td>

                              <td className="py-3.5 px-4">
                                {!canAdminManage ? (
                                  <div className="flex flex-col gap-1 text-xs text-slate-600">
                                    {showLeaveSelect && (
                                      <span className="font-semibold text-slate-800">
                                        {LEAVE_LABELS[d.leaveType] ||
                                          d.leaveType}
                                      </span>
                                    )}
                                    <span>{d.notes || "—"}</span>
                                  </div>
                                ) : (
                                  <div className="flex flex-col gap-1.5">
                                    {showLeaveSelect && (
                                      <select
                                        value={d.leaveType}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          updateDraft(emp.id, {
                                            leaveType: val,
                                            deductSalary: val === "UNPAID",
                                          });
                                        }}
                                        className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                                      >
                                        <option value="FREE">
                                          Free Leave (No Salary Cut)
                                        </option>
                                        <option value="UNPAID">
                                          Unpaid Leave (Deduct Salary)
                                        </option>
                                        <option value="CASUAL">
                                          Casual Leave (CL)
                                        </option>
                                        <option value="SICK">
                                          Sick Leave (SL)
                                        </option>
                                        <option value="PAID">
                                          Paid Leave (PL)
                                        </option>
                                      </select>
                                    )}
                                    <div className="flex items-center gap-2">
                                      <input
                                        type="text"
                                        placeholder="Remarks / reason..."
                                        value={d.notes}
                                        onChange={(e) =>
                                          updateDraft(emp.id, {
                                            notes: e.target.value,
                                          })
                                        }
                                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs flex-1 min-w-[120px]"
                                      />
                                      <label
                                        title="Uncheck to place in Attendance To Validate queue"
                                        className="flex items-center gap-1 text-[11px] font-medium text-slate-600 whitespace-nowrap cursor-pointer"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={d.isValidated}
                                          onChange={(e) =>
                                            updateDraft(emp.id, {
                                              isValidated: e.target.checked,
                                            })
                                          }
                                          className="rounded border-slate-300"
                                        />
                                        <span>Validated</span>
                                      </label>
                                    </div>
                                  </div>
                                )}
                              </td>

                              {canAdminManage && (
                                <td className="py-3.5 px-4 text-right">
                                  <button
                                    type="button"
                                    disabled={
                                      d.status === "UNMARKED" || savingDaily
                                    }
                                    onClick={() => saveDailyAttendance(emp.id)}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                                      d.dirty
                                        ? "bg-indigo-600 text-white hover:bg-indigo-700"
                                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                    } disabled:opacity-40`}
                                  >
                                    {d.dirty ? "Save" : "Saved"}
                                  </button>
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
            </>
          )}
        </div>
      )}

      {/* 3. MY ATTENDANCES (SINGLE EMPLOYEE INSPECTOR & CLOCK IN/OUT) */}
      {activeTab === "my-attendances" && (
        <div className="space-y-5">
          <SelfAttendanceCard
            compact
            showDesktopLink
            onUpdated={() => {
              loadMonthly(selectedMonth, true);
              loadDaily(selectedDate, true);
              loadMonthRecords(selectedMonth, true);
            }}
          />
          <div
            data-ro-keep="true"
            className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs font-semibold uppercase text-slate-500">
                Employee:
              </label>
              {isEmployeeRole ? (
                <div className="h-8 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-bold text-slate-900 inline-flex items-center whitespace-nowrap">
                  {focusedEmployee?.name
                    ? `${focusedEmployee.name} (${focusedEmployee.empCode})`
                    : user?.name || "Employee"}
                </div>
              ) : (
                <select
                  value={focusedEmployee?.id || ""}
                  onChange={(e) => setFocusEmpId(e.target.value)}
                  className="h-8 px-3 min-w-0 max-w-full rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-bold text-slate-900"
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.empCode})
                    </option>
                  ))}
                </select>
              )}

              <div className="flex items-center gap-2">
                <label
                  htmlFor="my-attendance-month"
                  className="text-xs font-semibold uppercase text-slate-500"
                >
                  Month:
                </label>
                <input
                  id="my-attendance-month"
                  data-ro-keep="true"
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="h-8 px-3 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-900"
                />
              </div>
            </div>

            {focusedMonthlyRow && (
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700">
                  Present: {focusedMonthlyRow.metrics.presentDays}d
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700">
                  Late: {focusedMonthlyRow.metrics.lateDays}d
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700">
                  Hours: {focusedMonthlyRow.metrics.totalHours}h
                </span>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-slate-900 text-base">
                Attendance Log — {focusedEmployee?.name || user?.name || "Employee"} ({selectedMonth})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase text-slate-500">
                    <th className="py-3 px-5">Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Check-In</th>
                    <th className="py-3 px-4">Check-Out</th>
                    <th className="py-3 px-4">Hours Worked</th>
                    <th className="py-3 px-5">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {!focusedMonthlyRow ||
                  focusedMonthlyRow.records.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-10 text-center text-xs text-slate-500"
                      >
                        No attendance logs recorded for this month yet.
                      </td>
                    </tr>
                  ) : (
                    focusedMonthlyRow.records.map((rec) => (
                      <tr key={rec.date} className="hover:bg-slate-50/50">
                        <td className="py-3 px-5 font-medium text-slate-900">
                          {formatDate(rec.date)}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-lg text-xs font-semibold ${
                              STATUS_META[rec.status]?.cell || "bg-slate-100"
                            }`}
                          >
                            {STATUS_META[rec.status]?.label || rec.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {formatTime(rec.checkIn)}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {formatTime(rec.checkOut)}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold">
                          {rec.hoursWorked != null
                            ? formatHours(rec.hoursWorked)
                            : "—"}
                        </td>
                        <td className="py-3 px-5 text-xs text-slate-500">
                          {rec.notes || "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 4. MY LEAVE REQUESTS */}
      {activeTab === "my-leave-requests" && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold uppercase text-slate-500">
                Employee:
              </label>
              {isEmployeeRole ? (
                <div className="h-8 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-bold text-slate-900 inline-flex items-center whitespace-nowrap">
                  {focusedEmployee?.name
                    ? `${focusedEmployee.name} (${focusedEmployee.empCode})`
                    : user?.name || "Employee"}
                </div>
              ) : (
                <select
                  value={focusedEmployee?.id || ""}
                  onChange={(e) => setFocusEmpId(e.target.value)}
                  className="h-8 px-3 min-w-0 max-w-full rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-bold text-slate-900"
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.empCode})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {!isReadOnly && (
              <button
                type="button"
                onClick={() =>
                  openLeaveModal(
                    isEmployeeRole ? "CASUAL" : "FREE",
                    focusedEmployee?.id
                  )
                }
                className="h-8 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {isEmployeeRole ? "Apply Leave Request" : "Apply / Record Leave"}
                </span>
              </button>
            )}
          </div>

          {focusedEmployee && (
            <div className="space-y-3">
              {focusedEmployee.leaveUsage?.includeCasualAndSickInFreePool && (
                <div className="p-3 rounded-2xl bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <b>Unified Yearly Free Leave Pool Active:</b> Your{" "}
                    <b>{focusedFreeQuota}d/yr Allocated Free Leave</b>{" "}
                    (earned{" "}
                    <b>
                      {focusedEmployee.leaveUsage.freeEarnedPerMonth ?? 1}d/month
                    </b>{" "}
                    Jan–Dec) includes all <b>Casual</b> &amp; <b>Sick</b> leaves — using Casual or Sick deducts from this allocated Free Leave balance.
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-white border border-indigo-200 text-[11px] font-bold text-indigo-800">
                    Earned till Today:{" "}
                    {focusedEmployee.leaveUsage.earnedTillToday ??
                      focusedEmployee.leaveUsage.freeTotalEarnedToDate ??
                      0}
                    d / {focusedFreeQuota}d
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                {[
                  {
                    key: "FREE",
                    label: focusedEmployee.leaveUsage
                      ?.includeCasualAndSickInFreePool
                      ? "Free Leave (All-In-One Pool)"
                      : "Free Leave",
                    badge: "FL",
                    accent: "bg-teal-600 text-white",
                    border: "border-teal-200 bg-teal-50/40",
                    avail:
                      focusedEmployee.leaveUsage?.freeRemaining ??
                      focusedFreeQuota ??
                      0,
                    taken: focusedEmployee.leaveUsage?.freeUsed ?? 0,
                    quota: focusedFreeQuota ?? 0,
                    inUnifiedPool: false,
                  },
                  {
                    key: "CASUAL",
                    label: "Casual Leave",
                    badge: "CL",
                    accent: "bg-indigo-600 text-white",
                    border: "border-slate-200 bg-white",
                    avail:
                      focusedEmployee.leaveUsage?.casualRemaining ??
                      focusedCasualQuota ??
                      0,
                    taken: focusedEmployee.leaveUsage?.casualUsed ?? 0,
                    quota: focusedEmployee.leaveUsage
                      ?.includeCasualAndSickInFreePool
                      ? focusedFreeQuota ?? 0
                      : focusedCasualQuota ?? 0,
                    inUnifiedPool: Boolean(
                      focusedEmployee.leaveUsage?.includeCasualAndSickInFreePool
                    ),
                  },
                  {
                    key: "SICK",
                    label: "Sick Leave",
                    badge: "SL",
                    accent: "bg-cyan-600 text-white",
                    border: "border-slate-200 bg-white",
                    avail:
                      focusedEmployee.leaveUsage?.sickRemaining ??
                      focusedSickQuota ??
                      0,
                    taken: focusedEmployee.leaveUsage?.sickUsed ?? 0,
                    quota: focusedEmployee.leaveUsage
                      ?.includeCasualAndSickInFreePool
                      ? focusedFreeQuota ?? 0
                      : focusedSickQuota ?? 0,
                    inUnifiedPool: Boolean(
                      focusedEmployee.leaveUsage?.includeCasualAndSickInFreePool
                    ),
                  },
                ].map((card) => (
                  <div
                    key={card.key}
                    onClick={
                      isReadOnly
                        ? undefined
                        : () => openLeaveModal(card.key, focusedEmployee.id)
                    }
                    className={`p-4 rounded-2xl border ${card.border} ${
                      isReadOnly
                        ? ""
                        : "hover:shadow-xs transition cursor-pointer"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">
                        {card.label}
                      </span>
                      <span
                        className={`w-7 h-7 rounded-lg text-[11px] font-bold flex items-center justify-center ${card.accent}`}
                      >
                        {card.badge}
                      </span>
                    </div>
                    <div className="mt-2.5 flex items-baseline gap-1.5">
                      <span className="text-2xl font-extrabold text-slate-900">
                        {card.avail}
                      </span>
                      <span className="text-xs text-slate-500">
                        {card.inUnifiedPool
                          ? `shared pool (${card.quota}d/yr)`
                          : card.key === "FREE" &&
                            focusedEmployee.leaveUsage?.freeEffectiveMode &&
                            focusedEmployee.leaveUsage.freeEffectiveMode !==
                              "ANYTIME"
                          ? `avail now (${card.quota}d/yr)`
                          : `/ ${card.quota} Available`}
                      </span>
                    </div>
                    {card.key === "FREE" &&
                      focusedEmployee.leaveUsage?.freeModeSummary && (
                        <div className="mt-1 text-[10px] font-semibold text-teal-800 truncate">
                          {focusedEmployee.leaveUsage.freeModeSummary}
                        </div>
                      )}
                    {card.inUnifiedPool && (
                      <div className="mt-1 text-[10px] font-semibold text-indigo-700 truncate">
                        Included in {focusedFreeQuota}d Yearly Free Pool
                      </div>
                    )}
                    <div className="mt-2.5 space-y-1 text-[11px] text-slate-600 border-t border-slate-200/70 pt-2">
                      <div className="flex justify-between">
                        <span>
                          {card.inUnifiedPool
                            ? `Used as ${card.badge}:`
                            : "Total Taken:"}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {card.taken}d
                        </span>
                      </div>
                      {card.key === "FREE" &&
                        focusedEmployee.leaveUsage?.freeEffectiveMode &&
                        focusedEmployee.leaveUsage.freeEffectiveMode !==
                          "ANYTIME" && (
                          <div className="flex justify-between">
                            <span>Earned till Month:</span>
                            <span className="font-semibold text-teal-700">
                              {focusedEmployee.leaveUsage.freeTotalEarnedToDate ??
                                0}
                              d (+
                              {focusedEmployee.leaveUsage.freeEarnedThisMonth ??
                                0}
                              d new)
                            </span>
                          </div>
                        )}
                      <div className="flex justify-between">
                        <span>Carryforward:</span>
                        <span
                          className={`font-semibold ${
                            card.key === "FREE" &&
                            (focusedEmployee.leaveUsage?.freeCarriedForward ||
                              0) > 0
                              ? "text-emerald-700"
                              : ""
                          }`}
                        >
                          {card.key === "FREE"
                            ? `${
                                focusedEmployee.leaveUsage
                                  ?.freeCarriedForward ?? 0
                              }d`
                            : "0.0d"}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>
                          {card.key === "FREE" &&
                          focusedEmployee.leaveUsage?.freeEffectiveMode &&
                          focusedEmployee.leaveUsage.freeEffectiveMode !==
                            "ANYTIME"
                            ? "Next Credit:"
                            : "Next Reset:"}
                        </span>
                        <span>
                          {card.key === "FREE" &&
                          focusedEmployee.leaveUsage?.freeEffectiveMode &&
                          focusedEmployee.leaveUsage.freeEffectiveMode !==
                            "ANYTIME" &&
                          Number(selectedDate.slice(5, 7)) < 12
                            ? `01 ${new Date(
                                Number(selectedDate.slice(0, 4)),
                                Number(selectedDate.slice(5, 7)),
                                1
                              ).toLocaleDateString("en-US", {
                                month: "short",
                              })} ${selectedDate.slice(0, 4)}`
                            : `01 Jan ${Number(selectedDate.slice(0, 4)) + 1}`}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}

                {(() => {
                  const earnedRef =
                    focusedEmployee.leaveUsage?.earnedAsOfDate || todayISO();
                  const [erY, erM, erD] = earnedRef.split("-").map(Number);
                  const earnedMonthShort = new Date(
                    erY || 2026,
                    (erM || 1) - 1,
                    1
                  ).toLocaleDateString("en-US", { month: "short" });
                  const earnedDateLabel = new Date(
                    erY || 2026,
                    (erM || 1) - 1,
                    erD || 1
                  ).toLocaleDateString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  });
                  const earnedCount =
                    focusedEmployee.leaveUsage?.earnedTillToday ??
                    focusedEmployee.leaveUsage?.freeTotalEarnedToDate ??
                    0;
                  const earnedThisMo =
                    focusedEmployee.leaveUsage?.earnedThisMonthToday ??
                    focusedEmployee.leaveUsage?.freeEarnedThisMonth ??
                    0;
                  const earnedAvailToday =
                    focusedEmployee.leaveUsage?.earnedAvailableToday ??
                    focusedEmployee.leaveUsage?.freeRemaining ??
                    0;
                  const earnedUsedToday =
                    focusedEmployee.leaveUsage?.earnedUsedTillToday ??
                    focusedEmployee.leaveUsage?.freeUsed ??
                    0;
                  const earnedCarryToday =
                    focusedEmployee.leaveUsage?.earnedCarryForwardToday ??
                    focusedEmployee.leaveUsage?.freeCarriedForward ??
                    0;
                  const earnedFutureLeft =
                    focusedEmployee.leaveUsage?.earnedRemainingFutureThisYear ??
                    focusedEmployee.leaveUsage?.freeRemainingFutureToEarn ??
                    0;

                  return (
                    <div
                      onClick={
                        isReadOnly
                          ? undefined
                          : () => openLeaveModal("EARNED", focusedEmployee.id)
                      }
                      className={`p-4 rounded-2xl border border-violet-200 bg-violet-50/35 ${
                        isReadOnly
                          ? ""
                          : "hover:shadow-xs transition cursor-pointer"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">
                          Earned / Paid Leave
                        </span>
                        <span className="w-7 h-7 rounded-lg text-[11px] font-bold flex items-center justify-center bg-violet-600 text-white">
                          EL
                        </span>
                      </div>
                      <div className="mt-2.5 flex items-baseline gap-1.5 flex-wrap">
                        <span className="text-2xl font-extrabold text-violet-950">
                          {earnedCount}
                        </span>
                        <span className="text-xs font-medium text-slate-600">
                          earned till {earnedMonthShort} (of{" "}
                          {focusedFreeQuota}d/yr)
                        </span>
                      </div>
                      <div className="mt-1 text-[10px] font-semibold text-violet-700 truncate">
                        As of Today ({earnedDateLabel}) • +{earnedThisMo}d in{" "}
                        {earnedMonthShort}
                      </div>
                      <div className="mt-2.5 space-y-1 text-[11px] text-slate-600 border-t border-violet-200/70 pt-2">
                        <div className="flex justify-between">
                          <span>Available Today:</span>
                          <span className="font-bold text-violet-700">
                            {earnedAvailToday}d
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Used Till Today:</span>
                          <span className="font-semibold text-slate-900">
                            {earnedUsedToday}d
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Carryforward ({earnedMonthShort}):</span>
                          <span
                            className={`font-semibold ${
                              earnedCarryToday > 0
                                ? "text-emerald-700"
                                : "text-slate-700"
                            }`}
                          >
                            {earnedCarryToday}d
                          </span>
                        </div>
                        <div className="flex justify-between text-slate-400">
                          <span>Yet to Earn ({erY || 2026}):</span>
                          <span className="font-medium text-slate-500">
                            {earnedFutureLeft}d
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

              <div
                onClick={
                  !canAdminManage
                    ? undefined
                    : () => openLeaveModal("UNPAID", focusedEmployee.id)
                }
                className={`p-4 rounded-2xl bg-rose-50/50 border border-rose-200 ${
                  !canAdminManage ? "" : "hover:shadow-xs transition cursor-pointer"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-rose-900">
                    Unpaid / LOP
                  </span>
                  <span className="w-7 h-7 rounded-lg text-[11px] font-bold flex items-center justify-center bg-rose-600 text-white">
                    LOP
                  </span>
                </div>
                <div className="mt-2.5 flex items-baseline gap-1.5">
                  <span className="text-2xl font-extrabold text-rose-700">
                    {focusedEmployee.leaveUsage?.unpaidUsed ?? 0}
                  </span>
                  <span className="text-xs text-rose-700/80">days taken</span>
                </div>
                <div className="mt-2.5 space-y-1 text-[11px] text-rose-800 border-t border-rose-200/70 pt-2">
                  <div className="flex justify-between">
                    <span>Salary Cut YTD:</span>
                    <span className="font-bold">
                      ₹
                      {(
                        focusedEmployee.leaveUsage?.totalSalaryDeducted ?? 0
                      ).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                    </span>
                  </div>
                  {canAdminManage && (
                    <div className="text-[10px] text-rose-600">
                      Click card to record Unpaid Leave
                    </div>
                  )}
                </div>
              </div>
              </div>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="font-bold text-slate-900 text-base">
                Leave Requests — {focusedEmployee?.name || user?.name || "Employee"}
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase text-slate-500">
                    <th className="py-3 px-5 min-w-[140px] whitespace-nowrap">Leave Type</th>
                    <th className="py-3 px-4">Dates</th>
                    <th className="py-3 px-4">Days</th>
                    <th className="py-3 px-4">Salary Impact</th>
                    <th className="py-3 px-4">Reason / Rejection Note</th>
                    <th className="py-3 px-5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {focusedLeaves.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-10 text-center text-xs text-slate-500"
                      >
                        No leave requests found for this employee.
                      </td>
                    </tr>
                  ) : (
                    focusedLeaves.map((lv) => (
                      <tr key={lv.id}>
                        <td className="py-3.5 px-5 font-semibold min-w-[140px] whitespace-nowrap">
                          {(lv.paidPortionDays ?? 0) > 0 &&
                          (lv.unpaidPortionDays ?? 0) > 0 ? (
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 text-xs">
                                {lv.paidPortionDays}d{" "}
                                {lv.leaveType === "CASUAL"
                                  ? "Casual (Free Pool)"
                                  : lv.leaveType === "SICK"
                                  ? "Sick (Free Pool)"
                                  : "Free"}
                              </span>
                              <span className="text-slate-400 text-xs">+</span>
                              <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-800 border border-rose-200 text-xs">
                                {lv.unpaidPortionDays}d Unpaid
                              </span>
                            </div>
                          ) : (
                            LEAVE_LABELS[lv.leaveType] || lv.leaveType
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          {lv.startDate === lv.endDate
                            ? formatDate(lv.startDate)
                            : `${formatDate(lv.startDate)} → ${formatDate(
                                lv.endDate
                              )}`}
                        </td>
                        <td className="py-3.5 px-4 font-bold">
                          {lv.daysCount}d
                        </td>
                        <td className="py-3.5 px-4 text-xs font-bold text-rose-700">
                          {lv.deductSalary || lv.leaveType === "UNPAID"
                            ? `-₹${lv.deductionAmount}`
                            : "₹0 (No Cut)"}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 max-w-md">
                          {lv.reason ? (
                            <div>
                              <div
                                className={`whitespace-pre-wrap leading-relaxed ${
                                  !expandedReasonIds[lv.id] &&
                                  (lv.reason.length > 180 ||
                                    lv.reason.split("\n").length > 3)
                                    ? "line-clamp-3"
                                    : ""
                                }`}
                              >
                                {lv.reason}
                              </div>
                              {(lv.reason.length > 180 ||
                                lv.reason.split("\n").length > 3) && (
                                <button
                                  type="button"
                                  onClick={() => toggleExpandReason(lv.id)}
                                  className="mt-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline cursor-pointer"
                                >
                                  {expandedReasonIds[lv.id]
                                    ? "Show less"
                                    : "Read full note →"}
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                          {lv.rejectionReason && (
                            <div className="text-[11px] font-semibold text-rose-600 mt-1 whitespace-pre-wrap">
                              Rejected: {lv.rejectionReason}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-xs font-semibold">
                          {lv.status}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 5. COMPENSATORY LEAVE REQUESTS */}
      {activeTab === "comp-off" && (
        <HrRecordsManager
          moduleName="ATTENDANCE"
          category="COMP_OFF"
          hideImportExport={isEmployeeRole}
          createOnly={isEmployeeRole}
          heading="Compensatory Leave (Comp-Off) Requests"
          description={
            isEmployeeRole
              ? "Log compensatory leave requests for weekend or holiday work for Admin / Manager approval"
              : "Grant extra Free Leave days when employees work on weekends or public holidays (approving auto-increments Free Leave quota)"
          }
          addButtonLabel="Log Comp-Off Request"
          titleLabel="Holiday / Weekend Work Reason"
          subtitleLabel="Hours Worked & Remarks"
          amountLabel="Comp-Off Credit Days"
          amountSuffix=" days"
          dateLabel="Worked Date"
          statusOptions={["PENDING", "APPROVED", "REJECTED"]}
          defaultStatus="PENDING"
          enableApproveReject
          onChanged={loadEmployeesAndLeaves}
        />
      )}

      {/* 6. LEAVE REQUESTS (ALL + CLASH DETECTION + REJECTION REASON + EXPORT) */}
      {activeTab === "leave-requests" && (
        <div className="space-y-6">
          <LeaveExportPanel employees={employees} />

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden min-w-0 max-w-full">
            <div className="px-5 py-4 border-b border-slate-100 space-y-3">
              <div>
                <h2 className="font-bold text-slate-900 text-base">
                  All Leave Requests, Clash Detection & Approvals
                </h2>
                <p className="text-xs text-slate-500">
                  Highlights same-department date clashes, Sandwich vs
                  Just-Taken deductions & captures Rejection Reasons
                </p>
              </div>
              <MobileFilterBar
                activeFilterCount={leaveFilter !== "ALL" ? 1 : 0}
                searchSlot={
                  <div className="relative flex-1 min-w-0 sm:max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search employee or dept..."
                      value={leaveSearch}
                      onChange={(e) => setLeaveSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>
                }
                primaryActionSlot={
                  !isReadOnly ? (
                    <button
                      type="button"
                      onClick={() =>
                        openLeaveModal("CASUAL", focusedEmployee?.id)
                      }
                      className="h-8 px-3.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>
                        {isEmployeeRole ? "Apply Leave Request" : "Record Leave"}
                      </span>
                    </button>
                  ) : undefined
                }
              >
                {(
                  [
                    { id: "ALL", label: `All (${leaves.length})` },
                    {
                      id: "PENDING",
                      label: `Pending (${
                        leaves.filter((l) => l.status === "PENDING").length
                      })`,
                    },
                    {
                      id: "CLASHED",
                      label: `Clashed Leaves (${clashedLeavesCount})`,
                    },
                    {
                      id: "REJECTED",
                      label: `Rejected (${
                        leaves.filter((l) => l.status === "REJECTED").length
                      })`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setLeaveFilter(f.id)}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center whitespace-nowrap shrink-0 transition cursor-pointer ${
                      leaveFilter === f.id
                        ? f.id === "CLASHED"
                          ? "bg-amber-600 text-white"
                          : "bg-slate-900 text-white"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </MobileFilterBar>
            </div>

            <ScrollableTableWrapper>
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4 sticky left-0 z-20 bg-slate-50 border-r border-slate-200/60">
                      Employee
                    </th>
                    <th className="py-3 px-4 min-w-[140px] whitespace-nowrap">Leave Type</th>
                    <th className="py-3 px-4">Dates & Clash Check</th>
                    <th className="py-3 px-4">Days</th>
                    <th className="py-3 px-4">Salary Impact</th>
                    <th className="py-3 px-4">Reason / Rejection Note</th>
                    <th className="py-3 px-4">Status</th>
                    {canAdminManage && (
                      <th className="py-3 px-4 text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredAllLeaves.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-10 text-center text-slate-500 text-xs"
                      >
                        No leave applications match this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredAllLeaves.map((lv) => {
                      const isSalaryCut =
                        lv.deductSalary || lv.leaveType === "UNPAID";
                      const clashes = clashedLeaveMap[lv.id] || [];
                      return (
                        <tr
                          key={lv.id}
                          className={`hover:bg-slate-50/50 ${
                            clashes.length > 0 ? "bg-amber-50/30" : ""
                          }`}
                        >
                          <td className="py-3.5 px-4 sticky left-0 z-10 bg-white border-r border-slate-100">
                            <div className="font-semibold text-slate-900">
                              {lv.employee?.name}
                            </div>
                            <div className="text-xs text-slate-500">
                              {lv.employee?.empCode} • {lv.employee?.department}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 min-w-[140px] whitespace-nowrap">
                            {(lv.paidPortionDays ?? 0) > 0 &&
                            (lv.unpaidPortionDays ?? 0) > 0 ? (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="px-2 py-0.5 rounded-lg bg-teal-50 text-teal-800 border border-teal-200 text-xs font-semibold">
                                  {lv.paidPortionDays}d{" "}
                                  {lv.leaveType === "CASUAL"
                                    ? "Casual (Free Pool)"
                                    : lv.leaveType === "SICK"
                                    ? "Sick (Free Pool)"
                                    : "Free"}
                                </span>
                                <span className="text-slate-400 text-xs font-bold">
                                  +
                                </span>
                                <span className="px-2 py-0.5 rounded-lg bg-rose-50 text-rose-800 border border-rose-200 text-xs font-semibold">
                                  {lv.unpaidPortionDays}d Unpaid
                                </span>
                              </div>
                            ) : (
                              <span
                                className={`inline-block whitespace-nowrap px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                                  lv.leaveType === "FREE"
                                    ? "bg-teal-50 text-teal-800 border-teal-200"
                                    : lv.leaveType === "UNPAID"
                                    ? "bg-rose-50 text-rose-800 border-rose-200"
                                    : "bg-violet-50 text-violet-800 border-violet-200"
                                }`}
                              >
                                {LEAVE_LABELS[lv.leaveType] || lv.leaveType}
                                {lv.isHalfDay ? " (0.5d)" : ""}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                            <div>
                              {lv.startDate === lv.endDate
                                ? formatDate(lv.startDate)
                                : `${formatDate(lv.startDate)} → ${formatDate(
                                    lv.endDate
                                  )}`}
                            </div>
                            {clashes.length > 0 && (
                              <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                <AlertTriangle className="w-3 h-3" />
                                Clashes: {clashes.slice(0, 2).join(", ")}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-semibold">
                            <div>{lv.daysCount}d</div>
                            {(lv.sandwichDaysAdded ?? 0) > 0 && (
                              <span className="text-[10px] font-bold text-rose-600">
                                +{lv.sandwichDaysAdded}d Sandwich
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            {isSalaryCut ? (
                              <span className="text-xs font-bold text-rose-700">
                                -₹
                                {(lv.deductionAmount || 0).toLocaleString(
                                  "en-IN",
                                  { maximumFractionDigits: 2 }
                                )}
                              </span>
                            ) : (
                              <span className="text-xs font-medium text-emerald-700">
                                ₹0 (No Cut)
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600 max-w-md">
                            {lv.reason ? (
                              <div>
                                <div
                                  className={`whitespace-pre-wrap leading-relaxed ${
                                    !expandedReasonIds[lv.id] &&
                                    (lv.reason.length > 180 ||
                                      lv.reason.split("\n").length > 3)
                                      ? "line-clamp-3"
                                      : ""
                                  }`}
                                >
                                  {lv.reason}
                                </div>
                                {(lv.reason.length > 180 ||
                                  lv.reason.split("\n").length > 3) && (
                                  <button
                                    type="button"
                                    onClick={() => toggleExpandReason(lv.id)}
                                    className="mt-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline cursor-pointer"
                                  >
                                    {expandedReasonIds[lv.id]
                                      ? "Show less"
                                      : "Read full note →"}
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                            {lv.rejectionReason && (
                              <div className="text-[11px] font-semibold text-rose-600 mt-1 whitespace-pre-wrap">
                                Rejection Reason: {lv.rejectionReason}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                lv.status === "APPROVED"
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : lv.status === "REJECTED"
                                  ? "bg-rose-50 text-rose-700 border border-rose-200"
                                  : "bg-amber-50 text-amber-700 border border-amber-200"
                              }`}
                            >
                              {lv.status}
                            </span>
                          </td>
                          {canAdminManage && (
                            <td className="py-3.5 px-4">
                              <div className="flex items-center justify-end gap-1.5">
                                {lv.status !== "APPROVED" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleLeaveStatus(lv.id, "APPROVED")
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    Approve
                                  </button>
                                )}
                                {lv.status !== "REJECTED" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRejectModal({
                                        leaveId: lv.id,
                                        empName:
                                          lv.employee?.name || "Employee",
                                        reason: "",
                                      })
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Ban className="w-3.5 h-3.5" />
                                    Reject
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLeave(lv.id)}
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
            </ScrollableTableWrapper>
          </div>
        </div>
      )}

      {/* 7. LATE ARRIVAL & EARLY DEPARTURE */}
      {activeTab === "late-early" && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold uppercase text-slate-500">
                Month:
              </label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-bold"
              />
              <span className="text-xs text-amber-700 font-semibold bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                {lateEarlyEntries.length} Exception
                {lateEarlyEntries.length === 1 ? "" : "s"} Found
              </span>
            </div>

            {canAdminManage && (
              <button
                type="button"
                onClick={exportLateEarlyCSV}
                className="h-8 px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Exceptions CSV</span>
              </button>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <div>
                <h2 className="font-bold text-slate-900 text-base">
                  Late Arrival (&gt;09:15) & Early Departure (&lt;17:45) Log
                </h2>
                <p className="text-xs text-slate-500">
                  Automatically detected from daily check-in and check-out
                  timestamps
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase text-slate-500">
                    <th className="py-3 px-5">Date</th>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Check-In</th>
                    <th className="py-3 px-4">Check-Out</th>
                    <th className="py-3 px-4">Hours</th>
                    <th className="py-3 px-5">Flag</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingMonthly ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-10 text-center text-xs text-slate-500"
                      >
                        Scanning monthly timestamps...
                      </td>
                    </tr>
                  ) : lateEarlyEntries.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-10 text-center text-xs text-slate-500"
                      >
                        Zero late arrivals or early departures in{" "}
                        {selectedMonth}.
                      </td>
                    </tr>
                  ) : (
                    lateEarlyEntries.map((item, idx) => (
                      <tr
                        key={`${item.empCode}-${item.date}-${idx}`}
                        className="hover:bg-slate-50/50"
                      >
                        <td className="py-3.5 px-5 font-medium text-slate-900">
                          {formatDate(item.date)}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">
                            {item.name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {item.empCode} • {item.department}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono font-semibold text-amber-700">
                          {formatTime(item.checkIn)}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono">
                          {formatTime(item.checkOut)}
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          {item.hoursWorked != null
                            ? formatHours(item.hoursWorked)
                            : "—"}
                        </td>
                        <td className="py-3.5 px-5">
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
                            {item.flag}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 8. MONTHLY ATTENDANCE SUMMARY */}
      {activeTab === "monthly-summary" && (
        <div className="space-y-5 min-w-0 max-w-full">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Select Month:
              </label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="h-8 px-3 rounded-xl border border-slate-200 text-xs sm:text-sm font-semibold text-slate-900"
              />
            </div>

            {canAdminManage && (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={exportMonthlySummaryCSV}
                  className="h-8 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-2xs cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Export Monthly Matrix CSV</span>
                </button>
                <button
                  type="button"
                  onClick={exportDetailedLogsCSV}
                  className="h-8 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Export Check-In/Out CSV</span>
                </button>
              </div>
            )}
          </div>

          {monthlyBreakdown && (
            <div className="bg-indigo-50/60 rounded-2xl border border-indigo-200/80 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-indigo-800">
                  Auto-Calculated Monthly Working Days ({selectedMonth})
                </div>
                <div className="text-xs sm:text-sm font-semibold text-slate-800 mt-0.5">
                  {monthlyBreakdown.formulaDetailed}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-800">
                  Month: {monthlyBreakdown.totalCalendarDays}d
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white border border-amber-200 font-bold text-amber-800">
                  Weekly Offs: −{monthlyBreakdown.totalWeeklyOffDays}d (
                  {monthlyBreakdown.offDayCountsByDow
                    .map((o) => `${o.count} ${o.shortName}`)
                    .join(" + ") || "0"}
                  )
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white border border-pink-200 font-bold text-pink-800">
                  Holidays: −{monthlyBreakdown.effectivePublicHolidaysDeducted}d
                </span>
                <span className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-extrabold">
                  = {monthlyBreakdown.workingDaysInMonth} Working Days (
                  {monthlyBreakdown.monthlyWorkingHours}h)
                </span>
              </div>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden min-w-0 max-w-full">
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-slate-900 text-sm">
                Monthly Attendance Matrix ({selectedMonth})
                {monthlyBreakdown
                  ? ` — ${monthlyBreakdown.workingDaysInMonth} Working Days`
                  : ""}
              </h3>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                  P = Present
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                  L = Late
                </span>
                <span className="px-2 py-0.5 rounded bg-cyan-100 text-cyan-800 font-semibold">
                  HD = Half-Day
                </span>
                <span className="px-2 py-0.5 rounded bg-violet-100 text-violet-800 font-semibold">
                  LV = Leave
                </span>
                <span className="px-2 py-0.5 rounded bg-pink-100 text-pink-800 font-semibold">
                  H = Holiday
                </span>
                <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-semibold">
                  A = Absent
                </span>
              </div>
            </div>

            {loadingMonthly ? (
              <div className="p-12 text-center text-sm text-slate-500">
                Generating monthly summary...
              </div>
            ) : (
              <ScrollableTableWrapper className="max-w-full">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                      <th className="py-2.5 px-3 sticky left-0 bg-slate-50 z-20 min-w-[160px] border-r border-slate-200">
                        Employee
                      </th>
                      {Array.from({ length: daysInMonth }, (_, idx) => {
                        const day = idx + 1;
                        const [y, m] = selectedMonth.split("-").map(Number);
                        const dow = new Date(y, m - 1, day).getDay();
                        const dtKey = `${selectedMonth}-${String(day).padStart(
                          2,
                          "0"
                        )}`;
                        const isHol = Boolean(holidayMapByDate[dtKey]);
                        const isOff = !monthlyWorkingDays.includes(dow);
                        return (
                          <th
                            key={day}
                            className={`py-2 px-1.5 text-center min-w-[30px] ${
                              isHol
                                ? "bg-pink-50 text-pink-700"
                                : isOff
                                ? "bg-slate-100 text-slate-400"
                                : ""
                            }`}
                          >
                            {day}
                          </th>
                        );
                      })}
                      <th className="py-2.5 px-2 text-center border-l border-slate-200 text-emerald-700">
                        P
                      </th>
                      <th className="py-2.5 px-2 text-center text-violet-700">
                        LV
                      </th>
                      <th className="py-2.5 px-2 text-center text-rose-700">
                        LOP
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthlyRows.map((row) => (
                      <tr
                        key={row.employee.id}
                        className="hover:bg-slate-50/50"
                      >
                        <td className="py-2.5 px-3 sticky left-0 bg-white z-10 border-r border-slate-200">
                          <div className="font-semibold text-slate-900 truncate max-w-[150px]">
                            {row.employee.name}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {row.employee.empCode}
                          </div>
                        </td>
                        {Array.from({ length: daysInMonth }, (_, idx) => {
                          const day = idx + 1;
                          const dateKey = `${selectedMonth}-${String(
                            day
                          ).padStart(2, "0")}`;
                          const rec = row.byDate[dateKey];
                          const hol = holidayMapByDate[dateKey];
                          const [y, m] = selectedMonth.split("-").map(Number);
                          const dow = new Date(y, m - 1, day).getDay();
                          const isOff = !monthlyWorkingDays.includes(dow);

                          return (
                            <td
                              key={day}
                              className={`py-2 px-1 text-center ${
                                hol
                                  ? "bg-pink-50/60"
                                  : isOff
                                  ? "bg-slate-50"
                                  : ""
                              }`}
                            >
                              {rec ? (
                                <span
                                  className={`inline-block w-6 py-0.5 rounded text-[10px] ${
                                    STATUS_META[rec.status]?.cell ||
                                    "bg-slate-100"
                                  }`}
                                >
                                  {STATUS_META[rec.status]?.short || "?"}
                                </span>
                              ) : hol ? (
                                <span className="inline-block w-6 py-0.5 rounded text-[10px] bg-pink-100 text-pink-800 font-bold">
                                  H
                                </span>
                              ) : isOff ? (
                                <span className="text-[10px] text-slate-300">
                                  WO
                                </span>
                              ) : (
                                <span className="text-slate-300">·</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="py-2.5 px-2 text-center font-bold text-emerald-700 border-l border-slate-200">
                          {row.metrics.presentDays}
                        </td>
                        <td className="py-2.5 px-2 text-center font-semibold text-violet-700">
                          {row.metrics.leaveDays}
                        </td>
                        <td className="py-2.5 px-2 text-center font-bold text-rose-700">
                          {row.metrics.unpaidLeaveDays}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollableTableWrapper>
            )}
          </div>
        </div>
      )}

      {/* 9. TIME POLICIES */}
      {activeTab === "time-policies" && (
        <HrRecordsManager
          moduleName="ATTENDANCE"
          category="TIME_POLICY"
          subTabs={[
            {
              category: "TIME_POLICY",
              label: "Grace Time",
              heading: "Grace Time & Late / Early Thresholds",
              description:
                "Configure check-in grace minutes, early-departure tolerance & late penalty triggers",
              addButtonLabel: "Add Grace Time Rule",
              titleLabel: "Grace Policy Name",
              subtitleLabel:
                "Allowed Grace Minutes, Shift Applicability & LOP Rule",
              showEmployee: false,
              showDate: false,
              statusOptions: ["ACTIVE", "CLOSED"],
              defaultStatus: "ACTIVE",
            },
            {
              category: "VALIDATION_CONDITION",
              label: "Validation Condition",
              heading: "Attendance & Overtime Validation Conditions",
              description:
                "Define auto-approve vs manual HR validation thresholds for worked hours & minimum OT eligibility",
              addButtonLabel: "Add Validation Condition",
              titleLabel: "Condition Rule Name",
              subtitleLabel:
                "At Work Threshold, Minimum OT Minutes & Auto-Approve Cut-Off",
              showEmployee: false,
              showDate: false,
              statusOptions: ["ACTIVE", "CLOSED"],
              defaultStatus: "ACTIVE",
            },
          ]}
          heading="Attendance Time & Validation Policies"
          description="Configure Grace Time rules and Attendance / Overtime Validation Conditions"
          addButtonLabel="Add Time Policy"
          titleLabel="Policy Rule Name"
          subtitleLabel="Grace Minutes, Half-Day Hours & LOP Penalty Rule"
          showEmployee={false}
          showDate={false}
          statusOptions={["ACTIVE", "CLOSED"]}
          defaultStatus="ACTIVE"
        />
      )}

      {/* 10. CONFIGURATION */}
      {activeTab === "configuration" && (
        <HolidaySettingsPanel
          onPolicyChanged={() => {
            loadDaily(selectedDate);
            loadEmployeesAndLeaves();
            loadMonthly(selectedMonth);
          }}
        />
      )}

      {/* Modal: Reject Leave with Reason */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">
                Reject Leave — {rejectModal.empName}
              </h3>
              <button
                type="button"
                onClick={() => setRejectModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Rejection Reason *
                </label>
                <textarea
                  rows={3}
                  placeholder="e.g., Critical release sprint / Clashes with department leave schedule"
                  value={rejectModal.reason}
                  onChange={(e) =>
                    setRejectModal({ ...rejectModal, reason: e.target.value })
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleLeaveStatus(
                      rejectModal.leaveId,
                      "REJECTED",
                      rejectModal.reason.trim() || "Declined by HR/Manager"
                    )
                  }
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
                >
                  Confirm Reject
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Record / Apply Leave */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-slate-900">
                {isEmployeeRole
                  ? "Apply for Leave Request"
                  : "Record Leave (Free / Unpaid Salary-Cut / Quota)"}
              </h3>
              <button
                type="button"
                onClick={() => setShowLeaveModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCreateLeave}
              className="p-6 space-y-4 overflow-y-auto flex-1"
            >
              {leaveError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {leaveError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  Employee *
                </label>
                {isEmployeeRole ? (
                  <div className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-800">
                    {focusedEmployee
                      ? `${focusedEmployee.name} (${focusedEmployee.empCode})`
                      : user?.name || "My Profile"}
                  </div>
                ) : (
                  <select
                    required
                    value={leaveForm.employeeId}
                    onChange={(e) =>
                      setLeaveForm({ ...leaveForm, employeeId: e.target.value })
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                  >
                    <option value="">Select Employee</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.empCode}) — ₹
                        {(emp.monthlySalary || 0).toLocaleString("en-IN")}/mo
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    {isEmployeeRole ? "Leave Allocation" : "Leave Type *"}
                  </label>
                  {isEmployeeRole ? (
                    <div className="w-full px-3 py-2 rounded-xl border border-teal-200 bg-teal-50 text-teal-900 text-xs font-semibold">
                      Auto (Earned Free Balance → Unpaid)
                    </div>
                  ) : (
                    <select
                      value={leaveForm.leaveType}
                      onChange={(e) => {
                        const nextType = e.target.value;
                        setLeaveForm({
                          ...leaveForm,
                          leaveType: nextType,
                          leaveCategory:
                            nextType === "CASUAL" || nextType === "SICK"
                              ? nextType
                              : "FREE",
                          deductSalary: nextType === "UNPAID",
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium"
                    >
                      <option value="FREE">Free Leave (No Salary Cut)</option>
                      <option value="UNPAID">
                        Unpaid Leave (Deduct Salary)
                      </option>
                      <option value="AUTO">
                        Auto-Split (Free Balance → Excess Unpaid)
                      </option>
                      <option value="CASUAL">
                        {leaveModalPreview.unifiedPool
                          ? "Casual Leave (CL — From Free Pool)"
                          : "Casual Leave (CL)"}
                      </option>
                      <option value="SICK">
                        {leaveModalPreview.unifiedPool
                          ? "Sick Leave (SL — From Free Pool)"
                          : "Sick Leave (SL)"}
                      </option>
                      <option value="PAID">Paid Leave (PL)</option>
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Status
                  </label>
                  {isEmployeeRole ? (
                    <div className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold">
                      Pending Approval
                    </div>
                  ) : (
                    <select
                      value={leaveForm.status}
                      onChange={(e) =>
                        setLeaveForm({ ...leaveForm, status: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                    >
                      <option value="APPROVED">Approved</option>
                      <option value="PENDING">Pending Approval</option>
                    </select>
                  )}
                </div>
              </div>

              {isEmployeeRole && leaveModalPreview.unifiedPool && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-indigo-700 mb-1">
                    Leave Purpose (Deducted from Allocated {leaveModalPreview.yearlyQuota}d/Yr Free Pool)
                  </label>
                  <select
                    value={leaveForm.leaveCategory}
                    onChange={(e) =>
                      setLeaveForm({
                        ...leaveForm,
                        leaveCategory: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50/40 text-sm font-semibold text-slate-900"
                  >
                    <option value="CASUAL">
                      Casual Leave — Deducts from Earned Free Balance (Excess → Unpaid)
                    </option>
                    <option value="SICK">
                      Sick Leave — Deducts from Earned Free Balance (Excess → Unpaid)
                    </option>
                    <option value="FREE">
                      General / Earned Leave — Deducts from Earned Free Balance (Excess → Unpaid)
                    </option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={leaveForm.startDate}
                    onChange={(e) =>
                      setLeaveForm({
                        ...leaveForm,
                        startDate: e.target.value,
                        endDate:
                          leaveForm.endDate < e.target.value
                            ? e.target.value
                            : leaveForm.endDate,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    End Date *
                  </label>
                  <input
                    type="date"
                    required
                    disabled={leaveForm.isHalfDay}
                    value={
                      leaveForm.isHalfDay
                        ? leaveForm.startDate
                        : leaveForm.endDate
                    }
                    onChange={(e) =>
                      setLeaveForm({ ...leaveForm, endDate: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm disabled:opacity-50"
                  />
                </div>
              </div>

              {!isEmployeeRole && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Weekend / Holiday Deduction Rule
                  </label>
                  <select
                    disabled={leaveForm.isHalfDay}
                    value={leaveForm.deductMode}
                    onChange={(e) =>
                      setLeaveForm({ ...leaveForm, deductMode: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold disabled:opacity-50"
                  >
                    <option value="POLICY">Use Company Policy Default</option>
                    <option value="JUST_TAKEN">
                      Just Taken Leave Deduct (Exclude Weekly Offs & Holidays)
                    </option>
                    <option value="SANDWICH">
                      Sandwich Leave Deduct (Include Sandwiched Offs & Holidays)
                    </option>
                  </select>
                </div>
              )}

              <div className="flex flex-col gap-2 pt-1">
                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={leaveForm.isHalfDay}
                    onChange={(e) =>
                      setLeaveForm({
                        ...leaveForm,
                        isHalfDay: e.target.checked,
                      })
                    }
                    className="rounded border-slate-300"
                  />
                  <span>Half-Day Leave (0.5 day)</span>
                </label>

                {!isEmployeeRole && (
                  <label className="flex items-center gap-2 text-sm font-medium text-rose-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={leaveForm.deductSalary}
                      onChange={(e) =>
                        setLeaveForm({
                          ...leaveForm,
                          deductSalary: e.target.checked,
                        })
                      }
                      className="rounded border-rose-300"
                    />
                    <span>Deduct salary for this leave (Unpaid / LOP)</span>
                  </label>
                )}
              </div>

              {leaveModalPreview.isPoolEval && (
                <div className="p-3.5 rounded-xl bg-teal-50/80 border border-teal-200 text-xs text-teal-950 space-y-2">
                  <div className="flex items-center justify-between font-bold">
                    <span>
                      {leaveModalPreview.unifiedPool
                        ? "Available Earned Free Pool (Casual + Sick + Free):"
                        : "Available Free Leave (till Month):"}
                    </span>
                    <span className="text-sm text-teal-800">
                      {leaveModalPreview.freeMonthAvail}d available
                    </span>
                  </div>
                  <div className="text-[11px] text-teal-800/90 flex flex-wrap items-center justify-between gap-1">
                    <span>
                      Earned till Month:{" "}
                      <b>
                        {leaveModalPreview.earnedToDate}d /{" "}
                        {leaveModalPreview.yearlyQuota}d yr
                      </b>{" "}
                      (Carry: <b>{leaveModalPreview.freeMonthCarry}d</b> + New:{" "}
                      <b>{leaveModalPreview.freeMonthEarned}d</b>)
                    </span>
                    {leaveModalPreview.freeModeSummary && (
                      <span className="font-semibold">
                        ({leaveModalPreview.freeModeSummary})
                      </span>
                    )}
                  </div>
                  <div className="pt-2 border-t border-teal-200/80 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                    <div className="p-2 rounded-lg bg-white border border-slate-200">
                      <div className="text-slate-500">Requested</div>
                      <div className="font-extrabold text-slate-900 text-xs mt-0.5">
                        {leaveModalPreview.estDays}d
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-white border border-teal-200">
                      <div className="text-teal-700">
                        {leaveModalPreview.unifiedPool
                          ? "From Free Pool"
                          : "From Free Leave"}
                      </div>
                      <div className="font-extrabold text-teal-800 text-xs mt-0.5">
                        {leaveModalPreview.autoFreePortion}d
                      </div>
                    </div>
                    <div
                      className={`p-2 rounded-lg bg-white border ${
                        leaveModalPreview.autoUnpaidPortion > 0
                          ? "border-rose-200"
                          : "border-slate-200"
                      }`}
                    >
                      <div
                        className={
                          leaveModalPreview.autoUnpaidPortion > 0
                            ? "text-rose-700"
                            : "text-slate-500"
                        }
                      >
                        Unpaid Leave
                      </div>
                      <div
                        className={`font-extrabold text-xs mt-0.5 ${
                          leaveModalPreview.autoUnpaidPortion > 0
                            ? "text-rose-700"
                            : "text-slate-700"
                        }`}
                      >
                        {leaveModalPreview.autoUnpaidPortion}d
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {!isEmployeeRole && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
                    leaveForm.deductSalary ||
                    leaveModalPreview.estCut > 0
                      ? "bg-rose-50 border-rose-200 text-rose-800"
                      : "bg-teal-50 border-teal-200 text-teal-800"
                  }`}
                >
                  <span>
                    {leaveForm.deductSalary
                      ? `Salary Cut (~${leaveModalPreview.estDays}d):`
                      : leaveModalPreview.estCut > 0
                      ? `Auto Unpaid Portion Cut (~${leaveModalPreview.autoUnpaidPortion}d):`
                      : "Free / Paid Leave Impact:"}
                  </span>
                  <span className="font-bold text-sm">
                    {leaveForm.deductSalary || leaveModalPreview.estCut > 0
                      ? `- ₹${leaveModalPreview.estCut.toLocaleString("en-IN")}`
                      : "₹0 (No Salary Deduction)"}
                  </span>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Leave Reason / Application Note
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={insertLeaveMailDraftTemplate}
                      className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-semibold transition cursor-pointer"
                    >
                      + Insert Mail Draft Template
                    </button>
                    {leaveForm.reason && (
                      <button
                        type="button"
                        onClick={() =>
                          setLeaveForm({ ...leaveForm, reason: "" })
                        }
                        className="px-2 py-1 rounded-lg text-[11px] font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  rows={6}
                  placeholder={`Write your full leave reason or detailed mail-style note here...\n\nExample:\nDear Manager,\nI would like to request leave for personal/medical reasons. My current tasks are updated and handed over to my team...`}
                  value={leaveForm.reason}
                  onChange={(e) =>
                    setLeaveForm({ ...leaveForm, reason: e.target.value })
                  }
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 outline-none text-sm text-slate-800 leading-relaxed resize-y min-h-[150px]"
                />
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    Supports multiple paragraphs — press Enter for a new line.
                    Drag bottom-right corner to expand further.
                  </span>
                  <span>
                    {leaveForm.reason.trim()
                      ? `${
                          leaveForm.reason.trim().split(/\s+/).length
                        } words • ${leaveForm.reason.length} chars`
                      : "0 words"}
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLeaveModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLeave}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
                >
                  {savingLeave
                    ? "Submitting..."
                    : isEmployeeRole
                    ? "Submit Leave Request"
                    : "Save Leave Record"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AttendancePage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm text-slate-500">
            Loading attendance & leave workspace...
          </div>
        }
      >
        <AttendanceSectionContent />
      </Suspense>
    </AppShell>
  );
}
