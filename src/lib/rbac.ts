export type AccessLevel =
  | "NONE"
  | "READ"
  | "READ_ALL"
  | "REQUEST"
  | "WRITE"
  | "WRITE_ALL";
export type RoleDataScope = "OWN" | "ALL";
export type ProfileSectionAccess = "HIDDEN" | "READ" | "WRITE";
export type PolicyAccessLevel = "HIDDEN" | "READ" | "WRITE";

export type ModuleAccessMap = Record<string, AccessLevel>;

const ACCESS_RANK: Record<AccessLevel, number> = {
  NONE: 0,
  READ: 1,
  REQUEST: 2,
  WRITE: 3,
  READ_ALL: 4,
  WRITE_ALL: 5,
};

export function maxAccessLevel(levels: AccessLevel[]): AccessLevel {
  let best: AccessLevel = "NONE";
  for (const lvl of levels) {
    if ((ACCESS_RANK[lvl] ?? 0) > ACCESS_RANK[best]) {
      best = lvl;
    }
  }
  return best;
}

export function isReadOnlyAccess(level?: AccessLevel | null): boolean {
  return level === "READ" || level === "READ_ALL";
}

export function isAllDataAccess(level?: AccessLevel | null): boolean {
  return level === "READ_ALL" || level === "WRITE_ALL";
}

export function canRequestOnRoute(level?: AccessLevel | null): boolean {
  return level === "REQUEST" || level === "WRITE" || level === "WRITE_ALL";
}

export function canWriteOnRoute(level?: AccessLevel | null): boolean {
  return level === "WRITE" || level === "WRITE_ALL";
}

export function canWriteAllOnRoute(level?: AccessLevel | null): boolean {
  return level === "WRITE_ALL";
}

export function canSeeAllOnModule(
  moduleAccess: ModuleAccessMap,
  sectionId: string,
  subItemId?: string,
  roleName?: string
): boolean {
  if (isFullAccessRole(roleName)) return true;
  if (subItemId) {
    return isAllDataAccess(
      getSubItemAccess(moduleAccess, sectionId, subItemId, roleName)
    );
  }
  const mod = MODULE_REGISTRY.find((m) => m.id === sectionId);
  return (
    isAllDataAccess(moduleAccess[sectionId]) ||
    Boolean(
      mod &&
        isAllDataAccess(getEffectiveSectionAccess(moduleAccess, mod, roleName))
    )
  );
}

export function canWriteAllOnModule(
  moduleAccess: ModuleAccessMap,
  sectionId: string,
  subItemId?: string,
  roleName?: string
): boolean {
  if (isFullAccessRole(roleName)) return true;
  if (subItemId) {
    return canWriteAllOnRoute(
      getSubItemAccess(moduleAccess, sectionId, subItemId, roleName)
    );
  }
  const mod = MODULE_REGISTRY.find((m) => m.id === sectionId);
  return (
    canWriteAllOnRoute(moduleAccess[sectionId]) ||
    Boolean(
      mod &&
        canWriteAllOnRoute(getEffectiveSectionAccess(moduleAccess, mod, roleName))
    )
  );
}

export function hasAnyAllDataAccess(
  moduleAccess: ModuleAccessMap,
  roleName?: string
): boolean {
  if (isFullAccessRole(roleName)) return true;
  return Object.values(moduleAccess).some((lvl) => isAllDataAccess(lvl));
}

export function formatAccessLevelLabel(level?: AccessLevel | null): string {
  switch (level) {
    case "READ":
      return "Read Only (Own Data)";
    case "READ_ALL":
      return "Read Only (All Data)";
    case "REQUEST":
      return "Read & Request (Own Data)";
    case "WRITE":
      return "Read & Write (Own Data)";
    case "WRITE_ALL":
      return "Read & Write (All Data)";
    default:
      return "Hidden / No Access";
  }
}

export function normalizeRoleDataScope(
  rawJson: string | null | undefined,
  moduleAccess: ModuleAccessMap,
  roleName?: string | null
): RoleDataScope {
  if (isFullAccessRole(roleName)) return "ALL";
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed && typeof parsed === "object") {
        if (parsed.__dataScope === "ALL" || parsed.__dataScope === "OWN") {
          return parsed.__dataScope;
        }
      }
    } catch {
      // fall back to module inference
    }
  }
  return hasAnyAllDataAccess(moduleAccess, roleName ?? undefined) ? "ALL" : "OWN";
}

export function convertModuleAccessDataScope(
  moduleAccess: ModuleAccessMap,
  targetScope: RoleDataScope
): ModuleAccessMap {
  const next: ModuleAccessMap = {};
  for (const [k, v] of Object.entries(moduleAccess)) {
    if (targetScope === "ALL") {
      if (v === "READ") next[k] = "READ_ALL";
      else if (v === "WRITE") next[k] = "WRITE_ALL";
      else next[k] = v;
    } else {
      if (v === "READ_ALL") next[k] = "READ";
      else if (v === "WRITE_ALL") next[k] = "WRITE";
      else next[k] = v;
    }
  }
  return next;
}

export const REQUESTABLE_HR_CATEGORIES = new Set<string>([
  "SHIFT_REQUEST",
  "WORK_TYPE_REQUEST",
  "DOCUMENT_REQUEST",
  "REQUEST",
  "COMP_OFF",
  "LEAVE_ALLOCATION",
  "LOAN_ADVANCE",
  "SALARY_ADVANCE",
  "REIMBURSEMENT",
  "LEAVE_ENCASHMENT",
  "BONUS_ENCASHMENT",
  "ASSET_ALLOCATION",
  "ASSET_SERVICE",
  "EXIT_PROCESS",
]);

export function isRequestableHrCategory(category?: string | null): boolean {
  if (!category) return false;
  return REQUESTABLE_HR_CATEGORIES.has(String(category).trim().toUpperCase());
}

