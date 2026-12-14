"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useWorkspaceSession } from "@/components/AppShell";
import LifecycleDocumentsPanel from "@/components/LifecycleDocumentsPanel";
import {
  type LifecycleDocReminder,
  type LifecycleDocSubmission,
  type LifecycleDocTemplateItem,
  type LifecyclePhase,
} from "@/lib/lifecycle-docs";
import {
  BellRing,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileWarning,
  Upload,
} from "lucide-react";

interface PhaseChecklistSummary {
  phase: LifecyclePhase;
  requiredTotal: number;
  completedCount: number;
  pct: number;
  pendingRequired: Array<{
    item: LifecycleDocTemplateItem;
    reuploadRequired: boolean;
  }>;
  latestReminder: LifecycleDocReminder | null;
}

interface LifecycleApiResponse {
  templates?: LifecycleDocTemplateItem[];
  submissions?: LifecycleDocSubmission[];
  reminders?: LifecycleDocReminder[];
  selfEmployeeId?: string | null;
  hasActiveOffboarding?: boolean;
}

function buildPhaseSummary(
  phase: LifecyclePhase,
  selfEmployeeId: string,
  data: LifecycleApiResponse
): PhaseChecklistSummary | null {
  const templates = Array.isArray(data.templates) ? data.templates : [];
  const submissions = Array.isArray(data.submissions) ? data.submissions : [];
  const reminders = Array.isArray(data.reminders) ? data.reminders : [];

  const requiredUploadItems = templates.filter(
    (t) => t.sourceType !== "COMPANY_LETTERHEAD" && t.required
  );
  if (requiredUploadItems.length === 0) return null;

  const subByKey = new Map<string, LifecycleDocSubmission>();
  for (const sub of submissions) {
    if (sub.employeeId === selfEmployeeId) {
      subByKey.set(sub.docKey, sub);
    }
  }

  const pendingRequired: Array<{
    item: LifecycleDocTemplateItem;
    reuploadRequired: boolean;
  }> = [];

  for (const item of requiredUploadItems) {
    const sub = subByKey.get(item.id);
    if (!sub || sub.status === "REUPLOAD_REQUIRED") {
      pendingRequired.push({
        item,
        reuploadRequired: sub?.status === "REUPLOAD_REQUIRED",
      });
    }
  }

  if (pendingRequired.length === 0) return null;

  const requiredTotal = requiredUploadItems.length;
  const completedCount = requiredTotal - pendingRequired.length;
  const pct = Math.min(100, Math.round((completedCount / requiredTotal) * 100));

  const latestReminder =
    reminders.find((r) => r.employeeId === selfEmployeeId) || null;

  return {
    phase,
    requiredTotal,
    completedCount,
    pct,
    pendingRequired,
    latestReminder,
  };
}

