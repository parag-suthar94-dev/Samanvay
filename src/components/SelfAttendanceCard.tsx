"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  LogIn,
  LogOut,
  Send,
} from "lucide-react";
import { formatHours } from "@/lib/utils";

interface SelfEmployeeInfo {
  id: string;
  name: string;
  empCode: string;
  department: string;
  shiftName: string;
}

interface SelfAttendanceRecord {
  id: string;
  date: string;
  status: string;
  checkIn: string | null;
  checkOut: string | null;
  hoursWorked: number | null;
  notes: string | null;
}

interface RegularizationRequestItem {
  id: string;
  title: string;
  status: string;
  date: string;
  requestedStatus: string;
  checkIn: string | null;
  checkOut: string | null;
  reason: string;
  reviewedBy: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

interface SelfCheckinPayload {
  today: string;
  linked: boolean;
  employee: SelfEmployeeInfo | null;
  todayRecord: SelfAttendanceRecord | null;
  recentRecords: SelfAttendanceRecord[];
  pendingRequests: RegularizationRequestItem[];
}

export interface SelfAttendanceCardProps {
  compact?: boolean;
  showDesktopLink?: boolean;
  defaultShowRequestForm?: boolean;
  onUpdated?: () => void;
}

function formatReadableDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getYesterdayISO(todayIso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(todayIso)) return "";
  const [y, m, d] = todayIso.split("-").map(Number);
  const dt = new Date(y, m - 1, d - 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(dt.getDate()).padStart(2, "0")}`;
}

function statusBadgeClass(status: string): string {
  const s = String(status || "").toUpperCase();
  if (s === "APPROVED")
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (s === "REJECTED") return "bg-rose-50 text-rose-700 border-rose-200";
  return "bg-amber-50 text-amber-700 border-amber-200";
}

export default function SelfAttendanceCard({
  compact = false,
  defaultShowRequestForm = false,
  onUpdated,
}: SelfAttendanceCardProps) {
  const [data, setData] = useState<SelfCheckinPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [now, setNow] = useState<Date>(() => new Date());
  const [showRegForm, setShowRegForm] = useState(defaultShowRequestForm);

  // Regularization form state
  const [regDate, setRegDate] = useState("");
  const [regCheckIn, setRegCheckIn] = useState("09:00");
  const [regCheckOut, setRegCheckOut] = useState("18:00");
  const [regStatus, setRegStatus] = useState("PRESENT");
  const [regReason, setRegReason] = useState("");

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const loadSelfAttendance = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/attendance/self-checkin", {
        cache: "no-store",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setFeedback({
          type: "error",
          text: err.error || "Unable to load self-attendance status.",
        });
        return;
      }
      const json: SelfCheckinPayload = await res.json();
      setData(json);
      setRegDate((prev) => prev || getYesterdayISO(json.today));
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while loading self-attendance.",
      });
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSelfAttendance();
  }, [loadSelfAttendance]);

  const liveClock = useMemo(
    () =>
      now.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
      }),
    [now]
  );

  const todayRecord = data?.todayRecord ?? null;
  const isCheckedIn = Boolean(todayRecord?.checkIn);
  const isCheckedOut = Boolean(todayRecord?.checkOut);

  const statusSummary = useMemo(() => {
    if (isCheckedOut && todayRecord) {
      const hrs =
        todayRecord.hoursWorked != null
          ? `${todayRecord.hoursWorked.toFixed(1)}h`
          : formatHours(todayRecord.hoursWorked);
      return {
        label: `Checked Out · ${hrs}`,
        tone: "bg-indigo-50 text-indigo-700 border-indigo-200",
        dot: "bg-indigo-500",
      };
    }
    if (isCheckedIn && todayRecord) {
      return {
        label: `Checked In at ${todayRecord.checkIn}`,
        tone: "bg-emerald-50 text-emerald-700 border-emerald-200",
        dot: "bg-emerald-500",
      };
    }
    if (todayRecord?.status === "PRESENT") {
      return {
        label: "Marked Present",
        tone: "bg-emerald-50 text-emerald-700 border-emerald-200",
        dot: "bg-emerald-500",
      };
    }
    return {
      label: "Not Checked In",
      tone: "bg-slate-100 text-slate-600 border-slate-200",
      dot: "bg-slate-400",
    };
  }, [isCheckedIn, isCheckedOut, todayRecord]);

  const handleSameDayAction = async (
    action: "CHECK_IN" | "CHECK_OUT" | "MARK_PRESENT"
  ) => {
    setBusyAction(action);
    setFeedback(null);
    try {
      const res = await fetch("/api/attendance/self-checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error || "Failed to update today's attendance.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text:
          action === "CHECK_OUT"
            ? `Checked out at ${json.record?.checkOut || "now"}.`
            : `Checked in & marked present at ${json.record?.checkIn || "now"}.`,
      });
      await loadSelfAttendance(true);
      onUpdated?.();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while saving attendance.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const isRegDateToday = Boolean(data?.today && regDate === data.today);

  const handleSubmitRegularization = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regDate) {
      setFeedback({ type: "error", text: "Please choose a date." });
      return;
    }
    if (isRegDateToday) {
      setFeedback({
        type: "error",
        text: "Today is blocked for regularization — use Check In / Check Out above for today.",
      });
      return;
    }
    if (!regReason.trim()) {
      setFeedback({
        type: "error",
        text: "Please enter a reason for the regularization request.",
      });
      return;
    }

    setBusyAction("REQUEST_REGULARIZATION");
    setFeedback(null);
    try {
      const res = await fetch("/api/attendance/self-checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REQUEST_REGULARIZATION",
          date: regDate,
          checkIn: regCheckIn,
          checkOut: regCheckOut,
          status: regStatus,
          reason: regReason.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error || "Failed to submit regularization request.",
        });
        return;
      }
      setFeedback({
        type: "success",
        text: `Regularization request submitted for ${formatReadableDate(
          regDate
        )} (pending Admin/Manager approval).`,
      });
      setRegReason("");
      await loadSelfAttendance(true);
      onUpdated?.();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error while submitting request.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 flex items-center justify-center gap-2 text-xs text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
        Loading today&apos;s attendance...
      </div>
    );
  }

  return (
    <div
      data-ro-keep="true"
      className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden"
    >
      {/* Header + Live Clock */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50/90 to-white ${
          compact ? "px-4 py-3.5" : "px-5 py-4"
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Clock className="w-3.5 h-3.5 text-indigo-600" />
              Today&apos;s Self Check-In
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusSummary.tone}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${statusSummary.dot}`} />
              {statusSummary.label}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {data?.today ? formatReadableDate(data.today) : ""}
            {data?.employee?.shiftName ? ` · ${data.employee.shiftName}` : ""}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="text-lg sm:text-xl font-extrabold tabular-nums text-slate-900 leading-tight">
              {liveClock}
            </div>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className={compact ? "p-4 space-y-3.5" : "p-5 space-y-4"}>
        {feedback && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs font-medium flex items-start gap-2 border ${
              feedback.type === "success"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : "bg-rose-50 text-rose-800 border-rose-200"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {!data?.linked ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-800">
            Your user account is not linked to an employee profile yet. Ask an
            Admin to link your account in Employees to enable self check-in.
          </div>
        ) : (
          <>
            {/* Today's punch summary */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Check-In
                </div>
                <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                  {todayRecord?.checkIn || "—"}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Check-Out
                </div>
                <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                  {todayRecord?.checkOut || "—"}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Hours
                </div>
                <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                  {todayRecord?.hoursWorked != null
                    ? formatHours(todayRecord.hoursWorked)
                    : "—"}
                </div>
              </div>
            </div>

            {/* 1-click Check In & Check Out buttons */}
            <div
              className={`grid gap-2.5 ${
                compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2"
              }`}
            >
              <button
                type="button"
                disabled={busyAction !== null || isCheckedIn}
                onClick={() => handleSameDayAction("CHECK_IN")}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 ${
                  isCheckedIn
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default shadow-none"
                    : "bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-60 cursor-pointer"
                }`}
              >
                {busyAction === "CHECK_IN" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                {isCheckedIn
                  ? `Checked In (${todayRecord?.checkIn})`
                  : "Check In / Mark Present (Today)"}
              </button>

              <button
                type="button"
                disabled={busyAction !== null || !isCheckedIn}
                onClick={() => handleSameDayAction("CHECK_OUT")}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 ${
                  !isCheckedIn
                    ? "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed shadow-none"
                    : isCheckedOut
                    ? "bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 cursor-pointer"
                    : "bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-60 cursor-pointer"
                }`}
              >
                {busyAction === "CHECK_OUT" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogOut className="w-4 h-4" />
                )}
                {isCheckedOut
                  ? `Update Check-Out (${todayRecord?.checkOut})`
                  : "Check Out"}
              </button>
            </div>

            {/* Collapsible Regularization Request Form */}
            <div className="border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setShowRegForm((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-bold text-slate-700 hover:text-indigo-700 py-1 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-indigo-600" />
                  Request Past / Future Attendance
                  {data.pendingRequests.filter((r) => r.status === "PENDING")
                    .length > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                      {
                        data.pendingRequests.filter(
                          (r) => r.status === "PENDING"
                        ).length
                      }{" "}
                      Pending
                    </span>
                  )}
                </span>
                {showRegForm ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </button>

              {showRegForm && (
                <div className="mt-3 space-y-4">
                  <form
                    onSubmit={handleSubmitRegularization}
                    className="rounded-xl bg-slate-50/80 border border-slate-200/80 p-3.5 space-y-3"
                  >
                    <p className="text-[11px] text-slate-500">
                      Self check-in is strictly for today. Select any{" "}
                      <span className="font-semibold text-slate-700">
                        past or future date
                      </span>{" "}
                      to request Admin/Manager approval.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Date (not today)
                        </label>
                        <input
                          type="date"
                          required
                          value={regDate}
                          onChange={(e) => setRegDate(e.target.value)}
                          className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                        />
                        {isRegDateToday && (
                          <p className="text-[11px] text-rose-600 font-medium mt-1">
                            Today is blocked here — use Check In / Check Out
                            above.
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Requested Status
                        </label>
                        <select
                          value={regStatus}
                          onChange={(e) => setRegStatus(e.target.value)}
                          className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                        >
                          <option value="PRESENT">Present</option>
                          <option value="HALF_DAY">Half-Day</option>
                          <option value="LATE">Late</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Check-In Time
                        </label>
                        <input
                          type="time"
                          value={regCheckIn}
                          onChange={(e) => setRegCheckIn(e.target.value)}
                          className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Check-Out Time
                        </label>
                        <input
                          type="time"
                          value={regCheckOut}
                          onChange={(e) => setRegCheckOut(e.target.value)}
                          className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Reason <span className="text-rose-500">*</span>
                      </label>
                      <textarea
                        required
                        rows={2}
                        value={regReason}
                        onChange={(e) => setRegReason(e.target.value)}
                        placeholder="e.g., Client site visit, forgot to punch out, WFH approved..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 resize-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={
                        busyAction !== null ||
                        isRegDateToday ||
                        !regDate ||
                        !regReason.trim()
                      }
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500/30 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {busyAction === "REQUEST_REGULARIZATION" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      Submit Regularization Request
                    </button>
                  </form>

                  {/* Recent Regularization Requests */}
                  {data.pendingRequests.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Recent Regularization Requests
                      </div>
                      <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                        {data.pendingRequests.map((reqItem) => (
                          <div
                            key={reqItem.id}
                            className="rounded-xl border border-slate-200/80 bg-white px-3 py-2.5 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900">
                                {formatReadableDate(reqItem.date)}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadgeClass(
                                  reqItem.status
                                )}`}
                              >
                                {reqItem.status}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>
                                {reqItem.checkIn || "09:00"} –{" "}
                                {reqItem.checkOut || "18:00"}
                              </span>
                              <span>·</span>
                              <span>{reqItem.requestedStatus}</span>
                            </div>
                            {reqItem.reason && (
                              <p className="text-[11px] text-slate-600 line-clamp-2">
                                {reqItem.reason}
                              </p>
                            )}
                            {reqItem.reviewNote && (
                              <p className="text-[11px] text-slate-500 italic">
                                Note: {reqItem.reviewNote}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
