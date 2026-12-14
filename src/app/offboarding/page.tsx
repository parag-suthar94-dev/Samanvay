"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import AppShell, { useWorkspaceSession } from "@/components/AppShell";
import SectionSubTabs from "@/components/SectionSubTabs";
import HrRecordsManager, {
  type HrRecordItem,
} from "@/components/HrRecordsManager";
import LifecycleDocumentsPanel from "@/components/LifecycleDocumentsPanel";
import { canWriteOnRoute } from "@/lib/rbac";
import {
  ASSET_CONDITIONS,
  appendAssetHistoryEntry,
  buildAssetMeta,
  getAssetConditionMeta,
  parseAssetMeta,
  type AssetCondition,
  type AssetConditionMeta,
  type AssetMetaData,
} from "@/lib/asset-register";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  IndianRupee,
  Laptop,
  LayoutGrid,
  List,
  LogOut,
  PackageCheck,
  RotateCcw,
  X,
} from "lucide-react";

interface EnrichedEmployeeAsset {
  record: HrRecordItem;
  meta: AssetMetaData;
  allocatedCondition: AssetConditionMeta;
  currentCondition: AssetConditionMeta;
  assignedDate: string;
}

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

function getStageLabel(status: string): string {
  if (status === "IN_PROGRESS") return "Work Handover";
  if (status === "CLOSED") return "Archived / Exited";
  const match = EXIT_PIPELINE_STAGES.find((s) => s.id === status);
  return match ? match.label : status;
}

