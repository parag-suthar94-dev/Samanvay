"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useWorkspaceSession } from "@/components/AppShell";
import DateTimeFormatSettingsCard from "@/components/DateTimeFormatSettingsCard";
import ResponsiveModal from "@/components/ResponsiveModal";
import {
  HolidayIconBadge,
  HolidayIconPicker,
  notifyHolidayIconsUpdated,
} from "@/components/HolidayFestiveIcon";
import {
  getHolidayCategoryMeta,
  getHolidayTimingMeta,
  inferHolidayIconFromName,
  resolveHolidayOption,
  type HolidayQuickTemplate,
} from "@/lib/holiday-icons";
import { canWriteAllOnRoute } from "@/lib/rbac";
import {
  calculateMonthlyWorkingDaysBreakdown,
  currentMonthISO,
} from "@/lib/utils";
import {
  DEFAULT_FREE_LEAVE_CUSTOM_CONFIG,
  parseFreeLeaveCustomConfig,
  type FreeLeaveAccrualMode,
  type FreeLeaveCreditTiming,
  type FreeLeaveCustomConfig,
  type FreeLeaveMidYearJoinRule,
  type FreeLeaveProbationCondition,
} from "@/lib/free-leave-policy";
import {
  ArrowRight,
  Building2,
  CalendarHeart,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

interface Holiday {
  id: string;
  date: string;
  name: string;
  type: string;
  icon?: string | null;
  notes: string | null;
}

const WEEKDAYS = [
  { day: 1, short: "Mon", label: "Monday" },
  { day: 2, short: "Tue", label: "Tuesday" },
  { day: 3, short: "Wed", label: "Wednesday" },
  { day: 4, short: "Thu", label: "Thursday" },
  { day: 5, short: "Fri", label: "Friday" },
  { day: 6, short: "Sat", label: "Saturday" },
  { day: 0, short: "Sun", label: "Sunday" },
];

export default function HolidaySettingsPanel({
  onPolicyChanged,
}: {
  onPolicyChanged?: () => void;
}) {
  const { isFullAccess, currentRouteAccess, formatDate } =
    useWorkspaceSession();
  const isReadOnly = !isFullAccess && !canWriteAllOnRoute(currentRouteAccess);
  const [year, setYear] = useState<string>(() =>
    String(new Date().getFullYear())
  );
  const [companyName, setCompanyName] = useState(
    "Samanvay Unified Operations"
  );
  const [companyAddress, setCompanyAddress] = useState(
    "2nd Floor, Corporate Tech Park, Mumbai - 400001"
  );
  const [workingDays, setWorkingDays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [weeklyWorkingHours, setWeeklyWorkingHours] = useState<string>("48");
  const [applyWeeklyHoursToEmployees, setApplyWeeklyHoursToEmployees] =
    useState<boolean>(false);
  const [previewMonth, setPreviewMonth] = useState<string>(() =>
    currentMonthISO()
  );
  const [salaryDivisorMode, setSalaryDivisorMode] =
    useState<string>("WORKING_DAYS");

  // Free Leave Conditions
  const [defaultYearlyFreeLeave, setDefaultYearlyFreeLeave] = useState("12");
  const [applyFreeLeaveToAll, setApplyFreeLeaveToAll] = useState(false);
  const [maxFreeLeavePerMonth, setMaxFreeLeavePerMonth] = useState("2");
  const [maxConsecutiveFreeLeave, setMaxConsecutiveFreeLeave] = useState("3");
  const [freeLeaveAccrualMode, setFreeLeaveAccrualMode] =
    useState<FreeLeaveAccrualMode>("ANYTIME");
  const [probationDays, setProbationDays] = useState("90");
  const [allowHalfDayFreeLeave, setAllowHalfDayFreeLeave] = useState(true);
  const [excessFreeLeaveAction, setExcessFreeLeaveAction] =
    useState("AUTO_UNPAID");
  const [freeCustom, setFreeCustom] = useState<FreeLeaveCustomConfig>(
    DEFAULT_FREE_LEAVE_CUSTOM_CONFIG
  );

  // Sandwich Leave Policy
  const [leaveDeductMode, setLeaveDeductMode] = useState<
    "JUST_TAKEN" | "SANDWICH"
  >("JUST_TAKEN");
  const [sandwichScope, setSandwichScope] = useState("ALL_LEAVES");
  const [sandwichBridgeSeparate, setSandwichBridgeSeparate] = useState(true);
  const [autoSyncYearlyHolidays, setAutoSyncYearlyHolidays] = useState(true);

  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [loading, setLoading] = useState(true);

  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policySavedMsg, setPolicySavedMsg] = useState("");
  const [policyError, setPolicyError] = useState("");

  // New / Edit Holiday Form
  const [hDate, setHDate] = useState("");
  const [hName, setHName] = useState("");
  const [hType, setHType] = useState("PUBLIC");
  const [hIcon, setHIcon] = useState("diwali");
  const [hNotes, setHNotes] = useState("");
  const [manualIconChosen, setManualIconChosen] = useState(false);
  const [editingHolidayId, setEditingHolidayId] = useState<string | null>(null);
  const [showIconPicker, setShowIconPicker] = useState(false);
  const [savingHoliday, setSavingHoliday] = useState(false);
  const [holidayError, setHolidayError] = useState("");
  const [deleteTargetHoliday, setDeleteTargetHoliday] =
    useState<Holiday | null>(null);
  const [deletingHoliday, setDeletingHoliday] = useState(false);

  const hasLoadedOnceRef = React.useRef(false);
  const holidayFormRef = React.useRef<HTMLFormElement | null>(null);

  const loadSettings = useCallback(async (targetYear: string) => {
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }
    try {
      const [res, iconRes] = await Promise.all([
        fetch(`/api/attendance/settings?year=${targetYear}`),
        fetch("/api/attendance/holiday-icons", { cache: "no-store" }),
      ]);
      if (iconRes.ok) {
        const iconJson = await iconRes.json().catch(() => ({}));
        if (Array.isArray(iconJson.icons)) {
          notifyHolidayIconsUpdated(
            iconJson.icons,
            typeof iconJson.canManageIcons === "boolean"
              ? iconJson.canManageIcons
              : undefined
          );
        }
      }
      if (res.ok) {
        const data = await res.json();
        const p = data.policy;
        if (p) {
          if (p.companyName) setCompanyName(p.companyName);
          if (p.companyAddress !== undefined)
            setCompanyAddress(p.companyAddress);
          if (p.workingDaysArray) setWorkingDays(p.workingDaysArray);
          if (p.weeklyWorkingHours !== undefined && p.weeklyWorkingHours > 0) {
            setWeeklyWorkingHours(String(p.weeklyWorkingHours));
          } else if (p.workingDaysArray) {
            setWeeklyWorkingHours(String(p.workingDaysArray.length * 8));
          }
          if (p.salaryDivisorMode) setSalaryDivisorMode(p.salaryDivisorMode);
          if (p.defaultYearlyFreeLeave !== undefined)
            setDefaultYearlyFreeLeave(String(p.defaultYearlyFreeLeave));
          if (p.maxFreeLeavePerMonth !== undefined)
            setMaxFreeLeavePerMonth(String(p.maxFreeLeavePerMonth));
          if (p.maxConsecutiveFreeLeave !== undefined)
            setMaxConsecutiveFreeLeave(String(p.maxConsecutiveFreeLeave));
          const parsedFreeCfg = p.freeLeaveCustomConfig
            ? (p.freeLeaveCustomConfig as FreeLeaveCustomConfig)
            : parseFreeLeaveCustomConfig(p);
          setFreeCustom(parsedFreeCfg);
          setFreeLeaveAccrualMode(parsedFreeCfg.accrualMode);
          if (p.probationDays !== undefined)
            setProbationDays(String(p.probationDays));
          if (p.allowHalfDayFreeLeave !== undefined)
            setAllowHalfDayFreeLeave(Boolean(p.allowHalfDayFreeLeave));
          if (p.excessFreeLeaveAction)
            setExcessFreeLeaveAction(p.excessFreeLeaveAction);
          if (p.leaveDeductMode)
            setLeaveDeductMode(
              p.leaveDeductMode === "SANDWICH" ? "SANDWICH" : "JUST_TAKEN"
            );
          if (p.sandwichScope) setSandwichScope(p.sandwichScope);
          if (p.sandwichBridgeSeparate !== undefined)
            setSandwichBridgeSeparate(Boolean(p.sandwichBridgeSeparate));
          if (p.autoSyncYearlyHolidays !== undefined)
            setAutoSyncYearlyHolidays(Boolean(p.autoSyncYearlyHolidays));
        }
        setHolidays(data.holidays || []);
      }
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings(year);
    const onRefresh = () => {
      void loadSettings(year);
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [year, loadSettings]);

  function toggleDay(d: number) {
    setWorkingDays((prev) => {
      const prevCount = Math.max(1, prev.length);
      const curWeekly = Math.max(1, Number(weeklyWorkingHours || prevCount * 8));
      const perDay = curWeekly / prevCount;
      let next: number[];
      if (prev.includes(d)) {
        if (prev.length <= 1) return prev;
        next = prev.filter((x) => x !== d);
      } else {
        next = [...prev, d].sort();
      }
      const nextWeekly = Math.round(next.length * perDay * 100) / 100;
      setWeeklyWorkingHours(String(nextWeekly));
      return next;
    });
  }

  const previewBreakdown = useMemo(() => {
    const [py, pm] = previewMonth.split("-").map(Number);
    return calculateMonthlyWorkingDaysBreakdown({
      year: py || new Date().getFullYear(),
      monthNum: pm || new Date().getMonth() + 1,
      workingDays,
      holidays,
      weeklyWorkingHours: Number(weeklyWorkingHours || workingDays.length * 8),
    });
  }, [previewMonth, workingDays, holidays, weeklyWorkingHours]);

  async function handleSavePolicy() {
    setSavingPolicy(true);
    setPolicySavedMsg("");
    setPolicyError("");
    try {
      const res = await fetch("/api/attendance/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName,
          companyAddress,
          workingDays,
          weeklyWorkingHours: Math.max(1, Number(weeklyWorkingHours || 40)),
          applyWeeklyHoursToEmployees,
          salaryDivisorMode,
          defaultYearlyFreeLeave: Number(defaultYearlyFreeLeave),
          applyYearlyFreeLeaveToAll: applyFreeLeaveToAll,
          maxFreeLeavePerMonth: Number(maxFreeLeavePerMonth),
          maxConsecutiveFreeLeave: Number(maxConsecutiveFreeLeave),
          freeLeaveAccrualMode,
          probationDays: Number(probationDays),
          freeLeaveCustomConfig: {
            ...freeCustom,
            accrualMode: freeLeaveAccrualMode,
            carryForwardMonthly:
              freeLeaveAccrualMode === "EARNED_MONTHLY_LAPSE"
                ? false
                : freeLeaveAccrualMode === "EARNED_MONTHLY_CARRY"
                ? true
                : freeCustom.carryForwardMonthly,
            probationDays: Number(probationDays),
          },
          allowHalfDayFreeLeave,
          excessFreeLeaveAction,
          leaveDeductMode,
          sandwichScope,
          sandwichBridgeSeparate,
          autoSyncYearlyHolidays,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPolicyError(
          data.error || "Failed to save policy settings. Please try again."
        );
        return;
      }
      setApplyFreeLeaveToAll(false);
      setApplyWeeklyHoursToEmployees(false);
      if (res.status === 202 || data.pendingApproval) {
        setPolicySavedMsg(
          data.message ||
            "Policy update submitted for Admin/Manager approval. Showing last approved policy until approved."
        );
        await loadSettings(year);
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      } else {
        setPolicySavedMsg(
          "Company working days, Free Leave conditions & Sandwich Leave policy saved!"
        );
        setTimeout(() => setPolicySavedMsg(""), 3500);
      }
      onPolicyChanged?.();
    } catch {
      setPolicyError("Network error while saving policy settings.");
    } finally {
      setSavingPolicy(false);
    }
  }

  const declaredDateSet = useMemo(
    () => new Set(holidays.map((h) => h.date)),
    [holidays]
  );

  function resetHolidayForm() {
    setEditingHolidayId(null);
    setHDate("");
    setHName("");
    setHType("PUBLIC");
    setHIcon("diwali");
    setHNotes("");
    setManualIconChosen(false);
    setShowIconPicker(false);
    setHolidayError("");
  }

  function startEditHoliday(h: Holiday) {
    setEditingHolidayId(h.id);
    setHDate(h.date);
    setHName(h.name);
    setHType(h.type || "PUBLIC");
    setHIcon(resolveHolidayOption(h).id);
    setHNotes(h.notes || "");
    setManualIconChosen(true);
    setShowIconPicker(true);
    setHolidayError("");
    requestAnimationFrame(() => {
      holidayFormRef.current?.scrollIntoView({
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

  async function handleAddHoliday(e: React.FormEvent) {
    e.preventDefault();
    setHolidayError("");
    setSavingHoliday(true);
    try {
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
      const data = await res.json();
      if (!res.ok) {
        setHolidayError(data.error || "Failed to save holiday");
      } else {
        const addedYear = hDate.slice(0, 4);
        resetHolidayForm();
        if (res.status === 202 || data.pendingApproval) {
          setPolicySavedMsg(
            data.message ||
              "Holiday update submitted for Admin/Manager approval. Showing last approved holidays until approved."
          );
          window.dispatchEvent(new Event("opspulse:session-refresh"));
        }
        if (addedYear && addedYear !== year) {
          setYear(addedYear);
        } else {
          await loadSettings(year);
        }
        onPolicyChanged?.();
      }
    } catch {
      setHolidayError("Network error while saving holiday.");
    } finally {
      setSavingHoliday(false);
    }
  }

  async function handleDeleteHoliday(id: string) {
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
        setPolicySavedMsg(
          data.message ||
            "Holiday removal submitted for Admin/Manager approval. Showing last approved holidays until approved."
        );
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      }
      if (!res.ok) {
        setHolidayError(data.error || "Failed to remove holiday.");
        return;
      }
      if (editingHolidayId === id) {
        resetHolidayForm();
      }
      setDeleteTargetHoliday(null);
      await loadSettings(year);
      onPolicyChanged?.();
    } catch {
      setHolidayError("Network error while removing holiday.");
    } finally {
      setDeletingHoliday(false);
    }
  }

  async function handleToggleAutoRolloverSettings(nextEnabled: boolean) {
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
        setPolicySavedMsg(
          data.message ||
            "Auto-rollover toggle change submitted for Admin/Manager approval."
        );
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      } else if (!res.ok) {
        setAutoSyncYearlyHolidays(prev);
        setHolidayError(data.error || "Failed to update 1st Jan auto-rollover.");
      } else {
        setPolicySavedMsg(
          nextEnabled
            ? "1st January automatic next-year holiday grab enabled."
            : "1st January automatic next-year holiday grab paused."
        );
      }
    } catch {
      setAutoSyncYearlyHolidays(prev);
      setHolidayError("Network error updating 1st Jan auto-rollover setting.");
    }
  }

  function formatDayName(dateStr: string): string {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", {
      weekday: "long",
    });
  }

  return (
    <div className="space-y-6">
      {/* 0. Organization Date & Time Format */}
      <DateTimeFormatSettingsCard />

      {isReadOnly && (
        <div className="px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200/90 text-slate-700 text-xs font-medium flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-slate-500 shrink-0" />
          <span>
            <strong>Read-Only View:</strong> You can review leave deduction,
            free leave, and working-day policies below, but editing requires
            full write access.
          </span>
        </div>
      )}

      {/* 1. Sandwich Leave vs Just Taken Leave Policy */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-6 space-y-5">
        <div className="flex items-start gap-3 border-b border-slate-100 pb-4">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-slate-900 text-base">
              Leave Deduction Mode: Sandwich Leave vs Just Taken Leave
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose whether Weekly Offs & Yearly Holidays falling between leave
              days are counted & deducted (Sandwich Rule) or excluded (Just
              Taken Working Days).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => setLeaveDeductMode("JUST_TAKEN")}
            className={`text-left p-4 rounded-2xl border-2 transition cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed ${
              leaveDeductMode === "JUST_TAKEN"
                ? "border-indigo-600 bg-indigo-50/40"
                : "border-slate-200 hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 text-sm">
                Just Taken Leave Deduct (Working Days Only)
              </span>
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                  leaveDeductMode === "JUST_TAKEN"
                    ? "border-indigo-600 bg-indigo-600"
                    : "border-slate-300"
                }`}
              >
                {leaveDeductMode === "JUST_TAKEN" && (
                  <span className="w-1.5 h-1.5 rounded-full bg-white" />
                )}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Only actual scheduled working days are deducted. Example: Leave
              from Friday to Monday (with Sunday off) deducts <b>only 2 days</b>{" "}
              (Fri + Mon); Sunday remains free.
            </p>
          </button>

          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => setLeaveDeductMode("SANDWICH")}
            className={`text-left p-4 rounded-2xl border-2 transition cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed ${
              leaveDeductMode === "SANDWICH"
                ? "border-rose-600 bg-rose-50/40"
                : "border-slate-200 hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 text-sm">
                Sandwich Leave Deduct (Include Offs & Holidays)
              </span>
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                  leaveDeductMode === "SANDWICH"
                    ? "border-rose-600 bg-rose-600"
                    : "border-slate-300"
                }`}
              >
                {leaveDeductMode === "SANDWICH" && (
                  <span className="w-1.5 h-1.5 rounded-full bg-white" />
                )}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Weekly Offs & Holidays sandwiched between leave/absent days are{" "}
              <b>also counted & deducted</b>. Example: Leave on Friday & Monday
              around Sunday off deducts <b>3 days</b> (Fri + Sun + Mon).
            </p>
          </button>
        </div>

        {leaveDeductMode === "SANDWICH" && (
          <div className="p-4 rounded-xl bg-rose-50/50 border border-rose-200/80 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-rose-900 mb-1">
                Apply Sandwich Deduction To
              </label>
              <select
                disabled={isReadOnly}
                value={sandwichScope}
                onChange={(e) => setSandwichScope(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-rose-200 bg-white text-sm disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <option value="ALL_LEAVES">
                  All Leaves & Absences (Quota, Free & Unpaid)
                </option>
                <option value="UNPAID_AND_ABSENT_ONLY">
                  Unpaid Leaves (LOP) & Absences Only
                </option>
              </select>
            </div>
            <div className="flex items-center">
              <label className="flex items-start gap-2.5 text-xs text-rose-900 cursor-pointer pt-3">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={sandwichBridgeSeparate}
                  onChange={(e) => setSandwichBridgeSeparate(e.target.checked)}
                  className="mt-0.5 rounded border-rose-300 disabled:opacity-60"
                />
                <span>
                  <b>Bridge Separate Entries in Payroll:</b> Also deduct
                  intervening weekend/holiday if staff marks two separate
                  leaves/absences on Friday and Monday.
                </span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* 2. Per-Employee Yearly Total Free Leave & Custom Earned / Carry-Forward Conditions */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-base">
                Free Leave Custom Conditions — Earned Monthly, Carry-Forward & Usage Rules
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure how Free Leaves are earned (e.g. 1 leave per month carried forward so unused leaves accumulate 1 → 2 → 3...), monthly expiry, probation rules, and per-employee overrides.
              </p>
            </div>
          </div>
        </div>

        {/* Quick 1-Click Rule Presets */}
        <div className="p-3.5 rounded-2xl bg-teal-50/50 border border-teal-200/80 space-y-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-teal-900">
            <Sparkles className="w-3.5 h-3.5 text-teal-600" />
            <span>Quick Custom Condition Presets</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => {
                setFreeLeaveAccrualMode("EARNED_MONTHLY_CARRY");
                setDefaultYearlyFreeLeave("12");
                setMaxFreeLeavePerMonth("0");
                setMaxConsecutiveFreeLeave("0");
                setExcessFreeLeaveAction("AUTO_UNPAID");
                setFreeCustom((prev) => ({
                  ...prev,
                  accrualMode: "EARNED_MONTHLY_CARRY",
                  earnedPerMonth: 1,
                  deriveMonthlyFromYearlyQuota: true,
                  includeCasualAndSickInFreePool: false,
                  creditTiming: "START_OF_MONTH",
                  carryForwardMonthly: true,
                  maxAccumulatedBalance: 0,
                  midYearJoinRule: "FULL_YEAR_JAN",
                  probationCondition: "NONE",
                }));
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                freeLeaveAccrualMode === "EARNED_MONTHLY_CARRY" &&
                freeCustom.deriveMonthlyFromYearlyQuota &&
                !freeCustom.includeCasualAndSickInFreePool
                  ? "bg-teal-600 border-teal-600 text-white shadow-2xs"
                  : "bg-white border-teal-200 text-teal-900 hover:bg-teal-100/60"
              }`}
            >
              12/Yr Allocated → Earn 1/Mo (Jan–Dec + Carry Forward)
            </button>

            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => {
                setFreeLeaveAccrualMode("EARNED_MONTHLY_CARRY");
                setDefaultYearlyFreeLeave("12");
                setMaxFreeLeavePerMonth("0");
                setMaxConsecutiveFreeLeave("0");
                setExcessFreeLeaveAction("AUTO_UNPAID");
                setFreeCustom((prev) => ({
                  ...prev,
                  accrualMode: "EARNED_MONTHLY_CARRY",
                  earnedPerMonth: 1,
                  deriveMonthlyFromYearlyQuota: true,
                  includeCasualAndSickInFreePool: true,
                  creditTiming: "START_OF_MONTH",
                  carryForwardMonthly: true,
                  maxAccumulatedBalance: 0,
                  midYearJoinRule: "FULL_YEAR_JAN",
                  probationCondition: "NONE",
                }));
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                freeLeaveAccrualMode === "EARNED_MONTHLY_CARRY" &&
                freeCustom.includeCasualAndSickInFreePool
                  ? "bg-indigo-600 border-indigo-600 text-white shadow-2xs"
                  : "bg-white border-indigo-200 text-indigo-900 hover:bg-indigo-100/60"
              }`}
            >
              12/Yr All-In-One Pool (Includes Casual & Sick • Earn 1/Mo)
            </button>

            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => {
                setFreeLeaveAccrualMode("EARNED_MONTHLY_CARRY");
                setDefaultYearlyFreeLeave("12");
                setMaxFreeLeavePerMonth("0");
                setMaxConsecutiveFreeLeave("0");
                setFreeCustom((prev) => ({
                  ...prev,
                  accrualMode: "EARNED_MONTHLY_CARRY",
                  earnedPerMonth: 1,
                  deriveMonthlyFromYearlyQuota: false,
                  creditTiming: "START_OF_MONTH",
                  carryForwardMonthly: true,
                  maxAccumulatedBalance: 0,
                }));
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                freeLeaveAccrualMode === "EARNED_MONTHLY_CARRY" &&
                !freeCustom.deriveMonthlyFromYearlyQuota &&
                !freeCustom.includeCasualAndSickInFreePool &&
                freeCustom.earnedPerMonth === 1
                  ? "bg-teal-600 border-teal-600 text-white shadow-2xs"
                  : "bg-white border-teal-200 text-teal-900 hover:bg-teal-100/60"
              }`}
            >
              Earned 1/Mo + Carry Forward (Fixed Rate)
            </button>

            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => {
                setFreeLeaveAccrualMode("EARNED_MONTHLY_LAPSE");
                setDefaultYearlyFreeLeave("12");
                setMaxFreeLeavePerMonth("1");
                setFreeCustom((prev) => ({
                  ...prev,
                  accrualMode: "EARNED_MONTHLY_LAPSE",
                  earnedPerMonth: 1,
                  creditTiming: "START_OF_MONTH",
                  carryForwardMonthly: false,
                }));
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                freeLeaveAccrualMode === "EARNED_MONTHLY_LAPSE" &&
                freeCustom.earnedPerMonth === 1
                  ? "bg-teal-600 border-teal-600 text-white shadow-2xs"
                  : "bg-white border-teal-200 text-teal-900 hover:bg-teal-100/60"
              }`}
            >
              Earned 1/Mo — Monthly Reset (No Carry Forward)
            </button>

            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => {
                setFreeLeaveAccrualMode("EARNED_MONTHLY_CARRY");
                setDefaultYearlyFreeLeave("18");
                setMaxFreeLeavePerMonth("0");
                setFreeCustom((prev) => ({
                  ...prev,
                  accrualMode: "EARNED_MONTHLY_CARRY",
                  earnedPerMonth: 1.5,
                  creditTiming: "START_OF_MONTH",
                  carryForwardMonthly: true,
                  maxAccumulatedBalance: 0,
                }));
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                freeLeaveAccrualMode === "EARNED_MONTHLY_CARRY" &&
                freeCustom.earnedPerMonth === 1.5
                  ? "bg-teal-600 border-teal-600 text-white shadow-2xs"
                  : "bg-white border-teal-200 text-teal-900 hover:bg-teal-100/60"
              }`}
            >
              Earned 1.5/Mo + Carry Forward (18/Yr)
            </button>

            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => {
                setFreeLeaveAccrualMode("EARNED_BY_WORKDAYS");
                setDefaultYearlyFreeLeave("15");
                setMaxFreeLeavePerMonth("0");
                setFreeCustom((prev) => ({
                  ...prev,
                  accrualMode: "EARNED_BY_WORKDAYS",
                  workdaysPerEarnedLeave: 20,
                  earnedPerWorkdayMilestone: 1,
                  carryForwardMonthly: true,
                }));
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                freeLeaveAccrualMode === "EARNED_BY_WORKDAYS"
                  ? "bg-teal-600 border-teal-600 text-white shadow-2xs"
                  : "bg-white border-teal-200 text-teal-900 hover:bg-teal-100/60"
              }`}
            >
              1 Earned per 20 Present Days + Carry Forward
            </button>

            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => {
                setFreeLeaveAccrualMode("ANYTIME");
                setDefaultYearlyFreeLeave("12");
                setMaxFreeLeavePerMonth("2");
                setFreeCustom((prev) => ({
                  ...prev,
                  accrualMode: "ANYTIME",
                }));
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                freeLeaveAccrualMode === "ANYTIME"
                  ? "bg-teal-600 border-teal-600 text-white shadow-2xs"
                  : "bg-white border-teal-200 text-teal-900 hover:bg-teal-100/60"
              }`}
            >
              Upfront Full Yearly Quota (12/Yr)
            </button>
          </div>
        </div>

        {/* Accrual & Carry-Forward Mode Selector */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Free Leave Earning & Carry-Forward Condition Mode
            </label>
            <select
              disabled={isReadOnly}
              value={freeLeaveAccrualMode}
              onChange={(e) => {
                const nextMode = e.target.value as FreeLeaveAccrualMode;
                setFreeLeaveAccrualMode(nextMode);
                setFreeCustom((prev) => ({
                  ...prev,
                  accrualMode: nextMode,
                  carryForwardMonthly:
                    nextMode === "EARNED_MONTHLY_LAPSE"
                      ? false
                      : nextMode === "EARNED_MONTHLY_CARRY"
                      ? true
                      : prev.carryForwardMonthly,
                }));
                if (
                  nextMode === "EARNED_MONTHLY_CARRY" &&
                  Number(maxFreeLeavePerMonth) > 0 &&
                  Number(maxFreeLeavePerMonth) <= freeCustom.earnedPerMonth
                ) {
                  // Allow accumulated leaves to be used when carrying forward
                  setMaxFreeLeavePerMonth("0");
                }
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <option value="EARNED_MONTHLY_CARRY">
                Earned Monthly + Carry Forward Unused to Next Month (e.g. 1/mo → if unused becomes 2 next month, then 3...)
              </option>
              <option value="EARNED_MONTHLY_LAPSE">
                Earned Monthly — Use or Lose Each Month (Unused does NOT carry forward to next month)
              </option>
              <option value="EARNED_PERIODIC">
                Periodic Earned (Earn X Leaves Every N Months — e.g. Quarterly / Half-Yearly)
              </option>
              <option value="EARNED_BY_WORKDAYS">
                Attendance-Based Earned (Earn X Leaves per Y Working Days Present)
              </option>
              <option value="ANYTIME">
                Upfront Full Yearly Total Available Anytime
              </option>
            </select>
          </div>

          {/* Dedicated Options: Yearly Allocated Earned Monthly (Jan–Dec) & Unified Casual+Sick Pool */}
          <div className="md:col-span-2 grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div
              className={`p-4 rounded-2xl border transition space-y-2 ${
                freeCustom.deriveMonthlyFromYearlyQuota &&
                (freeLeaveAccrualMode === "EARNED_MONTHLY_CARRY" ||
                  freeLeaveAccrualMode === "EARNED_MONTHLY_LAPSE")
                  ? "bg-teal-50/70 border-teal-300"
                  : "bg-white border-slate-200/90"
              }`}
            >
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={
                    freeCustom.deriveMonthlyFromYearlyQuota &&
                    (freeLeaveAccrualMode === "EARNED_MONTHLY_CARRY" ||
                      freeLeaveAccrualMode === "EARNED_MONTHLY_LAPSE")
                  }
                  onChange={(e) => {
                    const checked = e.target.checked;
                    const yrNum = Math.max(0, Number(defaultYearlyFreeLeave) || 12);
                    const monthlyRate = Math.round((yrNum / 12) * 100) / 100;
                    if (checked) {
                      if (
                        freeLeaveAccrualMode !== "EARNED_MONTHLY_CARRY" &&
                        freeLeaveAccrualMode !== "EARNED_MONTHLY_LAPSE"
                      ) {
                        setFreeLeaveAccrualMode("EARNED_MONTHLY_CARRY");
                      }
                      setMaxFreeLeavePerMonth("0");
                      setMaxConsecutiveFreeLeave("0");
                      setExcessFreeLeaveAction("AUTO_UNPAID");
                    }
                    setFreeCustom((prev) => ({
                      ...prev,
                      accrualMode: checked
                        ? freeLeaveAccrualMode === "EARNED_MONTHLY_LAPSE"
                          ? "EARNED_MONTHLY_LAPSE"
                          : "EARNED_MONTHLY_CARRY"
                        : prev.accrualMode,
                      carryForwardMonthly: checked
                        ? freeLeaveAccrualMode !== "EARNED_MONTHLY_LAPSE"
                        : prev.carryForwardMonthly,
                      deriveMonthlyFromYearlyQuota: checked,
                      earnedPerMonth: checked ? monthlyRate : prev.earnedPerMonth,
                      midYearJoinRule: checked
                        ? "FULL_YEAR_JAN"
                        : prev.midYearJoinRule,
                    }));
                  }}
                  className="mt-0.5 rounded border-teal-400 text-teal-600"
                />
                <div className="space-y-1">
                  <div className="text-xs font-bold text-slate-900">
                    Yearly Allocated Free Leave Earned Monthly (Allocated ÷ 12 / month, Jan → Dec)
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Each employee earns <b>1/12th of their Yearly Allocated Free Leave</b> every month from Jan to Dec (e.g.{" "}
                    <b>{defaultYearlyFreeLeave || 12} allocated/yr → {Math.round(((Number(defaultYearlyFreeLeave) || 12) / 12) * 100) / 100}d/month</b>).
                    In <b>Jan</b> (1d earned): requesting 2d deducts <b>1d Free + 1d Unpaid</b>. If unused till <b>April</b> (4d earned): requesting 5d deducts <b>4d Free + 1d Unpaid</b>.
                  </p>
                </div>
              </label>
              {freeCustom.deriveMonthlyFromYearlyQuota &&
                (Number(maxFreeLeavePerMonth) > 0 ||
                  Number(maxConsecutiveFreeLeave) > 0) && (
                  <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5">
                    <span>
                      Monthly ({maxFreeLeavePerMonth}d) or consecutive ({maxConsecutiveFreeLeave}d) cap is active — set to <b>0</b> so employees can use full accumulated balance (e.g. 4d in April).
                    </span>
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => {
                        setMaxFreeLeavePerMonth("0");
                        setMaxConsecutiveFreeLeave("0");
                      }}
                      className="px-2 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold shrink-0 cursor-pointer"
                    >
                      Set Caps to 0
                    </button>
                  </div>
                )}
            </div>

            <div
              className={`p-4 rounded-2xl border transition space-y-2 ${
                freeCustom.includeCasualAndSickInFreePool
                  ? "bg-indigo-50/70 border-indigo-300"
                  : "bg-white border-slate-200/90"
              }`}
            >
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={freeCustom.includeCasualAndSickInFreePool}
                  onChange={(e) =>
                    setFreeCustom((prev) => ({
                      ...prev,
                      includeCasualAndSickInFreePool: e.target.checked,
                    }))
                  }
                  className="mt-0.5 rounded border-indigo-400 text-indigo-600"
                />
                <div className="space-y-1">
                  <div className="text-xs font-bold text-slate-900">
                    Allocated Yearly Free Leave Includes All Casual & Sick Leaves (Unified Pool)
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Single unified <b>{defaultYearlyFreeLeave || 12}/yr Free Leave balance</b> covering all <b>Casual</b> & <b>Sick</b> leaves.
                    Every month staff earn from their allocated {defaultYearlyFreeLeave || 12} leaves and can use earned balance as{" "}
                    <b>Casual</b> or <b>Sick</b> — in both cases it deducts from the same allocated {defaultYearlyFreeLeave || 12} Free Leave balance (excess → Unpaid).
                  </p>
                </div>
              </label>
            </div>
          </div>

          {/* Monthly Earned Settings */}
          {(freeLeaveAccrualMode === "EARNED_MONTHLY_CARRY" ||
            freeLeaveAccrualMode === "EARNED_MONTHLY_LAPSE") && (
            <div className="md:col-span-2 p-4 rounded-2xl bg-slate-50 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                  {freeCustom.deriveMonthlyFromYearlyQuota
                    ? "Auto Monthly Earned (Yearly ÷ 12)"
                    : "Earned Free Leaves Per Month"}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    step="0.25"
                    disabled={isReadOnly || freeCustom.deriveMonthlyFromYearlyQuota}
                    value={
                      freeCustom.deriveMonthlyFromYearlyQuota
                        ? Math.round(
                            ((Number(defaultYearlyFreeLeave) || 0) / 12) * 100
                          ) / 100
                        : freeCustom.earnedPerMonth
                    }
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value));
                      setFreeCustom((prev) => ({
                        ...prev,
                        earnedPerMonth: val,
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-teal-800 disabled:bg-teal-50/60 disabled:opacity-60"
                  />
                  {!freeCustom.deriveMonthlyFromYearlyQuota && (
                    <button
                      type="button"
                      disabled={isReadOnly}
                      title="Set Yearly Total = Earned Per Month × 12"
                      onClick={() =>
                        setDefaultYearlyFreeLeave(
                          String(
                            Math.round(freeCustom.earnedPerMonth * 12 * 100) /
                              100
                          )
                        )
                      }
                      className="px-2.5 py-2 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 disabled:opacity-60 disabled:cursor-not-allowed text-[11px] font-semibold text-teal-800 shrink-0 cursor-pointer"
                    >
                      ×12={Math.round(freeCustom.earnedPerMonth * 12 * 100) / 100}
                    </button>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {freeCustom.deriveMonthlyFromYearlyQuota ? (
                    <>
                      Auto: <b>{defaultYearlyFreeLeave || 0} ÷ 12</b> per month (uses each employee&apos;s assigned quota)
                    </>
                  ) : (
                    <>
                      e.g. <b>1</b> leave earned each month
                    </>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                  Monthly Credit Timing
                </label>
                <select
                  disabled={isReadOnly}
                  value={freeCustom.creditTiming}
                  onChange={(e) =>
                    setFreeCustom((prev) => ({
                      ...prev,
                      creditTiming: e.target.value as FreeLeaveCreditTiming,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold disabled:opacity-60"
                >
                  <option value="START_OF_MONTH">
                    1st of Every Month (Month 1 = {freeCustom.earnedPerMonth}d, Month 2 = {freeCustom.earnedPerMonth * 2}d...)
                  </option>
                  <option value="END_OF_MONTH">
                    After Completing Month (Month 1 = 0d, Month 2 = {freeCustom.earnedPerMonth}d...)
                  </option>
                </select>
                <div className="text-[11px] text-slate-500 mt-1">
                  When newly earned leave is credited
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                  Unused Monthly Carry-Forward
                </label>
                <select
                  disabled={isReadOnly}
                  value={
                    freeLeaveAccrualMode === "EARNED_MONTHLY_CARRY"
                      ? "CARRY"
                      : "LAPSE"
                  }
                  onChange={(e) => {
                    const carry = e.target.value === "CARRY";
                    const nextM: FreeLeaveAccrualMode = carry
                      ? "EARNED_MONTHLY_CARRY"
                      : "EARNED_MONTHLY_LAPSE";
                    setFreeLeaveAccrualMode(nextM);
                    setFreeCustom((prev) => ({
                      ...prev,
                      accrualMode: nextM,
                      carryForwardMonthly: carry,
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold disabled:opacity-60"
                >
                  <option value="CARRY">
                    Carry Forward to Next Month (Accumulate)
                  </option>
                  <option value="LAPSE">
                    Expire at Month End (Do Not Carry Forward)
                  </option>
                </select>
                <div className="text-[11px] text-slate-500 mt-1">
                  {freeLeaveAccrualMode === "EARNED_MONTHLY_CARRY"
                    ? "Unused balance rolls into next month"
                    : "Unused balance resets each month"}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                  Max Accumulated Balance Cap
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  disabled={
                    isReadOnly || freeLeaveAccrualMode === "EARNED_MONTHLY_LAPSE"
                  }
                  value={freeCustom.maxAccumulatedBalance}
                  onChange={(e) =>
                    setFreeCustom((prev) => ({
                      ...prev,
                      maxAccumulatedBalance: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold disabled:opacity-50"
                />
                <div className="text-[11px] text-slate-500 mt-1">
                  0 = Unlimited accumulation (up to {defaultYearlyFreeLeave}d/yr)
                </div>
              </div>
            </div>
          )}

          {/* Periodic Earned Settings */}
          {freeLeaveAccrualMode === "EARNED_PERIODIC" && (
            <div className="md:col-span-2 p-4 rounded-2xl bg-slate-50 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                  Leaves Earned Per Period
                </label>
                <input
                  type="number"
                  min="0.5"
                  step="0.5"
                  disabled={isReadOnly}
                  value={freeCustom.earnedPerPeriod}
                  onChange={(e) =>
                    setFreeCustom((prev) => ({
                      ...prev,
                      earnedPerPeriod: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-teal-800 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                  Every N Months
                </label>
                <select
                  disabled={isReadOnly}
                  value={freeCustom.accrualIntervalMonths}
                  onChange={(e) =>
                    setFreeCustom((prev) => ({
                      ...prev,
                      accrualIntervalMonths: Number(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold disabled:opacity-60"
                >
                  <option value={2}>Every 2 Months (Bi-Monthly)</option>
                  <option value={3}>Every 3 Months (Quarterly)</option>
                  <option value={4}>Every 4 Months</option>
                  <option value={6}>Every 6 Months (Half-Yearly)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                  Carry Forward Unused
                </label>
                <select
                  disabled={isReadOnly}
                  value={freeCustom.carryForwardMonthly ? "YES" : "NO"}
                  onChange={(e) =>
                    setFreeCustom((prev) => ({
                      ...prev,
                      carryForwardMonthly: e.target.value === "YES",
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold disabled:opacity-60"
                >
                  <option value="YES">Carry Forward Across Periods</option>
                  <option value="NO">Expire Unused at Period End</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                  Max Accumulated Balance
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  disabled={isReadOnly}
                  value={freeCustom.maxAccumulatedBalance}
                  onChange={(e) =>
                    setFreeCustom((prev) => ({
                      ...prev,
                      maxAccumulatedBalance: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold disabled:opacity-60"
                />
              </div>
            </div>
          )}

          {/* Attendance-Based Earned Settings */}
          {freeLeaveAccrualMode === "EARNED_BY_WORKDAYS" && (
            <div className="md:col-span-2 p-4 rounded-2xl bg-slate-50 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                  Free Leaves Earned
                </label>
                <input
                  type="number"
                  min="0.5"
                  step="0.5"
                  disabled={isReadOnly}
                  value={freeCustom.earnedPerWorkdayMilestone}
                  onChange={(e) =>
                    setFreeCustom((prev) => ({
                      ...prev,
                      earnedPerWorkdayMilestone: Math.max(
                        0.5,
                        Number(e.target.value)
                      ),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold text-teal-800 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                  For Every N Present Working Days
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  disabled={isReadOnly}
                  value={freeCustom.workdaysPerEarnedLeave}
                  onChange={(e) =>
                    setFreeCustom((prev) => ({
                      ...prev,
                      workdaysPerEarnedLeave: Math.max(
                        1,
                        Math.round(Number(e.target.value))
                      ),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold disabled:opacity-60"
                />
                <div className="text-[11px] text-slate-500 mt-1">
                  Unused earned days carry forward month-to-month
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1">
                  Max Accumulated Balance Cap
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  disabled={isReadOnly}
                  value={freeCustom.maxAccumulatedBalance}
                  onChange={(e) =>
                    setFreeCustom((prev) => ({
                      ...prev,
                      maxAccumulatedBalance: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold disabled:opacity-60"
                />
                <div className="text-[11px] text-slate-500 mt-1">
                  0 = Up to Yearly Total
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Live Month-by-Month Progression Preview */}
        {(freeLeaveAccrualMode === "EARNED_MONTHLY_CARRY" ||
          freeLeaveAccrualMode === "EARNED_MONTHLY_LAPSE") && (
          <div className="p-4 rounded-2xl bg-gradient-to-r from-teal-50/80 via-emerald-50/50 to-indigo-50/50 border border-teal-200/80 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-teal-950 flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 text-teal-600" />
                <span>
                  Live Month-by-Month Simulation (If Employee Does Not Use Leave):
                </span>
              </div>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white border border-teal-200 text-teal-800">
                {freeLeaveAccrualMode === "EARNED_MONTHLY_CARRY"
                  ? `Unused carries forward each month (up to ${defaultYearlyFreeLeave}d/yr)`
                  : "Unused expires at end of each month"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {[1, 2, 3, 4, 5, 6].map((m) => {
                const rate = freeCustom.earnedPerMonth || 0;
                const yrMax = Math.max(0, Number(defaultYearlyFreeLeave) || 0);
                const rawM =
                  freeCustom.creditTiming === "END_OF_MONTH"
                    ? Math.max(0, (m - 1) * rate)
                    : m * rate;
                let avail =
                  freeLeaveAccrualMode === "EARNED_MONTHLY_CARRY"
                    ? yrMax > 0
                      ? Math.min(rawM, yrMax)
                      : rawM
                    : freeCustom.creditTiming === "END_OF_MONTH"
                    ? m > 1
                      ? rate
                      : 0
                    : rate;
                if (freeCustom.maxAccumulatedBalance > 0) {
                  avail = Math.min(avail, freeCustom.maxAccumulatedBalance);
                }
                const carried =
                  freeLeaveAccrualMode === "EARNED_MONTHLY_CARRY"
                    ? Math.max(
                        0,
                        Math.round(
                          (avail -
                            (freeCustom.creditTiming === "END_OF_MONTH" &&
                            m === 1
                              ? 0
                              : rate)) *
                            100
                        ) / 100
                      )
                    : 0;
                return (
                  <React.Fragment key={m}>
                    <div className="px-3 py-2 rounded-xl bg-white border border-teal-200/80 shadow-2xs min-w-[108px]">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Month {m}
                      </div>
                      <div className="text-sm font-extrabold text-teal-800 mt-0.5">
                        {avail}d avail
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {carried > 0
                          ? `${carried}d carry + ${rate}d new`
                          : `+${
                              freeCustom.creditTiming === "END_OF_MONTH" &&
                              m === 1
                                ? 0
                                : rate
                            }d earned`}
                      </div>
                    </div>
                    {m < 6 && (
                      <ArrowRight className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            <p className="text-[11px] text-teal-900/90 leading-relaxed">
              {freeLeaveAccrualMode === "EARNED_MONTHLY_CARRY" ? (
                <>
                  <b>How it works:</b> Employee earns{" "}
                  <b>{freeCustom.earnedPerMonth}d</b> in Month 1 — if used,{" "}
                  <b>0d</b> carries forward and Month 2 gets{" "}
                  <b>{freeCustom.earnedPerMonth}d</b> fresh; if <b>not used</b>,
                  it carries forward so Month 2 has{" "}
                  <b>{freeCustom.earnedPerMonth * 2}d</b>, Month 3 has{" "}
                  <b>{freeCustom.earnedPerMonth * 3}d</b>, and so on!
                </>
              ) : (
                <>
                  <b>How it works:</b> Employee earns{" "}
                  <b>{freeCustom.earnedPerMonth}d</b> each month — if unused in
                  Month 1, it expires at month-end and Month 2 starts with{" "}
                  <b>{freeCustom.earnedPerMonth}d</b>.
                </>
              )}
            </p>
          </div>
        )}

        {/* Yearly Cap, Monthly Usage Cap, Join Rule, Probation, Year-End Rollover & Excess Rules */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Default Yearly Max Free Leave (Days/Yr)
            </label>
            <input
              type="number"
              min="0"
              step="0.5"
              disabled={isReadOnly}
              value={defaultYearlyFreeLeave}
              onChange={(e) => {
                const val = e.target.value;
                setDefaultYearlyFreeLeave(val);
                if (freeCustom.deriveMonthlyFromYearlyQuota) {
                  const monthly =
                    Math.round((Math.max(0, Number(val) || 0) / 12) * 100) /
                    100;
                  setFreeCustom((prev) => ({
                    ...prev,
                    earnedPerMonth: monthly,
                  }));
                }
              }}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-semibold disabled:opacity-60"
            />
            <label className="flex items-center gap-2 text-xs text-teal-700 font-medium mt-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={applyFreeLeaveToAll}
                onChange={(e) => setApplyFreeLeaveToAll(e.target.checked)}
                className="rounded border-slate-300 disabled:opacity-60"
              />
              <span>Apply this yearly total to all existing employees</span>
            </label>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Max Usable in Single Month (0 = Full Balance)
            </label>
            <input
              type="number"
              min="0"
              step="0.5"
              disabled={isReadOnly}
              value={maxFreeLeavePerMonth}
              onChange={(e) => setMaxFreeLeavePerMonth(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-semibold disabled:opacity-60"
            />
            <div className="text-[11px] text-slate-500 mt-1">
              {Number(maxFreeLeavePerMonth) === 0
                ? "0 = Staff can use all carried-forward + earned leaves"
                : `Caps usage at ${maxFreeLeavePerMonth}d in one calendar month`}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Max Consecutive Free Leave Days
            </label>
            <input
              type="number"
              min="0"
              step="0.5"
              disabled={isReadOnly}
              value={maxConsecutiveFreeLeave}
              onChange={(e) => setMaxConsecutiveFreeLeave(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-semibold disabled:opacity-60"
            />
            <div className="text-[11px] text-slate-500 mt-1">
              Max days allowed in a single stretch (0 = unlimited)
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Mid-Year Joiner Earning Rule
            </label>
            <select
              disabled={isReadOnly}
              value={freeCustom.midYearJoinRule}
              onChange={(e) =>
                setFreeCustom((prev) => ({
                  ...prev,
                  midYearJoinRule: e.target.value as FreeLeaveMidYearJoinRule,
                }))
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold disabled:opacity-60"
            >
              <option value="FROM_JOIN_MONTH">
                Earn Starting from Join Month (Full Join Month)
              </option>
              <option value="HALF_AFTER_15TH">
                Half Credit in Join Month if Joined After 15th
              </option>
              <option value="NEXT_MONTH_AFTER_15TH">
                Start Next Month if Joined After 15th
              </option>
              <option value="FULL_YEAR_JAN">
                Count Full Year from January
              </option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Probation Eligibility Condition
            </label>
            <select
              disabled={isReadOnly}
              value={freeCustom.probationCondition}
              onChange={(e) =>
                setFreeCustom((prev) => ({
                  ...prev,
                  probationCondition:
                    e.target.value as FreeLeaveProbationCondition,
                }))
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold disabled:opacity-60"
            >
              <option value="NONE">No Probation Lock (Eligible Immediately)</option>
              <option value="LOCK_USAGE_ACCRUE">
                Earn & Carry Forward During Probation — Unlock Usage After Probation
              </option>
              <option value="START_AFTER_PROBATION">
                Start Earning Only After Completing Probation
              </option>
            </select>
          </div>

          {freeCustom.probationCondition !== "NONE" && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Probation Period (Days from Joining)
              </label>
              <input
                type="number"
                min="0"
                disabled={isReadOnly}
                value={probationDays}
                onChange={(e) => setProbationDays(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-semibold disabled:opacity-60"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Year-End Carry-Forward (Dec → Jan)
            </label>
            <div className="flex items-center gap-2">
              <select
                disabled={isReadOnly}
                value={freeCustom.carryForwardYearEnd ? "CARRY_YEAR" : "RESET_JAN"}
                onChange={(e) =>
                  setFreeCustom((prev) => ({
                    ...prev,
                    carryForwardYearEnd: e.target.value === "CARRY_YEAR",
                  }))
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold disabled:opacity-60"
              >
                <option value="RESET_JAN">Reset Unused Balance on Jan 1</option>
                <option value="CARRY_YEAR">
                  Carry Forward Unused to Next Year
                </option>
              </select>
              {freeCustom.carryForwardYearEnd && (
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  disabled={isReadOnly}
                  title="Max Year-End Rollover Days (0 = Carry All Unused)"
                  placeholder="Max (0=All)"
                  value={freeCustom.maxYearEndCarryForward}
                  onChange={(e) =>
                    setFreeCustom((prev) => ({
                      ...prev,
                      maxYearEndCarryForward: Math.max(
                        0,
                        Number(e.target.value)
                      ),
                    }))
                  }
                  className="w-24 px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold shrink-0 disabled:opacity-60"
                />
              )}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {freeCustom.carryForwardYearEnd
                ? freeCustom.maxYearEndCarryForward > 0
                  ? `Rolls over up to ${freeCustom.maxYearEndCarryForward}d into Jan`
                  : "Rolls over all unused Free Leaves into Jan"
                : "Monthly carry-forward applies within Jan–Dec; resets Jan 1"}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Min Advance Notice Days (Self-Service)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              disabled={isReadOnly}
              value={freeCustom.minAdvanceNoticeDays}
              onChange={(e) =>
                setFreeCustom((prev) => ({
                  ...prev,
                  minAdvanceNoticeDays: Math.max(
                    0,
                    Math.round(Number(e.target.value))
                  ),
                }))
              }
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-semibold disabled:opacity-60"
            />
            <div className="text-[11px] text-slate-500 mt-1">
              0 = Same-day / emergency Free Leave allowed
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              When Free Leave Balance / Condition Exceeded
            </label>
            <select
              disabled={isReadOnly}
              value={excessFreeLeaveAction}
              onChange={(e) => setExcessFreeLeaveAction(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold disabled:opacity-60"
            >
              <option value="AUTO_UNPAID">
                Auto-Convert Excess Days to Unpaid Leave (Deduct Salary)
              </option>
              <option value="BLOCK">
                Block Request & Show Policy Violation Message
              </option>
            </select>
          </div>

          <div className="flex items-center pt-4">
            <label className="flex items-center gap-2 text-sm text-slate-700 font-medium cursor-pointer">
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={allowHalfDayFreeLeave}
                onChange={(e) => setAllowHalfDayFreeLeave(e.target.checked)}
                className="rounded border-slate-300 disabled:opacity-60"
              />
              <span>Allow Half-Day (0.5d) Free Leave</span>
            </label>
          </div>
        </div>
      </div>

      {/* 3. Weekly Working Hours, Working Days, Auto Monthly Working Days & Salary Divisor */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Settings2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-base">
                Weekly Working Hours, Working Days & Auto Monthly Working Days
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Monthly working days calculate automatically by subtracting all
                non-working weekdays (e.g., Saturdays & Sundays) and declared
                Public Holidays from total month days.
              </p>
            </div>
          </div>

          {!isReadOnly && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setWorkingDays([1, 2, 3, 4, 5]);
                  setWeeklyWorkingHours("40");
                }}
                className="h-8 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
              >
                Mon–Fri (5d • 40h/wk)
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorkingDays([1, 2, 3, 4, 5]);
                  setWeeklyWorkingHours("45");
                }}
                className="h-8 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
              >
                Mon–Fri (5d • 45h/wk)
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorkingDays([1, 2, 3, 4, 5, 6]);
                  setWeeklyWorkingHours("48");
                }}
                className="h-8 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
              >
                Mon–Sat (6d • 48h/wk)
              </button>
            </div>
          )}
        </div>

        {/* Weekly Working Hours & Daily Hours Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Weekly Working Hours (hrs / week)
            </label>
            <input
              type="number"
              min="1"
              max="168"
              step="0.5"
              disabled={isReadOnly}
              value={weeklyWorkingHours}
              onChange={(e) => setWeeklyWorkingHours(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 disabled:opacity-60"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Total weekly hours across {workingDays.length} active working{" "}
              {workingDays.length === 1 ? "day" : "days"}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Standard Hours / Working Day
            </label>
            <input
              type="number"
              min="0.5"
              max="24"
              step="0.5"
              disabled={isReadOnly}
              value={previewBreakdown.dailyWorkingHours}
              onChange={(e) => {
                const daily = Math.max(0.5, Number(e.target.value || 8));
                setWeeklyWorkingHours(
                  String(Math.round(daily * workingDays.length * 100) / 100)
                );
              }}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 disabled:opacity-60"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Auto-linked: {previewBreakdown.dailyWorkingHours}h/day ×{" "}
              {workingDays.length}d = {previewBreakdown.weeklyWorkingHours}h/week
            </p>
          </div>

          <div className="flex flex-col justify-center">
            {!isReadOnly && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyWeeklyHoursToEmployees}
                  onChange={(e) =>
                    setApplyWeeklyHoursToEmployees(e.target.checked)
                  }
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  Also sync{" "}
                  <b>{previewBreakdown.dailyWorkingHours} hrs/day</b> as standard
                  shift hours for all active employees on save
                </span>
              </label>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2.5">
            Weekly Working Days ({workingDays.length} working{" "}
            {workingDays.length === 1 ? "day" : "days"}/week •{" "}
            {7 - workingDays.length} weekly{" "}
            {7 - workingDays.length === 1 ? "off" : "offs"})
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {WEEKDAYS.map((w) => {
              const active = workingDays.includes(w.day);
              return (
                <button
                  key={w.day}
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => toggleDay(w.day)}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer disabled:opacity-70 ${
                    active
                      ? "bg-indigo-600 border-indigo-600 text-white shadow-xs"
                      : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100"
                  }`}
                >
                  <div className="text-xs font-bold">{w.label}</div>
                  <div
                    className={`text-[11px] mt-0.5 ${
                      active ? "text-indigo-100" : "text-slate-400"
                    }`}
                  >
                    {active
                      ? `Work (${previewBreakdown.dailyWorkingHours}h)`
                      : "Weekly Off"}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Auto Monthly Working Days Formula Card */}
        <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-800">
                Auto-Calculated Monthly Working Days & Hours
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                Formula: Total Month Days − Weekly Off Days − Declared Public
                Holidays on Working Days
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-600">
                Preview Month:
              </label>
              <input
                type="month"
                value={previewMonth}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) return;
                  setPreviewMonth(val);
                  const nextYr = val.slice(0, 4);
                  if (nextYr && nextYr !== year) {
                    setYear(nextYr);
                  }
                }}
                className="px-3 py-1.5 rounded-xl border border-indigo-200 bg-white text-xs font-bold text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
            <div className="p-3 rounded-xl bg-white border border-slate-200/80">
              <div className="text-[11px] font-semibold text-slate-500">
                Total Month Days
              </div>
              <div className="text-xl font-extrabold text-slate-900 mt-0.5">
                {previewBreakdown.totalCalendarDays}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-white border border-slate-200/80">
              <div className="text-[11px] font-semibold text-slate-500">
                − Weekly Offs
              </div>
              <div className="text-xl font-extrabold text-amber-700 mt-0.5">
                −{previewBreakdown.totalWeeklyOffDays}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {previewBreakdown.offDayCountsByDow.length > 0
                  ? previewBreakdown.offDayCountsByDow
                      .map((o) => `${o.count} ${o.shortName}`)
                      .join(" + ")
                  : "No weekly offs"}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-white border border-slate-200/80">
              <div className="text-[11px] font-semibold text-slate-500">
                − Public Holidays
              </div>
              <div className="text-xl font-extrabold text-pink-700 mt-0.5">
                −{previewBreakdown.effectivePublicHolidaysDeducted}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {previewBreakdown.overlappingWeekendHolidays > 0
                  ? `(${previewBreakdown.overlappingWeekendHolidays} on weekly off)`
                  : `Declared in ${previewMonth}`}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-indigo-600 text-white shadow-2xs">
              <div className="text-[11px] font-semibold text-indigo-100">
                = Working Days
              </div>
              <div className="text-xl font-extrabold mt-0.5">
                {previewBreakdown.workingDaysInMonth}d
              </div>
              <div className="text-[10px] text-indigo-100 mt-0.5">
                {previewBreakdown.formulaNumbers}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-white border border-indigo-200/80 col-span-2 sm:col-span-1">
              <div className="text-[11px] font-semibold text-indigo-700">
                Monthly Hours
              </div>
              <div className="text-xl font-extrabold text-indigo-800 mt-0.5">
                {previewBreakdown.monthlyWorkingHours}h
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {previewBreakdown.workingDaysInMonth}d ×{" "}
                {previewBreakdown.dailyWorkingHours}h/d
              </div>
            </div>
          </div>

          <div className="px-3.5 py-2 rounded-xl bg-white/90 border border-indigo-100 text-xs font-semibold text-slate-800 flex flex-wrap items-center justify-between gap-2">
            <span>{previewBreakdown.formulaDetailed}</span>
            <span className="text-indigo-700 font-bold">
              {previewBreakdown.weeklyWorkingHours}h/week •{" "}
              {previewBreakdown.monthlyWorkingHours}h in {previewMonth}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Per-Day LOP Salary Formula
            </label>
            <select
              disabled={isReadOnly}
              value={salaryDivisorMode}
              onChange={(e) => setSalaryDivisorMode(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm disabled:opacity-60"
            >
              <option value="WORKING_DAYS">
                Monthly Salary ÷ Auto Monthly Working Days (
                {previewBreakdown.workingDaysInMonth}d in {previewMonth})
              </option>
              <option value="MONTH_DAYS">
                Monthly Salary ÷ Calendar Days in Month (
                {previewBreakdown.totalCalendarDays}d)
              </option>
              <option value="CALENDAR_30">Monthly Salary ÷ 30 Days</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              <Building2 className="w-3.5 h-3.5 inline mr-1" />
              Company Name (for Salary Slips)
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Company Address (for Salary Slips)
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={companyAddress}
              onChange={(e) => setCompanyAddress(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm disabled:opacity-60"
            />
          </div>
        </div>

        {!isReadOnly && (
          <div className="flex items-center justify-end pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={savingPolicy}
              onClick={handleSavePolicy}
              className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center gap-2 shadow-xs cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>
                {savingPolicy
                  ? "Saving All Policy Settings..."
                  : "Save All Leave, Sandwich & Working Day Settings"}
              </span>
            </button>
          </div>
        )}

        {policyError && (
          <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{policyError}</span>
          </div>
        )}

        {policySavedMsg && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{policySavedMsg}</span>
          </div>
        )}
      </div>

      {/* 4. Yearly Holiday Calendar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <CalendarHeart className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-base">
                Yearly Holidays Calendar ({year})
              </h2>
              <p className="text-xs text-slate-500">
                Manage national, festival, or company holidays for {year}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!isReadOnly && (
              <button
                type="button"
                role="switch"
                aria-checked={autoSyncYearlyHolidays}
                data-testid="settings-auto-rollover-toggle"
                onClick={() =>
                  handleToggleAutoRolloverSettings(!autoSyncYearlyHolidays)
                }
                className={`h-8 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                  autoSyncYearlyHolidays
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-slate-50 border-slate-200 text-slate-600"
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Auto-Grab Next Year (1st Jan):</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                    autoSyncYearlyHolidays
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-300 text-slate-700"
                  }`}
                >
                  {autoSyncYearlyHolidays ? "ON" : "OFF"}
                </span>
              </button>
            )}

            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Year:
              </label>
              <select
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="h-8 px-3 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800"
              >
                {[
                  Number(new Date().getFullYear()) - 1,
                  Number(new Date().getFullYear()),
                  Number(new Date().getFullYear()) + 1,
                  Number(new Date().getFullYear()) + 2,
                ].map((yr) => (
                  <option key={yr} value={String(yr)}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {!isReadOnly && (
          <form
            ref={holidayFormRef}
            onSubmit={handleAddHoliday}
            className="p-5 bg-slate-50/70 border-b border-slate-100 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-indigo-600" />
                <span>
                  {editingHolidayId
                    ? "Edit Yearly Holiday & Icon"
                    : "Add Yearly Holiday"}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {editingHolidayId && (
                  <button
                    type="button"
                    onClick={resetHolidayForm}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    <span>Cancel Edit</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="settings-icon-picker-toggle"
                  onClick={() => setShowIconPicker((prev) => !prev)}
                  className="px-3 py-1.5 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50/60 text-xs font-semibold text-indigo-700 inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <HolidayIconBadge iconId={hIcon} size="xs" />
                  <span>
                    {showIconPicker
                      ? "Hide Festival Icons & Presets"
                      : "Choose Festival Icon & Presets"}
                  </span>
                  {showIconPicker ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {holidayError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {holidayError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <input
                type="date"
                required
                value={hDate}
                onChange={(e) => setHDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
              />
              <input
                type="text"
                required
                placeholder="Holiday Name (e.g., Diwali / Ganesh Chaturthi)"
                value={hName}
                onChange={(e) => {
                  const nextName = e.target.value;
                  setHName(nextName);
                  if (!manualIconChosen) {
                    setHIcon(inferHolidayIconFromName(nextName, hType));
                  }
                }}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm lg:col-span-2"
              />
              <select
                value={hType}
                onChange={(e) => {
                  const nextType = e.target.value;
                  setHType(nextType);
                  if (!manualIconChosen) {
                    setHIcon(inferHolidayIconFromName(hName, nextType));
                  }
                }}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
              >
                <option value="PUBLIC">Public / National Holiday</option>
                <option value="FESTIVAL">Festival Holiday</option>
                <option value="COMPANY">Company Holiday</option>
                <option value="OPTIONAL">Restricted / Optional</option>
              </select>
              <input
                type="text"
                placeholder="Note / Greeting (optional)"
                value={hNotes}
                onChange={(e) => setHNotes(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
              />
              <button
                type="submit"
                disabled={savingHoliday}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {savingHoliday
                    ? "Saving..."
                    : editingHolidayId
                    ? "Save Holiday"
                    : "Add Holiday"}
                </span>
              </button>
            </div>

            {showIconPicker && (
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
            )}
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-5">Holiday &amp; Icon</th>
                <th className="py-3 px-5">Date</th>
                <th className="py-3 px-5">Timing</th>
                <th className="py-3 px-5">Type</th>
                {!isReadOnly && (
                  <th className="py-3 px-5 text-right">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Loading yearly holidays...
                  </td>
                </tr>
              ) : holidays.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    No holidays added for {year} yet.
                  </td>
                </tr>
              ) : (
                holidays.map((h) => {
                  const opt = resolveHolidayOption(h);
                  const catMeta = getHolidayCategoryMeta(h.type);
                  const timing = getHolidayTimingMeta(
                    h.date,
                    workingDays,
                    declaredDateSet
                  );
                  return (
                    <tr key={h.id} className="hover:bg-slate-50/50">
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-3">
                          <HolidayIconBadge holiday={h} size="sm" />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900">
                              {h.name}
                            </div>
                            <div className="text-[11px] text-slate-500 line-clamp-1">
                              {(h.notes || "").trim() || opt.defaultSubtitle}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-5">
                        <div className="font-mono text-xs font-semibold text-slate-800">
                          {formatDate(h.date)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatDayName(h.date)}
                        </div>
                      </td>
                      <td className="py-3 px-5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              timing.status === "TODAY"
                                ? "bg-emerald-600 text-white"
                                : timing.status === "UPCOMING"
                                ? `${opt.theme.pillBg} ${opt.theme.pillText} border ${opt.theme.pillBorder}`
                                : "bg-slate-100 text-slate-500 border border-slate-200"
                            }`}
                          >
                            {timing.countdownLabel}
                          </span>
                          {timing.isLongWeekend && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              Long Weekend
                            </span>
                          )}
                          {timing.fallsOnWeeklyOff && (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold">
                              Weekly Off
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${catMeta.badgeClass}`}
                        >
                          {catMeta.label}
                        </span>
                      </td>
                      {!isReadOnly && (
                        <td className="py-3 px-5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditHoliday(h)}
                              title="Edit Holiday & Icon"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setHolidayError("");
                                setDeleteTargetHoliday(h);
                              }}
                              title="Remove Holiday"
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
      </div>

      {/* Modal: Confirm Remove Holiday */}
      <ResponsiveModal
        open={Boolean(deleteTargetHoliday)}
        onClose={() => {
          if (!deletingHoliday) {
            setHolidayError("");
            setDeleteTargetHoliday(null);
          }
        }}
        title="Remove Holiday"
        subtitle="This removes the holiday from the yearly company calendar."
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
                  void handleDeleteHoliday(deleteTargetHoliday.id);
                }
              }}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deletingHoliday ? "Removing..." : "Remove Holiday"}</span>
            </button>
          </>
        }
      >
        {deleteTargetHoliday && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600 leading-relaxed">
              Are you sure you want to remove{" "}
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