export function resolveHrRecordCategoryAccess(
  moduleAccess: ModuleAccessMap,
  rawModule: string,
  rawCategory: string,
  roleName?: string
): AccessLevel {
  if (isFullAccessRole(roleName)) return "WRITE_ALL";
  const modUpper = String(rawModule || "").toUpperCase();
  const catUpper = String(rawCategory || "").toUpperCase();

  if (
    catUpper === "SHIFT_REQUEST" ||
    catUpper === "SHIFT_ALLOCATION" ||
    catUpper === "WORK_TYPE_REQUEST" ||
    catUpper === "DOCUMENT_REQUEST" ||
    catUpper === "REQUEST"
  ) {
    return getSubItemAccess(moduleAccess, "employee", "requests", roleName);
  }
  if (catUpper.startsWith("WORK_SCHEDULE") || catUpper.startsWith("ROTATING_")) {
    return getSubItemAccess(moduleAccess, "employee", "work-schedules", roleName);
  }
  if (catUpper === "DISCIPLINARY" || catUpper === "POLICY_VIOLATION") {
    return getSubItemAccess(
      moduleAccess,
      "employee",
      "policies-discipline",
      roleName
    );
  }
  if (catUpper === "COMP_OFF") {
    return getSubItemAccess(moduleAccess, "attendance", "comp-off", roleName);
  }
  if (catUpper === "LEAVE_ALLOCATION") {
    return getSubItemAccess(
      moduleAccess,
      "holidays",
      "allocation-requests",
      roleName
    );
  }
  if (catUpper === "RESTRICTED_LEAVE") {
    return getSubItemAccess(
      moduleAccess,
      "holidays",
      "restricted-periods",
      roleName
    );
  }
  if (
    catUpper === "LOAN_ADVANCE" ||
    catUpper === "SALARY_ADVANCE" ||
    catUpper === "FINE_DEDUCTION"
  ) {
    return getSubItemAccess(moduleAccess, "payroll", "loans-advances", roleName);
  }
  if (
    catUpper === "REIMBURSEMENT" ||
    catUpper === "LEAVE_ENCASHMENT" ||
    catUpper === "BONUS_ENCASHMENT"
  ) {
    return getSubItemAccess(moduleAccess, "payroll", "reimbursements", roleName);
  }
  if (catUpper === "CONTRACT") {
    return getSubItemAccess(moduleAccess, "payroll", "contracts", roleName);
  }
  if (catUpper === "SALARY_REVISION") {
    return getSubItemAccess(moduleAccess, "payroll", "revisions", roleName);
  }
  if (catUpper === "ASSET_ALLOCATION" || catUpper === "ASSET_SERVICE") {
    return getSubItemAccess(
      moduleAccess,
      "assets",
      "requests-allocation",
      roleName
    );
  }
  if (catUpper === "ASSET") {
    return getSubItemAccess(moduleAccess, "assets", "assets", roleName);
  }
  if (catUpper === "ASSET_BATCH") {
    return getSubItemAccess(moduleAccess, "assets", "batches", roleName);
  }
  if (catUpper === "ASSET_HISTORY") {
    return getSubItemAccess(moduleAccess, "assets", "history", roleName);
  }
  if (catUpper === "EXIT_PROCESS") {
    return getSubItemAccess(
      moduleAccess,
      "offboarding",
      "exit-process",
      roleName
    );
  }

  const modMap: Record<string, string> = {
    EMPLOYEE: "employee",
    ATTENDANCE: "attendance",
    PAYROLL: "payroll",
    SALARY_SLIP: "salary-slip",
    HOLIDAY_POLICY: "holidays",
    TAX: "tax",
    RECRUITMENT: "recruitment",
    ONBOARDING: "onboarding",
    OFFBOARDING: "offboarding",
    ASSETS: "assets",
  };
  const secId = modMap[modUpper];
  if (!secId) return "READ";
  if (catUpper.startsWith("CONFIG_")) {
    return getSubItemAccess(moduleAccess, secId, "configuration", roleName);
  }
  return moduleAccess[secId] || "NONE";
}

export interface SubModuleDef {
  id: string;
  label: string;
  href: string;
}

export interface ModuleDef {
  id: string;
  label: string;
  basePath: string;
  subItems?: SubModuleDef[];
}

