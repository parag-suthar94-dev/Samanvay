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
import InfoTooltip from "@/components/InfoTooltip";
import BrandTextColorEditor, {
  StyledBrandText,
} from "@/components/BrandTextColorEditor";
import DateTimeFormatSettingsCard from "@/components/DateTimeFormatSettingsCard";
import {
  DEFAULT_DATE_FORMAT,
  DEFAULT_TIME_FORMAT,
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
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Shield,
  Square,
  Star,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";

export type SettingsTabId =
  | "organization"
  | "datetime"
  | "users"
  | "module-access"
  | "profile-access"
  | "documents-policies";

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
  const [orgPayslipConfig, setOrgPayslipConfig] = useState<PayslipConfig>(
    DEFAULT_PAYSLIP_CONFIG
  );
  const [orgPortalTheme, setOrgPortalTheme] = useState<PortalThemeConfig>(
    DEFAULT_PORTAL_THEME
  );
  const [savingOrg, setSavingOrg] = useState(false);
  const [orgSavedMsg, setOrgSavedMsg] = useState("");
  const [orgErrorMsg, setOrgErrorMsg] = useState("");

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
  const [newRoleLabel, setNewRoleLabel] = useState("");
  const [creatingRole, setCreatingRole] = useState(false);

  const populateOrgForm = useCallback((org: OrganizationInfo) => {
    setBrandName(org.brandName || "Samanvay");
    setCompanyName(org.companyName || "");
    setCompanyTagline(org.companyTagline || "");
    setCompanyAddress(org.companyAddress || "");
    setCompanyLogo(org.companyLogo || null);
    setCompanyEmail(org.companyEmail || "");
    setCompanyPhone(org.companyPhone || "");
    setCompanyWebsite(org.companyWebsite || "");
    setCompanyTaxId(org.companyTaxId || "");
    setOrgPayslipConfig(org.payslipConfig || DEFAULT_PAYSLIP_CONFIG);
    setOrgPortalTheme(parsePortalThemeConfig(org.portalTheme));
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
      setDraftModuleAccess(found.moduleAccess);
      setDraftProfileAccess(found.profileAccess);
      setDraftDocumentAccess(
        found.documentAccess || getDefaultDocumentAccess(selectedRoleCode)
      );
      setDraftPolicyAccess(
        found.policyAccess ||
          (isFullAccessRole(selectedRoleCode) ? "WRITE" : "READ")
      );
      setDraftIsContractBased(Boolean(found.isContractBased));
      setDraftDataScope(
        found.dataScope ||
          (hasAnyAllDataAccess(found.moduleAccess, selectedRoleCode)
            ? "ALL"
            : "OWN")
      );
    } else {
      const def = getDefaultRolePermissions(selectedRoleCode);
      setDraftModuleAccess(def.moduleAccess);
      setDraftProfileAccess(def.profileAccess);
      setDraftDocumentAccess(def.documentAccess);
      setDraftPolicyAccess(def.policyAccess);
      setDraftIsContractBased(false);
      setDraftDataScope(isFullAccessRole(selectedRoleCode) ? "ALL" : "OWN");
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

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      setCompanyLogo(dataUrl);
    } catch {
      alert("Could not read logo image file.");
    }
  }

  async function handleFaviconUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      setOrgPayslipConfig((prev) => ({
        ...prev,
        faviconSource: "CUSTOM",
        customFaviconUrl: dataUrl,
      }));
    } catch {
      alert("Could not read favicon image file.");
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
  }

  function handleStartCreateOrg() {
    if (!isAdmin) return;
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
    setOrgPayslipConfig(DEFAULT_PAYSLIP_CONFIG);
    const activeOrgForClone = organizations.find(
      (o) => o.id === activeOrganizationId
    );
    setOrgPortalTheme(
      cloneFromCurrent && activeOrgForClone?.portalTheme
        ? parsePortalThemeConfig(activeOrgForClone.portalTheme)
        : DEFAULT_PORTAL_THEME
    );
    setOrgSavedMsg("");
    setOrgErrorMsg("");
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
      setTimeout(() => setOrgSavedMsg(""), 4000);
    } catch {
      setOrgErrorMsg("Network error while duplicating organization.");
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
        return;
      }
      await loadAll(
        selectedOrgId === "__NEW__" ? orgId : selectedOrgId
      );
      await refreshSession();
      window.dispatchEvent(new Event("opspulse:session-refresh"));
      setOrgSavedMsg("Primary default organization updated!");
      setTimeout(() => setOrgSavedMsg(""), 3500);
    } catch {
      setOrgErrorMsg("Network error while updating default organization.");
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleDeleteOrg(org: OrganizationInfo) {
    if (!org.id || organizations.length <= 1) return;
    if (
      !confirm(
        `Delete "${org.brandName} (${org.companyName})"? Any linked employees and users will be moved to your primary default organization.`
      )
    ) {
      return;
    }
    setSavingOrg(true);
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
        return;
      }
      const nextActive = data.activeOrganizationId || "default";
      await loadAll(nextActive);
      await refreshSession();
      window.dispatchEvent(new Event("opspulse:session-refresh"));
      setOrgSavedMsg("Organization deleted and linked records reassigned.");
      setTimeout(() => setOrgSavedMsg(""), 4000);
    } catch {
      setOrgErrorMsg("Network error while deleting organization.");
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleSaveOrganization(e: React.FormEvent) {
    e.preventDefault();
    setSavingOrg(true);
    setOrgSavedMsg("");
    setOrgErrorMsg("");
    try {
      const isCreating = selectedOrgId === "__NEW__";
      if (isCreating && (!brandName.trim() || !companyName.trim())) {
        setOrgErrorMsg("Please enter both Brand Name and Company Name.");
        return;
      }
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
                companyTaxId,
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
                companyTaxId,
                payslipConfig: orgPayslipConfig,
                portalTheme: orgPortalTheme,
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setOrgErrorMsg(data.error || "Failed to save organization details.");
        return;
      }
      if (res.status === 202 || data.pendingApproval) {
        setOrgSavedMsg(
          data.message || "Organization update submitted for Admin approval."
        );
      } else {
        const nextEditId = data.organization?.id || selectedOrgId;
        setSelectedOrgId(nextEditId);
        await loadAll(nextEditId);
        await refreshSession();
        window.dispatchEvent(new Event("opspulse:session-refresh"));
        setOrgSavedMsg(
          isCreating
            ? "New organization created and set as active!"
            : "Organization details & logo saved across workspace!"
        );
      }
      setTimeout(() => setOrgSavedMsg(""), 4000);
    } catch {
      setOrgErrorMsg("Network error while saving organization details.");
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
      const nextPortalTheme = overrideValue
        ? {
            ...orgPortalTheme,
            dateFormat: overrideValue.dateFormat,
            timeFormat: overrideValue.timeFormat,
          }
        : orgPortalTheme;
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
        setOrgSavedMsg(
          data.message ||
            "Date & Time format update submitted for Admin/Manager approval."
        );
      } else {
        const nextEditId = data.organization?.id || targetOrgId;
        setSelectedOrgId(nextEditId);
        await loadAll(nextEditId);
        await refreshSession();
        window.dispatchEvent(new Event("opspulse:session-refresh"));
        setOrgSavedMsg("Date & Time format saved across workspace!");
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
      } else {
        setLatestInviteResult(null);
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
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: u.id, action: "RESEND_INVITE" }),
    });
    const data = await res.json();
    if (res.ok && data.inviteUrl) {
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
  }

  async function handleChangeUserOrganization(
    userId: string,
    nextOrgId: string
  ) {
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: userId, organizationId: nextOrgId || null }),
    });
    if (res.ok) {
      await loadAll();
      await refreshSession();
      window.dispatchEvent(new Event("opspulse:session-refresh"));
    } else {
      const d = await res.json();
      alert(d.error || "Could not update user organization");
    }
  }

  async function handleSaveUserAllowedOrgs(userId: string, orgIds: string[]) {
    const uniqueIds = Array.from(new Set(orgIds.filter(Boolean)));
    if (uniqueIds.length === 0) {
      alert("Select at least one organization for this user.");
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
      } else {
        const d = await res.json();
        alert(d.error || "Could not update assigned organizations");
      }
    } finally {
      setSavingUserOrgs(false);
    }
  }

  async function handleChangeUserRole(userId: string, newRole: string) {
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: userId, role: newRole }),
    });
    if (res.ok) {
      await loadAll();
      await refreshSession();
    } else {
      const d = await res.json();
      alert(d.error || "Could not change role");
    }
  }

  async function handleToggleUserStatus(u: UserAccountRow) {
    const nextStatus = u.status === "DISABLED" ? "ACTIVE" : "DISABLED";
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: u.id, status: nextStatus }),
    });
    if (res.ok) {
      await loadAll();
    } else {
      const d = await res.json();
      alert(d.error || "Could not update account status");
    }
  }

  async function handleDeleteUser(u: UserAccountRow) {
    if (!confirm(`Delete login account for ${u.name} (${u.email})?`)) return;
    const res = await fetch(`/api/users?id=${encodeURIComponent(u.id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await loadAll();
      await refreshSession();
    } else {
      const d = await res.json();
      alert(d.error || "Could not delete user");
    }
  }

  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text);
    setCopiedUrl(text);
    setTimeout(() => setCopiedUrl(""), 2500);
  }

  // Module RBAC helpers
  function handleSwitchRoleDataScope(nextScope: RoleDataScope) {
    if (selectedRoleCode === "ADMIN") return;
    setDraftDataScope(nextScope);
    setDraftModuleAccess((prev) =>
      convertModuleAccessDataScope(prev, nextScope)
    );
  }

  function toggleModuleCheckbox(modId: string, subIds: string[] = []) {
    if (selectedRoleCode === "ADMIN") return;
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
    if (selectedRoleCode === "ADMIN") return;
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
    if (selectedRoleCode === "ADMIN") return;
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
    if (selectedRoleCode === "ADMIN") return;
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
        setRoleSavedMsg(
          `Saved Module, Profile, Document & Policy permissions for role '${selectedRoleCode}'!`
        );
        await loadAll();
        await refreshSession();
        window.dispatchEvent(new Event("opspulse:session-refresh"));
        setTimeout(() => setRoleSavedMsg(""), 3500);
      } else {
        const d = await res.json();
        alert(d.error || "Could not save role permissions");
      }
    } finally {
      setSavingRole(false);
    }
  }

  async function handleCreateCustomRole(e: React.FormEvent) {
    e.preventDefault();
    if (!newRoleLabel.trim()) return;
    setCreatingRole(true);
    try {
      const res = await fetch("/api/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: newRoleLabel.trim(),
          cloneFrom: "EMPLOYEE",
        }),
      });
      const data = await res.json();
      if (res.ok && data.role) {
        setNewRoleLabel("");
        await loadAll();
        setSelectedRoleCode(data.role.roleName);
      } else {
        alert(data.error || "Could not create role");
      }
    } finally {
      setCreatingRole(false);
    }
  }

  async function handleDeleteCustomRole(roleName: string) {
    if (
      !confirm(
        `Delete custom role '${roleName}'? Any users with this role will be reassigned to EMPLOYEE.`
      )
    )
      return;
    const res = await fetch(
      `/api/roles?roleName=${encodeURIComponent(roleName)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setSelectedRoleCode("EMPLOYEE");
      await loadAll();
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
            set their own password, and control module & 13-section employee
            profile permissions per role
          </p>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-1.5 shadow-2xs flex flex-wrap gap-1.5">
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
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                if (
                  typeof window !== "undefined" &&
                  window.location.pathname === "/settings"
                ) {
                  const params = new URLSearchParams(window.location.search);
                  params.set("tab", tab.id);
                  window.history.replaceState(
                    null,
                    "",
                    `/settings?${params.toString()}`
                  );
                }
              }}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
                active
                  ? "bg-slate-900 text-white shadow-2xs"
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
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 space-y-4">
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
                      className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Duplicate Selected</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleStartCreateOrg}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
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
                        onClick={() => {
                          setSelectedOrgId(orgId);
                          populateOrgForm(org);
                          setOrgErrorMsg("");
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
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
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                        >
                          Switch Active
                        </button>
                      )}

                      {isAdmin && !org.isDefault && (
                        <button
                          type="button"
                          disabled={savingOrg}
                          onClick={() => handleSetDefaultOrg(orgId)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-amber-50 hover:border-amber-200 cursor-pointer"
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
                          className="ml-auto p-1.5 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100 disabled:opacity-35 disabled:cursor-not-allowed text-rose-700 cursor-pointer"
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
            className="bg-white rounded-2xl border border-slate-200/80 p-6 sm:p-7 space-y-6"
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
              <div className="flex flex-wrap items-center gap-3">
                {selectedOrgId === "__NEW__" ? (
                  <button
                    type="button"
                    onClick={() => loadAll(activeOrganizationId)}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel New Org
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleResetSamanvayBranding}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-teal-600" />
                    <span>Use Samanvay Default Branding</span>
                  </button>
                )}
                <Link
                  href="/salary-slips?tab=configuration"
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
                >
                  <span>Customize Payslip Layout & Logo Position</span>
                  <ExternalLink className="w-3.5 h-3.5" />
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
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row items-start sm:items-center gap-5">
            <div className="w-24 h-24 rounded-2xl bg-white border border-slate-200 flex items-center justify-center p-2 shrink-0 overflow-hidden shadow-2xs relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={companyLogo || "/brand/samanvay-icon.png"}
                alt={companyLogo ? "Company Logo" : "Samanvay Default Logo"}
                className="max-h-full max-w-full object-contain"
              />
            </div>
            <div className="space-y-2 flex-1">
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
                <label className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition">
                  <ImagePlus className="w-3.5 h-3.5" />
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
                    className="px-3 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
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
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition ${
                    orgPayslipConfig.faviconSource !== "CUSTOM"
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  Same as Organization Logo
                </button>
                <label className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition">
                  <ImagePlus className="w-3.5 h-3.5" />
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
                    className="px-3 py-1.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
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
            <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
                  Sidebar Top Title Display
                </div>
                <div className="grid grid-cols-3 gap-1.5">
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
                      className={`px-2.5 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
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
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setOrgPayslipConfig((prev) => ({
                        ...prev,
                        showSidebarTagline: true,
                      }))
                    }
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      orgPayslipConfig.showSidebarTagline !== false
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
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
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      orgPayslipConfig.showSidebarTagline === false
                        ? "bg-slate-900 text-white border-slate-900 shadow-2xs"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <EyeOff className="w-3.5 h-3.5" />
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

            <div className="md:col-span-2">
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
                Contact Phone Number
              </label>
              <input
                type="text"
                value={companyPhone}
                onChange={(e) => setCompanyPhone(e.target.value)}
                placeholder="+91 22 4000 8800"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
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

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Tax / Registration IDs (GSTIN / TAN / CIN)
              </label>
              <input
                type="text"
                value={companyTaxId}
                onChange={(e) => setCompanyTaxId(e.target.value)}
                placeholder="GSTIN: 27AABCO... • TAN: MUMO..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Organization-Level Portal Theme Customizer */}
          <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-5 space-y-5">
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
                onClick={() =>
                  setOrgPortalTheme((prev) => ({
                    ...DEFAULT_PORTAL_THEME,
                    dateFormat: prev.dateFormat,
                    timeFormat: prev.timeFormat,
                  }))
                }
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
              >
                <RotateCcw className="w-3.5 h-3.5" />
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
                      onClick={() =>
                        setOrgPortalTheme((prev) => ({
                          ...preset.theme,
                          dateFormat: prev.dateFormat,
                          timeFormat: prev.timeFormat,
                        }))
                      }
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
                    <div className="grid grid-cols-3 gap-1.5">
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
                          onClick={() =>
                            setOrgPortalTheme((prev) => ({
                              ...prev,
                              presetId: "custom",
                              sidebarStyle: mode.id,
                              ...deriveSidebarColorsForStyle(
                                mode.id,
                                prev.primaryColor
                              ),
                            }))
                          }
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                            orgPortalTheme.sidebarStyle === mode.id
                              ? "bg-slate-900 text-white border-slate-900"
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
                    <div className="grid grid-cols-3 gap-1.5">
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
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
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
                        value={orgPortalTheme.primaryColor}
                        onChange={(e) => {
                          const nextPrimary = e.target.value;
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
                        value={orgPortalTheme.primaryColor}
                        onChange={(e) => {
                          const val = e.target.value;
                          setOrgPortalTheme((prev) => ({
                            ...prev,
                            presetId: "custom",
                            primaryColor: normalizeHexColor(
                              val,
                              prev.primaryColor
                            ),
                          }));
                        }}
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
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
                        value={orgPortalTheme.sidebarBg}
                        onChange={(e) => {
                          const bg = e.target.value;
                          const light = isLightHexColor(bg);
                          setOrgPortalTheme((prev) => ({
                            ...prev,
                            presetId: "custom",
                            sidebarStyle: light ? "light" : prev.sidebarStyle === "light" ? "dark" : prev.sidebarStyle,
                            sidebarBg: bg,
                            sidebarText: light ? "#1e293b" : "#e2e8f0",
                            sidebarBorder: light ? "#e2e8f0" : bg,
                          }));
                        }}
                        className="w-10 h-9 rounded-lg border border-slate-200 p-0.5 cursor-pointer bg-white"
                      />
                      <input
                        type="text"
                        value={orgPortalTheme.sidebarBg}
                        onChange={(e) => {
                          const bg = normalizeHexColor(
                            e.target.value,
                            orgPortalTheme.sidebarBg
                          );
                          const light = isLightHexColor(bg);
                          setOrgPortalTheme((prev) => ({
                            ...prev,
                            presetId: "custom",
                            sidebarBg: bg,
                            sidebarText: light ? "#1e293b" : "#e2e8f0",
                          }));
                        }}
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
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
                        value={orgPortalTheme.topbarBg}
                        onChange={(e) =>
                          setOrgPortalTheme((prev) => ({
                            ...prev,
                            presetId: "custom",
                            topbarBg: e.target.value,
                          }))
                        }
                        className="w-10 h-9 rounded-lg border border-slate-200 p-0.5 cursor-pointer bg-white"
                      />
                      <input
                        type="text"
                        value={orgPortalTheme.topbarBg}
                        onChange={(e) =>
                          setOrgPortalTheme((prev) => ({
                            ...prev,
                            presetId: "custom",
                            topbarBg: normalizeHexColor(
                              e.target.value,
                              prev.topbarBg
                            ),
                          }))
                        }
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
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
                        value={orgPortalTheme.canvasBg}
                        onChange={(e) =>
                          setOrgPortalTheme((prev) => ({
                            ...prev,
                            presetId: "custom",
                            canvasBg: e.target.value,
                          }))
                        }
                        className="w-10 h-9 rounded-lg border border-slate-200 p-0.5 cursor-pointer bg-white"
                      />
                      <input
                        type="text"
                        value={orgPortalTheme.canvasBg}
                        onChange={(e) =>
                          setOrgPortalTheme((prev) => ({
                            ...prev,
                            presetId: "custom",
                            canvasBg: normalizeHexColor(
                              e.target.value,
                              prev.canvasBg
                            ),
                          }))
                        }
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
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
            orgLabel={brandName || "this organization"}
            showSaveButton={false}
          />

          <div className="pt-2">
            <button
              type="submit"
              disabled={savingOrg}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer shadow-xs"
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
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-7 space-y-5">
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
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-slate-500 whitespace-nowrap">
                  Organization:
                </label>
                <select
                  aria-label="Select Organization for Date & Time Format"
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
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800"
                >
                  {organizations.map((org) => {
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Invite / Add User Form */}
          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={handleCreateOrInviteUser}
              className="bg-white rounded-2xl border border-slate-200/80 p-6 space-y-4"
            >
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-indigo-600" />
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

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  Link to Existing Employee (Optional — for Employee Login)
                </label>
                <select
                  value={inviteEmployeeId}
                  onChange={(e) => setInviteEmployeeId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="">
                    — Standalone Admin / Manager / Custom User —
                  </option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.empCode} — {emp.name} ({emp.department})
                      {emp.user ? ` [Linked: ${emp.user.status}]` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="Employee / User Name"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Assigned Role *
                  </label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white font-semibold"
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
                          {r.label} ({r.roleName})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div>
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
                      onChange={(e) => setInviteOrgId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white font-semibold"
                    >
                      {organizations.map((org) => {
                        const orgId = org.id || "default";
                        return (
                          <option key={orgId} value={orgId}>
                            {org.brandName} — {org.companyName}
                            {org.isDefault ? " (Default)" : ""}
                          </option>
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

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  Login Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="employee@company.com"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              {/* Password Setup Method */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Password Setup Method
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setInviteMode("INVITE")}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      inviteMode === "INVITE"
                        ? "border-indigo-600 bg-indigo-50/70 text-indigo-900"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Invite via Email</span>
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      User clicks link & sets own password
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setInviteMode("PASSWORD")}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      inviteMode === "PASSWORD"
                        ? "border-indigo-600 bg-indigo-50/70 text-indigo-900"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Set Password Now</span>
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      Activate immediately with password
                    </div>
                  </button>
                </div>
              </div>

              {inviteMode === "PASSWORD" && (
                <div>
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
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={savingUser}
                className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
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
                    className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedUrl === latestInviteResult.inviteUrl ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Invite Link</span>
                      </>
                    )}
                  </button>

                  <a
                    href={latestInviteResult.mailtoUrl}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Open in Mail App</span>
                  </a>

                  <a
                    href={latestInviteResult.inviteUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Set-Password Page</span>
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Right: Multi-User Directory */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  Workspace Login Accounts ({users.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Admins, Managers & Employees who can sign in or have pending
                  email invites
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {users.map((u) => {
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
                    className="p-4 sm:px-6 space-y-3 hover:bg-slate-50/60"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-slate-900">
                            {u.name}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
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
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                              You
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          {userIsAdmin ? (
                            <span className="text-indigo-700 font-semibold inline-flex items-center gap-1">
                              <Building2 className="w-3 h-3" />
                              <span>All Organizations (Admin Global Access)</span>
                            </span>
                          ) : assignedList.length > 0 ? (
                            <>
                              <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                                <Building2 className="w-3 h-3" />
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
                                    className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-700"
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
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => copyToClipboard(u.inviteUrl!)}
                              className="text-[11px] font-semibold text-indigo-600 hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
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
                              className="text-[11px] font-semibold text-emerald-700 hover:underline flex items-center gap-1"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Set Password Link</span>
                            </a>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {userIsAdmin ? (
                          <span className="px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 text-[11px] font-semibold text-indigo-800">
                            All Organizations
                          </span>
                        ) : (
                          <>
                            <select
                              title="Primary Assigned Organization"
                              value={
                                u.organizationId ||
                                u.employee?.organizationId ||
                                ""
                              }
                              onChange={(e) =>
                                handleChangeUserOrganization(u.id, e.target.value)
                              }
                              className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white max-w-[165px]"
                            >
                              <option value="">Default Organization</option>
                              {organizations.map((org) => {
                                const orgId = org.id || "default";
                                return (
                                  <option key={orgId} value={orgId}>
                                    {org.brandName}
                                  </option>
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
                                className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                                  isEditingOrgs
                                    ? "border-indigo-600 bg-indigo-50 text-indigo-800"
                                    : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                                }`}
                              >
                                <Building2 className="w-3 h-3 text-indigo-600" />
                                <span>Orgs ({assignedList.length || 1})</span>
                              </button>
                            )}
                          </>
                        )}

                        <select
                          value={u.role}
                          disabled={isSelf && u.role === "ADMIN"}
                          onChange={(e) =>
                            handleChangeUserRole(u.id, e.target.value)
                          }
                          className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white"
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
                          className="px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-indigo-50 hover:border-indigo-200 text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3 text-indigo-600" />
                          <span>Invite Link</span>
                        </button>

                        {!isSelf && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleUserStatus(u)}
                              className="px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-600 cursor-pointer"
                            >
                              {u.status === "DISABLED" ? "Enable" : "Disable"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(u)}
                              title="Delete Account"
                              className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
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
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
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
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={
                              savingUserOrgs || editingAllowedOrgIds.length === 0
                            }
                            onClick={() =>
                              handleSaveUserAllowedOrgs(u.id, editingAllowedOrgIds)
                            }
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                          >
                            {savingUserOrgs ? "Saving..." : "Save Assigned Orgs"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingOrgsUserId(null)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ROLE MODULE & SUB-MODULE ACCESS MATRIX */}
      {activeTab === "module-access" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 space-y-6">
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
                      onClick={() => setSelectedRoleCode(r.roleName)}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                        active
                          ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span>{r.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded ${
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
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={newRoleLabel}
                onChange={(e) => setNewRoleLabel(e.target.value)}
                placeholder="New Role (e.g. HR Executive)"
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs w-48"
              />
              <button
                type="submit"
                disabled={creatingRole || !newRoleLabel.trim()}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Role</span>
              </button>
              {selectedRoleObj && !selectedRoleObj.isSystem && (
                <button
                  type="button"
                  onClick={() => handleDeleteCustomRole(selectedRoleCode)}
                  className="px-2.5 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                >
                  Delete Role
                </button>
              )}
            </form>
          </div>

          {roleSavedMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{roleSavedMsg}</span>
            </div>
          )}

          {selectedRoleCode === "ADMIN" ? (
            <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-900 font-medium">
              <b>Administrator (`ADMIN`)</b> is a protected system super-role and
              permanently retains full <b>Read & Write</b> access to all modules
              and sub-modules so you can never lock yourself out. Select{" "}
              <b>Manager</b>, <b>Employee</b>, or create a custom role above to
              customize limited module/sub-module access!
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
              <div className="flex flex-wrap items-center justify-between gap-3 bg-sky-50/70 p-3.5 rounded-2xl border border-sky-200/80">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-sky-950 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                    <span>Role Data Visibility Scope — Own Data vs Everyone&apos;s Data</span>
                    <InfoTooltip content="Choose whether this role only sees and manages its own records (like Employee), or sees everyone's records inside its assigned organization(s) (like Admin, Manager, or an Auditor)." />
                  </div>
                  <p className="text-[11px] text-sky-800/80">
                    Switching scope updates existing Read / Write permissions below automatically, and you can still fine-tune individual modules.
                  </p>
                </div>
                <div className="inline-flex rounded-xl bg-white p-1 border border-sky-200 shadow-2xs gap-1">
                  <button
                    type="button"
                    onClick={() => handleSwitchRoleDataScope("OWN")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      draftDataScope === "OWN"
                        ? "bg-slate-900 text-white shadow-2xs"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    Own Data Only
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchRoleDataScope("ALL")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      draftDataScope === "ALL"
                        ? "bg-sky-600 text-white shadow-2xs"
                        : "text-slate-600 hover:bg-sky-50"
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
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-emerald-50 text-xs font-semibold text-emerald-700 cursor-pointer"
                >
                  All: Write (All Data)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftDataScope("OWN");
                    setDraftModuleAccess(buildAllModuleAccess("WRITE"));
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-teal-50 text-xs font-semibold text-teal-700 cursor-pointer"
                >
                  All: Write (Own Data)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftDataScope("ALL");
                    setDraftModuleAccess(buildAllModuleAccess("READ_ALL"));
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-sky-50 text-xs font-semibold text-sky-700 cursor-pointer"
                >
                  All: Read (All Data)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftDataScope("OWN");
                    setDraftModuleAccess(buildAllModuleAccess("READ"));
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-amber-50 text-xs font-semibold text-amber-700 cursor-pointer"
                >
                  All: Read (Own Data)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftDataScope("OWN");
                    setDraftModuleAccess(buildAllModuleAccess("REQUEST"));
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-indigo-50 text-xs font-semibold text-indigo-700 cursor-pointer"
                >
                  All: Request (Own)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraftModuleAccess(buildAllModuleAccess("NONE"))
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 text-xs font-semibold text-rose-700 cursor-pointer"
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
              const modLevel =
                selectedRoleCode === "ADMIN"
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
                        disabled={selectedRoleCode === "ADMIN"}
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
                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-600 flex items-center gap-1 cursor-pointer"
                        >
                          <span>
                            {isExpanded ? "Hide Sub-Modules" : "Sub-Modules"}
                          </span>
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>

                    {/* Access Level Pills */}
                    {isChecked ? (
                      <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1 gap-1">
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
                            disabled={selectedRoleCode === "ADMIN"}
                            title={formatAccessLevelLabel(opt.id)}
                            onClick={() =>
                              setModuleLevel(mod.id, opt.id, subIds)
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer disabled:cursor-default ${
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
                      <span className="text-xs font-semibold text-slate-400 px-3 py-1 rounded-lg bg-slate-100">
                        No Access (Hidden)
                      </span>
                    )}
                  </div>

                  {/* Sub-Modules Rows */}
                  {mod.subItems && mod.subItems.length > 0 && isExpanded && (
                    <div className="border-t border-slate-100 px-4 py-3 bg-slate-50/50 grid grid-cols-1 gap-2.5">
                      {mod.subItems.map((sub) => {
                        const subKey = `${mod.id}:${sub.id}`;
                        const subLevel: AccessLevel =
                          selectedRoleCode === "ADMIN"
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
                              disabled={selectedRoleCode === "ADMIN"}
                              onClick={() =>
                                toggleSubModuleCheckbox(mod.id, sub.id)
                              }
                              className="flex items-center gap-2 text-left min-w-0 cursor-pointer disabled:cursor-default"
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
                              <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-0.5 gap-0.5 shrink-0">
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
                                    disabled={selectedRoleCode === "ADMIN"}
                                    title={formatAccessLevelLabel(opt.id)}
                                    onClick={() =>
                                      setSubModuleLevel(mod.id, sub.id, opt.id)
                                    }
                                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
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
                              <span className="text-[10px] font-medium text-slate-400 shrink-0">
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

          <div className="pt-2 flex items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              Only <b>Admin</b> and <b>Manager</b> can modify role permissions.
            </div>
            <button
              type="button"
              disabled={savingRole || selectedRoleCode === "ADMIN"}
              onClick={handleSaveRolePermissions}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer shadow-xs"
            >
              <Save className="w-4 h-4" />
              <span>
                {savingRole
                  ? "Saving Access..."
                  : `Save Module Access for ${selectedRoleCode}`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 4: EMPLOYEE LOGIN PROFILE ACCESS (13 SECTIONS) */}
      {activeTab === "profile-access" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 space-y-6">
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
                      onClick={() => setSelectedRoleCode(r.roleName)}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                        active
                          ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span>{r.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded ${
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
              className="px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold flex items-center gap-1.5 w-fit"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview Profile as {selectedRoleCode}</span>
            </Link>
          </div>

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
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-indigo-50 text-xs font-semibold text-indigo-700 cursor-pointer"
                >
                  Recommended Self-Service
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraftProfileAccess(buildAllProfileAccess("READ"))
                  }
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-amber-50 text-xs font-semibold text-amber-700 cursor-pointer"
                >
                  All Read Only
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraftProfileAccess(buildAllProfileAccess("WRITE"))
                  }
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-emerald-50 text-xs font-semibold text-emerald-700 cursor-pointer"
                >
                  All Read & Write
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraftProfileAccess(buildAllProfileAccess("HIDDEN"))
                  }
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 text-xs font-semibold text-rose-700 cursor-pointer"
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
                        className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                        )}
                        <span>Fields ({sec.fieldDefs.length})</span>
                      </button>

                      {isVisible ? (
                        <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
                          <button
                            type="button"
                            disabled={selectedRoleCode === "ADMIN"}
                            onClick={() =>
                              setProfileSectionLevel(sec.key, "READ")
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition cursor-pointer disabled:cursor-default ${
                              level === "READ"
                                ? "bg-amber-500 text-white shadow-2xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Read Only</span>
                          </button>
                          <button
                            type="button"
                            disabled={selectedRoleCode === "ADMIN"}
                            onClick={() =>
                              setProfileSectionLevel(sec.key, "WRITE")
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition cursor-pointer disabled:cursor-default ${
                              level === "WRITE"
                                ? "bg-emerald-600 text-white shadow-2xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Read & Write</span>
                          </button>
                        </div>
                      ) : (
                        <span className="px-3 py-1.5 rounded-xl bg-slate-200/70 text-slate-500 text-xs font-semibold flex items-center gap-1.5">
                          <EyeOff className="w-3.5 h-3.5" />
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
                              className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 ${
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
                                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 gap-0.5 shrink-0">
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
                                    className={`px-2 py-1 rounded-md text-[10px] font-semibold cursor-pointer disabled:cursor-default ${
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
                                    className={`px-2 py-1 rounded-md text-[10px] font-semibold cursor-pointer disabled:cursor-default ${
                                      fieldLevel === "WRITE"
                                        ? "bg-emerald-600 text-white"
                                        : "text-slate-600 hover:text-slate-900"
                                    }`}
                                  >
                                    Write
                                  </button>
                                </div>
                              ) : (
                                <span className="px-2 py-1 rounded-md bg-slate-200/80 text-slate-500 text-[10px] font-semibold shrink-0">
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
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer shadow-xs"
            >
              <Save className="w-4 h-4" />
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
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 space-y-6">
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
                      onClick={() => setSelectedRoleCode(r.roleName)}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                        active
                          ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <span>{r.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded ${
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

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/documents"
                className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
              >
                <FolderLock className="w-3.5 h-3.5 text-indigo-600" />
                <span>Open Documents & TDS Vault</span>
              </Link>
              <Link
                href="/policies"
                className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
              >
                <BookOpenCheck className="w-3.5 h-3.5 text-teal-600" />
                <span>Open Policies Hub</span>
              </Link>
            </div>
          </div>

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
              <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 gap-1 shrink-0">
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
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer disabled:cursor-default ${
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

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer">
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
                    className="rounded border-slate-300"
                  />
                  <span>Can Access Documents Module</span>
                </label>

                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer">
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
                    className="rounded border-slate-300"
                  />
                  <span>Can Upload Own Documents (Requires Approval)</span>
                </label>

                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs font-semibold text-emerald-900 cursor-pointer">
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
                    className="rounded border-emerald-300 text-emerald-600"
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

                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        disabled={isFullAccessRole(selectedRoleCode)}
                        onClick={() => toggleDocumentCategoryView(cat.key)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:cursor-default ${
                          perm.view
                            ? "border-indigo-200 bg-indigo-50 text-indigo-800"
                            : "border-slate-200 bg-slate-100 text-slate-400"
                        }`}
                      >
                        {perm.view ? (
                          <Eye className="w-3.5 h-3.5 text-indigo-600" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5" />
                        )}
                        <span>{perm.view ? "Can See" : "Cannot See"}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isFullAccessRole(selectedRoleCode)}
                        onClick={() => toggleDocumentCategoryDownload(cat.key)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:cursor-default ${
                          perm.download
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-rose-200 bg-rose-50/60 text-rose-700"
                        }`}
                      >
                        {perm.download ? (
                          <Download className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Lock className="w-3.5 h-3.5 text-rose-500" />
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
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer shadow-xs"
            >
              <Save className="w-4 h-4" />
              <span>
                {savingRole
                  ? "Saving..."
                  : `Save Document & Policy Access for ${selectedRoleCode}`}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
