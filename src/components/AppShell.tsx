"use client";

import React, {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SIDEBAR_NAVIGATION } from "@/lib/navigation";
import {
  buildAllModuleAccess,
  buildAllProfileAccess,
  canManageAccessSettings,
  canRequestOnRoute,
  canWriteOnRoute,
  getDefaultDocumentAccess,
  getEffectiveSectionAccess,
  getFirstAllowedHref,
  getSubItemAccess,
  hasAnyApprovalReviewAccess,
  isAllDataAccess,
  isFullAccessRole,
  isReadOnlyAccess,
  isSystemAdminRole,
  MODULE_REGISTRY,
  resolveCurrentRouteAccess,
  type AccessLevel,
  type DocumentAccessConfig,
  type ModuleAccessMap,
  type PolicyAccessLevel,
  type ProfileAccessMap,
} from "@/lib/rbac";
import {
  DEFAULT_PAYSLIP_CONFIG,
  resolveOrganizationFavicon,
  syncBrowserFavicon,
  type PayslipConfig,
} from "@/lib/payslip-config";
import type { OrganizationContact } from "@/lib/organization-store";
import CommandPalette, { CommandPaletteButton } from "@/components/CommandPalette";
import QuickCheckInModal from "@/components/QuickCheckInModal";
import { StyledBrandText } from "@/components/BrandTextColorEditor";
import {
  buildPortalThemeCssVars,
  DEFAULT_PORTAL_THEME,
  isLightHexColor,
  parsePortalThemeConfig,
  type PortalThemeConfig,
} from "@/lib/portal-theme";
import {
  DEFAULT_DATE_FORMAT,
  DEFAULT_TIME_FORMAT,
  formatDateTimeWithPattern,
  formatDateWithPattern,
  formatTimeWithPattern,
  type DateFormatPattern,
  type TimeFormatPattern,
} from "@/lib/datetime-format";
import {
  BellRing,
  Boxes,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Eye,
  Laptop,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Power,
  ReceiptIndianRupee,
  RefreshCw,
  Settings,
  Shield,
  UserCircle2,
  Wallet,
  X,
  XCircle,
} from "lucide-react";

export interface ApprovalNotificationItem {
  id: string;
  module: string;
  actionType: string;
  title: string;
  status: "APPROVED" | "REJECTED";
  reviewedBy: string | null;
  reviewedByRole: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  requesterNotified: boolean;
  createdAt: string;
}

export interface WorkspaceUser {
  id: string;
  name: string;
  email: string;
  role: string;
  status?: string;
  organizationId?: string | null;
  employeeId?: string | null;
  employee?: {
    id: string;
    empCode: string;
    name: string;
    photoUrl?: string | null;
    department: string;
    designation: string;
  } | null;
}

export interface OrganizationInfo {
  id?: string;
  isDefault?: boolean;
  employeeCount?: number;
  userCount?: number;
  brandName: string;
  companyName: string;
  companyTagline: string;
  companyAddress: string;
  companyLogo: string | null;
  companyEmail: string;
  companyPhone: string;
  companyWebsite: string;
  companyTaxId: string;
  companyGstin?: string;
  companyTan?: string;
  companyCin?: string;
  companyContacts?: OrganizationContact[];
  payslipConfig: PayslipConfig;
  portalTheme?: PortalThemeConfig;
}

export function resolveClientEmployeeOrganization(
  emp: { organizationId?: string | null; company?: string | null },
  allOrgs: OrganizationInfo[],
  fallback: OrganizationInfo
): OrganizationInfo {
  if (emp.organizationId) {
    const byId = allOrgs.find((o) => o.id === emp.organizationId);
    if (byId) return byId;
  }
  const comp = (emp.company || "").trim().toLowerCase();
  if (comp) {
    const byName = allOrgs.find(
      (o) =>
        o.companyName.trim().toLowerCase() === comp ||
        o.brandName.trim().toLowerCase() === comp
    );
    if (byName) return byName;
  }
  return fallback;
}

export interface WorkspaceSessionContextValue {
  loaded: boolean;
  user: WorkspaceUser | null;
  roleLabel: string;
  isFullAccess: boolean;
  canManageAccess: boolean;
  demoEnabled: boolean;
  isDemoOwner: boolean;
  moduleAccess: ModuleAccessMap;
  profileAccess: ProfileAccessMap;
  documentAccess: DocumentAccessConfig;
  policyAccess: PolicyAccessLevel;
  pendingApprovalsCount: number;
  approvalNotifications: ApprovalNotificationItem[];
  dismissNotification: (id?: string, markAll?: boolean) => Promise<void>;
  organization: OrganizationInfo;
  organizations: OrganizationInfo[];
  activeOrganizationId: string;
  switchOrganization: (orgId: string) => Promise<boolean>;
  isSwitchingOrg: boolean;
  hasPendingNav: boolean;
  optimisticPathname: string;
  optimisticTab: string | null;
  currentRouteAccess: AccessLevel;
  dateFormat: DateFormatPattern;
  timeFormat: TimeFormatPattern;
  formatDate: (
    value: string | Date | number | null | undefined,
    fallback?: string
  ) => string;
  formatTime: (
    value: string | Date | number | null | undefined,
    fallback?: string
  ) => string;
  formatDateTime: (
    value: string | Date | number | null | undefined,
    fallback?: string
  ) => string;
  refreshSession: () => Promise<void>;
}

const DEFAULT_ORG: OrganizationInfo = {
  id: "default",
  isDefault: true,
  brandName: "Samanvay",
  companyName: "Samanvay Unified Operations",
  companyTagline: "UNIFIED OPERATIONS PORTAL",
  companyAddress: "2nd Floor, Corporate Tech Park, Mumbai - 400001",
  companyLogo: "/brand/samanvay-icon.png",
  companyEmail: "",
  companyPhone: "",
  companyWebsite: "",
  companyTaxId: "",
  payslipConfig: DEFAULT_PAYSLIP_CONFIG,
  portalTheme: DEFAULT_PORTAL_THEME,
};

const WorkspaceSessionContext = createContext<WorkspaceSessionContextValue>({
  loaded: false,
  user: null,
  roleLabel: "User",
  isFullAccess: false,
  canManageAccess: false,
  demoEnabled: true,
  isDemoOwner: false,
  moduleAccess: buildAllModuleAccess("NONE"),
  profileAccess: buildAllProfileAccess("READ"),
  documentAccess: getDefaultDocumentAccess("EMPLOYEE"),
  policyAccess: "READ",
  pendingApprovalsCount: 0,
  approvalNotifications: [],
  dismissNotification: async () => {},
  organization: DEFAULT_ORG,
  organizations: [DEFAULT_ORG],
  activeOrganizationId: "default",
  switchOrganization: async () => false,
  isSwitchingOrg: false,
  hasPendingNav: false,
  optimisticPathname: "",
  optimisticTab: null,
  currentRouteAccess: "READ",
  dateFormat: DEFAULT_DATE_FORMAT,
  timeFormat: DEFAULT_TIME_FORMAT,
  formatDate: (value, fallback = "—") =>
    formatDateWithPattern(value, DEFAULT_DATE_FORMAT, fallback),
  formatTime: (value, fallback = "—") =>
    formatTimeWithPattern(value, DEFAULT_TIME_FORMAT, fallback),
  formatDateTime: (value, fallback = "—") =>
    formatDateTimeWithPattern(
      value,
      DEFAULT_DATE_FORMAT,
      DEFAULT_TIME_FORMAT,
      fallback
    ),
  refreshSession: async () => {},
});

const InsideAppShellContext = createContext<boolean>(false);

export interface SessionSnapshot {
  user: WorkspaceUser | null;
  userCount: number;
  roleLabel: string;
  moduleAccess: ModuleAccessMap;
  profileAccess: ProfileAccessMap;
  documentAccess: DocumentAccessConfig;
  policyAccess: PolicyAccessLevel;
  pendingApprovalsCount: number;
  approvalNotifications: ApprovalNotificationItem[];
  organization: OrganizationInfo;
  organizations: OrganizationInfo[];
  activeOrganizationId: string;
  demoEnabled?: boolean;
  isDemoOwner?: boolean;
}

let cachedSessionSnapshot: SessionSnapshot | null = null;
let lastSessionFetchAt = 0;
const prefetchedHrefs = new Set<string>();

function buildInitialSessionKey(snapshot: SessionSnapshot | null): string {
  if (!snapshot) return "";
  return [
    snapshot.user?.id || "",
    snapshot.user?.role || "",
    snapshot.activeOrganizationId || "",
    String(snapshot.organizations?.length || 0),
    String(snapshot.demoEnabled !== false),
    String(Boolean(snapshot.isDemoOwner)),
    snapshot.organization?.brandName || "",
    snapshot.organization?.companyName || "",
    snapshot.organization?.companyTagline || "",
    resolveOrganizationFavicon(snapshot.organization),
    JSON.stringify(snapshot.organization?.portalTheme || {}),
  ].join("|");
}

function buildOrgBrowserChromeKey(org: OrganizationInfo): {
  key: string;
  faviconHref: string;
  title: string;
} {
  const faviconHref = resolveOrganizationFavicon(org);
  const titleSrc = org.payslipConfig?.sidebarTitleSource || "BRAND_NAME";
  const orgTitle =
    titleSrc === "COMPANY_NAME"
      ? org.companyName?.trim() || "Samanvay Unified Operations"
      : org.brandName?.trim() || "Samanvay";
  const orgTag =
    org.companyTagline?.trim() || "Unified Operations Portal";
  const title = `${orgTitle} — ${orgTag}`;
  return {
    key: `${org.id || "default"}|${faviconHref}|${title}`,
    faviconHref,
    title,
  };
}

function parseApiSessionSnapshot(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: Record<string, any>
): SessionSnapshot {
  const nextUser: WorkspaceUser | null = (data.user as WorkspaceUser) ?? null;
  const perms = (data.permissions || {}) as Record<string, unknown>;
  const nextRoleLabel =
    (perms.roleLabel as string) || nextUser?.role || "User";
  const nextModuleAccess: ModuleAccessMap =
    (perms.moduleAccess as ModuleAccessMap) || buildAllModuleAccess("NONE");
  const nextProfileAccess: ProfileAccessMap =
    (perms.profileAccess as ProfileAccessMap) || buildAllProfileAccess("READ");
  const nextDocAccess: DocumentAccessConfig =
    (perms.documentAccess as DocumentAccessConfig) ||
    getDefaultDocumentAccess("EMPLOYEE");
  const nextPolAccess: PolicyAccessLevel =
    (perms.policyAccess as PolicyAccessLevel) || "READ";
  const nextPendingCount =
    typeof data.pendingApprovalsCount === "number"
      ? data.pendingApprovalsCount
      : typeof perms.pendingApprovalsCount === "number"
      ? perms.pendingApprovalsCount
      : 0;
  const nextNotifs: ApprovalNotificationItem[] = Array.isArray(
    perms.approvalNotifications
  )
    ? (perms.approvalNotifications as ApprovalNotificationItem[])
    : [];
  const nextOrg: OrganizationInfo = data.organization
    ? {
        ...DEFAULT_ORG,
        ...(data.organization as Partial<OrganizationInfo>),
        portalTheme: parsePortalThemeConfig(
          (data.organization as Partial<OrganizationInfo>).portalTheme
        ),
      }
    : DEFAULT_ORG;
  const nextOrgs: OrganizationInfo[] =
    Array.isArray(data.organizations) && data.organizations.length > 0
      ? (data.organizations as Partial<OrganizationInfo>[]).map((item) => ({
          ...DEFAULT_ORG,
          ...item,
          portalTheme: parsePortalThemeConfig(item.portalTheme),
        }))
      : [nextOrg];
  const nextActiveOrgId = String(
    data.activeOrganizationId || nextOrg.id || nextOrgs[0]?.id || "default"
  );
  const nextUserCount =
    typeof data.userCount === "number"
      ? data.userCount
      : Array.isArray(data.users)
      ? data.users.length
      : 1;

  return {
    user: nextUser,
    userCount: nextUserCount,
    roleLabel: nextRoleLabel,
    moduleAccess: nextModuleAccess,
    profileAccess: nextProfileAccess,
    documentAccess: nextDocAccess,
    policyAccess: nextPolAccess,
    pendingApprovalsCount: nextPendingCount,
    approvalNotifications: nextNotifs,
    organization: nextOrg,
    organizations: nextOrgs,
    activeOrganizationId: nextActiveOrgId,
    demoEnabled:
      (data.demoControl as { enabled?: boolean } | undefined)?.enabled !== false,
    isDemoOwner: Boolean(
      (data.demoControl as { isDemoOwner?: boolean } | undefined)?.isDemoOwner
    ),
  };
}