export const MODULE_REGISTRY: ModuleDef[] = [
  {
    id: "stock",
    label: "Stock",
    basePath: "/stock",
    subItems: [
      { id: "inventory", label: "Stock Inventory", href: "/stock?tab=inventory" },
      { id: "history", label: "Stock In/Out History", href: "/stock?tab=history" },
      { id: "vendors", label: "Vendors & Bills", href: "/stock?tab=vendors" },
      { id: "expenses", label: "Expense Manager", href: "/stock?tab=expenses" },
    ],
  },
  {
    id: "invoices",
    label: "Invoices",
    basePath: "/invoices",
    subItems: [
      { id: "generator", label: "Invoice Generator", href: "/invoices?tab=generator" },
      { id: "raise-invoice", label: "Raise Invoice", href: "/invoices?tab=raise-invoice" },
      { id: "rent", label: "Rent", href: "/invoices?tab=rent" },
      { id: "templates", label: "Invoice Templates", href: "/invoices?tab=templates" },
      { id: "clients", label: "Clients", href: "/invoices?tab=clients" },
      { id: "agencies", label: "Agency", href: "/invoices?tab=agencies" },
    ],
  },
  {
    id: "employee",
    label: "Employee",
    basePath: "/employees",
    subItems: [
      { id: "dashboard", label: "Dashboard", href: "/employees?tab=dashboard" },
      { id: "employees", label: "Employees", href: "/employees?tab=employees" },
      { id: "org-chart", label: "Organization Chart", href: "/employees?tab=org-chart" },
      { id: "requests", label: "Requests", href: "/employees?tab=requests" },
      { id: "work-schedules", label: "Work Schedules", href: "/employees?tab=work-schedules" },
      { id: "policies-discipline", label: "Policies & Discipline", href: "/employees?tab=policies-discipline" },
      { id: "configuration", label: "Configuration", href: "/employees?tab=configuration" },
    ],
  },
  {
    id: "attendance",
    label: "Attendance & Leave",
    basePath: "/attendance",
    subItems: [
      { id: "dashboard", label: "Dashboard", href: "/attendance?tab=dashboard" },
      { id: "attendances", label: "Attendances", href: "/attendance?tab=attendances" },
      { id: "my-attendances", label: "My Attendances", href: "/attendance?tab=my-attendances" },
      { id: "my-leave-requests", label: "My Leave requests", href: "/attendance?tab=my-leave-requests" },
      { id: "comp-off", label: "Compensatory Leave Requests", href: "/attendance?tab=comp-off" },
      { id: "leave-requests", label: "Leave Requests", href: "/attendance?tab=leave-requests" },
      { id: "late-early", label: "Late Arrival & Early Departure", href: "/attendance?tab=late-early" },
      { id: "monthly-summary", label: "Monthly Attendance Summary", href: "/attendance?tab=monthly-summary" },
      { id: "time-policies", label: "Time Policies", href: "/attendance?tab=time-policies" },
      { id: "configuration", label: "Configuration", href: "/attendance?tab=configuration" },
    ],
  },
  {
    id: "payroll",
    label: "Payroll",
    basePath: "/payroll",
    subItems: [
      { id: "dashboard", label: "Dashboard", href: "/payroll?tab=dashboard" },
      { id: "revisions", label: "Increments & Revisions", href: "/payroll?tab=revisions" },
      { id: "loans-advances", label: "Loans & Salary Advances", href: "/payroll?tab=loans-advances" },
      { id: "reimbursements", label: "Encashments & Reimbursements", href: "/payroll?tab=reimbursements" },
      { id: "contracts", label: "Contracts", href: "/payroll?tab=contracts" },
      { id: "rent", label: "Rent", href: "/payroll?tab=rent" },
      { id: "configuration", label: "Configuration", href: "/payroll?tab=configuration" },
    ],
  },
  {
    id: "salary-slip",
    label: "Salary Slip",
    basePath: "/salary-slips",
    subItems: [
      { id: "payslips", label: "Payslips", href: "/salary-slips?tab=payslips" },
      { id: "configuration", label: "Configuration", href: "/salary-slips?tab=configuration" },
    ],
  },
  {
    id: "documents",
    label: "Documents & NDA",
    basePath: "/documents",
    subItems: [
      { id: "my-docs", label: "My Documents & NDA", href: "/documents?tab=my-docs" },
      { id: "tds-certificates", label: "TDS Certificates", href: "/documents?tab=tds-certificates" },
      { id: "document-studio", label: "Document & Letterhead Studio", href: "/documents?tab=document-studio" },
      { id: "vault", label: "Employee Vault", href: "/documents?tab=vault" },
      { id: "access", label: "Access Control", href: "/documents?tab=access" },
      { id: "configuration", label: "Configuration", href: "/documents?tab=configuration" },
    ],
  },
  {
    id: "org-policies",
    label: "Organization Policies",
    basePath: "/policies",
  },
  {
    id: "holidays",
    label: "Holiday & Leave Policy",
    basePath: "/holidays",
    subItems: [
      { id: "dashboard", label: "Dashboard", href: "/holidays?tab=dashboard" },
      { id: "allocation-requests", label: "Leave Allocation Requests", href: "/holidays?tab=allocation-requests" },
      { id: "leave-balances", label: "Leave Balances", href: "/holidays?tab=leave-balances" },
      { id: "restricted-periods", label: "Restricted Leave Periods", href: "/holidays?tab=restricted-periods" },
      { id: "public-holidays", label: "Public Holidays", href: "/holidays?tab=public-holidays" },
      { id: "celebrations-calendar", label: "Company Calendar", href: "/holidays?tab=celebrations-calendar" },
      { id: "configuration", label: "Configuration", href: "/holidays?tab=configuration" },
    ],
  },
  {
    id: "tax",
    label: "Tax Configuration",
    basePath: "/tax-configuration",
    subItems: [
      { id: "income-tax", label: "Income Tax", href: "/tax-configuration?tab=income-tax" },
      { id: "tds", label: "TDS", href: "/tax-configuration?tab=tds" },
      { id: "configuration", label: "Configuration", href: "/tax-configuration?tab=configuration" },
    ],
  },
  {
    id: "recruitment",
    label: "Recruitment",
    basePath: "/recruitment",
    subItems: [
      { id: "dashboard", label: "Dashboard", href: "/recruitment?tab=dashboard" },
      { id: "pipeline", label: "Recruitment Pipeline", href: "/recruitment?tab=pipeline" },
      { id: "open-recruitments", label: "Open Recruitments", href: "/recruitment?tab=open-recruitments" },
      { id: "candidates", label: "Candidates", href: "/recruitment?tab=candidates" },
      { id: "interviews", label: "Interviews", href: "/recruitment?tab=interviews" },
      { id: "job-openings", label: "Job Openings", href: "/recruitment?tab=job-openings" },
      { id: "survey", label: "Recruitment Survey", href: "/recruitment?tab=survey" },
      { id: "talent-pool", label: "Talent Pool", href: "/recruitment?tab=talent-pool" },
      { id: "configuration", label: "Configuration", href: "/recruitment?tab=configuration" },
    ],
  },
  {
    id: "onboarding",
    label: "Onboarding",
    basePath: "/onboarding",
    subItems: [
      { id: "dashboard", label: "Dashboard", href: "/onboarding?tab=dashboard" },
      { id: "candidates", label: "Candidates", href: "/onboarding?tab=candidates" },
      { id: "tasks", label: "Onboarding Tasks", href: "/onboarding?tab=tasks" },
      { id: "documents", label: "Documents Checklist", href: "/onboarding?tab=documents" },
    ],
  },
  {
    id: "offboarding",
    label: "Offboarding",
    basePath: "/offboarding",
    subItems: [
      { id: "dashboard", label: "Dashboard", href: "/offboarding?tab=dashboard" },
      { id: "exit-process", label: "Exit Process", href: "/offboarding?tab=exit-process" },
      { id: "documents", label: "Documents & Clearance", href: "/offboarding?tab=documents" },
    ],
  },
  {
    id: "assets",
    label: "Assets",
    basePath: "/assets",
    subItems: [
      { id: "dashboard", label: "Dashboard", href: "/assets?tab=dashboard" },
      { id: "assets", label: "Assets", href: "/assets?tab=assets" },
      { id: "batches", label: "Asset Batches", href: "/assets?tab=batches" },
      { id: "requests-allocation", label: "Requests & Allocation", href: "/assets?tab=requests-allocation" },
      { id: "history", label: "Asset History", href: "/assets?tab=history" },
    ],
  },
  {
    id: "reports",
    label: "Reports",
    basePath: "/reports",
    subItems: [
      { id: "standard", label: "Standard Reports", href: "/reports?tab=standard" },
      { id: "explorer", label: "Explorer", href: "/reports?tab=explorer" },
    ],
  },
  {
    id: "approvals",
    label: "Change Approvals & Account Requests",
    basePath: "/dashboard#approvals",
    subItems: [
      {
        id: "profile-account",
        label: "Profile & Email Change Approvals",
        href: "/dashboard#approvals",
      },
      {
        id: "all-requests",
        label: "All Module Change Approvals",
        href: "/dashboard#approvals",
      },
    ],
  },
];

// ============================================================================
// DOCUMENT & TDS CERTIFICATE ACCESS MATRIX
// ============================================================================
export type DocumentCategoryKey =
  | "KYC_ID"
  | "NDA_AGREEMENT"
  | "OFFER_CONTRACT"
  | "ACADEMIC_EXP"
  | "TDS_CERTIFICATE"
  | "TAX_DECLARATION"
  | "LOAN_ADVANCE_DOC"
  | "OTHER_DOC";

export interface DocumentCategoryDef {
  key: DocumentCategoryKey;
  label: string;
  description: string;
  adminUploadedPrimary?: boolean;
}

export const DOCUMENT_CATEGORIES: DocumentCategoryDef[] = [
  {
    key: "NDA_AGREEMENT",
    label: "NDA & Confidentiality Agreements",
    description: "Non-Disclosure Agreements, IP & Confidentiality Covenants",
  },
  {
    key: "TDS_CERTIFICATE",
    label: "TDS Certificates (Form 16 / 16A)",
    description: "Annual & quarterly TDS certificates uploaded by Admin / Finance",
    adminUploadedPrimary: true,
  },
  {
    key: "KYC_ID",
    label: "KYC & Government Identity",
    description: "PAN Card, Aadhaar, Passport, Address & Bank Proofs",
  },
  {
    key: "OFFER_CONTRACT",
    label: "Offer Letter & Employment Contracts",
    description: "Appointment letters, employment contracts & appraisal letters",
  },
  {
    key: "ACADEMIC_EXP",
    label: "Academic & Experience Certificates",
    description: "Degree certificates, relieving letters & prior payslips",
  },
  {
    key: "TAX_DECLARATION",
    label: "Tax Declarations & Investment Proofs",
    description: "80C/80D proofs, rent receipts & HRA declarations",
  },
  {
    key: "LOAN_ADVANCE_DOC",
    label: "Loan & Salary Advance Letters (Sanction & NOC)",
    description: "Approved loan/advance sanction letters, EMI schedules & closure / no-dues certificates",
  },
  {
    key: "OTHER_DOC",
    label: "Other HR & Compliance Documents",
    description: "Miscellaneous letters, medical & compliance documents",
  },
];

export interface DocumentCategoryPermission {
  view: boolean;
  download: boolean;
}

