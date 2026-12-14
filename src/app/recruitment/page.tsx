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
import AppShell, { useWorkspaceSession } from "@/components/AppShell";
import SectionSubTabs from "@/components/SectionSubTabs";
import HrRecordsManager, {
  type HrRecordItem,
} from "@/components/HrRecordsManager";
import { canWriteOnRoute } from "@/lib/rbac";
import {
  ArrowRight,
  Briefcase,
  Calendar,
  CheckCircle2,
  LayoutGrid,
  List,
  Plus,
  Save,
  Search,
  Sparkles,
  Star,
  UserPlus,
  Users,
  X,
} from "lucide-react";

const PIPELINE_STAGES = [
  { id: "APPLIED", label: "Applied", color: "border-slate-300 bg-slate-50" },
  {
    id: "SCREENING",
    label: "Screening",
    color: "border-amber-300 bg-amber-50/50",
  },
  {
    id: "INTERVIEW",
    label: "Interview",
    color: "border-cyan-300 bg-cyan-50/50",
  },
  {
    id: "OFFER",
    label: "Offer Sent",
    color: "border-violet-300 bg-violet-50/50",
  },
  {
    id: "HIRED",
    label: "Hired (Onboarded)",
    color: "border-emerald-300 bg-emerald-50/50",
  },
];

const OFFER_STATUSES = ["Not Sent", "Offer Sent", "Accepted", "Joined"];

