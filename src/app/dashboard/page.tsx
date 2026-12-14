"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import WorkspaceSetupChecklist from "@/components/WorkspaceSetupChecklist";
import DashboardLifecycleChecklist from "@/components/DashboardLifecycleChecklist";
import AppShell, { useWorkspaceSession } from "@/components/AppShell";
import {
  HolidayIconBadge,
  notifyHolidayIconsUpdated,
} from "@/components/HolidayFestiveIcon";
import { getHolidayTimingMeta, resolveHolidayOption } from "@/lib/holiday-icons";
import { formatOrdinal } from "@/lib/celebrations";
import {
  ArrowUpRight,
  Award,
  BellRing,
  BookOpenCheck,
  Boxes,
  Cake,
  CalendarCheck2,
  CalendarHeart,
  Check,
  CheckCircle2,
  Clock,
  FileSignature,
  FileText,
  FolderLock,
  IndianRupee,
  Laptop,
  Megaphone,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCircle2,
  Users,
  X,
} from "lucide-react";

interface AvailableRoleOption {
  roleName: string;
  label: string;
}

interface AnnouncementItem {
  id: string;
  title: string;
  message: string;
  priority: string;
  targetRoles?: string[];
  createdBy: string;
  expiresAt: string | null;
  createdAt: string;
}

interface CelebrationPerson {
  id: string;
  name: string;
  department: string;
  designation: string;
  photoUrl: string | null;
  dateLabel: string;
  daysAway: number;
  yearsCompleted?: number;
}

interface MarkedDaySummary {
  id: string;
  title: string;
  category: string;
  categoryLabel: string;
  icon: string;
  date: string;
  dateLabel: string;
  daysAway: number;
  originYear: number | null;
  yearsCompleted: number | null;
  personOrSubLabel: string;
  notes: string | null;
  isRecurringYearly: boolean;
}

interface ApprovalRequestItem {
  id: string;
  requesterName: string;
  requesterEmail: string;
  requesterRole: string;
  module: string;
  actionType: string;
  title: string;
  beforeData: Record<string, unknown>;
  proposedData: Record<string, unknown>;
  status: string;
  canReview?: boolean;
  reviewedBy: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

type DashboardNotificationCategory =
  | "APPROVALS"
  | "DOCUMENTS"
  | "LOANS_PAYROLL"
  | "ANNOUNCEMENTS";

type NotificationFilterTab = "ALL" | DashboardNotificationCategory;

interface DashboardNotificationItem {
  id: string;
  category: DashboardNotificationCategory;
  title: string;
  message: string;
  status: string;
  createdAt: string;
  href: string;
  actionLabel?: string;
  unread?: boolean;
}

interface DashboardPayload {
  user: {
    name: string;
    role: string;
    isFullAccess: boolean;
  };
  availableRoles?: AvailableRoleOption[];
  announcements: AnnouncementItem[];
  celebrations: {
    birthdays: CelebrationPerson[];
    anniversaries: CelebrationPerson[];
    markedDays?: MarkedDaySummary[];
  };
  customIcons?: unknown[];
  notifications?: DashboardNotificationItem[];
  widgets: {
    attendance?: {
      scope: "ALL" | "SELF";
      totalEmployees?: number;
      presentToday?: number;
      onLeaveToday?: number;
      pendingLeaves?: number;
      todayStatus?: string;
      todayCheckIn?: string | null;
      presentThisMonth?: number;
      freeLeaveQuota?: number;
    };
    salarySlip?: {
      scope: "ALL" | "SELF";
      month: string;
      employeeCount?: number;
      paidCount?: number;
      monthlyPayrollPool?: number;
      netPayable?: number;
      grossSalary?: number;
      status?: string;
      paidDate?: string | null;
      canGenerateSlip?: boolean;
    };
    documents?: {
      scope: "ALL" | "SELF";
      totalDocs: number;
      tdsDocs: number;
      ndaDocs?: number;
      ndaUploaded?: boolean;
    };
    policies?: {
      access: string;
      count: number;
      items: Array<{
        id: string;
        title: string;
        category: string;
        version: string;
        acknowledged: boolean;
      }>;
    };
    assets?: {
      scope: "ALL" | "SELF";
      count: number;
      items: Array<{
        id: string;
        title: string;
        status: string;
        category: string;
      }>;
    };
    stock?: {
      scope: "ALL" | "SELF";
      totalItems: number;
      lowStockCount: number;
    };
    holidays?: Array<{
      id: string;
      date: string;
      name: string;
      type: string;
      icon?: string | null;
      notes?: string | null;
    }>;
  };
}

function formatAttendanceStatusLabel(status?: string): string {
  if (!status) return "Not Marked";
  const normalized = status.trim().toUpperCase();
  const map: Record<string, string> = {
    NOT_MARKED: "Not Marked",
    UNMARKED: "Not Marked",
    PRESENT: "Present",
    ABSENT: "Absent",
    LATE: "Late",
    HALF_DAY: "Half Day",
    ON_LEAVE: "On Leave",
    HOLIDAY: "Holiday",
    WEEKEND: "Weekend",
  };
  if (map[normalized]) return map[normalized];
  return normalized
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatNotificationStatus(status?: string): {
  label: string;
  className: string;
} {
  const normalized = String(status || "INFO")
    .trim()
    .toUpperCase();
  switch (normalized) {
    case "ACTION_REQUIRED":
      return {
        label: "Action Required",
        className: "bg-rose-50 text-rose-700 border-rose-200",
      };
    case "PENDING":
      return {
        label: "Pending",
        className: "bg-amber-50 text-amber-800 border-amber-200",
      };
    case "APPROVED":
      return {
        label: "Approved",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    case "REJECTED":
      return {
        label: "Rejected",
        className: "bg-rose-50 text-rose-700 border-rose-200",
      };
    case "PAID":
      return {
        label: "Paid",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
      };
    default:
      return {
        label: "Info",
        className: "bg-indigo-50 text-indigo-700 border-indigo-200",
      };
  }
}

function getNotificationCategoryMeta(category: DashboardNotificationCategory): {
  label: string;
  iconBg: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  switch (category) {
    case "DOCUMENTS":
      return {
        label: "Documents & E-Sign",
        iconBg: "bg-violet-50 text-violet-600",
        Icon: FileSignature,
      };
    case "LOANS_PAYROLL":
      return {
        label: "Loans & Payroll",
        iconBg: "bg-emerald-50 text-emerald-600",
        Icon: IndianRupee,
      };
    case "ANNOUNCEMENTS":
      return {
        label: "Announcements & Events",
        iconBg: "bg-sky-50 text-sky-600",
        Icon: Megaphone,
      };
    default:
      return {
        label: "Update Requests",
        iconBg: "bg-amber-50 text-amber-600",
        Icon: BellRing,
      };
  }
}

function formatRoleLabel(
  roleName: string,
  roleLabelMap: Map<string, string>
): string {
  const normalized = String(roleName || "")
    .trim()
    .toUpperCase();
  if (!normalized) return "Member";
  const mapped = roleLabelMap.get(normalized);
  if (mapped) return mapped;
  return normalized
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function DashboardBody() {
  const {
    user,
    isFullAccess,
    refreshSession,
    dismissNotification,
    formatDate,
  } = useWorkspaceSession();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [approvals, setApprovals] = useState<ApprovalRequestItem[]>([]);
  const [canReviewApprovals, setCanReviewApprovals] = useState(false);
  const [notificationTab, setNotificationTab] =
    useState<NotificationFilterTab>("ALL");
  const [approvalFilter, setApprovalFilter] = useState<"PENDING" | "ALL">(
    "PENDING"
  );
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [rejectDialog, setRejectDialog] = useState<{
    id: string;
    title: string;
    note: string;
  } | null>(null);

  // Per-user dismissed notifications (persisted in localStorage)
  const dismissedStorageKey = `samanvay_dismissed_notifs_v1_${user?.id || "anon"}`;
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(dismissedStorageKey);
      if (!raw) {
        setDismissedIds([]);
        return;
      }
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setDismissedIds(
          parsed.filter(
            (v): v is string => typeof v === "string" && v.length > 0
          )
        );
      } else {
        setDismissedIds([]);
      }
    } catch {
      setDismissedIds([]);
    }
  }, [dismissedStorageKey]);