export interface DocumentAccessConfig {
  canViewModule: boolean;
  canUploadOwn: boolean;
  canESign: boolean;
  categories: Record<DocumentCategoryKey, DocumentCategoryPermission>;
}

export function getDefaultDocumentAccess(roleName: string): DocumentAccessConfig {
  const upper = roleName.toUpperCase();
  if (upper === "ADMIN" || upper === "MANAGER") {
    const cats = {} as Record<DocumentCategoryKey, DocumentCategoryPermission>;
    for (const c of DOCUMENT_CATEGORIES) {
      cats[c.key] = { view: true, download: true };
    }
    return {
      canViewModule: true,
      canUploadOwn: true,
      canESign: true,
      categories: cats,
    };
  }

  // Default for EMPLOYEE & custom roles
  return {
    canViewModule: true,
    canUploadOwn: true,
    canESign: true,
    categories: {
      NDA_AGREEMENT: { view: true, download: true },
      TDS_CERTIFICATE: { view: true, download: true },
      KYC_ID: { view: true, download: true },
      OFFER_CONTRACT: { view: true, download: true },
      ACADEMIC_EXP: { view: true, download: true },
      TAX_DECLARATION: { view: true, download: true },
      LOAN_ADVANCE_DOC: { view: true, download: true },
      OTHER_DOC: { view: true, download: false },
    },
  };
}

export function normalizeDocumentAccess(
  rawJson: string | null | undefined,
  roleName: string
): DocumentAccessConfig {
  if (isFullAccessRole(roleName)) {
    return getDefaultDocumentAccess("ADMIN");
  }
  const defaults = getDefaultDocumentAccess(roleName);
  if (!rawJson) return defaults;
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== "object") return defaults;
    const mergedCats = { ...defaults.categories };
    if (parsed.categories && typeof parsed.categories === "object") {
      for (const c of DOCUMENT_CATEGORIES) {
        const entry = parsed.categories[c.key];
        if (entry && typeof entry === "object") {
          const view = Boolean(entry.view);
          mergedCats[c.key] = {
            view,
            download: view ? Boolean(entry.download) : false,
          };
        }
      }
    }
    return {
      canViewModule:
        parsed.canViewModule !== undefined
          ? Boolean(parsed.canViewModule)
          : defaults.canViewModule,
      canUploadOwn:
        parsed.canUploadOwn !== undefined
          ? Boolean(parsed.canUploadOwn)
          : defaults.canUploadOwn,
      canESign:
        parsed.canESign !== undefined
          ? Boolean(parsed.canESign)
          : defaults.canESign,
      categories: mergedCats,
    };
  } catch {
    return defaults;
  }
}

export function normalizePolicyAccess(
  rawVal: string | null | undefined,
  roleName: string
): PolicyAccessLevel {
  if (isFullAccessRole(roleName)) return "WRITE";
  if (rawVal === "HIDDEN" || rawVal === "READ" || rawVal === "WRITE") {
    return rawVal;
  }
  return "READ";
}

// ============================================================================
// EMPLOYEE PROFILE SECTIONS (NO LEADING NUMBERS DISPLAYED)
// ============================================================================
export type EmployeeProfileSectionKey =
  | "basicIdentity"
  | "contactAddress"
  | "personalDetails"
  | "emergencyContact"
  | "position"
  | "employmentDetails"
  | "reportingLocation"
  | "contactCompensation"
  | "salaryContract"
  | "salaryTaxDeduction"
  | "leavePolicy"
  | "accountInformation"
  | "bankAddress"
  | "rolePortalAccess";

export type ProfileSectionGroup =
  | "IDENTITY_PERSONAL"
  | "POSITION_WORK"
  | "SALARY_LEAVE"
  | "BANK_ACCOUNT"
  | "ROLE_ACCESS";

export const PROFILE_SECTION_GROUPS: Array<{
  id: "ALL" | ProfileSectionGroup;
  label: string;
}> = [
  { id: "ALL", label: "All Sections" },
  { id: "IDENTITY_PERSONAL", label: "Identity, Address & Personal" },
  { id: "POSITION_WORK", label: "Position, Employment & Reporting" },
  { id: "SALARY_LEAVE", label: "Contract Salary, Tax & Leave" },
  { id: "BANK_ACCOUNT", label: "Account & Bank Address" },
  { id: "ROLE_ACCESS", label: "Role & Portal Access" },
];

export type ProfileFieldOverrideKey = `${EmployeeProfileSectionKey}:${string}`;

export type ProfileAccessMap = Record<
  EmployeeProfileSectionKey,
  ProfileSectionAccess
> & {
  [key in ProfileFieldOverrideKey]?: ProfileSectionAccess;
};

export interface ProfileFieldDef {
  key: string;
  label: string;
}

export interface ProfileSectionDef {
  key: EmployeeProfileSectionKey;
  group: ProfileSectionGroup;
  title: string;
  subtitle: string;
  fields: string[];
  fieldDefs: ProfileFieldDef[];
}