function OffboardingContent() {
  const searchParams = useSearchParams();
  const activeTab = searchParams.get("tab") || "dashboard";
  const { currentRouteAccess } = useWorkspaceSession();
  const isReadOnly = !canWriteOnRoute(currentRouteAccess);

  const [records, setRecords] = useState<HrRecordItem[]>([]);
  const [companyAssets, setCompanyAssets] = useState<HrRecordItem[]>([]);
  const [exitView, setExitView] = useState<"pipeline" | "table">("pipeline");

  // Exit Clearance Modal state
  const [clearanceRecordId, setClearanceRecordId] = useState<string | null>(
    null
  );
  const [returningAssetId, setReturningAssetId] = useState<string | null>(null);
  const [returnCondition, setReturnCondition] =
    useState<AssetCondition>("WORKING");
  const [returnNotes, setReturnNotes] = useState("");
  const [savingReturnId, setSavingReturnId] = useState<string | null>(null);
  const [returnError, setReturnError] = useState<string | null>(null);

  const loadOffboarding = useCallback(async () => {
    const [offboardingRes, assetsRes] = await Promise.all([
      fetch("/api/hr-records?module=OFFBOARDING"),
      fetch("/api/hr-records?module=ASSETS&category=ASSET"),
    ]);
    if (offboardingRes.ok) {
      const d = await offboardingRes.json();
      setRecords(d.records || []);
    }
    if (assetsRes.ok) {
      const a = await assetsRes.json();
      setCompanyAssets(a.records || []);
    }
  }, []);

  useEffect(() => {
    loadOffboarding();
  }, [loadOffboarding]);

  const getAssetsForEmployee = useCallback(
    (employeeId?: string | null): EnrichedEmployeeAsset[] => {
      if (!employeeId) return [];
      return companyAssets
        .filter((a) => a.employeeId === employeeId)
        .map((a) => {
          const meta = parseAssetMeta(a);
          const latestAssignedWithCond = meta.history.find(
            (h) => h.type === "ASSIGNED" && Boolean(h.conditionTo)
          );
          const allocatedCondition = getAssetConditionMeta(
            latestAssignedWithCond?.conditionTo || meta.condition
          );
          const currentCondition = getAssetConditionMeta(meta.condition);
          const assignedDate = meta.assignedDate || a.date || "";
          return {
            record: a,
            meta,
            allocatedCondition,
            currentCondition,
            assignedDate,
          };
        });
    },
    [companyAssets]
  );

  const completed = records.filter(
    (r) => r.status === "COMPLETED" || r.status === "CLOSED"
  ).length;
  const activeExits = records.length - completed;
  const totalFnf = records.reduce((s, r) => s + (r.amount || 0), 0);

  const pendingReturnAssetsCount = useMemo(() => {
    const activeEmployeeIds = new Set<string>();
    for (const r of records) {
      if (
        r.status !== "COMPLETED" &&
        r.status !== "CLOSED" &&
        r.employeeId
      ) {
        activeEmployeeIds.add(r.employeeId);
      }
    }
    return companyAssets.filter(
      (a) => a.employeeId && activeEmployeeIds.has(a.employeeId)
    ).length;
  }, [records, companyAssets]);

  const clearanceRecord = useMemo(
    () => records.find((r) => r.id === clearanceRecordId) || null,
    [records, clearanceRecordId]
  );

  const clearanceAssets = useMemo(
    () =>
      clearanceRecord ? getAssetsForEmployee(clearanceRecord.employeeId) : [],
    [clearanceRecord, getAssetsForEmployee]
  );

  async function advanceExitStage(rec: HrRecordItem, nextStatus: string) {
    const res = await fetch(`/api/hr-records/${rec.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) await loadOffboarding();
  }

  function openClearanceModal(rec: HrRecordItem) {
    setClearanceRecordId(rec.id);
    setReturningAssetId(null);
    setReturnNotes("");
    setReturnError(null);
  }

  function closeClearanceModal() {
    setClearanceRecordId(null);
    setReturningAssetId(null);
    setReturnNotes("");
    setReturnError(null);
  }

  function startReturnInspection(item: EnrichedEmployeeAsset) {
    setReturningAssetId(item.record.id);
    setReturnCondition(item.meta.condition);
    setReturnNotes("");
    setReturnError(null);
  }

  async function confirmAssetReturn(
    rec: HrRecordItem,
    item: EnrichedEmployeeAsset
  ) {
    setSavingReturnId(item.record.id);
    setReturnError(null);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const updatedMeta = buildAssetMeta({
        ...item.meta,
        acquisitionMode: "PURCHASED",
        condition: returnCondition,
        history: appendAssetHistoryEntry(item.meta.history, {
          type: "RETURNED",
          date: today,
          title: "Returned during Offboarding",
          employeeId: rec.employeeId || undefined,
          employeeName: rec.employee?.name || undefined,
          conditionFrom: item.meta.condition,
          conditionTo: returnCondition,
          notes: returnNotes.trim() || undefined,
        }),
      });

      const res = await fetch(`/api/hr-records/${item.record.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "AVAILABLE",
          employeeId: null,
          meta: updatedMeta,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setReturnError(
          errData?.error || "Failed to mark asset as returned. Please retry."
        );
        return;
      }

      setReturningAssetId(null);
      setReturnNotes("");
      await loadOffboarding();
    } catch {
      setReturnError("Network error while updating asset return.");
    } finally {
      setSavingReturnId(null);
    }
  }

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Offboarding
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Multi-stage exit pipeline: Notice Period, Work Handover, Exit
          Interview, Asset Clearance &amp; Full-and-Final (FnF) settlement
        </p>
      </div>

      <SectionSubTabs sectionId="offboarding" activeTab={activeTab} />

      {/* 1. DASHBOARD */}
      {activeTab === "dashboard" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                  <span>Allocated Assets Pending Return</span>
                  <Laptop className="w-4 h-4 text-indigo-600" />
                </div>
                <div
                  className={`text-2xl font-bold mt-2 ${
                    pendingReturnAssetsCount > 0
                      ? "text-amber-700"
                      : "text-emerald-700"
                  }`}
                >
                  {pendingReturnAssetsCount}
                </div>
              </div>
              <Link
                href="/offboarding?tab=documents"
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 whitespace-nowrap"
              >
                <span>Documents &amp; Clearance →</span>
              </Link>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900 text-base">
                  Horilla 6-Stage Offboarding Clearance Overview
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Track resignations from Notice Period through Asset Handover
                  &amp; FnF payout
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/offboarding?tab=documents"
                  className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold whitespace-nowrap"
                >
                  Documents &amp; Clearance →
                </Link>
                <Link
                  href="/offboarding?tab=exit-process"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Open Exit Pipeline →
                </Link>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {EXIT_PIPELINE_STAGES.map((st) => {
                const count = records.filter((r) =>
                  st.id === "WORK_HANDOVER"
                    ? r.status === "WORK_HANDOVER" || r.status === "IN_PROGRESS"
                    : st.id === "COMPLETED"
                    ? r.status === "COMPLETED" || r.status === "CLOSED"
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
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setExitView("pipeline")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  exitView === "pipeline"
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span>6-Stage Offboarding Pipeline</span>
              </button>
              <button
                type="button"
                onClick={() => setExitView("table")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  exitView === "table"
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <List className="w-3.5 h-3.5 shrink-0" />
                <span>Manage Exit Records &amp; Initiate Exit</span>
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
                      {stageItems.map((rec) => {
                        const empAssets = getAssetsForEmployee(rec.employeeId);
                        return (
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

                            {rec.employeeId &&
                              (empAssets.length > 0 ? (
                                <div className="rounded-lg bg-amber-50/80 border border-amber-200/90 p-2 space-y-1.5">
                                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-amber-800">
                                    <Laptop className="w-3 h-3 shrink-0" />
                                    <span>
                                      {empAssets.length} Allocated Asset
                                      {empAssets.length > 1 ? "s" : ""}
                                    </span>
                                  </div>
                                  <div className="space-y-1">
                                    {empAssets.map((item) => (
                                      <div
                                        key={item.record.id}
                                        className="text-[10px] leading-snug text-slate-800"
                                      >
                                        <span className="font-semibold">
                                          {item.record.title}
                                        </span>{" "}
                                        <span className="text-slate-400">·</span>{" "}
                                        <span
                                          className={`inline-block px-1.5 py-0.2 rounded border text-[9px] font-semibold ${item.allocatedCondition.badgeClass}`}
                                        >
                                          Allocated:{" "}
                                          {item.allocatedCondition.label}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold">
                                  <PackageCheck className="w-3 h-3 shrink-0" />
                                  <span>No Allocated Assets</span>
                                </div>
                              ))}

                            <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                              <span>LWD: {rec.date || "TBD"}</span>
                              {rec.amount != null && (
                                <span className="font-bold text-slate-800">
                                  FnF ₹{rec.amount.toLocaleString("en-IN")}
                                </span>
                              )}
                            </div>

                            <div className="space-y-1.5 pt-0.5">
                              <button
                                type="button"
                                onClick={() => openClearanceModal(rec)}
                                className="w-full py-1.5 px-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <ClipboardCheck className="w-3 h-3 shrink-0" />
                                <span>Assets &amp; Docs Clearance</span>
                              </button>

                              {!isReadOnly && next && (
                                <button
                                  type="button"
                                  onClick={() => advanceExitStage(rec, next.id)}
                                  className="w-full py-1.5 px-2 rounded-lg bg-slate-900 hover:bg-indigo-600 text-white text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                                >
                                  <span>→ {next.label}</span>
                                  <ArrowRight className="w-3 h-3 shrink-0" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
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

      {/* 3. DOCUMENTS & CLEARANCE TAB */}
      {activeTab === "documents" && (
        <LifecycleDocumentsPanel phase="OFFBOARDING" />
      )}

      {/* EXIT CLEARANCE & ALLOCATED ASSETS MODAL */}
      {clearanceRecord && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={closeClearanceModal}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-slate-50/70">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900">
                    {clearanceRecord.employee?.name || clearanceRecord.title}
                  </h2>
                  {clearanceRecord.employee?.empCode && (
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-semibold">
                      {clearanceRecord.employee.empCode}
                    </span>
                  )}
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-900 text-white text-xs font-semibold">
                    {getStageLabel(clearanceRecord.status)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span>
                    Last Working Day:{" "}
                    <strong className="text-slate-700">
                      {clearanceRecord.date || "TBD"}
                    </strong>
                  </span>
                  {clearanceRecord.amount != null && (
                    <span>
                      FnF:{" "}
                      <strong className="text-slate-700">
                        ₹{clearanceRecord.amount.toLocaleString("en-IN")}
                      </strong>
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={closeClearanceModal}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-6">
              {/* Section A: Allocated Company Assets */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Laptop className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Allocated Company Assets
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                        clearanceAssets.length > 0
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200"
                      }`}
                    >
                      {clearanceAssets.length} Pending
                    </span>
                  </div>
                </div>

                {returnError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                    {returnError}
                  </div>
                )}

                {!clearanceRecord.employeeId ? (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                    Link an employee to this exit record to inspect allocated
                    company assets and offboarding documents.
                  </div>
                ) : clearanceAssets.length === 0 ? (
                  <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center gap-2.5 text-xs font-semibold text-emerald-800">
                    <PackageCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      No company assets currently allocated to this employee.
                      Asset handover is clear.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {clearanceAssets.map((item) => {
                      const isInspecting =
                        returningAssetId === item.record.id;
                      const isSaving = savingReturnId === item.record.id;

                      return (
                        <div
                          key={item.record.id}
                          className="p-4 rounded-xl bg-white border border-slate-200 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="font-bold text-sm text-slate-900">
                                {item.record.title}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                                <span>
                                  Tag:{" "}
                                  <strong className="text-slate-700">
                                    {item.meta.assetTag || "—"}
                                  </strong>
                                </span>
                                <span>
                                  Serial:{" "}
                                  <strong className="text-slate-700">
                                    {item.meta.serialNumber || "—"}
                                  </strong>
                                </span>
                                <span>
                                  Category:{" "}
                                  <strong className="text-slate-700">
                                    {item.meta.assetCategory || "—"}
                                  </strong>
                                </span>
                                <span>
                                  Assigned:{" "}
                                  <strong className="text-slate-700">
                                    {item.assignedDate || "—"}
                                  </strong>
                                </span>
                              </div>
                            </div>

                            {!isReadOnly && !isInspecting && (
                              <button
                                type="button"
                                onClick={() => startReturnInspection(item)}
                                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                              >
                                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                <span>Mark Returned</span>
                              </button>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
                            <div className="inline-flex items-center gap-1.5">
                              <span className="text-slate-500 font-medium">
                                Condition When Allocated:
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${item.allocatedCondition.badgeClass}`}
                              >
                                {item.allocatedCondition.label}
                              </span>
                            </div>
                            <span className="text-slate-300">|</span>
                            <div className="inline-flex items-center gap-1.5">
                              <span className="text-slate-500 font-medium">
                                Current Condition:
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${item.currentCondition.badgeClass}`}
                              >
                                {item.currentCondition.label}
                              </span>
                            </div>
                          </div>

                          {!isReadOnly && isInspecting && (
                            <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-2.5">
                              <div className="text-xs font-bold text-indigo-900">
                                Asset Return Condition Inspection
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                                <div className="sm:col-span-4">
                                  <select
                                    value={returnCondition}
                                    onChange={(e) =>
                                      setReturnCondition(
                                        e.target.value as AssetCondition
                                      )
                                    }
                                    className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-800 whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    aria-label="Return Condition"
                                  >
                                    {ASSET_CONDITIONS.map((cond) => (
                                      <option
                                        key={cond.value}
                                        value={cond.value}
                                      >
                                        {cond.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="sm:col-span-5">
                                  <input
                                    type="text"
                                    value={returnNotes}
                                    onChange={(e) =>
                                      setReturnNotes(e.target.value)
                                    }
                                    placeholder="Handover notes (charger, scratches, accessories...)"
                                    className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                  />
                                </div>
                                <div className="sm:col-span-3 flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() =>
                                      confirmAssetReturn(clearanceRecord, item)
                                    }
                                    className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                                  >
                                    {isSaving ? "Saving..." : "Confirm Return"}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() => {
                                      setReturningAssetId(null);
                                      setReturnNotes("");
                                    }}
                                    className="px-2.5 py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-600 text-xs font-semibold cursor-pointer whitespace-nowrap"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Section B: Offboarding Documents Checklist */}
              <section className="space-y-3 pt-4 border-t border-slate-200">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-indigo-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Offboarding Documents Checklist
                  </h3>
                </div>
                {clearanceRecord.employeeId ? (
                  <LifecycleDocumentsPanel
                    phase="OFFBOARDING"
                    fixedEmployeeId={clearanceRecord.employeeId}
                    compact
                    hideTemplateManager
                  />
                ) : (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                    Assign an employee to this exit record to manage offboarding
                    documents.
                  </div>
                )}
              </section>
            </div>
          </div>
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
