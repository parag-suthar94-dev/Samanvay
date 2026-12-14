"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import AppShell, {
  resolveClientEmployeeOrganization,
  useWorkspaceSession,
  type OrganizationInfo,
} from "@/components/AppShell";
import {
  canManageAccessSettings,
  canWriteAllOnRoute,
  canWriteOnRoute,
  getDefaultRolePermissions,
  getSubItemAccess,
} from "@/lib/rbac";
import {
  parseEmployeeFreeLeaveOverride,
  type FreeLeaveAccrualMode,
} from "@/lib/free-leave-policy";
import SectionSubTabs, {
  useResolvedSubTab,
} from "@/components/SectionSubTabs";
import { WorkspacePanelSkeleton } from "@/components/WorkspaceRouteSkeleton";
import InfoTooltip from "@/components/InfoTooltip";
import ScrollableTableWrapper from "@/components/ScrollableTableWrapper";
import MobileFilterBar from "@/components/MobileFilterBar";
import type { RoleSummaryItem } from "@/components/Employee360ProfileModal";
import { isContractBasedEmployment } from "@/lib/contract-rules";
import type { HrRecordItem } from "@/components/HrRecordsManager";

const WorkspaceSettingsCenter = dynamic(
  () => import("@/components/WorkspaceSettingsCenter"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const EmployeeBulkImportExportModal = dynamic(
  () => import("@/components/EmployeeBulkImportExportModal")
);
const Employee360ProfileModal = dynamic(() =>
  import("@/components/Employee360ProfileModal").then(
    (mod) => mod.Employee360ProfileModal
  )
);
const EmployeeRoleAccessOverview = dynamic(
  () =>
    import("@/components/EmployeeRoleAccessOverview").then(
      (mod) => mod.EmployeeRoleAccessOverview
    ),
  { loading: () => <WorkspacePanelSkeleton /> }
);
const HrRecordsManager = dynamic(
  () => import("@/components/HrRecordsManager"),
  { loading: () => <WorkspacePanelSkeleton /> }
);
import {
  Archive,
  Building,
  Building2,
  Camera,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  GitBranch,
  IndianRupee,
  Layers,
  LayoutGrid,
  List,
  Mail,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";

interface EmployeeItem {
  id: string;
  photoUrl?: string | null;
  empCode: string;
  firstName?: string;
  lastName?: string;
  name: string;
  email: string | null;
  phone: string | null;
  gender?: string | null;

  // Contact & Address
  address?: string | null;
  country?: string | null;
  state?: string | null;
  city?: string | null;
  zip?: string | null;

  // Personal Details
  dob?: string | null;
  qualification?: string | null;
  experience?: string | null;
  maritalStatus?: string | null;
  children?: number;

  // Emergency Contact
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  emergencyContactRelation?: string | null;

  // Position
  department: string;
  designation: string; // Job Position
  jobRole?: string | null;
  linkedRole?: string | null;
  linkedUserEmail?: string | null;
  linkedUserStatus?: string | null;
  allowedOrgIds?: string[];
  isContractBased?: boolean;

  // Employment Details
  workType?: string;
  employeeType?: string;
  shiftName?: string;
  organizationId?: string | null;
  company?: string | null;

  // Reporting & Location
  managerId?: string | null;
  workLocation?: string | null;
  tags?: string | null;

  // Contact & Compensation
  workEmail?: string | null;
  workPhone?: string | null;
  joinDate: string;
  contractEndDate?: string | null;

  // Salary & Tax Deduction
  standardHours: number;
  monthlySalary: number;
  salaryPerHour?: number;
  basicSalary: number;
  hraSalary: number;
  specialAllowance: number;
  pfDeduction: number;
  ptDeduction: number;
  tdsDeduction?: number;
  tdsMode?: string;
  tdsPercent?: number;

  // Leave Policy
  freeLeaveQuota: number;
  freeLeavePerMonthCap: number | null;
  freeLeaveCustomJson?: string | null;
  casualLeaveQuota: number;
  sickLeaveQuota: number;
  paidLeaveQuota: number;

  // Account Information
  bankName: string | null;
  bankAccountNo: string | null;
  ifscCode: string | null;
  bankBranch?: string | null;
  panNumber: string | null;

  // Bank Address
  bankAddress?: string | null;
  bankCountry?: string | null;
  bankState?: string | null;
  bankCity?: string | null;

  isActive: boolean;
  leaveUsage?: {
    freeUsed: number;
    freeRemaining: number;
    freeCarriedForward?: number;
    freeEarnedThisMonth?: number;
    freeModeSummary?: string;
    unpaidUsed: number;
    totalSalaryDeducted: number;
  };
}

function getLocalToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getDate()).padStart(2, "0")}`;
}

function calcHourlyRate(
  monthlyCtc: number,
  hours = 8,
  monthlyWorkingDays = 26
): string {
  const rate =
    Math.round(
      (monthlyCtc / Math.max(1, hours * Math.max(1, monthlyWorkingDays))) * 100
    ) / 100;
  return String(rate);
}

const DEFAULT_SHIFTS = [
  "General Shift (09:00 - 18:00)",
  "Morning Shift (08:30 - 17:30)",
  "Flexible Hybrid Shift (10:00 - 19:00)",
];

type ModalSectionFilter =
  | "ALL"
  | "IDENTITY_PERSONAL"
  | "POSITION_WORK"
  | "SALARY_LEAVE"
  | "BANK_ACCOUNT"
  | "ROLE_ACCESS";

function EmployeesSectionContent() {
  const activeTab = useResolvedSubTab("employee", "dashboard");
  const {
    user,
    isFullAccess,
    moduleAccess,
    profileAccess: viewerProfileAccess,
    currentRouteAccess,
    organization: sessionOrg,
    organizations: sessionOrgs,
  } = useWorkspaceSession();
  const isReadOnly = !canWriteOnRoute(currentRouteAccess);
  const isSelfRequestMode =
    !isFullAccess && !canWriteAllOnRoute(currentRouteAccess);
  const isAdminOrManager =
    user?.role === "ADMIN" ||
    user?.role === "MANAGER" ||
    isFullAccess ||
    canWriteAllOnRoute(currentRouteAccess);
  const canAssignPortalAccess = canManageAccessSettings(user?.role);
  const canAddNewEmployee =
    !isReadOnly &&
    (activeTab === "employees" || activeTab === "dashboard") &&
    canWriteOnRoute(
      getSubItemAccess(moduleAccess, "employee", "employees", user?.role)
    );

  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [roleDefs, setRoleDefs] = useState<RoleSummaryItem[]>([]);
  const [organizations, setOrganizations] = useState<OrganizationInfo[]>(
    sessionOrgs || []
  );
  const effectiveOrganizations = useMemo(
    () => (organizations.length > 0 ? organizations : sessionOrgs),
    [organizations, sessionOrgs]
  );
  const [orgFilter, setOrgFilter] = useState<string>("ALL");
  const [shiftOptions, setShiftOptions] = useState<string[]>(DEFAULT_SHIFTS);
  const [companyDefaultName, setCompanyDefaultName] = useState(
    "Samanvay Unified Operations"
  );
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "ACTIVE" | "INACTIVE" | "ALL"
  >("ACTIVE");
  const [groupBy, setGroupBy] = useState<
    "NONE" | "DEPARTMENT" | "DESIGNATION" | "WORK_TYPE" | "SHIFT"
  >("NONE");
  const [viewMode, setViewMode] = useState<"TABLE" | "CARDS">("TABLE");
  const [profileEmp, setProfileEmp] = useState<EmployeeItem | null>(null);
  const [empHrRecords, setEmpHrRecords] = useState<HrRecordItem[]>([]);
  const [empConfigTab, setEmpConfigTab] = useState<
    "DEFAULTS" | "SHIFTS" | "WORK_TYPES" | "TAGS" | "ACCESS_ORG"
  >("DEFAULTS");

  const [showModal, setShowModal] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [modalGroup, setModalGroup] = useState<ModalSectionFilter>("ALL");
  const [editing, setEditing] = useState<EmployeeItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [portalForm, setPortalForm] = useState({
    enablePortalLogin: false,
    linkedRole: "EMPLOYEE",
    loginEmail: "",
    loginMode: "INVITE" as "INVITE" | "PASSWORD",
    password: "",
    restrictOrgs: false,
    allowedOrgIds: [] as string[],
  });

  // Employee Configuration state
  const [defaultFreeLeave, setDefaultFreeLeave] = useState("12");
  const [probationDays, setProbationDays] = useState("90");
  const [policyMonthWorkDays, setPolicyMonthWorkDays] = useState<number>(26);
  const [policyDailyHours, setPolicyDailyHours] = useState<number>(8);
  const [applyToAll, setApplyToAll] = useState(false);
  const [configMsg, setConfigMsg] = useState("");
  const [savingConfig, setSavingConfig] = useState(false);
  const [approvalBanner, setApprovalBanner] = useState("");

  const [form, setForm] = useState({
    // 1. Basic Identity
    photoUrl: "",
    empCode: "",
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    gender: "Male",

    // 2. Contact & Address
    address: "",
    country: "India",
    state: "",
    city: "",
    zip: "",

    // 3. Personal Details
    dob: "",
    qualification: "",
    experience: "",
    maritalStatus: "Single",
    children: "0",

    // 4. Emergency Contact
    emergencyContactName: "",
    emergencyContactPhone: "",
    emergencyContactRelation: "",

    // 5. Position
    department: "Operations",
    designation: "Executive", // Job Position
    jobRole: "",

    // 6. Employment Details
    workType: "On-Site",
    employeeType: "Permanent",
    shiftName: DEFAULT_SHIFTS[0],
    organizationId: "",
    company: "Samanvay Unified Operations",

    // 7. Reporting & Location
    managerId: "",
    workLocation: "Head Office",
    tags: "",

    // 8. Contact & Compensation
    workEmail: "",
    workPhone: "",
    joinDate: getLocalToday(),
    contractEndDate: "",

    // 9 & 10. Salary (from Contract) + Salary & Tax Deduction
    standardHours: "8.5",
    monthlySalary: "40000", // Monthly CTC
    salaryPerHour: calcHourlyRate(40000, 8.5),
    basicSalary: "20000",
    hraSalary: "12000",
    specialAllowance: "8000",
    pfDeduction: "1800",
    ptDeduction: "200",
    tdsDeduction: "0",
    tdsMode: "AMOUNT" as "AMOUNT" | "PERCENT",
    tdsPercent: "0",

    // 11. Leave Policy
    freeLeaveQuota: "12",
    freeLeavePerMonthCap: "",
    useCustomFreeRule: false,
    customFreeAccrualMode: "EARNED_MONTHLY_CARRY" as FreeLeaveAccrualMode,
    customEarnedPerMonth: "1",
    customMaxAccumulated: "0",
    casualLeaveQuota: "12",
    sickLeaveQuota: "10",
    paidLeaveQuota: "15",

    // 12. Account Information
    bankName: "",
    bankAccountNo: "",
    ifscCode: "",
    bankBranch: "",
    panNumber: "",

    // 13. Bank Address
    bankAddress: "",
    bankCountry: "India",
    bankState: "",
    bankCity: "",

    isActive: true,
  });

  const loadEmployees = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    try {
      const [empRes, setRes, hrRes, roleRes] = await Promise.all([
        fetch(
          `/api/attendance/employees?includeInactive=true&year=${new Date().getFullYear()}`
        ),
        fetch("/api/attendance/settings"),
        fetch("/api/hr-records?module=EMPLOYEE"),
        fetch("/api/roles"),
      ]);
      if (empRes.ok) {
        const data = await empRes.json();
        setEmployees(data.employees || []);
        if (
          Array.isArray(data.organizations) &&
          data.organizations.length > 0
        ) {
          setOrganizations(data.organizations);
        }
        if (data.workingDaysBreakdown?.workingDaysInMonth > 0) {
          setPolicyMonthWorkDays(data.workingDaysBreakdown.workingDaysInMonth);
        }
        if (data.workingDaysBreakdown?.dailyWorkingHours > 0) {
          setPolicyDailyHours(data.workingDaysBreakdown.dailyWorkingHours);
        }
      }
      if (setRes.ok) {
        const sData = await setRes.json();
        if (sData.policy) {
          setDefaultFreeLeave(
            String(sData.policy.defaultYearlyFreeLeave ?? 12)
          );
          setProbationDays(String(sData.policy.probationDays ?? 90));
          if (sData.policy.companyName) {
            setCompanyDefaultName(sData.policy.companyName);
          }
        }
      }
      if (hrRes.ok) {
        const shData = await hrRes.json();
        const recs: HrRecordItem[] = shData.records || [];
        setEmpHrRecords(recs);
        const titles = recs
          .filter((r) => r.category === "WORK_SCHEDULE")
          .map((r) => r.title)
          .filter(Boolean);
        if (titles.length > 0) {
          setShiftOptions(Array.from(new Set([...titles, ...DEFAULT_SHIFTS])));
        }
      }
      if (roleRes.ok) {
        const roleData = await roleRes.json();
        setRoleDefs(Array.isArray(roleData.roles) ? roleData.roles : []);
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadEmployees();
    const onRefresh = () => {
      loadEmployees(true);
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
    };
  }, [loadEmployees]);

  const filtered = useMemo(() => {
    return employees.filter((e) => {
      if (statusFilter === "ACTIVE" && !e.isActive) return false;
      if (statusFilter === "INACTIVE" && e.isActive) return false;
      if (orgFilter !== "ALL") {
        const empOrg = resolveClientEmployeeOrganization(
          e,
          effectiveOrganizations,
          sessionOrg
        );
        if (empOrg.id !== orgFilter) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          e.name.toLowerCase().includes(q) ||
          e.empCode.toLowerCase().includes(q) ||
          (e.department || "").toLowerCase().includes(q) ||
          (e.designation || "").toLowerCase().includes(q) ||
          (e.tags || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [
    employees,
    statusFilter,
    orgFilter,
    effectiveOrganizations,
    sessionOrg,
    search,
  ]);

  const stats = useMemo(() => {
    const active = employees.filter((e) => e.isActive);
    const totalPayroll = active.reduce(
      (sum, e) => sum + (e.monthlySalary || 0),
      0
    );
    const avgFree =
      active.length > 0
        ? (
            active.reduce((s, e) => s + (e.freeLeaveQuota || 0), 0) /
            active.length
          ).toFixed(1)
        : "0";
    const deptCounts: Record<string, number> = {};
    const workTypeCounts: Record<string, number> = {};
    const shiftCounts: Record<string, number> = {};
    for (const e of active) {
      const deptKey = e.department || "Unassigned";
      deptCounts[deptKey] = (deptCounts[deptKey] || 0) + 1;
      const wt = e.workType || "On-Site";
      workTypeCounts[wt] = (workTypeCounts[wt] || 0) + 1;
      const sh = (e.shiftName || "General Shift").split("(")[0].trim();
      shiftCounts[sh] = (shiftCounts[sh] || 0) + 1;
    }
    const pendingShiftReqs = empHrRecords.filter(
      (r) =>
        (r.category === "SHIFT_REQUEST" || r.category === "SHIFT_ALLOCATION") &&
        r.status === "PENDING"
    ).length;
    const pendingWorkTypeReqs = empHrRecords.filter(
      (r) => r.category === "WORK_TYPE_REQUEST" && r.status === "PENDING"
    ).length;
    const pendingDocReqs = empHrRecords.filter(
      (r) =>
        (r.category === "DOCUMENT_REQUEST" || r.category === "REQUEST") &&
        r.status === "PENDING"
    ).length;

    return {
      activeCount: active.length,
      totalCount: employees.length,
      totalPayroll,
      avgFree,
      depts: Object.keys(deptCounts).length,
      deptBreakdown: Object.entries(deptCounts).sort((a, b) => b[1] - a[1]),
      workTypeBreakdown: Object.entries(workTypeCounts).sort(
        (a, b) => b[1] - a[1]
      ),
      shiftBreakdown: Object.entries(shiftCounts).sort((a, b) => b[1] - a[1]),
      pendingShiftReqs,
      pendingWorkTypeReqs,
      pendingDocReqs,
    };
  }, [employees, empHrRecords]);

  const groupedEmployees = useMemo(() => {
    if (groupBy === "NONE") {
      return [{ key: "ALL", title: "", list: filtered }];
    }
    const map = new Map<string, EmployeeItem[]>();
    for (const emp of filtered) {
      const k =
        groupBy === "DEPARTMENT"
          ? emp.department || "—"
          : groupBy === "DESIGNATION"
          ? emp.designation || "—"
          : groupBy === "WORK_TYPE"
          ? emp.workType || "On-Site"
          : emp.shiftName || "General Shift";
      const arr = map.get(k) || [];
      arr.push(emp);
      map.set(k, arr);
    }
    return Array.from(map.entries()).map(([k, list]) => ({
      key: k,
      title: `${k} (${list.length})`,
      list,
    }));
  }, [filtered, groupBy]);

  async function toggleArchiveEmployee(emp: EmployeeItem) {
    const res = await fetch(`/api/attendance/employees/${emp.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !emp.isActive }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 202 || data.pendingApproval) {
      setApprovalBanner(
        data.message ||
          "Status change submitted for Admin/Manager approval. Showing last approved status until approved."
      );
      window.dispatchEvent(new Event("opspulse:session-refresh"));
    }
    if (res.ok) await loadEmployees();
  }

  function exportEmployeesCSV() {
    const headers = [
      "Emp Code",
      "Full Name",
      "Gender",
      "Email",
      "Phone",
      "Department",
      "Job Position",
      "Job Role",
      "Work Type",
      "Employee Type",
      "Shift",
      "Company",
      "Work Location",
      "Joining Date",
      "Contract End Date",
      "Basic Salary",
      "Monthly CTC",
      "Hourly Rate",
      "PF",
      "PT",
      "TDS",
      "Free Leave Quota",
      "Bank Name",
      "Account No",
      "IFSC",
      "PAN",
      "Status",
    ];
    const rows = filtered.map((e) =>
      [
        e.empCode,
        e.name,
        e.gender || "",
        e.email || "",
        e.phone || "",
        e.department,
        e.designation,
        e.jobRole || "",
        e.workType || "On-Site",
        e.employeeType || "Permanent",
        e.shiftName || "",
        e.company || "",
        e.workLocation || "",
        e.joinDate,
        e.contractEndDate || "",
        e.basicSalary,
        e.monthlySalary,
        e.salaryPerHour || 0,
        e.pfDeduction,
        e.ptDeduction,
        e.tdsDeduction || 0,
        e.freeLeaveQuota,
        e.bankName || "",
        e.bankAccountNo || "",
        e.ifscCode || "",
        e.panNumber || "",
        e.isActive ? "ACTIVE" : "ARCHIVED",
      ]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(",")
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "employees-directory.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const orgTree = useMemo(() => {
    const active = employees.filter((e) => e.isActive);
    const byId = new Map(active.map((e) => [e.id, e]));
    const childrenMap = new Map<string, EmployeeItem[]>();
    const roots: EmployeeItem[] = [];

    for (const emp of active) {
      if (emp.managerId && byId.has(emp.managerId) && emp.managerId !== emp.id) {
        const list = childrenMap.get(emp.managerId) || [];
        list.push(emp);
        childrenMap.set(emp.managerId, list);
      } else {
        roots.push(emp);
      }
    }
    return { roots, childrenMap };
  }, [employees]);

  const formIsContract = useMemo(
    () =>
      isContractBasedEmployment({
        employeeType: form.employeeType,
        roleName: canAssignPortalAccess
          ? portalForm.linkedRole
          : editing?.linkedRole,
        jobRole: form.jobRole,
        isContractRole:
          (canAssignPortalAccess
            ? roleDefs.find((r) => r.roleName === portalForm.linkedRole)
                ?.isContractBased
            : undefined) ?? editing?.isContractBased,
      }),
    [
      form.employeeType,
      form.jobRole,
      editing,
      canAssignPortalAccess,
      portalForm.linkedRole,
      roleDefs,
    ]
  );

  function getTdsBaseFromForm(
    s: {
      monthlySalary: string;
      basicSalary: string;
      hraSalary: string;
      specialAllowance: string;
    },
    contractFlag = formIsContract
  ): number {
    if (contractFlag) {
      return Math.max(0, Number(s.monthlySalary || 0));
    }
    return Math.max(
      0,
      Number(s.basicSalary || 0) +
        Number(s.hraSalary || 0) +
        Number(s.specialAllowance || 0)
    );
  }

  function handleMonthlyCtcChange(val: string) {
    const num = Math.max(0, Number(val || 0));
    const basic = Math.round(num * 0.5);
    const hra = Math.round(num * 0.3);
    const special = Math.max(0, num - basic - hra);
    const hrs = Number(form.standardHours || 8.5);
    setForm((prev) => {
      const nextTdsAmt =
        prev.tdsMode === "PERCENT"
          ? Math.round(
              ((num * Math.max(0, Number(prev.tdsPercent || 0))) / 100) * 100
            ) / 100
          : Math.max(0, Number(prev.tdsDeduction || 0));
      const nextTdsPct =
        prev.tdsMode === "PERCENT"
          ? Math.max(0, Number(prev.tdsPercent || 0))
          : num > 0
          ? Math.round(((nextTdsAmt / num) * 100) * 100) / 100
          : 0;
      return {
        ...prev,
        monthlySalary: val,
        salaryPerHour: calcHourlyRate(num, hrs, policyMonthWorkDays),
        basicSalary: String(basic),
        hraSalary: String(hra),
        specialAllowance: String(special),
        tdsDeduction:
          prev.tdsMode === "PERCENT" ? String(nextTdsAmt) : prev.tdsDeduction,
        tdsPercent:
          prev.tdsMode === "PERCENT" ? prev.tdsPercent : String(nextTdsPct),
      };
    });
  }

  function handleBasicSalaryChange(val: string) {
    const basic = Math.max(0, Number(val || 0));
    const ctc = Math.max(basic, Number(form.monthlySalary || 0));
    const remainder = Math.max(0, ctc - basic);
    const hra = Math.min(Number(form.hraSalary || 0), remainder);
    const special = Math.max(0, remainder - hra);
    setForm((prev) => ({
      ...prev,
      basicSalary: val,
      hraSalary: String(hra),
      specialAllowance: String(special),
    }));
  }

  function handleBreakdownComponentChange(
    field: "basicSalary" | "hraSalary" | "specialAllowance",
    val: string
  ) {
    setForm((prev) => {
      const next = { ...prev, [field]: val };
      const gross =
        Math.max(0, Number(next.basicSalary || 0)) +
        Math.max(0, Number(next.hraSalary || 0)) +
        Math.max(0, Number(next.specialAllowance || 0));
      const hrs = Number(prev.standardHours || 8.5);
      const nextTdsAmt =
        prev.tdsMode === "PERCENT"
          ? Math.round(
              ((gross * Math.max(0, Number(prev.tdsPercent || 0))) / 100) * 100
            ) / 100
          : Math.max(0, Number(prev.tdsDeduction || 0));
      const nextTdsPct =
        prev.tdsMode === "PERCENT"
          ? Math.max(0, Number(prev.tdsPercent || 0))
          : gross > 0
          ? Math.round(((nextTdsAmt / gross) * 100) * 100) / 100
          : 0;
      return {
        ...next,
        monthlySalary: String(gross),
        salaryPerHour: calcHourlyRate(gross, hrs, policyMonthWorkDays),
        tdsDeduction:
          prev.tdsMode === "PERCENT" ? String(nextTdsAmt) : prev.tdsDeduction,
        tdsPercent:
          prev.tdsMode === "PERCENT" ? prev.tdsPercent : String(nextTdsPct),
      };
    });
  }

  function handleTdsModeChange(mode: "AMOUNT" | "PERCENT") {
    setForm((prev) => {
      const ctc = getTdsBaseFromForm(prev);
      if (mode === "PERCENT") {
        const curAmt = Math.max(0, Number(prev.tdsDeduction || 0));
        const existingPct = Math.max(0, Number(prev.tdsPercent || 0));
        const derivedPct =
          existingPct > 0
            ? Math.min(100, existingPct)
            : ctc > 0
            ? Math.min(100, Math.round(((curAmt / ctc) * 100) * 100) / 100)
            : 0;
        const computedAmt =
          Math.round(((ctc * derivedPct) / 100) * 100) / 100;
        return {
          ...prev,
          tdsMode: "PERCENT",
          tdsPercent: String(derivedPct),
          tdsDeduction: String(computedAmt),
        };
      }
      return {
        ...prev,
        tdsMode: "AMOUNT",
      };
    });
  }

  function handleTdsAmountChange(val: string) {
    const amt = Math.max(0, Number(val || 0));
    setForm((prev) => {
      const ctc = getTdsBaseFromForm(prev);
      const pct = ctc > 0 ? Math.round(((amt / ctc) * 100) * 100) / 100 : 0;
      return {
        ...prev,
        tdsMode: "AMOUNT",
        tdsDeduction: val,
        tdsPercent: String(pct),
      };
    });
  }

  function handleTdsPercentChange(val: string) {
    const pct = Math.min(100, Math.max(0, Number(val || 0)));
    setForm((prev) => {
      const ctc = getTdsBaseFromForm(prev);
      const amt = Math.round(((ctc * pct) / 100) * 100) / 100;
      return {
        ...prev,
        tdsMode: "PERCENT",
        tdsPercent: val,
        tdsDeduction: String(amt),
      };
    });
  }

  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result || "");
      // Resize client-side to a crisp 240x240 avatar so database stays fast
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
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          setForm((prev) => ({
            ...prev,
            photoUrl: canvas.toDataURL("image/jpeg", 0.85),
          }));
        } else {
          setForm((prev) => ({ ...prev, photoUrl: rawUrl }));
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  }

  function openNew() {
    setEditing(null);
    setModalGroup("ALL");
    setError("");
    setForm({
      photoUrl: "",
      empCode: "",
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
      gender: "Male",

      address: "",
      country: "India",
      state: "",
      city: "",
      zip: "",

      dob: "",
      qualification: "",
      experience: "",
      maritalStatus: "Single",
      children: "0",

      emergencyContactName: "",
      emergencyContactPhone: "",
      emergencyContactRelation: "",

      department: "Operations",
      designation: "Executive",
      jobRole: "",

      workType: "On-Site",
      employeeType: "Permanent",
      shiftName: shiftOptions[0] || DEFAULT_SHIFTS[0],
      organizationId: sessionOrg.id || "default",
      company: sessionOrg.companyName || companyDefaultName,

      managerId: employees[0]?.id || "",
      workLocation: "Head Office",
      tags: "",

      workEmail: "",
      workPhone: "",
      joinDate: getLocalToday(),
      contractEndDate: "",

      standardHours: String(policyDailyHours),
      monthlySalary: "40000",
      salaryPerHour: calcHourlyRate(40000, policyDailyHours, policyMonthWorkDays),
      basicSalary: "20000",
      hraSalary: "12000",
      specialAllowance: "8000",
      pfDeduction: "1800",
      ptDeduction: "200",
      tdsDeduction: "0",
      tdsMode: "AMOUNT",
      tdsPercent: "0",

      freeLeaveQuota: defaultFreeLeave,
      freeLeavePerMonthCap: "",
      useCustomFreeRule: false,
      customFreeAccrualMode: "EARNED_MONTHLY_CARRY",
      customEarnedPerMonth: "1",
      customMaxAccumulated: "0",
      casualLeaveQuota: "12",
      sickLeaveQuota: "10",
      paidLeaveQuota: "15",

      bankName: "",
      bankAccountNo: "",
      ifscCode: "",
      bankBranch: "",
      panNumber: "",

      bankAddress: "",
      bankCountry: "India",
      bankState: "",
      bankCity: "",

      isActive: true,
    });
    setPortalForm({
      enablePortalLogin: false,
      linkedRole: "EMPLOYEE",
      loginEmail: "",
      loginMode: "INVITE",
      password: "",
      restrictOrgs: false,
      allowedOrgIds: [],
    });
    setShowModal(true);
  }

  function openEdit(emp: EmployeeItem) {
    setEditing(emp);
    setModalGroup("ALL");
    setError("");

    const parts = emp.name.trim().split(/\s+/);
    const fName = emp.firstName || parts[0] || "";
    const lName =
      emp.lastName || (parts.length > 1 ? parts.slice(1).join(" ") : "");
    const ctc = emp.monthlySalary || 0;
    const hrs = emp.standardHours || 8.5;

    setForm({
      photoUrl: emp.photoUrl || "",
      empCode: emp.empCode,
      firstName: fName,
      lastName: lName,
      email: emp.email || "",
      phone: emp.phone || "",
      gender: emp.gender || "Male",

      address: emp.address || "",
      country: emp.country || "India",
      state: emp.state || "",
      city: emp.city || "",
      zip: emp.zip || "",

      dob: emp.dob || "",
      qualification: emp.qualification || "",
      experience: emp.experience || "",
      maritalStatus: emp.maritalStatus || "Single",
      children: String(emp.children ?? 0),

      emergencyContactName: emp.emergencyContactName || "",
      emergencyContactPhone: emp.emergencyContactPhone || "",
      emergencyContactRelation: emp.emergencyContactRelation || "",

      department: emp.department,
      designation: emp.designation,
      jobRole: emp.jobRole || "",

      workType: emp.workType || "On-Site",
      employeeType: emp.employeeType || "Permanent",
      shiftName: emp.shiftName || shiftOptions[0] || DEFAULT_SHIFTS[0],
      organizationId:
        emp.organizationId ||
        resolveClientEmployeeOrganization(
          emp,
          effectiveOrganizations,
          sessionOrg
        ).id ||
        "",
      company:
        emp.company ||
        resolveClientEmployeeOrganization(
          emp,
          effectiveOrganizations,
          sessionOrg
        ).companyName ||
        companyDefaultName,

      managerId: emp.managerId || "",
      workLocation: emp.workLocation || "",
      tags: emp.tags || "",

      workEmail: emp.workEmail || "",
      workPhone: emp.workPhone || "",
      joinDate: emp.joinDate,
      contractEndDate: emp.contractEndDate || "",

      standardHours: String(hrs),
      monthlySalary: String(ctc),
      salaryPerHour:
        emp.salaryPerHour && emp.salaryPerHour > 0
          ? String(emp.salaryPerHour)
          : calcHourlyRate(ctc, hrs, policyMonthWorkDays),
      basicSalary: String(emp.basicSalary || 0),
      hraSalary: String(emp.hraSalary || 0),
      specialAllowance: String(emp.specialAllowance || 0),
      pfDeduction: String(emp.pfDeduction || 0),
      ptDeduction: String(emp.ptDeduction ?? 200),
      tdsDeduction: String(emp.tdsDeduction ?? 0),
      tdsMode: emp.tdsMode === "PERCENT" ? "PERCENT" : "AMOUNT",
      tdsPercent: String(
        emp.tdsPercent !== undefined && emp.tdsPercent > 0
          ? emp.tdsPercent
          : ctc > 0 && (emp.tdsDeduction ?? 0) > 0
          ? Math.round((((emp.tdsDeduction ?? 0) / ctc) * 100) * 100) / 100
          : 0
      ),

      freeLeaveQuota: String(emp.freeLeaveQuota ?? 12),
      freeLeavePerMonthCap:
        emp.freeLeavePerMonthCap !== null &&
        emp.freeLeavePerMonthCap !== undefined
          ? String(emp.freeLeavePerMonthCap)
          : "",
      ...(() => {
        const ov = parseEmployeeFreeLeaveOverride(emp.freeLeaveCustomJson);
        return {
          useCustomFreeRule: ov.useCustomRule,
          customFreeAccrualMode: (ov.accrualMode ||
            "EARNED_MONTHLY_CARRY") as FreeLeaveAccrualMode,
          customEarnedPerMonth: String(ov.earnedPerMonth ?? 1),
          customMaxAccumulated: String(ov.maxAccumulatedBalance ?? 0),
        };
      })(),
      casualLeaveQuota: String(emp.casualLeaveQuota ?? 12),
      sickLeaveQuota: String(emp.sickLeaveQuota ?? 10),
      paidLeaveQuota: String(emp.paidLeaveQuota ?? 15),

      bankName: emp.bankName || "",
      bankAccountNo: emp.bankAccountNo || "",
      ifscCode: emp.ifscCode || "",
      bankBranch: emp.bankBranch || "",
      panNumber: emp.panNumber || "",

      bankAddress: emp.bankAddress || "",
      bankCountry: emp.bankCountry || "India",
      bankState: emp.bankState || "",
      bankCity: emp.bankCity || "",

      isActive: emp.isActive,
    });
    setPortalForm({
      enablePortalLogin: false,
      linkedRole: emp.linkedRole || "EMPLOYEE",
      loginEmail: emp.linkedUserEmail || emp.workEmail || emp.email || "",
      loginMode: "INVITE",
      password: "",
      restrictOrgs: (emp.allowedOrgIds?.length || 0) > 0,
      allowedOrgIds: emp.allowedOrgIds || [],
    });
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const fullName = [form.firstName.trim(), form.lastName.trim()]
        .filter(Boolean)
        .join(" ");
      if (!fullName) {
        setError("First Name is required.");
        setSaving(false);
        return;
      }

      const url = editing
        ? `/api/attendance/employees/${editing.id}`
        : "/api/attendance/employees";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          name: fullName,
          organizationId: form.organizationId || null,
          photoUrl: form.photoUrl || null,
          managerId: form.managerId || null,
          contractEndDate: form.contractEndDate || null,
          children: Number(form.children || 0),
          standardHours: Number(form.standardHours || 8.5),
          monthlySalary: Number(form.monthlySalary || 0),
          salaryPerHour: Number(form.salaryPerHour || 0),
          basicSalary: Number(form.basicSalary || 0),
          hraSalary: Number(form.hraSalary || 0),
          specialAllowance: Number(form.specialAllowance || 0),
          pfDeduction: Number(form.pfDeduction || 0),
          ptDeduction: Number(form.ptDeduction || 0),
          tdsDeduction: Number(form.tdsDeduction || 0),
          tdsMode: form.tdsMode,
          tdsPercent: Number(form.tdsPercent || 0),
          freeLeaveQuota: Number(form.freeLeaveQuota || 0),
          freeLeavePerMonthCap:
            form.freeLeavePerMonthCap.trim() === ""
              ? null
              : Number(form.freeLeavePerMonthCap),
          freeLeaveCustomJson: form.useCustomFreeRule
            ? JSON.stringify({
                useCustomRule: true,
                accrualMode: form.customFreeAccrualMode,
                earnedPerMonth: Math.max(
                  0,
                  Number(form.customEarnedPerMonth || 0)
                ),
                carryForwardMonthly:
                  form.customFreeAccrualMode !== "EARNED_MONTHLY_LAPSE",
                maxAccumulatedBalance: Math.max(
                  0,
                  Number(form.customMaxAccumulated || 0)
                ),
              })
            : null,
          casualLeaveQuota: Number(form.casualLeaveQuota || 0),
          sickLeaveQuota: Number(form.sickLeaveQuota || 0),
          paidLeaveQuota: Number(form.paidLeaveQuota || 0),
          ...(canAssignPortalAccess
            ? {
                portalAccess: {
                  ...portalForm,
                  loginEmail:
                    portalForm.loginEmail.trim() ||
                    form.workEmail.trim() ||
                    form.email.trim(),
                  allowedOrgIds: portalForm.restrictOrgs
                    ? portalForm.allowedOrgIds
                    : [],
                },
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save employee");
      } else {
        setShowModal(false);
        if (res.status === 202 || data.pendingApproval) {
          setApprovalBanner(
            data.message ||
              "Update request submitted for Admin/Manager approval. Showing last approved details until approved."
          );
          window.dispatchEvent(new Event("opspulse:session-refresh"));
        } else if (data.portalWarning || data.inviteUrl) {
          const parts: string[] = [];
          if (data.portalWarning) parts.push(String(data.portalWarning));
          if (data.inviteUrl) parts.push(`Portal Invite Link: ${data.inviteUrl}`);
          setApprovalBanner(parts.join(" • "));
        }
        await loadEmployees();
      }
    } catch {
      setError("Network error while saving employee.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(emp: EmployeeItem) {
    if (
      !confirm(
        `Delete employee "${emp.name}" (${emp.empCode}) and all linked attendance/payroll records?`
      )
    )
      return;
    const res = await fetch(`/api/attendance/employees/${emp.id}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 202 || data.pendingApproval) {
      setApprovalBanner(
        data.message ||
          "Delete request submitted for Admin/Manager approval. Record remains unchanged until approved."
      );
      window.dispatchEvent(new Event("opspulse:session-refresh"));
    }
    if (res.ok) loadEmployees();
  }

  async function handleSaveEmployeeConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    setConfigMsg("");
    try {
      const res = await fetch("/api/attendance/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          defaultYearlyFreeLeave: Number(defaultFreeLeave),
          probationDays: Number(probationDays),
          applyYearlyFreeLeaveToAll: applyToAll,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (res.status === 202 || data.pendingApproval) {
          setApprovalBanner(
            data.message ||
              "Configuration update submitted for Admin/Manager approval. Showing last approved defaults until approved."
          );
          window.dispatchEvent(new Event("opspulse:session-refresh"));
        } else {
          setConfigMsg("Employee defaults saved!");
          setTimeout(() => setConfigMsg(""), 3000);
        }
        setApplyToAll(false);
        await loadEmployees();
      }
    } finally {
      setSavingConfig(false);
    }
  }

  function renderAvatar(emp: { name: string; photoUrl?: string | null }, size = "w-9 h-9") {
    if (emp.photoUrl) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={emp.photoUrl}
          alt={emp.name}
          className={`${size} rounded-xl object-cover border border-slate-200 shrink-0`}
        />
      );
    }
    const initials = emp.name
      .split(" ")
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
    return (
      <div
        className={`${size} rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center font-bold text-xs shrink-0`}
      >
        {initials || "EM"}
      </div>
    );
  }

  function renderOrgNode(emp: EmployeeItem, depth = 0): React.ReactNode {
    const reports = orgTree.childrenMap.get(emp.id) || [];
    return (
      <div key={emp.id} className="space-y-3">
        <div
          className={`p-4 rounded-2xl border bg-white shadow-2xs flex items-center justify-between gap-4 ${
            depth === 0
              ? "border-indigo-300 bg-indigo-50/30"
              : "border-slate-200/80"
          }`}
        >
          <div className="flex items-center gap-3">
            {renderAvatar(emp, "w-10 h-10")}
            <div>
              <div className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <span>{emp.name}</span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                  {emp.empCode}
                </span>
              </div>
              <div className="text-xs text-slate-500">
                {emp.designation}
                {emp.jobRole ? ` (${emp.jobRole})` : ""} •{" "}
                <b>{emp.department}</b>
                {emp.workLocation ? ` • ${emp.workLocation}` : ""}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {reports.length > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold">
                {reports.length} Direct Report{reports.length === 1 ? "" : "s"}
              </span>
            )}
            {!isReadOnly && (
              <button
                type="button"
                onClick={() => openEdit(emp)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Edit Profile
              </button>
            )}
          </div>
        </div>

        {reports.length > 0 && (
          <div className="pl-6 sm:pl-10 border-l-2 border-indigo-200/80 space-y-3 ml-4">
            {reports.map((child) => renderOrgNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  }

  const showIdentityPersonal =
    modalGroup === "ALL" || modalGroup === "IDENTITY_PERSONAL";
  const showPositionWork =
    modalGroup === "ALL" || modalGroup === "POSITION_WORK";
  const showSalaryLeave =
    modalGroup === "ALL" || modalGroup === "SALARY_LEAVE";
  const showBankAccount =
    modalGroup === "ALL" || modalGroup === "BANK_ACCOUNT";
  const showRoleAccess =
    modalGroup === "ALL" || modalGroup === "ROLE_ACCESS";

  return (
    <div className="p-5 sm:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Employee
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Directory, organization hierarchy, employee requests, work
            schedules, policies & configuration
          </p>
        </div>
        {canAddNewEmployee && (
          <button
            type="button"
            onClick={openNew}
            className="h-8 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs cursor-pointer self-start sm:self-auto"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add New Employee</span>
          </button>
        )}
      </div>

      {/* Sub-Tabs */}
      <SectionSubTabs sectionId="employee" activeTab={activeTab} />

      {approvalBanner && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3">
          <span>{approvalBanner}</span>
          <button
            type="button"
            onClick={() => setApprovalBanner("")}
            className="text-xs text-amber-700 hover:text-amber-950 font-bold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. DASHBOARD */}
      {activeTab === "dashboard" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span>Active Staff</span>
                <UserCheck className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">
                {stats.activeCount}{" "}
                <span className="text-xs font-normal text-slate-400">
                  / {stats.totalCount}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span>Monthly CTC Base</span>
                <IndianRupee className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">
                ₹{stats.totalPayroll.toLocaleString("en-IN")}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span>Avg Yearly Free Leave</span>
                <ShieldCheck className="w-4 h-4 text-teal-600" />
              </div>
              <div className="text-2xl font-bold text-teal-700 mt-2">
                {stats.avgFree} days/yr
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span>Departments</span>
                <Building className="w-4 h-4 text-violet-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-2">
                {stats.depts}
              </div>
            </div>
          </div>

          {/* Horilla Pending Request Counters + Distribution Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Link
              href="/employees?tab=requests"
              className="p-4 rounded-2xl bg-white border border-slate-200/80 hover:border-indigo-300 flex items-center justify-between transition"
            >
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">
                  Shift Requests & Allocations
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Pending approval
                </div>
              </div>
              <span className="text-2xl font-bold text-indigo-700">
                {stats.pendingShiftReqs}
              </span>
            </Link>

            <Link
              href="/employees?tab=requests"
              className="p-4 rounded-2xl bg-white border border-slate-200/80 hover:border-teal-300 flex items-center justify-between transition"
            >
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">
                  Work Type Requests
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  On-Site / Hybrid / Remote
                </div>
              </div>
              <span className="text-2xl font-bold text-teal-700">
                {stats.pendingWorkTypeReqs}
              </span>
            </Link>

            <Link
              href="/employees?tab=requests"
              className="p-4 rounded-2xl bg-white border border-slate-200/80 hover:border-amber-300 flex items-center justify-between transition"
            >
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">
                  Document & HR Requests
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Pending verification / letters
                </div>
              </div>
              <span className="text-2xl font-bold text-amber-700">
                {stats.pendingDocReqs}
              </span>
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900 text-sm">
                  Department Distribution
                </h2>
                <Link
                  href="/employees?tab=employees"
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  Directory →
                </Link>
              </div>
              <div className="space-y-3">
                {stats.deptBreakdown.map(([dept, count]) => {
                  const pct =
                    stats.activeCount > 0
                      ? Math.round((count / stats.activeCount) * 100)
                      : 0;
                  return (
                    <div key={dept} className="space-y-1">
                      <div className="flex justify-between text-xs font-semibold text-slate-700">
                        <span>{dept}</span>
                        <span>
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-indigo-600 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900 text-sm">
                  Work Type & Shift Distribution
                </h2>
                <Link
                  href="/employees?tab=work-schedules"
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  Schedules →
                </Link>
              </div>
              <div className="space-y-2.5">
                {stats.workTypeBreakdown.map(([wt, cnt]) => (
                  <div
                    key={wt}
                    className="flex items-center justify-between text-xs p-2 rounded-xl bg-slate-50 border border-slate-100"
                  >
                    <span className="font-semibold text-slate-700">{wt}</span>
                    <span className="font-bold text-teal-700">{cnt} staff</span>
                  </div>
                ))}
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  {stats.shiftBreakdown.map(([sh, cnt]) => (
                    <div
                      key={sh}
                      className="flex items-center justify-between text-xs text-slate-600"
                    >
                      <span>{sh}</span>
                      <span className="font-bold text-slate-900">{cnt}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
              <h2 className="font-bold text-slate-900 text-sm">
                Quick Employee Operations
              </h2>
              <div className="grid grid-cols-1 gap-2.5 text-xs">
                <Link
                  href="/employees?tab=org-chart"
                  className="p-3 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/30 transition"
                >
                  <div className="font-bold text-slate-900">
                    Organization Chart
                  </div>
                  <p className="text-slate-500 mt-0.5">
                    Inspect reporting managers & team hierarchy
                  </p>
                </Link>
                <Link
                  href="/employees?tab=policies-discipline"
                  className="p-3 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/30 transition"
                >
                  <div className="font-bold text-slate-900">
                    Policies, FAQ, Discipline & Penalty
                  </div>
                  <p className="text-slate-500 mt-0.5">
                    Company policies, HR FAQs & disciplinary logs
                  </p>
                </Link>
                <Link
                  href="/payroll?tab=contracts"
                  className="p-3 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/30 transition"
                >
                  <div className="font-bold text-slate-900">
                    Compensation Contracts
                  </div>
                  <p className="text-slate-500 mt-0.5">
                    2-way synced Basic, Monthly CTC & Hourly Rate contracts
                  </p>
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. EMPLOYEES DIRECTORY (Horilla Search, Group By, Card/Table Toggle, Export, Archive & 360° Profile) */}
      {activeTab === "employees" && (
        <div className="space-y-4">
          <MobileFilterBar
            activeFilterCount={
              (groupBy !== "NONE" ? 1 : 0) +
              (orgFilter !== "ALL" ? 1 : 0) +
              (statusFilter !== "ACTIVE" ? 1 : 0)
            }
            searchSlot={
              <div className="relative flex-1 min-w-0 sm:max-w-md">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search employee name, badge ID, department, role, tags..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-8 w-full pl-9 pr-4 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm"
                />
              </div>
            }
            primaryActionSlot={
              canAddNewEmployee ? (
                <button
                  type="button"
                  onClick={openNew}
                  className="sm:hidden h-8 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5 shrink-0" />
                  <span>Add</span>
                </button>
              ) : undefined
            }
          >
            <div className="h-8 inline-flex items-center gap-1.5 px-3 rounded-xl border border-slate-200 bg-white text-xs whitespace-nowrap shrink-0">
              <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="text-slate-500">Group By:</span>
              <select
                value={groupBy}
                onChange={(e) =>
                  setGroupBy(
                    e.target.value as
                      | "NONE"
                      | "DEPARTMENT"
                      | "DESIGNATION"
                      | "WORK_TYPE"
                      | "SHIFT"
                  )
                }
                className="font-semibold text-slate-700 bg-transparent focus:outline-none"
              >
                <option value="NONE">None</option>
                <option value="DEPARTMENT">Department</option>
                <option value="DESIGNATION">Job Position</option>
                <option value="WORK_TYPE">Work Type</option>
                <option value="SHIFT">Shift</option>
              </select>
            </div>

            {effectiveOrganizations.length > 0 && (
              <div
                data-ro-keep="true"
                className="h-8 inline-flex items-center gap-1.5 px-3 rounded-xl border border-slate-200 bg-white text-xs whitespace-nowrap shrink-0"
              >
                <Building2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                <span className="text-slate-500">Organization:</span>
                <select
                  data-ro-keep="true"
                  value={orgFilter}
                  onChange={(e) => setOrgFilter(e.target.value)}
                  className="font-semibold text-slate-700 bg-transparent focus:outline-none max-w-[170px] truncate"
                >
                  <option value="ALL">All Organizations</option>
                  {effectiveOrganizations.map((org) => {
                    const orgId = org.id || "default";
                    return (
                      <option key={orgId} value={orgId}>
                        {org.brandName} ({org.companyName})
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {!isReadOnly && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={exportEmployeesCSV}
                  className="h-8 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Excel/CSV</span>
                </button>
                {(isFullAccess || canWriteAllOnRoute(currentRouteAccess)) && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setShowBulkModal(true)}
                      className="h-8 px-3 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-xs font-semibold text-indigo-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Bulk Import / Export</span>
                    </button>
                    <InfoTooltip content="Bulk import or export All Employee Details or All Role Profile Details via CSV, including downloadable Sample CSV files." />
                  </div>
                )}
              </div>
            )}

            <div className="h-8 inline-flex items-center p-0.5 rounded-xl bg-slate-200/70 shrink-0">
              {(["ACTIVE", "INACTIVE", "ALL"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`h-7 px-3 rounded-lg text-xs font-semibold inline-flex items-center whitespace-nowrap shrink-0 transition cursor-pointer ${
                    statusFilter === st
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600"
                  }`}
                >
                  {st === "ACTIVE"
                    ? "Active"
                    : st === "INACTIVE"
                    ? "Archived"
                    : "All"}
                </button>
              ))}
            </div>

            <div className="h-8 inline-flex items-center p-0.5 rounded-xl bg-slate-200/70 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode("TABLE")}
                title="Table View"
                className={`h-7 w-7 inline-flex items-center justify-center rounded-lg cursor-pointer ${
                  viewMode === "TABLE"
                    ? "bg-white text-indigo-600 shadow-2xs"
                    : "text-slate-500"
                }`}
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("CARDS")}
                title="Horilla Card View"
                className={`h-7 w-7 inline-flex items-center justify-center rounded-lg cursor-pointer ${
                  viewMode === "CARDS"
                    ? "bg-white text-indigo-600 shadow-2xs"
                    : "text-slate-500"
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>
          </MobileFilterBar>

          {loading ? (
            <div className="p-12 text-center text-sm text-slate-500 bg-white rounded-2xl border border-slate-200/80">
              Loading employee directory...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center space-y-2 bg-white rounded-2xl border border-slate-200/80">
              <Users className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="font-semibold text-slate-700">
                No employees found
              </div>
            </div>
          ) : viewMode === "CARDS" ? (
            <div className="space-y-5">
              {groupedEmployees.map((grp) => (
                <div key={grp.key} className="space-y-3">
                  {grp.title && (
                    <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-700 px-1">
                      {grp.title}
                    </h3>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {grp.list.map((emp) => (
                      <div
                        key={emp.id}
                        className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-2xs hover:border-indigo-300 transition"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3">
                            {renderAvatar(emp, "w-11 h-11")}
                            <div>
                              <button
                                type="button"
                                onClick={() => setProfileEmp(emp)}
                                className="font-bold text-slate-900 hover:text-indigo-600 text-left text-sm cursor-pointer"
                              >
                                {emp.name}
                              </button>
                              <div className="text-xs text-slate-500">
                                <span className="font-mono">{emp.empCode}</span>{" "}
                                • {emp.designation}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              emp.isActive
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {emp.isActive ? "Online / Active" : "Archived"}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                          <div>
                            <div className="text-[10px] uppercase text-slate-400">
                              Department
                            </div>
                            <div className="font-semibold text-slate-800">
                              {emp.department}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase text-slate-400">
                              Work Type
                            </div>
                            <div className="font-semibold text-slate-800">
                              {emp.workType || "On-Site"}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase text-slate-400">
                              Monthly CTC
                            </div>
                            <div className="font-bold text-indigo-700">
                              ₹{(emp.monthlySalary || 0).toLocaleString("en-IN")}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase text-slate-400">
                              Free Leave
                            </div>
                            <div className="font-bold text-teal-700">
                              {emp.freeLeaveQuota}d/yr
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <button
                            type="button"
                            onClick={() => setProfileEmp(emp)}
                            className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
                          >
                            360° Profile →
                          </button>
                          {!isReadOnly && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEdit(emp)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleArchiveEmployee(emp)}
                                title={
                                  emp.isActive
                                    ? "Archive Employee"
                                    : "Restore Employee"
                                }
                                className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 cursor-pointer"
                              >
                                <Archive className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
              <ScrollableTableWrapper>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-3.5 px-4 sticky left-0 z-20 bg-slate-50 border-r border-slate-200/60">
                        Employee
                      </th>
                      <th className="py-3.5 px-4">Position & Employment</th>
                      <th className="py-3.5 px-4">Contract CTC & Deductions</th>
                      <th className="py-3.5 px-4 text-teal-700">
                        Yearly Free Leave & Quotas
                      </th>
                      <th className="py-3.5 px-4">Bank & PAN</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {groupedEmployees.map((grp) => (
                      <React.Fragment key={grp.key}>
                        {grp.title && (
                          <tr className="bg-indigo-50/50">
                            <td
                              colSpan={6}
                              className="py-2 px-4 text-xs font-bold text-indigo-900"
                            >
                              {grp.title}
                            </td>
                          </tr>
                        )}
                        {grp.list.map((emp) => (
                          <tr key={emp.id} className="hover:bg-slate-50/50">
                            <td className="py-3.5 px-4 sticky left-0 z-10 bg-white border-r border-slate-100">
                              <div className="flex items-center gap-3">
                                {renderAvatar(emp)}
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => setProfileEmp(emp)}
                                    className="font-semibold text-slate-900 hover:text-indigo-600 flex items-center gap-2 cursor-pointer text-left"
                                  >
                                    <span>{emp.name}</span>
                                    {!emp.isActive && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">
                                        Archived
                                      </span>
                                    )}
                                  </button>
                                  <div className="text-xs text-slate-500">
                                    <span className="font-mono">
                                      {emp.empCode}
                                    </span>
                                    {emp.phone ? ` • ${emp.phone}` : ""}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3.5 px-4">
                              <div className="font-medium text-slate-800">
                                {emp.designation || "—"}
                                {emp.jobRole ? ` • ${emp.jobRole}` : ""}
                              </div>
                              <div className="text-xs text-slate-500">
                                {emp.department || "—"} •{" "}
                                {emp.employeeType || "Permanent"} (
                                {emp.workType || "On-Site"})
                              </div>
                              {emp.joinDate && (
                                <div className="text-[11px] text-indigo-600 mt-0.5">
                                  Joined {emp.joinDate}
                                  {emp.contractEndDate
                                    ? ` → ${emp.contractEndDate}`
                                    : ""}
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-4">
                              {emp.monthlySalary === undefined &&
                              emp.basicSalary === undefined ? (
                                <span className="text-xs italic text-slate-400">
                                  Hidden by role
                                </span>
                              ) : (
                                <>
                                  <div className="font-bold text-slate-900">
                                    ₹
                                    {(emp.monthlySalary || 0).toLocaleString(
                                      "en-IN"
                                    )}
                                    /mo{" "}
                                    <span className="text-[11px] font-medium text-teal-700">
                                      (₹{emp.salaryPerHour || 0}/hr)
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    Basic: ₹{emp.basicSalary ?? 0} • PF: ₹
                                    {emp.pfDeduction ?? 0} • TDS: ₹
                                    {emp.tdsDeduction || 0}
                                    {emp.tdsMode === "PERCENT" &&
                                    (emp.tdsPercent ?? 0) > 0
                                      ? ` (${emp.tdsPercent}%)`
                                      : ""}
                                  </div>
                                </>
                              )}
                            </td>

                            <td className="py-3.5 px-4">
                              {emp.freeLeaveQuota === undefined &&
                              emp.casualLeaveQuota === undefined ? (
                                <span className="text-xs italic text-slate-400">
                                  Hidden by role
                                </span>
                              ) : (
                                <>
                                  <div className="font-bold text-teal-700">
                                    Free: {emp.freeLeaveQuota ?? 0}d/yr (Used:{" "}
                                    {emp.leaveUsage?.freeUsed ?? 0})
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    CL: {emp.casualLeaveQuota ?? 0} • SL:{" "}
                                    {emp.sickLeaveQuota ?? 0} • PL:{" "}
                                    {emp.paidLeaveQuota ?? 0}
                                  </div>
                                </>
                              )}
                            </td>

                            <td className="py-3.5 px-4 text-xs text-slate-600">
                              <div>
                                {emp.bankName || "—"}
                                {emp.bankBranch ? ` (${emp.bankBranch})` : ""}
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono">
                                {emp.panNumber || ""}
                              </div>
                            </td>

                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setProfileEmp(emp)}
                                  title="360° Employee Profile"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                                {!isReadOnly && (
                                  <Link
                                    href={`/settings?tab=users&inviteEmpId=${emp.id}`}
                                    title="Invite Employee Login via Email"
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-violet-600 hover:bg-violet-50"
                                  >
                                    <Mail className="w-4 h-4" />
                                  </Link>
                                )}
                                <Link
                                  href={`/salary-slips?empId=${emp.id}`}
                                  title="View Salary Slip"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50"
                                >
                                  <FileText className="w-4 h-4" />
                                </Link>
                                {!isReadOnly && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openEdit(emp)}
                                      title="Edit employee"
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                                    >
                                      <Edit3 className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => toggleArchiveEmployee(emp)}
                                      title={
                                        emp.isActive
                                          ? "Archive employee"
                                          : "Un-archive employee"
                                      }
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 cursor-pointer"
                                    >
                                      <Archive className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDelete(emp)}
                                      title="Delete employee"
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </ScrollableTableWrapper>
            </div>
          )}
        </div>
      )}

      {/* 3. ORGANIZATION CHART */}
      {activeTab === "org-chart" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 space-y-5">
          <div>
            <h2 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-indigo-600" />
              <span>Organization Reporting Hierarchy</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isReadOnly
                ? "Browse your organisation structure and reporting lines."
                : "Click \u201cEdit Profile\u201d on any card to update reporting lines or work location"}
            </p>
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Building organization chart...
            </div>
          ) : orgTree.roots.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No active employees found.
            </div>
          ) : (
            <div className="space-y-4">
              {orgTree.roots.map((root) => renderOrgNode(root, 0))}
            </div>
          )}
        </div>
      )}

      {/* 4. REQUESTS */}
      {activeTab === "requests" && (
        <HrRecordsManager
          moduleName="EMPLOYEE"
          category="SHIFT_REQUEST"
          hideImportExport={isSelfRequestMode}
          createOnly={isSelfRequestMode}
          subTabs={[
            {
              category: "SHIFT_REQUEST",
              label: "Shift Requests",
              heading: "Employee Shift Change Requests",
              description: isSelfRequestMode
                ? "Submit a shift change request for Admin / Manager approval"
                : "Approving a Shift Request automatically updates the employee's assigned Shift",
              addButtonLabel: "New Shift Request",
              titleLabel: "Requested Target Shift",
              subtitleLabel: "Reason & Current Shift",
              dateLabel: "Effective Date",
              statusOptions: ["PENDING", "APPROVED", "REJECTED", "CLOSED"],
              defaultStatus: "PENDING",
              enableApproveReject: true,
              allowRequest: true,
            },
            ...(!isSelfRequestMode
              ? [
                  {
                    category: "SHIFT_ALLOCATION",
                    label: "Shift Allocations",
                    heading: "Manager Shift Allocations",
                    description:
                      "Assign temporary or sprint-based shifts with start and end dates",
                    addButtonLabel: "Allocate Shift",
                    titleLabel: "Allocated Shift",
                    subtitleLabel: "Allocation Notes",
                    dateLabel: "Start Date",
                    showEndDate: true,
                    endDateLabel: "End Date",
                    statusOptions: ["PENDING", "APPROVED", "ACTIVE", "CLOSED"],
                    defaultStatus: "APPROVED",
                    enableApproveReject: true,
                    allowRequest: false,
                  },
                ]
              : []),
            {
              category: "WORK_TYPE_REQUEST",
              label: "Work Type Requests",
              heading: "Work Type Requests (On-Site / Hybrid / Remote)",
              description: isSelfRequestMode
                ? "Request On-Site, Hybrid, or Remote work arrangement for approval"
                : "Approving a Work Type Request automatically updates the employee's Work Type",
              addButtonLabel: "New Work Type Request",
              titleLabel: "Requested Work Type (On-Site / Hybrid / Remote)",
              subtitleLabel: "Reason & Schedule Notes",
              dateLabel: "Requested Date",
              statusOptions: ["PENDING", "APPROVED", "REJECTED", "CLOSED"],
              defaultStatus: "PENDING",
              enableApproveReject: true,
              allowRequest: true,
            },
            {
              category: "DOCUMENT_REQUEST",
              label: "Document Requests",
              heading: isSelfRequestMode
                ? "Document Requests"
                : "Employee KYC & Document Submission Requests",
              description: isSelfRequestMode
                ? "Request official HR documents, letters, or KYC verification"
                : "Request PAN, Aadhaar, Educational Certificates or Signed Contracts from staff",
              addButtonLabel: isSelfRequestMode
                ? "New Document Request"
                : "Request Document",
              titleLabel: "Document Name",
              subtitleLabel: "Format & Verification Notes",
              dateLabel: isSelfRequestMode ? "Requested Date" : "Due Date",
              statusOptions: ["PENDING", "APPROVED", "COMPLETED", "REJECTED"],
              defaultStatus: "PENDING",
              enableApproveReject: true,
              allowRequest: true,
            },
            {
              category: "REQUEST",
              label: "HR Requests",
              heading: isSelfRequestMode
                ? "HR Requests"
                : "General HR Letters & Bank Update Requests",
              description: isSelfRequestMode
                ? "Submit HR requests such as address proof letters, salary certificates & general queries"
                : "Address proof letters, salary certificates & bank account update requests",
              addButtonLabel: "New HR Request",
              titleLabel: "Request Subject",
              subtitleLabel: "Details & Notes",
              dateLabel: "Requested Date",
              statusOptions: ["PENDING", "APPROVED", "REJECTED", "CLOSED"],
              defaultStatus: "PENDING",
              enableApproveReject: true,
              allowRequest: true,
            },
          ]}
          heading="Employee Requests"
          description={
            isSelfRequestMode
              ? "Submit shift requests, work type requests, document requests & HR requests"
              : "Shift requests, shift allocations, work type requests & document requests"
          }
          addButtonLabel="New Request"
          onChanged={loadEmployees}
        />
      )}

      {/* 5. WORK SCHEDULES (Horilla 3 sub-tabs: Shift Roster | Rotating Shift Assign | Rotating Work Type Assign) */}
      {activeTab === "work-schedules" && (
        <HrRecordsManager
          moduleName="EMPLOYEE"
          category="WORK_SCHEDULE"
          subTabs={[
            {
              category: "WORK_SCHEDULE",
              label: "Shift Roster & Templates",
              heading: "Company Shift Templates & Timings",
              description:
                "Define standard shifts available across Employee Profile & Attendance",
              addButtonLabel: "Add Shift Schedule",
              titleLabel: "Shift Name & Timing (e.g. Morning 08:30 - 17:30)",
              subtitleLabel: "Working Days, Break & Grace Window",
              showEmployee: false,
              showDate: false,
              statusOptions: ["ACTIVE", "CLOSED"],
              defaultStatus: "ACTIVE",
            },
            {
              category: "ROTATING_SHIFT",
              label: "Rotating Shift Assign",
              heading: "Rotating Shift Assignments",
              description:
                "Assign weekly or bi-weekly rotating shift cycles to employees",
              addButtonLabel: "Assign Rotating Shift",
              titleLabel: "Rotation Rule / Cycle Name",
              subtitleLabel: "Current Shift → Next Shift & Frequency",
              showEmployee: true,
              showDate: true,
              dateLabel: "Start Date",
              statusOptions: ["ACTIVE", "CLOSED"],
              defaultStatus: "ACTIVE",
            },
            {
              category: "ROTATING_WORK_TYPE",
              label: "Rotating Work Type Assign",
              heading: "Rotating Work Type Assignments",
              description:
                "Assign alternating On-Site ↔ Hybrid/Remote schedules to staff",
              addButtonLabel: "Assign Rotating Work Type",
              titleLabel: "Work Type Rotation Name",
              subtitleLabel: "Rotation Frequency & Days",
              showEmployee: true,
              showDate: true,
              dateLabel: "Effective Date",
              statusOptions: ["ACTIVE", "CLOSED"],
              defaultStatus: "ACTIVE",
            },
          ]}
          heading="Work Schedules"
          description="Shift schedules, rotating shift assignments & rotating work types"
          addButtonLabel="Add Schedule"
          onChanged={loadEmployees}
        />
      )}

      {/* 6. POLICIES & DISCIPLINE (Horilla 4 sub-tabs: Policies | FAQ | Disciplinary Actions | Penalty) */}
      {activeTab === "policies-discipline" && (
        <HrRecordsManager
          moduleName="EMPLOYEE"
          category="DISCIPLINE"
          subTabs={[
            {
              category: "DISCIPLINE",
              label: "Policies & Advisories",
              heading: "Company HR Policies & Disciplinary Actions",
              description:
                "Publish workplace policies or record employee disciplinary warnings/counseling",
              addButtonLabel: "Add Policy / Action",
              titleLabel: "Policy Title / Disciplinary Subject",
              subtitleLabel: "Policy Details or Action Taken",
              showEmployee: true,
              dateLabel: "Effective / Incident Date",
              statusOptions: ["PUBLISHED", "OPEN", "CLOSED"],
              defaultStatus: "PUBLISHED",
            },
            {
              category: "POLICY_FAQ",
              label: "HR FAQ",
              heading: "Company Policy Frequently Asked Questions (FAQ)",
              description:
                "Searchable Q&A reference for employees regarding leaves, payroll & shifts",
              addButtonLabel: "Add FAQ Question",
              titleLabel: "Question",
              subtitleLabel: "Answer",
              showEmployee: false,
              showDate: false,
              statusOptions: ["PUBLISHED", "CLOSED"],
              defaultStatus: "PUBLISHED",
            },
            {
              category: "PENALTY",
              label: "Penalty Accounts",
              heading: "Disciplinary & Late Arrival Penalty Records",
              description:
                "Track fine amounts or LOP penalty advisories linked to employees",
              addButtonLabel: "Add Penalty Record",
              titleLabel: "Penalty Reason",
              subtitleLabel: "Policy Clause / LOP Remarks",
              showEmployee: true,
              amountLabel: "Penalty Amount (₹)",
              amountPrefix: "₹",
              dateLabel: "Penalty Date",
              statusOptions: ["ACTIVE", "DEDUCTED", "CLOSED"],
              defaultStatus: "ACTIVE",
            },
          ]}
          heading="Policies & Discipline"
          description="Workplace HR policies, FAQs, disciplinary actions & penalties"
          addButtonLabel="Add Entry"
        />
      )}

      {/* 7. CONFIGURATION (Horilla Employee Settings: Defaults | Shifts | Work Types | Tags) */}
      {activeTab === "configuration" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200/80 w-fit">
            {(
              [
                { id: "DEFAULTS", label: "Onboarding & Quota Defaults" },
                { id: "SHIFTS", label: "Shift Master" },
                { id: "WORK_TYPES", label: "Work Types & Employee Types" },
                { id: "TAGS", label: "Employee Tags & Action Types" },
                {
                  id: "ACCESS_ORG",
                  label: "Organization, Login Invites & Role Access",
                },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setEmpConfigTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  empConfigTab === t.id
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {empConfigTab === "DEFAULTS" && (
            <form
              onSubmit={handleSaveEmployeeConfig}
              className="bg-white rounded-2xl border border-slate-200/80 p-6 max-w-2xl space-y-5"
            >
              <div>
                <h2 className="font-bold text-slate-900 text-base">
                  Employee Onboarding & Quota Defaults
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Default values applied when creating new employee profiles
                </p>
              </div>

              {configMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{configMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Default Yearly Free Leave (Days)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    disabled={isReadOnly}
                    value={defaultFreeLeave}
                    onChange={(e) => setDefaultFreeLeave(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-bold disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 mb-1">
                    Standard Probation Period (Days)
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={isReadOnly}
                    value={probationDays}
                    onChange={(e) => setProbationDays(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-bold disabled:opacity-60"
                  />
                </div>
              </div>

              {!isReadOnly && (
                <>
                  <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyToAll}
                      onChange={(e) => setApplyToAll(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>
                      Also apply this Yearly Free Leave quota ({defaultFreeLeave}{" "}
                      days) to all existing employees now
                    </span>
                  </label>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={savingConfig}
                      className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <Save className="w-4 h-4" />
                      <span>
                        {savingConfig ? "Saving..." : "Save Configuration"}
                      </span>
                    </button>
                  </div>
                </>
              )}
            </form>
          )}

          {empConfigTab === "SHIFTS" && (
            <HrRecordsManager
              moduleName="EMPLOYEE"
              category="WORK_SCHEDULE"
              heading="Employee Shift Master"
              description="Manage shifts selectable in Employee Profiles and Shift Requests"
              addButtonLabel="Add Shift"
              titleLabel="Shift Name & Hours"
              subtitleLabel="Grace Time & Weekly Schedule"
              showEmployee={false}
              showDate={false}
              statusOptions={["ACTIVE", "CLOSED"]}
              defaultStatus="ACTIVE"
              onChanged={loadEmployees}
            />
          )}

          {empConfigTab === "WORK_TYPES" && (
            <HrRecordsManager
              moduleName="EMPLOYEE"
              category="CONFIG_WORK_TYPE"
              heading="Work Types & Employee Types Master"
              description="Define custom Work Types (On-Site, Hybrid, Remote, Field) & Employment Types"
              addButtonLabel="Add Work / Employee Type"
              titleLabel="Type Name"
              subtitleLabel="Category (Work Type / Employee Type) & Policy"
              showEmployee={false}
              showDate={false}
              statusOptions={["ACTIVE", "CLOSED"]}
              defaultStatus="ACTIVE"
            />
          )}

          {empConfigTab === "TAGS" && (
            <HrRecordsManager
              moduleName="EMPLOYEE"
              category="CONFIG_TAG"
              heading="Employee Tags & Disciplinary Action Types"
              description="Create skill/team tags and standardized disciplinary action types"
              addButtonLabel="Add Tag / Action Type"
              titleLabel="Tag or Action Type Name"
              subtitleLabel="Usage & Color / Severity"
              showEmployee={false}
              showDate={false}
              statusOptions={["ACTIVE", "CLOSED"]}
              defaultStatus="ACTIVE"
            />
          )}

          {empConfigTab === "ACCESS_ORG" && (
            <WorkspaceSettingsCenter initialTab="profile-access" embedded />
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* HORILLA 360° EMPLOYEE PROFILE DRAWER / MODAL                          */}
      {/* ===================================================================== */}
      {profileEmp && (
        <Employee360ProfileModal
          emp={profileEmp}
          allEmployees={employees}
          organizations={effectiveOrganizations}
          sessionOrg={sessionOrg}
          viewerRole={user?.role}
          viewerProfileAccess={
            viewerProfileAccess ||
            getDefaultRolePermissions(user?.role || "EMPLOYEE").profileAccess
          }
          viewerEmployeeId={user?.employeeId}
          roleDefs={roleDefs}
          isReadOnly={isReadOnly}
          onClose={() => setProfileEmp(null)}
          onEdit={() => {
            const target = profileEmp;
            setProfileEmp(null);
            openEdit(target);
          }}
        />
      )}

      {/* ===================================================================== */}
      {/* ADD / EDIT EMPLOYEE COMPREHENSIVE 14-SECTION MODAL                    */}
      {/* ===================================================================== */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden flex flex-col max-h-[92vh]">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
              <div>
                <h3 className="font-bold text-slate-900 text-lg">
                  {editing
                    ? `Edit Employee — ${editing.name} (${editing.empCode})`
                    : "Add New Employee"}
                </h3>
                <p className="text-xs text-slate-500">
                  Complete 14-section employee profile, compensation, tax
                  deductions, leave policy, bank details, and role/portal access
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Section Group Quick Filter Strip */}
            <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200/80 flex flex-wrap gap-1.5 shrink-0">
              {(
                [
                  { id: "ALL", label: "All Sections" },
                  {
                    id: "IDENTITY_PERSONAL",
                    label: "Identity, Address & Personal",
                  },
                  {
                    id: "POSITION_WORK",
                    label: "Position, Employment & Reporting",
                  },
                  {
                    id: "SALARY_LEAVE",
                    label: "Contract Salary, Tax & Leave",
                  },
                  { id: "BANK_ACCOUNT", label: "Account & Bank Address" },
                  { id: "ROLE_ACCESS", label: "Role & Portal Access" },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setModalGroup(g.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    modalGroup === g.id
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            {/* Scrollable Form Body */}
            <form
              onSubmit={handleSave}
              className="flex-1 overflow-y-auto p-6 space-y-6"
            >
              {error && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {error}
                </div>
              )}

              {/* =========================================================== */}
              {/* GROUP A: BASIC IDENTITY, CONTACT & ADDRESS, PERSONAL, EMERG */}
              {/* =========================================================== */}
              {showIdentityPersonal && (
                <div className="space-y-6">
                  {/* BASIC IDENTITY */}
                  <section className="p-5 rounded-2xl border border-slate-200/90 bg-slate-50/40 space-y-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200/80 pb-2">
                      Basic Identity
                    </div>

                    {/* Upload Photo Row */}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                      <div className="flex items-center gap-4">
                        {form.photoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={form.photoUrl}
                            alt="Employee preview"
                            className="w-16 h-16 rounded-2xl object-cover border border-indigo-200 shadow-2xs"
                          />
                        ) : (
                          <div className="w-16 h-16 rounded-2xl bg-indigo-50 border border-dashed border-indigo-300 flex items-center justify-center text-indigo-500">
                            <Camera className="w-6 h-6" />
                          </div>
                        )}
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-slate-700">
                            Upload Photo
                          </div>
                          <div className="flex items-center gap-2">
                            <label className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-indigo-700 cursor-pointer shadow-2xs">
                              <span>Choose Image</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handlePhotoUpload}
                                className="hidden"
                              />
                            </label>
                            {form.photoUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setForm({ ...form, photoUrl: "" })
                                }
                                className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Emp Code
                        </label>
                        <input
                          type="text"
                          placeholder="Auto EMP-XXX if blank"
                          value={form.empCode}
                          onChange={(e) =>
                            setForm({ ...form, empCode: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          First Name *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g., Aarav"
                          value={form.firstName}
                          onChange={(e) =>
                            setForm({ ...form, firstName: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Last Name
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., Mehta"
                          value={form.lastName}
                          onChange={(e) =>
                            setForm({ ...form, lastName: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Email
                        </label>
                        <input
                          type="email"
                          placeholder="personal@email.com"
                          value={form.email}
                          onChange={(e) =>
                            setForm({ ...form, email: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Phone
                        </label>
                        <input
                          type="text"
                          placeholder="+91 98765 43210"
                          value={form.phone}
                          onChange={(e) =>
                            setForm({ ...form, phone: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Gender
                        </label>
                        <select
                          value={form.gender}
                          onChange={(e) =>
                            setForm({ ...form, gender: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        >
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Non-Binary">Non-Binary</option>
                          <option value="Prefer not to say">
                            Prefer not to say
                          </option>
                        </select>
                      </div>
                    </div>
                  </section>

                  {/* CONTACT & ADDRESS */}
                  <section className="p-5 rounded-2xl border border-slate-200/90 bg-slate-50/40 space-y-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200/80 pb-2">
                      Contact & Address
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                      <div className="sm:col-span-4">
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Address
                        </label>
                        <input
                          type="text"
                          placeholder="Flat / Street / Locality"
                          value={form.address}
                          onChange={(e) =>
                            setForm({ ...form, address: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Country
                        </label>
                        <input
                          type="text"
                          value={form.country}
                          onChange={(e) =>
                            setForm({ ...form, country: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          State
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., Maharashtra"
                          value={form.state}
                          onChange={(e) =>
                            setForm({ ...form, state: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          City
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., Mumbai"
                          value={form.city}
                          onChange={(e) =>
                            setForm({ ...form, city: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Zip
                        </label>
                        <input
                          type="text"
                          placeholder="400001"
                          value={form.zip}
                          onChange={(e) =>
                            setForm({ ...form, zip: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                    </div>
                  </section>

                  {/* PERSONAL DETAILS */}
                  <section className="p-5 rounded-2xl border border-slate-200/90 bg-slate-50/40 space-y-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200/80 pb-2">
                      Personal Details
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Date of Birth
                        </label>
                        <input
                          type="date"
                          value={form.dob}
                          onChange={(e) =>
                            setForm({ ...form, dob: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Qualification
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., B.Com / MBA / B.Tech"
                          value={form.qualification}
                          onChange={(e) =>
                            setForm({ ...form, qualification: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Experience
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., 4 Years"
                          value={form.experience}
                          onChange={(e) =>
                            setForm({ ...form, experience: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Marital Status
                        </label>
                        <select
                          value={form.maritalStatus}
                          onChange={(e) =>
                            setForm({ ...form, maritalStatus: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        >
                          <option value="Single">Single</option>
                          <option value="Married">Married</option>
                          <option value="Divorced">Divorced</option>
                          <option value="Widowed">Widowed</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Children
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={form.children}
                          onChange={(e) =>
                            setForm({ ...form, children: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                    </div>
                  </section>

                  {/* EMERGENCY CONTACT */}
                  <section className="p-5 rounded-2xl border border-slate-200/90 bg-slate-50/40 space-y-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200/80 pb-2">
                      Emergency Contact
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Emergency Contact Name
                        </label>
                        <input
                          type="text"
                          placeholder="Contact full name"
                          value={form.emergencyContactName}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              emergencyContactName: e.target.value,
                            })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Emergency Contact
                        </label>
                        <input
                          type="text"
                          placeholder="+91 98765 00000"
                          value={form.emergencyContactPhone}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              emergencyContactPhone: e.target.value,
                            })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Emergency Contact Relation
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., Spouse / Parent / Sibling"
                          value={form.emergencyContactRelation}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              emergencyContactRelation: e.target.value,
                            })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {/* =========================================================== */}
              {/* GROUP B: POSITION, EMPLOYMENT, REPORTING, WORK CONTACT/DATES */}
              {/* =========================================================== */}
              {showPositionWork && (
                <div className="space-y-6">
                  {/* POSITION */}
                  <section className="p-5 rounded-2xl border border-slate-200/90 bg-slate-50/40 space-y-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200/80 pb-2">
                      Position
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Department
                        </label>
                        <input
                          type="text"
                          value={form.department}
                          onChange={(e) =>
                            setForm({ ...form, department: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Job Position
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., Senior Executive"
                          value={form.designation}
                          onChange={(e) =>
                            setForm({ ...form, designation: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Job Role
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., Inventory Lead / Payroll Specialist"
                          value={form.jobRole}
                          onChange={(e) =>
                            setForm({ ...form, jobRole: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                    </div>
                  </section>

                  {/* EMPLOYMENT DETAILS */}
                  <section className="p-5 rounded-2xl border border-slate-200/90 bg-slate-50/40 space-y-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200/80 pb-2">
                      Employment Details
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Work Type
                        </label>
                        <select
                          value={form.workType}
                          onChange={(e) =>
                            setForm({ ...form, workType: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        >
                          <option value="On-Site">On-Site</option>
                          <option value="Hybrid">Hybrid</option>
                          <option value="Remote">Remote</option>
                          <option value="Field">Field</option>
                        </select>
                      </div>
                      <div>
                        <label className="flex items-center gap-1 text-xs font-semibold text-slate-600 mb-1">
                          <span>Employee Type</span>
                          <InfoTooltip content="Select Contract/Consultant to enable Contract Salary & Tax Rules. Permanent, Probation, Intern, and Part-Time use Monthly Salary Breakdown." />
                        </label>
                        <select
                          value={form.employeeType}
                          onChange={(e) => {
                            const nextType = e.target.value;
                            const nextIsContract = isContractBasedEmployment({
                              employeeType: nextType,
                              roleName: editing?.linkedRole,
                              jobRole: form.jobRole,
                              isContractRole: editing?.isContractBased,
                            });
                            setForm((prev) => {
                              if (nextIsContract) {
                                return { ...prev, employeeType: nextType };
                              }
                              const gross =
                                Math.max(0, Number(prev.basicSalary || 0)) +
                                Math.max(0, Number(prev.hraSalary || 0)) +
                                Math.max(
                                  0,
                                  Number(prev.specialAllowance || 0)
                                );
                              const hrs = Number(prev.standardHours || 8.5);
                              const nextTdsAmt =
                                prev.tdsMode === "PERCENT"
                                  ? Math.round(
                                      ((gross *
                                        Math.max(
                                          0,
                                          Number(prev.tdsPercent || 0)
                                        )) /
                                        100) *
                                        100
                                    ) / 100
                                  : Math.max(0, Number(prev.tdsDeduction || 0));
                              const nextTdsPct =
                                prev.tdsMode === "PERCENT"
                                  ? Math.max(0, Number(prev.tdsPercent || 0))
                                  : gross > 0
                                  ? Math.round(
                                      ((nextTdsAmt / gross) * 100) * 100
                                    ) / 100
                                  : 0;
                              return {
                                ...prev,
                                employeeType: nextType,
                                monthlySalary: String(gross),
                                salaryPerHour: calcHourlyRate(
                                  gross,
                                  hrs,
                                  policyMonthWorkDays
                                ),
                                tdsDeduction:
                                  prev.tdsMode === "PERCENT"
                                    ? String(nextTdsAmt)
                                    : prev.tdsDeduction,
                                tdsPercent:
                                  prev.tdsMode === "PERCENT"
                                    ? prev.tdsPercent
                                    : String(nextTdsPct),
                              };
                            });
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        >
                          <option value="Permanent">Permanent</option>
                          <option value="Probation">Probation</option>
                          <option value="Contract">Contract</option>
                          <option value="Consultant">Consultant</option>
                          <option value="Intern">Intern</option>
                          <option value="Part-Time">Part-Time</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Shift
                        </label>
                        <select
                          value={form.shiftName}
                          onChange={(e) =>
                            setForm({ ...form, shiftName: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        >
                          {shiftOptions.map((sh) => (
                            <option key={sh} value={sh}>
                              {sh}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Working Organization / Company
                        </label>
                        {effectiveOrganizations.length > 0 ? (
                          <select
                            value={
                              form.organizationId ||
                              effectiveOrganizations.find(
                                (o) =>
                                  o.companyName.trim().toLowerCase() ===
                                  form.company.trim().toLowerCase()
                              )?.id ||
                              ""
                            }
                            onChange={(e) => {
                              const nextOrgId = e.target.value;
                              const picked = effectiveOrganizations.find(
                                (o) => o.id === nextOrgId
                              );
                              if (picked) {
                                setForm({
                                  ...form,
                                  organizationId: picked.id || nextOrgId,
                                  company: picked.companyName,
                                });
                              } else {
                                setForm({ ...form, organizationId: "" });
                              }
                            }}
                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium"
                          >
                            {form.company &&
                              !effectiveOrganizations.some(
                                (o) =>
                                  o.id === form.organizationId ||
                                  o.companyName.trim().toLowerCase() ===
                                    form.company.trim().toLowerCase()
                              ) && (
                                <option value="">
                                  {form.company} (Custom)
                                </option>
                              )}
                            {effectiveOrganizations.map((org) => {
                              const orgId = org.id || "default";
                              return (
                                <option key={orgId} value={orgId}>
                                  {org.brandName} — {org.companyName}
                                  {org.isDefault ? " (Default)" : ""}
                                </option>
                              );
                            })}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={form.company}
                            onChange={(e) =>
                              setForm({ ...form, company: e.target.value })
                            }
                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                          />
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Shift Hours / Day
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min="1"
                          value={form.standardHours}
                          onChange={(e) =>
                            setForm({ ...form, standardHours: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                    </div>
                  </section>

                  {/* REPORTING & LOCATION */}
                  <section className="p-5 rounded-2xl border border-slate-200/90 bg-slate-50/40 space-y-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200/80 pb-2">
                      Reporting & Location
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Reporting Manager
                        </label>
                        <select
                          value={form.managerId}
                          onChange={(e) =>
                            setForm({ ...form, managerId: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        >
                          <option value="">Top-Level / No Manager</option>
                          {employees
                            .filter((x) => !editing || x.id !== editing.id)
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name} ({m.empCode})
                              </option>
                            ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Work Location
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., Mumbai HQ / Warehouse 2"
                          value={form.workLocation}
                          onChange={(e) =>
                            setForm({ ...form, workLocation: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Tags
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., Core Team, Key Holder, First Aid"
                          value={form.tags}
                          onChange={(e) =>
                            setForm({ ...form, tags: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                    </div>
                  </section>

                  {/* CONTACT & COMPENSATION */}
                  <section className="p-5 rounded-2xl border border-slate-200/90 bg-slate-50/40 space-y-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200/80 pb-2">
                      Contact & Compensation
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Work Email
                        </label>
                        <input
                          type="email"
                          placeholder="name@company.com"
                          value={form.workEmail}
                          onChange={(e) =>
                            setForm({ ...form, workEmail: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Work Phone
                        </label>
                        <input
                          type="text"
                          placeholder="Office ext / work mobile"
                          value={form.workPhone}
                          onChange={(e) =>
                            setForm({ ...form, workPhone: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Joining Date
                        </label>
                        <input
                          type="date"
                          value={form.joinDate}
                          onChange={(e) =>
                            setForm({ ...form, joinDate: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Contract End Date
                        </label>
                        <input
                          type="date"
                          value={form.contractEndDate}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              contractEndDate: e.target.value,
                            })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {/* =========================================================== */}
              {/* GROUP C: CONTRACT SALARY, TAX DEDUCTIONS & LEAVE POLICY      */}
              {/* =========================================================== */}
              {showSalaryLeave && (
                <div className="space-y-6">
                  {/* 9. SALARY (FROM THE CONTRACT) — Visible ONLY for Contract-Based Employees/Roles */}
                  {formIsContract && (
                  <section className="p-5 rounded-2xl border border-indigo-200 bg-indigo-50/40 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-indigo-200/70 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-indigo-950">
                          Salary (from the contract)
                        </span>
                        <InfoTooltip content="Shown only when the employee or linked role is Contract-Based. Contract monthly CTC, hourly fee, and TDS follow the active contract agreement." />
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
                          <RefreshCw className="w-3 h-3" />
                          2-Way Synced
                        </span>
                      </div>
                      <Link
                        href="/payroll?tab=contracts"
                        onClick={() => setShowModal(false)}
                        className="text-xs font-semibold text-indigo-700 hover:underline inline-flex items-center gap-1"
                      >
                        <span>Can also edit from Payroll → Contracts</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Link>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Basic Salary (₹)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={form.basicSalary}
                          onChange={(e) =>
                            handleBasicSalaryChange(e.target.value)
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-indigo-200 bg-white text-sm font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-indigo-900 mb-1">
                          Monthly CTC (₹) *
                        </label>
                        <input
                          type="number"
                          min="0"
                          required
                          value={form.monthlySalary}
                          onChange={(e) =>
                            handleMonthlyCtcChange(e.target.value)
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-indigo-300 bg-white text-sm font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-teal-800 mb-1">
                          Salary Per Hour (₹)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={form.salaryPerHour}
                          onChange={(e) =>
                            setForm({ ...form, salaryPerHour: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-indigo-200 bg-white text-sm font-bold"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <label className="block text-xs font-semibold text-rose-700">
                            TDS Deduction
                          </label>
                          {isAdminOrManager && (
                            <div className="inline-flex rounded-lg border border-rose-200 bg-white p-0.5 text-[10px] font-bold">
                              <button
                                type="button"
                                onClick={() => handleTdsModeChange("AMOUNT")}
                                className={`px-1.5 py-0.5 rounded-md transition cursor-pointer ${
                                  form.tdsMode === "AMOUNT"
                                    ? "bg-rose-600 text-white"
                                    : "text-slate-600 hover:bg-rose-50"
                                }`}
                              >
                                ₹ Amt
                              </button>
                              <button
                                type="button"
                                onClick={() => handleTdsModeChange("PERCENT")}
                                className={`px-1.5 py-0.5 rounded-md transition cursor-pointer ${
                                  form.tdsMode === "PERCENT"
                                    ? "bg-rose-600 text-white"
                                    : "text-slate-600 hover:bg-rose-50"
                                }`}
                              >
                                %
                              </button>
                            </div>
                          )}
                        </div>
                        {form.tdsMode === "PERCENT" ? (
                          <div className="relative">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              disabled={!isAdminOrManager}
                              value={form.tdsPercent}
                              onChange={(e) =>
                                handleTdsPercentChange(e.target.value)
                              }
                              className="w-full pl-3.5 pr-8 py-2 rounded-xl border border-rose-200 bg-white text-sm font-bold disabled:opacity-60"
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-rose-600">
                              %
                            </span>
                          </div>
                        ) : (
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-rose-600">
                              ₹
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              disabled={!isAdminOrManager}
                              value={form.tdsDeduction}
                              onChange={(e) =>
                                handleTdsAmountChange(e.target.value)
                              }
                              className="w-full pl-7 pr-3 py-2 rounded-xl border border-rose-200 bg-white text-sm font-bold disabled:opacity-60"
                            />
                          </div>
                        )}
                        <div className="text-[10px] font-medium text-rose-700/90 mt-1">
                          {form.tdsMode === "PERCENT"
                            ? `= ₹${Number(
                                form.tdsDeduction || 0
                              ).toLocaleString("en-IN")} / mo`
                            : `≈ ${Number(form.tdsPercent || 0)}% of Contract Monthly CTC`}
                        </div>
                      </div>
                    </div>
                  </section>
                  )}

                  {/* SALARY & TAX DEDUCTION — Non-Contract Monthly Breakdown */}
                  {!formIsContract && (
                  <section className="p-5 rounded-2xl border border-slate-200/90 bg-slate-50/40 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-800">
                        <span>
                          Salary &amp; Tax Deduction — Monthly Salary Breakdown &amp;
                          Statutory Deductions
                        </span>
                        <InfoTooltip content="For non-contract employees, Monthly Gross Salary (Basic + HRA + Special Allowance) and TDS are calculated strictly from this breakdown block." />
                      </div>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                        Monthly Gross: ₹
                        {(
                          Math.max(0, Number(form.basicSalary || 0)) +
                          Math.max(0, Number(form.hraSalary || 0)) +
                          Math.max(0, Number(form.specialAllowance || 0))
                        ).toLocaleString("en-IN")}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Basic Salary (₹)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={form.basicSalary}
                          onChange={(e) =>
                            handleBreakdownComponentChange(
                              "basicSalary",
                              e.target.value
                            )
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          HRA (₹)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={form.hraSalary}
                          onChange={(e) =>
                            handleBreakdownComponentChange(
                              "hraSalary",
                              e.target.value
                            )
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Special Allowance (₹)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={form.specialAllowance}
                          onChange={(e) =>
                            handleBreakdownComponentChange(
                              "specialAllowance",
                              e.target.value
                            )
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Monthly PF Deduction (₹)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={form.pfDeduction}
                          onChange={(e) =>
                            setForm({ ...form, pfDeduction: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Professional Tax PT (₹)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={form.ptDeduction}
                          onChange={(e) =>
                            setForm({ ...form, ptDeduction: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <label className="block text-xs font-semibold text-rose-700">
                            TDS Deduction ({form.tdsMode === "PERCENT" ? "% / mo" : "₹ / mo"})
                          </label>
                          {isAdminOrManager && (
                            <div className="inline-flex rounded-lg border border-rose-200 bg-white p-0.5 text-[10px] font-bold">
                              <button
                                type="button"
                                onClick={() => handleTdsModeChange("AMOUNT")}
                                className={`px-1.5 py-0.5 rounded-md transition cursor-pointer ${
                                  form.tdsMode === "AMOUNT"
                                    ? "bg-rose-600 text-white"
                                    : "text-slate-600 hover:bg-rose-50"
                                }`}
                              >
                                ₹ Amt
                              </button>
                              <button
                                type="button"
                                onClick={() => handleTdsModeChange("PERCENT")}
                                className={`px-1.5 py-0.5 rounded-md transition cursor-pointer ${
                                  form.tdsMode === "PERCENT"
                                    ? "bg-rose-600 text-white"
                                    : "text-slate-600 hover:bg-rose-50"
                                }`}
                              >
                                %
                              </button>
                            </div>
                          )}
                        </div>
                        {form.tdsMode === "PERCENT" ? (
                          <div className="relative">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              disabled={!isAdminOrManager}
                              value={form.tdsPercent}
                              onChange={(e) =>
                                handleTdsPercentChange(e.target.value)
                              }
                              className="w-full pl-3 pr-8 py-2 rounded-xl border border-rose-200 bg-white text-sm font-bold disabled:opacity-60"
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-rose-600">
                              %
                            </span>
                          </div>
                        ) : (
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-rose-600">
                              ₹
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              disabled={!isAdminOrManager}
                              value={form.tdsDeduction}
                              onChange={(e) =>
                                handleTdsAmountChange(e.target.value)
                              }
                              className="w-full pl-7 pr-3 py-2 rounded-xl border border-rose-200 bg-white text-sm font-bold disabled:opacity-60"
                            />
                          </div>
                        )}
                        <div className="text-[10px] font-medium text-rose-700/90 mt-1">
                          {form.tdsMode === "PERCENT"
                            ? `Deducts ₹${Number(
                                form.tdsDeduction || 0
                              ).toLocaleString("en-IN")} / month`
                            : `≈ ${Number(form.tdsPercent || 0)}% of Monthly Breakdown`}
                        </div>
                      </div>
                    </div>
                  </section>
                  )}

                  {/* LEAVE POLICY */}
                  <section className="p-5 rounded-2xl border border-teal-200/90 bg-teal-50/40 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teal-200/70 pb-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-teal-950">
                        Leave Policy — Per-Employee Yearly Total Free Leave &
                        Custom Conditions
                      </div>
                      <label className="flex items-center gap-2 text-xs font-semibold text-teal-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.useCustomFreeRule}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              useCustomFreeRule: e.target.checked,
                            })
                          }
                          className="rounded border-teal-300"
                        />
                        <span>Custom Free Leave Condition for This Employee</span>
                      </label>
                    </div>

                    {form.useCustomFreeRule && (
                      <div className="p-3.5 rounded-xl bg-white border border-teal-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-teal-900 mb-1">
                            Custom Earning & Carry-Forward Mode
                          </label>
                          <select
                            value={form.customFreeAccrualMode}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                customFreeAccrualMode:
                                  e.target.value as FreeLeaveAccrualMode,
                              })
                            }
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                          >
                            <option value="EARNED_MONTHLY_CARRY">
                              Earned Monthly + Carry Forward (1 → 2 → 3...)
                            </option>
                            <option value="EARNED_MONTHLY_LAPSE">
                              Earned Monthly — Monthly Reset (No Carry)
                            </option>
                            <option value="ANYTIME">
                              Upfront Full Yearly Total Anytime
                            </option>
                          </select>
                        </div>

                        {form.customFreeAccrualMode !== "ANYTIME" && (
                          <div>
                            <label className="block text-[11px] font-bold uppercase tracking-wider text-teal-900 mb-1">
                              Earned Per Month (Days)
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min="0"
                                step="0.25"
                                value={form.customEarnedPerMonth}
                                onChange={(e) =>
                                  setForm({
                                    ...form,
                                    customEarnedPerMonth: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-teal-800"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setForm({
                                    ...form,
                                    freeLeaveQuota: String(
                                      Math.round(
                                        Number(form.customEarnedPerMonth || 0) *
                                          12 *
                                          100
                                      ) / 100
                                    ),
                                  })
                                }
                                className="px-2 py-1.5 rounded-lg border border-teal-200 bg-teal-50 text-[10px] font-semibold text-teal-800 shrink-0 cursor-pointer"
                              >
                                ×12
                              </button>
                            </div>
                          </div>
                        )}

                        {form.customFreeAccrualMode ===
                          "EARNED_MONTHLY_CARRY" && (
                          <div>
                            <label className="block text-[11px] font-bold uppercase tracking-wider text-teal-900 mb-1">
                              Max Accumulated Cap (0=Unlimited)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="0.5"
                              value={form.customMaxAccumulated}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  customMaxAccumulated: e.target.value,
                                })
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                            />
                          </div>
                        )}
                      </div>
                    )}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3.5">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-teal-900 mb-1">
                          Yearly Total Free Leave (Days)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={form.freeLeaveQuota}
                          onChange={(e) =>
                            setForm({ ...form, freeLeaveQuota: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-teal-300 bg-white text-sm font-bold"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-semibold text-teal-900 mb-1">
                          Custom Monthly Free Leave Cap (Blank = Company Default)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          placeholder="Use company policy monthly cap"
                          value={form.freeLeavePerMonthCap}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              freeLeavePerMonthCap: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Casual (CL)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={form.casualLeaveQuota}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              casualLeaveQuota: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Sick (SL)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={form.sickLeaveQuota}
                          onChange={(e) =>
                            setForm({ ...form, sickLeaveQuota: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Paid (PL)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={form.paidLeaveQuota}
                          onChange={(e) =>
                            setForm({ ...form, paidLeaveQuota: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {/* =========================================================== */}
              {/* GROUP D: ACCOUNT INFORMATION & BANK ADDRESS                  */}
              {/* =========================================================== */}
              {showBankAccount && (
                <div className="space-y-6">
                  {/* ACCOUNT INFORMATION */}
                  <section className="p-5 rounded-2xl border border-slate-200/90 bg-slate-50/40 space-y-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200/80 pb-2">
                      Account Information
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Bank Name
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., HDFC Bank"
                          value={form.bankName}
                          onChange={(e) =>
                            setForm({ ...form, bankName: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Account Number
                        </label>
                        <input
                          type="text"
                          placeholder="00112233445566"
                          value={form.bankAccountNo}
                          onChange={(e) =>
                            setForm({ ...form, bankAccountNo: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          IFSC Code
                        </label>
                        <input
                          type="text"
                          placeholder="HDFC0000123"
                          value={form.ifscCode}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              ifscCode: e.target.value.toUpperCase(),
                            })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-mono uppercase"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Branch
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., Nariman Point Branch"
                          value={form.bankBranch}
                          onChange={(e) =>
                            setForm({ ...form, bankBranch: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          PAN Number
                        </label>
                        <input
                          type="text"
                          placeholder="ABCDE1234F"
                          value={form.panNumber}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              panNumber: e.target.value.toUpperCase(),
                            })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-mono uppercase"
                        />
                      </div>
                    </div>
                  </section>

                  {/* BANK ADDRESS */}
                  <section className="p-5 rounded-2xl border border-slate-200/90 bg-slate-50/40 space-y-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-800 border-b border-slate-200/80 pb-2">
                      Bank Address
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Address
                        </label>
                        <input
                          type="text"
                          placeholder="Bank branch street address"
                          value={form.bankAddress}
                          onChange={(e) =>
                            setForm({ ...form, bankAddress: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Country
                        </label>
                        <input
                          type="text"
                          value={form.bankCountry}
                          onChange={(e) =>
                            setForm({ ...form, bankCountry: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          State
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., Maharashtra"
                          value={form.bankState}
                          onChange={(e) =>
                            setForm({ ...form, bankState: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          City
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., Mumbai"
                          value={form.bankCity}
                          onChange={(e) =>
                            setForm({ ...form, bankCity: e.target.value })
                          }
                          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {/* ============================================================= */}
              {/* GROUP 5: SECTION 14 — ROLE & PORTAL ACCESS                    */}
              {/* ============================================================= */}
              {showRoleAccess && (() => {
                const selectedRoleCode = (
                  portalForm.linkedRole ||
                  editing?.linkedRole ||
                  "EMPLOYEE"
                ).toUpperCase();
                const matchedRoleDef = roleDefs.find(
                  (r) => r.roleName.toUpperCase() === selectedRoleCode
                );
                const fallbackRolePerms =
                  getDefaultRolePermissions(selectedRoleCode);
                const resolvedRoleDef = matchedRoleDef || {
                  roleName: selectedRoleCode,
                  label: selectedRoleCode.replace(/_/g, " "),
                  isContractBased:
                    selectedRoleCode === "CONTRACT" ||
                    selectedRoleCode === "CONTRACTOR",
                  moduleAccess: fallbackRolePerms.moduleAccess,
                  profileAccess: fallbackRolePerms.profileAccess,
                  documentAccess: fallbackRolePerms.documentAccess,
                  policyAccess: fallbackRolePerms.policyAccess,
                };
                const roleOptions: Array<{
                  roleName: string;
                  label: string;
                  isContractBased?: boolean;
                }> =
                  roleDefs.length > 0
                    ? roleDefs
                    : [
                        { roleName: "ADMIN", label: "Administrator" },
                        { roleName: "MANAGER", label: "Manager" },
                        { roleName: "HR_MANAGER", label: "HR Manager" },
                        { roleName: "ACCOUNTANT", label: "Accountant" },
                        { roleName: "EMPLOYEE", label: "Employee" },
                        {
                          roleName: "CONTRACTOR",
                          label: "Contractor",
                          isContractBased: true,
                        },
                      ];

                return (
                  <div className="space-y-6">
                    <section className="p-4 rounded-2xl bg-indigo-50/40 border border-indigo-200/80 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-indigo-600" />
                            <span>
                              14. Role &amp; Portal Access (Who Can See What &amp; Login)
                            </span>
                          </h4>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            Assign workspace role permissions, optionally enable portal login, restrict allowed organizations, and preview exact module/profile visibility.
                          </p>
                        </div>
                        {resolvedRoleDef.isContractBased && (
                          <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[11px] font-bold">
                            Contract Role
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Workspace Role Selector */}
                        <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2">
                          <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                            <span>Assigned Workspace Role</span>
                            <InfoTooltip content="Controls which portal modules, profile sections/fields, documents, and organization policies this person can view or edit." />
                          </label>
                          {canAssignPortalAccess ? (
                            <select
                              value={portalForm.linkedRole}
                              onChange={(e) =>
                                setPortalForm((prev) => ({
                                  ...prev,
                                  linkedRole: e.target.value,
                                }))
                              }
                              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900"
                            >
                              {roleOptions
                                .filter(
                                  (r) =>
                                    user?.role === "ADMIN" ||
                                    r.roleName !== "ADMIN"
                                )
                                .map((r) => (
                                  <option key={r.roleName} value={r.roleName}>
                                    {r.label} ({r.roleName})
                                    {r.isContractBased ? " — Contract" : ""}
                                  </option>
                                ))}
                            </select>
                          ) : (
                            <div className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-800">
                              {resolvedRoleDef.label} ({resolvedRoleDef.roleName})
                            </div>
                          )}
                          <p className="text-[11px] text-slate-500">
                            {canAssignPortalAccess
                              ? "Changing role immediately updates Contract mode and Role Access permissions below."
                              : "Only Admin/Manager can change assigned workspace role."}
                          </p>
                        </div>

                        {/* Portal Login Account */}
                        <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                              <Mail className="w-3.5 h-3.5 text-indigo-600" />
                              <span>Portal Login Account</span>
                            </span>
                            {editing?.linkedUserEmail && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                {editing.linkedUserStatus || "ACTIVE"}
                              </span>
                            )}
                          </div>

                          {editing?.linkedUserEmail ? (
                            <div className="space-y-1">
                              <div className="px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs font-semibold text-emerald-900 break-all">
                                Linked Email: {editing.linkedUserEmail}
                              </div>
                              <p className="text-[11px] text-slate-500">
                                Saving this form syncs role and organization access to this linked login account.
                              </p>
                            </div>
                          ) : canAssignPortalAccess ? (
                            <div className="space-y-2.5">
                              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={portalForm.enablePortalLogin}
                                  onChange={(e) =>
                                    setPortalForm((prev) => ({
                                      ...prev,
                                      enablePortalLogin: e.target.checked,
                                      loginEmail:
                                        prev.loginEmail ||
                                        form.workEmail ||
                                        form.email,
                                    }))
                                  }
                                  className="rounded border-slate-300"
                                />
                                <span>Enable Portal Login for this Employee</span>
                              </label>

                              {portalForm.enablePortalLogin && (
                                <div className="space-y-2 pt-1 border-t border-slate-100">
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                      Login Email *
                                    </label>
                                    <input
                                      type="email"
                                      placeholder="employee@company.com"
                                      value={portalForm.loginEmail}
                                      onChange={(e) =>
                                        setPortalForm((prev) => ({
                                          ...prev,
                                          loginEmail: e.target.value,
                                        }))
                                      }
                                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                                    />
                                  </div>
                                  <div className="grid grid-cols-2 gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPortalForm((prev) => ({
                                          ...prev,
                                          loginMode: "INVITE",
                                        }))
                                      }
                                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                        portalForm.loginMode === "INVITE"
                                          ? "bg-indigo-600 text-white border-indigo-600"
                                          : "bg-slate-50 text-slate-600 border-slate-200"
                                      }`}
                                    >
                                      Send Invite Link
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPortalForm((prev) => ({
                                          ...prev,
                                          loginMode: "PASSWORD",
                                        }))
                                      }
                                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                        portalForm.loginMode === "PASSWORD"
                                          ? "bg-indigo-600 text-white border-indigo-600"
                                          : "bg-slate-50 text-slate-600 border-slate-200"
                                      }`}
                                    >
                                      Set Password
                                    </button>
                                  </div>
                                  {portalForm.loginMode === "PASSWORD" && (
                                    <div>
                                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                        Initial Password (min 6 chars) *
                                      </label>
                                      <input
                                        type="password"
                                        minLength={6}
                                        placeholder="Enter temporary password"
                                        value={portalForm.password}
                                        onChange={(e) =>
                                          setPortalForm((prev) => ({
                                            ...prev,
                                            password: e.target.value,
                                          }))
                                        }
                                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                                      />
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="text-xs text-slate-500">
                              No portal login account linked yet. Ask Admin or Manager to enable portal login.
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Allowed Organizations Access Scope */}
                      <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Allowed Workspace Organizations</span>
                          </span>
                          {canAssignPortalAccess && (
                            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 gap-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setPortalForm((prev) => ({
                                    ...prev,
                                    restrictOrgs: false,
                                    allowedOrgIds: [],
                                  }))
                                }
                                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                                  !portalForm.restrictOrgs
                                    ? "bg-white text-indigo-700 shadow-2xs"
                                    : "text-slate-600"
                                }`}
                              >
                                {portalForm.linkedRole === "ADMIN"
                                  ? "All Organizations"
                                  : "Single Assigned Org"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPortalForm((prev) => ({
                                    ...prev,
                                    restrictOrgs: true,
                                    allowedOrgIds:
                                      prev.allowedOrgIds.length > 0
                                        ? prev.allowedOrgIds
                                        : [
                                            form.organizationId ||
                                              sessionOrg.id ||
                                              "default",
                                          ],
                                  }))
                                }
                                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                                  portalForm.restrictOrgs
                                    ? "bg-white text-indigo-700 shadow-2xs"
                                    : "text-slate-600"
                                }`}
                              >
                                Multiple Assigned Orgs
                              </button>
                            </div>
                          )}
                        </div>

                        {!portalForm.restrictOrgs ? (
                          <div className="text-[11px] text-slate-600">
                            {portalForm.linkedRole === "ADMIN"
                              ? `Unrestricted — Administrator can switch across all configured organizations (${effectiveOrganizations.length} total).`
                              : "Assigned Org Only — Locked to this employee's primary working organization (switcher disabled)."}
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {effectiveOrganizations.map((org) => {
                              const orgId = org.id || "default";
                              const checked =
                                portalForm.allowedOrgIds.includes(orgId);
                              return (
                                <label
                                  key={orgId}
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                                    checked
                                      ? "bg-indigo-50 border-indigo-300 text-indigo-900"
                                      : "bg-slate-50 border-slate-200 text-slate-600"
                                  } ${
                                    canAssignPortalAccess
                                      ? "cursor-pointer"
                                      : "cursor-default"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={!canAssignPortalAccess}
                                    checked={checked}
                                    onChange={(e) =>
                                      setPortalForm((prev) => {
                                        const next = e.target.checked
                                          ? Array.from(
                                              new Set([
                                                ...prev.allowedOrgIds,
                                                orgId,
                                              ])
                                            )
                                          : prev.allowedOrgIds.filter(
                                              (id) => id !== orgId
                                            );
                                        return {
                                          ...prev,
                                          allowedOrgIds: next,
                                        };
                                      })
                                    }
                                    className="rounded border-slate-300"
                                  />
                                  <span>{org.companyName || orgId}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Effective Permissions Preview */}
                      <EmployeeRoleAccessOverview
                        roleName={resolvedRoleDef.roleName}
                        roleLabel={resolvedRoleDef.label}
                        isContractRole={resolvedRoleDef.isContractBased}
                        moduleAccess={resolvedRoleDef.moduleAccess}
                        profileAccess={resolvedRoleDef.profileAccess}
                        documentAccess={resolvedRoleDef.documentAccess}
                        policyAccess={resolvedRoleDef.policyAccess}
                        canConfigureRoles={canAssignPortalAccess}
                      />
                    </section>
                  </div>
                );
              })()}

              {/* Active Status & Submit Footer */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-200">
                <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) =>
                      setForm({ ...form, isActive: e.target.checked })
                    }
                    className="rounded border-slate-300"
                  />
                  <span>Active Employee (Include in Daily Sheet & Payroll)</span>
                </label>

                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-xs cursor-pointer"
                  >
                    {saving
                      ? "Saving & Syncing Contract..."
                      : editing
                      ? "Save Changes"
                      : "Create Employee"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {showBulkModal && (
        <EmployeeBulkImportExportModal
          open={showBulkModal}
          onClose={() => setShowBulkModal(false)}
          onImported={() => {
            void loadEmployees(true);
          }}
        />
      )}
    </div>
  );
}

export default function EmployeesPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm text-slate-500">
            Loading employee workspace...
          </div>
        }
      >
        <EmployeesSectionContent />
      </Suspense>
    </AppShell>
  );
}
