"use client";

import React, { useEffect, useRef, useState } from "react";
import { useWorkspaceSession } from "@/components/AppShell";
import InfoTooltip from "@/components/InfoTooltip";
import {
  DATE_FORMAT_OPTIONS,
  DEFAULT_DATE_FORMAT,
  DEFAULT_TIME_FORMAT,
  formatDateTimeWithPattern,
  formatDateWithPattern,
  formatTimeWithPattern,
  normalizeDateFormat,
  normalizeTimeFormat,
  TIME_FORMAT_OPTIONS,
  type DateFormatPattern,
  type TimeFormatPattern,
} from "@/lib/datetime-format";
import { parsePortalThemeConfig } from "@/lib/portal-theme";
import {
  Calendar,
  CheckCircle2,
  Clock,
  RotateCcw,
  Save,
} from "lucide-react";

export interface DateTimeFormatValue {
  dateFormat: DateFormatPattern;
  timeFormat: TimeFormatPattern;
}

interface DateTimeFormatSettingsCardProps {
  value?: DateTimeFormatValue;
  onChange?: (next: DateTimeFormatValue) => void;
  orgLabel?: string;
  showSaveButton?: boolean;
  onSave?: (latest: DateTimeFormatValue) => Promise<void> | void;
  saving?: boolean;
  savedMessage?: string;
  errorMessage?: string;
}