  const dismissedSet = useMemo(() => new Set(dismissedIds), [dismissedIds]);

  const persistDismissedIds = useCallback(
    (nextIds: string[]) => {
      setDismissedIds(nextIds);
      try {
        if (nextIds.length === 0) {
          window.localStorage.removeItem(dismissedStorageKey);
        } else {
          window.localStorage.setItem(
            dismissedStorageKey,
            JSON.stringify(nextIds)
          );
        }
      } catch {
        // Ignore storage quota or privacy mode errors
      }
    },
    [dismissedStorageKey]
  );

  const handleDismissNotificationItem = useCallback(
    (notifId: string, reviewedApprovalId?: string) => {
      if (!dismissedSet.has(notifId)) {
        persistDismissedIds([...dismissedIds, notifId]);
      }
      if (reviewedApprovalId) {
        void dismissNotification(reviewedApprovalId);
      }
    },
    [dismissedIds, dismissedSet, persistDismissedIds, dismissNotification]
  );

  const handleRestoreDismissedNotifications = useCallback(() => {
    persistDismissedIds([]);
  }, [persistDismissedIds]);

  // Announcement Modal
  const [showAnnModal, setShowAnnModal] = useState(false);
  const [annForm, setAnnForm] = useState({
    title: "",
    message: "",
    priority: "INFO",
    expiresAt: "",
    targetRoles: [] as string[],
  });
  const [savingAnn, setSavingAnn] = useState(false);