export const EMPLOYEE_PROFILE_SECTIONS: ProfileSectionDef[] = [
  {
    key: "basicIdentity",
    group: "IDENTITY_PERSONAL",
    title: "Basic Identity",
    subtitle: "Photo, Emp Code, First/Last Name, Personal Email, Phone, Gender & Status",
    fields: ["photoUrl", "empCode", "firstName", "lastName", "name", "email", "phone", "gender", "isActive"],
    fieldDefs: [
      { key: "photoUrl", label: "Profile Photo" },
      { key: "empCode", label: "Emp Code" },
      { key: "firstName", label: "First Name" },
      { key: "lastName", label: "Last Name" },
      { key: "email", label: "Personal Email" },
      { key: "phone", label: "Phone" },
      { key: "gender", label: "Gender" },
      { key: "isActive", label: "Active Employee Status" },
    ],
  },
  {
    key: "contactAddress",
    group: "IDENTITY_PERSONAL",
    title: "Contact & Address",
    subtitle: "Residential Address, Country, State, City & Zip Code",
    fields: ["address", "country", "state", "city", "zip"],
    fieldDefs: [
      { key: "address", label: "Residential Address" },
      { key: "country", label: "Country" },
      { key: "state", label: "State" },
      { key: "city", label: "City" },
      { key: "zip", label: "Zip / PIN Code" },
    ],
  },
  {
    key: "personalDetails",
    group: "IDENTITY_PERSONAL",
    title: "Personal Details",
    subtitle: "Date of Birth, Qualification, Experience, Marital Status & Children",
    fields: ["dob", "qualification", "experience", "maritalStatus", "children"],
    fieldDefs: [
      { key: "dob", label: "Date of Birth" },
      { key: "qualification", label: "Qualification" },
      { key: "experience", label: "Experience" },
      { key: "maritalStatus", label: "Marital Status" },
      { key: "children", label: "Children" },
    ],
  },
  {
    key: "emergencyContact",
    group: "IDENTITY_PERSONAL",
    title: "Emergency Contact",
    subtitle: "Emergency Contact Name, Phone Number & Relationship",
    fields: ["emergencyContactName", "emergencyContactPhone", "emergencyContactRelation"],
    fieldDefs: [
      { key: "emergencyContactName", label: "Emergency Contact Name" },
      { key: "emergencyContactPhone", label: "Emergency Contact Phone" },
      { key: "emergencyContactRelation", label: "Relationship" },
    ],
  },
  {
    key: "position",
    group: "POSITION_WORK",
    title: "Position",
    subtitle: "Department, Job Position (Designation) & Job Role",
    fields: ["department", "designation", "jobRole"],
    fieldDefs: [
      { key: "department", label: "Department" },
      { key: "designation", label: "Job Position (Designation)" },
      { key: "jobRole", label: "Job Role" },
    ],
  },
  {
    key: "employmentDetails",
    group: "POSITION_WORK",
    title: "Employment Details",
    subtitle: "Work Type, Employee Type, Assigned Shift, Shift Hours & Organization / Company",
    fields: ["workType", "employeeType", "shiftName", "company", "organizationId", "standardHours"],
    fieldDefs: [
      { key: "workType", label: "Work Type" },
      { key: "employeeType", label: "Employee Type" },
      { key: "shiftName", label: "Assigned Shift" },
      { key: "organizationId", label: "Working Organization / Company" },
      { key: "standardHours", label: "Shift Hours / Day" },
    ],
  },
  {
    key: "reportingLocation",
    group: "POSITION_WORK",
    title: "Reporting & Location",
    subtitle: "Reporting Manager, Work Location & Employee Tags",
    fields: ["managerId", "workLocation", "tags"],
    fieldDefs: [
      { key: "managerId", label: "Reporting Manager" },
      { key: "workLocation", label: "Work Location" },
      { key: "tags", label: "Tags" },
    ],
  },
  {
    key: "contactCompensation",
    group: "POSITION_WORK",
    title: "Contact & Compensation",
    subtitle: "Work Email, Work Phone, Joining Date & Contract End Date",
    fields: ["workEmail", "workPhone", "joinDate", "contractEndDate"],
    fieldDefs: [
      { key: "workEmail", label: "Work Email" },
      { key: "workPhone", label: "Work Phone" },
      { key: "joinDate", label: "Date of Joining" },
      { key: "contractEndDate", label: "Contract End Date" },
    ],
  },
  {
    key: "salaryContract",
    group: "SALARY_LEAVE",
    title: "Salary (from the contract)",
    subtitle: "Basic Salary, Monthly CTC, Salary Per Hour, Standard Daily Hours & TDS Deduction",
    fields: ["basicSalary", "monthlySalary", "salaryPerHour", "standardHours", "tdsDeduction", "tdsMode", "tdsPercent"],
    fieldDefs: [
      { key: "basicSalary", label: "Contract Basic / Retainer Fee" },
      { key: "monthlySalary", label: "Monthly CTC" },
      { key: "salaryPerHour", label: "Salary Per Hour" },
      { key: "standardHours", label: "Standard Hours / Day" },
      { key: "tdsDeduction", label: "TDS Deduction (Amt / %)" },
    ],
  },
  {
    key: "salaryTaxDeduction",
    group: "SALARY_LEAVE",
    title: "Salary & Tax Deduction — Monthly Salary Breakdown & Statutory Deductions",
    subtitle: "Basic Salary, HRA, Special Allowance, PF Deduction, Professional Tax (PT) & TDS (Amount or %)",
    fields: ["basicSalary", "hraSalary", "specialAllowance", "monthlySalary", "pfDeduction", "ptDeduction", "tdsDeduction", "tdsMode", "tdsPercent"],
    fieldDefs: [
      { key: "basicSalary", label: "Basic Salary" },
      { key: "hraSalary", label: "HRA" },
      { key: "specialAllowance", label: "Special Allowance" },
      { key: "monthlySalary", label: "Monthly Gross Salary" },
      { key: "pfDeduction", label: "PF Deduction" },
      { key: "ptDeduction", label: "Professional Tax (PT)" },
      { key: "tdsDeduction", label: "TDS Deduction (Amt / %)" },
    ],
  },
  {
    key: "leavePolicy",
    group: "SALARY_LEAVE",
    title: "Leave Policy — Per-Employee Yearly Total Free Leave & Quotas",
    subtitle: "Yearly Free Leave Quota, Custom Earned/Carry-Forward Rule, Monthly Cap & Quotas",
    fields: ["freeLeaveCustomJson", "freeLeaveQuota", "freeLeavePerMonthCap", "casualLeaveQuota", "sickLeaveQuota", "paidLeaveQuota"],
    fieldDefs: [
      { key: "freeLeaveCustomJson", label: "Custom Free Leave Condition" },
      { key: "freeLeaveQuota", label: "Yearly Total Free Leave" },
      { key: "freeLeavePerMonthCap", label: "Monthly Free Leave Cap" },
      { key: "casualLeaveQuota", label: "Casual Leave (CL)" },
      { key: "sickLeaveQuota", label: "Sick Leave (SL)" },
      { key: "paidLeaveQuota", label: "Paid Leave (PL)" },
    ],
  },
  {
    key: "accountInformation",
    group: "BANK_ACCOUNT",
    title: "Account Information",
    subtitle: "Bank Name, Account Number, IFSC Code, Branch & PAN Number",
    fields: ["bankName", "bankAccountNo", "ifscCode", "bankBranch", "panNumber"],
    fieldDefs: [
      { key: "bankName", label: "Bank Name" },
      { key: "bankAccountNo", label: "Account Number" },
      { key: "ifscCode", label: "IFSC Code" },
      { key: "bankBranch", label: "Branch" },
      { key: "panNumber", label: "PAN Number" },
    ],
  },
  {
    key: "bankAddress",
    group: "BANK_ACCOUNT",
    title: "Bank Address",
    subtitle: "Bank Street Address, Country, State & City",
    fields: ["bankAddress", "bankCountry", "bankState", "bankCity"],
    fieldDefs: [
      { key: "bankAddress", label: "Bank Street Address" },
      { key: "bankCountry", label: "Bank Country" },
      { key: "bankState", label: "Bank State" },
      { key: "bankCity", label: "Bank City" },
    ],
  },
  {
    key: "rolePortalAccess",
    group: "ROLE_ACCESS",
    title: "Role & Portal Access",
    subtitle: "Assigned Workspace Role, Portal Login Account, Allowed Organizations & Effective Role Access",
    fields: ["linkedRole", "loginEmail", "allowedOrgIds", "permissionsOverview"],
    fieldDefs: [
      { key: "linkedRole", label: "Assigned Workspace Role" },
      { key: "loginEmail", label: "Portal Login Account & Status" },
      { key: "allowedOrgIds", label: "Allowed Organizations" },
      { key: "permissionsOverview", label: "Effective Role Access Summary (Who Can See What)" },
    ],
  },
];

/**
 * Admin and Manager have full access:
 * - They see all records across modules (not scoped to self only)
 * - Their edits apply immediately without requiring approval
 * - They can approve/reject changes submitted by other roles
 * - They can configure Role, Document & Policy access settings
 */
export function isSystemAdminRole(role?: string | null): boolean {
  return String(role || "").trim().toUpperCase() === "ADMIN";
}

export function isFullAccessRole(role?: string | null): boolean {
  return role === "ADMIN" || role === "MANAGER";
}

export function canManageAccessSettings(role?: string | null): boolean {
  return isFullAccessRole(role);
}