export default function DateTimeFormatSettingsCard({
  value,
  onChange,
  orgLabel,
  showSaveButton,
  onSave,
  saving: controlledSaving,
  savedMessage: controlledSavedMsg,
  errorMessage: controlledErrorMsg,
}: DateTimeFormatSettingsCardProps) {
  const { organization, canManageAccess, refreshSession } =
    useWorkspaceSession();

  const isControlled = Boolean(value && onChange);

  const [standaloneDraft, setStandaloneDraft] = useState<DateTimeFormatValue>(
    () => {
      const theme = parsePortalThemeConfig(organization?.portalTheme);
      return {
        dateFormat: theme.dateFormat,
        timeFormat: theme.timeFormat,
      };
    }
  );
  const [standaloneSaving, setStandaloneSaving] = useState(false);
  const [standaloneSavedMsg, setStandaloneSavedMsg] = useState("");
  const [standaloneErrorMsg, setStandaloneErrorMsg] = useState("");

  // Deterministic SSR initial timestamp, updated to live local clock after mount
  const [sampleDate, setSampleDate] = useState<Date>(
    () => new Date(2026, 10, 15, 18, 30)
  );

  useEffect(() => {
    setSampleDate(new Date());
  }, []);

  useEffect(() => {
    if (isControlled) return;
    const theme = parsePortalThemeConfig(organization?.portalTheme);
    setStandaloneDraft({
      dateFormat: theme.dateFormat,
      timeFormat: theme.timeFormat,
    });
  }, [isControlled, organization?.id, organization?.portalTheme]);

  const activeDateFormat = normalizeDateFormat(
    isControlled ? value?.dateFormat : standaloneDraft.dateFormat
  );
  const activeTimeFormat = normalizeTimeFormat(
    isControlled ? value?.timeFormat : standaloneDraft.timeFormat
  );

  // Keeps the synchronous latest selection so rapid or batched clicks read fresh values.
  const latestValueRef = useRef<DateTimeFormatValue>({
    dateFormat: activeDateFormat,
    timeFormat: activeTimeFormat,
  });
  latestValueRef.current = {
    dateFormat: activeDateFormat,
    timeFormat: activeTimeFormat,
  };

  const activeOrgLabel =
    orgLabel ||
    (organization?.brandName || "").trim() ||
    (organization?.companyName || "").trim() ||
    "this organization";

  function updateValue(patch: Partial<DateTimeFormatValue>) {
    const next: DateTimeFormatValue = {
      dateFormat: patch.dateFormat ?? latestValueRef.current.dateFormat,
      timeFormat: patch.timeFormat ?? latestValueRef.current.timeFormat,
    };
    latestValueRef.current = next;
    if (isControlled && onChange) {
      onChange(next);
    } else {
      setStandaloneDraft(next);
      setStandaloneSavedMsg("");
      setStandaloneErrorMsg("");
    }
  }

  async function handleStandaloneSave() {
    setStandaloneSaving(true);
    setStandaloneSavedMsg("");
    setStandaloneErrorMsg("");
    try {
      const currentTheme = parsePortalThemeConfig(organization?.portalTheme);
      const res = await fetch("/api/organization", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: organization?.id || "default",
          portalTheme: {
            ...currentTheme,
            dateFormat: latestValueRef.current.dateFormat,
            timeFormat: latestValueRef.current.timeFormat,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStandaloneErrorMsg(
          data.error || "Failed to save Date & Time format."
        );
        return;
      }
      if (res.status === 202 || data.pendingApproval) {
        setStandaloneSavedMsg(
          data.message ||
            "Date & Time format update submitted for Admin/Manager approval."
        );
      } else {
        await refreshSession();
        window.dispatchEvent(new Event("opspulse:session-refresh"));
        setStandaloneSavedMsg(
          "Date & Time format saved across workspace!"
        );
      }
      setTimeout(() => setStandaloneSavedMsg(""), 4000);
    } catch {
      setStandaloneErrorMsg("Network error while saving Date & Time format.");
    } finally {
      setStandaloneSaving(false);
    }
  }

  const effectiveShowSave =
    showSaveButton !== undefined
      ? showSaveButton
      : !isControlled && canManageAccess;
  const effectiveSaving = controlledSaving ?? standaloneSaving;
  const effectiveSavedMsg = controlledSavedMsg ?? standaloneSavedMsg;
  const effectiveErrorMsg = controlledErrorMsg ?? standaloneErrorMsg;

  return (
    <div
      data-testid="datetime-format-settings-card"
      className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 sm:p-5 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 pb-3.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Clock className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Date &amp; Time Format (Per Organization)
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-700 font-mono">
              {activeDateFormat} •{" "}
              {activeTimeFormat === "24h" ? "24-Hour" : "12-Hour"}
            </span>
            <InfoTooltip content="Controls how dates (check-in logs, leave ranges, holidays, paid dates, invoices, documents) and clock times (12h AM/PM vs 24h) appear across all modules for this organization." />
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Choose display formats applied whenever{" "}
            <strong>{activeOrgLabel}</strong> is active
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            updateValue({
              dateFormat: DEFAULT_DATE_FORMAT,
              timeFormat: DEFAULT_TIME_FORMAT,
            })
          }
          className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Default Format</span>
        </button>
      </div>

      {effectiveSavedMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{effectiveSavedMsg}</span>
        </div>
      )}

      {effectiveErrorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {effectiveErrorMsg}
        </div>
      )}

      {/* 1. Date Format */}
      <div className="space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-indigo-600" />
          <span>1. Date Display Format</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {DATE_FORMAT_OPTIONS.map((opt) => {
            const selected = activeDateFormat === opt.id;
            const liveExample = formatDateWithPattern(sampleDate, opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`date-format-option-${opt.id}`}
                onClick={() => updateValue({ dateFormat: opt.id })}
                className={`text-left p-3 rounded-xl border transition cursor-pointer bg-white ${
                  selected
                    ? "border-indigo-600 ring-2 ring-indigo-500/20 shadow-xs"
                    : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    {opt.label}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-bold ${
                      selected
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {liveExample}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1 leading-snug">
                  {opt.description}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Time Format */}
      <div className="space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-indigo-600" />
          <span>2. Time Display Format</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {TIME_FORMAT_OPTIONS.map((opt) => {
            const selected = activeTimeFormat === opt.id;
            const sampleCheckIn = formatTimeWithPattern("09:15", opt.id);
            const sampleCheckOut = formatTimeWithPattern("18:30", opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`time-format-option-${opt.id}`}
                onClick={() => updateValue({ timeFormat: opt.id })}
                className={`text-left p-3.5 rounded-xl border transition cursor-pointer bg-white ${
                  selected
                    ? "border-indigo-600 ring-2 ring-indigo-500/20 shadow-xs"
                    : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    {opt.label}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-bold ${
                      selected
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {sampleCheckIn} → {sampleCheckOut}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {opt.description}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Live Preview Across Modules */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-4 space-y-2.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          3. Live Workspace Format Preview
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="text-[10px] font-bold uppercase text-slate-500">
              Attendance Log
            </div>
            <div
              data-testid="datetime-preview-attendance"
              className="font-semibold text-slate-900 mt-1 font-mono"
            >
              {formatDateWithPattern(sampleDate, activeDateFormat)} ·{" "}
              {formatTimeWithPattern("09:15", activeTimeFormat)} →{" "}
              {formatTimeWithPattern("18:30", activeTimeFormat)}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="text-[10px] font-bold uppercase text-slate-500">
              Payroll / Payslip Paid Date
            </div>
            <div
              data-testid="datetime-preview-payroll"
              className="font-semibold text-slate-900 mt-1 font-mono"
            >
              Paid Date: {formatDateWithPattern(sampleDate, activeDateFormat)}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="text-[10px] font-bold uppercase text-slate-500">
              Audit / Stock Timestamp
            </div>
            <div
              data-testid="datetime-preview-timestamp"
              className="font-semibold text-slate-900 mt-1 font-mono"
            >
              {formatDateTimeWithPattern(
                sampleDate,
                activeDateFormat,
                activeTimeFormat
              )}
            </div>
          </div>
        </div>
      </div>

      {effectiveShowSave && (
        <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500">
            Changes apply immediately across all tables, logs, payslips &amp;
            notifications once saved.
          </span>
          <button
            type="button"
            data-testid="save-datetime-format-btn"
            disabled={effectiveSaving}
            onClick={() => {
              if (onSave) {
                void onSave(latestValueRef.current);
              } else {
                void handleStandaloneSave();
              }
            }}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
          >
            <Save className="w-4 h-4" />
            <span>
              {effectiveSaving ? "Saving Format..." : "Save Date & Time Format"}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