  const loadDashboard = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
      }
      try {
        const [dashRes, appRes] = await Promise.all([
          fetch("/api/dashboard"),
          fetch(`/api/approvals?status=${approvalFilter}`),
        ]);
        if (dashRes.ok) {
          const d = await dashRes.json();
          if (Array.isArray(d.customIcons)) {
            notifyHolidayIconsUpdated(d.customIcons);
          }
          setData(d);
        }
        if (appRes.ok) {
          const a = await appRes.json();
          setApprovals(a.requests || []);
          setCanReviewApprovals(Boolean(a.canReviewApprovals));
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [approvalFilter]
  );

  useEffect(() => {
    void loadDashboard();
    const onRefresh = () => {
      void loadDashboard(true);
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [loadDashboard]);

  async function handlePostAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    setSavingAnn(true);
    try {
      const res = await fetch("/api/dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: annForm.title,
          message: annForm.message,
          priority: annForm.priority,
          expiresAt: annForm.expiresAt || null,
          targetRoles: annForm.targetRoles,
        }),
      });
      if (res.ok) {
        setShowAnnModal(false);
        setAnnForm({
          title: "",
          message: "",
          priority: "INFO",
          expiresAt: "",
          targetRoles: [],
        });
        await loadDashboard();
      }
    } finally {
      setSavingAnn(false);
    }
  }

  async function handleDeleteAnnouncement(id: string) {
    if (!confirm("Remove this announcement from the dashboard?")) return;
    const res = await fetch(`/api/dashboard?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await loadDashboard();
    }
  }

  async function handleApprovalDecision(
    id: string,
    decision: "APPROVE" | "REJECT",
    noteOverride?: string
  ) {
    setProcessingId(id);
    try {
      const res = await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          decision,
          reviewNote: noteOverride?.trim() || null,
        }),
      });
      if (res.ok) {
        setRejectDialog(null);
        await loadDashboard();
        await refreshSession();
        window.dispatchEvent(new Event("opspulse:session-refresh"));
      } else {
        const err = await res.json().catch(() => ({}));
        alert(err.error || "Could not process approval request.");
      }
    } finally {
      setProcessingId(null);
    }
  }

  const availableRoles = useMemo<AvailableRoleOption[]>(() => {
    const fromApi = data?.availableRoles || [];
    if (fromApi.length > 0) return fromApi;
    return [
      { roleName: "ADMIN", label: "Admin" },
      { roleName: "MANAGER", label: "Manager" },
      { roleName: "EMPLOYEE", label: "Employee" },
      { roleName: "ACCOUNTANT", label: "Accountant" },
    ];
  }, [data?.availableRoles]);

  const roleLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of availableRoles) {
      map.set(r.roleName.trim().toUpperCase(), r.label || r.roleName);
    }
    return map;
  }, [availableRoles]);

  function toggleAnnTargetRole(roleName: string) {
    const normalized = roleName.trim().toUpperCase();
    setAnnForm((prev) => {
      const exists = prev.targetRoles.includes(normalized);
      const next = exists
        ? prev.targetRoles.filter((r) => r !== normalized)
        : [...prev.targetRoles, normalized];
      return { ...prev, targetRoles: next };
    });
  }

  const widgets = data?.widgets || {};
  const birthdays = data?.celebrations?.birthdays || [];
  const anniversaries = data?.celebrations?.anniversaries || [];
  const markedDays = data?.celebrations?.markedDays || [];
  const rawAnnouncements = data?.announcements || [];
  const seenAnnouncementKeys = new Set<string>();
  const announcements = rawAnnouncements.filter((ann) => {
    const key = `${(ann.title || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")}::${(ann.message || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")}`;
    if (seenAnnouncementKeys.has(key)) return false;
    seenAnnouncementKeys.add(key);
    return true;
  });

  const visibleApprovals = approvals.filter(
    (req) => !dismissedSet.has(`approval-${req.id}`)
  );
  const allNotifications = (data?.notifications || []).filter(
    (n) => !dismissedSet.has(n.id)
  );
  const docNotifications = allNotifications.filter(
    (n) => n.category === "DOCUMENTS"
  );
  const loanPayrollNotifications = allNotifications.filter(
    (n) => n.category === "LOANS_PAYROLL"
  );
  const announcementNotifications = allNotifications.filter(
    (n) => n.category === "ANNOUNCEMENTS"
  );
  const nonApprovalNotifications = allNotifications.filter(
    (n) => n.category !== "APPROVALS"
  );
  const totalUnifiedCount =
    visibleApprovals.length +
    docNotifications.length +
    loanPayrollNotifications.length +
    announcementNotifications.length;

  const visibleCategoryNotifications: DashboardNotificationItem[] =
    notificationTab === "DOCUMENTS"
      ? docNotifications
      : notificationTab === "LOANS_PAYROLL"
      ? loanPayrollNotifications
      : notificationTab === "ANNOUNCEMENTS"
      ? announcementNotifications
      : notificationTab === "ALL"
      ? nonApprovalNotifications
      : [];

  const showApprovalsSection =
    notificationTab === "ALL" || notificationTab === "APPROVALS";
  const showCategoryNotifications = notificationTab !== "APPROVALS";

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
      <WorkspaceSetupChecklist />
      {/* Top Greeting Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold mb-2">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>
              Signed in as {user?.role || data?.user?.role || "Member"}
              {isFullAccess
                ? " • Full Workspace & Approval Authority"
                : " • Personal Workspace (Own Items & Approval-Backed Updates)"}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Welcome back, {user?.name || data?.user?.name || "Team Member"}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isFullAccess
              ? "Live organization overview, announcements, celebrations & pending approval inbox"
              : "Your personalized dashboard showing announcements, celebrations & modules permitted for your role"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isFullAccess && (
            <button
              type="button"
              onClick={() => setShowAnnModal(true)}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Post Announcement</span>
            </button>
          )}
          <Link
            href="/my-profile"
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 flex items-center gap-2"
          >
            <UserCircle2 className="w-4 h-4 text-indigo-600" />
            <span>My Profile</span>
          </Link>
        </div>
      </div>

      {/* 1. ANNOUNCEMENT BAR */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-5 text-white shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-300">
            <Megaphone className="w-4 h-4 text-amber-400" />
            <span>Organization Announcements</span>
          </div>
          {isFullAccess && (
            <button
              type="button"
              onClick={() => setShowAnnModal(true)}
              className="text-xs font-semibold text-indigo-200 hover:text-white cursor-pointer"
            >
              + Add New
            </button>
          )}
        </div>

        {announcements.length === 0 ? (
          <div className="text-xs text-slate-300 py-1">
            No active announcements right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {announcements.map((ann) => {
              const pill =
                ann.priority === "IMPORTANT"
                  ? "bg-rose-500/25 text-rose-200 border-rose-400/40"
                  : ann.priority === "CELEBRATION"
                  ? "bg-amber-500/25 text-amber-200 border-amber-400/40"
                  : "bg-indigo-500/25 text-indigo-200 border-indigo-400/40";
              const targetRoles = Array.isArray(ann.targetRoles)
                ? ann.targetRoles
                : [];
              const audienceText =
                targetRoles.length === 0
                  ? "All Roles"
                  : `Roles: ${targetRoles
                      .map((r) => formatRoleLabel(r, roleLabelMap))
                      .join(", ")}`;
              return (
                <div
                  key={ann.id}
                  className="bg-white/8 border border-white/12 rounded-xl p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border whitespace-nowrap ${pill}`}
                      >
                        {ann.priority}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-white/10 text-slate-200 border-white/15 max-w-full">
                        <Users className="w-2.5 h-2.5 shrink-0 text-indigo-300" />
                        <span className="truncate">{audienceText}</span>
                      </span>
                      <span className="font-bold text-sm text-white break-words">
                        {ann.title}
                      </span>
                    </div>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      {ann.message}
                    </p>
                    <div className="text-[10px] text-slate-400 pt-0.5">
                      Posted by {ann.createdBy}
                      {ann.expiresAt
                        ? ` • Valid till ${formatDate(ann.expiresAt)}`
                        : ""}
                    </div>
                  </div>
                  {isFullAccess && (
                    <button
                      type="button"
                      onClick={() => handleDeleteAnnouncement(ann.id)}
                      title="Delete announcement"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-white/10 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* EMPLOYEE LIFECYCLE DOCUMENT CHECKLIST (AUTO-HIDES WHEN COMPLETE) */}
      <DashboardLifecycleChecklist />

      {/* 2. BIRTHDAY, WORK ANNIVERSARY & COMPANY MARKED DAYS */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {/* Birthdays Card */}
        <div className="bg-white rounded-2xl border border-rose-200/70 shadow-2xs p-5 space-y-3 flex flex-col justify-between min-w-0">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <Cake className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Birthday Reminders
                  </h2>
                  <p className="text-xs text-slate-500">
                    Team birthdays (next 45 days)
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 text-xs font-bold">
                {birthdays.length}
              </span>
            </div>

            {birthdays.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 px-3 text-center bg-slate-50/70 rounded-xl">
                {isFullAccess
                  ? "No birthdays in the next 45 days. Add employee Date of Birth to track reminders!"
                  : "No upcoming team birthdays in the next 45 days."}
              </div>
            ) : (
              <div className="space-y-2">
                {birthdays.map((b) => (
                  <div
                    key={b.id}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                      b.daysAway === 0
                        ? "bg-rose-50/80 border-rose-300"
                        : "bg-slate-50/60 border-slate-200/70"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-full bg-rose-100 text-rose-700 font-bold text-xs flex items-center justify-center overflow-hidden shrink-0">
                        {b.photoUrl ? (
                          <img
                            src={b.photoUrl}
                            alt={b.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          b.name.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {b.name}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {b.designation} • {b.department}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap inline-block ${
                          b.daysAway === 0
                            ? "bg-rose-600 text-white"
                            : "bg-white border border-rose-200 text-rose-700"
                        }`}
                      >
                        {b.daysAway === 0
                          ? "🎉 Today!"
                          : b.daysAway === 1
                          ? "Tomorrow"
                          : `In ${b.daysAway}d (${b.dateLabel})`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <Link
            href="/holidays?tab=celebrations-calendar"
            data-ro-keep="true"
            className="text-xs font-bold text-rose-700 hover:underline pt-1 inline-block"
          >
            View all birthdays on Company Calendar →
          </Link>
        </div>

        {/* Work Anniversaries Card */}
        <div className="bg-white rounded-2xl border border-amber-200/80 shadow-2xs p-5 space-y-3 flex flex-col justify-between min-w-0">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Work Anniversaries
                  </h2>
                  <p className="text-xs text-slate-500">
                    Celebrating team milestones
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 text-xs font-bold">
                {anniversaries.length}
              </span>
            </div>

            {anniversaries.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 text-center bg-slate-50/70 rounded-xl">
                No work anniversaries in the next 45 days.
              </div>
            ) : (
              <div className="space-y-2">
                {anniversaries.map((a) => (
                  <div
                    key={a.id}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                      a.daysAway === 0
                        ? "bg-amber-50/80 border-amber-300"
                        : "bg-slate-50/60 border-slate-200/70"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-800 font-bold text-xs flex items-center justify-center overflow-hidden shrink-0">
                        {a.photoUrl ? (
                          <img
                            src={a.photoUrl}
                            alt={a.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          a.name.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {a.name}
                        </div>
                        <div className="flex items-center gap-1.5 min-w-0 mt-0.5">
                          <span className="px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-900 text-[10px] font-extrabold shrink-0 whitespace-nowrap">
                            {a.yearsCompleted} Yr
                            {a.yearsCompleted === 1 ? "" : "s"}
                          </span>
                          <span className="text-[11px] text-slate-500 truncate">
                            {a.designation} • {a.department}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap inline-block ${
                          a.daysAway === 0
                            ? "bg-amber-600 text-white"
                            : "bg-white border border-amber-200 text-amber-800"
                        }`}
                      >
                        {a.daysAway === 0
                          ? "🏆 Today!"
                          : a.daysAway === 1
                          ? "Tomorrow"
                          : `In ${a.daysAway}d (${a.dateLabel})`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <Link
            href="/holidays?tab=celebrations-calendar"
            data-ro-keep="true"
            className="text-xs font-bold text-amber-800 hover:underline pt-1 inline-block"
          >
            View anniversaries on Company Calendar →
          </Link>
        </div>

        {/* Company Founding & Manually Marked Special Days Card */}
        <div
          data-testid="dashboard-marked-days-card"
          className="bg-white rounded-2xl border border-indigo-200/80 shadow-2xs p-5 space-y-3 flex flex-col justify-between min-w-0 md:col-span-2 xl:col-span-1"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HolidayIconBadge iconId="company-founding" size="sm" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Company Milestones &amp; Marked Days
                  </h2>
                  <p className="text-xs text-slate-500">
                    Founding day, special birthdays &amp; events
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 text-xs font-bold shrink-0">
                {markedDays.length}
              </span>
            </div>

            {markedDays.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 px-3 text-center bg-indigo-50/40 rounded-xl border border-dashed border-indigo-200 space-y-2">
                <div>
                  No company founding day or special celebrations marked yet.
                </div>
                {isFullAccess && (
                  <Link
                    href="/holidays?tab=celebrations-calendar&action=mark-day"
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold hover:bg-indigo-700"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Mark Company Founding Day</span>
                  </Link>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {markedDays.slice(0, 4).map((md) => {
                  const opt = resolveHolidayOption({
                    name: md.title,
                    type: "COMPANY",
                    icon: md.icon,
                  });
                  return (
                    <div
                      key={md.id}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2.5 ${opt.theme.border} ${opt.theme.cardBg}`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <HolidayIconBadge
                          iconId={md.icon}
                          holiday={{
                            name: md.title,
                            type: "COMPANY",
                            icon: md.icon,
                          }}
                          size="xs"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {md.title}
                          </div>
                          <div className="flex items-center gap-1.5 min-w-0 mt-0.5">
                            {md.yearsCompleted != null &&
                              md.yearsCompleted >= 1 && (
                                <span className="px-1.5 py-0.2 rounded-full bg-white/90 border border-indigo-200 text-indigo-800 text-[10px] font-extrabold shrink-0 whitespace-nowrap">
                                  {formatOrdinal(md.yearsCompleted)} Yr
                                </span>
                              )}
                            <span className="text-[11px] text-slate-500 truncate">
                              {md.originYear
                                ? `Founded ${md.originYear} • ${md.categoryLabel}`
                                : md.personOrSubLabel || md.categoryLabel}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap inline-block ${
                            md.daysAway === 0
                              ? "bg-indigo-600 text-white"
                              : "bg-white border border-indigo-200 text-indigo-800"
                          }`}
                        >
                          {md.daysAway === 0
                            ? "🎉 Today!"
                            : md.daysAway === 1
                            ? "Tomorrow"
                            : md.daysAway < 0
                            ? md.dateLabel
                            : `In ${md.daysAway}d (${md.dateLabel})`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <Link
              href="/holidays?tab=celebrations-calendar"
              data-ro-keep="true"
              className="text-xs font-bold text-indigo-700 hover:underline"
            >
              Company Calendar →
            </Link>
            {isFullAccess && (
              <Link
                href="/holidays?tab=celebrations-calendar&action=mark-day"
                className="text-xs font-bold text-violet-700 hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                <span>Mark Special Day</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* 3. ROLE-SCOPED MODULE WIDGETS (ONLY MODULES THIS ROLE HAS ACCESS TO) */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
          Loading your permitted workspace widgets...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {/* Attendance & Leave Widget */}
          {widgets.attendance && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 flex flex-col justify-between space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <CalendarCheck2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Attendance & Leave
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {widgets.attendance.scope === "ALL"
                        ? "Organization-wide attendance today"
                        : "Your personal attendance & leave balance"}
                    </p>
                  </div>
                </div>
              </div>

              {widgets.attendance.scope === "ALL" ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-center">
                  <div className="p-2.5 rounded-xl bg-emerald-50/70 min-w-0">
                    <div className="text-lg font-extrabold text-emerald-700">
                      {widgets.attendance.presentToday ?? 0}
                    </div>
                    <div className="text-[10px] font-semibold text-emerald-800 uppercase">
                      Present
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-amber-50/70 min-w-0">
                    <div className="text-lg font-extrabold text-amber-700">
                      {widgets.attendance.onLeaveToday ?? 0}
                    </div>
                    <div className="text-[10px] font-semibold text-amber-800 uppercase">
                      On Leave
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-100 min-w-0">
                    <div className="text-lg font-extrabold text-slate-800">
                      {widgets.attendance.totalEmployees ?? 0}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-600 uppercase">
                      Active Staff
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-center">
                  <div className="p-2.5 rounded-xl bg-indigo-50/70 min-w-0">
                    <div className="text-xs font-extrabold text-indigo-800">
                      {formatAttendanceStatusLabel(widgets.attendance.todayStatus)}
                    </div>
                    <div className="text-[10px] text-indigo-600 mt-0.5">
                      Today
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-50/70 min-w-0">
                    <div className="text-lg font-extrabold text-emerald-700">
                      {widgets.attendance.presentThisMonth ?? 0}d
                    </div>
                    <div className="text-[10px] text-emerald-800">
                      This Month
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-teal-50/70 min-w-0">
                    <div className="text-lg font-extrabold text-teal-700">
                      {widgets.attendance.freeLeaveQuota ?? 0}d
                    </div>
                    <div className="text-[10px] text-teal-800">Free Quota</div>
                  </div>
                </div>
              )}

              <Link
                href={
                  widgets.attendance.scope === "ALL"
                    ? "/attendance?tab=dashboard"
                    : "/attendance?tab=my-attendances"
                }
                className="text-xs font-bold text-indigo-600 hover:text-indigo-700"
              >
                Open Attendance & Leave →
              </Link>
            </div>
          )}

          {/* Salary Slip / Payroll Widget */}
          {widgets.salarySlip && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 flex flex-col justify-between space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <IndianRupee className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Salary Slip ({widgets.salarySlip.month})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {widgets.salarySlip.scope === "ALL"
                      ? "Monthly payroll & custom payslip studio"
                      : "Your personal monthly salary slip"}
                  </p>
                </div>
              </div>

              {widgets.salarySlip.scope === "ALL" ? (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] text-slate-500 uppercase font-semibold">
                      Active Monthly CTC Pool
                    </div>
                    <div className="text-xl font-extrabold text-slate-900">
                      ₹
                      {(
                        widgets.salarySlip.monthlyPayrollPool || 0
                      ).toLocaleString("en-IN")}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg">
                      {widgets.salarySlip.employeeCount} Staff
                    </span>
                    <span className="text-[11px] font-semibold text-emerald-700">
                      {widgets.salarySlip.paidCount ?? 0} Paid
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200/70 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] text-indigo-700 uppercase font-semibold">
                      Your Net Payable ({widgets.salarySlip.status})
                    </div>
                    <div className="text-xl font-extrabold text-slate-900">
                      ₹
                      {(widgets.salarySlip.netPayable || 0).toLocaleString(
                        "en-IN",
                        { maximumFractionDigits: 2 }
                      )}
                    </div>
                    {widgets.salarySlip.status !== "PAID" && (
                      <div className="text-[11px] text-amber-700 font-medium mt-0.5">
                        Payroll {widgets.salarySlip.status} — Slip unlocks once marked Paid
                      </div>
                    )}
                  </div>
                  <FileText className="w-6 h-6 text-indigo-400" />
                </div>
              )}

              <Link
                href="/salary-slips"
                className="text-xs font-bold text-indigo-600 hover:text-indigo-700"
              >
                {widgets.salarySlip.scope === "SELF" &&
                widgets.salarySlip.status === "PAID"
                  ? `View Salary Slip${
                      widgets.salarySlip.paidDate
                        ? ` (Paid ${formatDate(widgets.salarySlip.paidDate)})`
                        : ""
                    } →`
                  : "View Salary Slip →"}
              </Link>
            </div>
          )}

          {/* Documents, NDA & TDS Certificates Widget */}
          {widgets.documents && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 flex flex-col justify-between space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center">
                  <FolderLock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Documents, NDA & TDS
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {widgets.documents.scope === "ALL"
                      ? "Employee compliance vault & Form 16 TDS"
                      : "Your personal NDA, KYC & TDS certificates"}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-violet-50/70">
                  <div className="text-lg font-extrabold text-violet-800">
                    {widgets.documents.totalDocs}
                  </div>
                  <div className="text-[11px] text-violet-700 font-medium">
                    {widgets.documents.scope === "ALL"
                      ? "Vault Documents"
                      : "My Documents"}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50/70">
                  <div className="text-lg font-extrabold text-amber-800">
                    {widgets.documents.tdsDocs}
                  </div>
                  <div className="text-[11px] text-amber-800 font-medium">
                    TDS Certificates
                  </div>
                </div>
              </div>

              <Link
                href="/documents"
                className="text-xs font-bold text-indigo-600 hover:text-indigo-700"
              >
                Open Documents & TDS Vault →
              </Link>
            </div>
          )}

          {/* Organization Policies Widget */}
          {widgets.policies && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 flex flex-col justify-between space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
                    <BookOpenCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900">
                      Organization Policies
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {widgets.policies.count} active company policies
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-600 whitespace-nowrap shrink-0">
                  {widgets.policies.access === "WRITE"
                    ? "Read & Write"
                    : "Read Only"}
                </span>
              </div>

              <div className="space-y-1.5">
                {widgets.policies.items.slice(0, 3).map((pol) => (
                  <div
                    key={pol.id}
                    className="text-xs flex items-center justify-between py-1 border-b border-slate-100 last:border-0"
                  >
                    <span className="font-semibold text-slate-700 truncate pr-2">
                      {pol.title}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        pol.acknowledged
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {pol.acknowledged ? "Acknowledged" : "Read Pending"}
                    </span>
                  </div>
                ))}
              </div>

              <Link
                href="/policies"
                className="text-xs font-bold text-indigo-600 hover:text-indigo-700"
              >
                Read Organization Policies →
              </Link>
            </div>
          )}

          {/* Assets Widget */}
          {widgets.assets && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 flex flex-col justify-between space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-cyan-50 text-cyan-600 flex items-center justify-center">
                  <Laptop className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Assets</h3>
                  <p className="text-[11px] text-slate-500">
                    {widgets.assets.scope === "ALL"
                      ? "All allocated & available assets"
                      : "Your assigned assets & requests"}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="text-lg font-extrabold text-slate-900">
                  {widgets.assets.count} Record
                  {widgets.assets.count === 1 ? "" : "s"}
                </div>
                <div className="text-xs text-slate-500 truncate mt-0.5">
                  {widgets.assets.items[0]?.title || "No asset items yet"}
                </div>
              </div>

              <Link
                href="/assets?tab=requests-allocation"
                className="text-xs font-bold text-indigo-600 hover:text-indigo-700"
              >
                Open Assets →
              </Link>
            </div>
          )}

          {/* Stock Widget */}
          {widgets.stock && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 flex flex-col justify-between space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
                  <Boxes className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Stock</h3>
                  <p className="text-[11px] text-slate-500">
                    {widgets.stock.scope === "ALL"
                      ? "All inventory categories"
                      : "Your created stock items"}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-50">
                  <div className="text-lg font-extrabold text-slate-900">
                    {widgets.stock.totalItems}
                  </div>
                  <div className="text-[11px] text-slate-500">Stock Items</div>
                </div>
                <div className="p-3 rounded-xl bg-rose-50/70">
                  <div className="text-lg font-extrabold text-rose-700">
                    {widgets.stock.lowStockCount}
                  </div>
                  <div className="text-[11px] text-rose-700">Low Stock</div>
                </div>
              </div>

              <Link
                href="/stock"
                className="text-xs font-bold text-indigo-600 hover:text-indigo-700"
              >
                Open Stock Manager →
              </Link>
            </div>
          )}

          {/* Upcoming Holidays Widget */}
          {widgets.holidays && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 flex flex-col justify-between space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-100 to-rose-100 border border-amber-200 text-rose-600 flex items-center justify-center">
                    <CalendarHeart className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Public &amp; Festival Holidays
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Upcoming &amp; seasonal celebrations
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                {widgets.holidays.length === 0 ? (
                  <div className="text-xs text-slate-400 py-4 text-center rounded-xl border border-dashed border-slate-200">
                    No declared holidays listed.
                  </div>
                ) : (
                  widgets.holidays.map((h) => {
                    const opt = resolveHolidayOption(h);
                    const timing = getHolidayTimingMeta(h.date);
                    return (
                      <div
                        key={h.id}
                        className={`flex items-center justify-between gap-2.5 p-2 rounded-xl border ${opt.theme.border} ${opt.theme.cardBg}`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <HolidayIconBadge holiday={h} size="xs" />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {h.name}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {timing.shortWeekday} •{" "}
                              {(h.notes || "").trim() || opt.label}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col items-end shrink-0 gap-0.5">
                          <span className="font-mono text-[10px] font-bold text-slate-700">
                            {formatDate(h.date)}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold leading-none ${
                              timing.status === "TODAY"
                                ? "bg-emerald-600 text-white"
                                : timing.status === "UPCOMING"
                                ? `${opt.theme.pillBg} ${opt.theme.pillText} border ${opt.theme.pillBorder}`
                                : "bg-white/80 text-slate-500 border border-slate-200"
                            }`}
                          >
                            {timing.countdownLabel}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <Link
                href="/holidays?tab=public-holidays"
                data-ro-keep="true"
                className="text-xs font-bold text-indigo-600 hover:text-indigo-700"
              >
                Explore Festive Holiday Calendar →
              </Link>
            </div>
          )}
        </div>
      )}

      {/* 4. UNIFIED NOTIFICATIONS & UPDATE REQUESTS CENTER (#approvals) */}
      <div
        id="approvals"
        className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden"
      >
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <BellRing className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900">
                  Notifications &amp; Update Requests
                </h2>
                <p className="text-xs text-slate-500">
                  {isFullAccess || canReviewApprovals
                    ? "Unified workspace inbox for approval requests, e-signatures, loans, salary slips, announcements & upcoming events."
                    : "Track your submitted update requests, pending e-signatures, loan proposals, salary slips & upcoming company events."}
                </p>
              </div>
            </div>

            {(showApprovalsSection || dismissedIds.length > 0) && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {dismissedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRestoreDismissedNotifications}
                    className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Restore removed ({dismissedIds.length})</span>
                  </button>
                )}
                {showApprovalsSection && (
                  <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 gap-1 w-fit shrink-0">
                    {(["PENDING", "ALL"] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setApprovalFilter(st)}
                        className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center whitespace-nowrap shrink-0 transition cursor-pointer ${
                          approvalFilter === st
                            ? "bg-white text-slate-900 shadow-2xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {st === "PENDING" ? "Pending Only" : "All History"}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Unified Single-Line Category Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {(
              [
                { id: "ALL", label: `All (${totalUnifiedCount})` },
                {
                  id: "APPROVALS",
                  label: `Update Requests (${visibleApprovals.length})`,
                },
                {
                  id: "DOCUMENTS",
                  label: `Documents & E-Sign (${docNotifications.length})`,
                },
                {
                  id: "LOANS_PAYROLL",
                  label: `Loans & Payroll (${loanPayrollNotifications.length})`,
                },
                {
                  id: "ANNOUNCEMENTS",
                  label: `Announcements & Events (${announcementNotifications.length})`,
                },
              ] as Array<{ id: NotificationFilterTab; label: string }>
            ).map((tab) => {
              const active = notificationTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setNotificationTab(tab.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center whitespace-nowrap shrink-0 border transition cursor-pointer ${
                    active
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                      : "bg-slate-50 text-slate-700 border-slate-200/80 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Empty State */}
        {(notificationTab === "APPROVALS" && visibleApprovals.length === 0) ||
        (notificationTab !== "APPROVALS" &&
          notificationTab !== "ALL" &&
          visibleCategoryNotifications.length === 0) ||
        (notificationTab === "ALL" &&
          visibleApprovals.length === 0 &&
          visibleCategoryNotifications.length === 0) ? (
          <div className="p-8 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <CheckCircle2 className="w-7 h-7 text-emerald-500" />
            <span>
              {notificationTab === "APPROVALS"
                ? approvalFilter === "PENDING"
                  ? "All caught up! No pending update requests."
                  : "No update requests recorded yet."
                : notificationTab === "DOCUMENTS"
                ? "No pending e-signatures or recent vault documents."
                : notificationTab === "LOANS_PAYROLL"
                ? "No actionable loans or recent salary slip notifications."
                : notificationTab === "ANNOUNCEMENTS"
                ? "No active announcements or events in the next 7 days."
                : "All caught up! No active notifications or pending requests."}
            </span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {/* Inline Actionable Update Requests (Approval Workflow) */}
            {showApprovalsSection &&
              visibleApprovals.map((req) => {
                const isReviewedDecision =
                  req.status === "APPROVED" || req.status === "REJECTED";
                const badge =
                  req.status === "APPROVED"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : req.status === "REJECTED"
                    ? "bg-rose-50 text-rose-700 border-rose-200"
                    : "bg-amber-50 text-amber-800 border-amber-200";

                return (
                  <div
                    key={req.id}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/60"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase whitespace-nowrap ${badge}`}
                        >
                          {req.status}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold uppercase whitespace-nowrap">
                          {req.module} • {req.actionType}
                        </span>
                        <span className="text-xs text-slate-500 break-words">
                          by{" "}
                          <b className="text-slate-800">{req.requesterName}</b>{" "}
                          ({req.requesterRole})
                        </span>
                      </div>

                      <div className="text-sm font-bold text-slate-900 break-words">
                        {req.title}
                      </div>

                      {Object.keys(req.beforeData || {}).length > 0 ? (
                        <div className="text-[11px] text-slate-700 bg-slate-50 border border-slate-200/70 rounded-xl px-3 py-2 flex flex-wrap gap-x-4 gap-y-1">
                          {Object.keys(req.proposedData || {})
                            .filter(
                              (k) => k !== "photoUrl" && k !== "fileDataUrl"
                            )
                            .map((k) => (
                              <span key={k} className="break-words">
                                <b className="text-slate-800">{k}:</b>{" "}
                                <span className="line-through text-slate-400">
                                  {String(
                                    (
                                      req.beforeData as Record<string, unknown>
                                    )?.[k] ?? "—"
                                  )}
                                </span>{" "}
                                →{" "}
                                <b className="text-indigo-700">
                                  {String(
                                    (
                                      req.proposedData as Record<
                                        string,
                                        unknown
                                      >
                                    )?.[k] ?? "—"
                                  )}
                                </b>
                              </span>
                            ))}
                        </div>
                      ) : req.actionType === "CREATE_LEAVE" ? (
                        <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-xl p-3 space-y-2">
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                            <span>
                              <b className="text-slate-800">Dates:</b>{" "}
                              {req.proposedData?.startDate
                                ? formatDate(String(req.proposedData.startDate))
                                : "—"}
                              {req.proposedData?.endDate &&
                              req.proposedData?.endDate !==
                                req.proposedData?.startDate
                                ? ` → ${formatDate(
                                    String(req.proposedData.endDate)
                                  )}`
                                : ""}
                            </span>
                            <span>
                              <b className="text-slate-800">Total Days:</b>{" "}
                              {String(req.proposedData?.daysCount ?? "—")}d
                            </span>
                            {Number(req.proposedData?.paidPortionDays || 0) >
                              0 && (
                              <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 font-semibold">
                                Free:{" "}
                                {String(req.proposedData.paidPortionDays)}d
                              </span>
                            )}
                            {Number(req.proposedData?.unpaidPortionDays || 0) >
                              0 && (
                              <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 font-semibold">
                                Unpaid:{" "}
                                {String(req.proposedData.unpaidPortionDays)}d
                              </span>
                            )}
                          </div>
                          {Boolean(req.proposedData?.reason) && (
                            <div className="bg-white border border-slate-200/80 rounded-lg p-2.5 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                              {String(req.proposedData.reason)}
                            </div>
                          )}
                        </div>
                      ) : Boolean(req.proposedData?.subtitle) ? (
                        <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-xl p-3 space-y-1">
                          {Boolean(req.proposedData?.title) && (
                            <div className="font-semibold text-slate-900">
                              {String(req.proposedData.title)}
                            </div>
                          )}
                          <div className="whitespace-pre-wrap leading-relaxed text-slate-700">
                            {String(req.proposedData.subtitle)}
                          </div>
                        </div>
                      ) : (
                        <div className="text-[11px] font-mono text-slate-600 bg-slate-50 border border-slate-200/70 rounded-xl px-3 py-2 overflow-x-auto">
                          Proposed:{" "}
                          {JSON.stringify(req.proposedData).slice(0, 260)}
                          {JSON.stringify(req.proposedData).length > 260
                            ? "..."
                            : ""}
                        </div>
                      )}

                      {req.reviewedBy && (
                        <div
                          className={`text-xs font-medium ${
                            req.status === "REJECTED"
                              ? "text-rose-700"
                              : "text-emerald-700"
                          }`}
                        >
                          {req.status === "REJECTED"
                            ? "Rejected by "
                            : "Approved by "}
                          <b>{req.reviewedBy}</b>
                          {req.reviewNote ? ` — Note: "${req.reviewNote}"` : ""}
                        </div>
                      )}
                    </div>

                    {(req.canReview ?? isFullAccess) &&
                    req.status === "PENDING" ? (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={processingId === req.id}
                          onClick={() =>
                            handleApprovalDecision(req.id, "APPROVE")
                          }
                          className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
                        >
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>Approve &amp; Apply</span>
                        </button>
                        <button
                          type="button"
                          disabled={processingId === req.id}
                          onClick={() =>
                            setRejectDialog({
                              id: req.id,
                              title: req.title,
                              note: "",
                            })
                          }
                          className="h-9 px-3.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5 shrink-0" />
                          <span>Reject</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDismissNotificationItem(`approval-${req.id}`)
                          }
                          aria-label="Remove notification"
                          title="Remove notification"
                          className="h-9 w-9 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-400 hover:text-rose-600 inline-flex items-center justify-center shrink-0 transition cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                        <div className="flex items-center gap-1.5 text-xs text-slate-400 shrink-0 whitespace-nowrap">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {new Date(req.createdAt).toLocaleDateString(
                              "en-IN",
                              {
                                day: "2-digit",
                                month: "short",
                              }
                            )}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleDismissNotificationItem(
                              `approval-${req.id}`,
                              isReviewedDecision ? req.id : undefined
                            )
                          }
                          aria-label="Remove notification"
                          title="Remove notification"
                          className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-400 hover:text-rose-600 inline-flex items-center justify-center shrink-0 transition cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

            {/* Workspace Notification Cards (Documents & E-Sign, Loans & Payroll, Announcements & Events) */}
            {showCategoryNotifications &&
              visibleCategoryNotifications.map((item) => {
                const statusMeta = formatNotificationStatus(item.status);
                const catMeta = getNotificationCategoryMeta(item.category);
                const CatIcon = catMeta.Icon;
                const actionText = item.actionLabel || "Open";

                return (
                  <div
                    key={item.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 hover:bg-slate-50/60"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${catMeta.iconBg}`}
                      >
                        <CatIcon className="w-4 h-4" />
                      </div>
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${statusMeta.className}`}
                          >
                            {statusMeta.label}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">
                            {catMeta.label}
                          </span>
                          {item.unread && (
                            <span
                              className="w-2 h-2 rounded-full bg-indigo-600 shrink-0"
                              title="Needs attention"
                            />
                          )}
                        </div>
                        <div className="text-sm font-bold text-slate-900 break-words">
                          {item.title}
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed break-words">
                          {item.message}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2.5 pl-12 sm:pl-0 shrink-0">
                      <div className="flex items-center gap-1 text-xs text-slate-400 whitespace-nowrap">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {new Date(item.createdAt).toLocaleDateString(
                            "en-IN",
                            {
                              day: "2-digit",
                              month: "short",
                            }
                          )}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Link
                          href={item.href}
                          data-ro-keep="true"
                          className={`h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition ${
                            item.status === "ACTION_REQUIRED"
                              ? "bg-indigo-600 hover:bg-indigo-700 text-white shadow-2xs"
                              : "border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                          }`}
                        >
                          <span>{actionText}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                        </Link>
                        <button
                          type="button"
                          onClick={() =>
                            handleDismissNotificationItem(
                              item.id,
                              item.id.startsWith("approval-") &&
                                (item.status === "APPROVED" ||
                                  item.status === "REJECTED")
                                ? item.id.slice("approval-".length)
                                : undefined
                            )
                          }
                          aria-label="Remove notification"
                          title="Remove notification"
                          className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-400 hover:text-rose-600 inline-flex items-center justify-center shrink-0 transition cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </div>

      {/* REJECT REQUEST REASON MODAL */}
      {rejectDialog && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-rose-50/60">
              <div className="font-bold text-rose-900 text-sm">
                Reject Change Request
              </div>
              <button
                type="button"
                onClick={() => setRejectDialog(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="text-xs text-slate-700">
                Rejecting <b>&ldquo;{rejectDialog.title}&rdquo;</b> will keep
                the previous approved value unchanged and notify the requester
                that you rejected this update.
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Rejection Reason / Note (Optional)
                </label>
                <textarea
                  rows={3}
                  value={rejectDialog.note}
                  onChange={(e) =>
                    setRejectDialog((prev) =>
                      prev ? { ...prev, note: e.target.value } : null
                    )
                  }
                  placeholder="e.g., Please upload supporting proof before updating this field..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRejectDialog(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={processingId === rejectDialog.id}
                  onClick={() =>
                    handleApprovalDecision(
                      rejectDialog.id,
                      "REJECT",
                      rejectDialog.note
                    )
                  }
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {processingId === rejectDialog.id
                    ? "Rejecting..."
                    : "Confirm Reject & Notify"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* POST ANNOUNCEMENT MODAL */}
      {showAnnModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                <span>Post Organization Announcement</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAnnModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handlePostAnnouncement} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Announcement Title *
                </label>
                <input
                  type="text"
                  required
                  value={annForm.title}
                  onChange={(e) =>
                    setAnnForm((p) => ({ ...p, title: e.target.value }))
                  }
                  placeholder="e.g. Q3 Townhall / Tax Proof Deadline"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                  Message *
                </label>
                <textarea
                  rows={3}
                  required
                  value={annForm.message}
                  onChange={(e) =>
                    setAnnForm((p) => ({ ...p, message: e.target.value }))
                  }
                  placeholder="Write announcement visible to the selected roles..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                  Visible To (Roles)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setAnnForm((p) => ({ ...p, targetRoles: [] }))
                    }
                    aria-pressed={annForm.targetRoles.length === 0}
                    className={`h-8 px-3 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap border transition cursor-pointer ${
                      annForm.targetRoles.length === 0
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {annForm.targetRoles.length === 0 && (
                      <Check className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>All Roles</span>
                  </button>
                  {availableRoles.map((roleOpt) => {
                    const norm = roleOpt.roleName.trim().toUpperCase();
                    const selected = annForm.targetRoles.includes(norm);
                    return (
                      <button
                        key={roleOpt.roleName}
                        type="button"
                        onClick={() => toggleAnnTargetRole(norm)}
                        aria-pressed={selected}
                        className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap border transition cursor-pointer ${
                          selected
                            ? "bg-indigo-50 text-indigo-800 border-indigo-400 shadow-2xs"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900"
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${
                            selected
                              ? "bg-indigo-600 border-indigo-600 text-white"
                              : "border-slate-300 bg-white"
                          }`}
                        >
                          {selected && <Check className="w-2.5 h-2.5" />}
                        </span>
                        <span>{roleOpt.label || roleOpt.roleName}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  {annForm.targetRoles.length === 0
                    ? "Visible to all logged-in roles across the organization."
                    : `Visible to: ${annForm.targetRoles
                        .map((r) => formatRoleLabel(r, roleLabelMap))
                        .join(", ")} (Admins always see all announcements).`}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Badge Type
                  </label>
                  <select
                    value={annForm.priority}
                    onChange={(e) =>
                      setAnnForm((p) => ({ ...p, priority: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="INFO">Info</option>
                    <option value="IMPORTANT">Important</option>
                    <option value="CELEBRATION">Celebration</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                    Expires On (Optional)
                  </label>
                  <input
                    type="date"
                    value={annForm.expiresAt}
                    onChange={(e) =>
                      setAnnForm((p) => ({ ...p, expiresAt: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAnnModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAnn}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  {savingAnn ? "Posting..." : "Publish Announcement"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function MainDashboardPage() {
  return (
    <AppShell>
      <DashboardBody />
    </AppShell>
  );
}