export default function DashboardLifecycleChecklist() {
  const { user, formatDate } = useWorkspaceSession();
  const [selfEmployeeId, setSelfEmployeeId] = useState<string | null>(null);
  const [phases, setPhases] = useState<PhaseChecklistSummary[]>([]);
  const [expandedPhases, setExpandedPhases] = useState<
    Partial<Record<LifecyclePhase, boolean>>
  >({});
  const [loaded, setLoaded] = useState(false);

  const loadChecklists = useCallback(async () => {
    if (!user?.id) {
      setSelfEmployeeId(null);
      setPhases([]);
      setLoaded(true);
      return;
    }

    try {
      const onboardingRes = await fetch("/api/lifecycle-docs?phase=ONBOARDING", {
        cache: "no-store",
      });
      if (!onboardingRes.ok) {
        setPhases([]);
        setLoaded(true);
        return;
      }

      const onboardingData: LifecycleApiResponse = await onboardingRes.json();
      const empId = onboardingData.selfEmployeeId || null;
      setSelfEmployeeId(empId);

      if (!empId) {
        setPhases([]);
        setLoaded(true);
        return;
      }

      const nextPhases: PhaseChecklistSummary[] = [];
      const onboardingSummary = buildPhaseSummary(
        "ONBOARDING",
        empId,
        onboardingData
      );
      if (onboardingSummary) {
        nextPhases.push(onboardingSummary);
      }

      if (onboardingData.hasActiveOffboarding) {
        const offboardingRes = await fetch(
          "/api/lifecycle-docs?phase=OFFBOARDING",
          { cache: "no-store" }
        );
        if (offboardingRes.ok) {
          const offboardingData: LifecycleApiResponse =
            await offboardingRes.json();
          const offboardingSummary = buildPhaseSummary(
            "OFFBOARDING",
            empId,
            offboardingData
          );
          if (offboardingSummary) {
            nextPhases.push(offboardingSummary);
          }
        }
      }

      setPhases(nextPhases);
    } catch {
      // Fail silently on dashboard widget
    } finally {
      setLoaded(true);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadChecklists();
    const onRefresh = () => {
      void loadChecklists();
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [loadChecklists]);

  if (!loaded || !selfEmployeeId || phases.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      {phases.map((summary) => {
        const isOnboarding = summary.phase === "ONBOARDING";
        const isExpanded = Boolean(expandedPhases[summary.phase]);
        const title = isOnboarding
          ? "Onboarding Document Checklist"
          : "Offboarding Clearance Checklist";
        const subtitle = isOnboarding
          ? "Complete your required KYC, banking, and employment documents to finalize onboarding."
          : "Upload your required exit & clearance documents to complete offboarding.";

        return (
          <div
            key={summary.phase}
            className="bg-white rounded-2xl border border-indigo-200/80 shadow-2xs overflow-hidden"
          >
            <div className="p-4 sm:p-5 space-y-4">
              {/* Top Row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      isOnboarding
                        ? "bg-indigo-50 text-indigo-600"
                        : "bg-amber-50 text-amber-600"
                    }`}
                  >
                    <ClipboardCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm sm:text-base font-bold text-slate-900">
                        {title}
                      </h2>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
                        {summary.pendingRequired.length} Pending
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
                  </div>
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-ro-keep="true"
                    onClick={() =>
                      setExpandedPhases((prev) => ({
                        ...prev,
                        [summary.phase]: !prev[summary.phase],
                      }))
                    }
                    className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shadow-2xs cursor-pointer transition"
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isExpanded ? "Hide Upload Panel" : "Upload Documents"}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                    )}
                  </button>

                  <Link
                    href="/documents"
                    data-ro-keep="true"
                    className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center whitespace-nowrap transition"
                  >
                    Open My Documents →
                  </Link>
                </div>
              </div>

              {/* Latest HR Reminder Banner (if any) */}
              {summary.latestReminder && (
                <div className="rounded-xl border border-amber-300 bg-amber-50/90 px-3.5 py-2.5 flex items-start gap-2.5">
                  <BellRing className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-xs font-bold text-amber-950">
                        HR Reminder
                      </span>
                      <span className="text-[11px] font-medium text-amber-800">
                        From {summary.latestReminder.sentBy || "HR"} ·{" "}
                        {formatDate(summary.latestReminder.sentAt)}
                      </span>
                    </div>
                    {summary.latestReminder.message && (
                      <p className="text-xs text-amber-900 leading-relaxed">
                        {summary.latestReminder.message}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700">
                    {summary.completedCount} of {summary.requiredTotal} Required
                    Documents Completed
                  </span>
                  <span className="font-bold text-indigo-700">
                    {summary.pct}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${summary.pct}%` }}
                  />
                </div>
              </div>

              {/* Pending Required Document Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {summary.pendingRequired.map(({ item, reuploadRequired }) => (
                  <span
                    key={item.id}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1 whitespace-nowrap ${
                      reuploadRequired
                        ? "bg-rose-50 text-rose-700 border-rose-200"
                        : "bg-slate-50 text-slate-700 border-slate-200"
                    }`}
                  >
                    {reuploadRequired && (
                      <FileWarning className="w-3 h-3 text-rose-600 shrink-0" />
                    )}
                    <span>{item.title}</span>
                    {reuploadRequired && (
                      <span className="text-[10px] font-bold text-rose-600">
                        (Re-upload)
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </div>

            {/* Inline Expanded LifecycleDocumentsPanel */}
            {isExpanded && (
              <div className="border-t border-slate-100 bg-slate-50/60 p-4 sm:p-5">
                <LifecycleDocumentsPanel
                  phase={summary.phase}
                  fixedEmployeeId={selfEmployeeId}
                  hideTemplateManager
                  compact
                  onSubmissionChange={loadChecklists}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
