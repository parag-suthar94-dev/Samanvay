"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import AppShell, { useWorkspaceSession } from "@/components/AppShell";
import SectionSubTabs from "@/components/SectionSubTabs";
import HrRecordsManager, {
  type HrRecordItem,
} from "@/components/HrRecordsManager";
import { canWriteOnRoute } from "@/lib/rbac";
import {
  ArrowRight,
  CheckCircle2,
  IndianRupee,
  LayoutGrid,
  List,
  LogOut,
} from "lucide-react";

const EXIT_PIPELINE_STAGES = [
  {
    id: "NOTICE_PERIOD",
    label: "Notice Period",
    color: "bg-amber-50/60 border-amber-200",
  },
  {
    id: "WORK_HANDOVER",
    label: "Work Handover",
    color: "bg-cyan-50/60 border-cyan-200",
  },
  {
    id: "EXIT_INTERVIEW",
    label: "Exit Interview",
    color: "bg-indigo-50/60 border-indigo-200",
  },
  {
    id: "ASSET_CLEARANCE",
    label: "Asset & IT Clearance",
    color: "bg-violet-50/60 border-violet-200",
  },
  {
    id: "FNF_SETTLEMENT",
    label: "FnF Settlement",
    color: "bg-rose-50/50 border-rose-200",
  },
  {
    id: "COMPLETED",
    label: "Archived / Exited",
    color: "bg-emerald-50/60 border-emerald-200",
  },
];

function OffboardingContent() {
  const searchParams = useSearchParams();
  const activeTab = searchParams.get("tab") || "dashboard";
  const { currentRouteAccess } = useWorkspaceSession();
  const isReadOnly = !canWriteOnRoute(currentRouteAccess);

  const [records, setRecords] = useState<HrRecordItem[]>([]);
  const [exitView, setExitView] = useState<"pipeline" | "table">("pipeline");

  const loadOffboarding = useCallback(async () => {
    const res = await fetch("/api/hr-records?module=OFFBOARDING");
    if (res.ok) {
      const d = await res.json();
      setRecords(d.records || []);
    }
  }, []);

  useEffect(() => {
    loadOffboarding();
  }, [loadOffboarding]);

  const completed = records.filter(
    (r) => r.status === "COMPLETED" || r.status === "CLOSED"
  ).length;
  const activeExits = records.length - completed;
  const totalFnf = records.reduce((s, r) => s + (r.amount || 0), 0);

  async function advanceExitStage(rec: HrRecordItem, nextStatus: string) {
    const res = await fetch(`/api/hr-records/${rec.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) await loadOffboarding();
  }

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Offboarding
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Multi-stage exit pipeline: Notice Period, Work Handover, Exit
          Interview, Asset Clearance & Full-and-Final (FnF) settlement
        </p>
      </div>

      <SectionSubTabs sectionId="offboarding" activeTab={activeTab} />

      {/* 1. DASHBOARD */}
      {activeTab === "dashboard" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Active Exit Pipeline</span>
                <LogOut className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-amber-700 mt-2">
                {activeExits}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Estimated FnF Settlement</span>
                <IndianRupee className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">
                ₹{totalFnf.toLocaleString("en-IN")}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Completed Exits</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-bold text-emerald-700 mt-2">
                {completed}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-slate-900 text-base">
                  Horilla 6-Stage Offboarding Clearance Overview
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Track resignations from Notice Period through Asset Handover &
                  FnF payout
                </p>
              </div>
              <Link
                href="/offboarding?tab=exit-process"
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
              >
                Open Exit Pipeline →
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {EXIT_PIPELINE_STAGES.map((st) => {
                const count = records.filter((r) =>
                  st.id === "WORK_HANDOVER"
                    ? r.status === "WORK_HANDOVER" || r.status === "IN_PROGRESS"
                    : r.status === st.id
                ).length;
                return (
                  <div
                    key={st.id}
                    className={`p-3.5 rounded-xl border ${st.color}`}
                  >
                    <div className="text-[11px] font-bold text-slate-700">
                      {st.label}
                    </div>
                    <div className="text-xl font-extrabold text-slate-900 mt-1">
                      {count}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 2. EXIT PROCESS (6-STAGE KANBAN + TABLE MANAGER) */}
      {activeTab === "exit-process" && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setExitView("pipeline")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  exitView === "pipeline"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>6-Stage Offboarding Pipeline</span>
              </button>
              <button
                type="button"
                onClick={() => setExitView("table")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  exitView === "table"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Manage Exit Records & Initiate Exit</span>
              </button>
            </div>
          </div>

          {exitView === "pipeline" ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3">
              {EXIT_PIPELINE_STAGES.map((st, idx) => {
                const stageItems = records.filter((r) =>
                  st.id === "WORK_HANDOVER"
                    ? r.status === "WORK_HANDOVER" || r.status === "IN_PROGRESS"
                    : st.id === "COMPLETED"
                    ? r.status === "COMPLETED" || r.status === "CLOSED"
                    : r.status === st.id
                );
                const next = EXIT_PIPELINE_STAGES[idx + 1];
                return (
                  <div
                    key={st.id}
                    className={`rounded-2xl border p-3.5 space-y-3 min-h-[280px] ${st.color}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                        {st.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-bold text-slate-700">
                        {stageItems.length}
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {stageItems.map((rec) => (
                        <div
                          key={rec.id}
                          className="p-3 rounded-xl bg-white border border-slate-200/80 shadow-2xs space-y-2"
                        >
                          <div className="font-bold text-slate-900 text-xs">
                            {rec.title}
                          </div>
                          {rec.employee && (
                            <div className="text-[11px] text-indigo-700 font-semibold">
                              {rec.employee.name} ({rec.employee.empCode})
                            </div>
                          )}
                          {rec.subtitle && (
                            <div className="text-[11px] text-slate-500">
                              {rec.subtitle}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                            <span>LWD: {rec.date || "TBD"}</span>
                            {rec.amount != null && (
                              <span className="font-bold text-slate-800">
                                FnF ₹{rec.amount.toLocaleString("en-IN")}
                              </span>
                            )}
                          </div>
                          {!isReadOnly && next && (
                            <button
                              type="button"
                              onClick={() => advanceExitStage(rec, next.id)}
                              className="w-full py-1.5 px-2 rounded-lg bg-slate-900 hover:bg-indigo-600 text-white text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <span>→ {next.label}</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <HrRecordsManager
              moduleName="OFFBOARDING"
              category="EXIT_PROCESS"
              heading="Exit Process, Asset Clearance & FnF Settlement"
              description="Record resignations, last working day, IT/admin clearance & Full-and-Final settlement amount"
              addButtonLabel="Initiate Exit Process"
              titleLabel="Exiting Person & Clearance Title"
              subtitleLabel="Exit Reason, Handover & Clearance Notes"
              amountLabel="FnF Settlement (₹)"
              amountPrefix="₹"
              dateLabel="Last Working Day"
              statusOptions={[
                "NOTICE_PERIOD",
                "WORK_HANDOVER",
                "EXIT_INTERVIEW",
                "ASSET_CLEARANCE",
                "FNF_SETTLEMENT",
                "COMPLETED",
              ]}
              defaultStatus="NOTICE_PERIOD"
              onChanged={loadOffboarding}
            />
          )}
        </div>
      )}
    </div>
  );
}

export default function OffboardingPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm text-slate-500">
            Loading offboarding workspace...
          </div>
        }
      >
        <OffboardingContent />
      </Suspense>
    </AppShell>
  );
}