export function canApproveAllChangeRequests(
  moduleAccess: ModuleAccessMap,
  roleName?: string | null
): boolean {
  if (isFullAccessRole(roleName)) return true;
  return canWriteOnRoute(
    getSubItemAccess(moduleAccess, "approvals", "all-requests", roleName ?? undefined)
  );
}

export function canApproveProfileAndEmailRequests(
  moduleAccess: ModuleAccessMap,
  roleName?: string | null
): boolean {
  if (canApproveAllChangeRequests(moduleAccess, roleName)) return true;
  const r = roleName ?? undefined;
  return (
    canWriteOnRoute(getSubItemAccess(moduleAccess, "approvals", "profile-account", r)) ||
    canWriteOnRoute(getSubItemAccess(moduleAccess, "employee", "requests", r))
  );
}

export function hasAnyApprovalReviewAccess(
  moduleAccess: ModuleAccessMap,
  roleName?: string | null
): boolean {
  return (
    canApproveProfileAndEmailRequests(moduleAccess, roleName) ||
    canApproveAllChangeRequests(moduleAccess, roleName)
  );
}

export function canApproveSpecificRequest(
  moduleAccess: ModuleAccessMap,
  roleName: string | null | undefined,
  reqModule: string,
  actionType: string
): boolean {
  if (canApproveAllChangeRequests(moduleAccess, roleName)) return true;
  const modUpper = String(reqModule || "").toUpperCase();
  const actUpper = String(actionType || "").toUpperCase();
  if (
    modUpper === "PROFILE" ||
    modUpper === "EMPLOYEE" ||
    actUpper === "CHANGE_LOGIN_EMAIL" ||
    actUpper === "UPDATE_PROFILE"
  ) {
    return canApproveProfileAndEmailRequests(moduleAccess, roleName);
  }
  return false;
}

export function buildAllModuleAccess(level: AccessLevel): ModuleAccessMap {
  const map: ModuleAccessMap = {};
  for (const mod of MODULE_REGISTRY) {
    map[mod.id] = level;
    if (mod.subItems) {
      for (const sub of mod.subItems) {
        map[`${mod.id}:${sub.id}`] = level;
      }
    }
  }
  return map;
}

export function buildAllProfileAccess(level: ProfileSectionAccess): ProfileAccessMap {
  const map = {} as ProfileAccessMap;
  for (const sec of EMPLOYEE_PROFILE_SECTIONS) {
    map[sec.key] = level;
  }
  return map;
}

export function getDefaultRolePermissions(roleName: string): {
  label: string;
  description: string;
  isSystem: boolean;
  moduleAccess: ModuleAccessMap;
  profileAccess: ProfileAccessMap;
  documentAccess: DocumentAccessConfig;
  policyAccess: PolicyAccessLevel;
} {
  const upper = roleName.toUpperCase();
  if (upper === "ADMIN") {
    return {
      label: "Administrator",
      description: "Full read & write control across all modules, settings, approvals, documents & policies.",
      isSystem: true,
      moduleAccess: buildAllModuleAccess("WRITE_ALL"),
      profileAccess: buildAllProfileAccess("WRITE"),
      documentAccess: getDefaultDocumentAccess("ADMIN"),
      policyAccess: "WRITE",
    };
  }

  if (upper === "MANAGER") {
    return {
      label: "Manager",
      description: "Full operational & approval access across modules, employee items, documents & policies.",
      isSystem: true,
      moduleAccess: buildAllModuleAccess("WRITE_ALL"),
      profileAccess: buildAllProfileAccess("WRITE"),
      documentAccess: getDefaultDocumentAccess("MANAGER"),
      policyAccess: "WRITE",
    };
  }

  if (upper === "EMPLOYEE") {
    const mod = buildAllModuleAccess("NONE");
    mod["employee"] = "REQUEST";
    mod["employee:org-chart"] = "READ";
    mod["employee:requests"] = "REQUEST";
    mod["employee:policies-discipline"] = "READ";

    mod["attendance"] = "REQUEST";
    mod["attendance:my-attendances"] = "READ";
    mod["attendance:my-leave-requests"] = "REQUEST";
    mod["attendance:comp-off"] = "REQUEST";

    mod["payroll"] = "REQUEST";
    mod["payroll:revisions"] = "READ";
    mod["payroll:loans-advances"] = "REQUEST";
    mod["payroll:reimbursements"] = "REQUEST";

    mod["salary-slip"] = "READ";
    mod["salary-slip:payslips"] = "READ";

    mod["documents"] = "REQUEST";
    mod["documents:my-docs"] = "REQUEST";
    mod["documents:tds-certificates"] = "READ";

    mod["org-policies"] = "READ";

    mod["holidays"] = "READ";
    mod["holidays:leave-balances"] = "READ";
    mod["holidays:public-holidays"] = "READ";
    mod["holidays:celebrations-calendar"] = "READ";

    mod["assets"] = "REQUEST";
    mod["assets:requests-allocation"] = "REQUEST";

    const prof: ProfileAccessMap = {
      basicIdentity: "READ",
      contactAddress: "WRITE",
      personalDetails: "WRITE",
      emergencyContact: "WRITE",
      position: "READ",
      employmentDetails: "READ",
      reportingLocation: "READ",
      contactCompensation: "READ",
      salaryContract: "READ",
      salaryTaxDeduction: "READ",
      leavePolicy: "READ",
      accountInformation: "READ",
      bankAddress: "READ",
      rolePortalAccess: "READ",
    };

    return {
      label: "Employee",
      description: "Employee self-service portal: Dashboard, own records only, Read & Request access on Leave/Shift/HR requests, NDA/TDS Documents & Policies.",
      isSystem: true,
      moduleAccess: mod,
      profileAccess: prof,
      documentAccess: getDefaultDocumentAccess("EMPLOYEE"),
      policyAccess: "READ",
    };
  }

  if (upper === "ACCOUNTANT" || upper === "ACCOUNTS" || upper === "BILLING") {
    const accMod = buildAllModuleAccess("NONE");
    accMod["invoices"] = "WRITE";
    accMod["invoices:raise-invoice"] = "WRITE";
    accMod["invoices:agencies"] = "WRITE";
    accMod["org-policies"] = "READ";

    const accProf = buildAllProfileAccess("READ");
    accProf.contactAddress = "WRITE";
    accProf.emergencyContact = "WRITE";

    return {
      label: upper === "ACCOUNTANT" ? "Accountant / External Biller" : roleName,
      description:
        "Limited accounts-focused role: can raise invoices on the organization & track raised invoice history without full HR/payroll admin access.",
      isSystem: false,
      moduleAccess: accMod,
      profileAccess: accProf,
      documentAccess: getDefaultDocumentAccess("EMPLOYEE"),
      policyAccess: "READ",
    };
  }

  const customMod = buildAllModuleAccess("NONE");
  customMod["employee"] = "REQUEST";
  customMod["employee:org-chart"] = "READ";
  customMod["employee:requests"] = "REQUEST";
  customMod["attendance"] = "REQUEST";
  customMod["attendance:my-attendances"] = "READ";
  customMod["attendance:my-leave-requests"] = "REQUEST";
  customMod["attendance:comp-off"] = "REQUEST";
  customMod["payroll"] = "REQUEST";
  customMod["payroll:revisions"] = "READ";
  customMod["payroll:loans-advances"] = "REQUEST";
  customMod["payroll:reimbursements"] = "REQUEST";
  customMod["salary-slip"] = "READ";
  customMod["salary-slip:payslips"] = "READ";
  customMod["documents"] = "REQUEST";
  customMod["documents:my-docs"] = "REQUEST";
  customMod["documents:tds-certificates"] = "READ";
  customMod["org-policies"] = "READ";
  customMod["holidays"] = "READ";
  customMod["holidays:leave-balances"] = "READ";
  customMod["holidays:public-holidays"] = "READ";
  customMod["holidays:celebrations-calendar"] = "READ";
  customMod["assets"] = "REQUEST";
  customMod["assets:requests-allocation"] = "REQUEST";

  const customProf = buildAllProfileAccess("READ");
  customProf.contactAddress = "WRITE";
  customProf.emergencyContact = "WRITE";

  return {
    label: roleName,
    description: "Custom workspace role with configurable Read Only, Read & Request, or Read & Write module permissions.",
    isSystem: false,
    moduleAccess: customMod,
    profileAccess: customProf,
    documentAccess: getDefaultDocumentAccess(roleName),
    policyAccess: "READ",
  };
}

