"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import AppShell, { useWorkspaceSession } from "@/components/AppShell";
import SectionSubTabs from "@/components/SectionSubTabs";
import HrRecordsManager, {
  type HrRecordItem,
} from "@/components/HrRecordsManager";
import LifecycleDocumentsPanel from "@/components/LifecycleDocumentsPanel";
import { canWriteOnRoute } from "@/lib/rbac";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  LayoutGrid,
  List,
  Send,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";

const TASK_STAGES = [
  { id: "PENDING", label: "To-Do / Pending", color: "bg-amber-50/60 border-amber-200" },
  {
    id: "IN_PROGRESS",
    label: "In Progress",
    color: "bg-indigo-50/60 border-indigo-200",
  },
  {
    id: "COMPLETED",
    label: "Completed",
    color: "bg-emerald-50/60 border-emerald-200",
  },
];

function OnboardingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = searchParams.get("tab") || "dashboard";
  const focusedEmployeeId = searchParams.get("employeeId") || "";
  const { currentRouteAccess } = useWorkspaceSession();
  const isReadOnly = !canWriteOnRoute(currentRouteAccess);

  const [records, setRecords] = useState<HrRecordItem[]>([]);
  const [banner, setBanner] = useState("");
  const [taskView, setTaskView] = useState<"kanban" | "table">("kanban");

  // Convert to Employee Modal
  const [convertModal, setConvertModal] = useState<{
    cand: HrRecordItem;
    name: string;
    department: string;
    designation: string;
    monthlySalary: string;
    joinDate: string;
    employeeType: string;
    workType: string;
    gender: string;
    email: string;
  } | null>(null);
  const [converting, setConverting] = useState(false);

  const loadOnboarding = useCallback(async () => {
    const res = await fetch("/api/hr-records?module=ONBOARDING");
    if (res.ok) {
      const d = await res.json();
      setRecords(d.records || []);
    }
  }, []);

  useEffect(() => {
    loadOnboarding();
  }, [loadOnboarding]);

  const candidates = records.filter(
    (r) => r.category === "ONBOARDING_CANDIDATE"
  );
  const tasks = records.filter((r) => r.category === "ONBOARDING_TASK");
  const completedTasks = tasks.filter((t) => t.status === "COMPLETED").length;

  async function sendPortalLink(cand: HrRecordItem) {
    const res = await fetch(`/api/hr-records/${cand.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        meta: {
          ...(cand.meta || {}),
          portalSent: true,
          portalSentAt: new Date().toISOString().slice(0, 10),
        },
      }),
    });
    if (res.ok) {
      setBanner(
        `Self-service Onboarding Portal link dispatched to ${cand.title}!`
      );
      setTimeout(() => setBanner(""), 3000);
      await loadOnboarding();
    }
  }

  function openConvertModal(cand: HrRecordItem) {
    const parts = cand.title.split("—").map((s) => s.trim());
    const cleanName = parts[0] || cand.title;
    const guessedRole = parts[1] || cand.subtitle?.split("•")[0]?.trim() || "Associate";
    const metaEmail =
      typeof cand.meta?.email === "string" ? cand.meta.email.trim() : "";
    const subtitleEmailMatch = cand.subtitle?.match(
      /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i
    );
    const guessedEmail = metaEmail || subtitleEmailMatch?.[0] || "";
    setConvertModal({
      cand,
      name: cleanName,
      department: "Operations",
      designation: guessedRole,
      monthlySalary: "45000",
      joinDate: cand.date || new Date().toISOString().slice(0, 10),
      employeeType: "Permanent",
      workType: "On-Site",
      gender: "",
      email: guessedEmail,
    });
  }

  async function handleConvertCandidate(e: React.FormEvent) {
    e.preventDefault();
    if (!convertModal) return;
    setConverting(true);
    try {
      const empRes = await fetch("/api/attendance/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: convertModal.name,
          department: convertModal.department,
          designation: convertModal.designation,
          monthlySalary: Number(convertModal.monthlySalary) || 45000,
          joinDate: convertModal.joinDate,
          employeeType: convertModal.employeeType,
          workType: convertModal.workType,
          gender: convertModal.gender || undefined,
          email: convertModal.email.trim() || undefined,
        }),
      });
      if (empRes.ok) {
        const empData = await empRes.json();
        const createdEmpId = empData.employee?.id as string | undefined;
        const createdCode = empData.employee?.empCode || "EMP";
        await fetch(`/api/hr-records/${convertModal.cand.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "COMPLETED",
            amount: 100,
            meta: {
              ...(convertModal.cand.meta || {}),
              convertedEmpCode: createdCode,
              convertedEmpId: createdEmpId,
              employeeType: convertModal.employeeType,
              workType: convertModal.workType,
            },
          }),
        });
        await fetch("/api/hr-records", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            module: "ONBOARDING",
            category: "ONBOARDING_TASK",
            employeeId: createdEmpId,
            title: `Complete Onboarding Checklist & KYC — ${convertModal.name}`,
            subtitle: `${convertModal.employeeType} • ${convertModal.workType} • ${convertModal.designation}`,
            status: "PENDING",
            date: convertModal.joinDate,
          }),
        });
        setBanner(
          `${convertModal.name} converted to active Employee (${createdCode})!`
        );
        setTimeout(() => setBanner(""), 4000);
        setConvertModal(null);
        await loadOnboarding();
        router.push(
          createdEmpId
            ? "/onboarding?tab=tasks&employeeId=" + encodeURIComponent(createdEmpId)
            : "/onboarding?tab=tasks"
        );
      }
    } finally {
      setConverting(false);
    }
  }

  async function advanceTaskStatus(task: HrRecordItem, nextStatus: string) {
    const res = await fetch(`/api/hr-records/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) await loadOnboarding();
  }

  const renderCandidateActionsBoard = () => (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-bold text-slate-900 text-base">
            Incoming Joinees — Portal & Employee Conversion
          </h2>
          <p className="text-xs text-slate-500">
            Send pre-joining KYC portal links or convert verified joinees
            directly into active Employees
          </p>
        </div>
        <Link
          href="/onboarding?tab=tasks"
          className="text-xs font-semibold text-indigo-600 hover:underline whitespace-nowrap"
        >
          Onboarding Kanban →
        </Link>
      </div>
      {candidates.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500">
          No active onboarding candidates yet.
        </div>
      ) : (
        <div className="space-y-3">
          {candidates.map((c) => {
            const portalSent = Boolean(c.meta?.portalSent);
            const convertedCode = c.meta?.convertedEmpCode as
              | string
              | undefined;
            return (
              <div
                key={c.id}
                className="p-4 rounded-xl border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div>
                  <div className="font-bold text-slate-900 text-sm flex items-center gap-2">
                    <span>{c.title}</span>
                    {portalSent && (
                      <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-bold">
                        Portal Sent
                      </span>
                    )}
                    {convertedCode && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                        Employee: {convertedCode}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {c.subtitle || `Joining: ${c.date || "TBD"}`}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {c.amount != null && (
                    <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg">
                      {c.amount}% Ready
                    </span>
                  )}
                  {!isReadOnly && (
                    <>
                      <button
                        type="button"
                        onClick={() => sendPortalLink(c)}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span>
                          {portalSent ? "Resend Portal" : "Send Portal Link"}
                        </span>
                      </button>
                      {!convertedCode && (
                        <button
                          type="button"
                          onClick={() => openConvertModal(c)}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <UserPlus className="w-3.5 h-3.5 shrink-0" />
                          <span>Convert to Employee</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Onboarding
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Track incoming joinees, dispatch self-service KYC portals, convert to
          Employee & run Kanban induction tasks
        </p>
      </div>

      <SectionSubTabs sectionId="onboarding" activeTab={activeTab} />

      {banner && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{banner}</span>
        </div>
      )}

      {/* 1. DASHBOARD */}
      {activeTab === "dashboard" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Incoming Joinees</span>
                <UserCheck className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">
                {candidates.length}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Onboarding Tasks Completed</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-bold text-emerald-700 mt-2">
                {completedTasks} / {tasks.length}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                <span>Pending Checklist Items</span>
                <ClipboardList className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-amber-700 mt-2">
                {tasks.length - completedTasks}
              </div>
              <Link
                href="/onboarding?tab=documents"
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline mt-2"
              >
                Required Onboarding Documents Checklist →
              </Link>
            </div>
          </div>

          {renderCandidateActionsBoard()}
        </div>
      )}

      {/* 2. CANDIDATES */}
      {activeTab === "candidates" && (
        <div className="space-y-6">
          {renderCandidateActionsBoard()}

          <HrRecordsManager
            moduleName="ONBOARDING"
            category="ONBOARDING_CANDIDATE"
            heading="Onboarding Candidates Register"
            description="Track accepted-offer joinees, joining dates, assigned buddies & completion %"
            addButtonLabel="Add Onboarding Candidate"
            titleLabel="Candidate Name — Role"
            subtitleLabel="Department, Buddy & Document Status"
            showEmployee={false}
            amountLabel="Completion (%)"
            amountSuffix="%"
            dateLabel="Joining Date"
            statusOptions={["IN_PROGRESS", "COMPLETED", "PENDING"]}
            defaultStatus="IN_PROGRESS"
            onChanged={loadOnboarding}
          />
        </div>
      )}

      {/* 3. ONBOARDING TASKS (DOCUMENTS + KANBAN + TABLE) */}
      {activeTab === "tasks" && (
        <div className="space-y-5">
          {focusedEmployeeId && (
            <div className="px-4 py-3 rounded-2xl bg-indigo-50 border border-indigo-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <UserCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-indigo-900">
                    Focused on Newly Converted Employee
                  </div>
                  <div className="text-[11px] text-indigo-700">
                    Review &amp; send Company-Issued Letterhead documents (Offer Letter, NDA) and track KYC uploads below.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => router.replace("/onboarding?tab=tasks")}
                className="px-3 py-1.5 rounded-xl bg-white border border-indigo-200 hover:bg-indigo-100/70 text-indigo-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5 shrink-0" />
                <span>Clear Filter</span>
              </button>
            </div>
          )}

          <LifecycleDocumentsPanel
            phase="ONBOARDING"
            fixedEmployeeId={focusedEmployeeId || undefined}
          />

          <div className="bg-white rounded-2xl border border-slate-200/80 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTaskView("kanban")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  taskView === "kanban"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span>Onboarding Stage Kanban</span>
              </button>
              <button
                type="button"
                onClick={() => setTaskView("table")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  taskView === "table"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <List className="w-3.5 h-3.5 shrink-0" />
                <span>Checklist Table Manager</span>
              </button>
            </div>
          </div>

          {taskView === "kanban" ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {TASK_STAGES.map((st, idx) => {
                const colTasks = tasks.filter((t) => t.status === st.id);
                const next = TASK_STAGES[idx + 1];
                return (
                  <div
                    key={st.id}
                    className={`rounded-2xl border p-4 space-y-3 min-h-[260px] ${st.color}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        {st.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-xs font-bold text-slate-700">
                        {colTasks.length}
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {colTasks.map((t) => (
                        <div
                          key={t.id}
                          className="p-3.5 rounded-xl bg-white border border-slate-200/80 shadow-2xs space-y-2"
                        >
                          <div className="font-bold text-slate-900 text-sm">
                            {t.title}
                          </div>
                          {t.subtitle && (
                            <div className="text-xs text-slate-500">
                              {t.subtitle}
                            </div>
                          )}
                          {t.date && (
                            <div className="text-[11px] text-slate-400">
                              Due: {t.date}
                            </div>
                          )}
                          {!isReadOnly && next && (
                            <button
                              type="button"
                              onClick={() => advanceTaskStatus(t, next.id)}
                              className="w-full py-1.5 px-3 rounded-lg bg-slate-900 hover:bg-indigo-600 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <span>Move to {next.label}</span>
                              <ArrowRight className="w-3 h-3 shrink-0" />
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
              moduleName="ONBOARDING"
              category="ONBOARDING_TASK"
              heading="Onboarding Tasks & Induction Checklist"
              description="KYC verification, bank/PF enrollment, laptop setup & access card tasks"
              addButtonLabel="Add Onboarding Task"
              titleLabel="Checklist Task"
              subtitleLabel="Assigned Owner & Candidate Name"
              showEmployee={false}
              dateLabel="Due Date"
              statusOptions={["PENDING", "IN_PROGRESS", "COMPLETED"]}
              defaultStatus="PENDING"
              onChanged={loadOnboarding}
            />
          )}
        </div>
      )}

      {/* 4. DOCUMENTS CHECKLIST */}
      {activeTab === "documents" && (
        <LifecycleDocumentsPanel phase="ONBOARDING" />
      )}

      {/* Modal: Convert Onboarding Candidate to Employee */}
      {convertModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-indigo-100 bg-indigo-50/40 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  Convert Candidate to Active Employee
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Creates an active Employee record and opens their Onboarding Checklist &amp; Letterhead documents
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConvertModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-indigo-100/60 hover:text-indigo-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConvertCandidate} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                  Employee Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={convertModal.name}
                  onChange={(e) =>
                    setConvertModal({ ...convertModal, name: e.target.value })
                  }
                  className="h-10 w-full px-3.5 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Department *
                  </label>
                  <input
                    type="text"
                    required
                    value={convertModal.department}
                    onChange={(e) =>
                      setConvertModal({
                        ...convertModal,
                        department: e.target.value,
                      })
                    }
                    className="h-10 w-full px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Job Position *
                  </label>
                  <input
                    type="text"
                    required
                    value={convertModal.designation}
                    onChange={(e) =>
                      setConvertModal({
                        ...convertModal,
                        designation: e.target.value,
                      })
                    }
                    className="h-10 w-full px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Employee Type *
                  </label>
                  <select
                    value={convertModal.employeeType}
                    onChange={(e) =>
                      setConvertModal({
                        ...convertModal,
                        employeeType: e.target.value,
                      })
                    }
                    className="h-10 w-full min-w-0 truncate whitespace-nowrap px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    <option value="Permanent">Permanent</option>
                    <option value="Full-Time">Full-Time</option>
                    <option value="Contract">Contract</option>
                    <option value="Consultant">Consultant</option>
                    <option value="Part-Time">Part-Time</option>
                    <option value="Intern">Intern</option>
                    <option value="Freelancer">Freelancer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Work Type *
                  </label>
                  <select
                    value={convertModal.workType}
                    onChange={(e) =>
                      setConvertModal({
                        ...convertModal,
                        workType: e.target.value,
                      })
                    }
                    className="h-10 w-full min-w-0 truncate whitespace-nowrap px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    <option value="On-Site">On-Site</option>
                    <option value="Work From Home">Work From Home</option>
                    <option value="Hybrid">Hybrid</option>
                    <option value="Remote">Remote</option>
                    <option value="Field">Field</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Gender
                  </label>
                  <select
                    value={convertModal.gender}
                    onChange={(e) =>
                      setConvertModal({
                        ...convertModal,
                        gender: e.target.value,
                      })
                    }
                    className="h-10 w-full min-w-0 truncate whitespace-nowrap px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    <option value="">Select Gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Work / Personal Email
                  </label>
                  <input
                    type="email"
                    placeholder="name@company.com"
                    value={convertModal.email}
                    onChange={(e) =>
                      setConvertModal({
                        ...convertModal,
                        email: e.target.value,
                      })
                    }
                    className="h-10 w-full px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Monthly CTC / Salary (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={convertModal.monthlySalary}
                    onChange={(e) =>
                      setConvertModal({
                        ...convertModal,
                        monthlySalary: e.target.value,
                      })
                    }
                    className="h-10 w-full px-3 rounded-xl border border-slate-200 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Joining Date
                  </label>
                  <input
                    type="date"
                    value={convertModal.joinDate}
                    onChange={(e) =>
                      setConvertModal({
                        ...convertModal,
                        joinDate: e.target.value,
                      })
                    }
                    className="h-10 w-full px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setConvertModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={converting}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer transition-colors"
                >
                  {converting ? "Creating Employee..." : "Create Active Employee"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm text-slate-500">
            Loading onboarding workspace...
          </div>
        }
      >
        <OnboardingContent />
      </Suspense>
    </AppShell>
  );
}
