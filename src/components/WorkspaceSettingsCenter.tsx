"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  buildAllModuleAccess,
  buildAllProfileAccess,
  canManageAccessSettings,
  convertModuleAccessDataScope,
  DOCUMENT_CATEGORIES,
  EMPLOYEE_PROFILE_SECTIONS,
  formatAccessLevelLabel,
  getDefaultDocumentAccess,
  getDefaultRolePermissions,
  getProfileFieldAccess,
  hasAnyAllDataAccess,
  isAllDataAccess,
  isFullAccessRole,
  maxAccessLevel,
  MODULE_REGISTRY,
  type AccessLevel,
  type DocumentAccessConfig,
  type DocumentCategoryKey,
  type EmployeeProfileSectionKey,
  type ModuleAccessMap,
  type PolicyAccessLevel,
  type ProfileAccessMap,
  type ProfileSectionAccess,
  type RoleDataScope,
} from "@/lib/rbac";
import {
  useWorkspaceSession,
  type OrganizationInfo,
} from "@/components/AppShell";
import { orgShortLabel, orgFullLabel } from "@/lib/org-label";
import type { OrganizationContact } from "@/lib/organization-store";
import InfoTooltip from "@/components/InfoTooltip";
import BrandTextColorEditor, {
  StyledBrandText,
} from "@/components/BrandTextColorEditor";
import DateTimeFormatSettingsCard from "@/components/DateTimeFormatSettingsCard";
import DownloadAppsPanel from "@/components/DownloadAppsPanel";
import ResponsiveModal from "@/components/ResponsiveModal";
import {
  DEFAULT_DATE_FORMAT,
  DEFAULT_TIME_FORMAT,
  formatDateWithPattern,
  formatTimeWithPattern,
} from "@/lib/datetime-format";
import {
  DEFAULT_BRAND_NAME_COLOR,
  DEFAULT_COMPANY_NAME_COLOR,
  DEFAULT_PAYSLIP_CONFIG,
  DEFAULT_TAGLINE_COLOR,
  resolveOrganizationFavicon,
  type PayslipConfig,
  type SidebarTitleSource,
} from "@/lib/payslip-config";
import {
  DEFAULT_PORTAL_THEME,
  deriveSidebarColorsForStyle,
  isLightHexColor,
  normalizeHexColor,
  parsePortalThemeConfig,
  PORTAL_THEME_PRESETS,
  type PortalCardRadius,
  type PortalThemeConfig,
  type SidebarThemeStyle,
} from "@/lib/portal-theme";
import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  Building2,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderLock,
  ImagePlus,
  KeyRound,
  Lock,
  Mail,
  Palette,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Shield,
  Square,
  Star,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";

export type SettingsTabId =
  | "organization"
  | "datetime"
  | "users"
  | "module-access"
  | "profile-access"
  | "documents-policies"
  | "apps";

interface UserAccountRow {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  organizationId?: string | null;
  allowedOrgIds?: string[];
  employeeId: string | null;
  employee?: {
    id: string;
    empCode: string;
    name: string;
    email: string | null;
    workEmail: string | null;
    department: string;
    designation: string;
    organizationId?: string | null;
    company?: string | null;
  } | null;
  inviteUrl?: string | null;
  inviteExpiresAt?: string | null;
  lastLoginAt?: string | null;
  createdAt: string;
}

interface EmployeeLite {
  id: string;
  empCode: string;
  name: string;
  email: string | null;
  workEmail: string | null;
  department: string;
  designation: string;
  organizationId?: string | null;
  company?: string | null;
  user?: {
    id: string;
    email: string;
    status: string;
    role: string;
  } | null;
}

interface RoleItem {
  id?: string;
  roleName: string;
  label: string;
  description: string;
  isSystem: boolean;
  isContractBased?: boolean;
  dataScope?: RoleDataScope;
  userCount?: number;
  moduleAccess: ModuleAccessMap;
  profileAccess: ProfileAccessMap;
  documentAccess?: DocumentAccessConfig;
  policyAccess?: PolicyAccessLevel;
}

interface OrgDraftSnapshot {
  selectedOrgId: string;
  brandName: string;
  companyName: string;
  companyTagline: string;
  companyAddress: string;
  companyLogo: string | null;
  companyEmail: string;
  companyPhone: string;
  companyWebsite: string;
  companyTaxId: string;
  companyGstin: string;
  companyTan: string;
  companyCin: string;
  companyContacts: OrganizationContact[];
  orgPayslipConfig: PayslipConfig;
  orgPortalTheme: PortalThemeConfig;
}

interface RoleDraftSnapshot {
  roleCode: string;
  moduleAccess: ModuleAccessMap;
  profileAccess: ProfileAccessMap;
  documentAccess: DocumentAccessConfig;
  policyAccess: PolicyAccessLevel;
  isContractBased: boolean;
  dataScope: RoleDataScope;
}

type ConfirmDialogState =
  | { kind: "delete-org"; org: OrganizationInfo }
  | { kind: "delete-user"; userRow: UserAccountRow }
  | { kind: "delete-role"; roleName: string }
  | null;

type PendingGuardAction =
  | { kind: "tab"; tab: SettingsTabId }
  | { kind: "role"; roleCode: string }
  | { kind: "org"; org: OrganizationInfo }
  | { kind: "new-org" }
  | null;

const CONTACT_ROLE_PRESETS = [
  "CEO",
  "Founder",
  "Director",
  "HR",
  "Accounts",
  "Finance",
  "Admin",
  "Support",
  "Sales",
  "Reception",
] as const;

function parseLegacyTaxIdsClient(companyTaxId?: string | null): {
  gstin: string;
  tan: string;
  cin: string;
} {
  const raw = String(companyTaxId || "").trim();
  if (!raw) return { gstin: "", tan: "", cin: "" };

  const extract = (label: string) => {
    const regex = new RegExp(
      `(?:^|[•|,;/\\s])${label}\\s*[:\\-]?\\s*([A-Za-z0-9-]+)(?=\\s*(?:[•|,;/]|\\b(?:GSTIN|TAN|CIN)\\b|$))`,
      "i"
    );
    const match = raw.match(regex);
    return match?.[1] ? match[1].trim().toUpperCase() : "";
  };

  return {
    gstin: extract("GSTIN"),
    tan: extract("TAN"),
    cin: extract("CIN"),
  };
}

function composeCompanyTaxIdClient(
  gstin?: string | null,
  tan?: string | null,
  cin?: string | null
): string {
  const g = String(gstin || "").trim().toUpperCase();
  const t = String(tan || "").trim().toUpperCase();
  const c = String(cin || "").trim().toUpperCase();
  const parts: string[] = [];
  if (g) parts.push(`GSTIN: ${g}`);
  if (t) parts.push(`TAN: ${t}`);
  if (c) parts.push(`CIN: ${c}`);
  return parts.join(" • ");
}