export function normalizeModuleAccess(
  rawJson: string | null | undefined,
  roleName: string
): ModuleAccessMap {
  if (isFullAccessRole(roleName)) {
    return buildAllModuleAccess("WRITE_ALL");
  }
  const defaults = getDefaultRolePermissions(roleName).moduleAccess;
  if (!rawJson) return defaults;
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== "object" || Object.keys(parsed).length === 0) {
      return defaults;
    }
    const merged: ModuleAccessMap = { ...defaults };
    for (const [k, v] of Object.entries(parsed)) {
      if (k.startsWith("__")) continue;
      if (
        v === "NONE" ||
        v === "READ" ||
        v === "READ_ALL" ||
        v === "REQUEST" ||
        v === "WRITE" ||
        v === "WRITE_ALL"
      ) {
        merged[k] = v;
      }
    }
    if (
      (!merged["invoices:agencies"] || merged["invoices:agencies"] === "NONE") &&
      merged["invoices"] !== "NONE" &&
      canRequestOnRoute(merged["invoices:raise-invoice"])
    ) {
      merged["invoices:agencies"] = "WRITE";
    }
    if (
      (!merged["onboarding:documents"] || merged["onboarding:documents"] === "NONE") &&
      merged["onboarding"] &&
      merged["onboarding"] !== "NONE"
    ) {
      merged["onboarding:documents"] = merged["onboarding"];
    }
    if (
      (!merged["offboarding:documents"] || merged["offboarding:documents"] === "NONE") &&
      merged["offboarding"] &&
      merged["offboarding"] !== "NONE"
    ) {
      merged["offboarding:documents"] = merged["offboarding"];
    }
    if (
      (!merged["payroll:revisions"] || merged["payroll:revisions"] === "NONE") &&
      merged["payroll"] &&
      merged["payroll"] !== "NONE"
    ) {
      merged["payroll:revisions"] = merged["payroll"];
    }
    return merged;
  } catch {
    return defaults;
  }
}

export function getProfileFieldAccess(
  profileAccess: ProfileAccessMap | null | undefined,
  sectionKey: EmployeeProfileSectionKey,
  fieldKey: string,
  roleName?: string | null
): ProfileSectionAccess {
  if (roleName && roleName.toUpperCase() === "ADMIN") {
    return "WRITE";
  }
  if (!profileAccess) {
    return "READ";
  }
  const secPerm = profileAccess[sectionKey] || "READ";
  if (secPerm === "HIDDEN") {
    return "HIDDEN";
  }

  // Companion keys share their controlling fieldDef permission
  if (sectionKey === "basicIdentity" && fieldKey === "name") {
    const firstAcc = getProfileFieldAccess(profileAccess, "basicIdentity", "firstName", roleName);
    const lastAcc = getProfileFieldAccess(profileAccess, "basicIdentity", "lastName", roleName);
    if (firstAcc === "HIDDEN" && lastAcc === "HIDDEN") return "HIDDEN";
    if (firstAcc === "WRITE" || lastAcc === "WRITE") return "WRITE";
    return "READ";
  }

  let canonicalField = fieldKey;
  if (sectionKey === "employmentDetails" && fieldKey === "company") {
    canonicalField = "organizationId";
  } else if (
    (sectionKey === "salaryContract" || sectionKey === "salaryTaxDeduction") &&
    (fieldKey === "tdsMode" || fieldKey === "tdsPercent")
  ) {
    canonicalField = "tdsDeduction";
  }

  const overrideKey = `${sectionKey}:${canonicalField}` as ProfileFieldOverrideKey;
  const override = profileAccess[overrideKey];
  if (override === "HIDDEN" || override === "READ" || override === "WRITE") {
    return override;
  }
  return secPerm;
}

export function isProfileSectionEffectivelyVisible(
  profileAccess: ProfileAccessMap | null | undefined,
  sec: ProfileSectionDef,
  roleName?: string | null
): boolean {
  if (roleName && roleName.toUpperCase() === "ADMIN") return true;
  if (!profileAccess) return true;
  if (profileAccess[sec.key] === "HIDDEN") return false;
  return sec.fieldDefs.some(
    (fd) => getProfileFieldAccess(profileAccess, sec.key, fd.key, roleName) !== "HIDDEN"
  );
}

export function filterEmployeeRecordByProfileAccess(
  emp: Record<string, unknown>,
  profileAccess: ProfileAccessMap | null | undefined,
  roleName?: string | null,
  isOnContract?: boolean
): Record<string, unknown> {
  if (roleName && roleName.toUpperCase() === "ADMIN") {
    return { ...emp };
  }
  const resolvedAccess = profileAccess || buildAllProfileAccess("READ");
  const result: Record<string, unknown> = {
    id: emp.id,
    name: emp.name,
    empCode: emp.empCode,
    isActive: emp.isActive,
    ...(emp.isContractBased !== undefined ? { isContractBased: emp.isContractBased } : {}),
  };

  for (const sec of EMPLOYEE_PROFILE_SECTIONS) {
    if (isOnContract === false && sec.key === "salaryContract") continue;
    if (isOnContract === true && sec.key === "salaryTaxDeduction") continue;
    const perm = resolvedAccess[sec.key];
    if (perm === "HIDDEN") continue;

    for (const field of sec.fields) {
      if (
        getProfileFieldAccess(resolvedAccess, sec.key, field, roleName) !== "HIDDEN" &&
        emp[field] !== undefined
      ) {
        result[field] = emp[field];
      }
    }
  }
  return result;
}