function RecruitmentContent() {
  const searchParams = useSearchParams();
  const { currentRouteAccess } = useWorkspaceSession();
  const isReadOnly = !canWriteOnRoute(currentRouteAccess);
  const activeTab = searchParams.get("tab") || "dashboard";

  const [allRecords, setAllRecords] = useState<HrRecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState("");

  // Pipeline filters
  const [pipeSearch, setPipeSearch] = useState("");
  const [pipeRoleFilter, setPipeRoleFilter] = useState("ALL");

  // Open Recruitments view mode & Quick Apply modal
  const [openRecView, setOpenRecView] = useState<"board" | "table">("board");
  const [openStatusFilter, setOpenStatusFilter] = useState<"ALL" | "OPEN">(
    "OPEN"
  );
  const [quickApplyJob, setQuickApplyJob] = useState<HrRecordItem | null>(null);
  const [applicantName, setApplicantName] = useState("");
  const [applicantEmail, setApplicantEmail] = useState("");
  const [applicantExp, setApplicantExp] = useState("");
  const [savingApply, setSavingApply] = useState(false);

  // Configuration sub-tab
  const [configSubTab, setConfigSubTab] = useState<
    "settings" | "rejections" | "skills"
  >("settings");
  const [configSaved, setConfigSaved] = useState("");
  const [configError, setConfigError] = useState("");
  const [savingConfig, setSavingConfig] = useState(false);
  const [autoSendSurvey, setAutoSendSurvey] = useState(true);
  const [offerValidityDays, setOfferValidityDays] = useState("7");

  const loadRecruitment = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/hr-records?module=RECRUITMENT");
      if (res.ok) {
        const d = await res.json();
        const records: HrRecordItem[] = d.records || [];
        setAllRecords(records);
        const cfg = records.find((r) => r.category === "CONFIG_PIPELINE");
        if (cfg) {
          const days =
            cfg.meta?.offerValidityDays !== undefined
              ? String(cfg.meta.offerValidityDays)
              : cfg.amount !== null && cfg.amount !== undefined
                ? String(cfg.amount)
                : "7";
          setOfferValidityDays(days);
          if (typeof cfg.meta?.autoSendSurvey === "boolean") {
            setAutoSendSurvey(cfg.meta.autoSendSurvey);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRecruitment();
  }, [loadRecruitment]);

  const candidates = useMemo(
    () => allRecords.filter((r) => r.category === "CANDIDATE"),
    [allRecords]
  );
  const openings = useMemo(
    () => allRecords.filter((r) => r.category === "JOB_OPENING"),
    [allRecords]
  );
  const interviews = useMemo(
    () => allRecords.filter((r) => r.category === "INTERVIEW"),
    [allRecords]
  );
  const talentPool = useMemo(
    () => allRecords.filter((r) => r.category === "TALENT_POOL"),
    [allRecords]
  );
  const pipelineConfigRecord = useMemo(
    () => allRecords.find((r) => r.category === "CONFIG_PIPELINE") || null,
    [allRecords]
  );

  async function handleSavePipelineConfig(e: React.FormEvent) {
    e.preventDefault();
    setConfigSaved("");
    setConfigError("");
    setSavingConfig(true);
    try {
      const parsedDays = Math.max(1, Number(offerValidityDays) || 7);
      const subtitle = `Offer validity: ${parsedDays} day${parsedDays === 1 ? "" : "s"} • Auto-send survey: ${autoSendSurvey ? "Enabled" : "Disabled"}`;
      const meta = {
        offerValidityDays: parsedDays,
        autoSendSurvey,
      };

      const res = pipelineConfigRecord
        ? await fetch(`/api/hr-records/${pipelineConfigRecord.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: "Pipeline & Offer Settings",
              subtitle,
              amount: parsedDays,
              meta,
            }),
          })
        : await fetch("/api/hr-records", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              module: "RECRUITMENT",
              category: "CONFIG_PIPELINE",
              title: "Pipeline & Offer Settings",
              subtitle,
              status: "ACTIVE",
              amount: parsedDays,
              meta,
            }),
          });

      const data = await res.json().catch(() => ({}));
      if (res.status === 202 || data.pendingApproval) {
        setConfigSaved(
          data.message ||
            "Recruitment workflow settings submitted for Admin / Manager approval."
        );
      } else if (res.ok) {
        setOfferValidityDays(String(parsedDays));
        setConfigSaved("Recruitment workflow settings saved!");
        setTimeout(() => setConfigSaved(""), 3500);
        await loadRecruitment();
      } else {
        setConfigError(data.error || "Failed to save recruitment settings.");
      }
    } catch {
      setConfigError("Failed to save recruitment settings.");
    } finally {
      setSavingConfig(false);
    }
  }

  const filteredPipelineCandidates = useMemo(() => {
    const q = pipeSearch.trim().toLowerCase();
    return candidates.filter((c) => {
      if (
        pipeRoleFilter !== "ALL" &&
        !(c.subtitle || "").toLowerCase().includes(pipeRoleFilter.toLowerCase())
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        (c.subtitle || "").toLowerCase().includes(q)
      );
    });
  }, [candidates, pipeSearch, pipeRoleFilter]);

  async function moveCandidateStage(cand: HrRecordItem, nextStage: string) {
    const nextMeta = {
      ...(cand.meta || {}),
      offerStatus:
        nextStage === "OFFER"
          ? "Offer Sent"
          : nextStage === "HIRED"
          ? "Accepted"
          : (cand.meta?.offerStatus as string) || "Not Sent",
    };
    const res = await fetch(`/api/hr-records/${cand.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStage, meta: nextMeta }),
    });
    if (res.ok) {
      if (nextStage === "HIRED") {
        setBanner(
          `${cand.title} moved to HIRED and automatically synced into Onboarding Candidates!`
        );
        setTimeout(() => setBanner(""), 3500);
      }
      await loadRecruitment();
    }
  }

  async function updateCandidateMeta(
    cand: HrRecordItem,
    patch: Record<string, unknown>
  ) {
    const res = await fetch(`/api/hr-records/${cand.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        meta: { ...(cand.meta || {}), ...patch },
      }),
    });
    if (res.ok) {
      await loadRecruitment();
    }
  }

  async function handleQuickApply(e: React.FormEvent) {
    e.preventDefault();
    if (!quickApplyJob || !applicantName.trim()) return;
    setSavingApply(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const res = await fetch("/api/hr-records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          module: "RECRUITMENT",
          category: "CANDIDATE",
          title: applicantName.trim(),
          subtitle: `${quickApplyJob.title} • ${
            applicantExp.trim() || "2+ yrs"
          } • ${applicantEmail.trim() || "applicant@email.com"}`,
          status: "APPLIED",
          date: today,
          meta: {
            jobOpeningId: quickApplyJob.id,
            jobTitle: quickApplyJob.title,
            rating: 4,
            offerStatus: "Not Sent",
          },
        }),
      });
      if (res.ok) {
        setQuickApplyJob(null);
        setApplicantName("");
        setApplicantEmail("");
        setApplicantExp("");
        setBanner(`Candidate added to ${quickApplyJob.title} pipeline!`);
        setTimeout(() => setBanner(""), 3000);
        await loadRecruitment();
      }
    } finally {
      setSavingApply(false);
    }
  }

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Recruitment
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Hiring pipeline with candidate ratings & auto-onboarding, open job
          board, interviews, surveys, skill zones & talent pool
        </p>
      </div>

      <SectionSubTabs sectionId="recruitment" activeTab={activeTab} />

      {banner && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{banner}</span>
        </div>
      )}

      {/* 1. DASHBOARD */}
      {activeTab === "dashboard" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Open Job Roles</span>
                <Briefcase className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">
                {openings.filter((o) => o.status === "OPEN").length}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Total Vacancies:{" "}
                {openings
                  .filter((o) => o.status === "OPEN")
                  .reduce((s, o) => s + (o.amount || 1), 0)}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Active Candidates</span>
                <Users className="w-4 h-4 text-cyan-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">
                {candidates.length}
              </div>
              <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                Hired: {candidates.filter((c) => c.status === "HIRED").length}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Scheduled Interviews</span>
                <Calendar className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">
                {interviews.filter((i) => i.status === "SCHEDULED").length}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Talent Pool</span>
                <Sparkles className="w-4 h-4 text-violet-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">
                {talentPool.length}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900 text-base">
                Pipeline Stage Conversion Funnel
              </h2>
              <Link
                href="/recruitment?tab=pipeline"
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                Open Interactive Kanban Pipeline →
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {PIPELINE_STAGES.map((st) => {
                const count = candidates.filter((c) => c.status === st.id).length;
                return (
                  <div
                    key={st.id}
                    className={`p-4 rounded-xl border ${st.color}`}
                  >
                    <div className="text-xs font-semibold text-slate-600">
                      {st.label}
                    </div>
                    <div className="text-2xl font-bold text-slate-900 mt-1">
                      {count}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 2. RECRUITMENT PIPELINE (HORILLA KANBAN + RATINGS + OFFER + AUTO-ONBOARDING) */}
      {activeTab === "pipeline" && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search candidate or skill..."
                  value={pipeSearch}
                  onChange={(e) => setPipeSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                />
              </div>
              <select
                value={pipeRoleFilter}
                onChange={(e) => setPipeRoleFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
              >
                <option value="ALL">All Open Requisitions</option>
                {openings.map((job) => (
                  <option key={job.id} value={job.title}>
                    {job.title}
                  </option>
                ))}
              </select>
            </div>

            {!isReadOnly && (
              <Link
                href="/recruitment?tab=candidates"
                className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
              >
                + Add / Import Candidates
              </Link>
            )}
          </div>

          {loading ? (
            <div className="p-12 text-center text-xs text-slate-500 bg-white rounded-2xl border border-slate-200">
              Loading pipeline...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3.5">
              {PIPELINE_STAGES.map((stage, idx) => {
                const stageCards = filteredPipelineCandidates.filter(
                  (c) => c.status === stage.id
                );
                const nextStage = PIPELINE_STAGES[idx + 1];
                return (
                  <div
                    key={stage.id}
                    className={`rounded-2xl border p-3.5 space-y-3 min-h-[320px] ${stage.color}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        {stage.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-bold text-slate-700">
                        {stageCards.length}
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {stageCards.map((cand) => {
                        const rating = Number(cand.meta?.rating || 0);
                        const offerStatus = String(
                          cand.meta?.offerStatus ||
                            (cand.status === "HIRED"
                              ? "Accepted"
                              : cand.status === "OFFER"
                              ? "Offer Sent"
                              : "Not Sent")
                        );
                        return (
                          <div
                            key={cand.id}
                            className="p-3 rounded-xl bg-white border border-slate-200/80 shadow-2xs space-y-2.5"
                          >
                            <div>
                              <div className="font-bold text-slate-900 text-sm">
                                {cand.title}
                              </div>
                              {cand.subtitle && (
                                <div className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                                  {cand.subtitle}
                                </div>
                              )}
                            </div>

                            {/* Horilla 1-5 Star Rating */}
                            <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                              <div className="flex items-center gap-0.5">
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <button
                                    key={star}
                                    type="button"
                                    disabled={isReadOnly}
                                    onClick={() =>
                                      updateCandidateMeta(cand, { rating: star })
                                    }
                                    className="cursor-pointer disabled:cursor-default"
                                    title={`Rate ${star} star(s)`}
                                  >
                                    <Star
                                      className={`w-3.5 h-3.5 ${
                                        star <= rating
                                          ? "fill-amber-400 text-amber-400"
                                          : "text-slate-300"
                                      }`}
                                    />
                                  </button>
                                ))}
                              </div>

                              <select
                                disabled={isReadOnly}
                                value={offerStatus}
                                onChange={(e) =>
                                  updateCandidateMeta(cand, {
                                    offerStatus: e.target.value,
                                  })
                                }
                                className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 disabled:opacity-75"
                              >
                                {OFFER_STATUSES.map((os) => (
                                  <option key={os} value={os}>
                                    {os}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {!isReadOnly && nextStage && (
                              <button
                                type="button"
                                onClick={() =>
                                  moveCandidateStage(cand, nextStage.id)
                                }
                                className={`w-full py-1.5 px-2.5 rounded-lg text-white text-[11px] font-semibold flex items-center justify-center gap-1 transition cursor-pointer ${
                                  nextStage.id === "HIRED"
                                    ? "bg-emerald-600 hover:bg-emerald-700"
                                    : "bg-slate-900 hover:bg-indigo-600"
                                }`}
                              >
                                <span>
                                  {nextStage.id === "HIRED"
                                    ? "Hire & Send to Onboarding"
                                    : `Move to ${nextStage.label}`}
                                </span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3. OPEN RECRUITMENTS (HORILLA JOB LISTINGS BOARD + QUICK APPLY) */}
      {activeTab === "open-recruitments" && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOpenRecView("board")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  openRecView === "board"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span>Open Job Listings Board</span>
              </button>
              <button
                type="button"
                onClick={() => setOpenRecView("table")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  openRecView === "table"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <List className="w-3.5 h-3.5 shrink-0" />
                <span>Manage Requisitions Table</span>
              </button>
            </div>

            {openRecView === "board" && (
              <div className="flex items-center gap-2 text-xs">
                {(["OPEN", "ALL"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setOpenStatusFilter(st)}
                    className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                      openStatusFilter === st
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {st === "OPEN" ? "Open Only" : "All Listings"}
                  </button>
                ))}
              </div>
            )}
          </div>

          {openRecView === "board" ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {openings
                .filter(
                  (o) =>
                    openStatusFilter === "ALL" ||
                    o.status === "OPEN" ||
                    o.status === "IN_PROGRESS"
                )
                .map((job) => {
                  const vacancies = Math.max(1, Number(job.amount || 1));
                  const appliedCount = candidates.filter((c) =>
                    (c.subtitle || "")
                      .toLowerCase()
                      .includes(job.title.toLowerCase().split(" ")[0])
                  ).length;
                  const fillPct = Math.min(
                    100,
                    Math.round((appliedCount / (vacancies * 3)) * 100)
                  );
                  return (
                    <div
                      key={job.id}
                      className="bg-white rounded-2xl border border-slate-200/80 p-5 flex flex-col justify-between gap-4 shadow-2xs"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-bold text-slate-900 text-base">
                              {job.title}
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {job.subtitle || "Full-Time • Corporate Office"}
                            </p>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                              job.status === "OPEN"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                          >
                            {job.status}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                            <span className="text-slate-400 block text-[10px] uppercase">
                              Vacancies
                            </span>
                            <span className="font-bold text-slate-900">
                              {vacancies} Seat{vacancies === 1 ? "" : "s"}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-indigo-50/60 border border-indigo-100">
                            <span className="text-indigo-600 block text-[10px] uppercase">
                              Applicants
                            </span>
                            <span className="font-bold text-indigo-900">
                              {appliedCount} Applied
                            </span>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] text-slate-500">
                            <span>Application Pipeline Fill</span>
                            <span>{fillPct}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full bg-indigo-600 rounded-full"
                              style={{ width: `${Math.max(12, fillPct)}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {!isReadOnly && (
                        <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => setQuickApplyJob(job)}
                            className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>+ Quick Apply Candidate</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          ) : (
            <HrRecordsManager
              moduleName="RECRUITMENT"
              category="JOB_OPENING"
              heading="Active Open Recruitments"
              description="Currently active hiring requisitions open for applications"
              addButtonLabel="Post Open Recruitment"
              titleLabel="Role / Position Title"
              subtitleLabel="Department, Location & CTC Range"
              showEmployee={false}
              amountLabel="Open Headcount"
              dateLabel="Posted Date"
              statusOptions={["OPEN", "IN_PROGRESS", "CLOSED"]}
              defaultStatus="OPEN"
              onChanged={loadRecruitment}
            />
          )}
        </div>
      )}

      {/* 4. CANDIDATES */}
      {activeTab === "candidates" && (
        <HrRecordsManager
          moduleName="RECRUITMENT"
          category="CANDIDATE"
          heading="Candidate Applications"
          description="Track applicants across Applied, Screening, Interview, Offer & Hired stages (moving to HIRED auto-creates Onboarding Candidate)"
          addButtonLabel="Add Candidate"
          titleLabel="Candidate Full Name"
          subtitleLabel="Applied Role, Experience & Contact Email"
          showEmployee={false}
          dateLabel="Application Date"
          statusOptions={[
            "APPLIED",
            "SCREENING",
            "INTERVIEW",
            "OFFER",
            "HIRED",
            "REJECTED",
          ]}
          defaultStatus="APPLIED"
          onChanged={loadRecruitment}
        />
      )}

      {/* 5. INTERVIEWS */}
      {activeTab === "interviews" && (
        <HrRecordsManager
          moduleName="RECRUITMENT"
          category="INTERVIEW"
          heading="Interview Schedules & Feedback"
          description="Coordinate technical, HR & culture-fit interview panels"
          addButtonLabel="Schedule Interview"
          titleLabel="Interview Round & Candidate"
          subtitleLabel="Interviewer Panel, Mode & Evaluation Notes"
          showEmployee={false}
          dateLabel="Interview Date"
          statusOptions={["SCHEDULED", "COMPLETED", "PENDING", "REJECTED"]}
          defaultStatus="SCHEDULED"
          onChanged={loadRecruitment}
        />
      )}

      {/* 6. JOB OPENINGS */}
      {activeTab === "job-openings" && (
        <HrRecordsManager
          moduleName="RECRUITMENT"
          category="JOB_OPENING"
          heading="All Job Openings & Requisitions"
          description="Complete directory of open, on-hold & filled job openings"
          addButtonLabel="Create Job Opening"
          titleLabel="Job Title"
          subtitleLabel="Department, Experience & Compensation Band"
          showEmployee={false}
          amountLabel="Positions"
          dateLabel="Target Opening Date"
          statusOptions={["OPEN", "CLOSED", "PENDING"]}
          defaultStatus="OPEN"
          onChanged={loadRecruitment}
        />
      )}

      {/* 7. RECRUITMENT SURVEY */}
      {activeTab === "survey" && (
        <HrRecordsManager
          moduleName="RECRUITMENT"
          category="SURVEY"
          heading="Recruitment Surveys & Screening Questionnaires"
          description="Manage pre-interview questionnaires & candidate experience feedback forms"
          addButtonLabel="New Survey Template"
          titleLabel="Survey Form Title"
          subtitleLabel="Stage Trigger & Question Summary"
          showEmployee={false}
          amountLabel="Responses Collected"
          showDate={false}
          statusOptions={["ACTIVE", "CLOSED"]}
          defaultStatus="ACTIVE"
          onChanged={loadRecruitment}
        />
      )}

      {/* 8. TALENT POOL & SKILL ZONES */}
      {activeTab === "talent-pool" && (
        <HrRecordsManager
          moduleName="RECRUITMENT"
          category="TALENT_POOL"
          subTabs={[
            {
              category: "TALENT_POOL",
              label: "Talent Pool Profiles",
              heading: "Talent Pool & Silver-Medalist Profiles",
              description:
                "Keep high-potential profiles warm for upcoming departmental openings",
              addButtonLabel: "Add to Talent Pool",
              titleLabel: "Candidate Name & Specialty",
              subtitleLabel: "Skill Zone, Portfolio & Contact",
              showEmployee: false,
              dateLabel: "Added Date",
              statusOptions: ["SHORTLISTED", "ACTIVE", "HIRED", "CLOSED"],
              defaultStatus: "SHORTLISTED",
            },
            {
              category: "SKILL_ZONE",
              label: "Skill Zones",
              heading: "Skill Zones Directory",
              description:
                "Categorize talent pool candidates by technical or operational domain",
              addButtonLabel: "Create Skill Zone",
              titleLabel: "Skill Zone Name (e.g., Full-Stack React / Supply Chain)",
              subtitleLabel: "Core Competencies & Target Roles",
              showEmployee: false,
              amountLabel: "Tagged Candidates",
              showDate: false,
              statusOptions: ["ACTIVE", "CLOSED"],
              defaultStatus: "ACTIVE",
            },
          ]}
          heading="Talent Pool & Skill Zones"
          description="Keep high-potential profiles organized by Skill Zone"
          addButtonLabel="Add to Talent Pool"
          titleLabel="Candidate Name & Specialty"
          subtitleLabel="Key Skills, Portfolio & Contact"
          showEmployee={false}
          dateLabel="Added Date"
          statusOptions={["SHORTLISTED", "ACTIVE", "HIRED", "CLOSED"]}
          defaultStatus="SHORTLISTED"
          onChanged={loadRecruitment}
        />
      )}

      {/* 9. CONFIGURATION */}
      {activeTab === "configuration" && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3 flex flex-wrap items-center gap-2">
            {(
              [
                { id: "settings", label: "Pipeline & Offer Settings" },
                { id: "rejections", label: "Candidate Rejection Reasons" },
                { id: "skills", label: "Skills & Skill Zones Master" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setConfigSubTab(t.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  configSubTab === t.id
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {configSubTab === "settings" && (
            <form
              onSubmit={handleSavePipelineConfig}
              className="bg-white rounded-2xl border border-slate-200/80 p-6 max-w-2xl space-y-5"
            >
              <div>
                <h2 className="font-bold text-slate-900 text-base">
                  Recruitment Pipeline Configuration
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Default rules for candidate screening, surveys & offer letters
                </p>
              </div>

              {configSaved && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{configSaved}</span>
                </div>
              )}

              {configError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                  {configError}
                </div>
              )}

              <fieldset
                disabled={isReadOnly || savingConfig}
                className="space-y-5 disabled:opacity-75"
              >
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Default Offer Letter Validity (Days)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={offerValidityDays}
                    onChange={(e) => setOfferValidityDays(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
                  />
                </div>

                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSendSurvey}
                    onChange={(e) => setAutoSendSurvey(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>
                    Automatically attach Pre-Interview Recruitment Survey at
                    Screening stage
                  </span>
                </label>
              </fieldset>

              {!isReadOnly && (
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {savingConfig
                      ? "Saving..."
                      : "Save Recruitment Settings"}
                  </span>
                </button>
              )}
            </form>
          )}

          {configSubTab === "rejections" && (
            <HrRecordsManager
              moduleName="RECRUITMENT"
              category="REJECTION_REASON"
              heading="Standard Candidate Rejection Reasons"
              description="Predefined rejection reasons used when archiving or declining candidates"
              addButtonLabel="Add Rejection Reason"
              titleLabel="Rejection Reason Title"
              subtitleLabel="Email Template / Stage Guidance"
              showEmployee={false}
              showDate={false}
              statusOptions={["ACTIVE", "CLOSED"]}
              defaultStatus="ACTIVE"
              onChanged={loadRecruitment}
            />
          )}

          {configSubTab === "skills" && (
            <HrRecordsManager
              moduleName="RECRUITMENT"
              category="SKILL_ZONE"
              heading="Skills & Skill Zones Master"
              description="Manage technical and operational skill zones for recruitment tagging"
              addButtonLabel="Add Skill Zone"
              titleLabel="Skill / Zone Name"
              subtitleLabel="Department & Evaluation Criteria"
              showEmployee={false}
              showDate={false}
              statusOptions={["ACTIVE", "CLOSED"]}
              defaultStatus="ACTIVE"
              onChanged={loadRecruitment}
            />
          )}
        </div>
      )}

      {/* Modal: Quick Apply Candidate */}
      {quickApplyJob && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">
                Quick Apply — {quickApplyJob.title}
              </h3>
              <button
                type="button"
                onClick={() => setQuickApplyJob(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleQuickApply} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  Candidate Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Priya Nair"
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  placeholder="priya.nair@email.com"
                  value={applicantEmail}
                  onChange={(e) => setApplicantEmail(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  Experience & Key Skills
                </label>
                <input
                  type="text"
                  placeholder="e.g., 4 yrs • React, Node.js"
                  value={applicantExp}
                  onChange={(e) => setApplicantExp(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setQuickApplyJob(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingApply}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{savingApply ? "Adding..." : "Add to Pipeline"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function RecruitmentPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm text-slate-500">
            Loading recruitment workspace...
          </div>
        }
      >
        <RecruitmentContent />
      </Suspense>
    </AppShell>
  );
}
