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
import AppShell, {
  resolveClientEmployeeOrganization,
  useWorkspaceSession,
  type OrganizationInfo,
} from "@/components/AppShell";
import {
  buildAllProfileAccess,
  EMPLOYEE_PROFILE_SECTIONS,
  getDefaultRolePermissions,
  getProfileFieldAccess,
  isFullAccessRole,
  isProfileSectionEffectivelyVisible,
  PROFILE_SECTION_GROUPS,
  type DocumentAccessConfig,
  type EmployeeProfileSectionKey,
  type ModuleAccessMap,
  type PolicyAccessLevel,
  type ProfileAccessMap,
  type ProfileSectionGroup,
} from "@/lib/rbac";
import { isContractBasedEmployment } from "@/lib/contract-rules";
import {
  parseEmployeeFreeLeaveOverride,
  type FreeLeaveAccrualMode,
} from "@/lib/free-leave-policy";
import { EmployeeRoleAccessOverview } from "@/components/EmployeeRoleAccessOverview";
import { ProfileAccountSecurityCard } from "@/components/ProfileAccountSecurityCard";
import InfoTooltip from "@/components/InfoTooltip";
import {
  AlertCircle,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  KeyRound,
  Lock,
  Mail,
  Save,
  Settings,
  ShieldCheck,
  UserCircle2,
  XCircle,
} from "lucide-react";

interface AccountInfo {
  name: string;
  email: string;
  role: string;
  roleLabel: string;
  organizations: Array<{ id: string; name: string }>;
  status: string;
  lastLoginAt: string | null;
  createdAt: string | null;
}

interface ManagerOption {
  id: string;
  empCode: string;
  name: string;
  designation: string;
}

interface RoleDefOption {
  roleName: string;
  label: string;
  isContractBased: boolean;
}

interface RolePortalInfo {
  linkedRole?: string | null;
  actualLinkedRole?: string | null;
  roleLabel?: string | null;
  isContractRole?: boolean;
  hasLoginAccount: boolean;
  loginEmail?: string | null;
  loginStatus?: string | null;
  lastLoginAt?: string | null;
  allowedOrgIds?: string[];
  permissionsSummary?: {
    moduleAccess: ModuleAccessMap;
    profileAccess: ProfileAccessMap;
    documentAccess: DocumentAccessConfig;
    policyAccess: PolicyAccessLevel;
  };
}

interface LeaveUsageInfo {
  freeUsed: number;
  freeRemaining: number;
  freeCarriedForward?: number;
  freeEarnedThisMonth?: number;
  freeModeSummary?: string;
  casualUsed?: number;
  sickUsed?: number;
  paidUsed?: number;
  unpaidUsed?: number;
}

function calcHourlyRate(
  monthlyCtc: number,
  hours = 8.5,
  monthlyWorkingDays = 26
): number {
  return (
    Math.round(
      (monthlyCtc / Math.max(1, hours * Math.max(1, monthlyWorkingDays))) * 100
    ) / 100
  );
}

function ProfileFieldInput({
  label,
  value,
  editable,
  type = "text",
  options,
  onChange,
  placeholder,
  mono = false,
  uppercase = false,
  step,
  min,
  labelBadge,
}: {
  label: string;
  value: string | number | null | undefined;
  editable: boolean;
  type?: "text" | "number" | "date" | "email" | "select";
  options?: { value: string; label: string; title?: string }[];
  onChange?: (val: string) => void;
  placeholder?: string;
  mono?: boolean;
  uppercase?: boolean;
  step?: string;
  min?: string;
  labelBadge?: React.ReactNode;
}) {
  const strVal =
    value === null || value === undefined ? "" : String(value);

  if (!editable) {
    let display = strVal || "—";
    let displayTitle: string | undefined;
    if (type === "select" && options && strVal) {
      const opt = options.find((o) => o.value === strVal);
      if (opt) {
        display = opt.label;
        displayTitle = opt.title || opt.label;
      }
    }
    return (
      <div className="min-w-0 p-3 rounded-xl bg-slate-50 border border-slate-200/70">
        {(label || labelBadge) && (
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <span>{label}</span>
            {labelBadge}
          </div>
        )}
        <div
          title={displayTitle}
          className={`text-sm font-semibold text-slate-800 ${
            label || labelBadge ? "mt-0.5" : ""
          } break-words ${mono ? "font-mono" : ""} ${
            uppercase ? "uppercase" : ""
          }`}
        >
          {display}
        </div>
      </div>
    );
  }

  const selectedOpt =
    type === "select" && options
      ? options.find((o) => o.value === strVal)
      : undefined;

  return (
    <div className="min-w-0">
      {(label || labelBadge) && (
        <label className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
          <span>{label}</span>
          {labelBadge}
        </label>
      )}
      {type === "select" && options ? (
        <select
          value={strVal}
          title={selectedOpt?.title || selectedOpt?.label || strVal || label}
          onChange={(e) => onChange?.(e.target.value)}
          className="h-10 w-full min-w-0 truncate whitespace-nowrap px-3 rounded-xl border border-indigo-200 hover:border-indigo-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-400 transition"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value} title={opt.title || opt.label}>
              {opt.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={type}
          step={step}
          min={min}
          value={strVal}
          placeholder={placeholder}
          onChange={(e) =>
            onChange?.(uppercase ? e.target.value.toUpperCase() : e.target.value)
          }
          className={`h-10 w-full min-w-0 px-3 rounded-xl border border-indigo-200 hover:border-indigo-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-400 transition ${
            mono ? "font-mono" : ""
          } ${uppercase ? "uppercase" : ""}`}
        />
      )}
    </div>
  );
}