export function normalizeProfileAccess(
  rawJson: string | null | undefined,
  roleName: string
): ProfileAccessMap {
  if (roleName?.toUpperCase() === "ADMIN") {
    return buildAllProfileAccess("WRITE");
  }
  const defaults = getDefaultRolePermissions(roleName).profileAccess;
  if (!rawJson) return defaults;
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== "object" || Object.keys(parsed).length === 0) {
      return defaults;
    }
    const merged: ProfileAccessMap = { ...defaults };
    for (const sec of EMPLOYEE_PROFILE_SECTIONS) {
      const val = parsed[sec.key];
      if (val === "HIDDEN" || val === "READ" || val === "WRITE") {
        merged[sec.key] = val;
      }
      if (merged[sec.key] !== "HIDDEN") {
        for (const fd of sec.fieldDefs) {
          const ovKey = `${sec.key}:${fd.key}` as ProfileFieldOverrideKey;
          const ovVal = parsed[ovKey];
          if (ovVal === "HIDDEN" || ovVal === "READ" || ovVal === "WRITE") {
            merged[ovKey] = ovVal;
          }
        }
      }
    }
    return merged;
  } catch {
    return defaults;
  }
}

export function getSubItemAccess(
  moduleAccess: ModuleAccessMap,
  sectionId: string,
  subItemId: string,
  roleName?: string
): AccessLevel {
  if (isFullAccessRole(roleName)) return "WRITE_ALL";
  // Admin-only access subtab under documents
  if (sectionId === "documents" && subItemId === "access") {
    return "NONE";
  }
  if (moduleAccess[sectionId] === "NONE") return "NONE";
  if (sectionId === "invoices" && subItemId === "agencies") {
    const sub = moduleAccess["invoices:agencies"];
    if (sub && sub !== "NONE") return sub;
    if (canRequestOnRoute(moduleAccess["invoices:raise-invoice"])) {
      return "WRITE";
    }
    return sub || moduleAccess[sectionId] || "NONE";
  }
  if (
    (sectionId === "onboarding" || sectionId === "offboarding") &&
    subItemId === "documents"
  ) {
    const sub = moduleAccess[`${sectionId}:documents`];
    if (sub && sub !== "NONE") return sub;
    return moduleAccess[sectionId] || "NONE";
  }
  if (sectionId === "payroll" && subItemId === "revisions") {
    const sub = moduleAccess["payroll:revisions"];
    if (sub && sub !== "NONE") return sub;
    return moduleAccess["payroll"] || "NONE";
  }
  const sub = moduleAccess[`${sectionId}:${subItemId}`];
  if (sub) return sub;
  if (sectionId === "holidays" && subItemId === "celebrations-calendar") {
    return (
      moduleAccess["holidays:public-holidays"] ||
      moduleAccess["holidays"] ||
      "NONE"
    );
  }
  return moduleAccess[sectionId] || "NONE";
}

export function getEffectiveSectionAccess(
  moduleAccess: ModuleAccessMap,
  mod: ModuleDef,
  roleName?: string,
  policyAccess?: PolicyAccessLevel,
  documentAccess?: DocumentAccessConfig
): AccessLevel {
  if (isFullAccessRole(roleName)) return "WRITE_ALL";
  if (mod.id === "org-policies" && policyAccess) {
    return policyAccess === "HIDDEN" ? "NONE" : policyAccess;
  }
  if (mod.id === "documents" && documentAccess && !documentAccess.canViewModule) {
    return "NONE";
  }
  const modLevel = moduleAccess[mod.id] || "NONE";
  if (modLevel === "NONE") return "NONE";
  if (!mod.subItems || mod.subItems.length === 0) {
    return modLevel;
  }
  const subLevels = mod.subItems.map((s) =>
    getSubItemAccess(moduleAccess, mod.id, s.id, roleName)
  );
  return maxAccessLevel(subLevels);
}

export function getFirstAllowedHref(
  _moduleAccess?: ModuleAccessMap,
  _roleName?: string
): string {
  // Every role lands on the Main Dashboard upon login
  return "/dashboard";
}

export function resolveCurrentRouteAccess(
  pathname: string,
  currentTab: string | null,
  moduleAccess: ModuleAccessMap,
  roleName?: string,
  policyAccess?: PolicyAccessLevel,
  documentAccess?: DocumentAccessConfig
): {
  access: AccessLevel;
  sectionId: string | null;
  subItemId: string | null;
} {
  if (isFullAccessRole(roleName)) {
    return { access: "WRITE_ALL", sectionId: null, subItemId: null };
  }
  if (pathname.startsWith("/dashboard")) {
    return { access: "WRITE", sectionId: "main-dashboard", subItemId: null };
  }
  if (pathname.startsWith("/my-profile")) {
    return { access: "WRITE", sectionId: "my-profile", subItemId: null };
  }
  if (pathname.startsWith("/settings")) {
    return {
      access: canManageAccessSettings(roleName) ? "WRITE" : "NONE",
      sectionId: "settings",
      subItemId: null,
    };
  }
  if (pathname.startsWith("/policies")) {
    const pAcc = policyAccess || "READ";
    return {
      access: pAcc === "HIDDEN" ? "NONE" : pAcc,
      sectionId: "org-policies",
      subItemId: null,
    };
  }
  if (pathname.startsWith("/documents")) {
    if (documentAccess && !documentAccess.canViewModule) {
      return { access: "NONE", sectionId: "documents", subItemId: currentTab };
    }
    if (currentTab === "access") {
      return { access: "NONE", sectionId: "documents", subItemId: currentTab };
    }
    const subId = currentTab || "my-docs";
    const subAcc = getSubItemAccess(moduleAccess, "documents", subId, roleName);
    if (subAcc === "NONE") {
      return { access: "NONE", sectionId: "documents", subItemId: subId };
    }
    if (subId === "document-studio" || subId === "configuration") {
      return {
        access: subAcc,
        sectionId: "documents",
        subItemId: subId,
      };
    }
    if (subId === "tds-certificates") {
      return {
        access: isAllDataAccess(subAcc) ? subAcc : "READ",
        sectionId: "documents",
        subItemId: subId,
      };
    }
    if (subId === "my-docs" && documentAccess?.canUploadOwn === false) {
      return {
        access: isAllDataAccess(subAcc) ? "READ_ALL" : "READ",
        sectionId: "documents",
        subItemId: subId,
      };
    }
    return {
      access: subAcc,
      sectionId: "documents",
      subItemId: subId,
    };
  }

  const mod = MODULE_REGISTRY.find((m) => pathname.startsWith(m.basePath));
  if (!mod) {
    return { access: "WRITE", sectionId: null, subItemId: null };
  }
  if (!mod.subItems || mod.subItems.length === 0) {
    return {
      access: getEffectiveSectionAccess(
        moduleAccess,
        mod,
        roleName,
        policyAccess,
        documentAccess
      ),
      sectionId: mod.id,
      subItemId: null,
    };
  }
  const activeSub = currentTab
    ? mod.subItems.find((s) => s.id === currentTab)
    : mod.subItems.find(
        (s) => getSubItemAccess(moduleAccess, mod.id, s.id, roleName) !== "NONE"
      ) || mod.subItems[0];
  if (!activeSub) {
    return {
      access: getEffectiveSectionAccess(
        moduleAccess,
        mod,
        roleName,
        policyAccess,
        documentAccess
      ),
      sectionId: mod.id,
      subItemId: null,
    };
  }
  return {
    access: getSubItemAccess(moduleAccess, mod.id, activeSub.id, roleName),
    sectionId: mod.id,
    subItemId: activeSub.id,
  };
}