export async function primeWorkspaceSessionFromApi(): Promise<SessionSnapshot | null> {
  try {
    const res = await fetch("/api/auth/me", { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    const snapshot = parseApiSessionSnapshot(data);
    if (typeof window !== "undefined") {
      cachedSessionSnapshot = snapshot;
      lastSessionFetchAt = Date.now();
    }
    return snapshot;
  } catch {
    return null;
  }
}

export function useWorkspaceSession() {
  return useContext(WorkspaceSessionContext);
}

function matchesSectionPath(pathname: string, basePath: string): boolean {
  return pathname === basePath || pathname.startsWith(`${basePath}/`);
}

function WorkspaceTopBar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentTab = searchParams.get("tab");
  const {
    loaded,
    user,
    organization,
    organizations,
    activeOrganizationId,
    switchOrganization,
    isSwitchingOrg,
    hasPendingNav,
    optimisticPathname,
    optimisticTab,
    moduleAccess,
    canManageAccess,
    demoEnabled,
    isDemoOwner,
    pendingApprovalsCount,
    approvalNotifications,
    dismissNotification,
    formatDateTime,
  } = useWorkspaceSession();
  const [notifOpen, setNotifOpen] = useState<boolean>(false);
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [checkInModalOpen, setCheckInModalOpen] = useState<boolean>(false);
  const [checkInModalMode, setCheckInModalMode] = useState<"checkin" | "request">("checkin");
  const [requestMenuOpen, setRequestMenuOpen] = useState<boolean>(false);
  const requestMenuRef = useRef<HTMLDivElement | null>(null);
  const requestCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openedByHoverAtRef = useRef<number>(0);

  const openRequestMenu = useCallback(() => {
    if (requestCloseTimerRef.current) {
      clearTimeout(requestCloseTimerRef.current);
      requestCloseTimerRef.current = null;
    }
    setRequestMenuOpen(true);
  }, []);

  const scheduleCloseRequestMenu = useCallback(() => {
    if (requestCloseTimerRef.current) {
      clearTimeout(requestCloseTimerRef.current);
    }
    requestCloseTimerRef.current = setTimeout(() => {
      setRequestMenuOpen(false);
      requestCloseTimerRef.current = null;
    }, 150);
  }, []);

  const closeRequestMenuImmediate = useCallback(() => {
    if (requestCloseTimerRef.current) {
      clearTimeout(requestCloseTimerRef.current);
      requestCloseTimerRef.current = null;
    }
    setRequestMenuOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      if (requestCloseTimerRef.current) {
        clearTimeout(requestCloseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!requestMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeRequestMenuImmediate();
      }
    };
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        requestMenuRef.current &&
        target &&
        !requestMenuRef.current.contains(target)
      ) {
        closeRequestMenuImmediate();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [requestMenuOpen, closeRequestMenuImmediate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const unreadNotifs = useMemo(
    () => approvalNotifications.filter((n) => !n.requesterNotified),
    [approvalNotifications]
  );

  const effectivePathname = hasPendingNav ? optimisticPathname : pathname;
  const effectiveTab = hasPendingNav ? optimisticTab : currentTab;
  const role = user?.role;
  const activeSec = SIDEBAR_NAVIGATION.find((sec) =>
    matchesSectionPath(effectivePathname, sec.basePath)
  );
  const allowedActiveSubs = useMemo(() => {
    if (!loaded || !activeSec?.subItems) return [];
    return activeSec.subItems.filter(
      (s) => getSubItemAccess(moduleAccess, activeSec.id, s.id, role) !== "NONE"
    );
  }, [loaded, activeSec, moduleAccess, role]);
  const activeSub = activeSec?.subItems?.find((s) =>
    effectiveTab && activeSec.subItems?.some((item) => item.id === effectiveTab)
      ? s.id === effectiveTab
      : Boolean(allowedActiveSubs.length && s.id === allowedActiveSubs[0].id)
  );
  const myLeaveAcc = getSubItemAccess(
    moduleAccess,
    "attendance",
    "my-leave-requests",
    role
  );
  const allLeaveAcc = getSubItemAccess(
    moduleAccess,
    "attendance",
    "leave-requests",
    role
  );
  const canLeaveQuick =
    canRequestOnRoute(myLeaveAcc) || canRequestOnRoute(allLeaveAcc);
  const leaveHref = canWriteOnRoute(allLeaveAcc)
    ? "/attendance?tab=leave-requests"
    : "/attendance?tab=my-leave-requests";

  const canReqQuick = canRequestOnRoute(
    getSubItemAccess(moduleAccess, "employee", "requests", role)
  );
  const canReimbQuick = canRequestOnRoute(
    getSubItemAccess(moduleAccess, "payroll", "reimbursements", role)
  );
  const canAssetQuick = canRequestOnRoute(
    getSubItemAccess(moduleAccess, "assets", "requests-allocation", role)
  );
  const hasAnyRequestItem = Boolean(
    loaded &&
      (canLeaveQuick || canReqQuick || canReimbQuick || user || canAssetQuick)
  );
  const canReviewAnyApprovals =
    canManageAccess || hasAnyApprovalReviewAccess(moduleAccess, role);

  const activeOrgObj =
    organizations.find((o) => (o.id || "default") === activeOrganizationId) ||
    organization;
  const activeWorkspaceShortName =
    (activeOrgObj.brandName || "").trim() ||
    (organization.brandName || "").trim() ||
    (activeOrgObj.companyName || "").trim() ||
    "Workspace";
  const activeThemeDotColor =
    activeOrgObj.portalTheme?.primaryColor ||
    organization.portalTheme?.primaryColor ||
    "#4f46e5";
  const activeBrandColorConfig =
    activeOrgObj.payslipConfig?.brandNameColor ||
    organization.payslipConfig?.brandNameColor;
  const hasOnlyLightBrandColor = Boolean(
    activeBrandColorConfig &&
      activeBrandColorConfig.mode !== "DEFAULT" &&
      activeBrandColorConfig.colors.length > 0 &&
      activeBrandColorConfig.colors.every((c) => isLightHexColor(c))
  );

  return (
    <div
      style={{ backgroundColor: "var(--org-topbar-bg, #ffffff)" }}
      className="no-print workspace-theme-surface bg-white border-b border-slate-200/80 px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:flex-wrap xl:flex-nowrap sm:items-center sm:justify-between gap-2 lg:sticky lg:top-0 z-20"
    >
      {/* Left: Dynamic Breadcrumb & Active Organization Switcher */}
      <div className="flex items-center gap-1.5 text-xs text-slate-500 w-full sm:w-auto sm:flex-1 min-w-0 sm:min-w-[200px] xl:min-w-0 max-w-full overflow-hidden">
        {organizations.length > 1 ? (
          <div
            data-ro-keep="true"
            title={activeWorkspaceShortName}
            className="relative inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-slate-200 bg-slate-50/90 hover:bg-slate-100 focus-within:ring-2 focus-within:ring-indigo-500/30 focus-within:border-indigo-400 transition max-w-full sm:max-w-[200px] min-w-0 overflow-hidden shrink-0"
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
              style={{ backgroundColor: activeThemeDotColor }}
              title="Active Organization Portal Theme Color"
            />
            <Building2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span
              data-testid="header-org-pill-label"
              className="text-xs font-semibold text-slate-800 truncate min-w-0"
            >
              {hasOnlyLightBrandColor ? (
                activeWorkspaceShortName
              ) : (
                <StyledBrandText
                  text={activeWorkspaceShortName}
                  config={activeBrandColorConfig}
                />
              )}
            </span>
            {isSwitchingOrg ? (
              <RefreshCw className="w-3 h-3 text-indigo-600 animate-spin shrink-0" />
            ) : (
              <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />
            )}
            <select
              data-ro-keep="true"
              aria-label="Active Organization"
              title={activeWorkspaceShortName}
              value={activeOrganizationId}
              onChange={(e) => void switchOrganization(e.target.value)}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            >
              {organizations.map((org) => {
                const orgId = org.id || "default";
                const shortLabel =
                  (org.brandName || "").trim() ||
                  (org.companyName || "").trim() ||
                  "Workspace";
                return (
                  <option key={orgId} value={orgId}>
                    {shortLabel}
                  </option>
                );
              })}
            </select>
          </div>
        ) : (
          <div
            data-ro-keep="true"
            title={activeWorkspaceShortName}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-slate-200 bg-slate-50/75 max-w-full sm:max-w-[200px] min-w-0 overflow-hidden shrink-0"
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
              style={{ backgroundColor: activeThemeDotColor }}
              title="Assigned Organization Portal Theme Color"
            />
            <Building2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span
              data-testid="header-org-pill-label"
              className="text-xs font-semibold text-slate-800 truncate min-w-0"
            >
              {hasOnlyLightBrandColor ? (
                activeWorkspaceShortName
              ) : (
                <StyledBrandText
                  text={activeWorkspaceShortName}
                  config={activeBrandColorConfig}
                />
              )}
            </span>
          </div>
        )}
        {effectivePathname.startsWith("/my-profile") && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="font-semibold text-indigo-600 truncate">
              My Profile
            </span>
          </>
        )}
        {effectivePathname.startsWith("/settings") && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="font-semibold text-indigo-600 truncate">
              Settings
            </span>
          </>
        )}
        {effectivePathname.startsWith("/downloads") && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="font-semibold text-indigo-600 truncate">
              Download
            </span>
          </>
        )}
        {activeSec && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <Link
              href={
                allowedActiveSubs.length > 0
                  ? allowedActiveSubs[0].href
                  : activeSec.basePath
              }
              className="font-medium text-slate-700 hover:text-indigo-600 truncate"
            >
              {activeSec.label}
            </Link>
          </>
        )}
        {activeSub && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="font-semibold text-indigo-600 truncate">
              {activeSub.label}
            </span>
          </>
        )}
      </div>

      {/* Right: Quick Actions & Settings */}
      <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 w-full sm:w-auto max-w-full shrink-0">
        {loaded && user && (
          <>
            <CommandPaletteButton onOpen={() => setPaletteOpen(true)} />
            <CommandPalette
              open={paletteOpen}
              onClose={() => setPaletteOpen(false)}
            />
            <button
              type="button"
              data-ro-keep="true"
              onClick={() => {
                setCheckInModalMode("checkin");
                setCheckInModalOpen(true);
              }}
              title="Quick Check-In / Check-Out"
              className="h-7 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Check In</span>
            </button>
          </>
        )}

        {hasAnyRequestItem && (
          <div
            ref={requestMenuRef}
            className="relative shrink-0"
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") {
                if (!requestMenuOpen) {
                  openedByHoverAtRef.current = Date.now();
                }
                openRequestMenu();
              }
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") {
                scheduleCloseRequestMenu();
              }
            }}
          >
            <button
              type="button"
              data-ro-keep="true"
              aria-haspopup="menu"
              aria-expanded={requestMenuOpen}
              onClick={() => {
                if (requestCloseTimerRef.current) {
                  clearTimeout(requestCloseTimerRef.current);
                  requestCloseTimerRef.current = null;
                }
                if (
                  requestMenuOpen &&
                  Date.now() - openedByHoverAtRef.current < 350
                ) {
                  openedByHoverAtRef.current = 0;
                  return;
                }
                openedByHoverAtRef.current = 0;
                setRequestMenuOpen((v) => !v);
              }}
              title="Submit a Quick Request"
              className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition cursor-pointer ${
                requestMenuOpen
                  ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                  : "border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700 text-slate-700"
              }`}
            >
              <Plus className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>Request</span>
              <ChevronDown
                className={`w-3 h-3 text-slate-400 shrink-0 transition-transform ${
                  requestMenuOpen ? "rotate-180 text-indigo-600" : ""
                }`}
              />
            </button>

            {requestMenuOpen && (
              <div
                role="menu"
                data-ro-keep="true"
                className="absolute right-0 top-full mt-1.5 w-56 rounded-xl bg-white border border-slate-200 shadow-xl py-1.5 z-50"
              >
                {canLeaveQuick && (
                  <Link
                    role="menuitem"
                    href={leaveHref}
                    onClick={closeRequestMenuImmediate}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition whitespace-nowrap"
                  >
                    <CalendarPlus className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>Leave Request</span>
                  </Link>
                )}
                {canReqQuick && (
                  <Link
                    role="menuitem"
                    href="/employees?tab=requests"
                    onClick={closeRequestMenuImmediate}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition whitespace-nowrap"
                  >
                    <RefreshCw className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>Shift / Work Request</span>
                  </Link>
                )}
                {canReimbQuick && (
                  <Link
                    role="menuitem"
                    href="/payroll?tab=reimbursements"
                    onClick={closeRequestMenuImmediate}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition whitespace-nowrap"
                  >
                    <ReceiptIndianRupee className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>Reimbursement</span>
                  </Link>
                )}
                {loaded && user && (
                  <button
                    type="button"
                    role="menuitem"
                    data-ro-keep="true"
                    onClick={() => {
                      closeRequestMenuImmediate();
                      setCheckInModalMode("request");
                      setCheckInModalOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition whitespace-nowrap text-left cursor-pointer"
                  >
                    <CalendarClock className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>Check-In Request</span>
                  </button>
                )}
                {canAssetQuick && (
                  <Link
                    role="menuitem"
                    href="/assets?tab=requests-allocation"
                    onClick={closeRequestMenuImmediate}
                    className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition whitespace-nowrap"
                  >
                    <Laptop className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>Asset Request</span>
                  </Link>
                )}
              </div>
            )}
          </div>
        )}
        {loaded && (canReviewAnyApprovals || pendingApprovalsCount > 0) && (
          <Link
            href="/dashboard#approvals"
            title={
              canReviewAnyApprovals
                ? "Review Pending Approval Requests"
                : "View My Pending Change Approval Requests"
            }
            className={`h-7 px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition ${
              pendingApprovalsCount > 0
                ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                : "border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 text-slate-700"
            }`}
          >
            <BellRing
              className={`w-3.5 h-3.5 shrink-0 ${
                pendingApprovalsCount > 0 ? "text-amber-600" : "text-indigo-600"
              }`}
            />
            <span>
              {canReviewAnyApprovals ? "Approvals" : "My Requests"}
            </span>
            <span
              className={`px-1.5 py-0.5 leading-none rounded-full text-[10px] font-bold ${
                pendingApprovalsCount > 0
                  ? "bg-amber-500 text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {pendingApprovalsCount}
            </span>
          </Link>
        )}

        {/* Approval / Rejection Decision Notifications Dropdown */}
        {loaded && approvalNotifications.length > 0 && (
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              title="Approval & Rejection Notifications"
              className={`h-7 px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition cursor-pointer ${
                unreadNotifs.length > 0
                  ? unreadNotifs.some((u) => u.status === "REJECTED")
                    ? "border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
                    : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  : "border-slate-200 hover:border-indigo-300 text-slate-700"
              }`}
            >
              <BellRing className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Notifications</span>
              {unreadNotifs.length > 0 && (
                <span
                  className={`px-1.5 py-0.5 leading-none rounded-full text-[10px] font-bold text-white ${
                    unreadNotifs.some((u) => u.status === "REJECTED")
                      ? "bg-rose-600"
                      : "bg-emerald-600"
                  }`}
                >
                  {unreadNotifs.length}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] sm:w-96 bg-white rounded-2xl border border-slate-200 shadow-2xl z-50 overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div className="text-xs font-bold text-slate-900">
                    Request Decisions ({approvalNotifications.length})
                  </div>
                  <div className="flex items-center gap-2">
                    {unreadNotifs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => dismissNotification(undefined, true)}
                        className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {approvalNotifications.map((item) => {
                    const isRej = item.status === "REJECTED";
                    return (
                      <div
                        key={item.id}
                        className={`p-3.5 text-xs space-y-1 ${
                          !item.requesterNotified
                            ? isRej
                              ? "bg-rose-50/60"
                              : "bg-emerald-50/50"
                            : "bg-white"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              isRej
                                ? "bg-rose-100 text-rose-800"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {isRej ? (
                              <XCircle className="w-3 h-3" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" />
                            )}
                            {isRej ? "Rejected" : "Approved"}
                          </span>
                          {!item.requesterNotified && (
                            <button
                              type="button"
                              onClick={() => dismissNotification(item.id, false)}
                              className="text-[10px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                            >
                              Dismiss
                            </button>
                          )}
                        </div>
                        <div className="font-semibold text-slate-900">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {isRej ? "Rejected by " : "Approved by "}
                          <span className="font-bold text-slate-900">
                            {item.reviewedBy || item.reviewedByRole || "Admin / Manager"}
                          </span>
                          {item.reviewedAt && (
                            <span className="text-slate-400">
                              {" "}
                              • {formatDateTime(item.reviewedAt)}
                            </span>
                          )}
                        </div>
                        {item.reviewNote && (
                          <div className="text-[11px] italic text-slate-700 bg-white/80 border border-slate-200/80 rounded-lg px-2.5 py-1.5">
                            Note: &ldquo;{item.reviewNote}&rdquo;
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {loaded && isDemoOwner && (
          <Link
            href="/demo-control"
            data-testid="header-demo-control-link"
            title="Live Web Demo ON / OFF Remote (GitHub Repo Owner Only)"
            className={`h-7 px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition ${
              demoEnabled
                ? "border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/80 text-emerald-800"
                : "border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                demoEnabled ? "bg-emerald-500" : "bg-rose-500"
              }`}
            />
            <Power className="w-3 h-3 shrink-0" />
            <span className="hidden sm:inline">
              {demoEnabled ? "Demo: ON" : "Demo: OFF"}
            </span>
          </Link>
        )}

        {loaded && canManageAccess && (
          <Link
            href="/settings"
            title="Organization Details, Multi-User Invites & Role Access"
            className={`h-7 px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition ${
              effectivePathname.startsWith("/settings")
                ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                : "border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700 text-slate-700"
            }`}
          >
            <Settings className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span className="hidden sm:inline">Settings</span>
          </Link>
        )}
      </div>

      {loaded && user && (
        <QuickCheckInModal
          open={checkInModalOpen}
          initialMode={checkInModalMode}
          onClose={() => setCheckInModalOpen(false)}
        />
      )}
    </div>
  );
}

interface CollapsedFlyoutSubItem {
  id: string;
  label: string;
  href: string;
  active: boolean;
  access: AccessLevel;
}

interface CollapsedFlyoutState {
  id: string;
  label: string;
  href: string;
  isSectionActive: boolean;
  anchorTop: number;
  anchorHeight: number;
  badge?: string | number;
  subItems?: CollapsedFlyoutSubItem[];
}

type CollapsedFlyoutPayload = Omit<
  CollapsedFlyoutState,
  "anchorTop" | "anchorHeight"
>;

function CollapsedSidebarFlyout({
  flyout,
  isLightSidebar,
  sidebarBg,
  sidebarBorder,
  sidebarText,
  onMouseEnter,
  onMouseLeave,
  onClose,
}: {
  flyout: CollapsedFlyoutState;
  isLightSidebar: boolean;
  sidebarBg: string;
  sidebarBorder: string;
  sidebarText: string;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const flyoutRef = useRef<HTMLDivElement | null>(null);
  const hasSubs = Boolean(flyout.subItems && flyout.subItems.length > 0);

  const computeInitialTop = useCallback(() => {
    if (typeof window === "undefined") return flyout.anchorTop;
    const margin = 8;
    if (!hasSubs) {
      const pillHeight = 36;
      const centered =
        flyout.anchorTop + flyout.anchorHeight / 2 - pillHeight / 2;
      return Math.max(
        margin,
        Math.min(centered, window.innerHeight - pillHeight - margin)
      );
    }
    const estHeight = Math.min(
      window.innerHeight - margin * 2,
      44 + (flyout.subItems?.length || 0) * 34 + 16
    );
    return Math.max(
      margin,
      Math.min(flyout.anchorTop, window.innerHeight - estHeight - margin)
    );
  }, [flyout.anchorTop, flyout.anchorHeight, flyout.subItems?.length, hasSubs]);

  const [top, setTop] = useState<number>(computeInitialTop);

  useLayoutEffect(() => {
    const nextInitial = computeInitialTop();
    const el = flyoutRef.current;
    if (!el || typeof window === "undefined") {
      setTop(nextInitial);
      return;
    }
    const margin = 8;
    const height = el.getBoundingClientRect().height;
    if (!hasSubs) {
      const centered = flyout.anchorTop + flyout.anchorHeight / 2 - height / 2;
      setTop(
        Math.max(margin, Math.min(centered, window.innerHeight - height - margin))
      );
    } else {
      setTop(
        Math.max(
          margin,
          Math.min(flyout.anchorTop, window.innerHeight - height - margin)
        )
      );
    }
  }, [computeInitialTop, flyout.id, flyout.anchorTop, flyout.anchorHeight, hasSubs]);

  const handleBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const next = e.relatedTarget as Node | null;
    if (next && flyoutRef.current?.contains(next)) return;
    onMouseLeave();
  };

  if (!hasSubs) {
    return (
      <div
        ref={flyoutRef}
        role="tooltip"
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        style={{
          position: "fixed",
          left: 76,
          top,
          backgroundColor: sidebarBg,
          borderColor: sidebarBorder,
          color: sidebarText,
        }}
        className={`no-print hidden lg:flex items-center gap-2 z-[70] px-3 py-1.5 rounded-xl border shadow-xl text-xs font-semibold whitespace-nowrap ${
          isLightSidebar ? "text-slate-900" : "text-white"
        }`}
      >
        <span>{flyout.label}</span>
        {flyout.isSectionActive && (
          <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
        )}
        {flyout.badge !== undefined && (
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] leading-none font-bold ${
              isLightSidebar
                ? "bg-slate-200 text-slate-700"
                : "bg-white/15 text-slate-100"
            }`}
          >
            {flyout.badge}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      ref={flyoutRef}
      role="menu"
      aria-label={`${flyout.label} submenu`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onMouseEnter}
      onBlur={handleBlur}
      style={{
        position: "fixed",
        left: 76,
        top,
        maxHeight: "calc(100vh - 16px)",
        backgroundColor: sidebarBg,
        borderColor: sidebarBorder,
        color: sidebarText,
      }}
      className="no-print hidden lg:flex flex-col z-[70] w-60 rounded-2xl border shadow-2xl overflow-hidden"
    >
      <div
        style={{ borderBottomColor: sidebarBorder }}
        className="px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
      >
        <span
          className={`text-xs font-bold tracking-wide truncate ${
            isLightSidebar ? "text-slate-900" : "text-white"
          }`}
        >
          {flyout.label}
        </span>
        {flyout.isSectionActive && (
          <span className="w-2 h-2 rounded-full bg-indigo-400 shrink-0" />
        )}
      </div>
      <div className="p-1.5 space-y-0.5 overflow-y-auto">
        {flyout.subItems!.map((sub) => (
          <Link
            key={sub.id}
            href={sub.href}
            role="menuitem"
            aria-current={sub.active ? "page" : undefined}
            onMouseEnter={() => router.prefetch(sub.href)}
            onFocus={() => router.prefetch(sub.href)}
            onClick={onClose}
            className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs transition-colors duration-150 ${
              sub.active
                ? isLightSidebar
                  ? "bg-indigo-50 text-indigo-700 font-semibold ring-1 ring-indigo-200/80"
                  : "bg-indigo-600/90 text-white font-semibold shadow-2xs"
                : isLightSidebar
                ? "text-slate-700 hover:text-slate-950 hover:bg-slate-100"
                : "text-slate-200/90 hover:text-white hover:bg-white/10"
            }`}
          >
            <span className="truncate">{sub.label}</span>
            {isReadOnlyAccess(sub.access) && (
              <span
                title={
                  sub.access === "READ_ALL"
                    ? "Read-Only (All Data)"
                    : "Read-Only (Own Data)"
                }
                className={`text-[9px] uppercase px-1.5 py-0.5 rounded shrink-0 ${
                  isLightSidebar
                    ? sub.access === "READ_ALL"
                      ? "bg-sky-100 text-sky-800"
                      : "bg-amber-100 text-amber-800"
                    : sub.access === "READ_ALL"
                    ? "bg-sky-950/80 text-sky-300"
                    : "bg-black/30 text-amber-300/90"
                }`}
              >
                {sub.access === "READ_ALL" ? "RO All" : "RO"}
              </span>
            )}
            {sub.access === "REQUEST" && (
              <span
                title="Read & Request Access"
                className={`text-[9px] uppercase px-1.5 py-0.5 rounded shrink-0 ${
                  isLightSidebar
                    ? "bg-indigo-100 text-indigo-700"
                    : "bg-indigo-950/90 text-indigo-300"
                }`}
              >
                REQ
              </span>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}

function SidebarMenu({
  onNavigate,
  isLightSidebar = false,
  collapsed = false,
  onCollapsedItemEnter,
  onCollapsedItemLeave,
  onCollapsedFlyoutClose,
}: {
  onNavigate?: () => void;
  isLightSidebar?: boolean;
  collapsed?: boolean;
  onCollapsedItemEnter?: (
    item: CollapsedFlyoutPayload,
    anchorEl: HTMLElement
  ) => void;
  onCollapsedItemLeave?: () => void;
  onCollapsedFlyoutClose?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentTab = searchParams.get("tab");
  const {
    user,
    moduleAccess,
    policyAccess,
    documentAccess,
    loaded,
    hasPendingNav,
    optimisticPathname,
    optimisticTab,
  } = useWorkspaceSession();
  const role = user?.role;
  const effectivePathname = hasPendingNav ? optimisticPathname : pathname;
  const effectiveTab = hasPendingNav ? optimisticTab : currentTab;

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const activeSec = SIDEBAR_NAVIGATION.find((sec) =>
      matchesSectionPath(effectivePathname, sec.basePath)
    );
    if (activeSec) {
      setExpanded((prev) => ({ ...prev, [activeSec.id]: true }));
    }
  }, [effectivePathname]);

  function toggleExpand(id: string) {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const isMyProfileActive = matchesSectionPath(effectivePathname, "/my-profile");
  const isDownloadsActive = matchesSectionPath(effectivePathname, "/downloads");

  return (
    <nav className="space-y-1 pb-1">
      {/* My Profile link always available at top for Employee self-service convenience */}
      <Link
        href="/my-profile"
        title={collapsed ? undefined : "My Profile"}
        aria-label="My Profile"
        aria-current={isMyProfileActive ? "page" : undefined}
        onMouseEnter={(e) => {
          router.prefetch("/my-profile");
          if (collapsed) {
            onCollapsedItemEnter?.(
              {
                id: "my-profile",
                label: "My Profile",
                href: "/my-profile",
                isSectionActive: isMyProfileActive,
              },
              e.currentTarget
            );
          }
        }}
        onMouseLeave={() => {
          if (collapsed) onCollapsedItemLeave?.();
        }}
        onFocus={(e) => {
          router.prefetch("/my-profile");
          if (collapsed) {
            onCollapsedItemEnter?.(
              {
                id: "my-profile",
                label: "My Profile",
                href: "/my-profile",
                isSectionActive: isMyProfileActive,
              },
              e.currentTarget
            );
          }
        }}
        onBlur={() => {
          if (collapsed) onCollapsedItemLeave?.();
        }}
        onClick={() => {
          onCollapsedFlyoutClose?.();
          onNavigate?.();
        }}
        className={`group flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
          collapsed ? "lg:justify-center lg:px-2" : ""
        } ${
          isMyProfileActive
            ? "bg-indigo-600/95 text-white shadow-xs"
            : isLightSidebar
            ? "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
            : "text-slate-300 hover:bg-white/5 hover:text-white"
        }`}
      >
        <UserCircle2
          className={`w-4 h-4 shrink-0 transition-colors ${
            isMyProfileActive
              ? "text-white"
              : isLightSidebar
              ? "text-slate-500 group-hover:text-slate-700"
              : "text-slate-400 group-hover:text-white"
          }`}
        />
        <span
          className={`text-sm font-semibold truncate ${
            collapsed ? "lg:hidden" : ""
          }`}
        >
          My Profile
        </span>
      </Link>

      {!loaded ? (
        <div aria-hidden="true" className="space-y-1.5 pt-1">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <div
              key={idx}
              className={`h-9 rounded-xl animate-pulse ${
                isLightSidebar ? "bg-slate-200/70" : "bg-white/5"
              }`}
            />
          ))}
        </div>
      ) : (
        SIDEBAR_NAVIGATION.map((sec) => {
          const regMod = MODULE_REGISTRY.find((m) => m.id === sec.id);
          if (regMod) {
            const eff = getEffectiveSectionAccess(
              moduleAccess,
              regMod,
              role,
              policyAccess,
              documentAccess
            );
            if (eff === "NONE") return null;
          }

          const allowedSubItems = sec.subItems
            ? sec.subItems.filter(
                (sub) =>
                  getSubItemAccess(moduleAccess, sec.id, sub.id, role) !== "NONE"
              )
            : undefined;

        if (sec.subItems && allowedSubItems && allowedSubItems.length === 0) {
          return null;
        }

        const Icon = sec.icon;
        const isSectionActive = matchesSectionPath(effectivePathname, sec.basePath);
        const hasSub = Boolean(allowedSubItems && allowedSubItems.length > 0);
        const isOpen = expanded[sec.id] ?? isSectionActive;
        const firstHref =
          allowedSubItems && allowedSubItems.length > 0
            ? allowedSubItems[0].href
            : sec.basePath;
        const activeSubId =
          isSectionActive && allowedSubItems && allowedSubItems.length > 0
            ? effectiveTab && allowedSubItems.some((s) => s.id === effectiveTab)
              ? effectiveTab
              : allowedSubItems[0].id
            : null;

        return (
          <div key={sec.id}>
            <div
              className={`group flex items-center justify-between rounded-xl transition ${
                isSectionActive
                  ? "bg-indigo-600/95 text-white shadow-xs"
                  : isLightSidebar
                  ? "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                  : "text-slate-300 hover:bg-white/5 hover:text-white"
              }`}
            >
              <Link
                href={firstHref}
                title={collapsed ? undefined : sec.label}
                aria-label={sec.label}
                aria-current={isSectionActive && !hasSub ? "page" : undefined}
                onMouseEnter={(e) => {
                  router.prefetch(firstHref);
                  if (collapsed) {
                    onCollapsedItemEnter?.(
                      {
                        id: sec.id,
                        label: sec.label,
                        href: firstHref,
                        isSectionActive,
                        subItems: allowedSubItems
                          ? allowedSubItems.map((sub) => ({
                              id: sub.id,
                              label: sub.label,
                              href: sub.href,
                              active: isSectionActive && sub.id === activeSubId,
                              access: getSubItemAccess(
                                moduleAccess,
                                sec.id,
                                sub.id,
                                role
                              ),
                            }))
                          : undefined,
                      },
                      e.currentTarget
                    );
                  }
                }}
                onMouseLeave={() => {
                  if (collapsed) onCollapsedItemLeave?.();
                }}
                onFocus={(e) => {
                  router.prefetch(firstHref);
                  if (collapsed) {
                    onCollapsedItemEnter?.(
                      {
                        id: sec.id,
                        label: sec.label,
                        href: firstHref,
                        isSectionActive,
                        subItems: allowedSubItems
                          ? allowedSubItems.map((sub) => ({
                              id: sub.id,
                              label: sub.label,
                              href: sub.href,
                              active: isSectionActive && sub.id === activeSubId,
                              access: getSubItemAccess(
                                moduleAccess,
                                sec.id,
                                sub.id,
                                role
                              ),
                            }))
                          : undefined,
                      },
                      e.currentTarget
                    );
                  }
                }}
                onBlur={() => {
                  if (collapsed) onCollapsedItemLeave?.();
                }}
                onClick={() => {
                  onCollapsedFlyoutClose?.();
                  if (hasSub) {
                    setExpanded((prev) => ({ ...prev, [sec.id]: true }));
                  }
                  onNavigate?.();
                }}
                className={`flex items-center gap-3 px-3 py-2.5 flex-1 min-w-0 ${
                  collapsed ? "lg:justify-center lg:px-2" : ""
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    isSectionActive
                      ? "text-white"
                      : isLightSidebar
                      ? "text-slate-500 group-hover:text-slate-700"
                      : "text-slate-400 group-hover:text-white"
                  }`}
                />
                <span
                  className={`text-sm font-semibold truncate ${
                    collapsed ? "lg:hidden" : ""
                  }`}
                >
                  {sec.label}
                </span>
              </Link>

              {hasSub && (
                <button
                  type="button"
                  onClick={() => toggleExpand(sec.id)}
                  className={`p-2.5 cursor-pointer ${
                    collapsed ? "lg:hidden" : ""
                  } ${
                    isSectionActive
                      ? "text-white/90 hover:text-white"
                      : isLightSidebar
                      ? "text-slate-500 hover:text-slate-900"
                      : "text-slate-300 hover:text-white"
                  }`}
                  aria-label={`Toggle ${sec.label} submenu`}
                >
                  {isOpen ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>

            {hasSub && (
              <div
                className={`grid transition-[grid-template-rows,opacity,margin] duration-200 ease-out ${
                  collapsed ? "lg:hidden" : ""
                } ${
                  isOpen
                    ? "grid-rows-[1fr] opacity-100 mt-1"
                    : "grid-rows-[0fr] opacity-0 mt-0 pointer-events-none"
                }`}
              >
                <div className="overflow-hidden">
                  <div
                    className={`ml-3.5 pl-2.5 border-l space-y-0.5 ${
                      isLightSidebar ? "border-slate-200" : "border-white/15"
                    }`}
                  >
                    {allowedSubItems!.map((sub) => {
                      const subActive =
                        isSectionActive && sub.id === activeSubId;
                      const subAccess = getSubItemAccess(
                        moduleAccess,
                        sec.id,
                        sub.id,
                        role
                      );
                      return (
                        <Link
                          key={sub.id}
                          href={sub.href}
                          aria-current={subActive ? "page" : undefined}
                          prefetch={isOpen ? undefined : false}
                          onMouseEnter={() => router.prefetch(sub.href)}
                          onFocus={() => router.prefetch(sub.href)}
                          onClick={onNavigate}
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors duration-150 ${
                            subActive
                              ? isLightSidebar
                                ? "bg-indigo-50 text-indigo-700 font-semibold ring-1 ring-indigo-200/80"
                                : "bg-white/15 text-white font-semibold shadow-2xs"
                              : isLightSidebar
                              ? "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                              : "text-slate-300/80 hover:text-white hover:bg-white/10"
                          }`}
                        >
                          <span className="truncate">{sub.label}</span>
                          {isReadOnlyAccess(subAccess) && (
                            <span
                              title={
                                subAccess === "READ_ALL"
                                  ? "Read-Only (All Data)"
                                  : "Read-Only (Own Data)"
                              }
                              className={`text-[9px] uppercase px-1.5 py-0.2 rounded shrink-0 ml-1 ${
                                isLightSidebar
                                  ? subAccess === "READ_ALL"
                                    ? "bg-sky-100 text-sky-800"
                                    : "bg-amber-100 text-amber-800"
                                  : subAccess === "READ_ALL"
                                  ? "bg-sky-950/80 text-sky-300"
                                  : "bg-black/30 text-amber-300/90"
                              }`}
                            >
                              {subAccess === "READ_ALL" ? "RO All" : "RO"}
                            </span>
                          )}
                          {subAccess === "REQUEST" && (
                            <span
                              title="Read & Request Access"
                              className={`text-[9px] uppercase px-1.5 py-0.2 rounded shrink-0 ml-1 ${
                                isLightSidebar
                                  ? "bg-indigo-100 text-indigo-700"
                                  : "bg-indigo-950/90 text-indigo-300"
                              }`}
                            >
                              REQ
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })
      )}

      {/* Download link visible to all logged-in roles (Desktop Check-In Companion & Mobile App) */}
      <Link
        href="/downloads"
        title={collapsed ? undefined : "Download"}
        aria-label="Download"
        aria-current={isDownloadsActive ? "page" : undefined}
        onMouseEnter={(e) => {
          router.prefetch("/downloads");
          if (collapsed) {
            onCollapsedItemEnter?.(
              {
                id: "downloads",
                label: "Download",
                href: "/downloads",
                isSectionActive: isDownloadsActive,
              },
              e.currentTarget
            );
          }
        }}
        onMouseLeave={() => {
          if (collapsed) onCollapsedItemLeave?.();
        }}
        onFocus={(e) => {
          router.prefetch("/downloads");
          if (collapsed) {
            onCollapsedItemEnter?.(
              {
                id: "downloads",
                label: "Download",
                href: "/downloads",
                isSectionActive: isDownloadsActive,
              },
              e.currentTarget
            );
          }
        }}
        onBlur={() => {
          if (collapsed) onCollapsedItemLeave?.();
        }}
        onClick={() => {
          onCollapsedFlyoutClose?.();
          onNavigate?.();
        }}
        className={`group flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
          collapsed ? "lg:justify-center lg:px-2" : ""
        } ${
          isDownloadsActive
            ? "bg-indigo-600/95 text-white shadow-xs"
            : isLightSidebar
            ? "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
            : "text-slate-300 hover:bg-white/5 hover:text-white"
        }`}
      >
        <Download
          className={`w-4 h-4 shrink-0 transition-colors ${
            isDownloadsActive
              ? "text-white"
              : isLightSidebar
              ? "text-slate-500 group-hover:text-slate-700"
              : "text-slate-400 group-hover:text-white"
          }`}
        />
        <span
          className={`text-sm font-semibold truncate ${
            collapsed ? "lg:hidden" : ""
          }`}
        >
          Download
        </span>
      </Link>
    </nav>
  );
}

function SidebarSettingsLinks({
  userCount,
  isLightSidebar,
  onNavigate,
  collapsed = false,
  onCollapsedItemEnter,
  onCollapsedItemLeave,
  onCollapsedFlyoutClose,
}: {
  userCount: number;
  isLightSidebar: boolean;
  onNavigate?: () => void;
  collapsed?: boolean;
  onCollapsedItemEnter?: (
    item: CollapsedFlyoutPayload,
    anchorEl: HTMLElement
  ) => void;
  onCollapsedItemLeave?: () => void;
  onCollapsedFlyoutClose?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const {
    canManageAccess,
    hasPendingNav,
    optimisticPathname,
  } = useWorkspaceSession();

  if (!canManageAccess) return null;

  const effectivePathname = hasPendingNav ? optimisticPathname : pathname;
  const isSettingsSection = matchesSectionPath(effectivePathname, "/settings");

  return (
    <Link
      href="/settings"
      aria-current={isSettingsSection ? "page" : undefined}
      aria-label="Settings"
      title={
        collapsed
          ? undefined
          : "Settings — Organization, Date & Time, Users & Role Access"
      }
      onMouseEnter={(e) => {
        router.prefetch("/settings");
        if (collapsed) {
          onCollapsedItemEnter?.(
            {
              id: "settings",
              label: "Settings",
              href: "/settings",
              isSectionActive: isSettingsSection,
              badge: userCount,
            },
            e.currentTarget
          );
        }
      }}
      onMouseLeave={() => {
        if (collapsed) onCollapsedItemLeave?.();
      }}
      onFocus={(e) => {
        router.prefetch("/settings");
        if (collapsed) {
          onCollapsedItemEnter?.(
            {
              id: "settings",
              label: "Settings",
              href: "/settings",
              isSectionActive: isSettingsSection,
              badge: userCount,
            },
            e.currentTarget
          );
        }
      }}
      onBlur={() => {
        if (collapsed) onCollapsedItemLeave?.();
      }}
      onClick={() => {
        onCollapsedFlyoutClose?.();
        onNavigate?.();
      }}
      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
        collapsed ? "lg:justify-center lg:px-0 lg:py-2.5" : ""
      } ${
        isSettingsSection
          ? "bg-indigo-600 text-white"
          : isLightSidebar
          ? "bg-slate-100 hover:bg-slate-200 text-slate-700"
          : "bg-white/10 hover:bg-white/15 text-slate-200"
      }`}
    >
      <span className="flex items-center gap-2 truncate">
        <Settings
          className={`w-4 h-4 shrink-0 ${
            isSettingsSection
              ? "text-white"
              : isLightSidebar
              ? "text-indigo-600"
              : "text-indigo-300"
          }`}
        />
        <span className={`truncate ${collapsed ? "lg:hidden" : ""}`}>
          Settings
        </span>
      </span>
      <span
        className={`px-1.5 py-0.5 rounded text-[10px] shrink-0 ${
          collapsed ? "lg:hidden" : ""
        } ${
          isSettingsSection
            ? "bg-white/20 text-white"
            : isLightSidebar
            ? "bg-slate-200 text-slate-700"
            : "bg-black/30 text-slate-200"
        }`}
      >
        {userCount}
      </span>
    </Link>
  );
}

function MobileBottomNav({
  mobileMenuOpen,
  onToggleMenu,
  onCloseMenu,
}: {
  mobileMenuOpen: boolean;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
}) {
  const pathname = usePathname();
  const {
    user,
    moduleAccess,
    policyAccess,
    documentAccess,
    hasPendingNav,
    optimisticPathname,
  } = useWorkspaceSession();
  const role = user?.role;
  const effectivePathname = hasPendingNav ? optimisticPathname : pathname;

  const dashboardMod = MODULE_REGISTRY.find((m) => m.id === "dashboard");
  const canDashboard = dashboardMod
    ? getEffectiveSectionAccess(
        moduleAccess,
        dashboardMod,
        role,
        policyAccess,
        documentAccess
      ) !== "NONE"
    : true;
  const dashboardHref = canDashboard
    ? "/dashboard"
    : getFirstAllowedHref(moduleAccess, role);

  const attendanceSec = SIDEBAR_NAVIGATION.find((s) => s.id === "attendance");
  const allowedAttendanceSubs = attendanceSec?.subItems
    ? attendanceSec.subItems.filter(
        (sub) => getSubItemAccess(moduleAccess, "attendance", sub.id, role) !== "NONE"
      )
    : [];
  const attendanceHref =
    allowedAttendanceSubs.length > 0
      ? allowedAttendanceSubs[0].href
      : "/attendance";

  const payrollSec = SIDEBAR_NAVIGATION.find((s) => s.id === "payroll");
  const allowedPayrollSubs = payrollSec?.subItems
    ? payrollSec.subItems.filter(
        (sub) => getSubItemAccess(moduleAccess, "payroll", sub.id, role) !== "NONE"
      )
    : [];
  const canMonthlyPayroll =
    getSubItemAccess(moduleAccess, "payroll", "monthly-payroll", role) !== "NONE";
  const payrollLabel = canMonthlyPayroll ? "Payroll" : "Slips";
  const payrollHref =
    allowedPayrollSubs.length > 0
      ? canMonthlyPayroll
        ? allowedPayrollSubs.find((s) => s.id === "monthly-payroll")?.href ||
          allowedPayrollSubs[0].href
        : allowedPayrollSubs[0].href
      : "/payroll";

  const isDashboardActive =
    !mobileMenuOpen && matchesSectionPath(effectivePathname, "/dashboard");
  const isAttendanceActive =
    !mobileMenuOpen && matchesSectionPath(effectivePathname, "/attendance");
  const isPayrollActive =
    !mobileMenuOpen && matchesSectionPath(effectivePathname, "/payroll");
  const isProfileActive =
    !mobileMenuOpen && matchesSectionPath(effectivePathname, "/my-profile");

  return (
    <nav
      aria-label="Mobile quick navigation"
      style={{ backgroundColor: "var(--org-topbar-bg, #ffffff)" }}
      className="lg:hidden workspace-theme-surface fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 no-print pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-15 px-1">
        <Link
          href={dashboardHref}
          onClick={onCloseMenu}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition min-w-0 ${
            isDashboardActive
              ? "text-indigo-600"
              : "text-slate-500 hover:text-indigo-600"
          }`}
        >
          <LayoutDashboard className="w-5 h-5 shrink-0" />
          <span className="truncate max-w-full">Dashboard</span>
        </Link>

        <Link
          href={attendanceHref}
          onClick={onCloseMenu}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition min-w-0 ${
            isAttendanceActive
              ? "text-indigo-600"
              : "text-slate-500 hover:text-indigo-600"
          }`}
        >
          <CalendarCheck className="w-5 h-5 shrink-0" />
          <span className="truncate max-w-full">Attendance</span>
        </Link>

        <Link
          href={payrollHref}
          onClick={onCloseMenu}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition min-w-0 ${
            isPayrollActive
              ? "text-indigo-600"
              : "text-slate-500 hover:text-indigo-600"
          }`}
        >
          <Wallet className="w-5 h-5 shrink-0" />
          <span className="truncate max-w-full">{payrollLabel}</span>
        </Link>

        <Link
          href="/my-profile"
          onClick={onCloseMenu}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition min-w-0 ${
            isProfileActive
              ? "text-indigo-600"
              : "text-slate-500 hover:text-indigo-600"
          }`}
        >
          <UserCircle2 className="w-5 h-5 shrink-0" />
          <span className="truncate max-w-full">Profile</span>
        </Link>

        <button
          type="button"
          onClick={onToggleMenu}
          aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={mobileMenuOpen}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition min-w-0 cursor-pointer ${
            mobileMenuOpen
              ? "text-indigo-600"
              : "text-slate-500 hover:text-indigo-600"
          }`}
        >
          {mobileMenuOpen ? (
            <X className="w-5 h-5 shrink-0" />
          ) : (
            <Menu className="w-5 h-5 shrink-0" />
          )}
          <span className="truncate max-w-full">Menu</span>
        </button>
      </div>
    </nav>
  );
}

function shouldHideInReadOnly(el: HTMLElement): boolean {
  if (el.getAttribute("data-ro-keep") === "true") return false;
  if (el.closest("[data-ro-keep='true']")) return false;

  const tag = el.tagName.toLowerCase();
  if (tag === "label" && !el.querySelector("input[type='file']")) {
    return false;
  }

  const rawText = (el.textContent || "").replace(/\s+/g, " ").trim();
  const lowerText = rawText.toLowerCase();
  const titleText = (
    (el.getAttribute("title") || "") +
    " " +
    (el.getAttribute("aria-label") || "")
  )
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  const combined = `${lowerText} ${titleText}`.trim();

  if (tag === "a") {
    return (
      el.hasAttribute("download") ||
      rawText.startsWith("+") ||
      titleText.includes("invite")
    );
  }
  if (tag === "button" && el.getAttribute("type") === "submit") {
    return true;
  }

  // Keep view / navigation / sub-tab / filter / acknowledge / modal close controls
  if (
    lowerText.startsWith("attendance to validate") ||
    /^(view|read policy|i have read & acknowledge|dismiss|close|cancel|refresh|table view|horilla card view|inventory items|stock in\/out history|active|archived|all|pending|pending only|all history)$/.test(
      lowerText
    )
  ) {
    return false;
  }

  // Icon-based detection for Import, Export, Add, Edit, Delete, Save, Archive
  if (
    el.querySelector(
      ".lucide-upload, .lucide-download, .lucide-trash-2, .lucide-trash, .lucide-square-pen, .lucide-pen, .lucide-pencil, .lucide-edit-3, .lucide-user-plus, .lucide-plus, .lucide-save, .lucide-archive, .lucide-archive-restore"
    )
  ) {
    return true;
  }

  if (rawText.startsWith("+")) {
    return true;
  }

  if (
    /\b(import|export|download csv|add new|create new|create |add first|add item|add employee|add holiday|add policy|add leave|add stock|record leave|apply leave|upload|issue tds|delete|remove|archive|activate|restore|edit|save|update|finalize|mark all paid|marked paid|mark paid|mark unmarked|mark returned|validate|approve|reject|stock in|stock out|adjust|load country preset)\b/.test(
      combined
    )
  ) {
    return true;
  }

  return false;
}

function shouldHideInRequestOnly(el: HTMLElement): boolean {
  if (el.getAttribute("data-ro-keep") === "true") return false;
  if (el.closest("[data-ro-keep='true']")) return false;
  if (el.closest("nav") || el.closest("[role='tablist']")) return false;

  const tag = el.tagName.toLowerCase();
  const rawText = (el.textContent || "").replace(/\s+/g, " ").trim();
  const lowerText = rawText.toLowerCase();
  const titleText = (
    el.getAttribute("title") ||
    el.getAttribute("aria-label") ||
    ""
  )
    .trim()
    .toLowerCase();
  const combined = `${lowerText} ${titleText}`.trim();

  if (tag === "a") {
    return el.hasAttribute("download") || combined.includes("export") || combined.includes("download csv");
  }

  if (tag === "label") {
    const fileInput = el.querySelector("input[type='file']");
    if (!fileInput) return false;
    // Allow own document attachment inside an active request/upload modal, block CSV imports
    if (combined.includes("import")) return true;
    if (el.closest("[role='dialog'], .fixed")) return false;
    return true;
  }

  // Never hide submit/cancel buttons inside open request modals
  if (el.closest("form") && el.getAttribute("type") === "submit") {
    return false;
  }

  // Hide destructive / edit / archive / export / import icons
  if (
    el.querySelector(
      ".lucide-trash-2, .lucide-trash, .lucide-square-pen, .lucide-pen, .lucide-pencil, .lucide-edit-3, .lucide-archive, .lucide-archive-restore"
    )
  ) {
    return true;
  }

  // Hide non-request CRUD, Import, Export, Edit, Update, Delete, Approve/Reject actions
  if (
    /\b(import csv|import excel|export csv|export excel|export view|download csv|add item|add employee|add holiday|add policy|add stock|add batch|register new asset|issue tds|delete|remove|archive|restore|finalize|mark all paid|marked paid|mark paid|mark unmarked|mark returned|approve|reject|stock in|stock out|load country preset)\b/.test(
      combined
    )
  ) {
    return true;
  }

  return false;
}

function RouteAccessGuard({
  children,
  scrollContainerRef,
  onRouteSettled,
}: {
  children: React.ReactNode;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onRouteSettled?: () => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentTab = searchParams.get("tab");
  const routeKey = `${pathname}?tab=${currentTab || ""}`;
  const parentSession = useWorkspaceSession();
  const {
    loaded,
    user,
    moduleAccess,
    policyAccess,
    documentAccess,
    isSwitchingOrg,
  } = parentSession;
  const mainRef = useRef<HTMLElement | null>(null);
  const prevRouteKeyRef = useRef<string>(routeKey);

  useLayoutEffect(() => {
    if (prevRouteKeyRef.current !== routeKey) {
      prevRouteKeyRef.current = routeKey;
      onRouteSettled?.();
      if (typeof window !== "undefined" && !window.location.hash) {
        if (scrollContainerRef?.current) {
          scrollContainerRef.current.scrollTop = 0;
        }
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      }
    }
  }, [routeKey, scrollContainerRef, onRouteSettled]);

  const resolved = useMemo(
    () =>
      resolveCurrentRouteAccess(
        pathname,
        currentTab,
        moduleAccess,
        user?.role,
        policyAccess,
        documentAccess
      ),
    [
      pathname,
      currentTab,
      moduleAccess,
      user?.role,
      policyAccess,
      documentAccess,
    ]
  );

  const routeSessionValue = useMemo<WorkspaceSessionContextValue>(
    () => ({
      ...parentSession,
      currentRouteAccess: loaded ? resolved.access : "READ",
    }),
    [parentSession, loaded, resolved.access]
  );

  const isReadOnlyLevel = isReadOnlyAccess(resolved.access);
  const isAllScopeRead = isAllDataAccess(resolved.access);

  const fallbackHref = useMemo(
    () => getFirstAllowedHref(moduleAccess, user?.role),
    [moduleAccess, user?.role]
  );

  useLayoutEffect(() => {
    const root = mainRef.current;
    if (!root) return;

    const clearHidden = () => {
      root.querySelectorAll("[data-ro-hidden='true']").forEach((node) => {
        node.removeAttribute("data-ro-hidden");
      });
    };

    if (
      !loaded ||
      (!isReadOnlyLevel && resolved.access !== "REQUEST")
    ) {
      clearHidden();
      return;
    }

    const checkShouldHide = isReadOnlyLevel
      ? shouldHideInReadOnly
      : shouldHideInRequestOnly;

    const sweep = () => {
      const candidates = root.querySelectorAll<HTMLElement>(
        "button, a, label"
      );
      candidates.forEach((el) => {
        if (checkShouldHide(el)) {
          if (el.getAttribute("data-ro-hidden") !== "true") {
            el.setAttribute("data-ro-hidden", "true");
          }
        } else if (el.getAttribute("data-ro-hidden") === "true") {
          el.removeAttribute("data-ro-hidden");
        }
      });
    };

    sweep();
    const observer = new MutationObserver(() => {
      sweep();
    });
    observer.observe(root, {
      childList: true,
      subtree: true,
    });

    return () => {
      observer.disconnect();
    };
  }, [loaded, isReadOnlyLevel, resolved.access, pathname, currentTab]);

  function handleReadOnlyCapture(e: React.FormEvent<HTMLDivElement>) {
    if (isReadOnlyLevel) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function handleReadOnlyClickCapture(e: React.MouseEvent<HTMLDivElement>) {
    if (!isReadOnlyLevel && resolved.access !== "REQUEST") return;
    const target = e.target as HTMLElement | null;
    const btn = target?.closest("button, a[download]") as HTMLElement | null;
    if (!btn) return;
    const blocked = isReadOnlyLevel
      ? shouldHideInReadOnly(btn)
      : shouldHideInRequestOnly(btn);
    if (blocked) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  if (loaded && resolved.access === "NONE") {
    return (
      <div className="p-8 max-w-xl mx-auto mt-12">
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            Module Access Restricted
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Your current role (
            <span className="font-semibold text-slate-800">
              {user?.role || "User"}
            </span>
            ) does not have access to this module or sub-module. Only permitted
            modules are shown in your sidebar.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Link
              href={fallbackHref}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition"
            >
              Go to Allowed Workspace
            </Link>
            <Link
              href="/my-profile"
              className="px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold transition"
            >
              Open My Profile
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <WorkspaceSessionContext.Provider value={routeSessionValue}>
      <div
        data-readonly={isReadOnlyLevel ? "true" : "false"}
        data-access-restricted={
          !loaded || isReadOnlyLevel || resolved.access === "REQUEST"
            ? "true"
            : "false"
        }
        onSubmitCapture={handleReadOnlyCapture}
        onClickCapture={handleReadOnlyClickCapture}
        className="flex-1 min-w-0 max-w-full overflow-x-hidden flex flex-col"
      >
        {loaded && isReadOnlyLevel && (
          <div
            className={`no-print border-b px-5 sm:px-8 py-2 flex items-center justify-between gap-2 text-xs ${
              isAllScopeRead
                ? "bg-sky-50 border-sky-200/80 text-sky-950"
                : "bg-amber-50 border-amber-200/80 text-amber-900"
            }`}
          >
            <div className="flex items-center gap-2 font-medium">
              <Eye
                className={`w-4 h-4 shrink-0 ${
                  isAllScopeRead ? "text-sky-600" : "text-amber-600"
                }`}
              />
              {isAllScopeRead ? (
                <span>
                  <b>Read-Only (All Data):</b> Your role (<b>{user?.role}</b>)
                  can view everyone&apos;s records in your assigned organization(s)
                  — creating, editing &amp; deleting are disabled.
                </span>
              ) : (
                <span>
                  <b>Read-Only (Own Data):</b> Your role (<b>{user?.role}</b>)
                  has view-only permission on your own records in this section.
                </span>
              )}
            </div>
            <span
              className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase shrink-0 ${
                isAllScopeRead
                  ? "bg-sky-200/80 text-sky-950"
                  : "bg-amber-200/70 text-amber-900"
              }`}
            >
              {isAllScopeRead ? "Read Only (All)" : "Read Only (Own)"}
            </span>
          </div>
        )}
        {loaded && resolved.access === "REQUEST" && (
          <div className="no-print bg-indigo-50/90 border-b border-indigo-200/80 px-5 sm:px-8 py-2 flex items-center justify-between gap-2 text-xs text-indigo-950">
            <div className="flex items-center gap-2 font-medium">
              <Shield className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                <b>Read &amp; Request Access:</b> Your role (<b>{user?.role}</b>)
                can view records and submit requests where available — add,
                import, export, edit &amp; delete are disabled.
              </span>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-indigo-600 text-white font-bold text-[10px] uppercase shrink-0">
              Read &amp; Request
            </span>
          </div>
        )}
        <main
          ref={mainRef}
          className={`flex-1 min-w-0 max-w-full overflow-x-hidden min-h-[calc(100vh-3.25rem)] pb-20 lg:pb-0 opspulse-page-enter ${
            isSwitchingOrg ? "opspulse-org-switching" : ""
          }`}
        >
          {children}
        </main>
      </div>
    </WorkspaceSessionContext.Provider>
  );
}

function ApprovalDecisionNotificationBanner() {
  const { approvalNotifications, dismissNotification } = useWorkspaceSession();
  const unread = useMemo(
    () => approvalNotifications.filter((n) => !n.requesterNotified),
    [approvalNotifications]
  );

  if (unread.length === 0) return null;

  return (
    <div className="no-print px-5 sm:px-8 pt-3 space-y-2">
      {unread.map((item) => {
        const isRej = item.status === "REJECTED";
        const reviewerLabel =
          item.reviewedBy || item.reviewedByRole || "Admin / Manager";
        return (
          <div
            key={item.id}
            className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs text-xs sm:text-sm ${
              isRej
                ? "bg-rose-50 border-rose-200 text-rose-950"
                : "bg-emerald-50 border-emerald-200 text-emerald-950"
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              {isRej ? (
                <XCircle className="w-4.5 h-4.5 text-rose-600 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 space-y-0.5">
                <div>
                  <span className="font-bold">
                    {isRej
                      ? "Update Request Rejected: "
                      : "Update Request Approved: "}
                  </span>
                  <span className="font-semibold">&ldquo;{item.title}&rdquo;</span>{" "}
                  was {isRej ? "rejected" : "approved"} by{" "}
                  <span className="font-bold underline decoration-dotted">
                    {reviewerLabel}
                  </span>
                  {isRej
                    ? " — Your record remains at its previous approved value."
                    : " — Your requested change has been applied!"}
                </div>
                {item.reviewNote && (
                  <div className="text-xs opacity-90">
                    <span className="font-semibold">Reviewer Note:</span>{" "}
                    &ldquo;{item.reviewNote}&rdquo;
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => dismissNotification(item.id, false)}
              className={`px-3 py-1 rounded-xl text-xs font-semibold border transition cursor-pointer shrink-0 ${
                isRej
                  ? "bg-white border-rose-200 text-rose-800 hover:bg-rose-100"
                  : "bg-white border-emerald-200 text-emerald-800 hover:bg-emerald-100"
              }`}
            >
              Dismiss
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function PersistentWorkspaceShell({
  children,
  initialSession = null,
}: {
  children: React.ReactNode;
  initialSession?: SessionSnapshot | null;
}) {
  const pathname = usePathname();
  const isStandaloneRoute =
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/demo-control" ||
    pathname.startsWith("/demo-control/") ||
    pathname === "/repo-share" ||
    pathname.startsWith("/repo-share/") ||
    pathname === "/accept-invite" ||
    pathname.startsWith("/accept-invite/") ||
    pathname === "/verify-email" ||
    pathname.startsWith("/verify-email/") ||
    pathname === "/reset-password" ||
    pathname.startsWith("/reset-password/") ||
    pathname === "/desktop-checkin" ||
    pathname.startsWith("/desktop-checkin/");

  useEffect(() => {
    if (isStandaloneRoute) {
      cachedSessionSnapshot = null;
      lastSessionFetchAt = 0;
    }
  }, [isStandaloneRoute]);

  if (isStandaloneRoute) {
    return <>{children}</>;
  }

  return <AppShell initialSession={initialSession}>{children}</AppShell>;
}

export default function AppShell({
  children,
  initialSession = null,
}: {
  children: React.ReactNode;
  initialSession?: SessionSnapshot | null;
}) {
  const alreadyInsideShell = useContext(InsideAppShellContext);
  if (alreadyInsideShell) {
    return <>{children}</>;
  }
  return (
    <AppShellContainer initialSession={initialSession}>
      {children}
    </AppShellContainer>
  );
}

function AppShellContainer({
  children,
  initialSession = null,
}: {
  children: React.ReactNode;
  initialSession?: SessionSnapshot | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);

  const seedSnapshot =
    initialSession ??
    (typeof window !== "undefined" ? cachedSessionSnapshot : null);
  const hasInitialSeedRef = useRef(Boolean(seedSnapshot));

  const [loaded, setLoaded] = useState<boolean>(() => Boolean(seedSnapshot));
  const [currentUser, setCurrentUser] = useState<WorkspaceUser | null>(
    () => seedSnapshot?.user ?? null
  );
  const [userCount, setUserCount] = useState<number>(
    () => seedSnapshot?.userCount ?? 1
  );
  const [roleLabel, setRoleLabel] = useState<string>(
    () => seedSnapshot?.roleLabel ?? "User"
  );
  const [moduleAccess, setModuleAccess] = useState<ModuleAccessMap>(
    () => seedSnapshot?.moduleAccess ?? buildAllModuleAccess("NONE")
  );
  const [profileAccess, setProfileAccess] = useState<ProfileAccessMap>(
    () => seedSnapshot?.profileAccess ?? buildAllProfileAccess("READ")
  );
  const [documentAccess, setDocumentAccess] = useState<DocumentAccessConfig>(
    () => seedSnapshot?.documentAccess ?? getDefaultDocumentAccess("EMPLOYEE")
  );
  const [policyAccess, setPolicyAccess] = useState<PolicyAccessLevel>(
    () => seedSnapshot?.policyAccess ?? "READ"
  );
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState<number>(
    () => seedSnapshot?.pendingApprovalsCount ?? 0
  );
  const [approvalNotifications, setApprovalNotifications] = useState<
    ApprovalNotificationItem[]
  >(() => seedSnapshot?.approvalNotifications ?? []);
  const [organization, setOrganization] = useState<OrganizationInfo>(
    () => seedSnapshot?.organization ?? DEFAULT_ORG
  );
  const [organizations, setOrganizations] = useState<OrganizationInfo[]>(
    () => seedSnapshot?.organizations ?? [DEFAULT_ORG]
  );
  const [activeOrganizationId, setActiveOrganizationId] = useState<string>(
    () => seedSnapshot?.activeOrganizationId ?? "default"
  );
  const [demoEnabledState, setDemoEnabledState] = useState<boolean>(
    () => seedSnapshot?.demoEnabled !== false
  );
  const [demoOwnerState, setDemoOwnerState] = useState<boolean>(
    () => Boolean(seedSnapshot?.isDemoOwner)
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isSwitchingOrg, setIsSwitchingOrg] = useState(false);
  const [collapsedFlyout, setCollapsedFlyout] =
    useState<CollapsedFlyoutState | null>(null);
  const flyoutCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelFlyoutClose = useCallback(() => {
    if (flyoutCloseTimerRef.current) {
      clearTimeout(flyoutCloseTimerRef.current);
      flyoutCloseTimerRef.current = null;
    }
  }, []);

  const closeFlyoutImmediately = useCallback(() => {
    cancelFlyoutClose();
    setCollapsedFlyout(null);
  }, [cancelFlyoutClose]);

  const scheduleFlyoutClose = useCallback(() => {
    cancelFlyoutClose();
    flyoutCloseTimerRef.current = setTimeout(() => {
      setCollapsedFlyout(null);
      flyoutCloseTimerRef.current = null;
    }, 140);
  }, [cancelFlyoutClose]);

  const openCollapsedFlyout = useCallback(
    (item: CollapsedFlyoutPayload, anchorEl: HTMLElement) => {
      if (!sidebarCollapsed) return;
      if (typeof window !== "undefined" && window.innerWidth < 1024) return;
      cancelFlyoutClose();
      const rect = anchorEl.getBoundingClientRect();
      setCollapsedFlyout({
        ...item,
        anchorTop: rect.top,
        anchorHeight: rect.height,
      });
    },
    [sidebarCollapsed, cancelFlyoutClose]
  );

  useEffect(() => {
    if (!sidebarCollapsed) {
      closeFlyoutImmediately();
    }
  }, [sidebarCollapsed, closeFlyoutImmediately]);

  useEffect(() => {
    closeFlyoutImmediately();
  }, [pathname, closeFlyoutImmediately]);

  useEffect(() => {
    if (!collapsedFlyout) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeFlyoutImmediately();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [collapsedFlyout, closeFlyoutImmediately]);

  useEffect(() => {
    return () => {
      if (flyoutCloseTimerRef.current) {
        clearTimeout(flyoutCloseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("samanvay_sidebar_collapsed");
      if (saved === "1" || saved === "true") {
        setSidebarCollapsed(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(
          "samanvay_sidebar_collapsed",
          next ? "1" : "0"
        );
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);
  const [pendingNav, setPendingNav] = useState<{
    pathname: string;
    tab: string | null;
  } | null>(null);
  const skipNextSelfRefreshRef = useRef(false);
  const prevInitialSnapshotKeyRef = useRef<string>(
    buildInitialSessionKey(initialSession)
  );
  const lastSyncedChromeKeyRef = useRef<string>("");

  const syncOrgBrowserChrome = useCallback(
    (org: OrganizationInfo, force = false) => {
      if (typeof document === "undefined") return;
      const { key, faviconHref, title } = buildOrgBrowserChromeKey(org);
      if (!force && lastSyncedChromeKeyRef.current === key) return;
      lastSyncedChromeKeyRef.current = key;
      syncBrowserFavicon(faviconHref);
      document.title = title;
    },
    []
  );

  const clearNavigating = useCallback(() => {
    if (navTimerRef.current) {
      clearTimeout(navTimerRef.current);
      navTimerRef.current = null;
    }
    setIsNavigating(false);
    setPendingNav(null);
  }, []);

  const handleShellLinkClickCapture = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) {
        return;
      }
      const rawHref = anchor.getAttribute("href") || "";
      if (!rawHref.startsWith("/") || rawHref.startsWith("//")) return;

      try {
        const nextUrl = new URL(rawHref, window.location.origin);
        if (nextUrl.pathname === window.location.pathname) {
          e.preventDefault();
          if (nextUrl.search !== window.location.search) {
            window.history.pushState(null, "", rawHref);
          }
          setMobileMenuOpen(false);
          clearNavigating();
          return;
        }
        const curKey = `${window.location.pathname}?tab=${new URLSearchParams(window.location.search).get("tab") || ""}`;
        const nextKey = `${nextUrl.pathname}?tab=${nextUrl.searchParams.get("tab") || ""}`;
        if (curKey !== nextKey) {
          setPendingNav({
            pathname: nextUrl.pathname,
            tab: nextUrl.searchParams.get("tab"),
          });
          setIsNavigating(true);
          if (navTimerRef.current) clearTimeout(navTimerRef.current);
          navTimerRef.current = setTimeout(() => {
            setIsNavigating(false);
            setPendingNav(null);
          }, 4000);
        }
      } catch {
        // ignore malformed URL
      }
    },
    [clearNavigating]
  );

  const applySnapshot = useCallback((snapshot: SessionSnapshot) => {
    setCurrentUser(snapshot.user);
    setRoleLabel(snapshot.roleLabel);
    setModuleAccess(snapshot.moduleAccess);
    setProfileAccess(snapshot.profileAccess);
    setDocumentAccess(snapshot.documentAccess);
    setPolicyAccess(snapshot.policyAccess);
    setPendingApprovalsCount(snapshot.pendingApprovalsCount);
    setApprovalNotifications(snapshot.approvalNotifications);
    setOrganization(snapshot.organization);
    setOrganizations(
      snapshot.organizations && snapshot.organizations.length > 0
        ? snapshot.organizations
        : [snapshot.organization]
    );
    setActiveOrganizationId(
      snapshot.activeOrganizationId || snapshot.organization.id || "default"
    );
    setDemoEnabledState(snapshot.demoEnabled !== false);
    setDemoOwnerState(Boolean(snapshot.isDemoOwner));
    setUserCount(snapshot.userCount);
    setLoaded(true);
  }, []);

  const fetchSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.status === 503) {
        if (typeof window !== "undefined") {
          cachedSessionSnapshot = null;
          lastSessionFetchAt = 0;
        }
        router.replace("/login?paused=1");
        return;
      }
      if (res.ok) {
        const data = await res.json();
        const snapshot = parseApiSessionSnapshot(data);
        if (typeof window !== "undefined") {
          cachedSessionSnapshot = snapshot;
          lastSessionFetchAt = Date.now();
        }
        applySnapshot(snapshot);
      }
    } catch {
      // ignore
    } finally {
      setLoaded(true);
    }
  }, [applySnapshot, router]);

  const switchOrganization = useCallback(
    async (orgId: string): Promise<boolean> => {
      const cleanId = orgId.trim();
      if (!cleanId) return false;
      if (cleanId === activeOrganizationId) return true;

      const prevOrgId = activeOrganizationId;
      const prevOrg = organization;
      const optimisticTarget = organizations.find(
        (o) => (o.id || "default") === cleanId
      );

      // 0ms optimistic UI transition
      setActiveOrganizationId(cleanId);
      if (optimisticTarget) {
        setOrganization(optimisticTarget);
        syncOrgBrowserChrome(optimisticTarget, true);
      }
      setIsSwitchingOrg(true);

      try {
        const res = await fetch("/api/organization/switch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ organizationId: cleanId }),
        });
        if (!res.ok) {
          setActiveOrganizationId(prevOrgId);
          setOrganization(prevOrg);
          syncOrgBrowserChrome(prevOrg, true);
          return false;
        }
        const data = await res.json();
        const nextOrg: OrganizationInfo = data.organization
          ? {
              ...DEFAULT_ORG,
              ...data.organization,
              portalTheme: parsePortalThemeConfig(data.organization.portalTheme),
            }
          : optimisticTarget || prevOrg;
        const nextOrgs: OrganizationInfo[] =
          Array.isArray(data.organizations) && data.organizations.length > 0
            ? data.organizations.map((o: Partial<OrganizationInfo>) => ({
                ...DEFAULT_ORG,
                ...o,
                portalTheme: parsePortalThemeConfig(o.portalTheme),
              }))
            : organizations;
        const nextActiveOrgId = String(data.activeOrganizationId || cleanId);

        setOrganization(nextOrg);
        setOrganizations(nextOrgs);
        setActiveOrganizationId(nextActiveOrgId);
        syncOrgBrowserChrome(nextOrg, !optimisticTarget);

        if (cachedSessionSnapshot) {
          cachedSessionSnapshot = {
            ...cachedSessionSnapshot,
            organization: nextOrg,
            organizations: nextOrgs,
            activeOrganizationId: nextActiveOrgId,
          };
          lastSessionFetchAt = Date.now();
        }

        if (typeof window !== "undefined") {
          skipNextSelfRefreshRef.current = true;
          window.dispatchEvent(new Event("opspulse:session-refresh"));
        }
        return true;
      } catch {
        setActiveOrganizationId(prevOrgId);
        setOrganization(prevOrg);
        syncOrgBrowserChrome(prevOrg, true);
        return false;
      } finally {
        setIsSwitchingOrg(false);
      }
    },
    [activeOrganizationId, organization, organizations, syncOrgBrowserChrome]
  );

  const dismissNotification = useCallback(
    async (id?: string, markAll?: boolean) => {
      try {
        await fetch("/api/approvals", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(markAll ? { markAllRead: true } : { id }),
        });
        setApprovalNotifications((prev) =>
          prev.map((n) =>
            markAll || n.id === id ? { ...n, requesterNotified: true } : n
          )
        );
      } catch {}
    },
    []
  );

  useEffect(() => {
    if (!initialSession) return;
    const nextKey = buildInitialSessionKey(initialSession);
    if (prevInitialSnapshotKeyRef.current === nextKey) return;
    prevInitialSnapshotKeyRef.current = nextKey;
    cachedSessionSnapshot = initialSession;
    lastSessionFetchAt = Date.now();
    applySnapshot(initialSession);
  }, [initialSession, applySnapshot]);

  useEffect(() => {
    if (!hasInitialSeedRef.current) {
      fetchSession();
    }
    const onRefresh = () => {
      if (skipNextSelfRefreshRef.current) {
        skipNextSelfRefreshRef.current = false;
        return;
      }
      fetchSession();
    };
    const onFocus = () => {
      if (Date.now() - lastSessionFetchAt >= 15000) {
        fetchSession();
      }
    };
    window.addEventListener("opspulse:session-refresh", onRefresh);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("opspulse:session-refresh", onRefresh);
      window.removeEventListener("focus", onFocus);
    };
  }, [fetchSession]);

  // Polite sequential background prefetcher for permitted top-level workspace modules
  useEffect(() => {
    if (!loaded || !currentUser?.role) return;
    const role = currentUser.role;
    const candidates: string[] = [];
    if (!prefetchedHrefs.has("/my-profile")) {
      candidates.push("/my-profile");
    }
    if (!prefetchedHrefs.has("/downloads")) {
      candidates.push("/downloads");
    }
    for (const sec of SIDEBAR_NAVIGATION) {
      const regMod = MODULE_REGISTRY.find((m) => m.id === sec.id);
      if (regMod) {
        const eff = getEffectiveSectionAccess(
          moduleAccess,
          regMod,
          role,
          policyAccess,
          documentAccess
        );
        if (eff === "NONE") continue;
      }
      const allowedSubs = sec.subItems
        ? sec.subItems.filter(
            (sub) =>
              getSubItemAccess(moduleAccess, sec.id, sub.id, role) !== "NONE"
          )
        : undefined;
      if (sec.subItems && allowedSubs && allowedSubs.length === 0) continue;
      const firstHref =
        allowedSubs && allowedSubs.length > 0
          ? allowedSubs[0].href
          : sec.basePath;
      if (!prefetchedHrefs.has(firstHref)) {
        candidates.push(firstHref);
      }
    }
    if (candidates.length === 0) return;

    let cancelled = false;
    let idx = 0;
    let stepTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleNext = () => {
      if (cancelled || idx >= candidates.length) return;
      const href = candidates[idx++];
      prefetchedHrefs.add(href);
      router.prefetch(href);
      stepTimer = setTimeout(scheduleNext, 280);
    };
    const startTimer = setTimeout(scheduleNext, 1200);
    return () => {
      cancelled = true;
      clearTimeout(startTimer);
      if (stepTimer) clearTimeout(stepTimer);
    };
  }, [loaded, currentUser?.role, moduleAccess, policyAccess, documentAccess, router]);

  async function handleLogout() {
    cachedSessionSnapshot = null;
    lastSessionFetchAt = 0;
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
    });
    window.location.replace("/login");
  }

  const canManage = canManageAccessSettings(currentUser?.role);
  const fullAccess = isFullAccessRole(currentUser?.role);

  const activeTheme = useMemo(
    () => parsePortalThemeConfig(organization?.portalTheme),
    [organization?.portalTheme]
  );
  const dateFormat = activeTheme.dateFormat;
  const timeFormat = activeTheme.timeFormat;
  const formatDate = useCallback(
    (value: string | Date | number | null | undefined, fallback = "—") =>
      formatDateWithPattern(value, dateFormat, fallback),
    [dateFormat]
  );
  const formatTime = useCallback(
    (value: string | Date | number | null | undefined, fallback = "—") =>
      formatTimeWithPattern(value, timeFormat, fallback),
    [timeFormat]
  );
  const formatDateTime = useCallback(
    (value: string | Date | number | null | undefined, fallback = "—") =>
      formatDateTimeWithPattern(value, dateFormat, timeFormat, fallback),
    [dateFormat, timeFormat]
  );
  const themeCssVars = useMemo(
    () => buildPortalThemeCssVars(activeTheme),
    [activeTheme]
  );
  const isLightSidebar = useMemo(
    () => isLightHexColor(activeTheme.sidebarBg),
    [activeTheme.sidebarBg]
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    const rootStyle = document.documentElement.style;
    for (const [key, val] of Object.entries(themeCssVars)) {
      rootStyle.setProperty(key, val);
    }
  }, [themeCssVars]);

  useEffect(() => {
    syncOrgBrowserChrome(organization);
  }, [organization, syncOrgBrowserChrome]);

  const hasPendingNav = pendingNav !== null;
  const optimisticPathname = pendingNav ? pendingNav.pathname : pathname;
  const optimisticTab = pendingNav ? pendingNav.tab : null;

  const contextValue = useMemo<WorkspaceSessionContextValue>(
    () => ({
      loaded,
      user: currentUser,
      roleLabel,
      isFullAccess: fullAccess,
      canManageAccess: canManage,
      demoEnabled: demoEnabledState,
      isDemoOwner: demoOwnerState,
      moduleAccess,
      profileAccess,
      documentAccess,
      policyAccess,
      pendingApprovalsCount,
      approvalNotifications,
      dismissNotification,
      organization,
      organizations,
      activeOrganizationId,
      switchOrganization,
      isSwitchingOrg,
      hasPendingNav,
      optimisticPathname,
      optimisticTab,
      currentRouteAccess: loaded ? (fullAccess ? "WRITE_ALL" : "WRITE") : "READ",
      dateFormat,
      timeFormat,
      formatDate,
      formatTime,
      formatDateTime,
      refreshSession: fetchSession,
    }),
    [
      loaded,
      currentUser,
      roleLabel,
      fullAccess,
      canManage,
      demoEnabledState,
      demoOwnerState,
      moduleAccess,
      profileAccess,
      documentAccess,
      policyAccess,
      pendingApprovalsCount,
      approvalNotifications,
      dismissNotification,
      organization,
      organizations,
      activeOrganizationId,
      switchOrganization,
      isSwitchingOrg,
      hasPendingNav,
      optimisticPathname,
      optimisticTab,
      dateFormat,
      timeFormat,
      formatDate,
      formatTime,
      formatDateTime,
      fetchSession,
    ]
  );

  const userInitials = useMemo(() => {
    const raw = (currentUser?.name || currentUser?.email || "U").trim();
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return raw.slice(0, 2).toUpperCase();
  }, [currentUser?.name, currentUser?.email]);

  const resolvedLogo =
    organization.companyLogo?.trim() || "/brand/samanvay-icon.png";
  const resolvedBrandName = organization.brandName?.trim() || "Samanvay";
  const resolvedCompanyName =
    organization.companyName?.trim() || "Samanvay Unified Operations";
  const resolvedTagline =
    organization.companyTagline?.trim() || "UNIFIED OPERATIONS PORTAL";
  const isDefaultSamanvayIdentity =
    resolvedBrandName.toLowerCase() === "samanvay" &&
    (resolvedCompanyName.toLowerCase() === "samanvay unified operations" ||
      resolvedCompanyName.toLowerCase() === "samanvay");
  const brandTitleDisplay = isDefaultSamanvayIdentity
    ? "SAMANVAY"
    : resolvedBrandName;
  const sidebarTitleSource =
    organization.payslipConfig?.sidebarTitleSource || "BRAND_NAME";
  const showSidebarTagline =
    organization.payslipConfig?.showSidebarTagline !== false;
  const showPrimaryAsCompany = sidebarTitleSource === "COMPANY_NAME";
  const primaryTitleText = showPrimaryAsCompany
    ? resolvedCompanyName
    : brandTitleDisplay;
  const primaryTitleColorConfig = showPrimaryAsCompany
    ? organization.payslipConfig?.companyNameColor
    : organization.payslipConfig?.brandNameColor;
  const showPrimaryUppercase =
    isDefaultSamanvayIdentity && !showPrimaryAsCompany;
  const showSecondaryCompanyLine =
    sidebarTitleSource === "BOTH" &&
    resolvedCompanyName.toLowerCase() !== resolvedBrandName.toLowerCase();

  return (
    <InsideAppShellContext.Provider value={true}>
      <WorkspaceSessionContext.Provider value={contextValue}>
        <div
          onClickCapture={handleShellLinkClickCapture}
          style={{
            ...(themeCssVars as React.CSSProperties),
            backgroundColor: activeTheme.canvasBg,
          }}
          className="workspace-shell-root max-w-full overflow-x-hidden min-h-screen lg:h-screen lg:overflow-hidden flex flex-col lg:flex-row bg-slate-50"
        >
          {/* Smooth Top Route & Org Switch Transition Progress Bar */}
          {(isNavigating || isSwitchingOrg) && (
            <div className="no-print fixed top-0 left-0 right-0 h-[3px] z-50 overflow-hidden bg-[#F4F7FA]/70 pointer-events-none">
              <div
                style={{ backgroundImage: "var(--samanvay-gradient)" }}
                className="h-full w-full opspulse-nav-progress"
              />
            </div>
          )}

          {/* Mobile Top Header */}
        <header
          style={{
            backgroundColor: activeTheme.sidebarBg,
            color: activeTheme.sidebarText,
            borderBottomColor: activeTheme.sidebarBorder,
          }}
          className="no-print workspace-theme-surface lg:hidden px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] flex items-center sticky top-0 z-30 border-b"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/95 p-1 flex items-center justify-center shrink-0 shadow-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolvedLogo}
                alt={primaryTitleText}
                className="max-h-full max-w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <span
                className={`font-samanvay-heading font-extrabold text-sm tracking-[0.04em] block leading-tight truncate ${
                  showPrimaryUppercase ? "uppercase" : ""
                } ${isLightSidebar ? "text-[#181240]" : "text-white"}`}
              >
                <StyledBrandText
                  text={primaryTitleText}
                  config={primaryTitleColorConfig}
                />
              </span>
              {showSidebarTagline && (
                <span
                  className={`font-samanvay-tagline text-[9px] font-medium uppercase block truncate ${
                    isLightSidebar ? "text-[#1A5E63]" : "text-[#1CA39E]"
                  }`}
                >
                  <StyledBrandText
                    text={resolvedTagline}
                    config={organization.payslipConfig?.taglineColor}
                  />
                </span>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Slide-Over Backdrop */}
        {mobileMenuOpen && (
          <div
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
            className="no-print lg:hidden fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-xs transition-opacity"
          />
        )}

        {/* Sidebar (Fixed Slide-Over Drawer on Mobile, Collapsible Sticky Rail on Desktop) */}
        <aside
          style={{
            backgroundColor: activeTheme.sidebarBg,
            color: activeTheme.sidebarText,
            borderColor: activeTheme.sidebarBorder,
          }}
          className={`no-print workspace-theme-surface fixed inset-y-0 left-0 z-50 w-[85vw] max-w-[300px] shadow-2xl flex flex-col justify-between transition-all duration-200 ease-out border-r ${
            mobileMenuOpen
              ? "translate-x-0 visible"
              : "-translate-x-full invisible pointer-events-none lg:visible lg:pointer-events-auto"
          } lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen lg:shadow-none lg:z-auto lg:shrink-0 lg:max-w-none ${
            sidebarCollapsed ? "lg:w-[72px]" : "lg:w-72"
          }`}
        >
          {/* Mobile Slide-Over Drawer Header */}
          <div
            style={{ borderBottomColor: activeTheme.sidebarBorder }}
            className="flex lg:hidden items-center justify-between gap-2.5 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] border-b shrink-0"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white p-1 flex items-center justify-center shadow-sm shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolvedLogo}
                  alt={resolvedCompanyName}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <div
                  className={`font-samanvay-heading font-extrabold text-sm leading-tight truncate ${
                    showPrimaryUppercase ? "uppercase" : ""
                  } ${isLightSidebar ? "text-[#181240]" : "text-white"}`}
                >
                  <StyledBrandText
                    text={primaryTitleText}
                    config={primaryTitleColorConfig}
                  />
                </div>
                {showSidebarTagline && (
                  <div
                    className={`font-samanvay-tagline text-[9px] font-semibold uppercase mt-0.5 truncate ${
                      isLightSidebar ? "text-[#1A5E63]" : "text-[#1CA39E]"
                    }`}
                  >
                    <StyledBrandText
                      text={resolvedTagline}
                      config={organization.payslipConfig?.taglineColor}
                    />
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className={`p-2 rounded-lg transition cursor-pointer shrink-0 ${
                isLightSidebar
                  ? "text-slate-600 hover:bg-slate-100"
                  : "text-slate-200 hover:bg-white/10"
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div
            onScroll={() => {
              if (collapsedFlyout) closeFlyoutImmediately();
            }}
            className={`p-3.5 overflow-y-auto flex-1 ${
              sidebarCollapsed ? "lg:px-2" : ""
            }`}
          >
            {/* Dynamic Organization / Samanvay Default Masthead */}
            {sidebarCollapsed ? (
              <div className="hidden lg:flex flex-col items-center gap-2 pt-1 pb-3">
                <div
                  className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center shadow-md shrink-0"
                  title={`${primaryTitleText}${showSidebarTagline ? ` — ${resolvedTagline}` : ""}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolvedLogo}
                    alt={resolvedCompanyName}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <button
                  type="button"
                  onClick={toggleSidebarCollapsed}
                  aria-label="Expand sidebar"
                  title="Expand sidebar"
                  className={`p-1.5 rounded-lg transition cursor-pointer shrink-0 ${
                    isLightSidebar
                      ? "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                      : "text-slate-300/80 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <PanelLeftOpen className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="hidden lg:flex items-center justify-between gap-2 px-2 pt-1 pb-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center shadow-md shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={resolvedLogo}
                      alt={resolvedCompanyName}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <div
                      className={`font-samanvay-heading font-extrabold text-base leading-tight truncate ${
                        showPrimaryUppercase ? "uppercase" : ""
                      } ${isLightSidebar ? "text-[#181240]" : "text-white"}`}
                      title={primaryTitleText}
                    >
                      <StyledBrandText
                        text={primaryTitleText}
                        config={primaryTitleColorConfig}
                      />
                    </div>
                    {showSidebarTagline && (
                      <div
                        className={`font-samanvay-tagline text-[9px] font-semibold uppercase mt-0.5 truncate ${
                          isLightSidebar ? "text-[#1A5E63]" : "text-[#1CA39E]"
                        }`}
                        title={resolvedTagline}
                      >
                        <StyledBrandText
                          text={resolvedTagline}
                          config={organization.payslipConfig?.taglineColor}
                        />
                      </div>
                    )}
                    {showSecondaryCompanyLine && (
                      <div
                        className={`text-[10.5px] font-medium mt-0.5 truncate ${
                          isLightSidebar ? "text-slate-500" : "text-slate-300/80"
                        }`}
                        title={resolvedCompanyName}
                      >
                        <StyledBrandText
                          text={resolvedCompanyName}
                          config={organization.payslipConfig?.companyNameColor}
                        />
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleSidebarCollapsed}
                  aria-label="Collapse sidebar"
                  title="Collapse sidebar"
                  className={`p-1.5 rounded-lg transition cursor-pointer shrink-0 ${
                    isLightSidebar
                      ? "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                      : "text-slate-300/80 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              </div>
            )}

            {organizations.length > 0 && (
              <div
                className={`px-1.5 pb-4 ${sidebarCollapsed ? "lg:hidden" : ""}`}
                data-ro-keep="true"
              >
                <label
                  className={`block text-[10px] uppercase tracking-wider font-semibold px-1 mb-1 ${
                    isLightSidebar ? "text-slate-500" : "text-slate-300/75"
                  }`}
                >
                  {organizations.length > 1
                    ? "Active Organization"
                    : "Assigned Organization"}
                </label>
                <div
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border ${
                    isLightSidebar
                      ? "bg-slate-50 border-slate-200"
                      : "bg-black/25 border-white/15"
                  }`}
                >
                  {isSwitchingOrg ? (
                    <RefreshCw
                      className={`w-3.5 h-3.5 animate-spin shrink-0 ${
                        isLightSidebar ? "text-indigo-600" : "text-indigo-300"
                      }`}
                    />
                  ) : (
                    <Building2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isLightSidebar ? "text-indigo-600" : "text-indigo-300"
                      }`}
                    />
                  )}
                  {organizations.length > 1 ? (
                    <select
                      data-ro-keep="true"
                      aria-label="Switch Organization"
                      value={activeOrganizationId}
                      onChange={(e) => void switchOrganization(e.target.value)}
                      className={`w-full bg-transparent text-xs font-semibold focus:outline-none truncate cursor-pointer ${
                        isLightSidebar ? "text-slate-900" : "text-slate-100"
                      }`}
                    >
                      {organizations.map((org) => {
                        const orgId = org.id || "default";
                        return (
                          <option
                            key={orgId}
                            value={orgId}
                            title={`${org.brandName} — ${org.companyName}`}
                            className="bg-slate-900 text-slate-100"
                          >
                            {org.brandName}
                            {org.isDefault ? " ★" : ""}
                          </option>
                        );
                      })}
                    </select>
                  ) : (
                    <span
                      className={`w-full text-xs font-semibold truncate ${
                        isLightSidebar ? "text-slate-900" : "text-slate-100"
                      }`}
                      title={`${organization.brandName} — ${organization.companyName}`}
                    >
                      {organization.brandName} — {organization.companyName}
                    </span>
                  )}
                </div>
              </div>
            )}

            <Suspense
              fallback={
                <div className="p-3 text-xs text-slate-500">
                  Loading menu...
                </div>
              }
            >
              <SidebarMenu
                onNavigate={() => setMobileMenuOpen(false)}
                isLightSidebar={isLightSidebar}
                collapsed={sidebarCollapsed}
                onCollapsedItemEnter={openCollapsedFlyout}
                onCollapsedItemLeave={scheduleFlyoutClose}
                onCollapsedFlyoutClose={closeFlyoutImmediately}
              />
            </Suspense>
          </div>

          {/* Bottom User & Administration Controls */}
          <div
            style={{
              backgroundColor: activeTheme.sidebarBg,
              borderTopColor: activeTheme.sidebarBorder,
            }}
            className={`workspace-theme-surface p-3 border-t space-y-2 shrink-0 ${
              sidebarCollapsed ? "lg:px-2" : ""
            }`}
          >
            <div className="pb-1">
              <Suspense fallback={null}>
                <SidebarSettingsLinks
                  userCount={userCount}
                  isLightSidebar={isLightSidebar}
                  onNavigate={() => setMobileMenuOpen(false)}
                  collapsed={sidebarCollapsed}
                  onCollapsedItemEnter={openCollapsedFlyout}
                  onCollapsedItemLeave={scheduleFlyoutClose}
                  onCollapsedFlyoutClose={closeFlyoutImmediately}
                />
              </Suspense>
            </div>

            <div
              className={`flex items-center justify-between gap-2 px-1.5 pt-0.5 ${
                sidebarCollapsed ? "lg:flex-col lg:items-center lg:px-0" : ""
              }`}
            >
              {sidebarCollapsed && (
                <Link
                  href="/my-profile"
                  onClick={() => setMobileMenuOpen(false)}
                  title={`${currentUser?.name || "Signed In"}${
                    currentUser?.role ? ` (${currentUser.role})` : ""
                  } — Open My Profile`}
                  className={`hidden lg:flex w-9 h-9 rounded-xl items-center justify-center text-xs font-bold transition shrink-0 ${
                    isLightSidebar
                      ? "bg-indigo-100 text-indigo-700 hover:bg-indigo-200"
                      : "bg-indigo-500/25 text-indigo-200 hover:bg-indigo-500/35"
                  }`}
                >
                  {userInitials}
                </Link>
              )}
              <Link
                href="/my-profile"
                onClick={() => setMobileMenuOpen(false)}
                className={`min-w-0 group flex-1 ${
                  sidebarCollapsed ? "lg:hidden" : ""
                }`}
                title="Open My Profile"
              >
                <div
                  className={`text-xs font-semibold truncate flex items-center gap-1.5 ${
                    isLightSidebar
                      ? "text-slate-900 group-hover:text-indigo-600"
                      : "text-white group-hover:text-indigo-300"
                  }`}
                >
                  <span className="truncate">
                    {currentUser?.name || "Signed In"}
                  </span>
                  {currentUser?.role && (
                    <span
                      className={`text-[9px] uppercase px-1.5 py-0.5 rounded font-bold shrink-0 ${
                        isLightSidebar
                          ? "bg-indigo-100 text-indigo-700"
                          : "bg-indigo-500/20 text-indigo-300"
                      }`}
                    >
                      {currentUser.role}
                    </span>
                  )}
                </div>
                <div
                  className={`text-[11px] truncate ${
                    isLightSidebar ? "text-slate-500" : "text-slate-300/75"
                  }`}
                >
                  {currentUser?.email || ""}
                </div>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
                className={`p-2 rounded-lg transition cursor-pointer shrink-0 ${
                  isLightSidebar
                    ? "text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                    : "text-slate-300/80 hover:text-rose-400 hover:bg-white/10"
                }`}
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </aside>

        {sidebarCollapsed && collapsedFlyout && (
          <CollapsedSidebarFlyout
            flyout={collapsedFlyout}
            isLightSidebar={isLightSidebar}
            sidebarBg={activeTheme.sidebarBg}
            sidebarBorder={activeTheme.sidebarBorder}
            sidebarText={activeTheme.sidebarText}
            onMouseEnter={cancelFlyoutClose}
            onMouseLeave={scheduleFlyoutClose}
            onClose={closeFlyoutImmediately}
          />
        )}

          {/* Main Content Area */}
          <div
            ref={scrollContainerRef}
            className="workspace-main-scroll flex-1 min-w-0 flex flex-col lg:h-screen lg:overflow-y-auto overflow-x-hidden"
          >
            <Suspense fallback={null}>
              <WorkspaceTopBar />
            </Suspense>
            <ApprovalDecisionNotificationBanner />
            <Suspense
              fallback={
                <main className="flex-1 min-w-0 max-w-full overflow-x-hidden min-h-[calc(100vh-3.25rem)] pb-20 lg:pb-0">
                  {children}
                </main>
              }
            >
              <RouteAccessGuard
                scrollContainerRef={scrollContainerRef}
                onRouteSettled={clearNavigating}
              >
                {children}
              </RouteAccessGuard>
            </Suspense>
          </div>

          <Suspense fallback={null}>
            <MobileBottomNav
              mobileMenuOpen={mobileMenuOpen}
              onToggleMenu={() => setMobileMenuOpen((v) => !v)}
              onCloseMenu={() => setMobileMenuOpen(false)}
            />
          </Suspense>
        </div>
      </WorkspaceSessionContext.Provider>
    </InsideAppShellContext.Provider>
  );
}