function MyProfileBody() {
  const searchParams = useSearchParams();
  const initialPreviewRole = searchParams.get("previewRole") || "";
  const {
    user,
    organization: sessionOrg,
    organizations: sessionOrgs,
    moduleAccess: sessionModuleAccess,
    refreshSession,
  } = useWorkspaceSession();

  const [loading, setLoading] = useState(true);
  const [linked, setLinked] = useState(false);
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [canCreateSelfEmployee, setCanCreateSelfEmployee] = useState(false);
  const [selfEmpId, setSelfEmpId] = useState<string>("");
  const [creatingSelf, setCreatingSelf] = useState(false);
  const [createSelfErr, setCreateSelfErr] = useState("");
  const [canManage, setCanManage] = useState(false);
  const [isContractRole, setIsContractRole] = useState(false);
  const [activeRole, setActiveRole] = useState<string>(initialPreviewRole);
  const [selectedEmpId, setSelectedEmpId] = useState<string>("");
  const [activeGroup, setActiveGroup] = useState<
    "ALL" | ProfileSectionGroup | "ACCOUNT_SECURITY"
  >("ALL");
  const [securityFocus, setSecurityFocus] = useState<
    "email" | "password" | null
  >(null);
  const [availableRoles, setAvailableRoles] = useState<string[]>([
    "EMPLOYEE",
    "MANAGER",
    "ADMIN",
  ]);
  const [availableRoleDefs, setAvailableRoleDefs] = useState<RoleDefOption[]>(
    []
  );

  const [profileAccess, setProfileAccess] = useState<ProfileAccessMap>(() =>
    buildAllProfileAccess("READ")
  );
  const [empData, setEmpData] = useState<Record<string, unknown>>({});
  const [managers, setManagers] = useState<ManagerOption[]>([]);
  const [organizations, setOrganizations] = useState<OrganizationInfo[]>(
    sessionOrgs || []
  );
  const effectiveOrganizations = useMemo(
    () => (organizations.length > 0 ? organizations : sessionOrgs),
    [organizations, sessionOrgs]
  );

  const [shiftOptions, setShiftOptions] = useState<string[]>([
    "General Shift (09:00 - 18:00)",
    "Morning Shift (08:30 - 17:30)",
    "Flexible Hybrid Shift (10:00 - 19:00)",
  ]);
  const [workTypeOptions, setWorkTypeOptions] = useState<string[]>([
    "On-Site",
    "Hybrid",
    "Remote",
    "Field",
  ]);
  const [policyMonthWorkDays, setPolicyMonthWorkDays] = useState<number>(26);
  const [leaveUsage, setLeaveUsage] = useState<LeaveUsageInfo | null>(null);
  const [rolePortalInfo, setRolePortalInfo] = useState<RolePortalInfo | null>(
    null
  );

  const [portalDraft, setPortalDraft] = useState({
    enablePortalLogin: false,
    linkedRole: "EMPLOYEE",
    loginEmail: "",
    loginMode: "INVITE" as "INVITE" | "PASSWORD",
    password: "",
    restrictOrgs: false,
    allowedOrgIds: [] as string[],
  });

  const [pendingRequests, setPendingRequests] = useState<
    Array<{
      id: string;
      title: string;
      beforeDataJson?: string;
      proposedDataJson?: string;
      createdAt: string;
    }>
  >([]);
  const [recentDecisions, setRecentDecisions] = useState<
    Array<{
      id: string;
      title: string;
      status: string;
      reviewedBy: string | null;
      reviewedByRole: string | null;
      reviewNote: string | null;
      reviewedAt: string | null;
      createdAt: string;
    }>
  >([]);

  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");
  const [inviteResultUrl, setInviteResultUrl] = useState("");
  const [pendingMsg, setPendingMsg] = useState("");
  const [saveErr, setSaveErr] = useState("");

  const syncPortalDraftFromPayload = useCallback(
    (info: RolePortalInfo | null | undefined, emp: Record<string, unknown> | null) => {
      const allowed = info?.allowedOrgIds || [];
      setPortalDraft({
        enablePortalLogin: false,
        linkedRole:
          info?.actualLinkedRole || info?.linkedRole || "EMPLOYEE",
        loginEmail:
          info?.loginEmail ||
          String(emp?.workEmail || emp?.email || ""),
        loginMode: "INVITE",
        password: "",
        restrictOrgs: allowed.length > 0,
        allowedOrgIds: allowed,
      });
    },
    []
  );

  const loadProfile = useCallback(
    async (roleOverride?: string, empOverride?: string) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (roleOverride) params.set("previewRole", roleOverride);
        if (empOverride) params.set("employeeId", empOverride);
        const res = await fetch(`/api/my-profile?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          setLinked(Boolean(data.linked));
          setAccount(data.account || null);
          setCanCreateSelfEmployee(Boolean(data.canCreateSelfEmployee));
          setSelfEmpId(String(data.selfEmployeeId || ""));
          setCanManage(Boolean(data.canManage));
          setIsContractRole(Boolean(data.isContractBased));
          setActiveRole(data.role || "EMPLOYEE");
          if (data.profileAccess) setProfileAccess(data.profileAccess);
          if (data.employee) {
            setEmpData(data.employee);
            setSelectedEmpId(String(data.employee.id || ""));
          } else {
            setEmpData({});
            setSelectedEmpId("");
          }
          setManagers(data.managers || []);
          if (
            Array.isArray(data.organizations) &&
            data.organizations.length > 0
          ) {
            setOrganizations(data.organizations);
          }
          if (Array.isArray(data.shiftOptions) && data.shiftOptions.length > 0) {
            setShiftOptions(data.shiftOptions);
          }
          if (
            Array.isArray(data.workTypeOptions) &&
            data.workTypeOptions.length > 0
          ) {
            setWorkTypeOptions(data.workTypeOptions);
          }
          if (data.policyMonthWorkDays > 0) {
            setPolicyMonthWorkDays(data.policyMonthWorkDays);
          }
          setLeaveUsage(data.leaveUsage || null);
          setRolePortalInfo(data.rolePortalInfo || null);
          syncPortalDraftFromPayload(data.rolePortalInfo, data.employee || null);

          if (Array.isArray(data.availableRoleDefs)) {
            setAvailableRoleDefs(data.availableRoleDefs);
            setAvailableRoles(
              data.availableRoleDefs.map((r: RoleDefOption) => r.roleName)
            );
          }
          setPendingRequests(data.pendingProfileRequests || []);
          setRecentDecisions(data.recentProfileDecisions || []);

          if (data.canManage && (!data.availableRoleDefs || data.availableRoleDefs.length === 0)) {
            const rRes = await fetch("/api/roles");
            if (rRes.ok) {
              const rData = await rRes.json();
              if (Array.isArray(rData.roles)) {
                setAvailableRoles(
                  rData.roles.map((r: { roleName: string }) => r.roleName)
                );
              }
            }
          }
        }
      } finally {
        setLoading(false);
      }
    },
    [syncPortalDraftFromPayload]
  );

  useEffect(() => {
    loadProfile(initialPreviewRole || undefined, undefined);
  }, [initialPreviewRole, loadProfile]);

  const effectiveIsFullAccess = canManage && isFullAccessRole(activeRole);

  async function handleCreateSelfEmployee() {
    setCreatingSelf(true);
    setCreateSelfErr("");
    try {
      const res = await fetch("/api/my-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CREATE_SELF_EMPLOYEE" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCreateSelfErr(data.error || "Could not create employee profile.");
        return;
      }
      void refreshSession();
      await loadProfile(undefined, undefined);
    } finally {
      setCreatingSelf(false);
    }
  }

  const isOnContract = isContractBasedEmployment({
    employeeType: empData.employeeType as string | undefined,
    jobRole: empData.jobRole as string | undefined,
    roleName:
      portalDraft.linkedRole ||
      rolePortalInfo?.actualLinkedRole ||
      activeRole,
    isContractRole:
      availableRoleDefs.find((r) => r.roleName === portalDraft.linkedRole)
        ?.isContractBased ?? isContractRole,
  });

  const fieldPerm = useCallback(
    (secKey: EmployeeProfileSectionKey, fieldKey: string) =>
      getProfileFieldAccess(profileAccess, secKey, fieldKey, activeRole),
    [profileAccess, activeRole]
  );

  const isFieldVisible = useCallback(
    (secKey: EmployeeProfileSectionKey, fieldKey: string) =>
      fieldPerm(secKey, fieldKey) !== "HIDDEN",
    [fieldPerm]
  );

  const isFieldWritable = useCallback(
    (secKey: EmployeeProfileSectionKey, fieldKey: string) =>
      fieldPerm(secKey, fieldKey) === "WRITE",
    [fieldPerm]
  );

  const freeLeaveOverride = useMemo(
    () =>
      parseEmployeeFreeLeaveOverride(
        (empData.freeLeaveCustomJson as string | null) || null
      ),
    [empData.freeLeaveCustomJson]
  );

  function updateFreeLeaveCustomRule(patch: Partial<{
    useCustomRule: boolean;
    accrualMode: FreeLeaveAccrualMode;
    earnedPerMonth: number;
    maxAccumulatedBalance: number;
  }>) {
    const nextUse =
      patch.useCustomRule !== undefined
        ? patch.useCustomRule
        : freeLeaveOverride.useCustomRule;
    const nextMode =
      patch.accrualMode !== undefined
        ? patch.accrualMode
        : freeLeaveOverride.accrualMode || "EARNED_MONTHLY_CARRY";
    const nextEarned =
      patch.earnedPerMonth !== undefined
        ? Math.max(0, patch.earnedPerMonth)
        : freeLeaveOverride.earnedPerMonth ?? 1;
    const nextCap =
      patch.maxAccumulatedBalance !== undefined
        ? Math.max(0, patch.maxAccumulatedBalance)
        : freeLeaveOverride.maxAccumulatedBalance ?? 0;

    if (!nextUse) {
      setField("freeLeaveCustomJson", null);
    } else {
      setField(
        "freeLeaveCustomJson",
        JSON.stringify({
          useCustomRule: true,
          accrualMode: nextMode,
          earnedPerMonth: nextEarned,
          carryForwardMonthly: nextMode !== "EARNED_MONTHLY_LAPSE",
          maxAccumulatedBalance: nextCap,
        })
      );
    }
  }

  function setField(key: string, val: unknown) {
    setEmpData((prev) => {
      const next: Record<string, unknown> = { ...prev, [key]: val };
      if (key === "organizationId") {
        const pickedOrg = effectiveOrganizations.find(
          (o) => o.id === String(val || "")
        );
        if (pickedOrg) {
          next.organizationId = pickedOrg.id || String(val);
          next.company = pickedOrg.companyName;
        }
      }
      const nextOnContract = isContractBasedEmployment({
        employeeType: (key === "employeeType" ? val : next.employeeType) as
          | string
          | undefined,
        jobRole: (key === "jobRole" ? val : next.jobRole) as
          | string
          | undefined,
        roleName: activeRole,
        isContractRole,
      });

      const hrs = Math.max(
        1,
        Number((key === "standardHours" ? val : next.standardHours) ?? 8.5)
      );

      if (key === "monthlySalary" && nextOnContract) {
        const num = Math.max(0, Number(val || 0));
        const basic = Math.round(num * 0.5);
        const hra = Math.round(num * 0.3);
        const special = Math.max(0, num - basic - hra);
        next.salaryPerHour = calcHourlyRate(num, hrs, policyMonthWorkDays);
        if (prev.basicSalary !== undefined) next.basicSalary = basic;
        if (prev.hraSalary !== undefined) next.hraSalary = hra;
        if (prev.specialAllowance !== undefined) next.specialAllowance = special;
      }

      if (
        !nextOnContract &&
        (key === "basicSalary" ||
          key === "hraSalary" ||
          key === "specialAllowance" ||
          key === "employeeType")
      ) {
        const b = Math.max(0, Number(next.basicSalary ?? 0));
        const h = Math.max(0, Number(next.hraSalary ?? 0));
        const s = Math.max(0, Number(next.specialAllowance ?? 0));
        const gross = Math.round((b + h + s) * 100) / 100;
        next.monthlySalary = gross;
        next.salaryPerHour = calcHourlyRate(gross, hrs, policyMonthWorkDays);
      }

      if (key === "standardHours") {
        const ctcNow = Math.max(0, Number(next.monthlySalary ?? 0));
        next.salaryPerHour = calcHourlyRate(ctcNow, hrs, policyMonthWorkDays);
      }

      const ctc = Math.max(
        0,
        Number((key === "monthlySalary" ? val : next.monthlySalary) ?? 0)
      );
      if (key === "tdsMode") {
        const mode = val === "PERCENT" ? "PERCENT" : "AMOUNT";
        if (mode === "PERCENT") {
          const curAmt = Math.max(0, Number(next.tdsDeduction ?? 0));
          const curPct = Math.max(0, Number(next.tdsPercent ?? 0));
          const pct =
            curPct > 0
              ? Math.min(100, curPct)
              : ctc > 0
              ? Math.min(100, Math.round(((curAmt / ctc) * 100) * 100) / 100)
              : 0;
          next.tdsMode = "PERCENT";
          next.tdsPercent = pct;
          next.tdsDeduction = Math.round(((ctc * pct) / 100) * 100) / 100;
        } else {
          next.tdsMode = "AMOUNT";
        }
      } else if (key === "tdsPercent") {
        const pct = Math.min(100, Math.max(0, Number(val || 0)));
        next.tdsMode = "PERCENT";
        next.tdsDeduction = Math.round(((ctc * pct) / 100) * 100) / 100;
      } else if (key === "tdsDeduction") {
        const amt = Math.max(0, Number(val || 0));
        next.tdsMode = "AMOUNT";
        next.tdsPercent =
          ctc > 0 ? Math.round(((amt / ctc) * 100) * 100) / 100 : 0;
      } else if (
        (key === "monthlySalary" ||
          key === "basicSalary" ||
          key === "hraSalary" ||
          key === "specialAllowance" ||
          key === "employeeType") &&
        next.tdsMode === "PERCENT"
      ) {
        const pct = Math.min(100, Math.max(0, Number(next.tdsPercent ?? 0)));
        next.tdsDeduction = Math.round(((ctc * pct) / 100) * 100) / 100;
      } else if (
        !nextOnContract &&
        (key === "basicSalary" ||
          key === "hraSalary" ||
          key === "specialAllowance" ||
          key === "employeeType") &&
        next.tdsMode !== "PERCENT"
      ) {
        const amt = Math.max(0, Number(next.tdsDeduction ?? 0));
        next.tdsPercent =
          ctc > 0 ? Math.round(((amt / ctc) * 100) * 100) / 100 : 0;
      }
      return next;
    });
  }

  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const maxDim = 240;
        let w = img.width;
        let h = img.height;
        if (w > h && w > maxDim) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else if (h >= w && h > maxDim) {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
        canvas.width = w;
        canvas.height = h;
        const c2d = canvas.getContext("2d");
        if (c2d) {
          c2d.drawImage(img, 0, 0, w, h);
          setField("photoUrl", canvas.toDataURL("image/jpeg", 0.85));
        } else {
          setField("photoUrl", rawUrl);
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  }

  const visibleSections = useMemo(() => {
    return EMPLOYEE_PROFILE_SECTIONS.filter((s) => {
      if (s.key === "salaryContract" && !isOnContract) return false;
      if (s.key === "salaryTaxDeduction" && isOnContract) return false;
      return isProfileSectionEffectivelyVisible(profileAccess, s, activeRole);
    });
  }, [profileAccess, activeRole, isOnContract]);

  const availableGroups = useMemo(() => {
    const groupSet = new Set(visibleSections.map((s) => s.group));
    const groups: Array<{
      id: "ALL" | ProfileSectionGroup | "ACCOUNT_SECURITY";
      label: string;
    }> = PROFILE_SECTION_GROUPS.filter(
      (g) => g.id === "ALL" || groupSet.has(g.id)
    );
    groups.push({
      id: "ACCOUNT_SECURITY",
      label: "Account Email & Password",
    });
    return groups;
  }, [visibleSections]);

  const displayedSections = useMemo(() => {
    if (activeGroup === "ACCOUNT_SECURITY") return [];
    if (activeGroup === "ALL") return visibleSections;
    return visibleSections.filter((s) => s.group === activeGroup);
  }, [visibleSections, activeGroup]);

  const isInspectingOtherEmployee = Boolean(
    linked &&
      selectedEmpId &&
      selectedEmpId !== selfEmpId
  );
  const viewedName = String(empData.name || "this employee");

  const jumpToAccountSecurity = useCallback(
    (target: "email" | "password") => {
      if (
        activeGroup !== "ALL" &&
        activeGroup !== "ROLE_ACCESS" &&
        activeGroup !== "ACCOUNT_SECURITY"
      ) {
        setActiveGroup("ACCOUNT_SECURITY");
      }
      setSecurityFocus(target);
      window.setTimeout(() => {
        document
          .getElementById("account-security")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    },
    [activeGroup]
  );

  const hasAnyWritableField = useMemo(() => {
    return visibleSections.some((sec) =>
      sec.fieldDefs.some((fd) => {
        if (
          sec.key === "basicIdentity" &&
          (fd.key === "empCode" || fd.key === "isActive") &&
          !effectiveIsFullAccess
        ) {
          return false;
        }
        if (sec.key === "rolePortalAccess") {
          return (
            effectiveIsFullAccess &&
            (fd.key === "linkedRole" ||
              fd.key === "allowedOrgIds" ||
              fd.key === "loginEmail") &&
            isFieldWritable(sec.key, fd.key)
          );
        }
        return isFieldWritable(sec.key, fd.key);
      })
    );
  }, [visibleSections, effectiveIsFullAccess, isFieldWritable]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveMsg("");
    setInviteResultUrl("");
    setPendingMsg("");
    setSaveErr("");

    try {
      const existingAllowed = rolePortalInfo?.allowedOrgIds || [];
      const nextAllowed = portalDraft.restrictOrgs
        ? portalDraft.allowedOrgIds
        : [];
      const allowedChanged =
        JSON.stringify([...existingAllowed].sort()) !==
        JSON.stringify([...nextAllowed].sort());
      const roleChanged =
        Boolean(rolePortalInfo?.hasLoginAccount) &&
        portalDraft.linkedRole !== rolePortalInfo?.actualLinkedRole;

      const shouldSendPortal =
        effectiveIsFullAccess &&
        (portalDraft.enablePortalLogin || roleChanged || allowedChanged);

      const res = await fetch("/api/my-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: canManage ? selectedEmpId : undefined,
          previewRole: canManage ? activeRole : undefined,
          updates: empData,
          ...(shouldSendPortal
            ? {
                portalUpdates: {
                  enablePortalLogin: portalDraft.enablePortalLogin,
                  linkedRole: portalDraft.linkedRole,
                  loginEmail: portalDraft.loginEmail,
                  loginMode: portalDraft.loginMode,
                  password: portalDraft.password,
                  restrictOrgs: portalDraft.restrictOrgs,
                  allowedOrgIds: nextAllowed,
                },
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaveErr(data.error || "Could not save profile updates.");
      } else if (res.status === 202 || data.pendingApproval) {
        if (data.employee) setEmpData(data.employee);
        setPendingMsg(
          data.message ||
            "Your profile update request has been submitted for Admin/Manager approval. Showing your last approved details until approved."
        );
        window.dispatchEvent(new Event("opspulse:session-refresh"));
        await loadProfile(
          activeRole || initialPreviewRole || undefined,
          canManage ? selectedEmpId || undefined : undefined
        );
      } else {
        if (data.employee) setEmpData(data.employee);
        if (data.rolePortalInfo) {
          setRolePortalInfo(data.rolePortalInfo);
          syncPortalDraftFromPayload(data.rolePortalInfo, data.employee || empData);
        }
        if (data.inviteUrl) {
          setInviteResultUrl(data.inviteUrl);
        }
        setSaveMsg("Permitted profile & access fields saved cleanly!");
        window.dispatchEvent(new Event("opspulse:session-refresh"));
        setTimeout(() => setSaveMsg(""), 4000);
      }
    } catch {
      setSaveErr("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  }

  const activeOrgDisplay = resolveClientEmployeeOrganization(
    {
      organizationId: (empData.organizationId as string | null) || null,
      company: (empData.company as string | null) || null,
    },
    effectiveOrganizations,
    sessionOrg
  );

  const activeSalarySecKey: EmployeeProfileSectionKey = isOnContract
    ? "salaryContract"
    : "salaryTaxDeduction";
  const showCompensationKpi =
    visibleSections.some((s) => s.key === activeSalarySecKey) &&
    (isFieldVisible(activeSalarySecKey, "monthlySalary") ||
      isFieldVisible(activeSalarySecKey, "basicSalary"));
  const showLeaveKpi = visibleSections.some((s) => s.key === "leavePolicy");
  const showScheduleKpi =
    isFieldVisible("employmentDetails", "shiftName") ||
    isFieldVisible("employmentDetails", "workType") ||
    isFieldVisible("contactCompensation", "joinDate");

  const resolvedManagerLabel = useMemo(() => {
    const mid = String(empData.managerId || "");
    if (!mid) return "Top-Level / No Manager";
    const found = managers.find((m) => m.id === mid);
    return found ? `${found.name} (${found.empCode})` : mid;
  }, [empData.managerId, managers]);

  const roleDefSelectedForOverview =
    availableRoleDefs.find(
      (r) =>
        r.roleName ===
        (rolePortalInfo?.permissionsSummary ? rolePortalInfo.linkedRole : portalDraft.linkedRole)
    ) || null;

  return (
    <div
      className={`p-5 sm:p-8 max-w-6xl mx-auto space-y-6 ${
        hasAnyWritableField && activeGroup !== "ACCOUNT_SECURITY" ? "pb-24" : ""
      }`}
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <UserCircle2 className="w-7 h-7 text-indigo-600" />
            <span>Employee Profile</span>
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Complete employee profile with live role-based visibility &amp; edit
            controls for role{" "}
            <b className="text-indigo-600">{activeRole || user?.role}</b>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => jumpToAccountSecurity("email")}
            className="h-9 px-3.5 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
          >
            <Mail className="w-3.5 h-3.5 shrink-0" />
            <span>Change Login Email</span>
          </button>
          <button
            type="button"
            onClick={() => jumpToAccountSecurity("password")}
            className="h-9 px-3.5 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
          >
            <KeyRound className="w-3.5 h-3.5 shrink-0" />
            <span>Change Password</span>
          </button>
          {canManage && (
            <>
              <Link
                href="/employees"
                className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
              >
                <span>Employees Directory →</span>
              </Link>
              <Link
                href="/settings?tab=profile-access"
                className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-xs transition"
              >
                <Settings className="w-3.5 h-3.5 shrink-0" />
                <span>Configure Role Profile Access</span>
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Admin / Manager Role & Employee Preview Bar */}
      {canManage && (
        <div className="bg-indigo-50/80 border border-indigo-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-indigo-950 min-w-0">
            <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>
              <b>View team member profile:</b> pick a person (or your own
              profile) and preview a role to inspect section &amp; field rules.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 min-w-0 w-full sm:w-auto">
            <select
              value={isInspectingOtherEmployee ? selectedEmpId : selfEmpId}
              title={
                isInspectingOtherEmployee
                  ? viewedName
                  : selfEmpId
                  ? "My profile"
                  : "My profile (account)"
              }
              onChange={(e) => {
                setSelectedEmpId(e.target.value);
                loadProfile(activeRole, e.target.value || undefined);
              }}
              className="h-9 w-full sm:w-56 min-w-0 truncate whitespace-nowrap px-3 rounded-xl border border-indigo-200 hover:border-indigo-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
            >
              <option value={selfEmpId}>
                {selfEmpId ? "My profile" : "My profile (account)"}
              </option>
              {managers
                .filter((m) => m.id !== selfEmpId)
                .map((m) => (
                  <option key={m.id} value={m.id} title={`${m.empCode} — ${m.name}`}>
                    {m.empCode} — {m.name}
                  </option>
                ))}
            </select>

            <select
              value={activeRole}
              title={`View as Role: ${activeRole}`}
              onChange={(e) => {
                setActiveRole(e.target.value);
                loadProfile(e.target.value, selectedEmpId);
              }}
              className="h-9 w-full sm:w-44 min-w-0 truncate whitespace-nowrap px-3 rounded-xl border border-indigo-200 hover:border-indigo-300 bg-white text-xs font-bold text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
            >
              {availableRoles.map((r) => (
                <option key={r} value={r}>
                  Role: {r}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {canManage && isInspectingOtherEmployee && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
          <span>
            Viewing <b>{viewedName}</b>&apos;s profile —
          </span>
          <button
            type="button"
            onClick={() => {
              setSelectedEmpId("");
              void loadProfile(undefined, undefined);
            }}
            className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer transition"
          >
            Back to my profile
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
          Loading employee profile...
        </div>
      ) : !linked ? (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-6 space-y-5">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-700 font-bold text-xl flex items-center justify-center shrink-0">
              {String(account?.name || user?.name || "U")
                .split(" ")
                .map((n) => n[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">
                  My Account Profile
                </h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 uppercase whitespace-nowrap">
                  {account?.roleLabel || account?.role || user?.role}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 uppercase">
                  {account?.status || "ACTIVE"}
                </span>
              </div>
              <p className="text-sm text-slate-700 font-semibold">
                {account?.name || user?.name}
              </p>
              <p className="text-xs text-slate-500">{account?.email || user?.email}</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] uppercase font-bold text-slate-500">Role</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5">
                {account?.roleLabel || account?.role}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] uppercase font-bold text-slate-500">
                Organization
              </div>
              <div className="text-sm font-bold text-slate-900 mt-0.5">
                {(account?.organizations || []).map((o) => o.name).join(", ") || "—"}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-[10px] uppercase font-bold text-slate-500">
                Last Login
              </div>
              <div className="text-sm font-bold text-slate-900 mt-0.5">
                {account?.lastLoginAt
                  ? new Date(account.lastLoginAt).toLocaleString()
                  : "—"}
              </div>
              <div className="text-[11px] text-slate-500">
                Created:{" "}
                {account?.createdAt
                  ? new Date(account.createdAt).toLocaleDateString()
                  : "—"}
              </div>
            </div>
          </div>
          {canCreateSelfEmployee ? (
            <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-indigo-950">
                <b>No employee record is linked to this login.</b> Create your
                own employee profile to use attendance, leave and payroll
                features.
                {createSelfErr && (
                  <div className="text-rose-700 font-semibold mt-1">
                    {createSelfErr}
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={creatingSelf}
                onClick={handleCreateSelfEmployee}
                className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer transition"
              >
                {creatingSelf ? "Creating..." : "Create my employee profile"}
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Ask an Admin/Manager to link your employee record.</span>
            </div>
          )}
        </div>
      ) : visibleSections.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <Lock className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="font-bold text-slate-800">
            All Profile Sections are Hidden for Role &ldquo;{activeRole}&rdquo;
          </div>
          <p className="text-xs text-slate-500">
            An Admin or Manager can enable Read-Only or Read &amp; Write fields
            in Role Profile Access settings.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSaveProfile} className="space-y-5">
          {/* 360° Header Summary & Role-Filtered KPI Strip */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                {isFieldVisible("basicIdentity", "photoUrl") && empData.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={String(empData.photoUrl)}
                    alt={String(empData.name || "Employee")}
                    className="w-14 h-14 rounded-2xl object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-700 font-bold text-lg flex items-center justify-center shrink-0">
                    {String(empData.name || "E")
                      .split(" ")
                      .map((n) => n[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-bold text-slate-900 text-lg">
                      {String(empData.name || "Employee")}
                    </h2>
                    {isFieldVisible("basicIdentity", "empCode") && (
                      <span className="text-xs font-mono px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                        {String(empData.empCode || "—")}
                      </span>
                    )}
                    {isFieldVisible("basicIdentity", "isActive") && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                          empData.isActive !== false
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                        }`}
                      >
                        {empData.isActive !== false ? "Active" : "Archived"}
                      </span>
                    )}
                    {isFieldVisible("rolePortalAccess", "linkedRole") &&
                      rolePortalInfo?.linkedRole && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 uppercase whitespace-nowrap">
                          Role: {rolePortalInfo.linkedRole}
                        </span>
                      )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {[
                      isFieldVisible("position", "designation")
                        ? (empData.designation as string)
                        : null,
                      isFieldVisible("position", "department")
                        ? (empData.department as string)
                        : null,
                      isFieldVisible("employmentDetails", "workType")
                        ? (empData.workType as string)
                        : null,
                      isFieldVisible("employmentDetails", "organizationId")
                        ? activeOrgDisplay.brandName || activeOrgDisplay.companyName
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" • ") || "Profile Summary"}
                  </p>
                </div>
              </div>
            </div>

            {(showCompensationKpi || showLeaveKpi || showScheduleKpi) && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {showCompensationKpi && (
                  <div className="min-w-0 p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200">
                    <div className="text-[10px] uppercase font-bold text-indigo-700 flex items-center gap-1">
                      <span>
                        {isOnContract
                          ? "Contract Monthly CTC"
                          : "Monthly Gross (Salary Breakdown)"}
                      </span>
                    </div>
                    <div className="text-lg font-bold text-slate-900 mt-0.5">
                      ₹
                      {(isOnContract
                        ? Number(empData.monthlySalary || 0)
                        : Number(empData.basicSalary || 0) +
                          Number(empData.hraSalary || 0) +
                          Number(empData.specialAllowance || 0)
                      ).toLocaleString("en-IN")}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {isOnContract
                        ? `Retainer: ₹${Number(empData.basicSalary || 0).toLocaleString("en-IN")}${
                            isFieldVisible("salaryContract", "salaryPerHour")
                              ? ` • ₹${Number(empData.salaryPerHour || 0)}/hr`
                              : ""
                          }`
                        : `Basic ₹${Number(empData.basicSalary || 0)} + HRA ₹${Number(
                            empData.hraSalary || 0
                          )} + Spcl ₹${Number(empData.specialAllowance || 0)}`}
                      {isFieldVisible(activeSalarySecKey, "tdsDeduction")
                        ? ` • TDS: ₹${Number(empData.tdsDeduction || 0)}`
                        : ""}
                    </div>
                  </div>
                )}

                {showLeaveKpi && (
                  <div className="min-w-0 p-3.5 rounded-xl bg-indigo-50/40 border border-indigo-200/80">
                    <div className="text-[10px] uppercase font-bold text-indigo-700">
                      Free Leave Balance
                    </div>
                    <div className="text-lg font-bold text-slate-900 mt-0.5">
                      {leaveUsage?.freeRemaining ?? Number(empData.freeLeaveQuota ?? 0)} avail /{" "}
                      {Number(empData.freeLeaveQuota ?? 0)} yr
                    </div>
                    {leaveUsage?.freeModeSummary && (
                      <div className="text-[10px] font-semibold text-indigo-700 mt-0.5">
                        {leaveUsage.freeModeSummary}
                        {(leaveUsage.freeCarriedForward || 0) > 0
                          ? ` (${leaveUsage.freeCarriedForward}d carried)`
                          : ""}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {isFieldVisible("leavePolicy", "casualLeaveQuota")
                        ? `CL: ${Number(empData.casualLeaveQuota ?? 0)}`
                        : ""}
                      {isFieldVisible("leavePolicy", "sickLeaveQuota")
                        ? ` • SL: ${Number(empData.sickLeaveQuota ?? 0)}`
                        : ""}
                      {isFieldVisible("leavePolicy", "paidLeaveQuota")
                        ? ` • PL: ${Number(empData.paidLeaveQuota ?? 0)}`
                        : ""}
                    </div>
                  </div>
                )}

                {showScheduleKpi && (
                  <div className="min-w-0 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] uppercase font-bold text-slate-500">
                      Shift &amp; Schedule
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">
                      {isFieldVisible("employmentDetails", "shiftName")
                        ? `${String(empData.shiftName || "Standard Shift")}${
                            isFieldVisible("employmentDetails", "workType") &&
                            empData.workType
                              ? ` • ${String(empData.workType)}`
                              : ""
                          }`
                        : isFieldVisible("employmentDetails", "workType") &&
                          empData.workType
                        ? String(empData.workType)
                        : "Standard Shift"}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {isFieldVisible("employmentDetails", "standardHours")
                        ? `${Number(empData.standardHours || 8.5)} hrs/day`
                        : ""}
                      {isFieldVisible("contactCompensation", "joinDate")
                        ? `${
                            isFieldVisible("employmentDetails", "standardHours")
                              ? " • "
                              : ""
                          }Joined: ${String(empData.joinDate || "—")}`
                        : ""}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section Group Quick Filter Strip (Matching Add Employee) */}
          <div className="bg-slate-50/90 border border-slate-200/80 rounded-2xl px-4 py-2.5 flex flex-wrap gap-1.5">
            {availableGroups.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setActiveGroup(g.id)}
                className={`h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center whitespace-nowrap shrink-0 transition cursor-pointer ${
                  activeGroup === g.id
                    ? "bg-indigo-600 text-white border border-indigo-600 shadow-2xs"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          {/* Pending Requests & Recent Decisions */}
          {activeGroup !== "ACCOUNT_SECURITY" && pendingRequests.length > 0 && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-2.5">
              <div className="font-bold flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  {pendingRequests.length} Profile Update Request
                  {pendingRequests.length === 1 ? "" : "s"} Awaiting Admin /
                  Manager Approval
                </span>
              </div>
              <p className="text-amber-800">
                Your profile below continues to display your{" "}
                <b>last approved values</b>. Requested updates take effect only
                after an Admin or Manager approves them.
              </p>
              <div className="space-y-1.5 pt-1">
                {pendingRequests.map((req) => {
                  let beforeObj: Record<string, unknown> = {};
                  let propObj: Record<string, unknown> = {};
                  try {
                    beforeObj = JSON.parse(req.beforeDataJson || "{}");
                    propObj = JSON.parse(req.proposedDataJson || "{}");
                  } catch {}
                  const diffKeys = Object.keys(propObj).filter(
                    (k) => k !== "photoUrl"
                  );
                  return (
                    <div
                      key={req.id}
                      className="bg-white/80 rounded-xl border border-amber-200/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="font-semibold text-amber-950">
                          {req.title}
                        </div>
                        {diffKeys.length > 0 && (
                          <div className="text-[11px] text-amber-800 flex flex-wrap gap-x-3 gap-y-0.5">
                            {diffKeys.map((k) => (
                              <span key={k}>
                                <b>{k}:</b>{" "}
                                <span className="line-through opacity-75">
                                  {String(beforeObj[k] || "—")}
                                </span>{" "}
                                → <b>{String(propObj[k] || "—")}</b>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-amber-200/70 text-amber-900 font-bold text-[10px] uppercase">
                        Pending Approval
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeGroup !== "ACCOUNT_SECURITY" && recentDecisions.length > 0 && (
            <div className="p-4 rounded-2xl bg-white border border-slate-200/90 text-xs space-y-2">
              <div className="font-bold text-slate-800">
                Recent Profile Update Decisions
              </div>
              <div className="space-y-1.5">
                {recentDecisions.slice(0, 4).map((dec) => {
                  const isRej = dec.status === "REJECTED";
                  return (
                    <div
                      key={dec.id}
                      className={`rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 ${
                        isRej
                          ? "bg-rose-50/70 border-rose-200 text-rose-950"
                          : "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="font-semibold flex items-center gap-1.5">
                          {isRej ? (
                            <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          )}
                          <span>{dec.title}</span>
                        </div>
                        <div className="text-[11px] opacity-90">
                          {isRej ? "Rejected by " : "Approved by "}
                          <b>
                            {dec.reviewedBy ||
                              dec.reviewedByRole ||
                              "Admin / Manager"}
                          </b>
                          {dec.reviewNote ? ` — "${dec.reviewNote}"` : ""}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          isRej
                            ? "bg-rose-200/80 text-rose-900"
                            : "bg-emerald-200/80 text-emerald-900"
                        }`}
                      >
                        {isRej ? "Rejected" : "Approved"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {pendingMsg && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{pendingMsg}</span>
            </div>
          )}
          {saveMsg && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold space-y-1.5">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{saveMsg}</span>
              </div>
              {inviteResultUrl && (
                <div className="text-[11px] bg-white border border-emerald-200 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono break-all text-slate-700">
                    Invite Link: {inviteResultUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(inviteResultUrl)}
                    className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer transition"
                  >
                    Copy Link
                  </button>
                </div>
              )}
            </div>
          )}
          {saveErr && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {saveErr}
            </div>
          )}

          {/* Render Sections */}
          {displayedSections.map((sec) => {
            const writableCount = sec.fieldDefs.filter((fd) => {
              if (!isFieldVisible(sec.key, fd.key)) return false;
              if (
                sec.key === "basicIdentity" &&
                (fd.key === "empCode" || fd.key === "isActive") &&
                !effectiveIsFullAccess
              ) {
                return false;
              }
              if (sec.key === "rolePortalAccess") {
                return (
                  effectiveIsFullAccess &&
                  (fd.key === "linkedRole" ||
                    fd.key === "allowedOrgIds" ||
                    fd.key === "loginEmail") &&
                  isFieldWritable(sec.key, fd.key)
                );
              }
              return isFieldWritable(sec.key, fd.key);
            }).length;

            const visibleCount = sec.fieldDefs.filter((fd) =>
              isFieldVisible(sec.key, fd.key)
            ).length;
            const hasWrite = writableCount > 0;
            const isPartialWrite = hasWrite && writableCount < visibleCount;

            return (
              <div
                key={sec.key}
                className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden"
              >
                {/* Section Header */}
                <div className="px-6 py-3.5 bg-slate-50/80 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <span>{sec.title}</span>
                      {sec.key === "salaryContract" && (
                        <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-semibold">
                          2-Way Synced
                        </span>
                      )}
                    </h2>
                    <p className="text-[11px] text-slate-500">{sec.subtitle}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {sec.key === "salaryContract" &&
                      (canManage || sessionModuleAccess["payroll"] !== "NONE") && (
                        <Link
                          href="/payroll?tab=contracts"
                          className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 whitespace-nowrap shrink-0"
                        >
                          View Contracts →
                        </Link>
                      )}
                    {hasWrite ? (
                      effectiveIsFullAccess ? (
                        <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                          <Edit3 className="w-3 h-3 shrink-0" />
                          <span>
                            {isPartialWrite ? "Editable (some fields)" : "Editable"}
                          </span>
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-800 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>
                            Needs approval
                            {isPartialWrite ? " (some fields)" : ""}
                          </span>
                        </span>
                      )
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                        <Eye className="w-3 h-3 shrink-0" />
                        <span>Read-only</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Section Body */}
                <div className="p-6">
                  {sec.key === "basicIdentity" && (
                    <div className="space-y-4">
                      {isFieldVisible("basicIdentity", "photoUrl") && (
                        <div className="flex items-center gap-4">
                          <div className="w-18 h-18 rounded-2xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                            {empData.photoUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={String(empData.photoUrl)}
                                alt="Employee"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <UserCircle2 className="w-10 h-10 text-slate-300" />
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-base text-slate-900">
                              {String(empData.name || "Employee")}
                            </div>
                            {isFieldVisible("basicIdentity", "empCode") && (
                              <div className="text-xs font-mono text-slate-500">
                                Code: {String(empData.empCode || "—")}
                              </div>
                            )}
                            {isFieldWritable("basicIdentity", "photoUrl") && (
                              <div className="mt-2 flex flex-wrap items-center gap-2">
                                <label className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition">
                                  <Camera className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    {empData.photoUrl ? "Change Image" : "Upload Photo"}
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={handlePhotoUpload}
                                    className="hidden"
                                  />
                                </label>
                                {Boolean(empData.photoUrl) && (
                                  <button
                                    type="button"
                                    onClick={() => setField("photoUrl", null)}
                                    className="h-9 px-2.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer transition"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        {isFieldVisible("basicIdentity", "empCode") && (
                          <ProfileFieldInput
                            label="Emp Code"
                            value={empData.empCode as string}
                            editable={
                              isFieldWritable("basicIdentity", "empCode") &&
                              effectiveIsFullAccess
                            }
                            mono
                            uppercase
                            onChange={(v) => setField("empCode", v)}
                          />
                        )}
                        {isFieldVisible("basicIdentity", "firstName") && (
                          <ProfileFieldInput
                            label="First Name"
                            value={empData.firstName as string}
                            editable={isFieldWritable("basicIdentity", "firstName")}
                            placeholder="e.g., Aarav"
                            onChange={(v) => setField("firstName", v)}
                          />
                        )}
                        {isFieldVisible("basicIdentity", "lastName") && (
                          <ProfileFieldInput
                            label="Last Name"
                            value={empData.lastName as string}
                            editable={isFieldWritable("basicIdentity", "lastName")}
                            placeholder="e.g., Mehta"
                            onChange={(v) => setField("lastName", v)}
                          />
                        )}
                        {isFieldVisible("basicIdentity", "email") && (
                          <ProfileFieldInput
                            label="Personal Email"
                            type="email"
                            value={empData.email as string}
                            editable={isFieldWritable("basicIdentity", "email")}
                            placeholder="personal@email.com"
                            onChange={(v) => setField("email", v)}
                          />
                        )}
                        {isFieldVisible("basicIdentity", "phone") && (
                          <ProfileFieldInput
                            label="Phone"
                            value={empData.phone as string}
                            editable={isFieldWritable("basicIdentity", "phone")}
                            placeholder="+91 98765 43210"
                            onChange={(v) => setField("phone", v)}
                          />
                        )}
                        {isFieldVisible("basicIdentity", "gender") && (
                          <ProfileFieldInput
                            label="Gender"
                            type="select"
                            value={empData.gender as string}
                            editable={isFieldWritable("basicIdentity", "gender")}
                            options={[
                              { value: "", label: "Select Gender" },
                              { value: "Male", label: "Male" },
                              { value: "Female", label: "Female" },
                              { value: "Non-Binary", label: "Non-Binary" },
                              { value: "Other", label: "Other" },
                              {
                                value: "Prefer not to say",
                                label: "Prefer not to say",
                              },
                            ]}
                            onChange={(v) => setField("gender", v)}
                          />
                        )}
                        {isFieldVisible("basicIdentity", "isActive") && (
                          <div className="sm:col-span-3 pt-1">
                            {isFieldWritable("basicIdentity", "isActive") &&
                            effectiveIsFullAccess ? (
                              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer bg-indigo-50/60 border border-indigo-200 hover:border-indigo-300 px-3.5 py-2 rounded-xl transition">
                                <input
                                  type="checkbox"
                                  checked={empData.isActive !== false}
                                  onChange={(e) =>
                                    setField("isActive", e.target.checked)
                                  }
                                  className="rounded border-indigo-300 accent-indigo-600 focus:ring-indigo-500"
                                />
                                <span>
                                  Active Employee (Include in Daily Sheet &amp; Payroll)
                                </span>
                              </label>
                            ) : (
                              <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700">
                                <span>Employee Status:</span>
                                <span
                                  className={
                                    empData.isActive !== false
                                      ? "text-emerald-700 font-bold"
                                      : "text-rose-700 font-bold"
                                  }
                                >
                                  {empData.isActive !== false ? "Active" : "Archived"}
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {sec.key === "contactAddress" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                      {isFieldVisible("contactAddress", "address") && (
                        <div className="sm:col-span-2 md:col-span-4">
                          <ProfileFieldInput
                            label="Residential Address"
                            value={empData.address as string}
                            editable={isFieldWritable("contactAddress", "address")}
                            placeholder="Flat / Street / Locality"
                            onChange={(v) => setField("address", v)}
                          />
                        </div>
                      )}
                      {isFieldVisible("contactAddress", "country") && (
                        <ProfileFieldInput
                          label="Country"
                          value={empData.country as string}
                          editable={isFieldWritable("contactAddress", "country")}
                          onChange={(v) => setField("country", v)}
                        />
                      )}
                      {isFieldVisible("contactAddress", "state") && (
                        <ProfileFieldInput
                          label="State"
                          value={empData.state as string}
                          editable={isFieldWritable("contactAddress", "state")}
                          placeholder="e.g., Maharashtra"
                          onChange={(v) => setField("state", v)}
                        />
                      )}
                      {isFieldVisible("contactAddress", "city") && (
                        <ProfileFieldInput
                          label="City"
                          value={empData.city as string}
                          editable={isFieldWritable("contactAddress", "city")}
                          placeholder="e.g., Mumbai"
                          onChange={(v) => setField("city", v)}
                        />
                      )}
                      {isFieldVisible("contactAddress", "zip") && (
                        <ProfileFieldInput
                          label="Zip / PIN Code"
                          value={empData.zip as string}
                          editable={isFieldWritable("contactAddress", "zip")}
                          placeholder="400001"
                          mono
                          onChange={(v) => setField("zip", v)}
                        />
                      )}
                    </div>
                  )}

                  {sec.key === "personalDetails" && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-4">
                      {isFieldVisible("personalDetails", "dob") && (
                        <ProfileFieldInput
                          label="Date of Birth"
                          type="date"
                          value={empData.dob as string}
                          editable={isFieldWritable("personalDetails", "dob")}
                          onChange={(v) => setField("dob", v)}
                        />
                      )}
                      {isFieldVisible("personalDetails", "qualification") && (
                        <ProfileFieldInput
                          label="Qualification"
                          value={empData.qualification as string}
                          editable={isFieldWritable(
                            "personalDetails",
                            "qualification"
                          )}
                          placeholder="e.g., B.Com / MBA / B.Tech"
                          onChange={(v) => setField("qualification", v)}
                        />
                      )}
                      {isFieldVisible("personalDetails", "experience") && (
                        <ProfileFieldInput
                          label="Experience"
                          value={empData.experience as string}
                          editable={isFieldWritable(
                            "personalDetails",
                            "experience"
                          )}
                          placeholder="e.g., 4 Years"
                          onChange={(v) => setField("experience", v)}
                        />
                      )}
                      {isFieldVisible("personalDetails", "maritalStatus") && (
                        <ProfileFieldInput
                          label="Marital Status"
                          type="select"
                          value={empData.maritalStatus as string}
                          editable={isFieldWritable(
                            "personalDetails",
                            "maritalStatus"
                          )}
                          options={[
                            { value: "", label: "Select" },
                            { value: "Single", label: "Single" },
                            { value: "Married", label: "Married" },
                            { value: "Divorced", label: "Divorced" },
                            { value: "Widowed", label: "Widowed" },
                          ]}
                          onChange={(v) => setField("maritalStatus", v)}
                        />
                      )}
                      {isFieldVisible("personalDetails", "children") && (
                        <ProfileFieldInput
                          label="Children"
                          type="number"
                          min="0"
                          value={empData.children as number}
                          editable={isFieldWritable("personalDetails", "children")}
                          onChange={(v) => setField("children", v)}
                        />
                      )}
                    </div>
                  )}

                  {sec.key === "emergencyContact" && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      {isFieldVisible(
                        "emergencyContact",
                        "emergencyContactName"
                      ) && (
                        <ProfileFieldInput
                          label="Emergency Contact Name"
                          value={empData.emergencyContactName as string}
                          editable={isFieldWritable(
                            "emergencyContact",
                            "emergencyContactName"
                          )}
                          placeholder="Contact full name"
                          onChange={(v) => setField("emergencyContactName", v)}
                        />
                      )}
                      {isFieldVisible(
                        "emergencyContact",
                        "emergencyContactPhone"
                      ) && (
                        <ProfileFieldInput
                          label="Emergency Contact Phone"
                          value={empData.emergencyContactPhone as string}
                          editable={isFieldWritable(
                            "emergencyContact",
                            "emergencyContactPhone"
                          )}
                          placeholder="+91 98765 00000"
                          onChange={(v) => setField("emergencyContactPhone", v)}
                        />
                      )}
                      {isFieldVisible(
                        "emergencyContact",
                        "emergencyContactRelation"
                      ) && (
                        <ProfileFieldInput
                          label="Emergency Contact Relation"
                          value={empData.emergencyContactRelation as string}
                          editable={isFieldWritable(
                            "emergencyContact",
                            "emergencyContactRelation"
                          )}
                          placeholder="e.g., Spouse / Parent / Sibling"
                          onChange={(v) =>
                            setField("emergencyContactRelation", v)
                          }
                        />
                      )}
                    </div>
                  )}

                  {sec.key === "position" && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      {isFieldVisible("position", "department") && (
                        <ProfileFieldInput
                          label="Department"
                          value={empData.department as string}
                          editable={isFieldWritable("position", "department")}
                          onChange={(v) => setField("department", v)}
                        />
                      )}
                      {isFieldVisible("position", "designation") && (
                        <ProfileFieldInput
                          label="Job Position (Designation)"
                          value={empData.designation as string}
                          editable={isFieldWritable("position", "designation")}
                          placeholder="e.g., Senior Executive"
                          onChange={(v) => setField("designation", v)}
                        />
                      )}
                      {isFieldVisible("position", "jobRole") && (
                        <ProfileFieldInput
                          label="Job Role"
                          value={empData.jobRole as string}
                          editable={isFieldWritable("position", "jobRole")}
                          placeholder="e.g., Inventory Lead / Payroll Specialist"
                          onChange={(v) => setField("jobRole", v)}
                        />
                      )}
                    </div>
                  )}

                  {sec.key === "employmentDetails" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                      {isFieldVisible("employmentDetails", "workType") && (
                        <ProfileFieldInput
                          label="Work Type"
                          type="select"
                          value={(empData.workType as string) || "On-Site"}
                          editable={isFieldWritable(
                            "employmentDetails",
                            "workType"
                          )}
                          options={workTypeOptions.map((w) => ({
                            value: w,
                            label: w,
                          }))}
                          onChange={(v) => setField("workType", v)}
                        />
                      )}
                      {isFieldVisible("employmentDetails", "employeeType") && (
                        <ProfileFieldInput
                          label="Employee Type"
                          labelBadge={
                            <InfoTooltip content="Select Contract/Consultant to enable Contract Salary & Tax Rules. Permanent, Probation, Intern, and Part-Time use Monthly Salary Breakdown." />
                          }
                          type="select"
                          value={(empData.employeeType as string) || "Permanent"}
                          editable={isFieldWritable(
                            "employmentDetails",
                            "employeeType"
                          )}
                          options={[
                            { value: "Permanent", label: "Permanent" },
                            { value: "Probation", label: "Probation" },
                            { value: "Contract", label: "Contract" },
                            { value: "Consultant", label: "Consultant" },
                            { value: "Intern", label: "Intern" },
                            { value: "Part-Time", label: "Part-Time" },
                          ]}
                          onChange={(v) => setField("employeeType", v)}
                        />
                      )}
                      {isFieldVisible("employmentDetails", "shiftName") && (
                        <ProfileFieldInput
                          label="Shift"
                          type="select"
                          value={
                            (empData.shiftName as string) ||
                            shiftOptions[0] ||
                            "General Shift (09:00 - 18:00)"
                          }
                          editable={isFieldWritable(
                            "employmentDetails",
                            "shiftName"
                          )}
                          options={shiftOptions.map((sh) => ({
                            value: sh,
                            label: sh,
                          }))}
                          onChange={(v) => setField("shiftName", v)}
                        />
                      )}
                      {isFieldVisible(
                        "employmentDetails",
                        "organizationId"
                      ) && (() => {
                        const rawComp = String(empData.company || "").trim();
                        const matchedOrg = resolveClientEmployeeOrganization(
                          {
                            organizationId:
                              (empData.organizationId as string | null) || null,
                            company: rawComp || null,
                          },
                          effectiveOrganizations,
                          sessionOrg
                        );
                        const hasKnownOrg = effectiveOrganizations.some(
                          (o) =>
                            o.id === empData.organizationId ||
                            (rawComp &&
                              (o.companyName.trim().toLowerCase() ===
                                rawComp.toLowerCase() ||
                                o.brandName.trim().toLowerCase() ===
                                  rawComp.toLowerCase()))
                        );
                        const orgOptions = [
                          ...effectiveOrganizations.map((org) => {
                            const fullLabel = `${org.brandName} — ${org.companyName}${
                              org.isDefault ? " (Default)" : ""
                            }`;
                            const shortLabel = `${
                              org.brandName || org.companyName
                            }${org.isDefault ? " (Default)" : ""}`;
                            return {
                              value: org.id || "default",
                              label: shortLabel,
                              title: fullLabel,
                            };
                          }),
                          ...(!hasKnownOrg && rawComp
                            ? [
                                {
                                  value: "__CUSTOM__",
                                  label: `${rawComp} (Custom)`,
                                  title: `${rawComp} (Custom)`,
                                },
                              ]
                            : []),
                        ];
                        return (
                          <ProfileFieldInput
                            label="Working Organization / Company"
                            type={orgOptions.length > 0 ? "select" : "text"}
                            value={
                              !hasKnownOrg && rawComp
                                ? "__CUSTOM__"
                                : (empData.organizationId as string) ||
                                  matchedOrg.id ||
                                  ""
                            }
                            options={orgOptions}
                            editable={isFieldWritable(
                              "employmentDetails",
                              "organizationId"
                            )}
                            onChange={(v) => {
                              if (v !== "__CUSTOM__") {
                                setField("organizationId", v);
                              }
                            }}
                          />
                        );
                      })()}
                      {isFieldVisible("employmentDetails", "standardHours") && (
                        <ProfileFieldInput
                          label="Shift Hours / Day"
                          type="number"
                          step="0.5"
                          min="1"
                          value={empData.standardHours as number}
                          editable={isFieldWritable(
                            "employmentDetails",
                            "standardHours"
                          )}
                          onChange={(v) => setField("standardHours", v)}
                        />
                      )}
                    </div>
                  )}

                  {sec.key === "reportingLocation" && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      {isFieldVisible("reportingLocation", "managerId") && (
                        <ProfileFieldInput
                          label="Reporting Manager"
                          type="select"
                          value={(empData.managerId as string) || ""}
                          editable={isFieldWritable(
                            "reportingLocation",
                            "managerId"
                          )}
                          options={[
                            { value: "", label: "Top-Level / No Manager" },
                            ...managers
                              .filter((m) => m.id !== String(empData.id || ""))
                              .map((m) => ({
                                value: m.id,
                                label: `${m.name} (${m.empCode})`,
                              })),
                            ...(empData.managerId &&
                            !managers.some(
                              (m) => m.id === String(empData.managerId)
                            )
                              ? [
                                  {
                                    value: String(empData.managerId),
                                    label: resolvedManagerLabel,
                                  },
                                ]
                              : []),
                          ]}
                          onChange={(v) => setField("managerId", v || null)}
                        />
                      )}
                      {isFieldVisible("reportingLocation", "workLocation") && (
                        <ProfileFieldInput
                          label="Work Location"
                          value={empData.workLocation as string}
                          editable={isFieldWritable(
                            "reportingLocation",
                            "workLocation"
                          )}
                          placeholder="e.g., Mumbai HQ / Warehouse 2"
                          onChange={(v) => setField("workLocation", v)}
                        />
                      )}
                      {isFieldVisible("reportingLocation", "tags") && (
                        <ProfileFieldInput
                          label="Tags"
                          value={empData.tags as string}
                          editable={isFieldWritable("reportingLocation", "tags")}
                          placeholder="e.g., Core Team, Key Holder, First Aid"
                          onChange={(v) => setField("tags", v)}
                        />
                      )}
                    </div>
                  )}

                  {sec.key === "contactCompensation" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                      {isFieldVisible("contactCompensation", "workEmail") && (
                        <ProfileFieldInput
                          label="Work Email"
                          type="email"
                          value={empData.workEmail as string}
                          editable={isFieldWritable(
                            "contactCompensation",
                            "workEmail"
                          )}
                          placeholder="name@company.com"
                          onChange={(v) => setField("workEmail", v)}
                        />
                      )}
                      {isFieldVisible("contactCompensation", "workPhone") && (
                        <ProfileFieldInput
                          label="Work Phone"
                          value={empData.workPhone as string}
                          editable={isFieldWritable(
                            "contactCompensation",
                            "workPhone"
                          )}
                          placeholder="Office ext / work mobile"
                          onChange={(v) => setField("workPhone", v)}
                        />
                      )}
                      {isFieldVisible("contactCompensation", "joinDate") && (
                        <ProfileFieldInput
                          label="Date of Joining"
                          type="date"
                          value={empData.joinDate as string}
                          editable={isFieldWritable(
                            "contactCompensation",
                            "joinDate"
                          )}
                          onChange={(v) => setField("joinDate", v)}
                        />
                      )}
                      {isFieldVisible(
                        "contactCompensation",
                        "contractEndDate"
                      ) && (
                        <ProfileFieldInput
                          label="Contract End Date"
                          type="date"
                          value={empData.contractEndDate as string}
                          editable={isFieldWritable(
                            "contactCompensation",
                            "contractEndDate"
                          )}
                          onChange={(v) => setField("contractEndDate", v)}
                        />
                      )}
                    </div>
                  )}

                  {sec.key === "salaryContract" && isOnContract && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4">
                      {isFieldVisible("salaryContract", "basicSalary") && (
                        <ProfileFieldInput
                          label="Basic Salary / Fee (₹)"
                          type="number"
                          value={empData.basicSalary as number}
                          editable={isFieldWritable(
                            "salaryContract",
                            "basicSalary"
                          )}
                          onChange={(v) => setField("basicSalary", v)}
                        />
                      )}
                      {isFieldVisible("salaryContract", "monthlySalary") && (
                        <ProfileFieldInput
                          label="Monthly CTC (₹)"
                          type="number"
                          value={empData.monthlySalary as number}
                          editable={isFieldWritable(
                            "salaryContract",
                            "monthlySalary"
                          )}
                          onChange={(v) => setField("monthlySalary", v)}
                        />
                      )}
                      {isFieldVisible("salaryContract", "salaryPerHour") && (
                        <ProfileFieldInput
                          label="Salary Per Hour (₹)"
                          type="number"
                          step="0.01"
                          value={empData.salaryPerHour as number}
                          editable={isFieldWritable(
                            "salaryContract",
                            "salaryPerHour"
                          )}
                          onChange={(v) => setField("salaryPerHour", v)}
                        />
                      )}
                      {isFieldVisible("salaryContract", "standardHours") && (
                        <ProfileFieldInput
                          label="Standard Hours / Day"
                          type="number"
                          step="0.5"
                          min="1"
                          value={empData.standardHours as number}
                          editable={isFieldWritable(
                            "salaryContract",
                            "standardHours"
                          )}
                          onChange={(v) => setField("standardHours", v)}
                        />
                      )}
                      {isFieldVisible("salaryContract", "tdsDeduction") && (
                        <div className="min-w-0">
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 truncate">
                              TDS Deduction
                            </label>
                            {isFieldWritable("salaryContract", "tdsDeduction") && (
                              <div className="inline-flex rounded-lg border border-indigo-200 bg-white p-0.5 text-[10px] font-bold shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setField("tdsMode", "AMOUNT")}
                                  className={`px-1.5 py-0.5 rounded-md whitespace-nowrap shrink-0 transition cursor-pointer ${
                                    (empData.tdsMode || "AMOUNT") !== "PERCENT"
                                      ? "bg-indigo-600 text-white"
                                      : "text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                                  }`}
                                >
                                  ₹ Amt
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setField("tdsMode", "PERCENT")}
                                  className={`px-1.5 py-0.5 rounded-md whitespace-nowrap shrink-0 transition cursor-pointer ${
                                    empData.tdsMode === "PERCENT"
                                      ? "bg-indigo-600 text-white"
                                      : "text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                                  }`}
                                >
                                  %
                                </button>
                              </div>
                            )}
                          </div>
                          {empData.tdsMode === "PERCENT" ? (
                            <ProfileFieldInput
                              label=""
                              type="number"
                              step="0.1"
                              min="0"
                              value={(empData.tdsPercent as number) ?? 0}
                              editable={isFieldWritable(
                                "salaryContract",
                                "tdsDeduction"
                              )}
                              onChange={(v) => setField("tdsPercent", v)}
                            />
                          ) : (
                            <ProfileFieldInput
                              label=""
                              type="number"
                              min="0"
                              value={(empData.tdsDeduction as number) ?? 0}
                              editable={isFieldWritable(
                                "salaryContract",
                                "tdsDeduction"
                              )}
                              onChange={(v) => setField("tdsDeduction", v)}
                            />
                          )}
                          <div className="text-[10px] font-medium text-rose-700/90 mt-1">
                            {empData.tdsMode === "PERCENT"
                              ? `= ₹${Number(
                                  empData.tdsDeduction || 0
                                ).toLocaleString("en-IN")} / mo`
                              : `≈ ${Number(empData.tdsPercent || 0)}% of CTC`}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {sec.key === "salaryTaxDeduction" && !isOnContract && (
                    <div className="space-y-4">
                      {isFieldVisible(
                        "salaryTaxDeduction",
                        "monthlySalary"
                      ) && (
                        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-indigo-50/60 border border-indigo-200 text-xs">
                          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                            Monthly Gross Salary (from Breakdown):
                            <InfoTooltip content="For non-contract roles/employees, Salary (from the contract) is hidden and Monthly Gross Salary & TDS are computed strictly from Basic + HRA + Special Allowance." />
                          </span>
                          <span className="font-bold text-indigo-700 text-sm whitespace-nowrap">
                            ₹
                            {(
                              Number(empData.basicSalary || 0) +
                              Number(empData.hraSalary || 0) +
                              Number(empData.specialAllowance || 0)
                            ).toLocaleString("en-IN")}
                            /mo
                          </span>
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-6 gap-4">
                        {isFieldVisible(
                          "salaryTaxDeduction",
                          "basicSalary"
                        ) && (
                          <ProfileFieldInput
                            label="Basic Salary (₹)"
                            type="number"
                            value={empData.basicSalary as number}
                            editable={isFieldWritable(
                              "salaryTaxDeduction",
                              "basicSalary"
                            )}
                            onChange={(v) => setField("basicSalary", v)}
                          />
                        )}
                        {isFieldVisible("salaryTaxDeduction", "hraSalary") && (
                          <ProfileFieldInput
                            label="HRA (₹)"
                            type="number"
                            value={empData.hraSalary as number}
                            editable={isFieldWritable(
                              "salaryTaxDeduction",
                              "hraSalary"
                            )}
                            onChange={(v) => setField("hraSalary", v)}
                          />
                        )}
                        {isFieldVisible(
                          "salaryTaxDeduction",
                          "specialAllowance"
                        ) && (
                          <ProfileFieldInput
                            label="Special Allowance (₹)"
                            type="number"
                            value={empData.specialAllowance as number}
                            editable={isFieldWritable(
                              "salaryTaxDeduction",
                              "specialAllowance"
                            )}
                            onChange={(v) => setField("specialAllowance", v)}
                          />
                        )}
                        {isFieldVisible(
                          "salaryTaxDeduction",
                          "pfDeduction"
                        ) && (
                          <ProfileFieldInput
                            label="PF Deduction (₹)"
                            type="number"
                            value={empData.pfDeduction as number}
                            editable={isFieldWritable(
                              "salaryTaxDeduction",
                              "pfDeduction"
                            )}
                            onChange={(v) => setField("pfDeduction", v)}
                          />
                        )}
                        {isFieldVisible(
                          "salaryTaxDeduction",
                          "ptDeduction"
                        ) && (
                          <ProfileFieldInput
                            label="Professional Tax PT (₹)"
                            type="number"
                            value={empData.ptDeduction as number}
                            editable={isFieldWritable(
                              "salaryTaxDeduction",
                              "ptDeduction"
                            )}
                            onChange={(v) => setField("ptDeduction", v)}
                          />
                        )}
                        {isFieldVisible(
                          "salaryTaxDeduction",
                          "tdsDeduction"
                        ) && (
                          <div className="min-w-0">
                            <div className="flex items-center justify-between gap-1 mb-1">
                              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 truncate">
                                TDS ({empData.tdsMode === "PERCENT" ? "%" : "₹"})
                              </label>
                              {isFieldWritable(
                                "salaryTaxDeduction",
                                "tdsDeduction"
                              ) && (
                                <div className="inline-flex rounded-lg border border-indigo-200 bg-white p-0.5 text-[10px] font-bold shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setField("tdsMode", "AMOUNT")}
                                    className={`px-1.5 py-0.5 rounded-md whitespace-nowrap shrink-0 transition cursor-pointer ${
                                      (empData.tdsMode || "AMOUNT") !== "PERCENT"
                                        ? "bg-indigo-600 text-white"
                                        : "text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                                    }`}
                                  >
                                    ₹ Amt
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setField("tdsMode", "PERCENT")}
                                    className={`px-1.5 py-0.5 rounded-md whitespace-nowrap shrink-0 transition cursor-pointer ${
                                      empData.tdsMode === "PERCENT"
                                        ? "bg-indigo-600 text-white"
                                        : "text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                                    }`}
                                  >
                                    %
                                  </button>
                                </div>
                              )}
                            </div>
                            {empData.tdsMode === "PERCENT" ? (
                              <ProfileFieldInput
                                label=""
                                type="number"
                                step="0.1"
                                min="0"
                                value={(empData.tdsPercent as number) ?? 0}
                                editable={isFieldWritable(
                                  "salaryTaxDeduction",
                                  "tdsDeduction"
                                )}
                                onChange={(v) => setField("tdsPercent", v)}
                              />
                            ) : (
                              <ProfileFieldInput
                                label=""
                                type="number"
                                min="0"
                                value={(empData.tdsDeduction as number) ?? 0}
                                editable={isFieldWritable(
                                  "salaryTaxDeduction",
                                  "tdsDeduction"
                                )}
                                onChange={(v) => setField("tdsDeduction", v)}
                              />
                            )}
                            <div className="text-[10px] font-medium text-rose-700/90 mt-1">
                              {empData.tdsMode === "PERCENT"
                                ? `Deducts ₹${Number(
                                    empData.tdsDeduction || 0
                                  ).toLocaleString("en-IN")} / mo`
                                : `≈ ${Number(empData.tdsPercent || 0)}% of Breakdown Gross`}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {sec.key === "leavePolicy" && (
                    <div className="space-y-4">
                      {leaveUsage && (
                        <div className="px-4 py-3 rounded-xl bg-indigo-50/60 border border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="font-semibold text-slate-800">
                            Live Leave Balance:{" "}
                            <b className="text-indigo-700">
                              {leaveUsage.freeRemaining}d available
                            </b>{" "}
                            • Used: {leaveUsage.freeUsed}d • Carried Forward:{" "}
                            {leaveUsage.freeCarriedForward || 0}d
                          </div>
                          {leaveUsage.freeModeSummary && (
                            <span className="px-2.5 py-0.5 rounded-full bg-white border border-indigo-200 text-[11px] font-bold text-indigo-700 whitespace-nowrap">
                              {leaveUsage.freeModeSummary}
                            </span>
                          )}
                        </div>
                      )}

                      {isFieldVisible("leavePolicy", "freeLeaveCustomJson") && (
                        <div className="p-3.5 rounded-xl bg-indigo-50/40 border border-indigo-200/80 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {isFieldWritable(
                              "leavePolicy",
                              "freeLeaveCustomJson"
                            ) ? (
                              <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={freeLeaveOverride.useCustomRule}
                                  onChange={(e) =>
                                    updateFreeLeaveCustomRule({
                                      useCustomRule: e.target.checked,
                                    })
                                  }
                                  className="rounded border-indigo-300 accent-indigo-600 focus:ring-indigo-500"
                                />
                                <span>
                                  Custom Free Leave Condition for This Employee
                                </span>
                              </label>
                            ) : (
                              <div className="text-xs font-bold text-slate-800">
                                Custom Free Leave Condition:{" "}
                                {freeLeaveOverride.useCustomRule
                                  ? `${freeLeaveOverride.accrualMode} (${
                                      freeLeaveOverride.earnedPerMonth ?? 1
                                    }d/mo${
                                      (freeLeaveOverride.maxAccumulatedBalance ||
                                        0) > 0
                                        ? `, cap ${freeLeaveOverride.maxAccumulatedBalance}d`
                                        : ""
                                    })`
                                  : "Follows Organization Default Rule"}
                              </div>
                            )}
                          </div>

                          {freeLeaveOverride.useCustomRule &&
                            isFieldWritable(
                              "leavePolicy",
                              "freeLeaveCustomJson"
                            ) && (
                              <div className="p-3.5 rounded-xl bg-white border border-indigo-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="min-w-0">
                                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                                    Custom Earning &amp; Carry-Forward Mode
                                  </label>
                                  <select
                                    value={
                                      freeLeaveOverride.accrualMode ||
                                      "EARNED_MONTHLY_CARRY"
                                    }
                                    title={
                                      (freeLeaveOverride.accrualMode ||
                                        "EARNED_MONTHLY_CARRY") ===
                                      "EARNED_MONTHLY_CARRY"
                                        ? "Earned Monthly + Carry Forward (1 → 2 → 3...)"
                                        : freeLeaveOverride.accrualMode ===
                                          "EARNED_MONTHLY_LAPSE"
                                        ? "Earned Monthly — Monthly Reset (No Carry)"
                                        : "Upfront Full Yearly Total Anytime"
                                    }
                                    onChange={(e) =>
                                      updateFreeLeaveCustomRule({
                                        accrualMode: e.target
                                          .value as FreeLeaveAccrualMode,
                                      })
                                    }
                                    className="h-10 w-full min-w-0 truncate whitespace-nowrap px-3 rounded-xl border border-indigo-200 hover:border-indigo-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                                  >
                                    <option
                                      value="EARNED_MONTHLY_CARRY"
                                      title="Earned Monthly + Carry Forward (1 → 2 → 3...)"
                                    >
                                      Monthly + Carry Forward
                                    </option>
                                    <option
                                      value="EARNED_MONTHLY_LAPSE"
                                      title="Earned Monthly — Monthly Reset (No Carry)"
                                    >
                                      Monthly Reset (No Carry)
                                    </option>
                                    <option
                                      value="ANYTIME"
                                      title="Upfront Full Yearly Total Anytime"
                                    >
                                      Upfront Yearly Anytime
                                    </option>
                                  </select>
                                </div>

                                {(freeLeaveOverride.accrualMode ||
                                  "EARNED_MONTHLY_CARRY") !== "ANYTIME" && (
                                  <div className="min-w-0">
                                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                                      Earned Per Month (Days)
                                    </label>
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <input
                                        type="number"
                                        min="0"
                                        step="0.25"
                                        value={
                                          freeLeaveOverride.earnedPerMonth ?? 1
                                        }
                                        onChange={(e) =>
                                          updateFreeLeaveCustomRule({
                                            earnedPerMonth: Number(
                                              e.target.value || 0
                                            ),
                                          })
                                        }
                                        className="h-10 w-full min-w-0 px-3 rounded-xl border border-indigo-200 hover:border-indigo-300 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                                      />
                                      {isFieldWritable(
                                        "leavePolicy",
                                        "freeLeaveQuota"
                                      ) && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setField(
                                              "freeLeaveQuota",
                                              Math.round(
                                                Number(
                                                  freeLeaveOverride.earnedPerMonth ??
                                                    1
                                                ) *
                                                  12 *
                                                  100
                                              ) / 100
                                            )
                                          }
                                          className="h-10 px-3 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-xs font-semibold text-indigo-700 inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer transition"
                                        >
                                          ×12
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                )}

                                {(freeLeaveOverride.accrualMode ||
                                  "EARNED_MONTHLY_CARRY") ===
                                  "EARNED_MONTHLY_CARRY" && (
                                  <div className="min-w-0">
                                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                                      Max Accumulated Cap (0=Unlimited)
                                    </label>
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.5"
                                      value={
                                        freeLeaveOverride.maxAccumulatedBalance ??
                                        0
                                      }
                                      onChange={(e) =>
                                        updateFreeLeaveCustomRule({
                                          maxAccumulatedBalance: Number(
                                            e.target.value || 0
                                          ),
                                        })
                                      }
                                      className="h-10 w-full min-w-0 px-3 rounded-xl border border-indigo-200 hover:border-indigo-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                                    />
                                  </div>
                                )}
                              </div>
                            )}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-4">
                        {isFieldVisible("leavePolicy", "freeLeaveQuota") && (
                          <ProfileFieldInput
                            label="Yearly Total Free Leave"
                            type="number"
                            step="0.5"
                            min="0"
                            value={empData.freeLeaveQuota as number}
                            editable={isFieldWritable(
                              "leavePolicy",
                              "freeLeaveQuota"
                            )}
                            onChange={(v) => setField("freeLeaveQuota", v)}
                          />
                        )}
                        {isFieldVisible(
                          "leavePolicy",
                          "freeLeavePerMonthCap"
                        ) && (
                          <ProfileFieldInput
                            label="Monthly Free Leave Cap"
                            type="number"
                            step="0.5"
                            min="0"
                            placeholder="Use company policy default"
                            value={empData.freeLeavePerMonthCap as number}
                            editable={isFieldWritable(
                              "leavePolicy",
                              "freeLeavePerMonthCap"
                            )}
                            onChange={(v) => setField("freeLeavePerMonthCap", v)}
                          />
                        )}
                        {isFieldVisible("leavePolicy", "casualLeaveQuota") && (
                          <ProfileFieldInput
                            label="Casual Leave Quota"
                            type="number"
                            min="0"
                            value={empData.casualLeaveQuota as number}
                            editable={isFieldWritable(
                              "leavePolicy",
                              "casualLeaveQuota"
                            )}
                            onChange={(v) => setField("casualLeaveQuota", v)}
                          />
                        )}
                        {isFieldVisible("leavePolicy", "sickLeaveQuota") && (
                          <ProfileFieldInput
                            label="Sick Leave Quota"
                            type="number"
                            min="0"
                            value={empData.sickLeaveQuota as number}
                            editable={isFieldWritable(
                              "leavePolicy",
                              "sickLeaveQuota"
                            )}
                            onChange={(v) => setField("sickLeaveQuota", v)}
                          />
                        )}
                        {isFieldVisible("leavePolicy", "paidLeaveQuota") && (
                          <ProfileFieldInput
                            label="Paid Leave Quota"
                            type="number"
                            min="0"
                            value={empData.paidLeaveQuota as number}
                            editable={isFieldWritable(
                              "leavePolicy",
                              "paidLeaveQuota"
                            )}
                            onChange={(v) => setField("paidLeaveQuota", v)}
                          />
                        )}
                      </div>
                    </div>
                  )}

                  {sec.key === "accountInformation" && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-4">
                      {isFieldVisible("accountInformation", "bankName") && (
                        <ProfileFieldInput
                          label="Bank Name"
                          value={empData.bankName as string}
                          editable={isFieldWritable(
                            "accountInformation",
                            "bankName"
                          )}
                          placeholder="e.g., HDFC Bank"
                          onChange={(v) => setField("bankName", v)}
                        />
                      )}
                      {isFieldVisible(
                        "accountInformation",
                        "bankAccountNo"
                      ) && (
                        <ProfileFieldInput
                          label="Account Number"
                          value={empData.bankAccountNo as string}
                          editable={isFieldWritable(
                            "accountInformation",
                            "bankAccountNo"
                          )}
                          placeholder="00112233445566"
                          mono
                          onChange={(v) => setField("bankAccountNo", v)}
                        />
                      )}
                      {isFieldVisible("accountInformation", "ifscCode") && (
                        <ProfileFieldInput
                          label="IFSC Code"
                          value={empData.ifscCode as string}
                          editable={isFieldWritable(
                            "accountInformation",
                            "ifscCode"
                          )}
                          placeholder="HDFC0000123"
                          mono
                          uppercase
                          onChange={(v) => setField("ifscCode", v)}
                        />
                      )}
                      {isFieldVisible("accountInformation", "bankBranch") && (
                        <ProfileFieldInput
                          label="Branch"
                          value={empData.bankBranch as string}
                          editable={isFieldWritable(
                            "accountInformation",
                            "bankBranch"
                          )}
                          placeholder="e.g., Nariman Point Branch"
                          onChange={(v) => setField("bankBranch", v)}
                        />
                      )}
                      {isFieldVisible("accountInformation", "panNumber") && (
                        <ProfileFieldInput
                          label="PAN Number"
                          value={empData.panNumber as string}
                          editable={isFieldWritable(
                            "accountInformation",
                            "panNumber"
                          )}
                          placeholder="ABCDE1234F"
                          mono
                          uppercase
                          onChange={(v) => setField("panNumber", v)}
                        />
                      )}
                    </div>
                  )}

                  {sec.key === "bankAddress" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                      {isFieldVisible("bankAddress", "bankAddress") && (
                        <div className="sm:col-span-2 md:col-span-4">
                          <ProfileFieldInput
                            label="Bank Street Address"
                            value={empData.bankAddress as string}
                            editable={isFieldWritable(
                              "bankAddress",
                              "bankAddress"
                            )}
                            placeholder="Bank branch street address"
                            onChange={(v) => setField("bankAddress", v)}
                          />
                        </div>
                      )}
                      {isFieldVisible("bankAddress", "bankCountry") && (
                        <ProfileFieldInput
                          label="Bank Country"
                          value={empData.bankCountry as string}
                          editable={isFieldWritable(
                            "bankAddress",
                            "bankCountry"
                          )}
                          onChange={(v) => setField("bankCountry", v)}
                        />
                      )}
                      {isFieldVisible("bankAddress", "bankState") && (
                        <ProfileFieldInput
                          label="Bank State"
                          value={empData.bankState as string}
                          editable={isFieldWritable(
                            "bankAddress",
                            "bankState"
                          )}
                          placeholder="e.g., Maharashtra"
                          onChange={(v) => setField("bankState", v)}
                        />
                      )}
                      {isFieldVisible("bankAddress", "bankCity") && (
                        <ProfileFieldInput
                          label="Bank City"
                          value={empData.bankCity as string}
                          editable={isFieldWritable("bankAddress", "bankCity")}
                          placeholder="e.g., Mumbai"
                          onChange={(v) => setField("bankCity", v)}
                        />
                      )}
                    </div>
                  )}

                  {sec.key === "rolePortalAccess" && (
                    <div className="space-y-5">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Assigned Role */}
                        {isFieldVisible("rolePortalAccess", "linkedRole") && (
                          <div className="min-w-0">
                            {effectiveIsFullAccess &&
                            isFieldWritable("rolePortalAccess", "linkedRole") &&
                            (rolePortalInfo?.hasLoginAccount ||
                              portalDraft.enablePortalLogin) ? (
                              <div className="min-w-0">
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                                  Assigned Workspace Role
                                </label>
                                <select
                                  value={portalDraft.linkedRole}
                                  title={portalDraft.linkedRole}
                                  onChange={(e) =>
                                    setPortalDraft((p) => ({
                                      ...p,
                                      linkedRole: e.target.value,
                                    }))
                                  }
                                  className="h-10 w-full min-w-0 truncate whitespace-nowrap px-3 rounded-xl border border-indigo-200 hover:border-indigo-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                                >
                                  {(availableRoleDefs.length > 0
                                    ? availableRoleDefs
                                    : availableRoles.map((r) => ({
                                        roleName: r,
                                        label: getDefaultRolePermissions(r).label,
                                        isContractBased: false,
                                      }))
                                  )
                                    .filter(
                                      (r) =>
                                        user?.role === "ADMIN" ||
                                        r.roleName !== "ADMIN"
                                    )
                                    .map((r) => {
                                      const sameName =
                                        r.label.trim().toUpperCase() ===
                                        r.roleName.trim().toUpperCase();
                                      const optLabel = sameName
                                        ? `${r.label}${
                                            r.isContractBased ? " (Contract)" : ""
                                          }`
                                        : `${r.label} (${r.roleName})${
                                            r.isContractBased ? " · Contract" : ""
                                          }`;
                                      return (
                                        <option
                                          key={r.roleName}
                                          value={r.roleName}
                                          title={optLabel}
                                        >
                                          {optLabel}
                                        </option>
                                      );
                                    })}
                                </select>
                              </div>
                            ) : (
                              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                  Assigned Workspace Role
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold text-slate-900">
                                    {rolePortalInfo?.roleLabel ||
                                      rolePortalInfo?.linkedRole ||
                                      activeRole}
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[11px] font-bold whitespace-nowrap">
                                    {rolePortalInfo?.linkedRole || activeRole}
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Portal Login Account & Status */}
                        {isFieldVisible("rolePortalAccess", "loginEmail") && (
                          <div className="min-w-0 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                              Portal Login Account &amp; Status
                            </div>
                            {rolePortalInfo?.hasLoginAccount ? (
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-sm font-bold text-slate-900 font-mono">
                                    {rolePortalInfo.loginEmail}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase whitespace-nowrap ${
                                      rolePortalInfo.loginStatus === "ACTIVE"
                                        ? "bg-emerald-100 text-emerald-800"
                                        : rolePortalInfo.loginStatus ===
                                            "INVITED" ||
                                          rolePortalInfo.loginStatus ===
                                            "PENDING_VERIFICATION"
                                        ? "bg-amber-100 text-amber-800"
                                        : "bg-rose-100 text-rose-800"
                                    }`}
                                  >
                                    {rolePortalInfo.loginStatus || "ACTIVE"}
                                  </span>
                                </div>
                                {rolePortalInfo.lastLoginAt && (
                                  <div className="text-[11px] text-slate-500">
                                    Last Login:{" "}
                                    {new Date(
                                      rolePortalInfo.lastLoginAt
                                    ).toLocaleString()}
                                  </div>
                                )}
                                {!isInspectingOtherEmployee && (
                                  <div className="pt-2 flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        jumpToAccountSecurity("email")
                                      }
                                      className="h-8 px-2.5 rounded-lg bg-white border border-indigo-200 hover:bg-indigo-50 text-indigo-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition"
                                    >
                                      <Mail className="w-3 h-3 shrink-0" />
                                      <span>Change Login Email</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        jumpToAccountSecurity("password")
                                      }
                                      className="h-8 px-2.5 rounded-lg bg-white border border-indigo-200 hover:bg-indigo-50 text-indigo-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition"
                                    >
                                      <KeyRound className="w-3 h-3 shrink-0" />
                                      <span>Change Password</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            ) : effectiveIsFullAccess &&
                              isFieldWritable("rolePortalAccess", "loginEmail") ? (
                              <div className="space-y-2.5">
                                <label className="flex items-center gap-2 text-xs font-bold text-indigo-900 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={portalDraft.enablePortalLogin}
                                    onChange={(e) =>
                                      setPortalDraft((p) => ({
                                        ...p,
                                        enablePortalLogin: e.target.checked,
                                      }))
                                    }
                                    className="rounded border-indigo-300 accent-indigo-600 focus:ring-indigo-500"
                                  />
                                  <span>Enable Portal Login for This Employee</span>
                                </label>
                                {portalDraft.enablePortalLogin && (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                                    <input
                                      type="email"
                                      placeholder="login@company.com"
                                      value={portalDraft.loginEmail}
                                      onChange={(e) =>
                                        setPortalDraft((p) => ({
                                          ...p,
                                          loginEmail: e.target.value,
                                        }))
                                      }
                                      className="h-9 w-full min-w-0 px-3 rounded-lg border border-indigo-200 hover:border-indigo-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                                    />
                                    <select
                                      value={portalDraft.loginMode}
                                      title={
                                        portalDraft.loginMode === "PASSWORD"
                                          ? "Set Initial Password"
                                          : "Send Email Invite Link"
                                      }
                                      onChange={(e) =>
                                        setPortalDraft((p) => ({
                                          ...p,
                                          loginMode:
                                            e.target.value === "PASSWORD"
                                              ? "PASSWORD"
                                              : "INVITE",
                                        }))
                                      }
                                      className="h-9 w-full min-w-0 truncate whitespace-nowrap px-3 rounded-lg border border-indigo-200 hover:border-indigo-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                                    >
                                      <option value="INVITE">
                                        Email Invite Link
                                      </option>
                                      <option value="PASSWORD">
                                        Set Initial Password
                                      </option>
                                    </select>
                                    {portalDraft.loginMode === "PASSWORD" && (
                                      <input
                                        type="password"
                                        placeholder="Initial password (min 4 chars)"
                                        value={portalDraft.password}
                                        onChange={(e) =>
                                          setPortalDraft((p) => ({
                                            ...p,
                                            password: e.target.value,
                                          }))
                                        }
                                        className="sm:col-span-2 h-9 w-full min-w-0 px-3 rounded-lg border border-indigo-200 hover:border-indigo-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition"
                                      />
                                    )}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="text-xs font-semibold text-slate-600">
                                No portal login linked yet. Contact Admin/Manager
                                to enable access.
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Allowed Organizations */}
                      {isFieldVisible("rolePortalAccess", "allowedOrgIds") && (
                        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                              <span>Allowed Organizations in Portal Switcher</span>
                            </span>
                            {effectiveIsFullAccess &&
                              isFieldWritable(
                                "rolePortalAccess",
                                "allowedOrgIds"
                              ) &&
                              (rolePortalInfo?.hasLoginAccount ||
                                portalDraft.enablePortalLogin) && (
                                <label className="flex items-center gap-1.5 text-xs font-semibold text-indigo-800 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={portalDraft.restrictOrgs}
                                    onChange={(e) =>
                                      setPortalDraft((p) => ({
                                        ...p,
                                        restrictOrgs: e.target.checked,
                                      }))
                                    }
                                    className="rounded border-indigo-300 accent-indigo-600 focus:ring-indigo-500"
                                  />
                                  <span>
                                    {portalDraft.linkedRole === "ADMIN"
                                      ? "Restrict to selected organizations"
                                      : "Assign multiple organizations (enables switcher)"}
                                  </span>
                                </label>
                              )}
                          </div>

                          {effectiveIsFullAccess &&
                          isFieldWritable("rolePortalAccess", "allowedOrgIds") &&
                          (rolePortalInfo?.hasLoginAccount ||
                            portalDraft.enablePortalLogin) ? (
                            portalDraft.restrictOrgs ? (
                              <div className="flex flex-wrap gap-2">
                                {effectiveOrganizations.map((org) => {
                                  const oid = org.id || "default";
                                  const checked =
                                    portalDraft.allowedOrgIds.includes(oid);
                                  return (
                                    <button
                                      key={oid}
                                      type="button"
                                      title={`${org.brandName} — ${org.companyName}`}
                                      onClick={() =>
                                        setPortalDraft((p) => ({
                                          ...p,
                                          allowedOrgIds: checked
                                            ? p.allowedOrgIds.filter(
                                                (x) => x !== oid
                                              )
                                            : [...p.allowedOrgIds, oid],
                                        }))
                                      }
                                      className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer transition ${
                                        checked
                                          ? "bg-indigo-600 text-white border-indigo-600"
                                          : "bg-white text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700"
                                      }`}
                                    >
                                      {org.brandName || org.companyName}
                                    </button>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="text-xs font-semibold text-indigo-700">
                                {portalDraft.linkedRole === "ADMIN"
                                  ? `Unrestricted — Administrator can access all active organizations (${effectiveOrganizations.length} total).`
                                  : "Single-org access — locked to primary assigned organization (switcher disabled)."}
                              </div>
                            )
                          ) : (rolePortalInfo?.allowedOrgIds?.length || 0) === 0 ? (
                            <div className="text-xs font-semibold text-slate-700">
                              {(rolePortalInfo?.linkedRole || activeRole) ===
                              "ADMIN"
                                ? `All Active Organizations (${effectiveOrganizations.length})`
                                : `${
                                    effectiveOrganizations.find(
                                      (o) =>
                                        o.id === String(empData.organizationId || "")
                                    )?.brandName ||
                                    String(empData.company || "Assigned Organization")
                                  } (Single Assigned Org)`}
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {(rolePortalInfo?.allowedOrgIds || []).map((oid) => {
                                const org = effectiveOrganizations.find(
                                  (o) => o.id === oid
                                );
                                return (
                                  <span
                                    key={oid}
                                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-800"
                                  >
                                    {org
                                      ? `${org.brandName} — ${org.companyName}`
                                      : oid}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Effective Role Access Summary */}
                      {isFieldVisible(
                        "rolePortalAccess",
                        "permissionsOverview"
                      ) &&
                        rolePortalInfo?.permissionsSummary && (
                          <EmployeeRoleAccessOverview
                            roleName={rolePortalInfo.linkedRole || activeRole}
                            roleLabel={
                              rolePortalInfo.roleLabel ||
                              roleDefSelectedForOverview?.label ||
                              undefined
                            }
                            isContractRole={rolePortalInfo.isContractRole}
                            moduleAccess={
                              rolePortalInfo.permissionsSummary.moduleAccess
                            }
                            profileAccess={
                              rolePortalInfo.permissionsSummary.profileAccess
                            }
                            documentAccess={
                              rolePortalInfo.permissionsSummary.documentAccess
                            }
                            policyAccess={
                              rolePortalInfo.permissionsSummary.policyAccess
                            }
                            canConfigureRoles={canManage}
                          />
                        )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {hasAnyWritableField && activeGroup !== "ACCOUNT_SECURITY" && (
            <div className="sticky bottom-4 z-20 bg-white/95 backdrop-blur-xs rounded-2xl border border-indigo-200/80 shadow-lg p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                Saves editable{" "}
                <b className="text-indigo-700">Read &amp; Write</b> profile
                fields for role <b>{activeRole}</b>
                {!effectiveIsFullAccess
                  ? " (requires Admin/Manager approval)"
                  : ""}
                .
                <div className="mt-1 text-[11px] text-slate-500">
                  Saves profile details only. Password &amp; login email are saved
                  in Login Security below.
                </div>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="h-9 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-xs transition"
              >
                <Save className="w-4 h-4 shrink-0" />
                <span>{saving ? "Saving..." : "Save Profile Changes"}</span>
              </button>
            </div>
          )}
        </form>
      )}

      {!loading &&
        user &&
        (!linked ||
          visibleSections.length === 0 ||
          activeGroup === "ALL" ||
          activeGroup === "ROLE_ACCESS" ||
          activeGroup === "ACCOUNT_SECURITY") && (
          <div className="space-y-2">
            <div className="px-1">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>Login Security</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold whitespace-nowrap shrink-0">
                  Editable
                </span>
              </h2>
              <p className="text-[11px] text-slate-500">
                Login &amp; Password — saved separately with its own buttons
                (not part of Save Profile Changes).
              </p>
            </div>
          <ProfileAccountSecurityCard
            focusTarget={securityFocus}
            onFocusHandled={() => setSecurityFocus(null)}
            isInspectingOtherEmployee={isInspectingOtherEmployee}
            onAfterChange={() => {
              void refreshSession();
              void loadProfile(
                activeRole || undefined,
                selectedEmpId || undefined
              );
            }}
          />
          </div>
        )}
    </div>
  );
}

export default function MyProfilePage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm text-slate-500">
            Loading profile...
          </div>
        }
      >
        <MyProfileBody />
      </Suspense>
    </AppShell>
  );
}