function createOrgContactId(): string {
  return `contact_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

async function fileToDataUrl(file: File): Promise<string> {
  if (file.type === "image/svg+xml" || file.size <= 180 * 1024) {
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 420;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/png", 0.92));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function WorkspaceSettingsCenter({
  initialTab = "organization",
  embedded = false,
  preselectedInviteEmployeeId = null,
}: {
  initialTab?: SettingsTabId;
  embedded?: boolean;
  preselectedInviteEmployeeId?: string | null;
}) {
  const {
    user,
    organizations: sessionOrgs,
    activeOrganizationId,
    switchOrganization,
    refreshSession,
  } = useWorkspaceSession();
  const canManage = canManageAccessSettings(user?.role);
  const isAdmin = user?.role === "ADMIN";

  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // 1. Organization State (Multi-Organization Support)
  const [organizations, setOrganizations] = useState<OrganizationInfo[]>(
    sessionOrgs || []
  );
  const [selectedOrgId, setSelectedOrgId] = useState<string>(
    activeOrganizationId || "default"
  );
  const selectedOrgIdRef = React.useRef<string>(selectedOrgId);
  useEffect(() => {
    selectedOrgIdRef.current = selectedOrgId;
  }, [selectedOrgId]);
  const [cloneFromCurrent, setCloneFromCurrent] = useState<boolean>(true);
  const [brandName, setBrandName] = useState("Samanvay");
  const [companyName, setCompanyName] = useState(
    "Samanvay Unified Operations"
  );
  const [companyTagline, setCompanyTagline] = useState("");
  const [companyAddress, setCompanyAddress] = useState("");
  const [companyLogo, setCompanyLogo] = useState<string | null>(null);
  const [companyEmail, setCompanyEmail] = useState("");
  const [companyPhone, setCompanyPhone] = useState("");
  const [companyWebsite, setCompanyWebsite] = useState("");
  const [companyTaxId, setCompanyTaxId] = useState("");
  const [companyGstin, setCompanyGstin] = useState("");
  const [companyTan, setCompanyTan] = useState("");
  const [companyCin, setCompanyCin] = useState("");
  const [taxIdsEdited, setTaxIdsEdited] = useState(false);
  const [companyContacts, setCompanyContacts] = useState<OrganizationContact[]>(
    []
  );
  const [orgPayslipConfig, setOrgPayslipConfig] = useState<PayslipConfig>(
    DEFAULT_PAYSLIP_CONFIG
  );
  const [orgPortalTheme, setOrgPortalTheme] = useState<PortalThemeConfig>(
    DEFAULT_PORTAL_THEME
  );
  const [hexDrafts, setHexDrafts] = useState<
    Partial<Record<"primaryColor" | "sidebarBg" | "topbarBg" | "canvasBg", string>>
  >({});
  const [savingOrg, setSavingOrg] = useState(false);
  const [orgSavedMsg, setOrgSavedMsg] = useState("");
  const [orgErrorMsg, setOrgErrorMsg] = useState("");
  const [orgBaseline, setOrgBaseline] = useState<OrgDraftSnapshot | null>(null);

  // Toast & Confirmation / Unsaved-Changes Guard Modals
  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const toastTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback(
    (type: "success" | "error", message: string) => {
      setToast({ type, message });
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 4200);
    },
    []
  );
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [pendingGuardAction, setPendingGuardAction] =
    useState<PendingGuardAction>(null);

  // Users Tab Filter State
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState("ALL");
  const [userStatusFilter, setUserStatusFilter] = useState("ALL");
  const [userOrgFilter, setUserOrgFilter] = useState("ALL");

  // 2. Users & Email Invites State
  const [users, setUsers] = useState<UserAccountRow[]>([]);
  const [employees, setEmployees] = useState<EmployeeLite[]>([]);
  const [inviteEmployeeId, setInviteEmployeeId] = useState<string>(
    preselectedInviteEmployeeId || ""
  );
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("EMPLOYEE");
  const [inviteOrgId, setInviteOrgId] = useState<string>(
    activeOrganizationId || "default"
  );
  const [inviteRestrictOrgs, setInviteRestrictOrgs] = useState<boolean>(false);
  const [inviteAllowedOrgIds, setInviteAllowedOrgIds] = useState<string[]>([]);
  const [inviteMode, setInviteMode] = useState<"INVITE" | "PASSWORD">("INVITE");
  const [directPassword, setDirectPassword] = useState("");
  const [savingUser, setSavingUser] = useState(false);
  const [userFormError, setUserFormError] = useState("");
  const [userActionError, setUserActionError] = useState("");
  const [latestInviteResult, setLatestInviteResult] = useState<{
    email: string;
    name: string;
    role: string;
    inviteUrl: string;
    mailtoUrl: string;
    emailSent: boolean;
    emailPreview?: string;
  } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string>("");
  const [editingOrgsUserId, setEditingOrgsUserId] = useState<string | null>(null);
  const [editingAllowedOrgIds, setEditingAllowedOrgIds] = useState<string[]>([]);
  const [savingUserOrgs, setSavingUserOrgs] = useState(false);

  // 3 & 4. Roles & RBAC State
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [selectedRoleCode, setSelectedRoleCode] = useState<string>("EMPLOYEE");
  const [draftModuleAccess, setDraftModuleAccess] = useState<ModuleAccessMap>(
    () => getDefaultRolePermissions("EMPLOYEE").moduleAccess
  );
  const [draftProfileAccess, setDraftProfileAccess] =
    useState<ProfileAccessMap>(
      () => getDefaultRolePermissions("EMPLOYEE").profileAccess
    );
  const [draftDocumentAccess, setDraftDocumentAccess] =
    useState<DocumentAccessConfig>(() => getDefaultDocumentAccess("EMPLOYEE"));
  const [draftPolicyAccess, setDraftPolicyAccess] =
    useState<PolicyAccessLevel>("READ");
  const [draftIsContractBased, setDraftIsContractBased] = useState(false);
  const [draftDataScope, setDraftDataScope] = useState<RoleDataScope>("OWN");
  const [expandedModules, setExpandedModules] = useState<
    Record<string, boolean>
  >({
    employee: true,
    attendance: true,
    payroll: true,
    "salary-slip": true,
  });
  const [expandedProfileSections, setExpandedProfileSections] = useState<
    Record<string, boolean>
  >({});
  const [savingRole, setSavingRole] = useState(false);
  const [roleSavedMsg, setRoleSavedMsg] = useState("");
  const [roleErrorMsg, setRoleErrorMsg] = useState("");
  const [newRoleLabel, setNewRoleLabel] = useState("");
  const [creatingRole, setCreatingRole] = useState(false);
  const [roleBaseline, setRoleBaseline] = useState<RoleDraftSnapshot | null>(
    null
  );

  const populateOrgForm = useCallback((org: OrganizationInfo) => {
    const nextBrandName = org.brandName || "Samanvay";
    const nextCompanyName = org.companyName || "";
    const nextCompanyTagline = org.companyTagline || "";
    const nextCompanyAddress = org.companyAddress || "";
    const nextCompanyLogo = org.companyLogo || null;
    const nextCompanyEmail = org.companyEmail || "";
    const nextCompanyPhone = org.companyPhone || "";
    const nextCompanyWebsite = org.companyWebsite || "";
    const legacyTax = parseLegacyTaxIdsClient(org.companyTaxId);
    const nextGstin =
      (org.companyGstin || "").trim().toUpperCase() || legacyTax.gstin;
    const nextTan =
      (org.companyTan || "").trim().toUpperCase() || legacyTax.tan;
    const nextCin =
      (org.companyCin || "").trim().toUpperCase() || legacyTax.cin;
    const nextTaxId =
      org.companyTaxId || composeCompanyTaxIdClient(nextGstin, nextTan, nextCin);
    const nextContacts: OrganizationContact[] = Array.isArray(
      org.companyContacts
    )
      ? org.companyContacts.map((c, idx) => ({
          id: c.id || `contact_${idx + 1}`,
          label: c.label || "",
          name: c.name || "",
          phone: c.phone || "",
          email: c.email || "",
          isPrimary: Boolean(c.isPrimary),
        }))
      : [];
    const nextPayslip = org.payslipConfig || DEFAULT_PAYSLIP_CONFIG;
    const nextPortalTheme = parsePortalThemeConfig(org.portalTheme);

    setBrandName(nextBrandName);
    setCompanyName(nextCompanyName);
    setCompanyTagline(nextCompanyTagline);
    setCompanyAddress(nextCompanyAddress);
    setCompanyLogo(nextCompanyLogo);
    setCompanyEmail(nextCompanyEmail);
    setCompanyPhone(nextCompanyPhone);
    setCompanyWebsite(nextCompanyWebsite);
    setCompanyGstin(nextGstin);
    setCompanyTan(nextTan);
    setCompanyCin(nextCin);
    setCompanyTaxId(nextTaxId);
    setTaxIdsEdited(false);
    setCompanyContacts(nextContacts);
    setOrgPayslipConfig(nextPayslip);
    setOrgPortalTheme(nextPortalTheme);
    setHexDrafts({});
    setOrgBaseline({
      selectedOrgId: org.id || "default",
      brandName: nextBrandName,
      companyName: nextCompanyName,
      companyTagline: nextCompanyTagline,
      companyAddress: nextCompanyAddress,
      companyLogo: nextCompanyLogo,
      companyEmail: nextCompanyEmail,
      companyPhone: nextCompanyPhone,
      companyWebsite: nextCompanyWebsite,
      companyTaxId: nextTaxId,
      companyGstin: nextGstin,
      companyTan: nextTan,
      companyCin: nextCin,
      companyContacts: nextContacts,
      orgPayslipConfig: nextPayslip,
      orgPortalTheme: nextPortalTheme,
    });
  }, []);

  const loadAll = useCallback(
    async (preferredEditOrgId?: string) => {
      try {
        const [orgRes, usersRes, rolesRes] = await Promise.all([
          fetch("/api/organization"),
          fetch("/api/users"),
          fetch("/api/roles"),
        ]);

        if (orgRes.ok) {
          const org = await orgRes.json();
          const orgList: OrganizationInfo[] =
            Array.isArray(org.organizations) && org.organizations.length > 0
              ? org.organizations
              : [org];
          setOrganizations(orgList);
          const activeId = String(
            org.activeOrganizationId || org.id || orgList[0]?.id || "default"
          );

          const curEdit = preferredEditOrgId ?? selectedOrgIdRef.current;
          if (curEdit !== "__NEW__") {
            const targetOrg =
              orgList.find((o) => o.id === curEdit) ||
              orgList.find((o) => o.id === activeId) ||
              orgList[0];
            if (targetOrg) {
              setSelectedOrgId(targetOrg.id || activeId);
              populateOrgForm(targetOrg);
            }
          }
          setInviteOrgId((prev) =>
            prev && orgList.some((o) => o.id === prev) ? prev : activeId
          );
        }

        if (usersRes.ok) {
          const uData = await usersRes.json();
          setUsers(uData.users || []);
          setEmployees(uData.employees || []);
          if (
            Array.isArray(uData.organizations) &&
            uData.organizations.length > 0
          ) {
            setOrganizations((prev) =>
              prev.length > 0 ? prev : uData.organizations
            );
          }
        }

        if (rolesRes.ok) {
          const rData = await rolesRes.json();
          const list: RoleItem[] = rData.roles || [];
          setRoles(list);
        }
      } catch {
        // ignore
      }
    },
    [populateOrgForm]
  );

  const hasMountedLoadRef = React.useRef(false);
  const lastActiveOrgIdRef = React.useRef<string | null>(
    activeOrganizationId || null
  );

  useEffect(() => {
    if (!hasMountedLoadRef.current) {
      hasMountedLoadRef.current = true;
      lastActiveOrgIdRef.current = activeOrganizationId || null;
      void loadAll(activeOrganizationId || undefined);
      return;
    }
    if (
      activeOrganizationId &&
      activeOrganizationId !== lastActiveOrgIdRef.current &&
      selectedOrgIdRef.current !== "__NEW__"
    ) {
      lastActiveOrgIdRef.current = activeOrganizationId;
      const localMatch = (
        organizations.length > 0 ? organizations : sessionOrgs
      ).find((o) => o.id === activeOrganizationId);
      if (localMatch) {
        setSelectedOrgId(localMatch.id || activeOrganizationId);
        populateOrgForm(localMatch);
      } else {
        void loadAll(activeOrganizationId);
      }
    }
  }, [
    activeOrganizationId,
    loadAll,
    organizations,
    sessionOrgs,
    populateOrgForm,
  ]);

  // Sync draft access maps whenever selectedRoleCode or roles change
  useEffect(() => {
    const found = roles.find((r) => r.roleName === selectedRoleCode);
    if (found) {
      const nextDoc =
        found.documentAccess || getDefaultDocumentAccess(selectedRoleCode);
      const nextPolicy: PolicyAccessLevel =
        found.policyAccess ||
        (isFullAccessRole(selectedRoleCode) ? "WRITE" : "READ");
      const nextContract = Boolean(found.isContractBased);
      const nextScope: RoleDataScope =
        found.dataScope ||
        (hasAnyAllDataAccess(found.moduleAccess, selectedRoleCode)
          ? "ALL"
          : "OWN");
      setDraftModuleAccess(found.moduleAccess);
      setDraftProfileAccess(found.profileAccess);
      setDraftDocumentAccess(nextDoc);
      setDraftPolicyAccess(nextPolicy);
      setDraftIsContractBased(nextContract);
      setDraftDataScope(nextScope);
      setRoleBaseline({
        roleCode: selectedRoleCode,
        moduleAccess: found.moduleAccess,
        profileAccess: found.profileAccess,
        documentAccess: nextDoc,
        policyAccess: nextPolicy,
        isContractBased: nextContract,
        dataScope: nextScope,
      });
    } else {
      const def = getDefaultRolePermissions(selectedRoleCode);
      const nextScope: RoleDataScope = isFullAccessRole(selectedRoleCode)
        ? "ALL"
        : "OWN";
      setDraftModuleAccess(def.moduleAccess);
      setDraftProfileAccess(def.profileAccess);
      setDraftDocumentAccess(def.documentAccess);
      setDraftPolicyAccess(def.policyAccess);
      setDraftIsContractBased(false);
      setDraftDataScope(nextScope);
      setRoleBaseline({
        roleCode: selectedRoleCode,
        moduleAccess: def.moduleAccess,
        profileAccess: def.profileAccess,
        documentAccess: def.documentAccess,
        policyAccess: def.policyAccess,
        isContractBased: false,
        dataScope: nextScope,
      });
    }
  }, [selectedRoleCode, roles]);

  // Auto-fill when picking an employee to invite
  useEffect(() => {
    if (!inviteEmployeeId) return;
    const emp = employees.find((e) => e.id === inviteEmployeeId);
    if (emp) {
      setInviteName(emp.name);
      setInviteEmail(emp.workEmail || emp.email || "");
      setInviteRole("EMPLOYEE");
      const matchedOrg =
        (emp.organizationId &&
          organizations.find((o) => o.id === emp.organizationId)) ||
        (emp.company
          ? organizations.find(
              (o) =>
                o.companyName.trim().toLowerCase() ===
                  emp.company!.trim().toLowerCase() ||
                o.brandName.trim().toLowerCase() ===
                  emp.company!.trim().toLowerCase()
            )
          : undefined);
      if (matchedOrg?.id) {
        setInviteOrgId(matchedOrg.id);
      }
    }
  }, [inviteEmployeeId, employees, organizations]);

  const selectedRoleObj = useMemo(
    () => roles.find((r) => r.roleName === selectedRoleCode),
    [roles, selectedRoleCode]
  );

  // Dirty-state tracking for Tab 1 (organization) and Tabs 4–6 (roles)
  const currentOrgSnapshot = useMemo<OrgDraftSnapshot>(
    () => ({
      selectedOrgId,
      brandName,
      companyName,
      companyTagline,
      companyAddress,
      companyLogo,
      companyEmail,
      companyPhone,
      companyWebsite,
      companyTaxId,
      companyGstin,
      companyTan,
      companyCin,
      companyContacts,
      orgPayslipConfig,
      orgPortalTheme,
    }),
    [
      selectedOrgId,
      brandName,
      companyName,
      companyTagline,
      companyAddress,
      companyLogo,
      companyEmail,
      companyPhone,
      companyWebsite,
      companyTaxId,
      companyGstin,
      companyTan,
      companyCin,
      companyContacts,
      orgPayslipConfig,
      orgPortalTheme,
    ]
  );

  const isOrgDirty = useMemo(() => {
    if (!orgBaseline || orgBaseline.selectedOrgId !== selectedOrgId) return false;
    return JSON.stringify(currentOrgSnapshot) !== JSON.stringify(orgBaseline);
  }, [currentOrgSnapshot, orgBaseline, selectedOrgId]);

  const currentRoleSnapshot = useMemo<RoleDraftSnapshot>(
    () => ({
      roleCode: selectedRoleCode,
      moduleAccess: draftModuleAccess,
      profileAccess: draftProfileAccess,
      documentAccess: draftDocumentAccess,
      policyAccess: draftPolicyAccess,
      isContractBased: draftIsContractBased,
      dataScope: draftDataScope,
    }),
    [
      selectedRoleCode,
      draftModuleAccess,
      draftProfileAccess,
      draftDocumentAccess,
      draftPolicyAccess,
      draftIsContractBased,
      draftDataScope,
    ]
  );

  const isCurrentRoleTabLocked =
    activeTab === "profile-access"
      ? selectedRoleCode === "ADMIN"
      : isFullAccessRole(selectedRoleCode);

  const isRoleDirty = useMemo(() => {
    if (isCurrentRoleTabLocked) return false;
    if (!roleBaseline || roleBaseline.roleCode !== selectedRoleCode) return false;
    return JSON.stringify(currentRoleSnapshot) !== JSON.stringify(roleBaseline);
  }, [currentRoleSnapshot, roleBaseline, selectedRoleCode, isCurrentRoleTabLocked]);

  const isRoleTab =
    activeTab === "module-access" ||
    activeTab === "profile-access" ||
    activeTab === "documents-policies";

  const handleDiscardOrgChanges = useCallback(() => {
    if (!orgBaseline) return;
    setSelectedOrgId(orgBaseline.selectedOrgId);
    setBrandName(orgBaseline.brandName);
    setCompanyName(orgBaseline.companyName);
    setCompanyTagline(orgBaseline.companyTagline);
    setCompanyAddress(orgBaseline.companyAddress);
    setCompanyLogo(orgBaseline.companyLogo);
    setCompanyEmail(orgBaseline.companyEmail);
    setCompanyPhone(orgBaseline.companyPhone);
    setCompanyWebsite(orgBaseline.companyWebsite);
    setCompanyTaxId(orgBaseline.companyTaxId);
    setCompanyGstin(orgBaseline.companyGstin);
    setCompanyTan(orgBaseline.companyTan);
    setCompanyCin(orgBaseline.companyCin);
    setTaxIdsEdited(false);
    setCompanyContacts(orgBaseline.companyContacts);
    setOrgPayslipConfig(orgBaseline.orgPayslipConfig);
    setOrgPortalTheme(orgBaseline.orgPortalTheme);
    setHexDrafts({});
    setOrgErrorMsg("");
  }, [orgBaseline]);

  const handleDiscardRoleChanges = useCallback(() => {
    if (!roleBaseline) return;
    setDraftModuleAccess(roleBaseline.moduleAccess);
    setDraftProfileAccess(roleBaseline.profileAccess);
    setDraftDocumentAccess(roleBaseline.documentAccess);
    setDraftPolicyAccess(roleBaseline.policyAccess);
    setDraftIsContractBased(roleBaseline.isContractBased);
    setDraftDataScope(roleBaseline.dataScope);
    setRoleErrorMsg("");
  }, [roleBaseline]);

  const applyTabSwitch = useCallback((nextTab: SettingsTabId) => {
    setActiveTab(nextTab);
    if (
      typeof window !== "undefined" &&
      window.location.pathname === "/settings"
    ) {
      const params = new URLSearchParams(window.location.search);
      params.set("tab", nextTab);
      window.history.replaceState(
        null,
        "",
        `/settings?${params.toString()}`
      );
    }
  }, []);

  const handleTabSwitch = useCallback(
    (nextTab: SettingsTabId) => {
      if (nextTab === activeTab) return;
      if (
        (activeTab === "organization" && isOrgDirty) ||
        (isRoleTab && isRoleDirty)
      ) {
        setPendingGuardAction({ kind: "tab", tab: nextTab });
        return;
      }
      applyTabSwitch(nextTab);
    },
    [activeTab, isOrgDirty, isRoleTab, isRoleDirty, applyTabSwitch]
  );

  const handleSelectRole = useCallback(
    (nextRoleCode: string) => {
      if (nextRoleCode === selectedRoleCode) return;
      if (isRoleDirty) {
        setPendingGuardAction({ kind: "role", roleCode: nextRoleCode });
        return;
      }
      setSelectedRoleCode(nextRoleCode);
    },
    [selectedRoleCode, isRoleDirty]
  );

  // Users Tab Filter Memoizations
  const availableUserFilterRoles = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of roles) {
      map.set(r.roleName, r.label || r.roleName);
    }
    for (const u of users) {
      if (u.role && !map.has(u.role)) {
        map.set(u.role, u.role);
      }
    }
    return Array.from(map.entries()).map(([roleName, label]) => ({
      roleName,
      label,
    }));
  }, [roles, users]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (q) {
        const hay = `${u.name} ${u.email} ${u.employee?.empCode || ""} ${
          u.employee?.department || ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (userRoleFilter !== "ALL" && u.role !== userRoleFilter) {
        return false;
      }
      if (userStatusFilter !== "ALL") {
        if (userStatusFilter === "INVITED") {
          if (u.status !== "INVITED" && u.status !== "PENDING_VERIFICATION") {
            return false;
          }
        } else if (u.status !== userStatusFilter) {
          return false;
        }
      }
      if (userOrgFilter !== "ALL") {
        const matchesPrimary =
          (u.organizationId || "") === userOrgFilter ||
          (u.employee?.organizationId || "") === userOrgFilter;
        const matchesAllowed =
          Array.isArray(u.allowedOrgIds) &&
          u.allowedOrgIds.includes(userOrgFilter);
        if (!matchesPrimary && !matchesAllowed) return false;
      }
      return true;
    });
  }, [users, userSearch, userRoleFilter, userStatusFilter, userOrgFilter]);

  const hasActiveUserFilters = Boolean(
    userSearch.trim() ||
      userRoleFilter !== "ALL" ||
      userStatusFilter !== "ALL" ||
      userOrgFilter !== "ALL"
  );

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setOrgErrorMsg("");
    try {
      const dataUrl = await fileToDataUrl(file);
      setCompanyLogo(dataUrl);
    } catch {
      setOrgErrorMsg("Could not read logo image file. Please try a valid PNG, JPG, SVG, or WebP image.");
    } finally {
      input.value = "";
    }
  }

  async function handleFaviconUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setOrgErrorMsg("");
    try {
      const dataUrl = await fileToDataUrl(file);
      setOrgPayslipConfig((prev) => ({
        ...prev,
        faviconSource: "CUSTOM",
        customFaviconUrl: dataUrl,
      }));
    } catch {
      setOrgErrorMsg("Could not read favicon image file. Please try a valid image or .ico file.");
    } finally {
      input.value = "";
    }
  }

  function handleResetSamanvayBranding() {
    setCompanyLogo(null);
    setBrandName("Samanvay");
    setCompanyName("Samanvay Unified Operations");
    setCompanyTagline("UNIFIED OPERATIONS PORTAL");
    setOrgPayslipConfig((prev) => ({
      ...prev,
      sidebarTitleSource: "BRAND_NAME",
      showSidebarTagline: true,
      faviconSource: "LOGO",
      customFaviconUrl: null,
      brandNameColor: DEFAULT_BRAND_NAME_COLOR,
      companyNameColor: DEFAULT_COMPANY_NAME_COLOR,
      taglineColor: DEFAULT_TAGLINE_COLOR,
    }));
    setOrgPortalTheme((prev) => ({
      ...DEFAULT_PORTAL_THEME,
      dateFormat: prev.dateFormat,
      timeFormat: prev.timeFormat,
    }));
    setHexDrafts({});
  }

  function handleStartCreateOrg() {
    if (!isAdmin) return;
    const activeOrgForClone = organizations.find(
      (o) => o.id === activeOrganizationId
    );
    const nextPortalTheme =
      cloneFromCurrent && activeOrgForClone?.portalTheme
        ? parsePortalThemeConfig(activeOrgForClone.portalTheme)
        : DEFAULT_PORTAL_THEME;
    setSelectedOrgId("__NEW__");
    setBrandName("");
    setCompanyName("");
    setCompanyTagline("");
    setCompanyAddress("");
    setCompanyLogo(null);
    setCompanyEmail("");
    setCompanyPhone("");
    setCompanyWebsite("");
    setCompanyTaxId("");
    setCompanyGstin("");
    setCompanyTan("");
    setCompanyCin("");
    setTaxIdsEdited(false);
    setCompanyContacts([]);
    setOrgPayslipConfig(DEFAULT_PAYSLIP_CONFIG);
    setOrgPortalTheme(nextPortalTheme);
    setHexDrafts({});
    setOrgSavedMsg("");
    setOrgErrorMsg("");
    setOrgBaseline({
      selectedOrgId: "__NEW__",
      brandName: "",
      companyName: "",
      companyTagline: "",
      companyAddress: "",
      companyLogo: null,
      companyEmail: "",
      companyPhone: "",
      companyWebsite: "",
      companyTaxId: "",
      companyGstin: "",
      companyTan: "",
      companyCin: "",
      companyContacts: [],
      orgPayslipConfig: DEFAULT_PAYSLIP_CONFIG,
      orgPortalTheme: nextPortalTheme,
    });
  }

  function handleSelectOrgToEdit(org: OrganizationInfo) {
    const orgId = org.id || "default";
    if (selectedOrgId === orgId) return;
    if (isOrgDirty) {
      setPendingGuardAction({ kind: "org", org });
      return;
    }
    setSelectedOrgId(orgId);
    populateOrgForm(org);
    setOrgErrorMsg("");
  }

  function handleRequestCreateOrg() {
    if (!isAdmin) return;
    if (selectedOrgId === "__NEW__") return;
    if (isOrgDirty) {
      setPendingGuardAction({ kind: "new-org" });
      return;
    }
    handleStartCreateOrg();
  }

  function handleConfirmDiscardAndSwitch() {
    const action = pendingGuardAction;
    setPendingGuardAction(null);
    if (!action) return;
    if (activeTab === "organization") {
      handleDiscardOrgChanges();
    } else if (isRoleTab) {
      handleDiscardRoleChanges();
    }
    if (action.kind === "tab") {
      applyTabSwitch(action.tab);
    } else if (action.kind === "role") {
      setSelectedRoleCode(action.roleCode);
    } else if (action.kind === "org") {
      setSelectedOrgId(action.org.id || "default");
      populateOrgForm(action.org);
      setOrgErrorMsg("");
    } else if (action.kind === "new-org") {
      handleStartCreateOrg();
    }
  }

  async function handleDuplicateOrg(orgId: string) {
    setSavingOrg(true);
    setOrgSavedMsg("");
    setOrgErrorMsg("");
    try {
      const res = await fetch("/api/organization", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DUPLICATE", id: orgId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOrgErrorMsg(data.error || "Failed to duplicate organization.");
        return;
      }
      const nextId = data.organization?.id || activeOrganizationId;
      await loadAll(nextId);
      await refreshSession();
      window.dispatchEvent(new Event("opspulse:session-refresh"));
      setOrgSavedMsg(
        "Organization duplicated! You can now customize its branding and settings below."
      );
      showToast(
        "success",
        "Organization duplicated! You can now customize its branding and settings."
      );
      setTimeout(() => setOrgSavedMsg(""), 4000);
    } catch {
      setOrgErrorMsg("Network error while duplicating organization.");
      showToast("error", "Network error while duplicating organization.");
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleSetDefaultOrg(orgId: string) {
    setSavingOrg(true);
    setOrgSavedMsg("");
    setOrgErrorMsg("");
    try {
      const res = await fetch("/api/organization", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SET_DEFAULT", id: orgId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOrgErrorMsg(data.error || "Could not set primary default organization.");
        showToast("error", data.error || "Could not set primary default organization.");
        return;
      }
      await loadAll(
        selectedOrgId === "__NEW__" ? orgId : selectedOrgId
      );
      await refreshSession();
      window.dispatchEvent(new Event("opspulse:session-refresh"));
      setOrgSavedMsg("Primary default organization updated!");
      showToast("success", "Primary default organization updated!");
      setTimeout(() => setOrgSavedMsg(""), 3500);
    } catch {
      setOrgErrorMsg("Network error while updating default organization.");
      showToast("error", "Network error while updating default organization.");
    } finally {
      setSavingOrg(false);
    }
  }

  function handleDeleteOrg(org: OrganizationInfo) {
    if (!org.id || organizations.length <= 1) return;
    setConfirmDialog({ kind: "delete-org", org });
  }

  async function executeDeleteOrg(org: OrganizationInfo) {
    if (!org.id || organizations.length <= 1) return;
    setSavingOrg(true);
    setConfirmBusy(true);
    setOrgSavedMsg("");
    setOrgErrorMsg("");
    try {
      const res = await fetch(
        `/api/organization?id=${encodeURIComponent(org.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        setOrgErrorMsg(data.error || "Could not delete organization.");
        showToast("error", data.error || "Could not delete organization.");
        return;
      }
      setConfirmDialog(null);
      const nextActive = data.activeOrganizationId || "default";
      await loadAll(nextActive);
      await refreshSession();
      window.dispatchEvent(new Event("opspulse:session-refresh"));
      setOrgSavedMsg("Organization deleted and linked records reassigned.");
      showToast("success", "Organization deleted and linked records reassigned.");
      setTimeout(() => setOrgSavedMsg(""), 4000);
    } catch {
      setOrgErrorMsg("Network error while deleting organization.");
      showToast("error", "Network error while deleting organization.");
    } finally {
      setSavingOrg(false);
      setConfirmBusy(false);
    }
  }

  async function handleSaveOrganization(e?: React.FormEvent) {
    e?.preventDefault();
    setSavingOrg(true);
    setOrgSavedMsg("");
    setOrgErrorMsg("");
    try {
      const isCreating = selectedOrgId === "__NEW__";
      if (isCreating && (!brandName.trim() || !companyName.trim())) {
        setOrgErrorMsg("Please enter both Brand Name and Company Name.");
        showToast("error", "Please enter both Brand Name and Company Name.");
        return;
      }
      const cleanGstin = companyGstin.trim().toUpperCase();
      const cleanTan = companyTan.trim().toUpperCase();
      const cleanCin = companyCin.trim().toUpperCase();
      const hasSeparateTax =
        taxIdsEdited || Boolean(cleanGstin || cleanTan || cleanCin) || !companyTaxId.trim();
      const syncedTaxLine = hasSeparateTax
        ? composeCompanyTaxIdClient(cleanGstin, cleanTan, cleanCin)
        : companyTaxId.trim();
      const cleanedContacts = companyContacts
        .map((c, idx) => ({
          id: c.id || `contact_${idx + 1}`,
          label: (c.label || "").trim(),
          name: (c.name || "").trim(),
          phone: (c.phone || "").trim(),
          email: (c.email || "").trim(),
          isPrimary: Boolean(c.isPrimary),
        }))
        .filter((c) => Boolean(c.label || c.name || c.phone || c.email));

      const res = await fetch("/api/organization", {
        method: isCreating ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isCreating
            ? {
                brandName,
                companyName,
                companyTagline,
                companyAddress,
                companyLogo,
                companyEmail,
                companyPhone,
                companyWebsite,
                companyTaxId: syncedTaxLine,
                companyGstin: cleanGstin,
                companyTan: cleanTan,
                companyCin: cleanCin,
                companyContacts: cleanedContacts,
                payslipConfig: orgPayslipConfig,
                portalTheme: orgPortalTheme,
                cloneFromId: cloneFromCurrent ? activeOrganizationId : undefined,
                switchActive: true,
              }
            : {
                id: selectedOrgId,
                brandName,
                companyName,
                companyTagline,
                companyAddress,
                companyLogo,
                companyEmail,
                companyPhone,
                companyWebsite,
                companyTaxId: syncedTaxLine,
                ...(hasSeparateTax
                  ? {
                      companyGstin: cleanGstin,
                      companyTan: cleanTan,
                      companyCin: cleanCin,
                    }
                  : {}),
                companyContacts: cleanedContacts,
                payslipConfig: orgPayslipConfig,
                portalTheme: orgPortalTheme,
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setOrgErrorMsg(data.error || "Failed to save organization details.");
        showToast("error", data.error || "Failed to save organization details.");
        return;
      }
      if (res.status === 202 || data.pendingApproval) {
        const msg =
          data.message || "Organization update submitted for Admin approval.";
        setOrgSavedMsg(msg);
        setOrgBaseline(currentOrgSnapshot);
        showToast("success", msg);
      } else {
        const nextEditId = data.organization?.id || selectedOrgId;
        setSelectedOrgId(nextEditId);
        await loadAll(nextEditId);
        await refreshSession();
        window.dispatchEvent(new Event("opspulse:session-refresh"));
        const msg = isCreating
          ? "New organization created and set as active!"
          : "Organization details & logo saved across workspace!";
        setOrgSavedMsg(msg);
        showToast("success", msg);
      }
      setTimeout(() => setOrgSavedMsg(""), 4000);
    } catch {
      setOrgErrorMsg("Network error while saving organization details.");
      showToast("error", "Network error while saving organization details.");
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleSaveDateTimeFormatOnly(overrideValue?: {
    dateFormat: PortalThemeConfig["dateFormat"];
    timeFormat: PortalThemeConfig["timeFormat"];
  }) {
    setSavingOrg(true);
    setOrgSavedMsg("");
    setOrgErrorMsg("");
    try {
      const targetOrgId =
        selectedOrgId === "__NEW__"
          ? activeOrganizationId || organizations[0]?.id || "default"
          : selectedOrgId;
      const targetOrg = organizations.find(
        (o) => (o.id || "default") === targetOrgId
      );
      const savedPortalTheme = parsePortalThemeConfig(targetOrg?.portalTheme);
      const nextPortalTheme: PortalThemeConfig = {
        ...savedPortalTheme,
        dateFormat: overrideValue?.dateFormat ?? orgPortalTheme.dateFormat,
        timeFormat: overrideValue?.timeFormat ?? orgPortalTheme.timeFormat,
      };
      const res = await fetch("/api/organization", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: targetOrgId,
          portalTheme: nextPortalTheme,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOrgErrorMsg(data.error || "Failed to save Date & Time format.");
        return;
      }
      if (res.status === 202 || data.pendingApproval) {
        const msg =
          data.message ||
          "Date & Time format update submitted for Admin/Manager approval.";
        setOrgSavedMsg(msg);
        showToast("success", msg);
      } else {
        const nextEditId = data.organization?.id || targetOrgId;
        setSelectedOrgId(nextEditId);
        await loadAll(nextEditId);
        await refreshSession();
        window.dispatchEvent(new Event("opspulse:session-refresh"));
        setOrgSavedMsg("Date & Time format saved across workspace!");
        showToast("success", "Date & Time format saved across workspace!");
      }
      setTimeout(() => setOrgSavedMsg(""), 4000);
    } catch {
      setOrgErrorMsg("Network error while saving Date & Time format.");
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleCreateOrInviteUser(e: React.FormEvent) {
    e.preventDefault();
    setUserFormError("");
    setSavingUser(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: inviteEmployeeId || null,
          name: inviteName,
          email: inviteEmail,
          role: inviteRole,
          organizationId: inviteOrgId || null,
          allowedOrgIds:
            inviteRole === "ADMIN"
              ? []
              : inviteRestrictOrgs
              ? Array.from(
                  new Set([inviteOrgId, ...inviteAllowedOrgIds].filter(Boolean))
                )
              : inviteOrgId
              ? [inviteOrgId]
              : [],
          mode: inviteMode,
          password: directPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setUserFormError(data.error || "Failed to create/invite user.");
        return;
      }

      if (inviteMode === "INVITE" && data.inviteUrl) {
        setLatestInviteResult({
          email: inviteEmail,
          name: inviteName,
          role: inviteRole,
          inviteUrl: data.inviteUrl,
          mailtoUrl: data.mailtoUrl,
          emailSent: Boolean(data.emailSent),
          emailPreview: data.emailPreview,
        });
        showToast(
          "success",
          data.emailSent
            ? `Invitation email sent to ${inviteEmail}.`
            : `Invitation link generated for ${inviteName}.`
        );
      } else {
        setLatestInviteResult(null);
        showToast("success", `Active account created for ${inviteName}.`);
      }

      setInviteEmployeeId("");
      setInviteName("");
      setInviteEmail("");
      setDirectPassword("");
      setInviteRestrictOrgs(false);
      setInviteAllowedOrgIds([]);
      await loadAll();
      await refreshSession();
    } catch {
      setUserFormError("Network error while creating account.");
    } finally {
      setSavingUser(false);
    }
  }

  async function handleResendInvite(u: UserAccountRow) {
    setUserActionError("");
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: u.id, action: "RESEND_INVITE" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setUserActionError(data.error || "Could not resend invitation link.");
        return;
      }
      if (data.inviteUrl) {
        setLatestInviteResult({
          email: u.email,
          name: u.name,
          role: u.role,
          inviteUrl: data.inviteUrl,
          mailtoUrl: data.mailtoUrl,
          emailSent: Boolean(data.emailSent),
          emailPreview: data.emailPreview,
        });
        await loadAll();
      }
    } catch {
      setUserActionError("Network error while resending invitation link.");
    }
  }

  async function handleChangeUserOrganization(
    userId: string,
    nextOrgId: string
  ) {
    setUserActionError("");
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: userId, organizationId: nextOrgId || null }),
      });
      if (res.ok) {
        await loadAll();
        await refreshSession();
        window.dispatchEvent(new Event("opspulse:session-refresh"));
        showToast("success", "User primary organization updated.");
      } else {
        const d = await res.json().catch(() => ({}));
        setUserActionError(d.error || "Could not update user organization.");
        showToast("error", d.error || "Could not update user organization.");
      }
    } catch {
      setUserActionError("Network error while updating user organization.");
    }
  }

  async function handleSaveUserAllowedOrgs(userId: string, orgIds: string[]) {
    setUserActionError("");
    const uniqueIds = Array.from(new Set(orgIds.filter(Boolean)));
    if (uniqueIds.length === 0) {
      setUserActionError("Select at least one organization for this user.");
      return;
    }
    setSavingUserOrgs(true);
    try {
      const targetUser = users.find((u) => u.id === userId);
      const nextPrimary =
        targetUser?.organizationId && uniqueIds.includes(targetUser.organizationId)
          ? targetUser.organizationId
          : uniqueIds[0];
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: userId,
          organizationId: nextPrimary,
          allowedOrgIds: uniqueIds,
        }),
      });
      if (res.ok) {
        setEditingOrgsUserId(null);
        await loadAll();
        await refreshSession();
        window.dispatchEvent(new Event("opspulse:session-refresh"));
        showToast("success", "Assigned organizations updated.");
      } else {
        const d = await res.json().catch(() => ({}));
        setUserActionError(d.error || "Could not update assigned organizations.");
        showToast("error", d.error || "Could not update assigned organizations.");
      }
    } catch {
      setUserActionError("Network error while updating assigned organizations.");
    } finally {
      setSavingUserOrgs(false);
    }
  }

  async function handleChangeUserRole(userId: string, newRole: string) {
    setUserActionError("");
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: userId, role: newRole }),
      });
      if (res.ok) {
        await loadAll();
        await refreshSession();
        showToast("success", `Updated user role to ${newRole}.`);
      } else {
        const d = await res.json().catch(() => ({}));
        setUserActionError(d.error || "Could not change user role.");
        showToast("error", d.error || "Could not change user role.");
      }
    } catch {
      setUserActionError("Network error while changing user role.");
    }
  }

  async function handleToggleUserStatus(u: UserAccountRow) {
    setUserActionError("");
    try {
      const nextStatus = u.status === "DISABLED" ? "ACTIVE" : "DISABLED";
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: u.id, status: nextStatus }),
      });
      if (res.ok) {
        await loadAll();
        showToast(
          "success",
          `Account ${nextStatus === "ACTIVE" ? "enabled" : "disabled"} for ${u.name}.`
        );
      } else {
        const d = await res.json().catch(() => ({}));
        setUserActionError(d.error || "Could not update account status.");
        showToast("error", d.error || "Could not update account status.");
      }
    } catch {
      setUserActionError("Network error while updating account status.");
      showToast("error", "Network error while updating account status.");
    }
  }

  function handleDeleteUser(u: UserAccountRow) {
    setConfirmDialog({ kind: "delete-user", userRow: u });
  }

  async function executeDeleteUser(u: UserAccountRow) {
    setUserActionError("");
    setConfirmBusy(true);
    try {
      const res = await fetch(`/api/users?id=${encodeURIComponent(u.id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setConfirmDialog(null);
        await loadAll();
        await refreshSession();
        showToast("success", `Deleted login account for ${u.name}.`);
      } else {
        const d = await res.json().catch(() => ({}));
        setUserActionError(d.error || "Could not delete user account.");
        showToast("error", d.error || "Could not delete user account.");
      }
    } catch {
      setUserActionError("Network error while deleting user account.");
      showToast("error", "Network error while deleting user account.");
    } finally {
      setConfirmBusy(false);
    }
  }

  async function copyToClipboard(text: string) {
    setUserActionError("");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedUrl(text);
      showToast("success", "Invite link copied to clipboard.");
      setTimeout(() => setCopiedUrl(""), 2500);
    } catch {
      setUserActionError(
        "Could not copy link automatically. Please copy it manually from the box."
      );
      showToast("error", "Could not copy link automatically.");
    }
  }

  // Module RBAC helpers
  function handleSwitchRoleDataScope(nextScope: RoleDataScope) {
    if (isFullAccessRole(selectedRoleCode)) return;
    setDraftDataScope(nextScope);
    setDraftModuleAccess((prev) =>
      convertModuleAccessDataScope(prev, nextScope)
    );
  }

  function toggleModuleCheckbox(modId: string, subIds: string[] = []) {
    if (isFullAccessRole(selectedRoleCode)) return;
    setDraftModuleAccess((prev) => {
      const next = { ...prev };
      const currentlyEnabled = (next[modId] || "NONE") !== "NONE";
      const defaultEnabledLevel: AccessLevel =
        draftDataScope === "ALL" ? "READ_ALL" : "READ";
      const nextLevel: AccessLevel = currentlyEnabled
        ? "NONE"
        : defaultEnabledLevel;
      next[modId] = nextLevel;
      for (const sid of subIds) {
        next[`${modId}:${sid}`] = nextLevel;
      }
      return next;
    });
  }

  function setModuleLevel(
    modId: string,
    level: "READ" | "READ_ALL" | "REQUEST" | "WRITE" | "WRITE_ALL",
    subIds: string[] = []
  ) {
    if (isFullAccessRole(selectedRoleCode)) return;
    if (isAllDataAccess(level)) {
      setDraftDataScope("ALL");
    }
    setDraftModuleAccess((prev) => {
      const next = { ...prev, [modId]: level };
      for (const sid of subIds) {
        if ((next[`${modId}:${sid}`] || "NONE") !== "NONE") {
          next[`${modId}:${sid}`] = level;
        }
      }
      return next;
    });
  }

  function toggleSubModuleCheckbox(modId: string, subId: string) {
    if (isFullAccessRole(selectedRoleCode)) return;
    setDraftModuleAccess((prev) => {
      const key = `${modId}:${subId}`;
      const currentlyEnabled =
        (prev[modId] || "NONE") !== "NONE" && (prev[key] || "NONE") !== "NONE";
      const next = { ...prev };
      if (currentlyEnabled) {
        next[key] = "NONE";
      } else {
        const fallbackRead: AccessLevel =
          draftDataScope === "ALL" ? "READ_ALL" : "READ";
        if ((next[modId] || "NONE") === "NONE") {
          next[modId] = fallbackRead;
        }
        next[key] =
          next[modId] && next[modId] !== "NONE" ? next[modId] : fallbackRead;
      }
      return next;
    });
  }

  function setSubModuleLevel(
    modId: string,
    subId: string,
    level: "READ" | "READ_ALL" | "REQUEST" | "WRITE" | "WRITE_ALL"
  ) {
    if (isFullAccessRole(selectedRoleCode)) return;
    if (isAllDataAccess(level)) {
      setDraftDataScope("ALL");
    }
    setDraftModuleAccess((prev) => {
      const next = { ...prev };
      next[`${modId}:${subId}`] = level;
      const modDef = MODULE_REGISTRY.find((m) => m.id === modId);
      if (modDef?.subItems && modDef.subItems.length > 0) {
        const subLevels = modDef.subItems.map(
          (s) => next[`${modId}:${s.id}`] || "NONE"
        );
        const computedParent = maxAccessLevel(subLevels);
        next[modId] = computedParent === "NONE" ? level : computedParent;
      } else {
        next[modId] = level;
      }
      return next;
    });
  }

  function toggleProfileSectionCheckbox(key: EmployeeProfileSectionKey) {
    if (selectedRoleCode === "ADMIN") return;
    setDraftProfileAccess((prev) => {
      const next = { ...prev } as Record<string, ProfileSectionAccess>;
      const prefix = `${key}:`;
      for (const k of Object.keys(next)) {
        if (k.startsWith(prefix)) delete next[k];
      }
      next[key] = (prev[key] || "READ") === "HIDDEN" ? "READ" : "HIDDEN";
      return next as ProfileAccessMap;
    });
  }

  function setProfileSectionLevel(
    key: EmployeeProfileSectionKey,
    level: ProfileSectionAccess
  ) {
    if (selectedRoleCode === "ADMIN") return;
    setDraftProfileAccess((prev) => {
      const next = { ...prev } as Record<string, ProfileSectionAccess>;
      const prefix = `${key}:`;
      for (const k of Object.keys(next)) {
        if (k.startsWith(prefix)) delete next[k];
      }
      next[key] = level;
      return next as ProfileAccessMap;
    });
  }

  function setProfileFieldLevel(
    secKey: EmployeeProfileSectionKey,
    fieldKey: string,
    targetLevel: ProfileSectionAccess
  ) {
    if (selectedRoleCode === "ADMIN") return;
    setDraftProfileAccess((prev) => {
      const next = { ...prev } as Record<string, ProfileSectionAccess>;
      const secLevel: ProfileSectionAccess = next[secKey] || "READ";
      const secDef = EMPLOYEE_PROFILE_SECTIONS.find((s) => s.key === secKey);
      const overrideKey = `${secKey}:${fieldKey}`;

      if (secLevel === "HIDDEN" && targetLevel !== "HIDDEN") {
        next[secKey] = "READ";
        if (secDef) {
          for (const f of secDef.fieldDefs) {
            next[`${secKey}:${f.key}`] =
              f.key === fieldKey ? targetLevel : "HIDDEN";
          }
        } else {
          next[overrideKey] = targetLevel;
        }
        return next as ProfileAccessMap;
      }

      if (targetLevel === secLevel) {
        delete next[overrideKey];
      } else {
        next[overrideKey] = targetLevel;
      }

      if (secDef) {
        const typedNext = next as ProfileAccessMap;
        const anyVisible = secDef.fieldDefs.some(
          (f) =>
            getProfileFieldAccess(typedNext, secKey, f.key, selectedRoleCode) !==
            "HIDDEN"
        );
        if (!anyVisible) {
          for (const f of secDef.fieldDefs) {
            delete next[`${secKey}:${f.key}`];
          }
          next[secKey] = "HIDDEN";
        }
      }
      return next as ProfileAccessMap;
    });
  }

  function toggleProfileFieldCheckbox(
    secKey: EmployeeProfileSectionKey,
    fieldKey: string
  ) {
    if (selectedRoleCode === "ADMIN") return;
    const current = getProfileFieldAccess(
      draftProfileAccess,
      secKey,
      fieldKey,
      selectedRoleCode
    );
    setProfileFieldLevel(
      secKey,
      fieldKey,
      current === "HIDDEN" ? "READ" : "HIDDEN"
    );
  }

  function toggleDocumentCategoryView(catKey: DocumentCategoryKey) {
    if (isFullAccessRole(selectedRoleCode)) return;
    setDraftDocumentAccess((prev) => {
      const curr = prev.categories[catKey] || { view: false, download: false };
      const nextView = !curr.view;
      return {
        ...prev,
        categories: {
          ...prev.categories,
          [catKey]: {
            view: nextView,
            download: nextView ? curr.download : false,
          },
        },
      };
    });
  }

  function toggleDocumentCategoryDownload(catKey: DocumentCategoryKey) {
    if (isFullAccessRole(selectedRoleCode)) return;
    setDraftDocumentAccess((prev) => {
      const curr = prev.categories[catKey] || { view: false, download: false };
      const nextDownload = !curr.download;
      return {
        ...prev,
        categories: {
          ...prev.categories,
          [catKey]: {
            view: nextDownload ? true : curr.view,
            download: nextDownload,
          },
        },
      };
    });
  }

  async function handleSaveRolePermissions() {
    setSavingRole(true);
    setRoleSavedMsg("");
    setRoleErrorMsg("");
    try {
      const res = await fetch("/api/roles", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleName: selectedRoleCode,
          isContractBased: draftIsContractBased,
          dataScope: draftDataScope,
          moduleAccess: draftModuleAccess,
          profileAccess: draftProfileAccess,
          documentAccess: draftDocumentAccess,
          policyAccess: draftPolicyAccess,
        }),
      });
      if (res.ok) {
        const msg = `Saved Module, Profile, Document & Policy permissions for role '${selectedRoleCode}'!`;
        setRoleSavedMsg(msg);
        showToast("success", msg);
        await loadAll();
        await refreshSession();
        window.dispatchEvent(new Event("opspulse:session-refresh"));
        setTimeout(() => setRoleSavedMsg(""), 3500);
      } else {
        const d = await res.json().catch(() => ({}));
        setRoleErrorMsg(d.error || "Could not save role permissions.");
        showToast("error", d.error || "Could not save role permissions.");
      }
    } catch {
      setRoleErrorMsg("Network error while saving role permissions.");
      showToast("error", "Network error while saving role permissions.");
    } finally {
      setSavingRole(false);
    }
  }

  async function handleCreateCustomRole(e: React.FormEvent) {
    e.preventDefault();
    if (!newRoleLabel.trim()) return;
    setCreatingRole(true);
    setRoleErrorMsg("");
    try {
      const res = await fetch("/api/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: newRoleLabel.trim(),
          cloneFrom: "EMPLOYEE",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.role) {
        setNewRoleLabel("");
        await loadAll();
        setSelectedRoleCode(data.role.roleName);
        showToast("success", `Custom role '${data.role.label || data.role.roleName}' created.`);
      } else {
        setRoleErrorMsg(data.error || "Could not create role.");
        showToast("error", data.error || "Could not create role.");
      }
    } catch {
      setRoleErrorMsg("Network error while creating custom role.");
      showToast("error", "Network error while creating custom role.");
    } finally {
      setCreatingRole(false);
    }
  }

  function handleDeleteCustomRole(roleName: string) {
    setConfirmDialog({ kind: "delete-role", roleName });
  }

  async function executeDeleteCustomRole(roleName: string) {
    setRoleErrorMsg("");
    setConfirmBusy(true);
    try {
      const res = await fetch(
        `/api/roles?roleName=${encodeURIComponent(roleName)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setConfirmDialog(null);
        setSelectedRoleCode("EMPLOYEE");
        await loadAll();
        showToast(
          "success",
          `Custom role '${roleName}' deleted and members reassigned to EMPLOYEE.`
        );
      } else {
        const d = await res.json().catch(() => ({}));
        setRoleErrorMsg(d.error || "Could not delete custom role.");
        showToast("error", d.error || "Could not delete custom role.");
      }
    } catch {
      setRoleErrorMsg("Network error while deleting custom role.");
      showToast("error", "Network error while deleting custom role.");
    } finally {
      setConfirmBusy(false);
    }
  }

  if (user && !canManage) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3 max-w-xl mx-auto">
        <Lock className="w-8 h-8 text-amber-600 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">
          Admin & Manager Access Only
        </h2>
        <p className="text-sm text-slate-600">
          Only <b>Admin</b> and <b>Manager</b> roles can configure Organization
          Details, Multi-User Invites, Module Access, and Employee Profile
          Permissions.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {!embedded && (
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Organization, Multi-User Invites & Role Access Control
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Update company details & logo, invite employees/admins via email to
            set their own password, and control module & 14-section employee
            profile permissions per role
          </p>
        </div>
      )}

      {/* Inline Toast Notification Banner */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 shadow-xs ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {toast.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span className="truncate">{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="w-7 h-7 rounded-lg inline-flex items-center justify-center hover:bg-black/5 shrink-0 cursor-pointer transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-1.5 pb-1 sm:pb-1.5 shadow-2xs flex flex-nowrap sm:flex-wrap overflow-x-auto gap-1.5">
        {(
          [
            {
              id: "organization",
              label: "Organization Details & Logo",
              icon: Building2,
            },
            {
              id: "datetime",
              label: "Date & Time Format",
              icon: Clock,
            },
            {
              id: "users",
              label: `Users & Employee Email Invites (${users.length})`,
              icon: Users,
            },
            {
              id: "module-access",
              label: "Role Module & Sub-Module Access",
              icon: Shield,
            },
            {
              id: "profile-access",
              label: "Employee Profile Access",
              icon: UserCheck,
            },
            {
              id: "documents-policies",
              label: "Documents, TDS & Policies Access",
              icon: FolderLock,
            },
            {
              id: "apps",
              label: "Download",
              icon: Download,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabSwitch(tab.id)}
              className={`h-9 px-3.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                active
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: MULTI-ORGANIZATION DIRECTORY & BRANDING */}
      {activeTab === "organization" && (
        <div className="space-y-6">
          {/* Quick-Jump Section Pill Bar */}
          <div className="bg-white rounded-2xl border border-slate-200/80 px-3 py-2 shadow-2xs flex items-center gap-2 overflow-x-auto flex-nowrap">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 whitespace-nowrap shrink-0 pl-1">
              Quick Jump:
            </span>
            {(
              [
                { id: "org-section-identity", label: "Identity & Logos" },
                { id: "org-section-tax-contacts", label: "Tax IDs & Contacts" },
                {
                  id: "org-section-sidebar-branding",
                  label: "Sidebar & Branding",
                },
                { id: "org-section-portal-theme", label: "Portal Theme" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  document
                    .getElementById(item.id)
                    ?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className="h-7 px-3 rounded-full border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 transition cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-indigo-600" />
                  <span>
                    {isAdmin
                      ? `Created Organizations (${organizations.length})`
                      : `Your Assigned Organizations (${organizations.length})`}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isAdmin
                    ? "Create multiple organizations with their own branding, payslip layout, attendance policies, and assigned staff."
                    : "Manage branding, portal theme, payslip layout, and policies for organization(s) assigned to you."}
                </p>
              </div>
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2">
                  {selectedOrgId !== "__NEW__" && (
                    <button
                      type="button"
                      disabled={savingOrg}
                      onClick={() => handleDuplicateOrg(selectedOrgId)}
                      className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>Duplicate Selected</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleRequestCreateOrg}
                    className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>Create New Organization</span>
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {organizations.map((org) => {
                const orgId = org.id || "default";
                const isSelected = selectedOrgId === orgId;
                const isActiveOrg = activeOrganizationId === orgId;
                return (
                  <div
                    key={orgId}
                    className={`rounded-2xl border p-4 transition flex flex-col justify-between gap-3 ${
                      isSelected
                        ? "border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500/30"
                        : "border-slate-200 bg-slate-50/40 hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center p-1.5 shrink-0 overflow-hidden">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={org.companyLogo || "/brand/samanvay-icon.png"}
                          alt={org.companyName || org.brandName || "Samanvay"}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm text-slate-900 truncate">
                            {org.brandName}
                          </span>
                          {isActiveOrg && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                              Active
                            </span>
                          )}
                          {org.isDefault && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 inline-flex items-center gap-0.5">
                              <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-600" />
                              Default
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 truncate mt-0.5">
                          {org.companyName}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                          <span>{org.employeeCount ?? 0} Employees</span>
                          <span>•</span>
                          <span>{org.userCount ?? 0} Login Users</span>
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full bg-white border border-slate-200 text-[10px] font-medium text-slate-600">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{
                                backgroundColor:
                                  org.portalTheme?.primaryColor || "#4f46e5",
                              }}
                            />
                            <span>
                              {PORTAL_THEME_PRESETS.find(
                                (p) => p.id === org.portalTheme?.presetId
                              )?.name || "Custom Theme"}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full bg-white border border-slate-200 text-[10px] font-mono text-slate-600">
                            {org.portalTheme?.dateFormat || DEFAULT_DATE_FORMAT} •{" "}
                            {(org.portalTheme?.timeFormat || DEFAULT_TIME_FORMAT) ===
                            "24h"
                              ? "24h"
                              : "12h"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/70">
                      <button
                        type="button"
                        onClick={() => handleSelectOrgToEdit(org)}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer ${
                          isSelected
                            ? "bg-indigo-600 text-white"
                            : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {isSelected ? "Editing" : "Edit Details"}
                      </button>

                      {!isActiveOrg && organizations.length > 1 && (
                        <button
                          type="button"
                          onClick={async () => {
                            await switchOrganization(orgId);
                            await loadAll(orgId);
                          }}
                          className="h-8 px-2.5 rounded-lg text-[11px] font-semibold bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Switch Active
                        </button>
                      )}

                      {isAdmin && !org.isDefault && (
                        <button
                          type="button"
                          disabled={savingOrg}
                          onClick={() => handleSetDefaultOrg(orgId)}
                          className="h-8 px-2.5 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-amber-50 hover:border-amber-200 inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Set Default
                        </button>
                      )}

                      {isAdmin && (
                        <button
                          type="button"
                          disabled={organizations.length <= 1 || savingOrg}
                          title={
                            organizations.length <= 1
                              ? "At least one organization must remain active"
                              : "Delete organization"
                          }
                          onClick={() => handleDeleteOrg(org)}
                          className="ml-auto h-8 w-8 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100 disabled:opacity-35 disabled:cursor-not-allowed text-rose-700 inline-flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={handleSaveOrganization}
            className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 space-y-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {selectedOrgId === "__NEW__"
                    ? "Create New Organization"
                    : `Organization Profile & Logo — ${brandName || "Organization"}`}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Used across the Sidebar, Login Screen, Invitation Emails & PDF
                  Salary Slips
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedOrgId === "__NEW__" ? (
                  <button
                    type="button"
                    onClick={() => loadAll(activeOrganizationId)}
                    className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Cancel New Org
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleResetSamanvayBranding}
                    className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    <span>Use Samanvay Default Branding</span>
                  </button>
                )}
                <Link
                  href="/salary-slips?tab=configuration"
                  className="min-h-9 py-1.5 px-2.5 rounded-xl text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50/70 inline-flex items-center gap-1.5 sm:whitespace-nowrap max-w-full transition"
                >
                  <span>Customize Payslip Layout & Logo Position</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </Link>
              </div>
            </div>

            {selectedOrgId === "__NEW__" && (
              <div className="p-3.5 rounded-xl bg-indigo-50/80 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="text-indigo-900 font-semibold">
                  Creating a brand-new organization. Once saved, it becomes
                  available across all organization dropdowns and is set active.
                </div>
                <label className="inline-flex items-center gap-2 text-indigo-800 font-medium shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cloneFromCurrent}
                    onChange={(e) => setCloneFromCurrent(e.target.checked)}
                    className="rounded border-indigo-300 text-indigo-600"
                  />
                  <span>
                    Copy attendance & payslip defaults from active org
                  </span>
                </label>
              </div>
            )}

            {orgErrorMsg && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {orgErrorMsg}
              </div>
            )}

            {orgSavedMsg && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{orgSavedMsg}</span>
              </div>
            )}

          {/* Logo Upload Card */}
          <div
            id="org-section-identity"
            className="scroll-mt-24 p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row items-start sm:items-center gap-5"
          >
            <div className="w-24 h-24 rounded-2xl bg-white border border-slate-200 flex items-center justify-center p-2 shrink-0 overflow-hidden shadow-2xs relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={companyLogo || "/brand/samanvay-icon.png"}
                alt={companyLogo ? "Company Logo" : "Samanvay Default Logo"}
                className="max-h-full max-w-full object-contain"
              />
            </div>
            <div className="space-y-2 flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-sm font-bold text-slate-900">
                  Organization Logo
                </div>
                {(!companyLogo || companyLogo === "/brand/samanvay-icon.png") && (
                  <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-bold">
                    Using Samanvay Default Logo
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Upload a custom PNG, JPG, SVG, or WebP logo for this organization.
                When no custom logo is uploaded, the official Samanvay emblem is
                displayed automatically across Sidebar, Login &amp; Documents.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <label className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition">
                  <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {companyLogo && companyLogo !== "/brand/samanvay-icon.png"
                      ? "Change Custom Logo"
                      : "Upload Custom Logo"}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
                {companyLogo && companyLogo !== "/brand/samanvay-icon.png" && (
                  <button
                    type="button"
                    onClick={() => setCompanyLogo(null)}
                    className="min-h-9 py-1.5 px-3 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center text-left sm:whitespace-nowrap max-w-full cursor-pointer"
                  >
                    Remove Custom Logo (Use Samanvay Default)
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Browser Tab Favicon Card */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row items-start sm:items-center gap-5">
            <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center p-2 shrink-0 overflow-hidden shadow-2xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolveOrganizationFavicon({
                  companyLogo,
                  payslipConfig: orgPayslipConfig,
                })}
                alt="Browser Tab Favicon"
                className="w-10 h-10 object-contain"
              />
            </div>
            <div className="space-y-2 flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-sm font-bold text-slate-900">
                  Browser Tab Favicon
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                    orgPayslipConfig.faviconSource === "CUSTOM" &&
                    orgPayslipConfig.customFaviconUrl
                      ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                      : "bg-teal-50 text-teal-700 border-teal-200"
                  }`}
                >
                  {orgPayslipConfig.faviconSource === "CUSTOM" &&
                  orgPayslipConfig.customFaviconUrl
                    ? "Custom Favicon Active"
                    : "Same as Organization Logo"}
                </span>
                {/* Mini Browser Tab Strip Preview */}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 shadow-2xs max-w-[260px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolveOrganizationFavicon({
                      companyLogo,
                      payslipConfig: orgPayslipConfig,
                    })}
                    alt="Tab Icon"
                    className="w-3.5 h-3.5 object-contain shrink-0"
                  />
                  <span className="truncate">
                    {(orgPayslipConfig.sidebarTitleSource === "COMPANY_NAME"
                      ? companyName
                      : brandName) || "Samanvay"}{" "}
                    — {companyTagline || "Unified Operations Portal"}
                  </span>
                </div>
              </div>
              <p className="text-xs text-slate-500">
                By default the browser tab icon mirrors this organization&apos;s
                logo (or the official Samanvay emblem). Upload a dedicated square
                favicon here if you want a separate browser icon.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setOrgPayslipConfig((prev) => ({
                      ...prev,
                      faviconSource: "LOGO",
                    }))
                  }
                  className={`h-9 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer transition ${
                    orgPayslipConfig.faviconSource !== "CUSTOM"
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  Same as Organization Logo
                </button>
                <label className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition">
                  <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {orgPayslipConfig.customFaviconUrl
                      ? "Change Custom Favicon"
                      : "Upload Different Favicon"}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon,.ico"
                    onChange={handleFaviconUpload}
                    className="hidden"
                  />
                </label>
                {orgPayslipConfig.customFaviconUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setOrgPayslipConfig((prev) => ({
                        ...prev,
                        faviconSource: "LOGO",
                        customFaviconUrl: null,
                      }))
                    }
                    className="h-9 px-3.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Clear Custom Favicon
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Workspace Short / Brand Name
              </label>
              <input
                type="text"
                required={selectedOrgId === "__NEW__"}
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="Samanvay (Default when blank)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Company Legal Name {selectedOrgId === "__NEW__" ? "*" : ""}
              </label>
              <input
                type="text"
                required={selectedOrgId === "__NEW__"}
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Samanvay Unified Operations (Default when blank)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Organization Tagline
              </label>
              <input
                type="text"
                value={companyTagline}
                onChange={(e) => setCompanyTagline(e.target.value)}
                placeholder="UNIFIED OPERATIONS PORTAL (Default when blank)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {/* Sidebar Masthead Display Controls */}
            <div
              id="org-section-sidebar-branding"
              className="scroll-mt-24 md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/80"
            >
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
                  Sidebar Top Title Display
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: "BRAND_NAME", label: "Brand Name" },
                      { id: "COMPANY_NAME", label: "Company Legal" },
                      { id: "BOTH", label: "Show Both" },
                    ] as { id: SidebarTitleSource; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setOrgPayslipConfig((prev) => ({
                          ...prev,
                          sidebarTitleSource: opt.id,
                        }))
                      }
                      className={`flex-1 min-w-fit h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center whitespace-nowrap transition cursor-pointer ${
                        (orgPayslipConfig.sidebarTitleSource || "BRAND_NAME") ===
                        opt.id
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Choose whether the sidebar header highlights the Workspace Short
                  / Brand Name, Company Legal Name, or both together.
                </p>
              </div>

              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
                  Sidebar Tagline Visibility
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setOrgPayslipConfig((prev) => ({
                        ...prev,
                        showSidebarTagline: true,
                      }))
                    }
                    className={`flex-1 min-w-fit h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                      orgPayslipConfig.showSidebarTagline !== false
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span>Show Tagline in Sidebar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setOrgPayslipConfig((prev) => ({
                        ...prev,
                        showSidebarTagline: false,
                      }))
                    }
                    className={`flex-1 min-w-fit h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                      orgPayslipConfig.showSidebarTagline === false
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <EyeOff className="w-3.5 h-3.5 shrink-0" />
                    <span>Hide Tagline in Sidebar</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Show or hide the tagline below the sidebar logo and login masthead
                  while keeping it available on salary slips and letterheads.
                </p>
              </div>
            </div>

            {/* Brand Name, Company Name & Tagline Font Color / Multi-Color Styling */}
            <div className="md:col-span-2 grid grid-cols-1 xl:grid-cols-2 gap-4 pt-1 items-start">
              <BrandTextColorEditor
                label="Workspace Short / Brand Name Font Color"
                sampleText={brandName || "Samanvay"}
                value={orgPayslipConfig.brandNameColor}
                onChange={(nextCfg) =>
                  setOrgPayslipConfig((prev) => ({
                    ...prev,
                    brandNameColor: nextCfg,
                  }))
                }
              />
              <BrandTextColorEditor
                label="Company Name Font Color"
                sampleText={companyName || "Samanvay Unified Operations"}
                value={orgPayslipConfig.companyNameColor}
                onChange={(nextCfg) =>
                  setOrgPayslipConfig((prev) => ({
                    ...prev,
                    companyNameColor: nextCfg,
                  }))
                }
              />
              <BrandTextColorEditor
                label="Tagline Font Color"
                sampleText={companyTagline || "UNIFIED OPERATIONS PORTAL"}
                value={orgPayslipConfig.taglineColor}
                onChange={(nextCfg) =>
                  setOrgPayslipConfig((prev) => ({
                    ...prev,
                    taglineColor: nextCfg,
                  }))
                }
              />

              {/* Live Sidebar & Letterhead Font Color Preview */}
              <div className="p-3.5 rounded-2xl border border-slate-200 bg-white flex flex-col justify-between gap-3 shadow-2xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Live Sidebar Masthead &amp; Letterhead Preview
                </div>

                {/* Sidebar Masthead Preview */}
                <div
                  className="p-3 rounded-xl border flex items-center gap-3"
                  style={{
                    backgroundColor: orgPortalTheme.sidebarBg,
                    color: orgPortalTheme.sidebarText,
                    borderColor: orgPortalTheme.sidebarBorder,
                  }}
                >
                  <div className="w-9 h-9 rounded-lg bg-white p-1 flex items-center justify-center shrink-0 shadow-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={companyLogo || "/brand/samanvay-icon.png"}
                      alt={brandName || "Samanvay"}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="font-samanvay-heading font-extrabold text-sm leading-tight truncate">
                      <StyledBrandText
                        text={
                          orgPayslipConfig.sidebarTitleSource === "COMPANY_NAME"
                            ? companyName || "Samanvay Unified Operations"
                            : brandName || "Samanvay"
                        }
                        config={
                          orgPayslipConfig.sidebarTitleSource === "COMPANY_NAME"
                            ? orgPayslipConfig.companyNameColor
                            : orgPayslipConfig.brandNameColor
                        }
                      />
                    </div>
                    {orgPayslipConfig.showSidebarTagline !== false && (
                      <div className="font-samanvay-tagline text-[9px] font-semibold uppercase truncate mt-0.5 text-[#1CA39E]">
                        <StyledBrandText
                          text={companyTagline || "UNIFIED OPERATIONS PORTAL"}
                          config={orgPayslipConfig.taglineColor}
                        />
                      </div>
                    )}
                    {orgPayslipConfig.sidebarTitleSource === "BOTH" &&
                      (companyName || "Samanvay Unified Operations")
                        .trim()
                        .toLowerCase() !==
                        (brandName || "Samanvay").trim().toLowerCase() && (
                        <div className="text-[10px] opacity-80 truncate mt-0.5">
                          <StyledBrandText
                            text={companyName || "Samanvay Unified Operations"}
                            config={orgPayslipConfig.companyNameColor}
                          />
                        </div>
                      )}
                  </div>
                </div>

                {/* Light Letterhead Preview */}
                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 p-1 flex items-center justify-center shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={companyLogo || "/brand/samanvay-icon.png"}
                      alt={companyName || "Samanvay Unified Operations"}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 truncate">
                      <StyledBrandText
                        text={companyName || "Samanvay Unified Operations"}
                        config={orgPayslipConfig.companyNameColor}
                      />
                    </div>
                    <div className="text-[11px] font-medium italic text-indigo-700 truncate">
                      <StyledBrandText
                        text={companyTagline || "UNIFIED OPERATIONS PORTAL"}
                        config={orgPayslipConfig.taglineColor}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div id="org-section-tax-contacts" className="scroll-mt-24 md:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Registered Office Address
              </label>
              <input
                type="text"
                value={companyAddress}
                onChange={(e) => setCompanyAddress(e.target.value)}
                placeholder="Building, Street, Area, City, State & PIN"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Official Organization Email
              </label>
              <input
                type="email"
                value={companyEmail}
                onChange={(e) => setCompanyEmail(e.target.value)}
                placeholder="hr@company.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Primary Contact Phone Number
              </label>
              <input
                type="text"
                value={companyPhone}
                onChange={(e) => setCompanyPhone(e.target.value)}
                placeholder="+91 22 4000 8800"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {/* Multiple Role Contacts (Phone Numbers & Email IDs) */}
            <div className="md:col-span-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Multiple Role Contacts (Phone Numbers &amp; Email IDs)</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Add dedicated contact lines for CEO, Founder, HR, Accounts, Support, or any custom department role.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setCompanyContacts((prev) => [
                      ...prev,
                      {
                        id: createOrgContactId(),
                        label: "",
                        name: "",
                        phone: "",
                        email: "",
                        isPrimary: false,
                      },
                    ])
                  }
                  className="h-8 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Add Contact</span>
                </button>
              </div>

              <datalist id="org-contact-role-presets">
                {CONTACT_ROLE_PRESETS.map((preset) => (
                  <option key={preset} value={preset} />
                ))}
              </datalist>

              {companyContacts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <span className="text-xs text-slate-500">
                    No role-specific contacts added yet. Click &ldquo;+ Add Contact&rdquo; or quick-add a role:
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(["CEO", "HR", "Accounts", "Support"] as const).map((role) => (
                      <button
                        key={role}
                        type="button"
                        onClick={() =>
                          setCompanyContacts((prev) => [
                            ...prev,
                            {
                              id: createOrgContactId(),
                              label: role,
                              name: "",
                              phone: "",
                              email: "",
                              isPrimary: false,
                            },
                          ])
                        }
                        className="h-7 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 text-[11px] font-semibold text-slate-700 inline-flex items-center whitespace-nowrap cursor-pointer transition"
                      >
                        + {role}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {companyContacts.map((contact, idx) => (
                    <div
                      key={contact.id || idx}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 shadow-2xs"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
                        <div className="lg:col-span-3">
                          <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                            Role / Label
                          </label>
                          <input
                            type="text"
                            list="org-contact-role-presets"
                            value={contact.label}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setCompanyContacts((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, label: nextVal } : row
                                )
                              );
                            }}
                            placeholder="e.g. HR, CEO, Operations Head"
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>

                        <div className="lg:col-span-3">
                          <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                            Contact Person (Optional)
                          </label>
                          <input
                            type="text"
                            value={contact.name || ""}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setCompanyContacts((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, name: nextVal } : row
                                )
                              );
                            }}
                            placeholder="Person name"
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>

                        <div className="lg:col-span-3">
                          <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                            <Phone className="w-3 h-3 text-slate-400" />
                            <span>Phone Number</span>
                          </label>
                          <input
                            type="text"
                            value={contact.phone || ""}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setCompanyContacts((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, phone: nextVal } : row
                                )
                              );
                            }}
                            placeholder="+91 98200 11223"
                            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>

                        <div className="lg:col-span-3 flex items-end gap-1.5">
                          <div className="flex-1 min-w-0">
                            <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
                              <Mail className="w-3 h-3 text-slate-400" />
                              <span>Email ID</span>
                            </label>
                            <input
                              type="email"
                              value={contact.email || ""}
                              onChange={(e) => {
                                const nextVal = e.target.value;
                                setCompanyContacts((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, email: nextVal } : row
                                  )
                                );
                              }}
                              placeholder="role@company.com"
                              className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                          </div>
                          <button
                            type="button"
                            title="Remove contact"
                            onClick={() =>
                              setCompanyContacts((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="h-9 w-9 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-600 inline-flex items-center justify-center cursor-pointer shrink-0 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[10px] text-slate-400 mr-1">
                            Presets:
                          </span>
                          {CONTACT_ROLE_PRESETS.map((preset) => {
                            const activePreset =
                              contact.label.trim().toLowerCase() ===
                              preset.toLowerCase();
                            return (
                              <button
                                key={preset}
                                type="button"
                                onClick={() =>
                                  setCompanyContacts((prev) =>
                                    prev.map((row, i) =>
                                      i === idx
                                        ? { ...row, label: preset }
                                        : row
                                    )
                                  )
                                }
                                className={`h-6 px-2 rounded-md text-[10px] font-semibold inline-flex items-center whitespace-nowrap cursor-pointer transition ${
                                  activePreset
                                    ? "bg-indigo-600 text-white"
                                    : "bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                                }`}
                              >
                                {preset}
                              </button>
                            );
                          })}
                        </div>

                        <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer shrink-0">
                          <input
                            type="checkbox"
                            checked={Boolean(contact.isPrimary)}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setCompanyContacts((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, isPrimary: checked }
                                    : row
                                )
                              );
                            }}
                            className="rounded border-slate-300 text-indigo-600"
                          />
                          <span>Primary Contact</span>
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Website URL
              </label>
              <input
                type="text"
                value={companyWebsite}
                onChange={(e) => setCompanyWebsite(e.target.value)}
                placeholder="https://company.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {/* Separate Tax / Registration IDs (GSTIN / TAN / CIN) */}
            <div className="md:col-span-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Tax &amp; Statutory Registration IDs
                </div>
                <span className="text-[11px] text-slate-500">
                  Auto-synced to Payslips, Invoices, Letterheads &amp; Document Studio
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    GSTIN
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    value={companyGstin}
                    onChange={(e) => {
                      const cleaned = e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, "")
                        .slice(0, 15);
                      setCompanyGstin(cleaned);
                      setTaxIdsEdited(true);
                    }}
                    placeholder="27AABCO1234F1Z5"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <div className="mt-1 text-[11px]">
                    {!companyGstin ? (
                      <span className="text-slate-400">
                        15-char GSTIN (optional)
                      </span>
                    ) : /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(
                        companyGstin
                      ) ? (
                      <span className="text-emerald-600 font-medium">
                        Valid 15-char GSTIN format
                      </span>
                    ) : (
                      <span className="text-amber-600">
                        15-char format e.g. 27AABCO1234F1Z5 ({companyGstin.length}/15)
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    TAN
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    value={companyTan}
                    onChange={(e) => {
                      const cleaned = e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, "")
                        .slice(0, 10);
                      setCompanyTan(cleaned);
                      setTaxIdsEdited(true);
                    }}
                    placeholder="MUMO12345B"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <div className="mt-1 text-[11px]">
                    {!companyTan ? (
                      <span className="text-slate-400">
                        10-char TAN (optional)
                      </span>
                    ) : /^[A-Z]{4}[0-9]{5}[A-Z]{1}$/.test(companyTan) ? (
                      <span className="text-emerald-600 font-medium">
                        Valid 10-char TAN format
                      </span>
                    ) : (
                      <span className="text-amber-600">
                        10-char format e.g. MUMO12345B ({companyTan.length}/10)
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    CIN
                  </label>
                  <input
                    type="text"
                    maxLength={21}
                    value={companyCin}
                    onChange={(e) => {
                      const cleaned = e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, "")
                        .slice(0, 21);
                      setCompanyCin(cleaned);
                      setTaxIdsEdited(true);
                    }}
                    placeholder="U72900MH2020PTC123456"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <div className="mt-1 text-[11px]">
                    {!companyCin ? (
                      <span className="text-slate-400">
                        21-char CIN (optional)
                      </span>
                    ) : /^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/.test(
                        companyCin
                      ) ? (
                      <span className="text-emerald-600 font-medium">
                        Valid 21-char CIN format
                      </span>
                    ) : (
                      <span className="text-amber-600">
                        21-char format e.g. U72900MH2020PTC123456 ({companyCin.length}/21)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-600 flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-slate-700">
                  Combined Tax Line:
                </span>
                <span className="font-mono text-slate-800">
                  {composeCompanyTaxIdClient(companyGstin, companyTan, companyCin) ||
                    (!taxIdsEdited && companyTaxId ? companyTaxId : "") ||
                    "Not configured"}
                </span>
              </div>
            </div>
          </div>

          {/* Organization-Level Portal Theme Customizer */}
          <div
            id="org-section-portal-theme"
            className="scroll-mt-24 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-5 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 pb-3.5">
              <div>
                <div className="flex items-center gap-2">
                  <Palette className="w-4 h-4 text-indigo-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Portal Theme &amp; Workspace Appearance (Per Organization)
                  </h3>
                  <InfoTooltip content="Every organization has its own independent portal color theme. Switching organizations dynamically updates the entire workspace accent colors, sidebar palette, topbar, and canvas background." />
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Customize how the entire portal looks whenever{" "}
                  <strong>{brandName || "this organization"}</strong> is active
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOrgPortalTheme((prev) => ({
                    ...DEFAULT_PORTAL_THEME,
                    dateFormat: prev.dateFormat,
                    timeFormat: prev.timeFormat,
                  }));
                  setHexDrafts({});
                }}
                className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Reset Default Theme</span>
              </button>
            </div>

            {/* Curated Preset Swatches */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                1. One-Click Theme Presets
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {PORTAL_THEME_PRESETS.map((preset) => {
                  const isSelectedPreset = orgPortalTheme.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setOrgPortalTheme((prev) => ({
                          ...preset.theme,
                          dateFormat: prev.dateFormat,
                          timeFormat: prev.timeFormat,
                        }));
                        setHexDrafts({});
                      }}
                      className={`text-left p-2.5 rounded-xl border transition cursor-pointer bg-white ${
                        isSelectedPreset
                          ? "border-indigo-600 ring-2 ring-indigo-500/25 shadow-xs"
                          : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 mb-1.5">
                        <div className="flex items-center gap-1">
                          <span
                            className="w-4 h-4 rounded-md border border-black/10"
                            style={{ backgroundColor: preset.theme.sidebarBg }}
                            title="Sidebar color"
                          />
                          <span
                            className="w-4 h-4 rounded-md border border-black/10"
                            style={{ backgroundColor: preset.theme.primaryColor }}
                            title="Primary accent color"
                          />
                          <span
                            className="w-4 h-4 rounded-md border border-slate-200"
                            style={{ backgroundColor: preset.theme.canvasBg }}
                            title="Canvas tint"
                          />
                        </div>
                        {isSelectedPreset && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        )}
                      </div>
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {preset.name}
                      </div>
                      <div className="text-[10px] text-slate-500 line-clamp-1">
                        {preset.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Controls + Live Miniature Portal Preview */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <div className="xl:col-span-7 bg-white rounded-xl border border-slate-200/80 p-4 space-y-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  2. Organization Custom Color &amp; Surface Tuning
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Sidebar Appearance Style
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "dark", label: "Dark Slate" },
                          { id: "brand", label: "Brand Tint" },
                          { id: "light", label: "Clean Light" },
                        ] as Array<{ id: SidebarThemeStyle; label: string }>
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => {
                            setOrgPortalTheme((prev) => ({
                              ...prev,
                              presetId: "custom",
                              sidebarStyle: mode.id,
                              ...deriveSidebarColorsForStyle(
                                mode.id,
                                prev.primaryColor
                              ),
                            }));
                            setHexDrafts((prev) => {
                              const next = { ...prev };
                              delete next.sidebarBg;
                              return next;
                            });
                          }}
                          className={`flex-1 min-w-fit h-8 px-2.5 rounded-lg text-[11px] font-bold border inline-flex items-center justify-center whitespace-nowrap transition cursor-pointer ${
                            orgPortalTheme.sidebarStyle === mode.id
                              ? "bg-indigo-600 text-white border-indigo-600"
                              : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Card Corner Style
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "compact", label: "Sharp" },
                          { id: "default", label: "Modern" },
                          { id: "relaxed", label: "Rounded" },
                        ] as Array<{ id: PortalCardRadius; label: string }>
                      ).map((rad) => (
                        <button
                          key={rad.id}
                          type="button"
                          onClick={() =>
                            setOrgPortalTheme((prev) => ({
                              ...prev,
                              cardRadius: rad.id,
                            }))
                          }
                          className={`flex-1 min-w-fit h-8 px-2.5 rounded-lg text-[11px] font-bold border inline-flex items-center justify-center whitespace-nowrap transition cursor-pointer ${
                            orgPortalTheme.cardRadius === rad.id
                              ? "bg-indigo-600 text-white border-indigo-600"
                              : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {rad.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Primary Accent (Buttons, Links &amp; Highlights)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={normalizeHexColor(
                          orgPortalTheme.primaryColor,
                          DEFAULT_PORTAL_THEME.primaryColor
                        )}
                        onChange={(e) => {
                          const nextPrimary = e.target.value;
                          setHexDrafts((prev) => {
                            const next = { ...prev };
                            delete next.primaryColor;
                            return next;
                          });
                          setOrgPortalTheme((prev) => ({
                            ...prev,
                            presetId: "custom",
                            primaryColor: nextPrimary,
                            ...(prev.sidebarStyle === "brand"
                              ? deriveSidebarColorsForStyle("brand", nextPrimary)
                              : {}),
                          }));
                        }}
                        className="w-10 h-9 rounded-lg border border-slate-200 p-0.5 cursor-pointer bg-white"
                      />
                      <input
                        type="text"
                        value={
                          hexDrafts.primaryColor ?? orgPortalTheme.primaryColor
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          setHexDrafts((prev) => ({
                            ...prev,
                            primaryColor: val,
                          }));
                          const trimmed = val.trim();
                          if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) {
                            const nextPrimary = normalizeHexColor(
                              trimmed,
                              orgPortalTheme.primaryColor
                            );
                            setOrgPortalTheme((prev) => ({
                              ...prev,
                              presetId: "custom",
                              primaryColor: nextPrimary,
                              ...(prev.sidebarStyle === "brand"
                                ? deriveSidebarColorsForStyle("brand", nextPrimary)
                                : {}),
                            }));
                          }
                        }}
                        onBlur={(e) => {
                          const nextPrimary = normalizeHexColor(
                            e.target.value,
                            orgPortalTheme.primaryColor
                          );
                          setHexDrafts((prev) => {
                            const next = { ...prev };
                            delete next.primaryColor;
                            return next;
                          });
                          setOrgPortalTheme((prev) => ({
                            ...prev,
                            presetId: "custom",
                            primaryColor: nextPrimary,
                            ...(prev.sidebarStyle === "brand"
                              ? deriveSidebarColorsForStyle("brand", nextPrimary)
                              : {}),
                          }));
                        }}
                        className="flex-1 min-w-0 h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Sidebar Surface Color
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={normalizeHexColor(
                          orgPortalTheme.sidebarBg,
                          DEFAULT_PORTAL_THEME.sidebarBg
                        )}
                        onChange={(e) => {
                          const bg = e.target.value;
                          const light = isLightHexColor(bg);
                          setHexDrafts((prev) => {
                            const next = { ...prev };
                            delete next.sidebarBg;
                            return next;
                          });
                          setOrgPortalTheme((prev) => ({
                            ...prev,
                            presetId: "custom",
                            sidebarStyle: light
                              ? "light"
                              : prev.sidebarStyle === "light"
                              ? "dark"
                              : prev.sidebarStyle,
                            sidebarBg: bg,
                            sidebarText: light ? "#1e293b" : "#e2e8f0",
                            sidebarBorder: light ? "#e2e8f0" : bg,
                          }));
                        }}
                        className="w-10 h-9 rounded-lg border border-slate-200 p-0.5 cursor-pointer bg-white"
                      />
                      <input
                        type="text"
                        value={hexDrafts.sidebarBg ?? orgPortalTheme.sidebarBg}
                        onChange={(e) => {
                          const val = e.target.value;
                          setHexDrafts((prev) => ({
                            ...prev,
                            sidebarBg: val,
                          }));
                          const trimmed = val.trim();
                          if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) {
                            const bg = normalizeHexColor(
                              trimmed,
                              orgPortalTheme.sidebarBg
                            );
                            const light = isLightHexColor(bg);
                            setOrgPortalTheme((prev) => ({
                              ...prev,
                              presetId: "custom",
                              sidebarStyle: light
                                ? "light"
                                : prev.sidebarStyle === "light"
                                ? "dark"
                                : prev.sidebarStyle,
                              sidebarBg: bg,
                              sidebarText: light ? "#1e293b" : "#e2e8f0",
                              sidebarBorder: light ? "#e2e8f0" : bg,
                            }));
                          }
                        }}
                        onBlur={(e) => {
                          const bg = normalizeHexColor(
                            e.target.value,
                            orgPortalTheme.sidebarBg
                          );
                          const light = isLightHexColor(bg);
                          setHexDrafts((prev) => {
                            const next = { ...prev };
                            delete next.sidebarBg;
                            return next;
                          });
                          setOrgPortalTheme((prev) => ({
                            ...prev,
                            presetId: "custom",
                            sidebarStyle: light
                              ? "light"
                              : prev.sidebarStyle === "light"
                              ? "dark"
                              : prev.sidebarStyle,
                            sidebarBg: bg,
                            sidebarText: light ? "#1e293b" : "#e2e8f0",
                            sidebarBorder: light ? "#e2e8f0" : bg,
                          }));
                        }}
                        className="flex-1 min-w-0 h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Top Header Bar Background
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={normalizeHexColor(
                          orgPortalTheme.topbarBg,
                          DEFAULT_PORTAL_THEME.topbarBg
                        )}
                        onChange={(e) => {
                          const topbarBg = e.target.value;
                          setHexDrafts((prev) => {
                            const next = { ...prev };
                            delete next.topbarBg;
                            return next;
                          });
                          setOrgPortalTheme((prev) => ({
                            ...prev,
                            presetId: "custom",
                            topbarBg,
                          }));
                        }}
                        className="w-10 h-9 rounded-lg border border-slate-200 p-0.5 cursor-pointer bg-white"
                      />
                      <input
                        type="text"
                        value={hexDrafts.topbarBg ?? orgPortalTheme.topbarBg}
                        onChange={(e) => {
                          const val = e.target.value;
                          setHexDrafts((prev) => ({
                            ...prev,
                            topbarBg: val,
                          }));
                          const trimmed = val.trim();
                          if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) {
                            const topbarBg = normalizeHexColor(
                              trimmed,
                              orgPortalTheme.topbarBg
                            );
                            setOrgPortalTheme((prev) => ({
                              ...prev,
                              presetId: "custom",
                              topbarBg,
                            }));
                          }
                        }}
                        onBlur={(e) => {
                          const topbarBg = normalizeHexColor(
                            e.target.value,
                            orgPortalTheme.topbarBg
                          );
                          setHexDrafts((prev) => {
                            const next = { ...prev };
                            delete next.topbarBg;
                            return next;
                          });
                          setOrgPortalTheme((prev) => ({
                            ...prev,
                            presetId: "custom",
                            topbarBg,
                          }));
                        }}
                        className="flex-1 min-w-0 h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Workspace Canvas Background
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={normalizeHexColor(
                          orgPortalTheme.canvasBg,
                          DEFAULT_PORTAL_THEME.canvasBg
                        )}
                        onChange={(e) => {
                          const canvasBg = e.target.value;
                          setHexDrafts((prev) => {
                            const next = { ...prev };
                            delete next.canvasBg;
                            return next;
                          });
                          setOrgPortalTheme((prev) => ({
                            ...prev,
                            presetId: "custom",
                            canvasBg,
                          }));
                        }}
                        className="w-10 h-9 rounded-lg border border-slate-200 p-0.5 cursor-pointer bg-white"
                      />
                      <input
                        type="text"
                        value={hexDrafts.canvasBg ?? orgPortalTheme.canvasBg}
                        onChange={(e) => {
                          const val = e.target.value;
                          setHexDrafts((prev) => ({
                            ...prev,
                            canvasBg: val,
                          }));
                          const trimmed = val.trim();
                          if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) {
                            const canvasBg = normalizeHexColor(
                              trimmed,
                              orgPortalTheme.canvasBg
                            );
                            setOrgPortalTheme((prev) => ({
                              ...prev,
                              presetId: "custom",
                              canvasBg,
                            }));
                          }
                        }}
                        onBlur={(e) => {
                          const canvasBg = normalizeHexColor(
                            e.target.value,
                            orgPortalTheme.canvasBg
                          );
                          setHexDrafts((prev) => {
                            const next = { ...prev };
                            delete next.canvasBg;
                            return next;
                          });
                          setOrgPortalTheme((prev) => ({
                            ...prev,
                            presetId: "custom",
                            canvasBg,
                          }));
                        }}
                        className="flex-1 min-w-0 h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Miniature Portal Preview */}
              <div className="xl:col-span-5 bg-white rounded-xl border border-slate-200/80 p-3.5 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <span>Live Portal Theme Preview</span>
                  <span className="font-mono text-[10px]">
                    {orgPortalTheme.primaryColor}
                  </span>
                </div>
                <div
                  className="rounded-xl border border-slate-200 overflow-hidden flex h-44 shadow-2xs"
                  style={{ backgroundColor: orgPortalTheme.canvasBg }}
                >
                  {/* Mini Sidebar */}
                  <div
                    className="w-28 p-2.5 flex flex-col justify-between border-r shrink-0"
                    style={{
                      backgroundColor: orgPortalTheme.sidebarBg,
                      color: orgPortalTheme.sidebarText,
                      borderRightColor: orgPortalTheme.sidebarBorder,
                    }}
                  >
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-extrabold truncate">
                        <StyledBrandText
                          text={brandName || "Samanvay"}
                          config={orgPayslipConfig.brandNameColor}
                        />
                      </div>
                      <div
                        className="px-2 py-1 rounded-md text-[10px] font-bold text-white truncate"
                        style={{ backgroundColor: orgPortalTheme.primaryColor }}
                      >
                        Dashboard
                      </div>
                      <div className="px-2 py-1 rounded-md text-[10px] opacity-75 truncate">
                        Employees
                      </div>
                      <div className="px-2 py-1 rounded-md text-[10px] opacity-75 truncate">
                        Invoices
                      </div>
                    </div>
                    <div className="text-[9px] opacity-60 truncate">
                      Active Org Theme
                    </div>
                  </div>

                  {/* Mini Content */}
                  <div className="flex-1 flex flex-col min-w-0">
                    <div
                      className="px-3 py-2 border-b border-slate-200/80 flex items-center justify-between"
                      style={{ backgroundColor: orgPortalTheme.topbarBg }}
                    >
                      <span className="text-[10px] font-bold text-slate-700 truncate">
                        {brandName || "Workspace"} &rsaquo; Portal
                      </span>
                      <span
                        className="px-2 py-0.5 rounded text-[9px] font-bold text-white"
                        style={{ backgroundColor: orgPortalTheme.primaryColor }}
                      >
                        Primary CTA
                      </span>
                    </div>
                    <div className="p-3 space-y-2 flex-1">
                      <div
                        className="bg-white border border-slate-200 p-2.5 shadow-2xs"
                        style={{
                          borderRadius:
                            orgPortalTheme.cardRadius === "compact"
                              ? "0.5rem"
                              : orgPortalTheme.cardRadius === "relaxed"
                              ? "1rem"
                              : "0.75rem",
                        }}
                      >
                        <div className="text-[11px] font-bold text-slate-800">
                          <StyledBrandText
                            text={companyName || "Samanvay Unified Operations"}
                            config={orgPayslipConfig.companyNameColor}
                          />
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          Sidebar, accent buttons &amp; workspace canvas update
                          automatically on organization switch.
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Compact Date & Time Format Summary Card (deduplicated -> Tab 2) */}
          <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900">
                  Date &amp; Time Display Format
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-semibold text-slate-700">
                  Date:{" "}
                  <span className="font-mono text-indigo-700">
                    {orgPortalTheme.dateFormat || DEFAULT_DATE_FORMAT}
                  </span>
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-semibold text-slate-700">
                  Time:{" "}
                  <span className="font-mono text-indigo-700">
                    {(orgPortalTheme.timeFormat || DEFAULT_TIME_FORMAT) ===
                    "24h"
                      ? "24-Hour"
                      : "12-Hour (AM/PM)"}
                  </span>
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 font-mono text-indigo-900 font-semibold">
                  Preview:{" "}
                  {formatDateWithPattern(
                    "2026-04-15",
                    orgPortalTheme.dateFormat || DEFAULT_DATE_FORMAT
                  )}{" "}
                  •{" "}
                  {formatTimeWithPattern(
                    "14:35",
                    orgPortalTheme.timeFormat || DEFAULT_TIME_FORMAT
                  )}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleTabSwitch("datetime")}
              className="h-9 px-4 rounded-xl bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition self-start sm:self-center shadow-2xs"
            >
              <span>Configure Date &amp; Time</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={savingOrg}
              className="min-h-10 py-2 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 sm:whitespace-nowrap cursor-pointer shadow-xs"
            >
              <Save className="w-4 h-4" />
              <span>
                {savingOrg
                  ? "Saving Organization..."
                  : selectedOrgId === "__NEW__"
                  ? "Create Organization & Set Active"
                  : "Save Organization Details & Logo"}
              </span>
            </button>
          </div>
        </form>
        </div>
      )}

      {/* TAB 1B: DATE & TIME FORMAT SETTINGS */}
      {activeTab === "datetime" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-5 h-5 text-indigo-600" />
                <span>Date &amp; Time Display Format</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure how dates and 12-hour / 24-hour times render across
                Attendance, Payroll, Payslips, Invoices, Documents &amp;
                Notifications.
              </p>
            </div>
            {organizations.length > 1 && (
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs font-semibold text-slate-500 whitespace-nowrap">
                  Organization:
                </label>
                <select
                  aria-label="Select Organization for Date & Time Format"
                  title={(() => { const o = organizations.find((x) => (x.id || "default") === (selectedOrgId === "__NEW__" ? activeOrganizationId || organizations[0]?.id || "default" : selectedOrgId)); return o ? orgFullLabel(o) : undefined; })()}
                  value={
                    selectedOrgId === "__NEW__"
                      ? activeOrganizationId || organizations[0]?.id || "default"
                      : selectedOrgId
                  }
                  onChange={(e) => {
                    const nextOrgId = e.target.value;
                    const found = organizations.find(
                      (o) => (o.id || "default") === nextOrgId
                    );
                    if (found) {
                      setSelectedOrgId(nextOrgId);
                      populateOrgForm(found);
                      setOrgErrorMsg("");
                      setOrgSavedMsg("");
                    }
                  }}
                  className="h-9 py-0 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 min-w-[200px] max-w-full sm:max-w-[340px] truncate"
                >
                  {organizations.map((org) => {
                    const orgId = org.id || "default";
                    return (
                      <option key={orgId} value={orgId} title={orgFullLabel(org)}>{orgShortLabel(org)}</option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>

          <DateTimeFormatSettingsCard
            value={{
              dateFormat: orgPortalTheme.dateFormat,
              timeFormat: orgPortalTheme.timeFormat,
            }}
            onChange={(next) =>
              setOrgPortalTheme((prev) => ({
                ...prev,
                dateFormat: next.dateFormat,
                timeFormat: next.timeFormat,
              }))
            }
            orgLabel={
              brandName ||
              organizations.find(
                (o) =>
                  (o.id || "default") ===
                  (selectedOrgId === "__NEW__"
                    ? activeOrganizationId
                    : selectedOrgId)
              )?.brandName ||
              "this organization"
            }
            showSaveButton={true}
            onSave={handleSaveDateTimeFormatOnly}
            saving={savingOrg}
            savedMessage={orgSavedMsg}
            errorMessage={orgErrorMsg}
          />
        </div>
      )}

      {/* TAB 2: MULTI-USER ACCOUNTS & EMPLOYEE EMAIL INVITES */}
      {activeTab === "users" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-w-0">
          {/* Left: Invite / Add User Form */}
          <div className="lg:col-span-5 min-w-0 space-y-4">
            <form
              onSubmit={handleCreateOrInviteUser}
              className="w-full min-w-0 bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 space-y-4"
            >
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>Invite Employee or Add Login User</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Invite staff by email so they can set their own password, or
                  create an account directly
                </p>
              </div>

              {userFormError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {userFormError}
                </div>
              )}

              <div className="min-w-0">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  Link to Existing Employee (Optional — for Employee Login)
                </label>
                <select
                  value={inviteEmployeeId}
                  onChange={(e) => setInviteEmployeeId(e.target.value)}
                  className="w-full min-w-0 max-w-full h-10 py-0 px-3 rounded-xl border border-slate-200 text-sm bg-white whitespace-nowrap truncate"
                >
                  <option value="">
                    — Standalone User (No Employee Link) —
                  </option>
                  {employees.map((emp) => (
                    <option
                      key={emp.id}
                      value={emp.id}
                      disabled={Boolean(emp.user)}
                    >
                      {emp.empCode} — {emp.name} ({emp.department})
                      {emp.user ? " (Already has login)" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-3 min-w-0">
                <div className="min-w-0">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="Employee / User Name"
                    className="w-full min-w-0 max-w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Assigned Role *
                  </label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value)}
                    className="w-full min-w-0 max-w-full h-10 py-0 px-3 rounded-xl border border-slate-200 text-sm bg-white font-semibold whitespace-nowrap truncate"
                  >
                    {(roles.length > 0
                      ? roles
                      : [
                          { roleName: "EMPLOYEE", label: "Employee" },
                          { roleName: "MANAGER", label: "Manager" },
                          { roleName: "ADMIN", label: "Administrator" },
                        ]
                    )
                      .filter((r) => isAdmin || r.roleName !== "ADMIN")
                      .map((r) => (
                        <option key={r.roleName} value={r.roleName}>
                          {r.label || r.roleName}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  Working Organization *
                </label>
                {inviteRole === "ADMIN" ? (
                  <div className="px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50/70 text-xs font-semibold text-indigo-900">
                    Administrator accounts automatically have unrestricted access to all organizations.
                  </div>
                ) : (
                  <>
                    <select
                      value={inviteOrgId}
                      title={(() => { const o = organizations.find((x) => (x.id || "default") === inviteOrgId); return o ? orgFullLabel(o) : undefined; })()}
                      onChange={(e) => setInviteOrgId(e.target.value)}
                      className="w-full min-w-0 max-w-full h-10 py-0 px-3 rounded-xl border border-slate-200 text-sm bg-white font-semibold whitespace-nowrap truncate"
                    >
                      {organizations.map((org) => {
                        const orgId = org.id || "default";
                        return (
                          <option key={orgId} value={orgId} title={orgFullLabel(org)}>{orgShortLabel(org)}</option>
                        );
                      })}
                    </select>
                    {organizations.length > 1 && (
                      <div className="mt-2 space-y-1.5">
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={inviteRestrictOrgs}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setInviteRestrictOrgs(checked);
                              if (
                                checked &&
                                inviteAllowedOrgIds.length === 0 &&
                                inviteOrgId
                              ) {
                                setInviteAllowedOrgIds([inviteOrgId]);
                              }
                            }}
                            className="rounded border-slate-300 text-indigo-600"
                          />
                          <span>
                            Assign multiple organizations (enables organization switcher)
                          </span>
                        </label>
                        {inviteRestrictOrgs ? (
                          <div className="flex flex-wrap gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70">
                            {organizations.map((org) => {
                              const orgId = org.id || "default";
                              const checked =
                                inviteAllowedOrgIds.includes(orgId) ||
                                orgId === inviteOrgId;
                              return (
                                <label
                                  key={orgId}
                                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={orgId === inviteOrgId}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        setInviteAllowedOrgIds((prev) =>
                                          Array.from(new Set([...prev, orgId]))
                                        );
                                      } else {
                                        setInviteAllowedOrgIds((prev) =>
                                          prev.filter((id) => id !== orgId)
                                        );
                                      }
                                    }}
                                    className="rounded border-slate-300 text-indigo-600"
                                  />
                                  <span>{org.brandName}</span>
                                </label>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-500">
                            Single-org access: locked to the selected Primary Working Organization (switcher disabled).
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  Login Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="employee@company.com"
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              {/* Password Setup Method */}
              <div className="min-w-0">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Password Setup Method
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setInviteMode("INVITE")}
                    className={`min-w-0 p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      inviteMode === "INVITE"
                        ? "border-indigo-600 bg-indigo-50/70 text-indigo-900"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>Invite via Email</span>
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      User clicks link & sets own password
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setInviteMode("PASSWORD")}
                    className={`min-w-0 p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      inviteMode === "PASSWORD"
                        ? "border-indigo-600 bg-indigo-50/70 text-indigo-900"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>Set Password Now</span>
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      Activate immediately with password
                    </div>
                  </button>
                </div>
              </div>

              {inviteMode === "PASSWORD" && (
                <div className="min-w-0">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Initial Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={directPassword}
                    onChange={(e) => setDirectPassword(e.target.value)}
                    placeholder="Minimum 4 characters"
                    className="w-full min-w-0 max-w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={savingUser}
                className="w-full h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                {inviteMode === "INVITE" ? (
                  <>
                    <Send className="w-4 h-4" />
                    <span>
                      {savingUser
                        ? "Generating Invite..."
                        : "Send Email Invite Link"}
                    </span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    <span>
                      {savingUser ? "Creating..." : "Create Active Account"}
                    </span>
                  </>
                )}
              </button>
            </form>

            {/* Latest Generated Invite Card */}
            {latestInviteResult && (
              <div className="bg-emerald-50/90 rounded-2xl border border-emerald-200 p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>
                        {latestInviteResult.emailSent
                          ? "Invitation Email Sent!"
                          : "Invitation Link Ready to Share!"}
                      </span>
                    </div>
                    <p className="text-xs text-emerald-900/80 mt-0.5">
                      For <b>{latestInviteResult.name}</b> (
                      {latestInviteResult.email}) • Role:{" "}
                      <b>{latestInviteResult.role}</b>
                    </p>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-white border border-emerald-200 font-mono text-[11px] text-slate-700 break-all">
                  {latestInviteResult.inviteUrl}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(latestInviteResult.inviteUrl)
                    }
                    className="h-8 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    {copiedUrl === latestInviteResult.inviteUrl ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>Copy Invite Link</span>
                      </>
                    )}
                  </button>

                  <a
                    href={latestInviteResult.mailtoUrl}
                    className="h-8 px-3 rounded-xl bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    <span>Open in Mail App</span>
                  </a>

                  <a
                    href={latestInviteResult.inviteUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="h-8 px-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>Open Set-Password Page</span>
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Right: Multi-User Directory */}
          <div className="lg:col-span-7 min-w-0 bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-4 sm:px-6 py-4 border-b border-slate-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-900 text-base">
                    Workspace Login Accounts (
                    {hasActiveUserFilters
                      ? `${filteredUsers.length} of ${users.length}`
                      : users.length}
                    )
                  </h3>
                  <p className="text-xs text-slate-500">
                    Admins, Managers & Employees who can sign in or have pending
                    email invites
                  </p>
                </div>
                {hasActiveUserFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setUserSearch("");
                      setUserRoleFilter("ALL");
                      setUserStatusFilter("ALL");
                      setUserOrgFilter("ALL");
                    }}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition"
                  >
                    <X className="w-3.5 h-3.5 shrink-0" />
                    <span>Clear Filters</span>
                  </button>
                )}
              </div>

              {/* Search & Role / Status / Organization Filter Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-[minmax(240px,1.6fr)_1fr_1fr_1fr] gap-2">
                <div className="relative min-w-0 sm:min-w-[240px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search by name or email..."
                    aria-label="Search users by name or email"
                    className="w-full min-w-0 sm:min-w-[240px] h-9 pl-8 pr-7 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  {userSearch && (
                    <button
                      type="button"
                      onClick={() => setUserSearch("")}
                      aria-label="Clear user search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  aria-label="Filter by Role"
                  value={userRoleFilter}
                  onChange={(e) => setUserRoleFilter(e.target.value)}
                  className="h-9 py-0 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 min-w-0 max-w-full truncate whitespace-nowrap cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">All Roles</option>
                  {availableUserFilterRoles.map((r) => (
                    <option key={r.roleName} value={r.roleName}>
                      {r.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by Status"
                  value={userStatusFilter}
                  onChange={(e) => setUserStatusFilter(e.target.value)}
                  className="h-9 py-0 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 min-w-0 max-w-full truncate whitespace-nowrap cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INVITED">INVITED</option>
                  <option value="DISABLED">DISABLED</option>
                </select>

                <select
                  aria-label="Filter by Organization"
                  value={userOrgFilter}
                  onChange={(e) => setUserOrgFilter(e.target.value)}
                  className="h-9 py-0 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 min-w-0 max-w-full truncate whitespace-nowrap cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">All Organizations</option>
                  {organizations.map((org) => {
                    const orgId = org.id || "default";
                    return (
                      <option
                        key={orgId}
                        value={orgId}
                        title={orgFullLabel(org)}
                      >
                        {orgShortLabel(org)}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {userActionError && (
              <div className="mx-4 sm:mx-6 mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {userActionError}
              </div>
            )}

            <div className="divide-y divide-slate-100">
              {filteredUsers.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <div className="text-sm font-semibold text-slate-700">
                    No matching user accounts
                  </div>
                  <p className="text-xs text-slate-500">
                    Try adjusting your search query or clearing the active
                    role, status, or organization filters.
                  </p>
                  {hasActiveUserFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserSearch("");
                        setUserRoleFilter("ALL");
                        setUserStatusFilter("ALL");
                        setUserOrgFilter("ALL");
                      }}
                      className="mt-1 h-8 px-3 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-xs font-semibold text-indigo-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset Filters</span>
                    </button>
                  )}
                </div>
              ) : (
                filteredUsers.map((u) => {
                const isSelf = user?.id === u.id;
                const userIsAdmin = u.role === "ADMIN";
                const primaryOrgId =
                  u.organizationId ||
                  u.employee?.organizationId ||
                  organizations.find((o) => o.isDefault)?.id ||
                  organizations[0]?.id ||
                  "";
                const assignedList = userIsAdmin
                  ? organizations.map((o) => o.id || "default")
                  : Array.from(
                      new Set(
                        (u.allowedOrgIds && u.allowedOrgIds.length > 0
                          ? [...(u.organizationId ? [u.organizationId] : []), ...u.allowedOrgIds]
                          : primaryOrgId
                          ? [primaryOrgId]
                          : []
                        ).filter((id) => organizations.some((o) => o.id === id))
                      )
                    );
                const isEditingOrgs = editingOrgsUserId === u.id;
                return (
                  <div
                    key={u.id}
                    className="p-4 sm:px-6 space-y-3 hover:bg-slate-50/60 transition-colors"
                  >
                    {/* Identity Header Row — full breathing room */}
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 break-words">
                          {u.name}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase whitespace-nowrap shrink-0 ${
                            u.status === "ACTIVE"
                              ? "bg-emerald-50 text-emerald-700"
                              : u.status === "INVITED" ||
                                u.status === "PENDING_VERIFICATION"
                              ? "bg-amber-50 text-amber-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {u.status}
                        </span>
                        {isSelf && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 whitespace-nowrap shrink-0">
                            You
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 break-all">
                        {u.email}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {userIsAdmin ? (
                          <span className="text-indigo-700 font-semibold inline-flex items-center gap-1">
                            <Building2 className="w-3 h-3 shrink-0" />
                            <span>All Organizations (Admin Global Access)</span>
                          </span>
                        ) : assignedList.length > 0 ? (
                          <>
                            <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                              <Building2 className="w-3 h-3 shrink-0" />
                              <span>
                                {assignedList.length > 1
                                  ? `${assignedList.length} Assigned Orgs (Can Switch):`
                                  : "Assigned Org (Single):"}
                              </span>
                            </span>
                            {assignedList.map((oid) => {
                              const orgObj = organizations.find(
                                (o) => o.id === oid
                              );
                              return (
                                <span
                                  key={oid}
                                  className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-700 whitespace-nowrap"
                                >
                                  {orgObj?.brandName || oid}
                                </span>
                              );
                            })}
                          </>
                        ) : null}
                      </div>
                      {u.employee && (
                        <div className="text-[11px] text-indigo-600 font-medium">
                          Linked Employee: {u.employee.empCode} •{" "}
                          {u.employee.department} ({u.employee.designation})
                        </div>
                      )}
                      {u.status === "INVITED" && u.inviteUrl && (
                        <div className="flex flex-wrap items-center gap-3 pt-0.5">
                          <button
                            type="button"
                            onClick={() => copyToClipboard(u.inviteUrl!)}
                            className="text-[11px] font-semibold text-indigo-600 hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <Copy className="w-3 h-3 shrink-0" />
                            <span>
                              {copiedUrl === u.inviteUrl
                                ? "Invite Link Copied!"
                                : "Copy Invite Link"}
                            </span>
                          </button>
                          <a
                            href={u.inviteUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[11px] font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span>Set Password Link</span>
                          </a>
                        </div>
                      )}
                    </div>

                    {/* Control Bar — uniform height & balanced alignment */}
                    <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-100">
                      {userIsAdmin ? (
                        <span className="h-8 px-2.5 rounded-lg border border-indigo-200 bg-indigo-50 text-xs font-semibold text-indigo-800 inline-flex items-center whitespace-nowrap shrink-0">
                          All Organizations
                        </span>
                      ) : (
                        <>
                          <select
                            title={(() => { const o = organizations.find((x) => (x.id || "default") === (u.organizationId || u.employee?.organizationId || "")); return o ? orgFullLabel(o) : "Primary Assigned Organization"; })()}
                            value={
                              u.organizationId ||
                              u.employee?.organizationId ||
                              ""
                            }
                            onChange={(e) =>
                              handleChangeUserOrganization(u.id, e.target.value)
                            }
                            className="h-9 py-0 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-white w-auto min-w-[160px] max-w-[220px] truncate cursor-pointer"
                          >
                            <option value="">Default Organization</option>
                            {organizations.map((org) => {
                              const orgId = org.id || "default";
                              return (
                                <option key={orgId} value={orgId} title={orgFullLabel(org)}>{orgShortLabel(org)}</option>
                              );
                            })}
                          </select>

                          {organizations.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                if (isEditingOrgs) {
                                  setEditingOrgsUserId(null);
                                } else {
                                  setEditingOrgsUserId(u.id);
                                  setEditingAllowedOrgIds(
                                    assignedList.length > 0
                                      ? assignedList
                                      : primaryOrgId
                                      ? [primaryOrgId]
                                      : []
                                  );
                                }
                              }}
                              title="Assign single or multiple organizations to this account"
                              className={`h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition ${
                                isEditingOrgs
                                  ? "border-indigo-600 bg-indigo-50 text-indigo-800"
                                  : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                              }`}
                            >
                              <Building2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                              <span>Orgs ({assignedList.length || 1})</span>
                            </button>
                          )}
                        </>
                      )}

                      <select
                        title="Account Role"
                        value={u.role}
                        disabled={isSelf && u.role === "ADMIN"}
                        onChange={(e) =>
                          handleChangeUserRole(u.id, e.target.value)
                        }
                        className="h-9 py-0 px-2.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-800 bg-white w-auto min-w-[125px] truncate cursor-pointer"
                      >
                        {(roles.length > 0
                          ? roles
                          : [
                              { roleName: "ADMIN", label: "Administrator" },
                              { roleName: "MANAGER", label: "Manager" },
                              { roleName: "EMPLOYEE", label: "Employee" },
                            ]
                        )
                          .filter((r) => isAdmin || r.roleName !== "ADMIN")
                          .map((r) => (
                            <option key={r.roleName} value={r.roleName}>
                              {r.roleName}
                            </option>
                          ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => handleResendInvite(u)}
                        title="Send / Reset Password Invite Link"
                        className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span>Invite Link</span>
                      </button>

                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleUserStatus(u)}
                            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-600 inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer transition"
                          >
                            {u.status === "DISABLED" ? "Enable" : "Disable"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            title="Delete Account"
                            className="ml-auto h-8 w-8 rounded-lg border border-transparent hover:border-rose-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center shrink-0 cursor-pointer transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>

                    {isEditingOrgs && !userIsAdmin && (
                      <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/50 space-y-2.5">
                        <div className="text-[11px] font-semibold text-indigo-950">
                          Assign Organizations for {u.name} ({u.role}): check 1 org to lock switcher, or multiple orgs to allow switching between them.
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {organizations.map((org) => {
                            const oid = org.id || "default";
                            const checked = editingAllowedOrgIds.includes(oid);
                            return (
                              <label
                                key={oid}
                                className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-semibold whitespace-nowrap cursor-pointer ${
                                  checked
                                    ? "bg-indigo-600 text-white border-indigo-600"
                                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setEditingAllowedOrgIds((prev) =>
                                        Array.from(new Set([...prev, oid]))
                                      );
                                    } else {
                                      setEditingAllowedOrgIds((prev) =>
                                        prev.filter((x) => x !== oid)
                                      );
                                    }
                                  }}
                                  className="rounded border-slate-300"
                                />
                                <span>{org.brandName}</span>
                              </label>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={
                              savingUserOrgs || editingAllowedOrgIds.length === 0
                            }
                            onClick={() =>
                              handleSaveUserAllowedOrgs(u.id, editingAllowedOrgIds)
                            }
                            className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center whitespace-nowrap cursor-pointer"
                          >
                            {savingUserOrgs ? "Saving..." : "Save Assigned Orgs"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingOrgsUserId(null)}
                            className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center whitespace-nowrap cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              }))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ROLE MODULE & SUB-MODULE ACCESS MATRIX */}
      {activeTab === "module-access" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 space-y-6">
          {/* Role Selector & Create Custom Role */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-5">
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Select Role to Configure Module & Sub-Module Access
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {roles.map((r) => {
                  const active = selectedRoleCode === r.roleName;
                  return (
                    <button
                      key={r.roleName}
                      type="button"
                      onClick={() => handleSelectRole(r.roleName)}
                      className={`h-9 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                        active
                          ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span>{r.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded leading-none ${
                          active
                            ? "bg-white/20 text-white"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {r.roleName}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <form
              onSubmit={handleCreateCustomRole}
              className="flex flex-wrap items-center gap-2 w-full lg:w-auto shrink-0"
            >
              <input
                type="text"
                value={newRoleLabel}
                onChange={(e) => setNewRoleLabel(e.target.value)}
                placeholder="New Role (e.g. HR Executive)"
                className="h-9 px-3 rounded-xl border border-slate-200 text-xs w-full sm:w-48"
              />
              <button
                type="submit"
                disabled={creatingRole || !newRoleLabel.trim()}
                className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Add Role</span>
              </button>
              {selectedRoleObj && !selectedRoleObj.isSystem && (
                <button
                  type="button"
                  onClick={() => handleDeleteCustomRole(selectedRoleCode)}
                  className="h-9 px-3 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Delete Role
                </button>
              )}
            </form>
          </div>

          {roleErrorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {roleErrorMsg}
            </div>
          )}

          {roleSavedMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{roleSavedMsg}</span>
            </div>
          )}

          {isFullAccessRole(selectedRoleCode) ? (
            <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-900 font-medium space-y-1.5">
              {selectedRoleCode === "ADMIN" ? (
                <p>
                  <b>Administrator (`ADMIN`)</b> is a protected system super-role
                  and permanently retains full <b>Read &amp; Write</b> access to
                  all modules and sub-modules so you can never lock yourself out.
                  Select <b>Employee</b> or create a custom role above to
                  customize limited module/sub-module access.
                </p>
              ) : (
                <p>
                  <b>Manager (`MANAGER`)</b> has full workspace access across all
                  modules and sub-modules by default. Its profile field visibility
                  can still be customized in{" "}
                  <button
                    type="button"
                    onClick={() => handleTabSwitch("profile-access")}
                    className="font-bold underline text-indigo-700 hover:text-indigo-900 cursor-pointer"
                  >
                    Profile Field Access
                  </button>
                  . Select <b>Employee</b> or create a custom role above to
                  configure limited module access.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-indigo-50/50 p-3.5 rounded-2xl border border-indigo-200/80">
                <div className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    id="role-contract-flag"
                    type="checkbox"
                    checked={draftIsContractBased}
                    onChange={(e) => setDraftIsContractBased(e.target.checked)}
                    className="w-4 h-4 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <label
                    htmlFor="role-contract-flag"
                    className="font-bold text-indigo-950 cursor-pointer flex items-center gap-1.5"
                  >
                    <span>Contract-Based Role (Show &ldquo;Salary (from the contract)&rdquo; for members with this role)</span>
                    <InfoTooltip
                      content="When checked, users assigned to this role are compensated & taxed strictly from the 'Salary (from the contract)' block. Otherwise, Salary & TDS are counted strictly from 'Salary & Tax Deduction — Monthly Salary Breakdown'."
                    />
                  </label>
                </div>
                {draftIsContractBased && (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                    Contract Compensation Active
                  </span>
                )}
              </div>

              {/* Role Data Visibility Scope Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-indigo-50/60 p-3.5 rounded-2xl border border-indigo-200/80">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>Role Data Visibility Scope — Own Data vs Everyone&apos;s Data</span>
                    <InfoTooltip content="Choose whether this role only sees and manages its own records (like Employee), or sees everyone's records inside its assigned organization(s) (like Admin, Manager, or an Auditor)." />
                  </div>
                  <p className="text-[11px] text-indigo-800/80">
                    Switching scope updates existing Read / Write permissions below automatically, and you can still fine-tune individual modules.
                  </p>
                </div>
                <div className="inline-flex flex-wrap rounded-xl bg-white p-1 border border-indigo-200 shadow-2xs gap-1 max-w-full w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => handleSwitchRoleDataScope("OWN")}
                    className={`min-h-8 py-1 px-3 rounded-lg text-xs font-semibold inline-flex items-center text-left sm:whitespace-nowrap max-w-full transition cursor-pointer ${
                      draftDataScope === "OWN"
                        ? "bg-indigo-600 text-white shadow-2xs"
                        : "text-slate-600 hover:bg-indigo-50"
                    }`}
                  >
                    Own Data Only
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchRoleDataScope("ALL")}
                    className={`min-h-8 py-1 px-3 rounded-lg text-xs font-semibold inline-flex items-center text-left sm:whitespace-nowrap max-w-full transition cursor-pointer ${
                      draftDataScope === "ALL"
                        ? "bg-indigo-600 text-white shadow-2xs"
                        : "text-slate-600 hover:bg-indigo-50"
                    }`}
                  >
                    Everyone&apos;s Data in Assigned Org
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80">
              <div className="text-xs text-slate-600">
                Check the modules &amp; sub-modules that{" "}
                <b className="text-slate-900">{selectedRoleCode}</b> can see,
                and pick <b>Own Data</b> or <b>All Data</b> with Read / Request / Write permissions.
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDraftDataScope("ALL");
                    setDraftModuleAccess(buildAllModuleAccess("WRITE_ALL"));
                  }}
                  className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-emerald-50 text-xs font-semibold text-emerald-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                >
                  All: Write (All Data)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftDataScope("OWN");
                    setDraftModuleAccess(buildAllModuleAccess("WRITE"));
                  }}
                  className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-teal-50 text-xs font-semibold text-teal-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                >
                  All: Write (Own Data)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftDataScope("ALL");
                    setDraftModuleAccess(buildAllModuleAccess("READ_ALL"));
                  }}
                  className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-sky-50 text-xs font-semibold text-sky-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                >
                  All: Read (All Data)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftDataScope("OWN");
                    setDraftModuleAccess(buildAllModuleAccess("READ"));
                  }}
                  className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-amber-50 text-xs font-semibold text-amber-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                >
                  All: Read (Own Data)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftDataScope("OWN");
                    setDraftModuleAccess(buildAllModuleAccess("REQUEST"));
                  }}
                  className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-indigo-50 text-xs font-semibold text-indigo-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                >
                  All: Request (Own)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraftModuleAccess(buildAllModuleAccess("NONE"))
                  }
                  className="h-8 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 text-xs font-semibold text-rose-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Uncheck All
                </button>
              </div>
            </div>
            </div>
          )}

          {/* Access Level Legend */}
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-slate-600">
            <span>
              <b className="text-amber-700">Read (Own):</b> View own records only — no request, add, edit, or delete.
            </span>
            <span>
              <b className="text-sky-700">Read (All):</b> View everyone&apos;s data in assigned org(s) — strictly read-only, no create/edit/delete.
            </span>
            <span>
              <b className="text-indigo-700">Request:</b> View own records + submit requests — no direct edits or deletes.
            </span>
            <span>
              <b className="text-teal-700">Write (Own):</b> Create/update/request own records only.
            </span>
            <span>
              <b className="text-emerald-700">Write (All):</b> View, create, import, export, edit &amp; delete everyone&apos;s data in assigned org(s).
            </span>
          </div>

          {/* Modules & Sub-Modules Matrix */}
          <div className="space-y-3">
            {MODULE_REGISTRY.map((mod) => {
              const modLevel = isFullAccessRole(selectedRoleCode)
                ? "WRITE_ALL"
                : draftModuleAccess[mod.id] || "NONE";
              const isChecked = modLevel !== "NONE";
              const subIds = mod.subItems?.map((s) => s.id) || [];
              const isExpanded = expandedModules[mod.id] ?? false;

              return (
                <div
                  key={mod.id}
                  className={`rounded-2xl border transition ${
                    isChecked
                      ? "border-slate-300 bg-white"
                      : "border-slate-200/70 bg-slate-50/60"
                  }`}
                >
                  {/* Module Row */}
                  <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={isFullAccessRole(selectedRoleCode)}
                        onClick={() => toggleModuleCheckbox(mod.id, subIds)}
                        className="flex items-center gap-2.5 text-left cursor-pointer disabled:cursor-default"
                      >
                        {isChecked ? (
                          <CheckSquare className="w-5 h-5 text-indigo-600 shrink-0" />
                        ) : (
                          <Square className="w-5 h-5 text-slate-300 shrink-0" />
                        )}
                        <div>
                          <div className="text-sm font-bold text-slate-900">
                            {mod.label}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {mod.subItems
                              ? `${mod.subItems.length} sub-modules`
                              : "Standalone module"}
                          </div>
                        </div>
                      </button>

                      {mod.subItems && mod.subItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedModules((prev) => ({
                              ...prev,
                              [mod.id]: !isExpanded,
                            }))
                          }
                          className="h-7 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <span>
                            {isExpanded ? "Hide Sub-Modules" : "Sub-Modules"}
                          </span>
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                          )}
                        </button>
                      )}
                    </div>

                    {/* Access Level Pills */}
                    {isChecked ? (
                      <div className="inline-flex flex-wrap items-center rounded-xl bg-slate-100 p-1 gap-1">
                        {(
                          [
                            {
                              id: "READ",
                              label: "Read (Own)",
                              cls: "bg-amber-500 text-white shadow-2xs",
                            },
                            {
                              id: "READ_ALL",
                              label: "Read (All)",
                              cls: "bg-sky-600 text-white shadow-2xs",
                            },
                            {
                              id: "REQUEST",
                              label: "Request",
                              cls: "bg-indigo-600 text-white shadow-2xs",
                            },
                            {
                              id: "WRITE",
                              label: "Write (Own)",
                              cls: "bg-teal-600 text-white shadow-2xs",
                            },
                            {
                              id: "WRITE_ALL",
                              label: "Write (All)",
                              cls: "bg-emerald-600 text-white shadow-2xs",
                            },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={isFullAccessRole(selectedRoleCode)}
                            title={formatAccessLevelLabel(opt.id)}
                            onClick={() =>
                              setModuleLevel(mod.id, opt.id, subIds)
                            }
                            className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center whitespace-nowrap transition cursor-pointer disabled:cursor-default ${
                              modLevel === opt.id
                                ? opt.cls
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className="h-9 px-3 rounded-xl bg-slate-100 text-xs font-semibold text-slate-400 inline-flex items-center whitespace-nowrap shrink-0">
                        No Access (Hidden)
                      </span>
                    )}
                  </div>

                  {/* Sub-Modules Rows */}
                  {mod.subItems && mod.subItems.length > 0 && isExpanded && (
                    <div className="border-t border-slate-100 px-4 py-3 bg-slate-50/50 grid grid-cols-1 gap-2.5">
                      {mod.subItems.map((sub) => {
                        const subKey = `${mod.id}:${sub.id}`;
                        const subLevel: AccessLevel = isFullAccessRole(
                          selectedRoleCode
                        )
                          ? "WRITE_ALL"
                          : !isChecked
                          ? "NONE"
                          : draftModuleAccess[subKey] || "NONE";
                        const subChecked = subLevel !== "NONE";

                        return (
                          <div
                            key={sub.id}
                            className={`px-3.5 py-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                              subChecked
                                ? "bg-white border-slate-200"
                                : "bg-slate-100/60 border-slate-200/50 opacity-75"
                            }`}
                          >
                            <button
                              type="button"
                              disabled={isFullAccessRole(selectedRoleCode)}
                              onClick={() =>
                                toggleSubModuleCheckbox(mod.id, sub.id)
                              }
                              className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer disabled:cursor-default"
                            >
                              {subChecked ? (
                                <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-300 shrink-0" />
                              )}
                              <span className="text-xs font-semibold text-slate-800 truncate">
                                {sub.label}
                              </span>
                            </button>

                            {subChecked ? (
                              <div className="inline-flex flex-wrap items-center rounded-lg bg-slate-100 p-0.5 gap-0.5 shrink-0">
                                {(
                                  [
                                    {
                                      id: "READ",
                                      label: "Read (Own)",
                                      cls: "bg-amber-500 text-white",
                                    },
                                    {
                                      id: "READ_ALL",
                                      label: "Read (All)",
                                      cls: "bg-sky-600 text-white",
                                    },
                                    {
                                      id: "REQUEST",
                                      label: "Request",
                                      cls: "bg-indigo-600 text-white",
                                    },
                                    {
                                      id: "WRITE",
                                      label: "Write (Own)",
                                      cls: "bg-teal-600 text-white",
                                    },
                                    {
                                      id: "WRITE_ALL",
                                      label: "Write (All)",
                                      cls: "bg-emerald-600 text-white",
                                    },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    disabled={isFullAccessRole(selectedRoleCode)}
                                    title={formatAccessLevelLabel(opt.id)}
                                    onClick={() =>
                                      setSubModuleLevel(mod.id, sub.id, opt.id)
                                    }
                                    className={`h-7 px-2 rounded-md text-[11px] font-semibold inline-flex items-center whitespace-nowrap cursor-pointer ${
                                      subLevel === opt.id
                                        ? opt.cls
                                        : "text-slate-600 hover:text-slate-900"
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <span className="h-7 px-2.5 rounded-md bg-slate-200/70 text-[10px] font-medium text-slate-500 inline-flex items-center whitespace-nowrap shrink-0">
                                Hidden
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              Only <b>Admin</b> and <b>Manager</b> can modify role permissions.
            </div>
            <button
              type="button"
              disabled={savingRole || isFullAccessRole(selectedRoleCode)}
              onClick={handleSaveRolePermissions}
              className="min-h-10 py-2 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 sm:whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>
                {savingRole
                  ? "Saving Access..."
                  : `Save Module Access for ${selectedRoleCode}`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 4: EMPLOYEE LOGIN PROFILE ACCESS (14 SECTIONS) */}
      {activeTab === "profile-access" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-5">
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Select Role — Configure What They Can See or Edit on Their
                Employee Profile (Admin & Manager Only)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {roles.map((r) => {
                  const active = selectedRoleCode === r.roleName;
                  return (
                    <button
                      key={r.roleName}
                      type="button"
                      onClick={() => handleSelectRole(r.roleName)}
                      className={`h-9 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                        active
                          ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span>{r.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded leading-none ${
                          active
                            ? "bg-white/20 text-white"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {r.roleName}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <Link
              href={`/my-profile?previewRole=${encodeURIComponent(
                selectedRoleCode
              )}`}
              className="h-9 px-3.5 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 w-fit"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>Preview Profile as {selectedRoleCode}</span>
            </Link>
          </div>

          {roleErrorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {roleErrorMsg}
            </div>
          )}

          {roleSavedMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{roleSavedMsg}</span>
            </div>
          )}

          {selectedRoleCode === "ADMIN" ? (
            <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-900 font-medium">
              <b>Administrator (`ADMIN`)</b> always has full <b>Read & Write</b>{" "}
              access across all 14 Employee Profile sections &amp; fields. Select{" "}
              <b>Employee</b>, <b>Manager</b>, or a custom role above to control
              which sections and individual fields they can view or edit when logged in!
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80">
              <div className="text-xs text-slate-600">
                Control all <b>14 Employee Profile sections &amp; individual fields</b> for{" "}
                <b className="text-slate-900">{selectedRoleCode}</b>: uncheck to
                hide completely, choose <b>Read Only</b> vs <b>Read & Write</b>,
                or expand <b>Fields</b> to customize per-field visibility.
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setDraftProfileAccess(
                      getDefaultRolePermissions("EMPLOYEE").profileAccess
                    )
                  }
                  className="h-8 px-3 rounded-lg bg-white border border-slate-200 hover:bg-indigo-50 text-xs font-semibold text-indigo-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Recommended Self-Service
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraftProfileAccess(buildAllProfileAccess("READ"))
                  }
                  className="h-8 px-3 rounded-lg bg-white border border-slate-200 hover:bg-amber-50 text-xs font-semibold text-amber-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                >
                  All Read Only
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraftProfileAccess(buildAllProfileAccess("WRITE"))
                  }
                  className="h-8 px-3 rounded-lg bg-white border border-slate-200 hover:bg-emerald-50 text-xs font-semibold text-emerald-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                >
                  All Read & Write
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraftProfileAccess(buildAllProfileAccess("HIDDEN"))
                  }
                  className="h-8 px-3 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 text-xs font-semibold text-rose-700 inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Hide All
                </button>
              </div>
            </div>
          )}

          {/* Exact 14 Employee Profile Sections + Field-Level Overrides List */}
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
            {EMPLOYEE_PROFILE_SECTIONS.map((sec) => {
              const level: ProfileSectionAccess =
                selectedRoleCode === "ADMIN"
                  ? "WRITE"
                  : draftProfileAccess[sec.key] || "READ";
              const isVisible = level !== "HIDDEN";
              const isExpanded = Boolean(expandedProfileSections[sec.key]);
              const customFieldCount =
                selectedRoleCode === "ADMIN"
                  ? 0
                  : sec.fieldDefs.filter((f) => {
                      const eff = getProfileFieldAccess(
                        draftProfileAccess,
                        sec.key,
                        f.key,
                        selectedRoleCode
                      );
                      return eff !== level;
                    }).length;

              return (
                <div
                  key={sec.key}
                  className={`transition ${
                    isVisible ? "bg-white" : "bg-slate-50/80"
                  }`}
                >
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        disabled={selectedRoleCode === "ADMIN"}
                        onClick={() => toggleProfileSectionCheckbox(sec.key)}
                        className="flex items-start gap-3 text-left cursor-pointer disabled:cursor-default"
                      >
                        {isVisible ? (
                          <CheckSquare className="w-5 h-5 text-indigo-600 mt-0.5 shrink-0" />
                        ) : (
                          <Square className="w-5 h-5 text-slate-300 mt-0.5 shrink-0" />
                        )}
                        <div>
                          <div className="text-sm font-bold text-slate-900 flex flex-wrap items-center gap-2">
                            <span>{sec.title}</span>
                            {customFieldCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                Custom Fields ({customFieldCount})
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {sec.subtitle}
                          </div>
                        </div>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 pl-8 sm:pl-0">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedProfileSections((prev) => ({
                            ...prev,
                            [sec.key]: !prev[sec.key],
                          }))
                        }
                        className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        )}
                        <span>Fields ({sec.fieldDefs.length})</span>
                      </button>

                      {isVisible ? (
                        <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={selectedRoleCode === "ADMIN"}
                            onClick={() =>
                              setProfileSectionLevel(sec.key, "READ")
                            }
                            className={`h-7 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap transition cursor-pointer disabled:cursor-default ${
                              level === "READ"
                                ? "bg-amber-500 text-white shadow-2xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            <Eye className="w-3.5 h-3.5 shrink-0" />
                            <span>Read Only</span>
                          </button>
                          <button
                            type="button"
                            disabled={selectedRoleCode === "ADMIN"}
                            onClick={() =>
                              setProfileSectionLevel(sec.key, "WRITE")
                            }
                            className={`h-7 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap transition cursor-pointer disabled:cursor-default ${
                              level === "WRITE"
                                ? "bg-emerald-600 text-white shadow-2xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            <Check className="w-3.5 h-3.5 shrink-0" />
                            <span>Read & Write</span>
                          </button>
                        </div>
                      ) : (
                        <span className="h-9 px-3 rounded-xl bg-slate-200/70 text-slate-500 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
                          <EyeOff className="w-3.5 h-3.5 shrink-0" />
                          <span>Hidden on Profile</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-4 pb-4 pt-2 border-t border-slate-100 bg-slate-50/70 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>
                          Individual field visibility &amp; edit access inside{" "}
                          <b className="text-slate-700">{sec.title}</b>.
                          Unchecking hides the field on My Profile &amp; Employee Directory views.
                        </span>
                        {customFieldCount > 0 && selectedRoleCode !== "ADMIN" && (
                          <button
                            type="button"
                            onClick={() => setProfileSectionLevel(sec.key, level)}
                            className="text-indigo-700 font-semibold hover:underline cursor-pointer"
                          >
                            Reset {customFieldCount} override{customFieldCount === 1 ? "" : "s"} to section default
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {sec.fieldDefs.map((f) => {
                          const fieldLevel = getProfileFieldAccess(
                            draftProfileAccess,
                            sec.key,
                            f.key,
                            selectedRoleCode
                          );
                          const fieldVisible = fieldLevel !== "HIDDEN";
                          const isCustom =
                            selectedRoleCode !== "ADMIN" &&
                            fieldLevel !== level;

                          return (
                            <div
                              key={f.key}
                              className={`px-3 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                                fieldVisible
                                  ? "bg-white border-slate-200"
                                  : "bg-slate-100/70 border-slate-200/70"
                              }`}
                            >
                              <button
                                type="button"
                                disabled={selectedRoleCode === "ADMIN"}
                                onClick={() =>
                                  toggleProfileFieldCheckbox(sec.key, f.key)
                                }
                                className="flex items-center gap-2 text-left min-w-0 cursor-pointer disabled:cursor-default"
                              >
                                {fieldVisible ? (
                                  <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
                                ) : (
                                  <Square className="w-4 h-4 text-slate-300 shrink-0" />
                                )}
                                <span
                                  className={`text-xs font-medium truncate ${
                                    fieldVisible
                                      ? "text-slate-800"
                                      : "text-slate-400 line-through"
                                  }`}
                                >
                                  {f.label}
                                </span>
                                {isCustom && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9px] font-bold uppercase shrink-0">
                                    Custom
                                  </span>
                                )}
                              </button>

                              {fieldVisible ? (
                                <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={selectedRoleCode === "ADMIN"}
                                    onClick={() =>
                                      setProfileFieldLevel(
                                        sec.key,
                                        f.key,
                                        "READ"
                                      )
                                    }
                                    className={`h-6 px-2 rounded-md text-[10px] font-semibold inline-flex items-center whitespace-nowrap cursor-pointer disabled:cursor-default ${
                                      fieldLevel === "READ"
                                        ? "bg-amber-500 text-white"
                                        : "text-slate-600 hover:text-slate-900"
                                    }`}
                                  >
                                    Read
                                  </button>
                                  <button
                                    type="button"
                                    disabled={selectedRoleCode === "ADMIN"}
                                    onClick={() =>
                                      setProfileFieldLevel(
                                        sec.key,
                                        f.key,
                                        "WRITE"
                                      )
                                    }
                                    className={`h-6 px-2 rounded-md text-[10px] font-semibold inline-flex items-center whitespace-nowrap cursor-pointer disabled:cursor-default ${
                                      fieldLevel === "WRITE"
                                        ? "bg-emerald-600 text-white"
                                        : "text-slate-600 hover:text-slate-900"
                                    }`}
                                  >
                                    Write
                                  </button>
                                </div>
                              ) : (
                                <span className="h-7 px-2.5 rounded-md bg-slate-200/80 text-slate-500 text-[10px] font-semibold inline-flex items-center whitespace-nowrap shrink-0">
                                  Hidden
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              Only <b>Admin</b> and <b>Manager</b> roles are permitted to grant
              or update these 14 profile section &amp; field-level permissions.
            </div>
            <button
              type="button"
              disabled={savingRole || selectedRoleCode === "ADMIN"}
              onClick={handleSaveRolePermissions}
              className="min-h-10 py-2 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 sm:whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>
                {savingRole
                  ? "Saving Profile Access..."
                  : `Save Profile Access for ${selectedRoleCode}`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 5: DOCUMENTS, TDS CERTIFICATES & ORGANIZATION POLICIES ACCESS */}
      {activeTab === "documents-policies" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-5">
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Select Role — Configure Documents/NDA/TDS View & Download Access
                + Organization Policy Access
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {roles.map((r) => {
                  const active = selectedRoleCode === r.roleName;
                  return (
                    <button
                      key={r.roleName}
                      type="button"
                      onClick={() => handleSelectRole(r.roleName)}
                      className={`h-9 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer ${
                        active
                          ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span>{r.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded leading-none ${
                          active
                            ? "bg-white/20 text-white"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {r.roleName}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                href="/documents"
                className="h-9 px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <FolderLock className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>Open Documents & TDS Vault</span>
              </Link>
              <Link
                href="/policies"
                className="h-9 px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <BookOpenCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                <span>Open Policies Hub</span>
              </Link>
            </div>
          </div>

          {roleErrorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {roleErrorMsg}
            </div>
          )}

          {roleSavedMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{roleSavedMsg}</span>
            </div>
          )}

          {isFullAccessRole(selectedRoleCode) ? (
            <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-900 font-medium">
              <b>{selectedRoleCode}</b> always has full unrestricted View,
              Download, Upload, Approval & Policy Write access across the
              entire workspace. Select <b>EMPLOYEE</b> or a custom role above to
              configure granular View/Download & Policy rules!
            </div>
          ) : null}

          {/* SECTION A: ORGANIZATION POLICIES ACCESS */}
          <div className="p-5 rounded-2xl border border-slate-200 space-y-3 bg-slate-50/40">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <BookOpenCheck className="w-4 h-4 text-teal-600" />
                  <span>Organization Policies Hub Access</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Control whether role <b>{selectedRoleCode}</b> can view or
                  author company policies (any write by non-Admin/non-Manager
                  requires approval).
                </p>
              </div>
              <div className="inline-flex flex-wrap items-center rounded-xl bg-white border border-slate-200 p-1 gap-1 shrink-0">
                {(
                  [
                    { id: "HIDDEN", label: "Hidden" },
                    { id: "READ", label: "Read Only" },
                    { id: "WRITE", label: "Read & Write" },
                  ] as const
                ).map((opt) => {
                  const effVal: PolicyAccessLevel = isFullAccessRole(
                    selectedRoleCode
                  )
                    ? "WRITE"
                    : draftPolicyAccess;
                  const active = effVal === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isFullAccessRole(selectedRoleCode)}
                      onClick={() => setDraftPolicyAccess(opt.id)}
                      className={`h-7 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center whitespace-nowrap transition cursor-pointer disabled:cursor-default ${
                        active
                          ? opt.id === "HIDDEN"
                            ? "bg-slate-700 text-white"
                            : opt.id === "READ"
                            ? "bg-amber-500 text-white"
                            : "bg-emerald-600 text-white"
                          : "text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* SECTION B: DOCUMENTS, NDA & TDS VIEW / DOWNLOAD ACCESS */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FolderLock className="w-4 h-4 text-indigo-600" />
                  <span>
                    Documents, NDA & TDS Certificate View / Download Matrix
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Control who can see, who can upload, and which document
                  categories can be viewed vs downloaded by{" "}
                  <b>{selectedRoleCode}</b>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="min-h-8 py-1.5 inline-flex items-center gap-2 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 sm:whitespace-nowrap max-w-full cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isFullAccessRole(selectedRoleCode)}
                    checked={
                      isFullAccessRole(selectedRoleCode)
                        ? true
                        : draftDocumentAccess.canViewModule
                    }
                    onChange={(e) =>
                      setDraftDocumentAccess((prev) => ({
                        ...prev,
                        canViewModule: e.target.checked,
                      }))
                    }
                    className="rounded border-slate-300 shrink-0"
                  />
                  <span>Can Access Documents Module</span>
                </label>

                <label className="min-h-8 py-1.5 inline-flex items-center gap-2 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 sm:whitespace-nowrap max-w-full cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isFullAccessRole(selectedRoleCode)}
                    checked={
                      isFullAccessRole(selectedRoleCode)
                        ? true
                        : draftDocumentAccess.canUploadOwn
                    }
                    onChange={(e) =>
                      setDraftDocumentAccess((prev) => ({
                        ...prev,
                        canUploadOwn: e.target.checked,
                      }))
                    }
                    className="rounded border-slate-300 shrink-0"
                  />
                  <span>Can Upload Own Documents (Requires Approval)</span>
                </label>

                <label className="min-h-8 py-1.5 inline-flex items-center gap-2 px-3 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs font-semibold text-emerald-900 sm:whitespace-nowrap max-w-full cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isFullAccessRole(selectedRoleCode)}
                    checked={
                      isFullAccessRole(selectedRoleCode)
                        ? true
                        : draftDocumentAccess.canESign !== false
                    }
                    onChange={(e) =>
                      setDraftDocumentAccess((prev) => ({
                        ...prev,
                        canESign: e.target.checked,
                      }))
                    }
                    className="rounded border-emerald-300 text-emerald-600 shrink-0"
                  />
                  <span>Can E-Sign Assigned Documents (Vault)</span>
                </label>
              </div>
            </div>

            <div className="border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
              {DOCUMENT_CATEGORIES.map((cat) => {
                const perm = isFullAccessRole(selectedRoleCode)
                  ? { view: true, download: true }
                  : draftDocumentAccess.categories[cat.key] || {
                      view: false,
                      download: false,
                    };
                return (
                  <div
                    key={cat.key}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                  >
                    <div>
                      <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <span>{cat.label}</span>
                        {cat.adminUploadedPrimary && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold border border-indigo-200">
                            Uploaded by Admin / Finance
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {cat.description}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isFullAccessRole(selectedRoleCode)}
                        onClick={() => toggleDocumentCategoryView(cat.key)}
                        className={`h-8 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-default ${
                          perm.view
                            ? "border-indigo-200 bg-indigo-50 text-indigo-800"
                            : "border-slate-200 bg-slate-100 text-slate-400"
                        }`}
                      >
                        {perm.view ? (
                          <Eye className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{perm.view ? "Can See" : "Cannot See"}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isFullAccessRole(selectedRoleCode)}
                        onClick={() => toggleDocumentCategoryDownload(cat.key)}
                        className={`h-8 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-default ${
                          perm.download
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-rose-200 bg-rose-50/60 text-rose-700"
                        }`}
                      >
                        {perm.download ? (
                          <Download className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : (
                          <Lock className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        )}
                        <span>
                          {perm.download ? "Can Download" : "Download Locked"}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              disabled={savingRole || isFullAccessRole(selectedRoleCode)}
              onClick={handleSaveRolePermissions}
              className="min-h-10 py-2 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 sm:whitespace-nowrap cursor-pointer shadow-xs"
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>
                {savingRole
                  ? "Saving..."
                  : `Save Document & Policy Access for ${selectedRoleCode}`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 7: DOWNLOAD APPS (DESKTOP CHECK-IN & MOBILE PORTAL) */}
      {activeTab === "apps" && <DownloadAppsPanel embedded />}

      {/* Sticky Bottom Save / Discard Bar (Tab 1 & Tabs 4–6) */}
      {((activeTab === "organization" && isOrgDirty) ||
        (isRoleTab && isRoleDirty)) && (
        <div className="sticky bottom-3 z-20 rounded-2xl bg-white/95 backdrop-blur border border-indigo-200 shadow-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
            <span className="text-sm font-semibold text-slate-900">
              You have unsaved changes
            </span>
            <span className="hidden sm:inline text-xs text-slate-500 truncate">
              {activeTab === "organization"
                ? selectedOrgId === "__NEW__"
                  ? "New organization draft"
                  : brandName || "Organization profile"
                : `Role: ${selectedRoleCode}`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={savingOrg || savingRole}
              onClick={
                activeTab === "organization"
                  ? handleDiscardOrgChanges
                  : handleDiscardRoleChanges
              }
              className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 transition"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Discard</span>
            </button>
            <button
              type="button"
              disabled={savingOrg || savingRole}
              onClick={() => {
                if (activeTab === "organization") {
                  void handleSaveOrganization();
                } else {
                  void handleSaveRolePermissions();
                }
              }}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs transition"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              <span>
                {savingOrg || savingRole ? "Saving..." : "Save Changes"}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Unsaved-Changes Confirmation Guard Modal */}
      <ResponsiveModal
        open={pendingGuardAction !== null}
        onClose={() => setPendingGuardAction(null)}
        size="sm"
        title="Unsaved Changes"
        subtitle="Your edits have not been saved yet"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingGuardAction(null)}
              className="h-9 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer transition"
            >
              Keep Editing
            </button>
            <button
              type="button"
              onClick={handleConfirmDiscardAndSwitch}
              className="h-9 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer shadow-xs transition"
            >
              Discard &amp; Switch
            </button>
          </div>
        }
      >
        <div className="flex items-start gap-3 text-sm text-slate-600">
          <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <p className="leading-relaxed">
            You have unsaved changes in{" "}
            <b className="text-slate-900">
              {activeTab === "organization"
                ? selectedOrgId === "__NEW__"
                  ? "New Organization"
                  : brandName || "Organization Details"
                : `Role ${selectedRoleCode}`}
            </b>
            . Switching now will discard your unsaved edits.
          </p>
        </div>
      </ResponsiveModal>

      {/* Destructive Action Confirmation Modal */}
      <ResponsiveModal
        open={confirmDialog !== null}
        onClose={() => {
          if (!confirmBusy) setConfirmDialog(null);
        }}
        size="sm"
        title={
          confirmDialog?.kind === "delete-org"
            ? "Delete Organization"
            : confirmDialog?.kind === "delete-user"
            ? "Delete User Account"
            : "Delete Custom Role"
        }
        subtitle="This action cannot be undone"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={confirmBusy}
              onClick={() => setConfirmDialog(null)}
              className="h-9 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50 transition"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={confirmBusy}
              onClick={() => {
                if (!confirmDialog) return;
                if (confirmDialog.kind === "delete-org") {
                  void executeDeleteOrg(confirmDialog.org);
                } else if (confirmDialog.kind === "delete-user") {
                  void executeDeleteUser(confirmDialog.userRow);
                } else if (confirmDialog.kind === "delete-role") {
                  void executeDeleteCustomRole(confirmDialog.roleName);
                }
              }}
              className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>{confirmBusy ? "Deleting..." : "Confirm Delete"}</span>
            </button>
          </div>
        }
      >
        <div className="flex items-start gap-3 text-sm text-slate-600">
          <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="leading-relaxed">
            {confirmDialog?.kind === "delete-org" && (
              <p>
                Delete{" "}
                <b className="text-slate-900">
                  {confirmDialog.org.brandName} ({confirmDialog.org.companyName})
                </b>
                ? Any linked employees and users will be moved to your primary
                default organization.
              </p>
            )}
            {confirmDialog?.kind === "delete-user" && (
              <p>
                Delete the login account for{" "}
                <b className="text-slate-900">{confirmDialog.userRow.name}</b> (
                <span className="font-mono text-xs">
                  {confirmDialog.userRow.email}
                </span>
                )? They will immediately lose portal access.
              </p>
            )}
            {confirmDialog?.kind === "delete-role" && (
              <p>
                Delete custom role{" "}
                <b className="text-slate-900">{confirmDialog.roleName}</b>? Any
                users with this role will be reassigned to{" "}
                <b className="text-slate-900">EMPLOYEE</b>.
              </p>
            )}
          </div>
        </div>
      </ResponsiveModal>
    </div>
  );
}
